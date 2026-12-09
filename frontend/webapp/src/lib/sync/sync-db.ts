/**
 * Durable sync storage in IndexedDB (web + Capacitor WebView).
 *
 * - `cache`: last-good data per domain (paint first, offline fallback).
 * - `outbox`: ordered pending cloud writes that survive app close.
 *
 * localStorage is capped (~5MB) and drops writes silently when full, so data
 * and queue must not live there. All keys are account-scoped.
 */

import { accountStorageScope } from "@/lib/account-scoped-storage";

const DB_NAME = "mm_sync_v1";
const DB_VERSION = 1;
const CACHE = "cache";
const OUTBOX = "outbox";

export type SyncCacheRow<T = unknown> = {
  key: string;
  value: T;
  savedAt: number;
};

export type SyncOutboxRow<T = unknown> = {
  seq?: number;
  scope: string;
  domain: string;
  /** Coalesce key — a newer row with the same key replaces the older one. */
  key: string;
  payload: T;
  clientUpdatedAt: string;
  createdAt: number;
};

let dbPromise: Promise<IDBDatabase> | null = null;

function openDb(): Promise<IDBDatabase> {
  if (dbPromise) return dbPromise;
  dbPromise = new Promise((resolve, reject) => {
    const req = indexedDB.open(DB_NAME, DB_VERSION);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains(CACHE)) {
        db.createObjectStore(CACHE, { keyPath: "key" });
      }
      if (!db.objectStoreNames.contains(OUTBOX)) {
        const store = db.createObjectStore(OUTBOX, {
          keyPath: "seq",
          autoIncrement: true,
        });
        store.createIndex("scope", "scope", { unique: false });
      }
    };
    req.onsuccess = () => {
      const db = req.result;
      db.onversionchange = () => {
        db.close();
        dbPromise = null;
      };
      resolve(db);
    };
    req.onerror = () => {
      dbPromise = null;
      reject(req.error ?? new Error("IndexedDB open failed"));
    };
  });
  return dbPromise;
}

function done(tx: IDBTransaction): Promise<void> {
  return new Promise((resolve, reject) => {
    tx.oncomplete = () => resolve();
    tx.onabort = () => reject(tx.error ?? new Error("IndexedDB tx aborted"));
    tx.onerror = () => reject(tx.error ?? new Error("IndexedDB tx failed"));
  });
}

function scoped(key: string, scope = accountStorageScope()): string {
  return `${key}:${scope}`;
}

export async function syncCacheGet<T>(
  key: string,
  scope?: string,
): Promise<T | null> {
  if (typeof indexedDB === "undefined") return null;
  const db = await openDb();
  const tx = db.transaction(CACHE, "readonly");
  const req = tx.objectStore(CACHE).get(scoped(key, scope));
  const row = await new Promise<SyncCacheRow<T> | null>((resolve, reject) => {
    req.onsuccess = () => resolve((req.result as SyncCacheRow<T>) ?? null);
    req.onerror = () => reject(req.error);
  });
  return row ? row.value : null;
}

export async function syncCachePut<T>(
  key: string,
  value: T,
  scope?: string,
): Promise<void> {
  if (typeof indexedDB === "undefined") return;
  const db = await openDb();
  const tx = db.transaction(CACHE, "readwrite");
  tx.objectStore(CACHE).put({
    key: scoped(key, scope),
    value,
    savedAt: Date.now(),
  } satisfies SyncCacheRow<T>);
  await done(tx);
}

export async function syncCacheDelete(key: string, scope?: string): Promise<void> {
  if (typeof indexedDB === "undefined") return;
  const db = await openDb();
  const tx = db.transaction(CACHE, "readwrite");
  tx.objectStore(CACHE).delete(scoped(key, scope));
  await done(tx);
}

/** All pending rows for the current account, oldest first. */
export async function outboxList(scope = accountStorageScope()): Promise<SyncOutboxRow[]> {
  if (typeof indexedDB === "undefined") return [];
  const db = await openDb();
  const tx = db.transaction(OUTBOX, "readonly");
  const req = tx.objectStore(OUTBOX).index("scope").getAll(scope);
  const rows = await new Promise<SyncOutboxRow[]>((resolve, reject) => {
    req.onsuccess = () => resolve((req.result as SyncOutboxRow[]) ?? []);
    req.onerror = () => reject(req.error);
  });
  return rows.sort((a, b) => (a.seq ?? 0) - (b.seq ?? 0));
}

/**
 * Append a pending write. Rows with the same domain+key are replaced so a
 * whole-store domain keeps one row; the new row goes to the back of the queue.
 */
export async function outboxPut<T>(
  domain: string,
  key: string,
  payload: T,
  clientUpdatedAt: string,
  scope = accountStorageScope(),
): Promise<void> {
  if (typeof indexedDB === "undefined") return;
  const db = await openDb();
  const tx = db.transaction(OUTBOX, "readwrite");
  const store = tx.objectStore(OUTBOX);
  const req = store.index("scope").getAll(scope);
  req.onsuccess = () => {
    for (const row of (req.result as SyncOutboxRow[]) ?? []) {
      if (row.domain === domain && row.key === key && row.seq != null) {
        store.delete(row.seq);
      }
    }
    store.add({
      scope,
      domain,
      key,
      payload,
      clientUpdatedAt,
      createdAt: Date.now(),
    } satisfies SyncOutboxRow<T>);
  };
  await done(tx);
}

export async function outboxDelete(seq: number): Promise<void> {
  if (typeof indexedDB === "undefined") return;
  const db = await openDb();
  const tx = db.transaction(OUTBOX, "readwrite");
  tx.objectStore(OUTBOX).delete(seq);
  await done(tx);
}

/** Delete a row only if it is still the one we sent (not replaced meanwhile). */
export async function outboxAck(row: SyncOutboxRow): Promise<void> {
  if (row.seq == null) return;
  await outboxDelete(row.seq);
}

export async function outboxClearDomain(
  domain: string,
  scope = accountStorageScope(),
): Promise<void> {
  const rows = await outboxList(scope);
  for (const row of rows) {
    if (row.domain === domain && row.seq != null) await outboxDelete(row.seq);
  }
}

export async function outboxHasDomain(
  domain: string,
  scope = accountStorageScope(),
): Promise<boolean> {
  const rows = await outboxList(scope);
  return rows.some((r) => r.domain === domain);
}
