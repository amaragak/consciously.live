/**
 * Sends the durable outbox to the cloud in order.
 *
 * Each domain registers a sender. A row is removed only after its sender
 * resolves (cloud confirmed). A failure stops that domain (order kept) and
 * retries with backoff; other domains still flush.
 */

import { isAppOffline, subscribeAppOnline } from "@/lib/app-online";
import { outboxAck, outboxList, type SyncOutboxRow } from "@/lib/sync/sync-db";

type Sender = (row: SyncOutboxRow) => Promise<void>;

const senders = new Map<string, Sender>();
let inflight: Promise<void> | null = null;
let timer: ReturnType<typeof setTimeout> | null = null;
let retryMs = 0;
let installed = false;
const listeners = new Set<() => void>();

export function registerSyncDomain(domain: string, send: Sender): void {
  senders.set(domain, send);
}

export function subscribeSyncOutbox(fn: () => void): () => void {
  listeners.add(fn);
  return () => listeners.delete(fn);
}

function emit() {
  for (const fn of listeners) fn();
}

async function usableSession(): Promise<boolean> {
  const auth = await import("@/lib/auth-session");
  await auth.ensureMedimadeSession();
  return auth.isMedimadeAccessJwtUsable(auth.getMedimadeSessionJwt());
}

async function runFlush(): Promise<void> {
  if (isAppOffline()) return;
  if (!(await usableSession())) return;
  const rows = await outboxList();
  if (!rows.length) {
    retryMs = 0;
    return;
  }
  const blocked = new Set<string>();
  let failed = false;
  for (const row of rows) {
    if (blocked.has(row.domain)) continue;
    const send = senders.get(row.domain);
    if (!send) continue;
    try {
      await send(row);
      await outboxAck(row);
      emit();
    } catch (e) {
      console.warn(`[sync] ${row.domain} send failed — kept in queue`, e);
      blocked.add(row.domain);
      failed = true;
    }
  }
  if (failed) {
    retryMs = Math.min(retryMs ? retryMs * 2 : 2_000, 30_000);
    scheduleSyncFlush(retryMs);
  } else {
    retryMs = 0;
  }
}

/** Send everything queued now (single-flight). */
export function flushSyncOutbox(): Promise<void> {
  if (timer) {
    clearTimeout(timer);
    timer = null;
  }
  if (inflight) {
    // Re-run after the current pass so rows added meanwhile go out too.
    return inflight.then(() => flushSyncOutbox());
  }
  inflight = runFlush()
    .catch((e) => console.warn("[sync] flush failed", e))
    .finally(() => {
      inflight = null;
    });
  return inflight;
}

/** Debounced flush (rapid edits). */
export function scheduleSyncFlush(delayMs: number): void {
  if (timer) clearTimeout(timer);
  timer = setTimeout(() => {
    timer = null;
    void flushSyncOutbox();
  }, delayMs);
}

/**
 * Flush on: confirmed back online, foreground, leave/background, session
 * refresh, and launch.
 */
export function installSyncFlushTriggers(): void {
  if (installed || typeof window === "undefined") return;
  installed = true;
  subscribeAppOnline(() => {
    if (!isAppOffline()) void flushSyncOutbox();
  });
  document.addEventListener("visibilitychange", () => {
    void flushSyncOutbox();
  });
  window.addEventListener("pagehide", () => {
    void flushSyncOutbox();
  });
  window.addEventListener("medimade-session-changed", () => {
    void flushSyncOutbox();
  });
  void flushSyncOutbox();
}
