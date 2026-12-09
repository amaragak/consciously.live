import { randomUUID } from "crypto";
import { DynamoDBClient } from "@aws-sdk/client-dynamodb";
import {
  DynamoDBDocumentClient,
  GetCommand,
  PutCommand,
  ScanCommand,
  UpdateCommand,
} from "@aws-sdk/lib-dynamodb";
import {
  normalizePlan,
  normalizeRole,
  type ConsciouslyPlan,
  type ConsciouslyRole,
} from "./consciously-privileges";

const ddb = DynamoDBDocumentClient.from(new DynamoDBClient({}));

function usersTableName(): string {
  const n = process.env.USERS_TABLE_NAME?.trim();
  if (!n) throw new Error("USERS_TABLE_NAME is not set");
  return n;
}

/** Copy a waitlist brief onto the account the first time this email signs in. */
async function linkWaitlistToUser(email: string, userId: string): Promise<void> {
  const table = process.env.WAITLIST_TABLE_NAME?.trim();
  if (!table) return;
  try {
    const got = await ddb.send(new GetCommand({ TableName: table, Key: { email } }));
    const item = got.Item;
    if (!item || item.kind === "rate") return;
    const brief =
      typeof item.brief === "string" && item.brief.trim() ? item.brief.trim() : null;
    const source = typeof item.source === "string" ? item.source : null;
    const joinedAt = typeof item.createdAt === "string" ? item.createdAt : null;
    await ddb.send(
      new UpdateCommand({
        TableName: usersTableName(),
        Key: { email },
        UpdateExpression:
          "SET waitlistBrief = :b, waitlistSource = :s, waitlistJoinedAt = :t",
        ExpressionAttributeValues: { ":b": brief, ":s": source, ":t": joinedAt },
      }),
    );
    if (item.userId !== userId) {
      await ddb.send(
        new UpdateCommand({
          TableName: table,
          Key: { email },
          UpdateExpression: "SET userId = :u",
          ExpressionAttributeValues: { ":u": userId },
        }),
      );
    }
  } catch (err) {
    console.error("waitlist link", err);
  }
}

export type ConsciouslyUserRecord = {
  email: string;
  userId: string;
  displayName: string | null;
  cognitoSub: string | null;
  role: ConsciouslyRole;
  plan: ConsciouslyPlan;
  createdAt: string;
};

function fromItem(
  email: string,
  existing: Record<string, unknown>,
  cognitoSubOverride?: string | null,
): ConsciouslyUserRecord {
  const userId =
    typeof existing.userId === "string" ? existing.userId.trim() : "";
  if (!userId) throw new Error("User record missing userId");
  const displayName =
    typeof existing.displayName === "string" && existing.displayName.trim()
      ? existing.displayName.trim()
      : null;
  const cognitoSub =
    (cognitoSubOverride && cognitoSubOverride.trim()) ||
    (typeof existing.cognitoSub === "string" && existing.cognitoSub.trim()
      ? existing.cognitoSub.trim()
      : null);
  return {
    email,
    userId,
    displayName,
    cognitoSub,
    role: normalizeRole(existing.role),
    plan: normalizePlan(existing.plan),
    createdAt:
      typeof existing.createdAt === "string"
        ? existing.createdAt
        : new Date().toISOString(),
  };
}

/**
 * Stable Consciously identity is email → userId (JWT `sub`).
 * Cognito `sub` is stored as `cognitoSub` for linking; never used as JWT sub.
 * `role` / `plan` default to user / free; elevate via Users row or ADMIN_EMAILS.
 */
export async function getOrCreateUserByEmail(
  emailRaw: string,
  opts?: { cognitoSub?: string | null },
): Promise<ConsciouslyUserRecord> {
  const email = emailRaw.trim().toLowerCase();
  if (!email || !email.includes("@")) {
    throw new Error("Valid email is required");
  }
  const table = usersTableName();
  const got = await ddb.send(
    new GetCommand({
      TableName: table,
      Key: { email },
    }),
  );
    const existing = got.Item as Record<string, unknown> | undefined;
  if (existing && typeof existing.userId === "string" && existing.userId.trim()) {
    const incoming = opts?.cognitoSub?.trim() || null;
    const prior =
      typeof existing.cognitoSub === "string" && existing.cognitoSub.trim()
        ? existing.cognitoSub.trim()
        : null;
    if (incoming && incoming !== prior) {
      await ddb.send(
        new UpdateCommand({
          TableName: table,
          Key: { email },
          UpdateExpression: "SET cognitoSub = :c",
          ExpressionAttributeValues: { ":c": incoming },
        }),
      );
    }
    const user = fromItem(email, existing, incoming);
    await linkWaitlistToUser(email, user.userId);
    try {
      const { ensureDefaultUsername } = await import("./username-registry");
      await ensureDefaultUsername({ email, userId: user.userId });
    } catch (err) {
      console.error("ensureDefaultUsername", err);
    }
    return user;
  }

  const userId = randomUUID();
  const now = new Date().toISOString();
  const cognitoSub = opts?.cognitoSub?.trim() || null;
  try {
    await ddb.send(
      new PutCommand({
        TableName: table,
        Item: {
          email,
          userId,
          createdAt: now,
          role: "user",
          plan: "free",
          ...(cognitoSub ? { cognitoSub } : {}),
        },
        ConditionExpression: "attribute_not_exists(#e)",
        ExpressionAttributeNames: { "#e": "email" },
      }),
    );
    const user = {
      email,
      userId,
      displayName: null,
      cognitoSub,
      role: "user" as const,
      plan: "free" as const,
      createdAt: now,
    };
    await linkWaitlistToUser(email, userId);
    try {
      const { ensureDefaultUsername } = await import("./username-registry");
      await ensureDefaultUsername({ email, userId });
    } catch (err) {
      console.error("ensureDefaultUsername", err);
    }
    return user;
  } catch (e: unknown) {
    const name =
      e && typeof e === "object" && "name" in e
        ? String((e as { name: string }).name)
        : "";
    if (name !== "ConditionalCheckFailedException") throw e;
    return getOrCreateUserByEmail(email, opts);
  }
}

/** Load privileges for an existing email (refresh / handoff). Missing → defaults. */
export async function getUserPrivilegesByEmail(emailRaw: string): Promise<{
  role: ConsciouslyRole;
  plan: ConsciouslyPlan;
  displayName: string | null;
}> {
  const email = emailRaw.trim().toLowerCase();
  if (!email) {
    return { role: "user", plan: "free", displayName: null };
  }
  try {
    const got = await ddb.send(
      new GetCommand({
        TableName: usersTableName(),
        Key: { email },
      }),
    );
    const item = got.Item as Record<string, unknown> | undefined;
    if (!item) {
      return { role: "user", plan: "free", displayName: null };
    }
    const displayName =
      typeof item.displayName === "string" && item.displayName.trim()
        ? item.displayName.trim()
        : null;
    return {
      role: normalizeRole(item.role),
      plan: normalizePlan(item.plan),
      displayName,
    };
  } catch {
    return { role: "user", plan: "free", displayName: null };
  }
}

/** Accounts that should stay Paid (admin / ops seed — no checkout yet). */
export const SEEDED_PAID_EMAILS = [
  "alexmaragakis@hotmail.co.uk",
  "guest@consciously.live",
  "new@consciously.live",
] as const;

/** Set plan=paid when the Users row already exists. Skips missing emails. */
export async function ensureSeededPaidPlans(
  emails: readonly string[] = SEEDED_PAID_EMAILS,
): Promise<{ email: string; ok: boolean; error?: string }[]> {
  const out: { email: string; ok: boolean; error?: string }[] = [];
  for (const raw of emails) {
    const email = raw.trim().toLowerCase();
    try {
      await updateUserPlan(email, "paid");
      out.push({ email, ok: true });
    } catch (e) {
      out.push({
        email,
        ok: false,
        error: e instanceof Error ? e.message : String(e),
      });
    }
  }
  return out;
}

/** Elevate / demote plan after Stripe events. Optionally stash customer ids. */
export async function updateUserPlan(
  emailRaw: string,
  plan: ConsciouslyPlan,
  opts?: {
    stripeCustomerId?: string | null;
    stripeSubscriptionId?: string | null;
  },
): Promise<void> {
  const email = emailRaw.trim().toLowerCase();
  if (!email || !email.includes("@")) {
    throw new Error("Valid email is required");
  }
  const nextPlan = normalizePlan(plan);
  const names: Record<string, string> = { "#p": "plan" };
  const values: Record<string, unknown> = { ":p": nextPlan };
  const sets = ["#p = :p"];
  const removes: string[] = [];

  if (opts && "stripeCustomerId" in opts) {
    names["#sc"] = "stripeCustomerId";
    if (opts.stripeCustomerId && opts.stripeCustomerId.trim()) {
      values[":sc"] = opts.stripeCustomerId.trim();
      sets.push("#sc = :sc");
    } else {
      removes.push("#sc");
    }
  }
  if (opts && "stripeSubscriptionId" in opts) {
    names["#ss"] = "stripeSubscriptionId";
    if (opts.stripeSubscriptionId && opts.stripeSubscriptionId.trim()) {
      values[":ss"] = opts.stripeSubscriptionId.trim();
      sets.push("#ss = :ss");
    } else {
      removes.push("#ss");
    }
  }

  const parts = [`SET ${sets.join(", ")}`];
  if (removes.length) parts.push(`REMOVE ${removes.join(", ")}`);

  await ddb.send(
    new UpdateCommand({
      TableName: usersTableName(),
      Key: { email },
      UpdateExpression: parts.join(" "),
      ExpressionAttributeNames: names,
      ExpressionAttributeValues: values,
      ConditionExpression: "attribute_exists(email)",
    }),
  );
}

/** Look up email by Stripe customer id (webhook fallback). */
export async function findUserEmailByStripeCustomerId(
  customerIdRaw: string,
): Promise<string | null> {
  const customerId = customerIdRaw.trim();
  if (!customerId) return null;
  // Users table is keyed by email — scan is fine for low volume; add GSI later if needed.
  const out = await ddb.send(
    new ScanCommand({
      TableName: usersTableName(),
      FilterExpression: "stripeCustomerId = :c",
      ExpressionAttributeValues: { ":c": customerId },
      ProjectionExpression: "email",
      Limit: 1,
    }),
  );
  const item = out.Items?.[0] as { email?: unknown } | undefined;
  return typeof item?.email === "string" && item.email.trim()
    ? item.email.trim().toLowerCase()
    : null;
}
