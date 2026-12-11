import type {
  APIGatewayProxyEventV2,
  APIGatewayProxyStructuredResultV2,
} from "aws-lambda";
import { DynamoDBClient } from "@aws-sdk/client-dynamodb";
import {
  BatchWriteCommand,
  DynamoDBDocumentClient,
  QueryCommand,
  ScanCommand,
} from "@aws-sdk/lib-dynamodb";
import { DeleteObjectCommand, GetObjectCommand, S3Client } from "@aws-sdk/client-s3";
// import { optionalUserJson, requireUserJson } from "./_shared/consciously-auth-http";
import { optionalUserJson } from "./_shared/consciously-auth-http";
import { requireWritableUserJson } from "./_shared/guest-readonly";
import { scheduleIndexJournalStore } from "./_shared/algolia-index-journal";
import { withGuestSourceMirror } from "./_shared/guest-source-mirror-hook";
import { withGuestDateShift } from "./_shared/guest-date-shift";

const ddbClient = new DynamoDBClient({});
const ddb = DynamoDBDocumentClient.from(ddbClient, {
  marshallOptions: { removeUndefinedValues: true },
});
const s3 = new S3Client({});

const SK_META = "META";
const entrySk = (id: string) => `ENTRY#${id}`;
const tombstoneSk = (id: string) => `TOMBSTONE#${id}`;
/** Keep deletion markers so delta pulls can learn about removes. */
const TOMBSTONE_TTL_MS = 90 * 24 * 60 * 60 * 1000;

/** Full HTTP body cap (API Gateway limit is higher; keep headroom). */
const MAX_REQUEST_BODY_BYTES = 6 * 1024 * 1024;
/** DynamoDB item limit is 400 KB; leave margin for attribute names. */
const MAX_ENTRY_CONTENT_BYTES = 350 * 1024;
const MAX_TITLE_BYTES = 4096;
const MAX_ENTRIES = 2000;

function json(
  statusCode: number,
  payload: Record<string, unknown>,
): APIGatewayProxyStructuredResultV2 {
  return {
    statusCode,
    headers: {
      "Content-Type": "application/json",
      "Access-Control-Allow-Origin": "*",
    },
    body: JSON.stringify(payload),
  };
}

function options(): APIGatewayProxyStructuredResultV2 {
  return {
    statusCode: 204,
    headers: {
      "Access-Control-Allow-Origin": "*",
      "Access-Control-Allow-Methods": "GET,PUT,OPTIONS",
      "Access-Control-Allow-Headers":
        "Content-Type,Authorization,X-Guest-First-Launch",
      "Access-Control-Max-Age": "86400",
    },
    body: "",
  };
}

function legacyStoreKey(ownerId: string): string {
  return `journal/stores/${ownerId}.json`;
}

type JournalMeditationSource = "own" | "community" | "program";

type JournalMeditationSnapshot = {
  title: string;
  coverImageUrl?: string | null;
  speakerName?: string | null;
  styleLabel?: string | null;
  durationSeconds?: number | null;
  openHref?: string | null;
};

type JournalEntry = {
  id: string;
  /** Day the entry is about; falls back to createdAt when missing. */
  entryDate?: string;
  createdAt: string;
  updatedAt: string;
  title: string;
  contentHtml: string;
  kind?: "freeform" | "gratitude" | "morning_pages" | "thought";
  gratitude?: string[];
  mood?: string;
  tags?: string[];
  importSource?: string;
  importBatchId?: string;
  sourceMetadata?: Record<string, unknown>;
  mediaRefs?: string[];
  folderId?: string;
  meditationId?: string;
  meditationSource?: JournalMeditationSource;
  meditationSnapshot?: JournalMeditationSnapshot;
  links?: JournalLink[];
};

type JournalLink = {
  id: string;
  entryId: string;
  targetType: "meditation" | "life_area" | "heal_item";
  targetId: string;
  createdAt: string;
  label?: string;
  reflecting?: boolean;
  meditationSource?: JournalMeditationSource;
  meditationSnapshot?: JournalMeditationSnapshot;
};

type JournalFolder = { id: string; name: string };

type JournalStoreV2 = {
  version: 2;
  activeEntryId: string | null;
  entries: JournalEntry[];
  folders?: JournalFolder[];
};

function isStoreV2(x: unknown): x is JournalStoreV2 {
  if (!x || typeof x !== "object") return false;
  const o = x as Record<string, unknown>;
  if (o.version !== 2) return false;
  if (!Array.isArray(o.entries)) return false;
  if (o.activeEntryId != null && typeof o.activeEntryId !== "string") return false;
  return o.entries.every((e) => {
    if (!e || typeof e !== "object") return false;
    const r = e as Record<string, unknown>;
    return (
      typeof r.id === "string" &&
      typeof r.createdAt === "string" &&
      typeof r.updatedAt === "string" &&
      typeof r.title === "string" &&
      typeof r.contentHtml === "string"
    );
  });
}

function sleep(ms: number): Promise<void> {
  return new Promise((r) => setTimeout(r, ms));
}

async function queryAllKeys(
  table: string,
  ownerId: string,
): Promise<Array<{ pk: string; sk: string }>> {
  const keys: Array<{ pk: string; sk: string }> = [];
  let startKey: Record<string, unknown> | undefined;
  do {
    const r = await ddb.send(
      new QueryCommand({
        TableName: table,
        KeyConditionExpression: "pk = :p",
        ExpressionAttributeValues: { ":p": ownerId },
        ProjectionExpression: "pk, sk",
        ...(startKey ? { ExclusiveStartKey: startKey } : {}),
      }),
    );
    for (const it of r.Items ?? []) {
      const pk = typeof it.pk === "string" ? it.pk : "";
      const sk = typeof it.sk === "string" ? it.sk : "";
      if (pk && sk) keys.push({ pk, sk });
    }
    startKey = r.LastEvaluatedKey as Record<string, unknown> | undefined;
  } while (startKey);
  return keys;
}

async function scanAllItems(table: string): Promise<Record<string, unknown>[]> {
  const items: Record<string, unknown>[] = [];
  let startKey: Record<string, unknown> | undefined;
  do {
    const r = await ddb.send(
      new ScanCommand({
        TableName: table,
        ...(startKey ? { ExclusiveStartKey: startKey } : {}),
      }),
    );
    for (const it of r.Items ?? []) items.push(it as Record<string, unknown>);
    startKey = r.LastEvaluatedKey as Record<string, unknown> | undefined;
  } while (startKey);
  return items;
}

function gratitudeFromUnknown(raw: unknown): string[] | undefined {
  if (!Array.isArray(raw)) return undefined;
  const lines = raw.map((x) => (typeof x === "string" ? x : ""));
  while (lines.length > 3 && !lines[lines.length - 1]!.trim()) lines.pop();
  while (lines.length < 3) lines.push("");
  // Cap runaway arrays from clients.
  return lines.slice(0, 24);
}

function tagsFromUnknown(raw: unknown): string[] | undefined {
  if (!Array.isArray(raw)) return undefined;
  const tags = raw
    .filter((t): t is string => typeof t === "string")
    .map((t) => t.trim().slice(0, 32))
    .filter(Boolean)
    .slice(0, 16);
  return tags.length ? tags : undefined;
}

function linksFromUnknown(raw: unknown, entryId: string): JournalLink[] | undefined {
  if (!Array.isArray(raw)) return undefined;
  const out: JournalLink[] = [];
  const seen = new Set<string>();
  for (const row of raw) {
    if (!row || typeof row !== "object") continue;
    const o = row as Record<string, unknown>;
    const targetType = o.targetType;
    if (
      targetType !== "meditation" &&
      targetType !== "life_area" &&
      targetType !== "heal_item"
    ) {
      continue;
    }
    const targetId = typeof o.targetId === "string" ? o.targetId.trim().slice(0, 400) : "";
    if (!targetId) continue;
    const key = `${targetType}:${targetId}`;
    if (seen.has(key)) continue;
    seen.add(key);
    const createdAt = safeIsoLike(o.createdAt) ?? new Date().toISOString();
    const link: JournalLink = {
      id: typeof o.id === "string" && o.id.trim() ? o.id.trim().slice(0, 80) : `jl_${out.length}`,
      entryId,
      targetType,
      targetId,
      createdAt,
    };
    if (typeof o.label === "string" && o.label.trim()) link.label = o.label.trim().slice(0, 200);
    if (o.reflecting === true) link.reflecting = true;
    if (
      o.meditationSource === "own" ||
      o.meditationSource === "community" ||
      o.meditationSource === "program"
    ) {
      link.meditationSource = o.meditationSource;
    }
    if (o.meditationSnapshot && typeof o.meditationSnapshot === "object" && !Array.isArray(o.meditationSnapshot)) {
      const s = o.meditationSnapshot as Record<string, unknown>;
      if (typeof s.title === "string" && s.title.trim()) {
        link.meditationSnapshot = { title: s.title.trim().slice(0, 200) };
        if (typeof s.coverImageUrl === "string" || s.coverImageUrl === null) {
          link.meditationSnapshot.coverImageUrl = s.coverImageUrl as string | null;
        }
        if (typeof s.durationSeconds === "number" || s.durationSeconds === null) {
          link.meditationSnapshot.durationSeconds = s.durationSeconds as number | null;
        }
        if (typeof s.openHref === "string" || s.openHref === null) {
          link.meditationSnapshot.openHref = s.openHref as string | null;
        }
        if (typeof s.speakerName === "string" || s.speakerName === null) {
          link.meditationSnapshot.speakerName = s.speakerName as string | null;
        }
        if (typeof s.styleLabel === "string" || s.styleLabel === null) {
          link.meditationSnapshot.styleLabel = s.styleLabel as string | null;
        }
      }
    }
    out.push(link);
    if (out.length >= 24) break;
  }
  return out.length ? out : undefined;
}

function safeIsoLike(value: unknown): string | null {
  if (typeof value !== "string" || !value.trim()) return null;
  const d = new Date(value);
  if (Number.isNaN(d.getTime())) return null;
  return value.trim();
}

function journalEntryFromItem(
  item: Record<string, unknown>,
  id: string,
): JournalEntry | null {
  if (
    typeof item.createdAt !== "string" ||
    typeof item.updatedAt !== "string" ||
    typeof item.title !== "string" ||
    typeof item.contentHtml !== "string"
  ) {
    return null;
  }
  const kind =
    item.kind === "gratitude"
      ? ("gratitude" as const)
      : item.kind === "morning_pages"
        ? ("morning_pages" as const)
        : item.kind === "thought"
          ? ("thought" as const)
          : item.kind === "freeform"
            ? ("freeform" as const)
            : undefined;
  const gratitude = gratitudeFromUnknown(item.gratitude);
  const mood = typeof item.mood === "string" ? item.mood : undefined;
  const tags = tagsFromUnknown(item.tags);
  const importSource =
    typeof item.importSource === "string" ? item.importSource : undefined;
  const importBatchId =
    typeof item.importBatchId === "string" ? item.importBatchId : undefined;
  const sourceMetadata =
    item.sourceMetadata &&
    typeof item.sourceMetadata === "object" &&
    !Array.isArray(item.sourceMetadata)
      ? (item.sourceMetadata as Record<string, unknown>)
      : undefined;
  const mediaRefs = Array.isArray(item.mediaRefs)
    ? item.mediaRefs.filter((x): x is string => typeof x === "string").slice(0, 64)
    : undefined;
  const folderId =
    typeof item.folderId === "string" && item.folderId.trim()
      ? item.folderId.trim().slice(0, 80)
      : undefined;
  const meditationId =
    typeof item.meditationId === "string" && item.meditationId.trim()
      ? item.meditationId.trim().slice(0, 400)
      : undefined;
  const meditationSource =
    item.meditationSource === "own" ||
    item.meditationSource === "community" ||
    item.meditationSource === "program"
      ? (item.meditationSource as JournalMeditationSource)
      : undefined;
  const snapRaw = item.meditationSnapshot;
  let meditationSnapshot: JournalMeditationSnapshot | undefined;
  if (snapRaw && typeof snapRaw === "object" && !Array.isArray(snapRaw)) {
    const s = snapRaw as Record<string, unknown>;
    if (typeof s.title === "string" && s.title.trim()) {
      meditationSnapshot = {
        title: s.title.trim().slice(0, 200),
        ...(typeof s.coverImageUrl === "string" || s.coverImageUrl === null
          ? { coverImageUrl: s.coverImageUrl as string | null }
          : {}),
        ...(typeof s.speakerName === "string" || s.speakerName === null
          ? { speakerName: s.speakerName as string | null }
          : {}),
        ...(typeof s.styleLabel === "string" || s.styleLabel === null
          ? { styleLabel: s.styleLabel as string | null }
          : {}),
        ...(typeof s.durationSeconds === "number" || s.durationSeconds === null
          ? { durationSeconds: s.durationSeconds as number | null }
          : {}),
        ...(typeof s.openHref === "string" || s.openHref === null
          ? { openHref: s.openHref as string | null }
          : {}),
      };
    }
  }
  const entryDate =
    typeof item.entryDate === "string" && item.entryDate.trim()
      ? item.entryDate.trim()
      : item.createdAt;
  return {
    id,
    entryDate,
    createdAt: item.createdAt,
    updatedAt: item.updatedAt,
    title: item.title,
    contentHtml: item.contentHtml,
    ...(kind ? { kind, gratitude: gratitude ?? ["", "", ""] } : {}),
    ...(mood ? { mood } : {}),
    ...(tags ? { tags } : {}),
    ...(importSource ? { importSource } : {}),
    ...(importBatchId ? { importBatchId } : {}),
    ...(sourceMetadata ? { sourceMetadata } : {}),
    ...(mediaRefs?.length ? { mediaRefs } : {}),
    ...(folderId ? { folderId } : {}),
    ...(meditationId ? { meditationId } : {}),
    ...(meditationSource ? { meditationSource } : {}),
    ...(meditationSnapshot ? { meditationSnapshot } : {}),
    ...(linksFromUnknown(item.links, id) ? { links: linksFromUnknown(item.links, id) } : {}),
  };
}

function mergeAllJournalItems(items: Record<string, unknown>[]): JournalStoreV2 {
  type Row = { entry: JournalEntry; updated: number };
  const rows: Row[] = [];
  for (const item of items) {
    const sk = item.sk;
    if (typeof sk !== "string" || !sk.startsWith("ENTRY#")) continue;
    const id = typeof item.id === "string" ? item.id : sk.slice("ENTRY#".length);
    const entry = journalEntryFromItem(item, id);
    if (!entry) continue;
    rows.push({
      updated: new Date(entry.updatedAt).getTime() || 0,
      entry,
    });
  }
  rows.sort((a, b) => b.updated - a.updated);
  const entries = rows.map((r) => r.entry);
  return {
    version: 2,
    activeEntryId: entries[0]?.id ?? null,
    entries,
  };
}

async function queryAllItems(
  table: string,
  ownerId: string,
): Promise<Record<string, unknown>[]> {
  const items: Record<string, unknown>[] = [];
  let startKey: Record<string, unknown> | undefined;
  do {
    const r = await ddb.send(
      new QueryCommand({
        TableName: table,
        KeyConditionExpression: "pk = :p",
        ExpressionAttributeValues: { ":p": ownerId },
        ...(startKey ? { ExclusiveStartKey: startKey } : {}),
      }),
    );
    for (const it of r.Items ?? []) items.push(it as Record<string, unknown>);
    startKey = r.LastEvaluatedKey as Record<string, unknown> | undefined;
  } while (startKey);
  return items;
}

function foldersFromUnknown(raw: unknown): JournalFolder[] | undefined {
  if (!Array.isArray(raw)) return undefined;
  const out: JournalFolder[] = [];
  const seen = new Set<string>();
  for (const row of raw) {
    if (!row || typeof row !== "object") continue;
    const o = row as Record<string, unknown>;
    if (typeof o.id !== "string" || !o.id.trim()) continue;
    const name = typeof o.name === "string" ? o.name.trim().slice(0, 40) : "";
    if (!name || seen.has(o.id)) continue;
    seen.add(o.id);
    out.push({ id: o.id.trim().slice(0, 80), name });
    if (out.length >= 40) break;
  }
  return out.length ? out : undefined;
}

function ddbItemsToStore(items: Record<string, unknown>[]): JournalStoreV2 | null {
  if (!items.length) return null;
  let activeEntryId: string | null = null;
  let folders: JournalFolder[] | undefined;
  type Row = { entry: JournalEntry; pos: number };
  const rows: Row[] = [];
  for (const item of items) {
    const sk = item.sk;
    if (sk === "META") {
      const ae = item.activeEntryId;
      activeEntryId =
        ae === null || typeof ae === "string" ? (ae as string | null) : null;
      folders = foldersFromUnknown(item.folders);
      continue;
    }
    if (typeof sk !== "string" || !sk.startsWith("ENTRY#")) continue;
    const id = typeof item.id === "string" ? item.id : sk.slice("ENTRY#".length);
    const entry = journalEntryFromItem(item, id);
    if (!entry) continue;
    const listPosition =
      typeof item.listPosition === "number" && Number.isFinite(item.listPosition)
        ? item.listPosition
        : 1e9;
    rows.push({
      pos: listPosition,
      entry,
    });
  }
  rows.sort((a, b) => a.pos - b.pos);
  return {
    version: 2,
    activeEntryId,
    entries: rows.map((r) => r.entry),
    ...(folders ? { folders } : {}),
  };
}

type BatchOp =
  | { op: "put"; item: Record<string, unknown> }
  | { op: "del"; pk: string; sk: string };

async function batchWriteAll(table: string, ops: BatchOp[]): Promise<void> {
  const chunkSize = 25;
  for (let i = 0; i < ops.length; i += chunkSize) {
    const slice = ops.slice(i, i + chunkSize);
    let requests = slice.map((op) =>
      op.op === "del"
        ? { DeleteRequest: { Key: { pk: op.pk, sk: op.sk } } }
        : { PutRequest: { Item: op.item } },
    );
    let attempt = 0;
    while (requests.length) {
      const res = await ddb.send(
        new BatchWriteCommand({
          RequestItems: { [table]: requests },
        }),
      );
      const un = res.UnprocessedItems?.[table];
      if (!un?.length) break;
      requests = un as typeof requests;
      attempt += 1;
      if (attempt > 12) {
        throw new Error("DynamoDB BatchWrite still has unprocessed items");
      }
      await sleep(Math.min(800, 40 * 2 ** attempt));
    }
  }
}

function validateStoreForWrite(store: JournalStoreV2): string | null {
  if (store.entries.length > MAX_ENTRIES) {
    return `Too many entries (max ${MAX_ENTRIES})`;
  }
  const ids = new Set<string>();
  for (const e of store.entries) {
    if (ids.has(e.id)) return `Duplicate entry id: ${e.id}`;
    ids.add(e.id);
    if (Buffer.byteLength(e.contentHtml, "utf-8") > MAX_ENTRY_CONTENT_BYTES) {
      return `Entry ${e.id} contentHtml exceeds ${MAX_ENTRY_CONTENT_BYTES} bytes; use POST /journal/voice for audio`;
    }
    if (Buffer.byteLength(e.title, "utf-8") > MAX_TITLE_BYTES) {
      return `Entry ${e.id} title too long`;
    }
  }
  if (
    store.activeEntryId != null &&
    !store.entries.some((x) => x.id === store.activeEntryId)
  ) {
    return "`activeEntryId` must refer to an entry in `entries` or be null";
  }
  return null;
}

async function persistStoreToDdb(
  table: string,
  ownerId: string,
  store: JournalStoreV2,
): Promise<void> {
  const err = validateStoreForWrite(store);
  if (err) throw new Error(err);

  const existing = await queryAllKeys(table, ownerId);
  const incomingIds = new Set(store.entries.map((e) => e.id));
  const ops: BatchOp[] = [];
  const nowIso = new Date().toISOString();

  for (const { pk, sk } of existing) {
    if (sk === SK_META) continue;
    if (sk.startsWith("ENTRY#")) {
      const id = sk.slice("ENTRY#".length);
      if (!incomingIds.has(id)) {
        ops.push({ op: "del", pk, sk });
        ops.push({
          op: "put",
          item: {
            pk,
            sk: tombstoneSk(id),
            id,
            deletedAt: nowIso,
          },
        });
      }
      continue;
    }
    if (sk.startsWith("TOMBSTONE#")) {
      const id = sk.slice("TOMBSTONE#".length);
      // Entry is back — drop the tombstone. Also prune ancient markers.
      if (incomingIds.has(id)) {
        ops.push({ op: "del", pk, sk });
      }
    }
  }

  store.entries.forEach((e, listPosition) => {
    const item: Record<string, unknown> = {
      pk: ownerId,
      sk: entrySk(e.id),
      id: e.id,
      entryDate: e.entryDate || e.createdAt,
      createdAt: e.createdAt,
      updatedAt: e.updatedAt,
      title: e.title,
      contentHtml: e.contentHtml,
      listPosition,
    };
    if (e.kind === "gratitude") {
      item.kind = "gratitude";
      item.gratitude = gratitudeFromUnknown(e.gratitude) ?? ["", "", ""];
    }
    if (typeof e.mood === "string" && e.mood.trim()) {
      item.mood = e.mood.trim().slice(0, 32);
    }
    if (Array.isArray(e.tags)) {
      const tags = e.tags
        .filter((t): t is string => typeof t === "string")
        .map((t) => t.trim().slice(0, 32))
        .filter(Boolean)
        .slice(0, 16);
      if (tags.length) item.tags = tags;
    }
    if (typeof e.importSource === "string" && e.importSource.trim()) {
      item.importSource = e.importSource.trim().slice(0, 32);
    }
    if (typeof e.importBatchId === "string" && e.importBatchId.trim()) {
      item.importBatchId = e.importBatchId.trim().slice(0, 80);
    }
  if (
      e.sourceMetadata &&
      typeof e.sourceMetadata === "object" &&
      !Array.isArray(e.sourceMetadata)
    ) {
      const raw = JSON.stringify(e.sourceMetadata);
      if (Buffer.byteLength(raw, "utf-8") <= 16 * 1024) {
        item.sourceMetadata = e.sourceMetadata;
      }
    }
    if (Array.isArray(e.mediaRefs)) {
      const refs = e.mediaRefs
        .filter((t): t is string => typeof t === "string")
        .map((t) => t.slice(0, 512))
        .filter(Boolean)
        .slice(0, 64);
      if (refs.length) item.mediaRefs = refs;
    }
    if (typeof e.folderId === "string" && e.folderId.trim()) {
      item.folderId = e.folderId.trim().slice(0, 80);
    }
    if (typeof e.meditationId === "string" && e.meditationId.trim()) {
      item.meditationId = e.meditationId.trim().slice(0, 400);
    }
    if (
      e.meditationSource === "own" ||
      e.meditationSource === "community" ||
      e.meditationSource === "program"
    ) {
      item.meditationSource = e.meditationSource;
    }
    if (
      e.meditationSnapshot &&
      typeof e.meditationSnapshot === "object" &&
      !Array.isArray(e.meditationSnapshot) &&
      typeof e.meditationSnapshot.title === "string" &&
      e.meditationSnapshot.title.trim()
    ) {
      const snap = e.meditationSnapshot;
      const meditationSnapshot: JournalMeditationSnapshot = {
        title: snap.title.trim().slice(0, 200),
        ...(typeof snap.coverImageUrl === "string" || snap.coverImageUrl === null
          ? { coverImageUrl: snap.coverImageUrl }
          : {}),
        ...(typeof snap.speakerName === "string" || snap.speakerName === null
          ? { speakerName: snap.speakerName }
          : {}),
        ...(typeof snap.styleLabel === "string" || snap.styleLabel === null
          ? { styleLabel: snap.styleLabel }
          : {}),
        ...(typeof snap.durationSeconds === "number" ||
        snap.durationSeconds === null
          ? { durationSeconds: snap.durationSeconds }
          : {}),
        ...(typeof snap.openHref === "string" || snap.openHref === null
          ? { openHref: snap.openHref }
          : {}),
      };
      item.meditationSnapshot = meditationSnapshot;
    }
    const links = linksFromUnknown(e.links, e.id);
    if (links) item.links = links;
    ops.push({
      op: "put",
      item,
    });
    // Revive: clear any deletion marker for this id.
    ops.push({
      op: "del",
      pk: ownerId,
      sk: tombstoneSk(e.id),
    });
  });

  ops.push({
    op: "put",
    item: {
      pk: ownerId,
      sk: SK_META,
      activeEntryId: store.activeEntryId,
      updatedAt: nowIso,
      ...(foldersFromUnknown(store.folders)
        ? { folders: foldersFromUnknown(store.folders) }
        : {}),
    },
  });

  await batchWriteAll(table, ops);
}

async function tryMigrateLegacyS3Json(
  bucket: string,
  table: string,
  ownerId: string,
): Promise<JournalStoreV2 | null> {
  try {
    const out = await s3.send(
      new GetObjectCommand({
        Bucket: bucket,
        Key: legacyStoreKey(ownerId),
      }),
    );
    const raw = await out.Body?.transformToString("utf-8");
    if (!raw) return null;
    let parsed: unknown;
    try {
      parsed = JSON.parse(raw) as unknown;
    } catch {
      return null;
    }
    if (!isStoreV2(parsed)) return null;
    await persistStoreToDdb(table, ownerId, parsed);
    try {
      await s3.send(
        new DeleteObjectCommand({
          Bucket: bucket,
          Key: legacyStoreKey(ownerId),
        }),
      );
    } catch {
      /* migrated data is in DDB; S3 delete is best-effort */
    }
    return parsed;
  } catch (e: unknown) {
    const name =
      e && typeof e === "object" && "name" in e ? String((e as { name: string }).name) : "";
    const status =
      e && typeof e === "object" && "$metadata" in e
        ? (e as { $metadata?: { httpStatusCode?: number } }).$metadata?.httpStatusCode
        : undefined;
    if (name === "NoSuchKey" || status === 404) return null;
    throw e;
  }
}

// Was: export async function handler(  (wrapped for guest-source mirror)
async function handlerImpl(
  event: APIGatewayProxyEventV2,
): Promise<APIGatewayProxyStructuredResultV2> {
  const method = event.requestContext.http.method;
  if (method === "OPTIONS") return options();

  const table = process.env.JOURNAL_TABLE_NAME?.trim();
  if (!table) {
    return json(500, { error: "JOURNAL_TABLE_NAME is not set" });
  }

  if (method === "GET") {
    const user = await optionalUserJson(event);
    // Guests without a JWT use local demo / device journal only — never scan every owner's store.
    // Continue as guest has a JWT and uses the same cloud path as any account.
    if (!user) {
      return json(200, { store: null, serverTime: new Date().toISOString() });
    }
    const ownerId = user.sub;
    const sinceRaw =
      event.queryStringParameters?.since?.trim() ||
      event.queryStringParameters?.lastPulledAt?.trim() ||
      "";
    const sinceMs = sinceRaw ? Date.parse(sinceRaw) : NaN;
    const wantDelta = Number.isFinite(sinceMs) && sinceMs > 0;
    const serverTime = new Date().toISOString();
    try {
      const items = await queryAllItems(table, ownerId);
      if (items.length) {
        if (wantDelta) {
          const changes: JournalEntry[] = [];
          const deletedIds: string[] = [];
          let activeEntryId: string | null = null;
          let folders: JournalFolder[] | undefined;
          const tombstoneCutoff = Date.now() - TOMBSTONE_TTL_MS;
          for (const item of items) {
            const sk = item.sk;
            if (sk === SK_META) {
              const ae = item.activeEntryId;
              activeEntryId =
                ae === null || typeof ae === "string"
                  ? (ae as string | null)
                  : null;
              folders = foldersFromUnknown(item.folders);
              continue;
            }
            if (typeof sk !== "string") continue;
            if (sk.startsWith("ENTRY#")) {
              const id =
                typeof item.id === "string" ? item.id : sk.slice("ENTRY#".length);
              const entry = journalEntryFromItem(item, id);
              if (!entry) continue;
              const updated = Date.parse(entry.updatedAt) || 0;
              if (updated > sinceMs) changes.push(entry);
              continue;
            }
            if (sk.startsWith("TOMBSTONE#")) {
              const id =
                typeof item.id === "string"
                  ? item.id
                  : sk.slice("TOMBSTONE#".length);
              const deletedAt =
                typeof item.deletedAt === "string"
                  ? Date.parse(item.deletedAt)
                  : NaN;
              if (!Number.isFinite(deletedAt)) continue;
              if (deletedAt < tombstoneCutoff) continue;
              if (deletedAt > sinceMs && id) deletedIds.push(id);
            }
          }
          return json(200, {
            delta: true,
            serverTime,
            changes,
            deletedIds,
            activeEntryId,
            ...(folders ? { folders } : {}),
          });
        }
        const store = ddbItemsToStore(items);
        return json(200, {
          store: store ?? { version: 2, activeEntryId: null, entries: [] },
          serverTime,
        });
      }
      const bucket = process.env.MEDIA_BUCKET_NAME?.trim();
      if (bucket) {
        const migrated = await tryMigrateLegacyS3Json(bucket, table, ownerId);
        if (migrated) {
          return json(200, { store: migrated, serverTime });
        }
      }
      return json(200, { store: null, serverTime });
    } catch (e) {
      const msg = e instanceof Error ? e.message : "Read failed";
      return json(500, { error: msg });
    }
  }

  if (method !== "PUT") {
    return json(405, { error: "Method not allowed" });
  }

  let bodyRaw = event.body ?? "";
  if (event.isBase64Encoded && bodyRaw) {
    bodyRaw = Buffer.from(bodyRaw, "base64").toString("utf-8");
  }
  const byteLen = Buffer.byteLength(bodyRaw, "utf-8");
  if (byteLen > MAX_REQUEST_BODY_BYTES) {
    return json(413, {
      error: `Journal request too large (${byteLen} bytes). Max ${MAX_REQUEST_BODY_BYTES}. Upload voice via POST /journal/voice and use URLs in HTML.`,
    });
  }

  // const auth = await requireUserJson(event);
  const auth = await requireWritableUserJson(event);
  if ("statusCode" in auth) return auth;
  const ownerId = (auth as { sub: string; email?: string }).sub;
  const ownerEmail = (auth as { sub: string; email?: string }).email;

  let body: { store?: unknown };
  try {
    body = JSON.parse(bodyRaw || "{}") as { store?: unknown };
  } catch {
    return json(400, { error: "Invalid JSON body" });
  }

  if (!isStoreV2(body.store)) {
    return json(400, { error: "`store` must be a v2 journal object with entries[]" });
  }

  try {
    const err = validateStoreForWrite(body.store);
    if (err) return json(400, { error: err });
    // Never let an empty PUT delete all ENTRY# rows for an account that already
    // has journal content (client bug / race). Explicit empty wipe is not supported.
    if (body.store.entries.length === 0) {
      const existing = await queryAllKeys(table, ownerId);
      const hasEntries = existing.some((k) => k.sk.startsWith("ENTRY#"));
      if (hasEntries) {
        return json(409, {
          error: "Refusing to overwrite journal store with empty payload",
        });
      }
    }
    await persistStoreToDdb(table, ownerId, body.store);
  } catch (e) {
    const msg = e instanceof Error ? e.message : "Write failed";
    if (msg.startsWith("Too many") || msg.includes("contentHtml") || msg.includes("title")) {
      return json(400, { error: msg });
    }
    if (msg.includes("activeEntryId")) return json(400, { error: msg });
    return json(500, { error: msg });
  }

  scheduleIndexJournalStore(ownerEmail, body.store.entries);

  return json(200, { ok: true });
}

/** guest-source@ writes are mirrored to guest@ (async, never blocks). */
// Was: export const handler = withGuestSourceMirror(handlerImpl, {
//   surface: "journal",
// });
export const handler = withGuestDateShift(
  withGuestSourceMirror(handlerImpl, {
    surface: "journal",
  }),
  { surface: "journal-store" },
);
