/**
 * Wipe + reseed a guest user partition from the hand-authored Sam fixture.
 */

import { DynamoDBClient } from "@aws-sdk/client-dynamodb";
import {
  BatchWriteCommand,
  DeleteCommand,
  DynamoDBDocumentClient,
  GetCommand,
  PutCommand,
  QueryCommand,
  ScanCommand,
  UpdateCommand,
} from "@aws-sdk/lib-dynamodb";
import { createHash, randomUUID } from "crypto";
import { readFileSync } from "fs";
import { join } from "path";
import type { GuestUserRecord } from "./guest-account-types";
import {
  ALWAYS_NEW_EMAIL,
  DEFAULT_ALWAYS_NEW_AI_SPEND_LIMIT_USD,
  DEFAULT_GUEST_AI_SPEND_LIMIT_USD,
  guestEmailForIndex,
  guestLabelForIndex,
} from "./guest-account-types";
import {
  convertHandGuestFixture,
  loadHandGuestFixture,
  meditationHintKeywords,
} from "./guest-hand-fixture";

const ddb = DynamoDBDocumentClient.from(new DynamoDBClient({}), {
  marshallOptions: { removeUndefinedValues: true },
});

function tables() {
  return {
    users: process.env.USERS_TABLE_NAME?.trim() || "",
    journal: process.env.JOURNAL_TABLE_NAME?.trim() || "",
    ideate: process.env.IDEATE_TABLE_NAME?.trim() || "",
    assistantChat: process.env.ASSISTANT_CHAT_TABLE_NAME?.trim() || "",
    analytics: process.env.MEDITATION_ANALYTICS_TABLE_NAME?.trim() || "",
    insights: process.env.JOURNAL_INSIGHTS_TABLE_NAME?.trim() || "",
    habits: process.env.HABITS_TABLE_NAME?.trim() || "",
    refresh: process.env.REFRESH_TABLE_NAME?.trim() || "",
  };
}

async function queryAllKeys(
  table: string,
  pk: string,
): Promise<Array<{ pk: string; sk: string }>> {
  const keys: Array<{ pk: string; sk: string }> = [];
  let startKey: Record<string, unknown> | undefined;
  do {
    const r = await ddb.send(
      new QueryCommand({
        TableName: table,
        KeyConditionExpression: "pk = :p",
        ExpressionAttributeValues: { ":p": pk },
        ProjectionExpression: "pk, sk",
        ExclusiveStartKey: startKey,
      }),
    );
    for (const item of r.Items ?? []) {
      if (typeof item.pk === "string" && typeof item.sk === "string") {
        keys.push({ pk: item.pk, sk: item.sk });
      }
    }
    startKey = r.LastEvaluatedKey as Record<string, unknown> | undefined;
  } while (startKey);
  return keys;
}

async function deleteAllForPk(table: string, pk: string): Promise<number> {
  const keys = await queryAllKeys(table, pk);
  for (let i = 0; i < keys.length; i += 25) {
    const chunk = keys.slice(i, i + 25);
    await ddb.send(
      new BatchWriteCommand({
        RequestItems: {
          [table]: chunk.map((k) => ({
            DeleteRequest: { Key: { pk: k.pk, sk: k.sk } },
          })),
        },
      }),
    );
  }
  return keys.length;
}

async function putJournal(
  userId: string,
  items: Array<Record<string, unknown>>,
): Promise<void> {
  const { journal } = tables();
  if (!journal) throw new Error("JOURNAL_TABLE_NAME is not set");
  const puts = items.map((item) => ({
    PutRequest: {
      Item: {
        pk: userId,
        sk: `ENTRY#${item.id}`,
        ...item,
      },
    },
  }));
  if (items.length) {
    puts.push({
      PutRequest: {
        Item: {
          pk: userId,
          sk: "META",
          activeEntryId: items[items.length - 1]!.id,
        },
      },
    });
  }
  for (let i = 0; i < puts.length; i += 25) {
    await ddb.send(
      new BatchWriteCommand({
        RequestItems: { [journal]: puts.slice(i, i + 25) },
      }),
    );
  }
}

async function putChats(
  userId: string,
  chats: Array<Record<string, unknown>>,
): Promise<void> {
  const { assistantChat } = tables();
  if (!assistantChat || !chats.length) return;
  const now = new Date().toISOString();
  const threads = chats.map((c) => ({
    pk: userId,
    sk: `THREAD#${c.id}`,
    ...c,
  }));
  threads.push({
    pk: userId,
    sk: "META",
    id: "META",
    title: "",
    createdAt: now,
    updatedAt: now,
    messages: [],
  });
  for (let i = 0; i < threads.length; i += 25) {
    await ddb.send(
      new BatchWriteCommand({
        RequestItems: {
          [assistantChat]: threads.slice(i, i + 25).map((Item) => ({
            PutRequest: { Item },
          })),
        },
      }),
    );
  }
}

async function matchLibraryKeys(
  hints: string[],
  limit: number,
): Promise<string[]> {
  const { analytics } = tables();
  if (!analytics) return [];
  const matched: string[] = [];
  const seen = new Set<string>();
  let startKey: Record<string, unknown> | undefined;
  const keywordSets = hints.map(meditationHintKeywords);
  do {
    const r = await ddb.send(
      new QueryCommand({
        TableName: analytics,
        KeyConditionExpression: "pk = :p",
        ExpressionAttributeValues: { ":p": "USER#_" },
        ExclusiveStartKey: startKey,
        Limit: 40,
      }),
    );
    for (const item of r.Items ?? []) {
      if (typeof item.sk !== "string" || seen.has(item.sk)) continue;
      const hay = `${item.title ?? ""} ${item.name ?? ""} ${item.category ?? ""} ${item.tags ?? ""} ${item.style ?? ""}`
        .toLowerCase();
      const hit = keywordSets.some((ks) =>
        ks.some((k) => hay.includes(k)),
      );
      if (hit || matched.length < limit) {
        seen.add(item.sk);
        matched.push(item.sk);
        if (matched.length >= limit) return matched;
      }
    }
    startKey = r.LastEvaluatedKey as Record<string, unknown> | undefined;
  } while (startKey && matched.length < limit);
  return matched;
}

async function copyLibrary(userId: string, keys: string[]): Promise<number> {
  const { analytics } = tables();
  if (!analytics || !keys.length) return 0;
  let copied = 0;
  for (const sk of keys) {
    const got = await ddb.send(
      new GetCommand({
        TableName: analytics,
        Key: { pk: "USER#_", sk },
      }),
    );
    if (!got.Item) continue;
    await ddb.send(
      new PutCommand({
        TableName: analytics,
        Item: {
          ...got.Item,
          pk: `USER#${userId}`,
          sk,
          ownerId: userId,
          isPublic: false,
          visibility: "private",
        },
      }),
    );
    copied += 1;
  }
  return copied;
}

export type DeviceSeedPayload = {
  heal: Record<string, unknown>;
  focusSessions: Record<string, unknown>[];
  seededAt: string;
  fixtureVersion: number;
  /** Hash of guest-data fixture files — changes when seed JSON changes. */
  fixtureContentVersion: string;
  expectedThemes: Record<string, string[]>;
  testHooks: string[];
  /** Heal support country (ISO-2) from guest-heal-seed account. */
  supportCountry?: string | null;
  /** UK nation for region-filtered support services. */
  supportNation?: string | null;
};

function resolveGuestDataFile(name: string): string {
  const candidates = [
    join(__dirname, "guest-data", name),
    join(__dirname, "../../guest-data", name),
  ];
  for (const p of candidates) {
    try {
      readFileSync(p);
      return p;
    } catch {
      /* try next */
    }
  }
  return candidates[0]!;
}

/** Content hash of seed JSON — bump happens automatically when files change. */
export function guestFixtureContentVersion(): string {
  const h = createHash("sha256");
  for (const name of [
    "sam-guest-fixture.json",
    "guest-heal-seed.json",
    "guest-heal-seed-additions.json",
    "guest-heal-journal-links.json",
    "guest-heal-checkins.json",
    "guest-heal-finding-again.json",
  ]) {
    try {
      h.update(name);
      h.update("\0");
      h.update(readFileSync(resolveGuestDataFile(name)));
      h.update("\0");
    } catch {
      h.update(name);
      h.update(":missing\0");
    }
  }
  return h.digest("hex").slice(0, 16);
}

export async function wipeGuestUserData(userId: string): Promise<void> {
  const t = tables();
  if (t.journal) await deleteAllForPk(t.journal, userId);
  if (t.ideate) await deleteAllForPk(t.ideate, userId);
  if (t.assistantChat) await deleteAllForPk(t.assistantChat, userId);
  if (t.insights) await deleteAllForPk(t.insights, userId);
  if (t.analytics) await deleteAllForPk(t.analytics, `USER#${userId}`);
  if (t.habits) await deleteAllForPk(t.habits, userId);
}

/** Refresh tokens are keyed by hash — scan by userId (same as account-delete). */
export async function deleteRefreshTokensForUser(userId: string): Promise<void> {
  const refresh = tables().refresh;
  if (!refresh) return;
  let start: Record<string, unknown> | undefined;
  do {
    const page = await ddb.send(
      new ScanCommand({
        TableName: refresh,
        FilterExpression: "userId = :u",
        ExpressionAttributeValues: { ":u": userId },
        ProjectionExpression: "tokenHash",
        ExclusiveStartKey: start,
      }),
    );
    const hashes = (page.Items ?? [])
      .map((it) => it.tokenHash)
      .filter((h): h is string => typeof h === "string" && Boolean(h));
    for (let i = 0; i < hashes.length; i += 25) {
      const chunk = hashes.slice(i, i + 25);
      await ddb.send(
        new BatchWriteCommand({
          RequestItems: {
            [refresh]: chunk.map((tokenHash) => ({
              DeleteRequest: { Key: { tokenHash } },
            })),
          },
        }),
      );
    }
    start = page.LastEvaluatedKey as Record<string, unknown> | undefined;
  } while (start);
}

export type AlwaysNewAccountRow = {
  email: string;
  userId: string;
  displayName: string;
  isGuestAccount: true;
  isTestAccount: true;
  isAlwaysNewAccount: true;
  guestLabel: string;
  lastWipeAt: string | null;
  aiSpendLimitUsd: number;
  aiSpendSinceResetUsd: number;
  activeSession: boolean;
};

export async function upsertAlwaysNewUserRow(params?: {
  userId?: string;
  aiSpendLimitUsd?: number;
}): Promise<AlwaysNewAccountRow> {
  const { users } = tables();
  if (!users) throw new Error("USERS_TABLE_NAME is not set");
  const email = ALWAYS_NEW_EMAIL;
  const now = new Date().toISOString();
  const existing = await ddb.send(
    new GetCommand({ TableName: users, Key: { email } }),
  );
  const userId =
    (typeof existing.Item?.userId === "string" && existing.Item.userId.trim()) ||
    params?.userId ||
    randomUUID();
  const row = {
    email,
    userId,
    // Empty name so the app treats this as a brand-new signup.
    displayName: "",
    createdAt:
      typeof existing.Item?.createdAt === "string"
        ? existing.Item.createdAt
        : now,
    updatedAt: now,
    isGuestAccount: true as const,
    isTestAccount: true as const,
    isAlwaysNewAccount: true as const,
    guestIndex: 0,
    guestLabel: "always new",
    lastResetAt:
      typeof existing.Item?.lastResetAt === "string"
        ? existing.Item.lastResetAt
        : null,
    lastWipeAt:
      typeof existing.Item?.lastWipeAt === "string"
        ? existing.Item.lastWipeAt
        : null,
    aiSpendLimitUsd:
      typeof params?.aiSpendLimitUsd === "number"
        ? params.aiSpendLimitUsd
        : typeof existing.Item?.aiSpendLimitUsd === "number"
          ? existing.Item.aiSpendLimitUsd
          : DEFAULT_ALWAYS_NEW_AI_SPEND_LIMIT_USD,
    aiSpendSinceResetUsd:
      typeof existing.Item?.aiSpendSinceResetUsd === "number"
        ? existing.Item.aiSpendSinceResetUsd
        : 0,
    role:
      existing.Item?.role === "admin" ? ("admin" as const) : ("user" as const),
    // Plan survives ensure/wipe — only product data is cleared.
    plan:
      typeof existing.Item?.plan === "string" && existing.Item.plan.trim()
        ? existing.Item.plan
        : "free",
    ...(typeof existing.Item?.stripeCustomerId === "string"
      ? { stripeCustomerId: existing.Item.stripeCustomerId }
      : {}),
    ...(typeof existing.Item?.stripeSubscriptionId === "string"
      ? { stripeSubscriptionId: existing.Item.stripeSubscriptionId }
      : {}),
    ...(typeof existing.Item?.visionPicturesUsed === "number"
      ? { visionPicturesUsed: existing.Item.visionPicturesUsed }
      : {}),
    ...(typeof existing.Item?.visionMonthKey === "string"
      ? { visionMonthKey: existing.Item.visionMonthKey }
      : {}),
    ...(typeof existing.Item?.visionMonthUsed === "number"
      ? { visionMonthUsed: existing.Item.visionMonthUsed }
      : {}),
    ...(existing.Item?.visionAllowanceInitialized === true
      ? { visionAllowanceInitialized: true }
      : {}),
    // Fresh signup: no onboarding progress.
    appSettings: {},
  };
  await ddb.send(new PutCommand({ TableName: users, Item: row }));
  return {
    email: row.email,
    userId: row.userId,
    displayName: row.displayName,
    isGuestAccount: true,
    isTestAccount: true,
    isAlwaysNewAccount: true,
    guestLabel: row.guestLabel,
    lastWipeAt: row.lastWipeAt,
    aiSpendLimitUsd: row.aiSpendLimitUsd,
    aiSpendSinceResetUsd: row.aiSpendSinceResetUsd,
    activeSession: false,
  };
}

async function countActiveRefreshSessions(userId: string): Promise<number> {
  const refresh = tables().refresh;
  if (!refresh) return 0;
  let count = 0;
  let start: Record<string, unknown> | undefined;
  do {
    const page = await ddb.send(
      new ScanCommand({
        TableName: refresh,
        FilterExpression: "userId = :u",
        ExpressionAttributeValues: { ":u": userId },
        ProjectionExpression: "tokenHash",
        ExclusiveStartKey: start,
      }),
    );
    count += page.Items?.length ?? 0;
    start = page.LastEvaluatedKey as Record<string, unknown> | undefined;
  } while (start);
  return count;
}

export async function getAlwaysNewAccountStatus(): Promise<AlwaysNewAccountRow> {
  const row = await upsertAlwaysNewUserRow();
  const active = (await countActiveRefreshSessions(row.userId)) > 0;
  return { ...row, activeSession: active };
}

/**
 * Wipe product data + sessions + spend for new@ — leave Cognito identity.
 * Never seeds the Sam fixture.
 */
export async function wipeAlwaysNewAccount(userId: string): Promise<void> {
  await wipeGuestUserData(userId);
  await deleteRefreshTokensForUser(userId);
  const { users } = tables();
  if (!users) return;
  const got = await ddb.send(
    new GetCommand({ TableName: users, Key: { email: ALWAYS_NEW_EMAIL } }),
  );
  const now = new Date().toISOString();
  const base = got.Item ?? {
    email: ALWAYS_NEW_EMAIL,
    userId,
    createdAt: now,
  };
  await ddb.send(
    new PutCommand({
      TableName: users,
      Item: {
        ...base,
        email: ALWAYS_NEW_EMAIL,
        userId,
        displayName: "",
        updatedAt: now,
        isGuestAccount: true,
        isTestAccount: true,
        isAlwaysNewAccount: true,
        guestIndex: 0,
        guestLabel: "always new",
        lastWipeAt: now,
        lastResetAt: now,
        aiSpendSinceResetUsd: 0,
        aiSpendLimitUsd:
          typeof base.aiSpendLimitUsd === "number"
            ? base.aiSpendLimitUsd
            : DEFAULT_ALWAYS_NEW_AI_SPEND_LIMIT_USD,
        role: base.role === "admin" ? "admin" : "user",
        // Keep Free/Paid across wipe — only product data is cleared.
        plan:
          typeof base.plan === "string" && base.plan.trim()
            ? base.plan
            : "free",
        ...(typeof base.stripeCustomerId === "string"
          ? { stripeCustomerId: base.stripeCustomerId }
          : {}),
        ...(typeof base.stripeSubscriptionId === "string"
          ? { stripeSubscriptionId: base.stripeSubscriptionId }
          : {}),
        ...(typeof base.visionPicturesUsed === "number"
          ? { visionPicturesUsed: base.visionPicturesUsed }
          : {}),
        ...(typeof base.visionMonthKey === "string"
          ? { visionMonthKey: base.visionMonthKey }
          : {}),
        ...(typeof base.visionMonthUsed === "number"
          ? { visionMonthUsed: base.visionMonthUsed }
          : {}),
        ...(base.visionAllowanceInitialized === true
          ? { visionAllowanceInitialized: true }
          : {}),
        appSettings: {},
      },
    }),
  );
}

export async function seedGuestUserFromFixture(params: {
  userId: string;
  email: string;
}): Promise<{
  counts: {
    journal: number;
    lifeAreas: number;
    heal: number;
    chats: number;
    library: number;
  };
  deviceSeed: DeviceSeedPayload;
}> {
  const hand = loadHandGuestFixture();
  const converted = convertHandGuestFixture(hand);
  await wipeGuestUserData(params.userId);

  const { ideate } = tables();
  if (!ideate) throw new Error("IDEATE_TABLE_NAME is not set");

  const journalItems = converted.journalItems.map((item) => ({
    ...item,
    pk: params.userId,
  }));
  await putJournal(params.userId, journalItems);
  await putChats(params.userId, converted.chats);

  const libraryKeys = await matchLibraryKeys(
    converted.meditations.map((m) => m.library_audio_hint),
    Math.max(5, converted.meditations.length),
  );
  const library = await copyLibrary(params.userId, libraryKeys);

  const deviceSeed: DeviceSeedPayload = {
    heal: converted.heal,
    focusSessions: converted.focusSessions,
    seededAt: new Date().toISOString(),
    fixtureVersion: 1,
    fixtureContentVersion: guestFixtureContentVersion(),
    expectedThemes: converted.expectedThemes,
    testHooks: converted.testHooks,
    supportCountry: converted.supportCountry ?? null,
    supportNation: converted.supportNation ?? null,
  };

  await ddb.send(
    new PutCommand({
      TableName: ideate,
      Item: {
        pk: params.userId,
        sk: "STORE",
        updatedAt: converted.ideateStore.updatedAt,
        store: converted.ideateStore,
        guestDeviceSeed: deviceSeed,
      },
    }),
  );

  return {
    counts: {
      journal: journalItems.length,
      lifeAreas: hand.life_areas.length,
      heal: Array.isArray(converted.heal.items)
        ? converted.heal.items.length
        : 0,
      chats: converted.chats.length,
      library,
    },
    deviceSeed,
  };
}

export async function getGuestDeviceSeed(
  userId: string,
): Promise<DeviceSeedPayload | null> {
  const { ideate } = tables();
  if (!ideate) return null;
  const got = await ddb.send(
    new GetCommand({
      TableName: ideate,
      Key: { pk: userId, sk: "STORE" },
    }),
  );
  const seed = got.Item?.guestDeviceSeed as DeviceSeedPayload | undefined;
  return seed && seed.heal ? seed : null;
}

/**
 * Refresh guestDeviceSeed from fixture without wiping Ideate/journal/VB.
 * Pack seed updates land as overlays; seededAt bumps so clients re-hydrate.
 */
export async function overlayGuestDeviceSeedFromFixture(params: {
  userId: string;
  email: string;
}): Promise<DeviceSeedPayload> {
  const { ideate } = tables();
  if (!ideate) throw new Error("IDEATE_TABLE_NAME is not set");

  const hand = loadHandGuestFixture();
  const converted = convertHandGuestFixture(hand);
  const deviceSeed: DeviceSeedPayload = {
    heal: converted.heal,
    focusSessions: converted.focusSessions,
    seededAt: new Date().toISOString(),
    fixtureVersion: 1,
    fixtureContentVersion: guestFixtureContentVersion(),
    expectedThemes: converted.expectedThemes,
    testHooks: converted.testHooks,
    supportCountry: converted.supportCountry ?? null,
    supportNation: converted.supportNation ?? null,
  };

  await ddb.send(
    new UpdateCommand({
      TableName: ideate,
      Key: { pk: params.userId, sk: "STORE" },
      UpdateExpression:
        "SET guestDeviceSeed = :seed, updatedAt = :updatedAt",
      ExpressionAttributeValues: {
        ":seed": deviceSeed,
        ":updatedAt": new Date().toISOString(),
      },
    }),
  );

  void params.email;
  return deviceSeed;
}

/**
 * Ensure guest has device seed:
 * - missing → one-off full fixture seed
 * - fixture hash changed → overlay update on top (no wipe)
 * - same hash → return existing
 */
export async function ensureFreshGuestDeviceSeed(params: {
  userId: string;
  email: string;
}): Promise<DeviceSeedPayload | null> {
  const current = guestFixtureContentVersion();
  const existing = await getGuestDeviceSeed(params.userId);
  if (!existing) {
    const seeded = await seedGuestUserFromFixture(params);
    await markGuestReset(params.email, { ...seeded.counts, auto: 1 });
    return seeded.deviceSeed;
  }
  if (existing.fixtureContentVersion === current) return existing;
  return overlayGuestDeviceSeedFromFixture(params);
}

export async function upsertGuestUserRow(params: {
  email: string;
  userId?: string;
  guestIndex: number;
  displayName?: string;
  aiSpendLimitUsd?: number;
}): Promise<GuestUserRecord> {
  const { users } = tables();
  if (!users) throw new Error("USERS_TABLE_NAME is not set");
  const email = params.email.trim().toLowerCase();
  const now = new Date().toISOString();
  const existing = await ddb.send(
    new GetCommand({ TableName: users, Key: { email } }),
  );
  const userId =
    (typeof existing.Item?.userId === "string" && existing.Item.userId.trim()) ||
    params.userId ||
    randomUUID();
  const prev = (existing.Item ?? {}) as Record<string, unknown>;
  const row: GuestUserRecord & Record<string, unknown> = {
    ...prev,
    email,
    userId,
    displayName: params.displayName?.trim() || "Sam",
    createdAt:
      typeof prev.createdAt === "string" ? prev.createdAt : now,
    updatedAt: now,
    isGuestAccount: true,
    isTestAccount: true,
    guestIndex: params.guestIndex,
    guestLabel: guestLabelForIndex(params.guestIndex),
    lastResetAt:
      typeof prev.lastResetAt === "string" ? prev.lastResetAt : null,
    aiSpendLimitUsd:
      typeof params.aiSpendLimitUsd === "number"
        ? params.aiSpendLimitUsd
        : typeof prev.aiSpendLimitUsd === "number"
          ? prev.aiSpendLimitUsd
          : DEFAULT_GUEST_AI_SPEND_LIMIT_USD,
    aiSpendSinceResetUsd:
      typeof prev.aiSpendSinceResetUsd === "number"
        ? prev.aiSpendSinceResetUsd
        : 0,
    // Privileges / billing / vision counters survive upsert.
    role: prev.role === "admin" ? "admin" : "user",
    plan:
      typeof prev.plan === "string" && prev.plan.trim() ? prev.plan : "free",
  };
  await ddb.send(new PutCommand({ TableName: users, Item: row }));
  return row as GuestUserRecord;
}

export async function markGuestReset(
  email: string,
  counts: Record<string, number>,
): Promise<void> {
  const { users } = tables();
  if (!users) return;
  const got = await ddb.send(
    new GetCommand({ TableName: users, Key: { email } }),
  );
  if (!got.Item) return;
  await ddb.send(
    new PutCommand({
      TableName: users,
      Item: {
        ...got.Item,
        lastResetAt: new Date().toISOString(),
        aiSpendSinceResetUsd: 0,
        lastResetCounts: counts,
        updatedAt: new Date().toISOString(),
      },
    }),
  );
}

export async function listGuestUsers(): Promise<GuestUserRecord[]> {
  const { users } = tables();
  if (!users) return [];
  const out: GuestUserRecord[] = [];
  let startKey: Record<string, unknown> | undefined;
  do {
    const r = await ddb.send(
      new ScanCommand({
        TableName: users,
        FilterExpression: "isGuestAccount = :t",
        ExpressionAttributeValues: { ":t": true },
        ExclusiveStartKey: startKey,
      }),
    );
    for (const item of r.Items ?? []) {
      if (typeof item.email !== "string" || typeof item.userId !== "string") {
        continue;
      }
      if (!item.email.endsWith("@consciously.live")) continue;
      if (!String(item.email).startsWith("guest")) continue;
      out.push({
        email: item.email,
        userId: item.userId,
        displayName:
          typeof item.displayName === "string" ? item.displayName : "Sam",
        createdAt: typeof item.createdAt === "string" ? item.createdAt : "",
        updatedAt: typeof item.updatedAt === "string" ? item.updatedAt : "",
        isGuestAccount: true,
        isTestAccount: true,
        guestIndex:
          typeof item.guestIndex === "number"
            ? item.guestIndex
            : guestEmailForIndex(1) === item.email
              ? 1
              : 99,
        guestLabel:
          typeof item.guestLabel === "string"
            ? item.guestLabel
            : guestLabelForIndex(
                typeof item.guestIndex === "number" ? item.guestIndex : 1,
              ),
        lastResetAt:
          typeof item.lastResetAt === "string" ? item.lastResetAt : null,
        aiSpendLimitUsd:
          typeof item.aiSpendLimitUsd === "number"
            ? item.aiSpendLimitUsd
            : DEFAULT_GUEST_AI_SPEND_LIMIT_USD,
        aiSpendSinceResetUsd:
          typeof item.aiSpendSinceResetUsd === "number"
            ? item.aiSpendSinceResetUsd
            : 0,
      });
    }
    startKey = r.LastEvaluatedKey as Record<string, unknown> | undefined;
  } while (startKey);
  return out.sort((a, b) => a.guestIndex - b.guestIndex);
}

export async function deleteGuestUserRow(email: string): Promise<void> {
  const { users } = tables();
  if (!users) return;
  await ddb.send(new DeleteCommand({ TableName: users, Key: { email } }));
}

export async function nextGuestIndex(): Promise<number> {
  const guests = await listGuestUsers();
  if (!guests.length) return 1;
  return Math.max(...guests.map((g) => g.guestIndex)) + 1;
}

/** @deprecated Sonnet regenerate disabled — hand fixture is source of truth. */
export async function saveActiveFixture(_fixture: unknown): Promise<void> {
  throw new Error(
    "Regenerate is disabled; edit backend/guest-data/sam-guest-fixture.json by hand.",
  );
}
