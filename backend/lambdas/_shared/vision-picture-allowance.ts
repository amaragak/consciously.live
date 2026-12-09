/**
 * Vision board created-picture allowance (not meditation credits).
 * Free: 3 lifetime. Paid: 15 starter, then 5 / calendar month (UTC).
 * Counters live on the Users row.
 */

import { DynamoDBClient } from "@aws-sdk/client-dynamodb";
import {
  DynamoDBDocumentClient,
  GetCommand,
  UpdateCommand,
} from "@aws-sdk/lib-dynamodb";
import {
  isPaidPlan,
  planTier,
  type ConsciouslyPlan,
} from "./consciously-privileges";

const ddb = DynamoDBDocumentClient.from(new DynamoDBClient({}), {
  marshallOptions: { removeUndefinedValues: true },
});

export const VISION_FREE_TOTAL = 3;
export const VISION_PAID_STARTER = 15;
export const VISION_PAID_MONTHLY = 5;

function usersTableName(): string | null {
  return process.env.USERS_TABLE_NAME?.trim() || null;
}

function ideateTableName(): string | null {
  return process.env.IDEATE_TABLE_NAME?.trim() || null;
}

export function visionMonthKey(d = new Date()): string {
  const y = d.getUTCFullYear();
  const m = String(d.getUTCMonth() + 1).padStart(2, "0");
  return `${y}-${m}`;
}

/** 1st of next UTC month, for “More on 1 January”. */
export function nextVisionMonthResetLabel(d = new Date()): string {
  const next = new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth() + 1, 1));
  return next.toLocaleDateString("en-GB", {
    day: "numeric",
    month: "long",
    timeZone: "UTC",
  });
}

export type VisionAllowancePhase = "free" | "starter" | "monthly";

export type VisionAllowanceSnapshot = {
  plan: "free" | "paid";
  phase: VisionAllowancePhase;
  remaining: number;
  canCreate: boolean;
  /** Lifetime counted creates (excl. uploads / default hero). */
  used: number;
  /** Creates counting against this month’s 5 (paid, after starter). */
  monthUsed: number;
  monthKey: string;
  /** Human date for next monthly top-up, e.g. "1 January". */
  moreOn: string;
  /** UI copy line for the create screen. */
  label: string;
};

type UserVisionFields = {
  email: string;
  plan: ConsciouslyPlan;
  visionPicturesUsed?: number;
  visionMonthKey?: string;
  visionMonthUsed?: number;
  visionAllowanceInitialized?: boolean;
};

async function getUserItem(email: string): Promise<Record<string, unknown> | null> {
  const table = usersTableName();
  if (!table) return null;
  const got = await ddb.send(
    new GetCommand({ TableName: table, Key: { email } }),
  );
  return (got.Item as Record<string, unknown> | undefined) ?? null;
}

/** Count board items that look AI-created (have a prompt), minus default hero. */
export async function countCreatedVisionPictures(
  userId: string,
): Promise<number> {
  const table = ideateTableName();
  if (!table || !userId) return 0;
  try {
    const got = await ddb.send(
      new GetCommand({
        TableName: table,
        Key: { pk: userId, sk: "STORE" },
      }),
    );
    const vb = got.Item?.visionBoard as
      | {
          items?: unknown[];
          defaultHeroSeeded?: unknown;
        }
      | undefined;
    const items = Array.isArray(vb?.items) ? vb!.items! : [];
    let n = 0;
    for (const raw of items) {
      if (!raw || typeof raw !== "object") continue;
      const prompt = (raw as { prompt?: unknown }).prompt;
      if (typeof prompt === "string" && prompt.trim()) n += 1;
    }
    if (vb?.defaultHeroSeeded === true && n > 0) n -= 1;
    return Math.max(0, n);
  } catch (e) {
    console.error("countCreatedVisionPictures", e);
    return 0;
  }
}

function snapshotFromFields(fields: UserVisionFields): VisionAllowanceSnapshot {
  const paid = isPaidPlan(fields.plan);
  const used = Math.max(0, Math.floor(fields.visionPicturesUsed ?? 0));
  const monthKey = visionMonthKey();
  const monthUsed =
    fields.visionMonthKey === monthKey
      ? Math.max(0, Math.floor(fields.visionMonthUsed ?? 0))
      : 0;
  const moreOn = nextVisionMonthResetLabel();

  if (!paid) {
    const remaining = Math.max(0, VISION_FREE_TOTAL - used);
    const canCreate = remaining > 0;
    let label: string;
    if (!canCreate) {
      label = `You've used your ${VISION_FREE_TOTAL} free pictures.`;
    } else if (remaining === 1) {
      label = "1 free picture left";
    } else {
      label = `${remaining} free pictures left`;
    }
    return {
      plan: "free",
      phase: "free",
      remaining,
      canCreate,
      used,
      monthUsed: 0,
      monthKey,
      moreOn,
      label,
    };
  }

  if (used < VISION_PAID_STARTER) {
    const remaining = VISION_PAID_STARTER - used;
    return {
      plan: "paid",
      phase: "starter",
      remaining,
      canCreate: remaining > 0,
      used,
      monthUsed,
      monthKey,
      moreOn,
      label:
        remaining === 1 ? "1 picture left" : `${remaining} pictures left`,
    };
  }

  const remaining = Math.max(0, VISION_PAID_MONTHLY - monthUsed);
  const canCreate = remaining > 0;
  let label: string;
  if (!canCreate) {
    label = `No pictures left this month. More on ${moreOn}.`;
  } else if (remaining === 1) {
    label = "1 left this month";
  } else {
    label = `${remaining} left this month`;
  }
  return {
    plan: "paid",
    phase: "monthly",
    remaining,
    canCreate,
    used,
    monthUsed,
    monthKey,
    moreOn,
    label,
  };
}

/**
 * Ensure lifetime counter is initialized from the board for existing users.
 * Idempotent via visionAllowanceInitialized.
 */
export async function ensureVisionAllowanceInitialized(params: {
  email: string;
  userId: string;
  plan: ConsciouslyPlan;
}): Promise<UserVisionFields> {
  const email = params.email.trim().toLowerCase();
  const item = await getUserItem(email);
  if (!item) {
    return {
      email,
      plan: params.plan,
      visionPicturesUsed: 0,
      visionAllowanceInitialized: true,
    };
  }
  const plan = params.plan;
  if (item.visionAllowanceInitialized === true) {
    return {
      email,
      plan,
      visionPicturesUsed:
        typeof item.visionPicturesUsed === "number"
          ? item.visionPicturesUsed
          : 0,
      visionMonthKey:
        typeof item.visionMonthKey === "string" ? item.visionMonthKey : undefined,
      visionMonthUsed:
        typeof item.visionMonthUsed === "number" ? item.visionMonthUsed : undefined,
      visionAllowanceInitialized: true,
    };
  }

  const counted = await countCreatedVisionPictures(params.userId);
  const table = usersTableName();
  if (table) {
    try {
      await ddb.send(
        new UpdateCommand({
          TableName: table,
          Key: { email },
          UpdateExpression:
            "SET visionPicturesUsed = if_not_exists(visionPicturesUsed, :u), visionAllowanceInitialized = :t",
          ExpressionAttributeValues: {
            ":u": counted,
            ":t": true,
          },
        }),
      );
    } catch (e) {
      console.error("ensureVisionAllowanceInitialized", e);
    }
  }
  return {
    email,
    plan,
    visionPicturesUsed: counted,
    visionAllowanceInitialized: true,
  };
}

export async function getVisionAllowance(params: {
  email: string;
  userId: string;
  plan: ConsciouslyPlan;
}): Promise<VisionAllowanceSnapshot> {
  const fields = await ensureVisionAllowanceInitialized(params);
  return snapshotFromFields(fields);
}

export type VisionChargeResult =
  | { ok: true; snapshot: VisionAllowanceSnapshot }
  | { ok: false; error: string; snapshot: VisionAllowanceSnapshot };

/** Reserve one create. Call before generate; refund on failure. */
export async function chargeVisionPicture(params: {
  email: string;
  userId: string;
  plan: ConsciouslyPlan;
}): Promise<VisionChargeResult> {
  const email = params.email.trim().toLowerCase();
  let fields = await ensureVisionAllowanceInitialized(params);
  const before = snapshotFromFields(fields);
  if (!before.canCreate) {
    return { ok: false, error: before.label, snapshot: before };
  }

  const table = usersTableName();
  if (!table) {
    return {
      ok: false,
      error: "USERS_TABLE_NAME is not set",
      snapshot: before,
    };
  }

  const monthKey = visionMonthKey();
  const used = fields.visionPicturesUsed ?? 0;
  const nextUsed = used + 1;
  const paid = isPaidPlan(params.plan);
  const inMonthly = paid && used >= VISION_PAID_STARTER;
  const prevMonthKey =
    typeof fields.visionMonthKey === "string" ? fields.visionMonthKey : "";
  const prevMonthUsed =
    prevMonthKey === monthKey ? (fields.visionMonthUsed ?? 0) : 0;
  const nextMonthUsed = inMonthly ? prevMonthUsed + 1 : prevMonthUsed;

  try {
    if (inMonthly) {
      await ddb.send(
        new UpdateCommand({
          TableName: table,
          Key: { email },
          UpdateExpression:
            "SET visionPicturesUsed = :u, visionMonthKey = :mk, visionMonthUsed = :mu, visionAllowanceInitialized = :t",
          ExpressionAttributeValues: {
            ":u": nextUsed,
            ":mk": monthKey,
            ":mu": nextMonthUsed,
            ":t": true,
            ":cap": VISION_PAID_MONTHLY,
          },
          ConditionExpression:
            "attribute_not_exists(visionMonthUsed) OR visionMonthKey <> :mk OR visionMonthUsed < :cap",
        }),
      );
    } else {
      await ddb.send(
        new UpdateCommand({
          TableName: table,
          Key: { email },
          UpdateExpression:
            "SET visionPicturesUsed = :u, visionAllowanceInitialized = :t",
          ExpressionAttributeValues: {
            ":u": nextUsed,
            ":t": true,
            ":cap": paid ? VISION_PAID_STARTER : VISION_FREE_TOTAL,
          },
          ConditionExpression:
            "attribute_not_exists(visionPicturesUsed) OR visionPicturesUsed < :cap",
        }),
      );
    }
  } catch (e) {
    console.warn("chargeVisionPicture denied", e);
    const snap = await getVisionAllowance(params);
    return { ok: false, error: snap.label, snapshot: snap };
  }

  fields = {
    ...fields,
    visionPicturesUsed: nextUsed,
    ...(inMonthly
      ? { visionMonthKey: monthKey, visionMonthUsed: nextMonthUsed }
      : {}),
  };
  return { ok: true, snapshot: snapshotFromFields(fields) };
}

/** Undo a charge after a failed generate. */
export async function refundVisionPicture(params: {
  email: string;
  userId: string;
  plan: ConsciouslyPlan;
}): Promise<void> {
  const email = params.email.trim().toLowerCase();
  const table = usersTableName();
  if (!table) return;
  const fields = await ensureVisionAllowanceInitialized(params);
  const used = fields.visionPicturesUsed ?? 0;
  if (used <= 0) return;
  const nextUsed = used - 1;
  const monthKey = visionMonthKey();
  const paid = isPaidPlan(params.plan);
  // Refunded create was monthly if we were already at/above starter before charge,
  // i.e. used > STARTER after charge means used-1 >= STARTER before… after charge used was N,
  // before was N-1. Monthly if before >= STARTER i.e. used-1 >= STARTER i.e. used > STARTER.
  const wasMonthly = paid && used > VISION_PAID_STARTER;
  const prevMonthKey = fields.visionMonthKey;
  const prevMonthUsed = fields.visionMonthUsed ?? 0;

  try {
    if (
      wasMonthly &&
      prevMonthKey === monthKey &&
      prevMonthUsed > 0
    ) {
      await ddb.send(
        new UpdateCommand({
          TableName: table,
          Key: { email },
          UpdateExpression:
            "SET visionPicturesUsed = :u, visionMonthUsed = :mu",
          ExpressionAttributeValues: {
            ":u": nextUsed,
            ":mu": Math.max(0, prevMonthUsed - 1),
          },
        }),
      );
    } else {
      await ddb.send(
        new UpdateCommand({
          TableName: table,
          Key: { email },
          UpdateExpression: "SET visionPicturesUsed = :u",
          ExpressionAttributeValues: { ":u": nextUsed },
        }),
      );
    }
  } catch (e) {
    console.error("refundVisionPicture", e);
  }
}

void planTier;
