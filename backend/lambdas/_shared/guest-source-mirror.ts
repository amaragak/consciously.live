/**
 * guest-source@consciously.live — admin-only, fully editable twin of guest@.
 *
 *   seed   : guest@         → guest-source@  (one-off, re-runnable)
 *   live   : guest-source@  → guest@         (async, triggered by every write)
 *   resync : guest-source@  → guest@         (admin wipe + full copy)
 *
 * Copy only — AI artifacts (scripts, audio, images, text) are copied as-is and
 * never regenerated for guest@. Audio objects (.m4a / .mp3 as stored) are
 * copied byte-for-byte; nothing is transcoded.
 *
 * guest-source is deliberately NOT isGuestEmail(): it must stay writable.
 * guest@ sessions stay read-only via guest-readonly; this module (live mirror /
 * resync) is the only intentional bulk writer to guest@.
 */

import { DynamoDBClient } from "@aws-sdk/client-dynamodb";
import {
  BatchWriteCommand,
  DynamoDBDocumentClient,
  GetCommand,
  PutCommand,
  QueryCommand,
  UpdateCommand,
} from "@aws-sdk/lib-dynamodb";
import {
  CopyObjectCommand,
  DeleteObjectsCommand,
  GetObjectCommand,
  PutObjectCommand,
  S3Client,
  type _Object,
} from "@aws-sdk/client-s3";
import { InvokeCommand, LambdaClient } from "@aws-sdk/client-lambda";
import { randomUUID } from "crypto";
import {
  GUEST_PUBLIC_EMAIL,
  GUEST_SOURCE_EMAIL,
  isGuestSourceEmail,
} from "./guest-account-types";
import {
  ensureGuestCognitoUser,
  generateStrongPassword,
  getGuestSourceAccountPassword,
  putGuestSourceAccountPassword,
} from "./guest-cognito";
import { listAllS3Objects } from "./s3-list-all";
import { clearGuestDateShiftAnchorCache } from "./guest-date-shift";

const ddb = DynamoDBDocumentClient.from(new DynamoDBClient({}), {
  marshallOptions: { removeUndefinedValues: true },
});
const s3 = new S3Client({});

export type MirrorDirection = "seed" | "resync" | "live";

export const GUEST_SOURCE_DISPLAY_NAME = "Guest source";

/** Ideate sk on the guest-source partition holding the mirror mapping. */
export const GUEST_SOURCE_MIRROR_MAP_SK = "GUEST_SOURCE_MIRROR_MAP";
/** Pseudo-partition (not a userId) with the mirror lock + pending counter. */
const MIRROR_STATE_PK = "GUEST_SOURCE_MIRROR#STATE";
const MIRROR_STATE_SK = "STATE";
const RESERVED_IDEATE_SKS = new Set([GUEST_SOURCE_MIRROR_MAP_SK]);

/** Per-user S3 prefixes: `<prefix>/<userId>/…`. */
export const MIRROR_S3_PREFIXES = [
  "meditations",
  "meditation-covers",
  "drafts",
  "journal-transcriptions",
  "journal/voice",
  "ideate/vision",
  "programs",
] as const;

/** Text sidecars that may embed the owner id — rewritten while copying. */
const TEXT_REWRITE_EXT = /\.(json|m3u8|vtt|txt|srt)$/i;
const TEXT_REWRITE_MAX_BYTES = 2 * 1024 * 1024;

/** Row attrs that must stay unique across accounts (GSI lookups). */
const STRIP_ANALYTICS_ATTRS = [
  "shareToken",
  "listenSlug",
  "listenListed",
  "listenListedAt",
];

type TableSpec = {
  name: string;
  env: string;
  /** Partition key for a user in this table. */
  pk: (userId: string) => string;
  kind?: "ideate" | "analytics";
};

const TABLE_SPECS: TableSpec[] = [
  { name: "journal", env: "JOURNAL_TABLE_NAME", pk: (u) => u },
  { name: "ideate", env: "IDEATE_TABLE_NAME", pk: (u) => u, kind: "ideate" },
  { name: "assistantChat", env: "ASSISTANT_CHAT_TABLE_NAME", pk: (u) => u },
  { name: "insights", env: "JOURNAL_INSIGHTS_TABLE_NAME", pk: (u) => u },
  { name: "habits", env: "HABITS_TABLE_NAME", pk: (u) => u },
  {
    name: "analytics",
    env: "MEDITATION_ANALYTICS_TABLE_NAME",
    pk: (u) => `USER#${u}`,
    kind: "analytics",
  },
  {
    name: "listenerMix",
    env: "MEDITATION_LISTENER_MIX_TABLE_NAME",
    pk: (u) => `USER#${u}`,
  },
];

function usersTable(): string {
  const t = process.env.USERS_TABLE_NAME?.trim();
  if (!t) throw new Error("USERS_TABLE_NAME is not set");
  return t;
}

function ideateTable(): string {
  const t = process.env.IDEATE_TABLE_NAME?.trim();
  if (!t) throw new Error("IDEATE_TABLE_NAME is not set");
  return t;
}

function mediaBucket(): string | null {
  return process.env.MEDIA_BUCKET_NAME?.trim() || null;
}

function tableNameFor(spec: TableSpec): string | null {
  return process.env[spec.env]?.trim() || null;
}

// ---------------------------------------------------------------------------
// Identity
// ---------------------------------------------------------------------------

export type MirrorUser = { userId: string; email: string };

async function resolveUserByEmail(email: string): Promise<MirrorUser | null> {
  const got = await ddb.send(
    new GetCommand({ TableName: usersTable(), Key: { email } }),
  );
  const id = got.Item?.userId;
  if (typeof id !== "string" || !id.trim()) return null;
  return { userId: id.trim(), email };
}

/** guest@ → {userId,email}. Throws if the public guest is not seeded. */
export async function resolveGuestPublicUser(): Promise<MirrorUser> {
  const u = await resolveUserByEmail(GUEST_PUBLIC_EMAIL);
  if (!u) throw new Error(`${GUEST_PUBLIC_EMAIL} is not set up (no Users row)`);
  return u;
}

/** guest-source@ → {userId,email}. Throws if ensureGuestSourceAccount hasn't run. */
export async function resolveGuestSourceUser(): Promise<MirrorUser> {
  const u = await resolveUserByEmail(GUEST_SOURCE_EMAIL);
  if (!u) {
    throw new Error(`${GUEST_SOURCE_EMAIL} is not set up — run ensure first`);
  }
  return u;
}

export type EnsureGuestSourceResult = {
  email: string;
  userId: string;
  createdRow: boolean;
  password: string;
};

/**
 * Cognito user + Users row for guest-source@. Idempotent. Never sets
 * isGuestAccount (the account must stay writable and show no guest UI).
 */
export async function ensureGuestSourceAccount(): Promise<EnsureGuestSourceResult> {
  let password = "";
  try {
    password = await getGuestSourceAccountPassword();
  } catch {
    password = "";
  }
  if (!password) {
    password = generateStrongPassword();
    await putGuestSourceAccountPassword(password);
  }

  await ensureGuestCognitoUser({
    email: GUEST_SOURCE_EMAIL,
    displayName: GUEST_SOURCE_DISPLAY_NAME,
    password,
  });

  const table = usersTable();
  const existing = await ddb.send(
    new GetCommand({ TableName: table, Key: { email: GUEST_SOURCE_EMAIL } }),
  );
  const now = new Date().toISOString();
  const existingId =
    typeof existing.Item?.userId === "string" && existing.Item.userId.trim()
      ? existing.Item.userId.trim()
      : "";
  const userId = existingId || randomUUID();

  await ddb.send(
    new UpdateCommand({
      TableName: table,
      Key: { email: GUEST_SOURCE_EMAIL },
      UpdateExpression:
        "SET userId = if_not_exists(userId, :uid), " +
        "createdAt = if_not_exists(createdAt, :now), " +
        "displayName = if_not_exists(displayName, :dn), " +
        "updatedAt = :now, isGuestSourceAccount = :t, isTestAccount = :t, " +
        "#plan = if_not_exists(#plan, :paid), " +
        "#role = if_not_exists(#role, :user) " +
        // Must never look like a guest session.
        "REMOVE isGuestAccount",
      ExpressionAttributeNames: { "#plan": "plan", "#role": "role" },
      ExpressionAttributeValues: {
        ":uid": userId,
        ":now": now,
        ":dn": GUEST_SOURCE_DISPLAY_NAME,
        ":t": true,
        ":paid": "paid",
        ":user": "user",
      },
    }),
  );

  return {
    email: GUEST_SOURCE_EMAIL,
    userId,
    createdRow: !existingId,
    password,
  };
}

// ---------------------------------------------------------------------------
// Rewrite helpers
// ---------------------------------------------------------------------------

/** Deep-replace `fromId` with `toId` in every string value (keys, URLs, JSON). */
export function deepRewriteIds<T>(value: T, fromId: string, toId: string): T {
  if (typeof value === "string") {
    return (value.includes(fromId)
      ? value.split(fromId).join(toId)
      : value) as unknown as T;
  }
  if (Array.isArray(value)) {
    return value.map((v) => deepRewriteIds(v, fromId, toId)) as unknown as T;
  }
  if (value instanceof Set) {
    return new Set(
      [...value].map((v) => deepRewriteIds(v, fromId, toId)),
    ) as unknown as T;
  }
  if (value && typeof value === "object") {
    const out: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(value as Record<string, unknown>)) {
      out[k] = deepRewriteIds(v, fromId, toId);
    }
    return out as T;
  }
  return value;
}

function stableStringify(v: unknown): string {
  if (v instanceof Set) return stableStringify([...v].sort());
  if (Array.isArray(v)) return `[${v.map(stableStringify).join(",")}]`;
  if (v && typeof v === "object") {
    const o = v as Record<string, unknown>;
    return `{${Object.keys(o)
      .sort()
      .map((k) => `${JSON.stringify(k)}:${stableStringify(o[k])}`)
      .join(",")}}`;
  }
  return JSON.stringify(v) ?? "null";
}

// ---------------------------------------------------------------------------
// Dynamo partition copy
// ---------------------------------------------------------------------------

type Item = Record<string, unknown>;

async function queryPartition(table: string, pk: string): Promise<Item[]> {
  const items: Item[] = [];
  let startKey: Record<string, unknown> | undefined;
  do {
    const r = await ddb.send(
      new QueryCommand({
        TableName: table,
        KeyConditionExpression: "pk = :p",
        ExpressionAttributeValues: { ":p": pk },
        ConsistentRead: true,
        ExclusiveStartKey: startKey,
      }),
    );
    items.push(...((r.Items ?? []) as Item[]));
    startKey = r.LastEvaluatedKey as Record<string, unknown> | undefined;
  } while (startKey);
  return items;
}

async function countPartition(table: string, pk: string): Promise<number> {
  let n = 0;
  let startKey: Record<string, unknown> | undefined;
  do {
    const r = await ddb.send(
      new QueryCommand({
        TableName: table,
        KeyConditionExpression: "pk = :p",
        ExpressionAttributeValues: { ":p": pk },
        Select: "COUNT",
        ConsistentRead: true,
        ExclusiveStartKey: startKey,
      }),
    );
    n += r.Count ?? 0;
    startKey = r.LastEvaluatedKey as Record<string, unknown> | undefined;
  } while (startKey);
  return n;
}

async function batchWrite(
  table: string,
  requests: Array<
    | { PutRequest: { Item: Item } }
    | { DeleteRequest: { Key: Record<string, unknown> } }
  >,
): Promise<void> {
  for (let i = 0; i < requests.length; i += 25) {
    let pending = requests.slice(i, i + 25);
    for (let tries = 0; pending.length && tries < 8; tries++) {
      const out = await ddb.send(
        new BatchWriteCommand({ RequestItems: { [table]: pending } }),
      );
      pending = (out.UnprocessedItems?.[table] ?? []) as typeof pending;
      if (pending.length) {
        await new Promise((r) => setTimeout(r, 100 * 2 ** tries));
      }
    }
    if (pending.length) {
      throw new Error(`batchWrite ${table}: ${pending.length} unprocessed`);
    }
  }
}

function isReservedSk(spec: TableSpec, sk: unknown): boolean {
  return spec.kind === "ideate" && RESERVED_IDEATE_SKS.has(String(sk));
}

export type PartitionResult = {
  from: number;
  to: number;
  written: number;
  deleted: number;
};

/**
 * Copy one partition fromUser → toUser.
 *  - wipeFirst: delete every target row first (seed / resync).
 *  - always: target rows missing from the source are deleted (so deletes
 *    propagate and the copy is exactly idempotent).
 *  - unchanged rows are not rewritten.
 */
async function syncPartition(
  spec: TableSpec,
  table: string,
  fromUserId: string,
  toUserId: string,
  opts: { wipeFirst: boolean; preserveStoreAttrs: string[] },
): Promise<PartitionResult> {
  const fromPk = spec.pk(fromUserId);
  const toPk = spec.pk(toUserId);

  const sourceItems = (await queryPartition(table, fromPk)).filter(
    (it) => !isReservedSk(spec, it.sk),
  );
  let targetItems = (await queryPartition(table, toPk)).filter(
    (it) => !isReservedSk(spec, it.sk),
  );

  // Attributes on the target STORE row that must survive (guest@ device seed).
  const preserved: Record<string, unknown> = {};
  if (spec.kind === "ideate" && opts.preserveStoreAttrs.length) {
    const targetStore = targetItems.find((it) => it.sk === "STORE");
    if (targetStore) {
      for (const a of opts.preserveStoreAttrs) {
        if (a in targetStore) preserved[a] = targetStore[a];
      }
    }
  }

  let deleted = 0;
  if (opts.wipeFirst && targetItems.length) {
    await batchWrite(
      table,
      targetItems.map((it) => ({
        DeleteRequest: { Key: { pk: it.pk, sk: it.sk } },
      })),
    );
    deleted += targetItems.length;
    targetItems = [];
  }

  const targetBySk = new Map(targetItems.map((it) => [String(it.sk), it]));
  const nextItems: Item[] = [];
  for (const src of sourceItems) {
    const rewritten = deepRewriteIds(src, fromUserId, toUserId) as Item;
    rewritten.pk = toPk;
    if (spec.kind === "analytics") {
      for (const a of STRIP_ANALYTICS_ATTRS) delete rewritten[a];
    }
    if (spec.kind === "ideate" && rewritten.sk === "STORE") {
      for (const a of opts.preserveStoreAttrs) {
        if (a in preserved) rewritten[a] = preserved[a];
        else if (opts.preserveStoreAttrs.length) delete rewritten[a];
      }
    }
    nextItems.push(rewritten);
  }

  const puts: Item[] = [];
  for (const it of nextItems) {
    const cur = targetBySk.get(String(it.sk));
    if (!cur || stableStringify(cur) !== stableStringify(it)) puts.push(it);
  }
  if (puts.length) {
    await batchWrite(
      table,
      puts.map((Item) => ({ PutRequest: { Item } })),
    );
  }

  const nextSks = new Set(nextItems.map((it) => String(it.sk)));
  const stale = targetItems.filter((it) => !nextSks.has(String(it.sk)));
  if (stale.length) {
    await batchWrite(
      table,
      stale.map((it) => ({
        DeleteRequest: { Key: { pk: it.pk, sk: it.sk } },
      })),
    );
    deleted += stale.length;
  }

  return {
    from: sourceItems.length,
    to: nextItems.length,
    written: puts.length,
    deleted,
  };
}

// ---------------------------------------------------------------------------
// S3 copy
// ---------------------------------------------------------------------------

export type S3Result = {
  from: number;
  to: number;
  copied: number;
  deleted: number;
  byPrefix: Record<string, { from: number; to: number }>;
};

function copySourceHeader(bucket: string, key: string): string {
  return `${bucket}/${key.split("/").map(encodeURIComponent).join("/")}`;
}

async function deleteKeys(bucket: string, keys: string[]): Promise<void> {
  for (let i = 0; i < keys.length; i += 1000) {
    const chunk = keys.slice(i, i + 1000);
    const out = await s3.send(
      new DeleteObjectsCommand({
        Bucket: bucket,
        Delete: { Objects: chunk.map((Key) => ({ Key })), Quiet: true },
      }),
    );
    if (out.Errors?.length) {
      throw new Error(
        `S3 delete errors: ${out.Errors.map((e) => `${e.Key}:${e.Code}`).join(", ")}`,
      );
    }
  }
}

async function copyOneObject(
  bucket: string,
  fromKey: string,
  toKey: string,
  size: number,
  fromUserId: string,
  toUserId: string,
): Promise<void> {
  if (TEXT_REWRITE_EXT.test(fromKey) && size <= TEXT_REWRITE_MAX_BYTES) {
    const got = await s3.send(
      new GetObjectCommand({ Bucket: bucket, Key: fromKey }),
    );
    const text = (await got.Body?.transformToString("utf-8")) ?? "";
    if (text.includes(fromUserId)) {
      await s3.send(
        new PutObjectCommand({
          Bucket: bucket,
          Key: toKey,
          Body: text.split(fromUserId).join(toUserId),
          ContentType: got.ContentType,
          CacheControl: got.CacheControl,
        }),
      );
      return;
    }
  }
  await s3.send(
    new CopyObjectCommand({
      Bucket: bucket,
      Key: toKey,
      CopySource: copySourceHeader(bucket, fromKey),
    }),
  );
}

function relativeKey(obj: _Object, prefix: string): string {
  return (obj.Key ?? "").slice(prefix.length);
}

async function syncS3(
  fromUserId: string,
  toUserId: string,
  opts: { wipeFirst: boolean },
): Promise<S3Result> {
  const bucket = mediaBucket();
  const result: S3Result = {
    from: 0,
    to: 0,
    copied: 0,
    deleted: 0,
    byPrefix: {},
  };
  if (!bucket) return result;

  for (const p of MIRROR_S3_PREFIXES) {
    const fromPrefix = `${p}/${fromUserId}/`;
    const toPrefix = `${p}/${toUserId}/`;
    const fromObjs = await listAllS3Objects(s3, bucket, fromPrefix);
    let toObjs = await listAllS3Objects(s3, bucket, toPrefix);

    if (opts.wipeFirst && toObjs.length) {
      await deleteKeys(
        bucket,
        toObjs.map((o) => o.Key!).filter(Boolean),
      );
      result.deleted += toObjs.length;
      toObjs = [];
    }

    const toByRel = new Map(toObjs.map((o) => [relativeKey(o, toPrefix), o]));
    const fromRels = new Set<string>();
    for (const o of fromObjs) {
      if (!o.Key || o.Key.endsWith("/")) {
        // folder marker objects: keep as markers
        if (!o.Key) continue;
      }
      const rel = relativeKey(o, fromPrefix);
      fromRels.add(rel);
      const cur = toByRel.get(rel);
      const textRewrite =
        TEXT_REWRITE_EXT.test(o.Key) &&
        (o.Size ?? 0) <= TEXT_REWRITE_MAX_BYTES;
      const same =
        cur &&
        !textRewrite &&
        cur.Size === o.Size &&
        cur.ETag === o.ETag;
      if (same) continue;
      await copyOneObject(
        bucket,
        o.Key,
        `${toPrefix}${rel}`,
        o.Size ?? 0,
        fromUserId,
        toUserId,
      );
      result.copied += 1;
    }

    const stale = toObjs.filter(
      (o) => o.Key && !fromRels.has(relativeKey(o, toPrefix)),
    );
    if (stale.length) {
      await deleteKeys(bucket, stale.map((o) => o.Key!));
      result.deleted += stale.length;
    }

    result.byPrefix[p] = { from: fromObjs.length, to: fromObjs.length };
    result.from += fromObjs.length;
    result.to += fromObjs.length;
  }
  return result;
}

async function countS3(userId: string): Promise<{
  total: number;
  byPrefix: Record<string, number>;
}> {
  const bucket = mediaBucket();
  const byPrefix: Record<string, number> = {};
  let total = 0;
  if (!bucket) return { total, byPrefix };
  for (const p of MIRROR_S3_PREFIXES) {
    const objs = await listAllS3Objects(s3, bucket, `${p}/${userId}/`);
    byPrefix[p] = objs.length;
    total += objs.length;
  }
  return { total, byPrefix };
}

// ---------------------------------------------------------------------------
// Account content copy
// ---------------------------------------------------------------------------

export type CopyCounts = {
  direction: MirrorDirection;
  tables: Record<string, { from: number; to: number }>;
  s3: {
    from: number;
    to: number;
    copied: number;
    deleted: number;
    byPrefix: Record<string, { from: number; to: number }>;
  };
  skippedTables: string[];
  usersAppSettingsCopied: boolean;
  startedAt: string;
  finishedAt: string;
};

/**
 * consciously-guest-no-settings-v2 — the mirror skips account/auth. The ONLY
 * Users-row attribute copied is `appSettings` (preferences such as narrator
 * voice; no email / username / password / sessions / tokens / role / guest
 * flags / billing / subscription / notification tokens). Everything else on the
 * Users row is untouched. Shared guests also can't read it back (GET /settings
 * returns empty defaults for guest@ / guestNN).
 */
async function copyUsersAppSettings(
  fromEmail: string,
  toEmail: string,
): Promise<boolean> {
  const table = usersTable();
  const got = await ddb.send(
    new GetCommand({ TableName: table, Key: { email: fromEmail } }),
  );
  const appSettings = got.Item?.appSettings;
  if (!appSettings || typeof appSettings !== "object") return false;
  await ddb.send(
    new UpdateCommand({
      TableName: table,
      Key: { email: toEmail },
      UpdateExpression: "SET appSettings = :a, updatedAt = :u",
      ExpressionAttributeValues: {
        ":a": appSettings,
        ":u": new Date().toISOString(),
      },
    }),
  );
  return true;
}

function assertDirection(
  direction: MirrorDirection,
  fromUserId: string,
  toUserId: string,
  pub: MirrorUser,
  src: MirrorUser,
): void {
  if (fromUserId === toUserId) throw new Error("copyAccountContent: from === to");
  if (direction === "seed") {
    if (fromUserId !== pub.userId || toUserId !== src.userId) {
      throw new Error("seed must copy guest@ → guest-source@");
    }
    return;
  }
  if (fromUserId !== src.userId || toUserId !== pub.userId) {
    throw new Error(`${direction} must copy guest-source@ → guest@`);
  }
}

/**
 * Copy every product partition + media object from one account to another.
 *  seed   : wipe target (guest-source@) then copy guest@ over it.
 *  resync : wipe target (guest@) then copy guest-source@ over it.
 *  live   : upsert + prune per partition (no wipe) so guest@ is never empty.
 */
export async function copyAccountContent(params: {
  fromUserId: string;
  toUserId: string;
  direction: MirrorDirection;
}): Promise<CopyCounts> {
  const { fromUserId, toUserId, direction } = params;
  const [pub, src] = await Promise.all([
    resolveGuestPublicUser(),
    resolveGuestSourceUser(),
  ]);
  assertDirection(direction, fromUserId, toUserId, pub, src);

  const startedAt = new Date().toISOString();
  const wipeFirst = direction !== "live";
  // guest@'s Reset-seeded device seed must survive resync / live mirrors.
  const preserveStoreAttrs = toUserId === pub.userId ? ["guestDeviceSeed"] : [];

  const tables: CopyCounts["tables"] = {};
  const skippedTables: string[] = [];

  for (const spec of TABLE_SPECS) {
    const table = tableNameFor(spec);
    if (!table) {
      skippedTables.push(spec.name);
      continue;
    }
    const r = await syncPartition(spec, table, fromUserId, toUserId, {
      wipeFirst,
      preserveStoreAttrs,
    });
    tables[spec.name] = { from: r.from, to: r.to };
    console.log(
      `[guest-source-mirror] ${direction} ${spec.name}: from=${r.from} to=${r.to} written=${r.written} deleted=${r.deleted}`,
    );
  }

  const s3r = await syncS3(fromUserId, toUserId, { wipeFirst });
  console.log(
    `[guest-source-mirror] ${direction} s3: from=${s3r.from} to=${s3r.to} copied=${s3r.copied} deleted=${s3r.deleted}`,
  );

  const fromEmail = fromUserId === pub.userId ? pub.email : src.email;
  const toEmail = toUserId === pub.userId ? pub.email : src.email;
  const usersAppSettingsCopied = await copyUsersAppSettings(fromEmail, toEmail);

  const counts: CopyCounts = {
    direction,
    tables,
    s3: {
      from: s3r.from,
      to: s3r.to,
      copied: s3r.copied,
      deleted: s3r.deleted,
      byPrefix: s3r.byPrefix,
    },
    skippedTables,
    usersAppSettingsCopied,
    startedAt,
    finishedAt: new Date().toISOString(),
  };

  await writeMirrorMap({
    sourceUserId: src.userId,
    guestUserId: pub.userId,
    direction,
    counts,
    full: direction !== "live",
  });
  // guest@ content changed → guest date-shift anchors are stale
  // (consciously-guest-recent-dates-v3). Only when guest@ was written.
  if (toUserId === pub.userId) clearGuestDateShiftAnchorCache(pub.userId);
  return counts;
}

// ---------------------------------------------------------------------------
// Mapping row
// ---------------------------------------------------------------------------

export type MirrorMap = {
  sourceUserId: string;
  guestUserId: string;
  /** Rule used to rewrite S3 keys / CDN URLs: `<prefix>/<source>/…` → `<prefix>/<guest>/…`. */
  s3KeyRule: {
    prefixes: readonly string[];
    sourceSegment: string;
    guestSegment: string;
  };
  lastFullCopyAt?: string;
  lastFullCopyDirection?: MirrorDirection;
  lastLiveMirrorAt?: string;
  lastCounts?: CopyCounts;
  /** Same sk / ids are kept under the new pk, so no per-row id map is needed. */
  idMap?: Record<string, string>;
};

async function writeMirrorMap(p: {
  sourceUserId: string;
  guestUserId: string;
  direction: MirrorDirection;
  counts: CopyCounts;
  full: boolean;
}): Promise<void> {
  const now = new Date().toISOString();
  const prev = await getMirrorMap(p.sourceUserId);
  const next: MirrorMap = {
    sourceUserId: p.sourceUserId,
    guestUserId: p.guestUserId,
    s3KeyRule: {
      prefixes: MIRROR_S3_PREFIXES,
      sourceSegment: p.sourceUserId,
      guestSegment: p.guestUserId,
    },
    ...(prev?.lastFullCopyAt ? { lastFullCopyAt: prev.lastFullCopyAt } : {}),
    ...(prev?.lastFullCopyDirection
      ? { lastFullCopyDirection: prev.lastFullCopyDirection }
      : {}),
    ...(prev?.lastLiveMirrorAt ? { lastLiveMirrorAt: prev.lastLiveMirrorAt } : {}),
    lastCounts: p.counts,
  };
  if (p.full) {
    next.lastFullCopyAt = now;
    next.lastFullCopyDirection = p.direction;
  } else {
    next.lastLiveMirrorAt = now;
  }
  await ddb.send(
    new PutCommand({
      TableName: ideateTable(),
      Item: {
        pk: p.sourceUserId,
        sk: GUEST_SOURCE_MIRROR_MAP_SK,
        updatedAt: now,
        ...next,
      },
    }),
  );
}

export async function getMirrorMap(
  sourceUserId: string,
): Promise<MirrorMap | null> {
  const got = await ddb.send(
    new GetCommand({
      TableName: ideateTable(),
      Key: { pk: sourceUserId, sk: GUEST_SOURCE_MIRROR_MAP_SK },
    }),
  );
  return (got.Item as MirrorMap | undefined) ?? null;
}

// ---------------------------------------------------------------------------
// Reports
// ---------------------------------------------------------------------------

export type CompareReport = {
  guest: { userId: string; email: string };
  source: { userId: string; email: string };
  tables: Record<string, { guest: number; source: number; match: boolean }>;
  s3: {
    guest: number;
    source: number;
    match: boolean;
    byPrefix: Record<string, { guest: number; source: number }>;
  };
  allMatch: boolean;
};

export async function compareGuestAndSource(): Promise<CompareReport> {
  const [pub, src] = await Promise.all([
    resolveGuestPublicUser(),
    resolveGuestSourceUser(),
  ]);
  const tables: CompareReport["tables"] = {};
  let allMatch = true;
  for (const spec of TABLE_SPECS) {
    const table = tableNameFor(spec);
    if (!table) continue;
    const g = await countPartition(table, spec.pk(pub.userId));
    let s = await countPartition(table, spec.pk(src.userId));
    if (spec.kind === "ideate") {
      // Mapping row lives on the source partition only.
      const map = await getMirrorMap(src.userId);
      if (map) s -= 1;
    }
    const match = g === s;
    if (!match) allMatch = false;
    tables[spec.name] = { guest: g, source: s, match };
  }
  const [gs3, ss3] = await Promise.all([
    countS3(pub.userId),
    countS3(src.userId),
  ]);
  const byPrefix: CompareReport["s3"]["byPrefix"] = {};
  for (const p of MIRROR_S3_PREFIXES) {
    byPrefix[p] = { guest: gs3.byPrefix[p] ?? 0, source: ss3.byPrefix[p] ?? 0 };
  }
  const s3Match = gs3.total === ss3.total;
  if (!s3Match) allMatch = false;
  return {
    guest: pub,
    source: src,
    tables,
    s3: { guest: gs3.total, source: ss3.total, match: s3Match, byPrefix },
    allMatch,
  };
}

export function logCompareReport(report: CompareReport): void {
  console.log("[guest-source-mirror] compare guest@ vs guest-source@");
  for (const [name, c] of Object.entries(report.tables)) {
    console.log(
      `  ${name.padEnd(14)} guest=${c.guest} source=${c.source} ${c.match ? "OK" : "MISMATCH"}`,
    );
  }
  for (const [p, c] of Object.entries(report.s3.byPrefix)) {
    console.log(`  s3:${p.padEnd(22)} guest=${c.guest} source=${c.source}`);
  }
  console.log(
    `  s3 total       guest=${report.s3.guest} source=${report.s3.source} ${report.s3.match ? "OK" : "MISMATCH"}`,
  );
  console.log(`  allMatch=${report.allMatch}`);
}

// ---------------------------------------------------------------------------
// seed / resync / live
// ---------------------------------------------------------------------------

export type SeedResult = {
  source: { userId: string; email: string };
  guest: { userId: string; email: string };
  copy: CopyCounts;
  compare: CompareReport;
};

/** One-off (re-runnable) guest@ → guest-source@. Overwrites the source copy. */
export async function seedGuestSourceFromPublic(): Promise<SeedResult> {
  await ensureGuestSourceAccount();
  const [pub, src] = await Promise.all([
    resolveGuestPublicUser(),
    resolveGuestSourceUser(),
  ]);
  const copy = await copyAccountContent({
    fromUserId: pub.userId,
    toUserId: src.userId,
    direction: "seed",
  });
  const compare = await compareGuestAndSource();
  logCompareReport(compare);
  return { source: src, guest: pub, copy, compare };
}

/** Admin: wipe guest@ content and rebuild it from guest-source@. */
export async function resyncGuestPublicFromSource(): Promise<SeedResult> {
  const [pub, src] = await Promise.all([
    resolveGuestPublicUser(),
    resolveGuestSourceUser(),
  ]);
  const copy = await copyAccountContent({
    fromUserId: src.userId,
    toUserId: pub.userId,
    direction: "resync",
  });
  const compare = await compareGuestAndSource();
  logCompareReport(compare);
  return { source: src, guest: pub, copy, compare };
}

/** Idempotent per-partition sync (upsert + prune) guest-source@ → guest@. */
export async function runLiveMirror(hint?: {
  surface?: string;
  reason?: string;
}): Promise<CopyCounts> {
  const [pub, src] = await Promise.all([
    resolveGuestPublicUser(),
    resolveGuestSourceUser(),
  ]);
  console.log(
    `[guest-source-mirror] live start surface=${hint?.surface ?? "-"} reason=${hint?.reason ?? "-"}`,
  );
  return copyAccountContent({
    fromUserId: src.userId,
    toUserId: pub.userId,
    direction: "live",
  });
}

// ---------------------------------------------------------------------------
// Scheduling (fire-and-forget from writer lambdas)
// ---------------------------------------------------------------------------

let lambdaClient: LambdaClient | null = null;

function mirrorFunctionTarget(): string | null {
  return (
    process.env.GUEST_SOURCE_MIRROR_FUNCTION_ARN?.trim() ||
    process.env.GUEST_SOURCE_MIRROR_FUNCTION_NAME?.trim() ||
    null
  );
}

/**
 * When the actor is guest-source@, async-invoke the mirror worker
 * (InvocationType Event). Never throws and never blocks the source write
 * beyond the (short, bounded) invoke call.
 */
export async function scheduleGuestSourceMirror(
  actorEmail: string | null | undefined,
  hint?: { surface?: string },
): Promise<void> {
  try {
    if (!isGuestSourceEmail(actorEmail)) return;
    const fn = mirrorFunctionTarget();
    if (!fn) return;
    lambdaClient ??= new LambdaClient({});
    const send = lambdaClient.send(
      new InvokeCommand({
        FunctionName: fn,
        InvocationType: "Event",
        Payload: Buffer.from(
          JSON.stringify({
            reason: "guest-source-write",
            surface: hint?.surface ?? null,
            at: new Date().toISOString(),
          }),
        ),
      }),
    );
    await Promise.race([
      send,
      new Promise((_, rej) =>
        setTimeout(() => rej(new Error("mirror invoke timeout")), 3000),
      ),
    ]);
  } catch (e) {
    console.error("[guest-source-mirror] schedule failed (ignored)", e);
  }
}

/** Same as above, keyed by userId (async job lambdas that have no email). */
let cachedSourceUserId: { id: string | null; at: number } | null = null;

export async function isGuestSourceUserId(
  userId: string | null | undefined,
): Promise<boolean> {
  try {
    if (!userId) return false;
    if (!mirrorFunctionTarget()) return false;
    const now = Date.now();
    if (!cachedSourceUserId || now - cachedSourceUserId.at > 5 * 60_000) {
      const u = await resolveUserByEmail(GUEST_SOURCE_EMAIL);
      cachedSourceUserId = { id: u?.userId ?? null, at: now };
    }
    return cachedSourceUserId.id === userId;
  } catch {
    return false;
  }
}

export async function scheduleGuestSourceMirrorForUserId(
  userId: string | null | undefined,
  hint?: { surface?: string },
): Promise<void> {
  try {
    if (!(await isGuestSourceUserId(userId))) return;
    await scheduleGuestSourceMirror(GUEST_SOURCE_EMAIL, hint);
  } catch (e) {
    console.error("[guest-source-mirror] schedule(userId) failed (ignored)", e);
  }
}

// ---------------------------------------------------------------------------
// Worker serialisation: lease + pending counter so bursts coalesce and the
// final state always reflects the last write (ordering by construction).
// ---------------------------------------------------------------------------

type MirrorState = {
  seq: number;
  processedSeq: number;
  leaseOwner?: string;
  leaseUntil?: number;
};

async function getMirrorState(): Promise<MirrorState> {
  const got = await ddb.send(
    new GetCommand({
      TableName: ideateTable(),
      Key: { pk: MIRROR_STATE_PK, sk: MIRROR_STATE_SK },
      ConsistentRead: true,
    }),
  );
  const it = got.Item ?? {};
  return {
    seq: typeof it.seq === "number" ? it.seq : 0,
    processedSeq: typeof it.processedSeq === "number" ? it.processedSeq : 0,
    leaseOwner: typeof it.leaseOwner === "string" ? it.leaseOwner : undefined,
    leaseUntil: typeof it.leaseUntil === "number" ? it.leaseUntil : undefined,
  };
}

async function bumpPendingSeq(): Promise<number> {
  const out = await ddb.send(
    new UpdateCommand({
      TableName: ideateTable(),
      Key: { pk: MIRROR_STATE_PK, sk: MIRROR_STATE_SK },
      UpdateExpression:
        "SET seq = if_not_exists(seq, :z) + :one, updatedAt = :now",
      ExpressionAttributeValues: {
        ":z": 0,
        ":one": 1,
        ":now": new Date().toISOString(),
      },
      ReturnValues: "UPDATED_NEW",
    }),
  );
  return Number(out.Attributes?.seq ?? 0);
}

async function tryAcquireLease(owner: string, ms: number): Promise<boolean> {
  const now = Date.now();
  try {
    await ddb.send(
      new UpdateCommand({
        TableName: ideateTable(),
        Key: { pk: MIRROR_STATE_PK, sk: MIRROR_STATE_SK },
        UpdateExpression: "SET leaseOwner = :o, leaseUntil = :u",
        ConditionExpression:
          "attribute_not_exists(leaseUntil) OR leaseUntil < :now OR leaseOwner = :o",
        ExpressionAttributeValues: { ":o": owner, ":u": now + ms, ":now": now },
      }),
    );
    return true;
  } catch (e: unknown) {
    const name = e && typeof e === "object" && "name" in e ? String((e as { name: string }).name) : "";
    if (name === "ConditionalCheckFailedException") return false;
    throw e;
  }
}

async function releaseLease(owner: string): Promise<void> {
  try {
    await ddb.send(
      new UpdateCommand({
        TableName: ideateTable(),
        Key: { pk: MIRROR_STATE_PK, sk: MIRROR_STATE_SK },
        UpdateExpression: "REMOVE leaseOwner, leaseUntil",
        ConditionExpression: "leaseOwner = :o",
        ExpressionAttributeValues: { ":o": owner },
      }),
    );
  } catch {
    /* lease expired / already released */
  }
}

async function setProcessedSeq(seq: number): Promise<void> {
  await ddb.send(
    new UpdateCommand({
      TableName: ideateTable(),
      Key: { pk: MIRROR_STATE_PK, sk: MIRROR_STATE_SK },
      UpdateExpression: "SET processedSeq = :s, lastLiveMirrorAt = :now",
      ConditionExpression:
        "attribute_not_exists(processedSeq) OR processedSeq < :s",
      ExpressionAttributeValues: { ":s": seq, ":now": new Date().toISOString() },
    }),
  ).catch(() => undefined);
}

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

/** Retry with backoff; logs (and rethrows) if it still fails. */
async function runLiveMirrorWithRetry(
  hint?: { surface?: string; reason?: string },
  attempts = 3,
): Promise<void> {
  let lastErr: unknown;
  for (let i = 0; i < attempts; i++) {
    try {
      await runLiveMirror(hint);
      return;
    } catch (e) {
      lastErr = e;
      console.error(
        `[guest-source-mirror] live mirror attempt ${i + 1}/${attempts} failed`,
        e,
      );
      if (i < attempts - 1) await sleep(1500 * 3 ** i);
    }
  }
  throw lastErr;
}

/**
 * Worker entry: bump the pending counter, then (if no other worker holds the
 * lease) mirror until processedSeq catches up with seq. A worker that can't
 * get the lease exits — the holder will see the bumped counter and re-run.
 */
export async function runLiveMirrorSerialized(hint?: {
  surface?: string;
  reason?: string;
}): Promise<{ status: "mirrored" | "queued"; runs: number }> {
  await bumpPendingSeq();
  const owner = randomUUID();
  const LEASE_MS = 10 * 60_000;
  let runs = 0;

  for (let round = 0; round < 5; round++) {
    const got = await tryAcquireLease(owner, LEASE_MS);
    if (!got) return { status: runs ? "mirrored" : "queued", runs };
    try {
      for (;;) {
        const st = await getMirrorState();
        if (st.processedSeq >= st.seq) break;
        await runLiveMirrorWithRetry(hint);
        runs += 1;
        await setProcessedSeq(st.seq);
        await tryAcquireLease(owner, LEASE_MS); // renew
      }
    } finally {
      await releaseLease(owner);
    }
    // A write may have landed between our last check and the release.
    const after = await getMirrorState();
    if (after.processedSeq >= after.seq) break;
  }
  return { status: "mirrored", runs };
}

// ---------------------------------------------------------------------------
// Status (admin)
// ---------------------------------------------------------------------------

export async function guestSourceStatus(opts?: { compare?: boolean }): Promise<
  Record<string, unknown>
> {
  const [pub, src] = await Promise.all([
    resolveUserByEmail(GUEST_PUBLIC_EMAIL),
    resolveUserByEmail(GUEST_SOURCE_EMAIL),
  ]);
  const out: Record<string, unknown> = {
    guest: pub ? { email: pub.email, userId: pub.userId } : null,
    source: src ? { email: src.email, userId: src.userId } : null,
    passwordSecretName: "medimade/GUEST_SOURCE_ACCOUNT_PASSWORD",
  };
  if (src) out.map = await getMirrorMap(src.userId);
  try {
    out.state = await getMirrorState();
  } catch (e) {
    out.state = { error: e instanceof Error ? e.message : String(e) };
  }
  if (pub && src && opts?.compare !== false) {
    out.compare = await compareGuestAndSource();
  }
  return out;
}
