/**
 * Guest "dates always look recent" — display-only, server-side shift
 * (consciously-guest-recent-dates-v3).
 *
 * On guest@ / guestNN@ sessions only, every date the API returns is shifted
 * FORWARD by its feature group's offset so each feature's newest activity looks
 * like it happened the day before the device first opened the app. Incoming
 * date filters are shifted BACK by the same offset before querying, so
 * aggregates / ranges / "this week" still hit the real stored rows.
 *
 *   offset[group] = max(0, (firstLaunch − 1 day) − anchor[group])   (whole days)
 *
 * Nothing is ever written. guest-source@ and real accounts (even when the
 * header is sent) are never shifted: the gate is the verified JWT email via
 * `isGuestEmail`, never the header.
 *
 * Client contract: the SPA only sends `X-Guest-First-Launch: YYYY-MM-DD`.
 */

import type {
  APIGatewayProxyEventV2,
  APIGatewayProxyStructuredResultV2,
} from "aws-lambda";
import { DynamoDBClient } from "@aws-sdk/client-dynamodb";
import {
  DynamoDBDocumentClient,
  GetCommand,
  QueryCommand,
} from "@aws-sdk/lib-dynamodb";
import { optionalUserJson } from "./consciously-auth-http";
import { isGuestEmail } from "./guest-account-types";
import {
  addDaysToDate,
  todayInTimeZone,
  isValidTimeZone,
  zonedWallClockToInstant,
} from "./insight-period";

/* ------------------------------------------------------------------ */
/* Groups — the single place the table/field → group mapping lives     */
/* ------------------------------------------------------------------ */

export const SHIFT_GROUPS = [
  "journal",
  "heal",
  "manifest",
  "meditate",
  "focus",
  "vision",
] as const;
export type ShiftGroup = (typeof SHIFT_GROUPS)[number];

/**
 * Documentation + anchor mapping: which stored data belongs to which group.
 * (Field-level routing at response time is `PATH_GROUP_RULES` + the surface's
 * `defaultGroup` below.)
 */
export const SHIFT_GROUP_SOURCES: Record<
  ShiftGroup,
  { master: string; alsoUses: string[] }
> = {
  journal: {
    master:
      "Journal table ENTRY# rows — max(entryDate ?? createdAt)",
    alsoUses: [
      "journal-store entries/changes (entryDate, createdAt, updatedAt, links[].createdAt)",
      "journal-insights topics + per-entry analyses (analyzedAt, generatedAt, lastRunAt, entryDate…)",
      "journal-weekly-reflection letters/reflection (weekStart, weekEnd, startDate, endDate, rangeKey, weekKey, generatedAt, arc.days[].date, alsoOn…)",
      "dashboard-daily-status gratitude/journal days + streak",
    ],
  },
  heal: {
    master: "guestDeviceSeed.heal tree (Ideate STORE row) — newest dated item",
    alsoUses: [
      "check-ins / moods / mood graph / Heal insights / resolved dates (all inside seed.heal)",
    ],
  },
  manifest: {
    master:
      "Ideate STORE bundle (dreams, subtasks, todos, resistance, tracker, thoughts, exercises, moments) — newest dated item, excluding visionBoard and the bundle's own updatedAt",
    alsoUses: [
      "ideate-store: ideate, quotes, manifesto, story, values, regrets, reflectionQuestions, homePins, manifestPins, bundle updatedAt",
      "assistant-chat-store threads (createdAt, updatedAt) — closest group",
      "dashboard-daily-status life-area days",
    ],
  },
  meditate: {
    master:
      "Meditation analytics rows USER#<id> (library createdAt / playedAt / lastPlayedAt) + Habits DAY# plays (playStartedAt, playProgress60At)",
    alsoUses: [
      "library-list (createdAt, jobCreatedAt, …)",
      "analytics-list items",
      "dashboard-daily-status meditation days + streak",
      "weekly-reflection meditation sessions (range only; see weekly handler)",
    ],
  },
  focus: {
    master: "guestDeviceSeed.focusSessions (startedAt / endedAt)",
    alsoUses: ["focus stats + goal-time totals (computed client-side from the seed)"],
  },
  vision: {
    master: "Ideate STORE visionBoard.items — newest createdAt / updatedAt",
    alsoUses: ["visionBoard.items[].createdAt, versions[].createdAt, board updatedAt"],
  },
};

/** Longest-prefix wins. Path = dotted keys, array indices removed. */
export const PATH_GROUP_RULES: Record<string, ShiftGroup> = {
  "store.visionBoard": "vision",
  visionBoard: "vision",
  "store.ideate": "manifest",
  "store.quotes": "manifest",
  "store.manifesto": "manifest",
  "store.story": "manifest",
  "store.values": "manifest",
  "store.regrets": "manifest",
  "store.reflectionQuestions": "manifest",
  "store.homePins": "manifest",
  "store.manifestPins": "manifest",
};

export type GuestDateShiftHints = {
  /** Group for any dated field not matched by a path rule. */
  defaultGroup: ShiftGroup;
  /** Extra / overriding path-prefix → group. */
  paths?: Record<string, ShiftGroup>;
  /** Field names to leave alone on this surface. */
  skipFields?: string[];
};

export type GuestDateShiftSurface = GuestDateShiftHints & {
  /** Group used to back-shift incoming date query params. Omit = no rewrite. */
  queryGroup?: ShiftGroup;
  /** Skip the whole shift for some requests (e.g. community library). */
  skip?: (event: APIGatewayProxyEventV2) => boolean;
};

export const SURFACE_HINTS: Record<string, GuestDateShiftSurface> = {
  "journal-store": { defaultGroup: "journal", queryGroup: "journal" },
  "ideate-store": { defaultGroup: "manifest" },
  "assistant-chat": { defaultGroup: "manifest" },
  "journal-insights": { defaultGroup: "journal", queryGroup: "journal" },
  "journal-weekly-reflection": { defaultGroup: "journal", queryGroup: "journal" },
  // Cross-group: the handler applies each group's offset to its own rows.
  "dashboard-daily-status": { defaultGroup: "journal" },
  "library-list": {
    defaultGroup: "meditate",
    queryGroup: "meditate",
    skip: (e) =>
      e.queryStringParameters?.community === "1" ||
      e.queryStringParameters?.community === "true",
  },
  "analytics-list": { defaultGroup: "meditate", queryGroup: "meditate" },
  "guest-device-seed": {
    defaultGroup: "heal",
    paths: { heal: "heal", focusSessions: "focus" },
    skipFields: ["seededAt"],
  },
};

/* ------------------------------------------------------------------ */
/* Date field recognition                                              */
/* ------------------------------------------------------------------ */

/** Known date field names (pack list + the extras the data model really uses). */
const KNOWN_DATE_FIELDS = new Set<string>([
  "entryDate",
  "createdAt",
  "updatedAt",
  "completedAt",
  "doneAt",
  "startedAt",
  "endedAt",
  "since",
  "at",
  "aboutUpdatedAt",
  "setupAt",
  "triedAt",
  "generatedAt",
  "weekStart",
  "weekEnd",
  "weekKey",
  "lastPlayedAt",
  "playedAt",
  "dateKey",
  // Journal pull cursor — round-trips back through `since`/`lastPulledAt`.
  "serverTime",
  // Weekly reflection / insights
  "startDate",
  "endDate",
  "date",
  "start",
  "end",
  "due",
  "reminderLastFiredDate",
]);
/** Array-of-date-strings fields. */
const DATE_ARRAY_FIELDS = new Set<string>(["alsoOn"]);
/** `*At` names that are not "when it happened" (never shifted). */
const NEVER_SHIFT = new Set<string>(["expiresAt", "ttl", "expiry"]);

const DATE_ONLY_RE = /^\d{4}-\d{2}-\d{2}$/;
const ISO_DATETIME_RE = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}/;
const RANGE_KEY_RE = /^(\d{4}-\d{2}-\d{2})_(\d{4}-\d{2}-\d{2})$/;

export function isDateFieldName(name: string): boolean {
  if (NEVER_SHIFT.has(name)) return false;
  if (KNOWN_DATE_FIELDS.has(name)) return true;
  // Value shape is still checked at shift time, so suffix matching is safe.
  return /At$/.test(name) || /Date$/.test(name);
}

/* ------------------------------------------------------------------ */
/* Pure date helpers                                                   */
/* ------------------------------------------------------------------ */

function dateKeyToUtcMs(key: string): number {
  const y = Number(key.slice(0, 4));
  const m = Number(key.slice(5, 7));
  const d = Number(key.slice(8, 10));
  return Date.UTC(y, m - 1, d);
}

function utcMsToDateKey(ms: number): string {
  const dt = new Date(ms);
  return `${dt.getUTCFullYear()}-${String(dt.getUTCMonth() + 1).padStart(2, "0")}-${String(dt.getUTCDate()).padStart(2, "0")}`;
}

/** Whole-day calendar shift of YYYY-MM-DD. */
export function shiftDateKey(dateKey: string, days: number): string {
  if (!DATE_ONLY_RE.test(dateKey) || !days) return dateKey;
  return utcMsToDateKey(dateKeyToUtcMs(dateKey) + days * 86_400_000);
}

/**
 * Shift an ISO datetime by whole days. Only the leading date changes; the
 * time-of-day and offset suffix stay byte-for-byte.
 */
export function shiftIsoForward(iso: string, days: number): string {
  if (!days || !ISO_DATETIME_RE.test(iso)) return iso;
  return shiftDateKey(iso.slice(0, 10), days) + iso.slice(10);
}

export function shiftIsoBack(iso: string, days: number): string {
  return shiftIsoForward(iso, -days);
}

/** Date-only or ISO datetime string → shifted; anything else unchanged. */
function shiftDateString(value: string, days: number): string {
  if (!days) return value;
  if (DATE_ONLY_RE.test(value)) return shiftDateKey(value, days);
  if (ISO_DATETIME_RE.test(value)) return shiftIsoForward(value, days);
  const range = RANGE_KEY_RE.exec(value);
  if (range) {
    return `${shiftDateKey(range[1]!, days)}_${shiftDateKey(range[2]!, days)}`;
  }
  return value;
}

function daysBetweenKeys(laterKey: string, earlierKey: string): number {
  return Math.round(
    (dateKeyToUtcMs(laterKey) - dateKeyToUtcMs(earlierKey)) / 86_400_000,
  );
}

function isValidDateKey(s: unknown): s is string {
  if (typeof s !== "string" || !DATE_ONLY_RE.test(s)) return false;
  const ms = dateKeyToUtcMs(s);
  return Number.isFinite(ms) && utcMsToDateKey(ms) === s;
}

/* ------------------------------------------------------------------ */
/* Context                                                             */
/* ------------------------------------------------------------------ */

export type GuestDateShiftCtx = {
  enabled: boolean;
  /** YYYY-MM-DD (from X-Guest-First-Launch, or today when missing/invalid). */
  firstLaunch: string;
  offsets: Record<ShiftGroup, number>;
  anchors: Record<ShiftGroup, string | null>;
};

function emptyGroupRecord<T>(v: T): Record<ShiftGroup, T> {
  return {
    journal: v,
    heal: v,
    manifest: v,
    meditate: v,
    focus: v,
    vision: v,
  };
}

function headerValue(
  event: APIGatewayProxyEventV2,
  name: string,
): string | undefined {
  const want = name.toLowerCase();
  for (const [k, v] of Object.entries(event.headers ?? {})) {
    if (k.toLowerCase() === want && typeof v === "string" && v.trim()) {
      return v.trim();
    }
  }
  return undefined;
}

export function parseGuestFirstLaunch(
  header: string | null | undefined,
  now: Date = new Date(),
): string {
  const today = utcMsToDateKey(now.getTime());
  const raw = typeof header === "string" ? header.trim() : "";
  if (!isValidDateKey(raw)) return today;
  // A device clock a day+ ahead of the server must not push dates into the future.
  if (raw > addDaysToDate(today, 1)) return today;
  return raw;
}

/* ------------------------------------------------------------------ */
/* Anchors (server-side, cached)                                       */
/* ------------------------------------------------------------------ */

const ANCHOR_TTL_MS = 60_000;
type AnchorEntry = { at: number; anchors: Record<ShiftGroup, string | null> };
const anchorCache = new Map<string, AnchorEntry>();

/**
 * Drop cached anchors. Called by guest-source-mirror after it writes to guest@.
 * (Other warm Lambda containers keep their copy until the short TTL expires.)
 */
export function clearGuestDateShiftAnchorCache(userId?: string): void {
  if (userId) anchorCache.delete(userId);
  else anchorCache.clear();
}

let ddb: DynamoDBDocumentClient | null = null;
function db(): DynamoDBDocumentClient {
  ddb ??= DynamoDBDocumentClient.from(new DynamoDBClient({}), {
    marshallOptions: { removeUndefinedValues: true },
  });
  return ddb;
}

function envTable(name: string): string | null {
  return process.env[name]?.trim() || null;
}

function dayOf(value: unknown): string | null {
  if (typeof value !== "string") return null;
  const head = value.slice(0, 10);
  return isValidDateKey(head) ? head : null;
}

/** Newest calendar date among date-ish fields of a JSON tree (anchor use). */
function collectMaxDate(
  value: unknown,
  opts: { skipKeys?: Set<string>; maxDay: string },
  depth = 0,
): string | null {
  if (depth > 40 || value == null) return null;
  let best: string | null = null;
  const consider = (day: string | null) => {
    if (!day || day > opts.maxDay) return;
    if (!best || day > best) best = day;
  };
  if (Array.isArray(value)) {
    for (const item of value) {
      const d = collectMaxDate(item, opts, depth + 1);
      consider(d);
    }
    return best;
  }
  if (typeof value !== "object") return null;
  for (const [k, v] of Object.entries(value as Record<string, unknown>)) {
    if (opts.skipKeys?.has(k)) continue;
    if (typeof v === "string") {
      if (isDateFieldName(k) && k !== "due") consider(dayOf(v));
      continue;
    }
    if (v && typeof v === "object") consider(collectMaxDate(v, opts, depth + 1));
  }
  return best;
}

async function queryAllPk(
  table: string,
  pk: string,
  fields?: string[],
  maxItems = 5000,
): Promise<Record<string, unknown>[]> {
  const out: Record<string, unknown>[] = [];
  let startKey: Record<string, unknown> | undefined;
  do {
    const r = await db().send(
      new QueryCommand({
        TableName: table,
        KeyConditionExpression: "pk = :p",
        ExpressionAttributeValues: { ":p": pk },
        ...(fields
          ? {
              ProjectionExpression: fields.map((f) => `#${f}`).join(", "),
              ExpressionAttributeNames: Object.fromEntries(
                fields.map((f) => [`#${f}`, f]),
              ),
            }
          : {}),
        ...(startKey ? { ExclusiveStartKey: startKey } : {}),
      }),
    );
    for (const it of r.Items ?? []) out.push(it as Record<string, unknown>);
    startKey = r.LastEvaluatedKey as Record<string, unknown> | undefined;
  } while (startKey && out.length < maxItems);
  return out;
}

async function computeAnchors(
  userId: string,
  now: Date,
): Promise<Record<ShiftGroup, string | null>> {
  const anchors = emptyGroupRecord<string | null>(null);
  // Future-dated rows (e.g. due dates) must never set an anchor.
  const maxDay = addDaysToDate(utcMsToDateKey(now.getTime()), 1);

  const journalTable = envTable("JOURNAL_TABLE_NAME");
  const ideateTable = envTable("IDEATE_TABLE_NAME");
  const analyticsTable = envTable("MEDITATION_ANALYTICS_TABLE_NAME");
  const habitsTable = envTable("HABITS_TABLE_NAME");

  const tasks: Array<Promise<void>> = [];

  if (journalTable) {
    tasks.push(
      (async () => {
        const rows = await queryAllPk(journalTable, userId, [
          "sk",
          "entryDate",
          "createdAt",
        ]);
        let best: string | null = null;
        for (const row of rows) {
          if (typeof row.sk !== "string" || !row.sk.startsWith("ENTRY#")) continue;
          const day = dayOf(row.entryDate) ?? dayOf(row.createdAt);
          if (day && day <= maxDay && (!best || day > best)) best = day;
        }
        anchors.journal = best;
      })(),
    );
  }

  if (ideateTable) {
    tasks.push(
      (async () => {
        const got = await db().send(
          new GetCommand({
            TableName: ideateTable,
            Key: { pk: userId, sk: "STORE" },
          }),
        );
        const store = (got.Item as { store?: Record<string, unknown> } | undefined)
          ?.store;
        const seed = (
          got.Item as
            | {
                guestDeviceSeed?: {
                  heal?: unknown;
                  focusSessions?: unknown;
                };
              }
            | undefined
        )?.guestDeviceSeed;
        if (store && typeof store === "object") {
          // Manifest: everything in the bundle except the vision board and the
          // bundle's own `updatedAt` (last PUT time — not user activity).
          const { visionBoard, updatedAt: _bundleUpdatedAt, ...rest } = store;
          void _bundleUpdatedAt;
          anchors.manifest = collectMaxDate(rest, { maxDay });
          const items = (visionBoard as { items?: unknown } | undefined)?.items;
          anchors.vision = collectMaxDate(items, { maxDay });
        }
        if (seed) {
          anchors.heal = collectMaxDate(seed.heal, { maxDay });
          anchors.focus = collectMaxDate(seed.focusSessions, { maxDay });
        }
      })(),
    );
  }

  if (analyticsTable || habitsTable) {
    tasks.push(
      (async () => {
        let best: string | null = null;
        const take = (day: string | null) => {
          if (day && day <= maxDay && (!best || day > best)) best = day;
        };
        if (analyticsTable) {
          const rows = await queryAllPk(analyticsTable, `USER#${userId}`);
          for (const row of rows) {
            take(dayOf(row.createdAt));
            take(dayOf(row.playedAt));
            take(dayOf(row.lastPlayedAt));
          }
        }
        if (habitsTable) {
          const rows = await queryAllPk(habitsTable, userId);
          for (const row of rows) {
            if (typeof row.sk !== "string" || !row.sk.startsWith("DAY#")) continue;
            take(dayOf(row.playStartedAt));
            take(dayOf(row.playProgress60At));
          }
        }
        anchors.meditate = best;
      })(),
    );
  }

  const settled = await Promise.allSettled(tasks);
  for (const s of settled) {
    if (s.status === "rejected") {
      console.error("[guest-date-shift] anchor query failed (offset 0)", s.reason);
    }
  }
  return anchors;
}

async function loadAnchors(
  userId: string,
  now: Date,
): Promise<Record<ShiftGroup, string | null>> {
  const hit = anchorCache.get(userId);
  if (hit && now.getTime() - hit.at < ANCHOR_TTL_MS) return hit.anchors;
  const anchors = await computeAnchors(userId, now);
  anchorCache.set(userId, { at: now.getTime(), anchors });
  return anchors;
}

/**
 * Context for guest@ / guestNN@ only (verified server-side email). Anything
 * else — real accounts, guest-source@, signed-out — returns null.
 */
export async function buildGuestDateShiftCtx(
  event: APIGatewayProxyEventV2,
  userEmail: string | null | undefined,
  userId?: string | null,
): Promise<GuestDateShiftCtx | null> {
  if (!isGuestEmail(userEmail)) return null;
  let sub = userId?.trim() || "";
  if (!sub) {
    const u = await optionalUserJson(event);
    if (!u?.sub || !isGuestEmail(u.email)) return null;
    sub = u.sub;
  }
  const now = new Date();
  const firstLaunch = parseGuestFirstLaunch(
    headerValue(event, "x-guest-first-launch"),
    now,
  );
  const anchors = await loadAnchors(sub, now);
  const target = addDaysToDate(firstLaunch, -1);
  const offsets = emptyGroupRecord(0);
  for (const g of SHIFT_GROUPS) {
    const a = anchors[g];
    // No master → offset 0. Never negative.
    offsets[g] = a ? Math.max(0, daysBetweenKeys(target, a)) : 0;
  }
  return { enabled: true, firstLaunch, offsets, anchors };
}

/** Fingerprint the client stores to know when seed dates need re-applying. */
export function guestDateShiftSignature(
  ctx: GuestDateShiftCtx,
  groups: readonly ShiftGroup[] = SHIFT_GROUPS,
): string {
  return [ctx.firstLaunch, ...groups.map((g) => `${g}:${ctx.offsets[g]}`)].join(
    "|",
  );
}

/* ------------------------------------------------------------------ */
/* Back-shift (incoming) helpers                                       */
/* ------------------------------------------------------------------ */

/** Subtract a group's offset from a requested range before querying. */
export function toStoredRange(
  start: string,
  end: string,
  group: ShiftGroup,
  ctx: GuestDateShiftCtx | null | undefined,
): { start: string; end: string } {
  const off = ctx?.enabled ? ctx.offsets[group] : 0;
  if (!off) return { start, end };
  return {
    start: shiftDateString(start, -off),
    end: shiftDateString(end, -off),
  };
}

/**
 * A range already back-shifted for group `from` (what the handler sees after the
 * wrapper rewrote the query), re-expressed in group `to`'s stored dates.
 * displayed = stored_from + off_from  →  stored_to = displayed − off_to.
 * Used where one request mixes groups (weekly reflection: journal + meditation).
 */
export function moveStoredRange(
  start: string,
  end: string,
  from: ShiftGroup,
  to: ShiftGroup,
  ctx: GuestDateShiftCtx | null | undefined,
): { start: string; end: string } {
  if (!ctx?.enabled) return { start, end };
  const delta = ctx.offsets[from] - ctx.offsets[to];
  if (!delta) return { start, end };
  return {
    start: shiftDateString(start, delta),
    end: shiftDateString(end, delta),
  };
}

const QUERY_DATE_PARAMS = [
  "dateKey",
  "since",
  "weekStart",
  "weekEnd",
  "lastPulledAt",
  // Insights period params (journal-weekly-reflection)
  "start",
  "end",
  "startDate",
  "endDate",
  "week",
] as const;

/** Rewrite date query params BACK for a guest. Returns the same event when unchanged. */
export function shiftQueryDateParams<E extends APIGatewayProxyEventV2>(
  event: E,
  ctx: GuestDateShiftCtx,
  group: ShiftGroup,
): E {
  const qs = event.queryStringParameters;
  const off = ctx.offsets[group];
  if (!qs || !off) return event;
  let changed = false;
  const next: Record<string, string | undefined> = { ...qs };
  for (const name of QUERY_DATE_PARAMS) {
    const v = qs[name];
    if (typeof v !== "string") continue;
    const t = v.trim();
    if (!DATE_ONLY_RE.test(t) && !ISO_DATETIME_RE.test(t)) continue;
    next[name] = shiftDateString(t, -off);
    changed = true;
  }
  if (!changed) return event;
  return { ...event, queryStringParameters: next };
}

/**
 * "Now" as the stored data sees it for a group: real now minus the group's
 * offset, same wall-clock time in `timeZone`. Used for relative periods
 * (last 7 days, this week, streak "today").
 */
export function guestNowForGroup(
  ctx: GuestDateShiftCtx | null | undefined,
  group: ShiftGroup,
  timeZone: string | undefined,
  now: Date = new Date(),
): Date {
  const off = ctx?.enabled ? ctx.offsets[group] : 0;
  if (!off) return now;
  const tz = isValidTimeZone(timeZone) ? timeZone.trim() : "UTC";
  const todayKey = todayInTimeZone(tz, now);
  const parts = new Intl.DateTimeFormat("en-GB", {
    timeZone: tz,
    hour12: false,
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
  }).formatToParts(now);
  const num = (t: string) => Number(parts.find((p) => p.type === t)?.value ?? 0) % 24;
  return zonedWallClockToInstant(
    addDaysToDate(todayKey, -off),
    num("hour"),
    num("minute"),
    num("second"),
    now.getMilliseconds(),
    tz,
  );
}

/* ------------------------------------------------------------------ */
/* Forward-shift (outgoing)                                            */
/* ------------------------------------------------------------------ */

function groupForPath(
  path: string,
  hints: GuestDateShiftHints,
): ShiftGroup {
  let best: { len: number; group: ShiftGroup } | null = null;
  const consider = (rules: Record<string, ShiftGroup> | undefined) => {
    if (!rules) return;
    for (const [prefix, group] of Object.entries(rules)) {
      if (path === prefix || path.startsWith(`${prefix}.`)) {
        if (!best || prefix.length >= best.len) best = { len: prefix.length, group };
      }
    }
  };
  consider(PATH_GROUP_RULES);
  consider(hints.paths);
  return (best as { group: ShiftGroup } | null)?.group ?? hints.defaultGroup;
}

/**
 * Walk a JSON value and shift every known date field (and YYYY-MM-DD object
 * keys, e.g. chart points keyed by day) forward by its group's offset.
 * Returns a new value; the input is not mutated.
 */
export function shiftJsonForward<T>(
  value: T,
  ctx: GuestDateShiftCtx | null | undefined,
  pathHints: GuestDateShiftHints,
): T {
  if (!ctx?.enabled) return value;
  if (SHIFT_GROUPS.every((g) => !ctx.offsets[g])) return value;
  const skip = pathHints.skipFields ? new Set(pathHints.skipFields) : null;
  const walk = (node: unknown, path: string, depth: number): unknown => {
    if (depth > 60 || node == null) return node;
    if (Array.isArray(node)) return node.map((n) => walk(n, path, depth + 1));
    if (typeof node !== "object") return node;
    const group = groupForPath(path, pathHints);
    const off = ctx.offsets[group];
    const out: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(node as Record<string, unknown>)) {
      const isDateKey = DATE_ONLY_RE.test(k);
      const outKey = isDateKey && off ? shiftDateKey(k, off) : k;
      const childPath = isDateKey ? (path ? `${path}.*` : "*") : path ? `${path}.${k}` : k;
      if (skip?.has(k)) {
        out[outKey] = v;
      } else if (typeof v === "string") {
        if (off && (isDateFieldName(k) || RANGE_KEY_RE.test(v))) {
          out[outKey] = shiftDateString(v, off);
        } else out[outKey] = v;
      } else if (Array.isArray(v) && DATE_ARRAY_FIELDS.has(k)) {
        out[outKey] = v.map((x) =>
          typeof x === "string" && off ? shiftDateString(x, off) : x,
        );
      } else {
        out[outKey] = walk(v, childPath, depth + 1);
      }
    }
    return out;
  };
  return walk(value, "", 0) as T;
}

/** For lambdas that need manual control (e.g. guest device seed). */
export function applyGuestDateShiftToPayload<T>(
  payload: T,
  ctx: GuestDateShiftCtx | null | undefined,
  hints: GuestDateShiftHints,
): T {
  return shiftJsonForward(payload, ctx, hints);
}

/* ------------------------------------------------------------------ */
/* Wrapper                                                             */
/* ------------------------------------------------------------------ */

const ctxByEvent = new WeakMap<object, GuestDateShiftCtx>();

/** Handlers read the request's context (e.g. per-group "today"). */
export function getGuestDateShiftCtx(
  event: APIGatewayProxyEventV2,
): GuestDateShiftCtx | null {
  return ctxByEvent.get(event) ?? null;
}

function isJsonResult(
  res: unknown,
): res is APIGatewayProxyStructuredResultV2 & { body: string } {
  if (!res || typeof res !== "object") return false;
  const r = res as APIGatewayProxyStructuredResultV2;
  if (typeof r.body !== "string" || !r.body) return false;
  if (r.isBase64Encoded) return false;
  const status = Number(r.statusCode ?? 200);
  if (!(status >= 200 && status < 300)) return false;
  const ct = Object.entries(r.headers ?? {}).find(
    ([k]) => k.toLowerCase() === "content-type",
  )?.[1];
  return typeof ct === "string" ? ct.toLowerCase().includes("json") : true;
}

/**
 * Guest-only date shift around any handler:
 *  1. verified guest@ session → build ctx (offsets per group)
 *  2. rewrite incoming date query params BACK
 *  3. run the handler
 *  4. shift dates in the JSON response FORWARD
 * Everyone else passes straight through, even if the header is sent.
 */
export function withGuestDateShift<
  E extends APIGatewayProxyEventV2,
  R extends APIGatewayProxyStructuredResultV2 | void,
>(
  handler: (event: E) => Promise<R>,
  opts: { surface: string },
): (event: E) => Promise<R> {
  const surface = SURFACE_HINTS[opts.surface];
  if (!surface) throw new Error(`guest-date-shift: unknown surface ${opts.surface}`);
  return async (event: E): Promise<R> => {
    let ctx: GuestDateShiftCtx | null = null;
    try {
      const method = event?.requestContext?.http?.method?.toUpperCase?.() ?? "";
      if (method !== "OPTIONS" && !surface.skip?.(event)) {
        const user = await optionalUserJson(event);
        if (user?.email && isGuestEmail(user.email)) {
          ctx = await buildGuestDateShiftCtx(event, user.email, user.sub);
        }
      }
    } catch (e) {
      console.error("[guest-date-shift] ctx failed (no shift)", e);
      ctx = null;
    }
    if (!ctx?.enabled) return handler(event);

    let ev: E = event;
    if (surface.queryGroup) {
      ev = shiftQueryDateParams(event, ctx, surface.queryGroup);
    }
    ctxByEvent.set(ev, ctx);

    const res = await handler(ev);
    try {
      if (isJsonResult(res)) {
        const parsed = JSON.parse(res.body) as unknown;
        const shifted = shiftJsonForward(parsed, ctx, surface);
        return { ...res, body: JSON.stringify(shifted) } as R;
      }
    } catch (e) {
      console.error("[guest-date-shift] response shift failed (unshifted)", e);
    }
    return res;
  };
}
