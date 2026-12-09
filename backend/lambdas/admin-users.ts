/**
 * Admin › Users — look up a Users row and switch Free / Paid.
 * GET  /admin/users?email=
 * POST /admin/users { action: "set-plan", email, plan: "free"|"paid" }
 */

import type {
  APIGatewayProxyEventV2,
  APIGatewayProxyStructuredResultV2,
} from "aws-lambda";
import { DynamoDBClient } from "@aws-sdk/client-dynamodb";
import {
  DynamoDBDocumentClient,
  GetCommand,
} from "@aws-sdk/lib-dynamodb";
import { requireAdminJson } from "./_shared/admin-auth";
import { optionsAuth, jsonAuth } from "./_shared/consciously-auth-http";
import {
  normalizePlan,
  normalizeRole,
  planFromTier,
  planTier,
  type ConsciouslyPlanTier,
} from "./_shared/consciously-privileges";
import {
  getUserPrivilegesByEmail,
  updateUserPlan,
} from "./_shared/consciously-users";
import { getVisionAllowance } from "./_shared/vision-picture-allowance";

const ddb = DynamoDBDocumentClient.from(new DynamoDBClient({}), {
  marshallOptions: { removeUndefinedValues: true },
});

function json(
  statusCode: number,
  payload: Record<string, unknown>,
): APIGatewayProxyStructuredResultV2 {
  return jsonAuth(statusCode, payload);
}

function parseBody(event: APIGatewayProxyEventV2): Record<string, unknown> {
  if (!event.body) return {};
  try {
    const raw = event.isBase64Encoded
      ? Buffer.from(event.body, "base64").toString("utf8")
      : event.body;
    const j = JSON.parse(raw);
    return j && typeof j === "object" ? (j as Record<string, unknown>) : {};
  } catch {
    return {};
  }
}

function usersTableName(): string | null {
  return process.env.USERS_TABLE_NAME?.trim() || null;
}

async function loadUserDetail(emailRaw: string): Promise<{
  email: string;
  userId: string | null;
  displayName: string | null;
  role: string;
  plan: string;
  planTier: ConsciouslyPlanTier;
  createdAt: string | null;
  isGuestAccount: boolean;
  isAlwaysNewAccount: boolean;
  allowance: Awaited<ReturnType<typeof getVisionAllowance>> | null;
} | null> {
  const email = emailRaw.trim().toLowerCase();
  if (!email || !email.includes("@")) return null;
  const table = usersTableName();
  if (!table) return null;
  const got = await ddb.send(
    new GetCommand({ TableName: table, Key: { email } }),
  );
  const item = got.Item;
  if (!item) return null;
  const priv = await getUserPrivilegesByEmail(email);
  const userId =
    typeof item.userId === "string" && item.userId.trim()
      ? item.userId.trim()
      : null;
  const allowance =
    userId != null
      ? await getVisionAllowance({
          email,
          userId,
          plan: priv.plan,
        })
      : null;
  return {
    email,
    userId,
    displayName:
      typeof item.displayName === "string" ? item.displayName : null,
    role: normalizeRole(item.role ?? priv.role),
    plan: normalizePlan(item.plan ?? priv.plan),
    planTier: planTier(priv.plan),
    createdAt: typeof item.createdAt === "string" ? item.createdAt : null,
    isGuestAccount: item.isGuestAccount === true,
    isAlwaysNewAccount: item.isAlwaysNewAccount === true,
    allowance,
  };
}

export async function handler(
  event: APIGatewayProxyEventV2,
): Promise<APIGatewayProxyStructuredResultV2> {
  const method = event.requestContext.http.method;
  if (method === "OPTIONS") return optionsAuth(event);

  const auth = await requireAdminJson(event);
  if ("statusCode" in auth) return auth;

  if (method === "GET") {
    const email = (event.queryStringParameters?.email ?? "").trim();
    if (!email) {
      return json(400, { error: "email query param is required" });
    }
    const user = await loadUserDetail(email);
    if (!user) return json(404, { error: "User not found" });
    return json(200, { user });
  }

  if (method !== "POST") return json(405, { error: "Method not allowed" });

  const body = parseBody(event);
  const action = typeof body.action === "string" ? body.action.trim() : "";
  if (action !== "set-plan") {
    return json(400, { error: 'action must be "set-plan"' });
  }
  const email =
    typeof body.email === "string" ? body.email.trim().toLowerCase() : "";
  if (!email || !email.includes("@")) {
    return json(400, { error: "Valid email is required" });
  }
  const tierRaw =
    typeof body.plan === "string"
      ? body.plan.trim().toLowerCase()
      : typeof body.tier === "string"
        ? body.tier.trim().toLowerCase()
        : "";
  if (tierRaw !== "free" && tierRaw !== "paid") {
    return json(400, { error: 'plan must be "free" or "paid"' });
  }
  const next = planFromTier(tierRaw);
  try {
    await updateUserPlan(email, next);
  } catch (e) {
    const msg = e instanceof Error ? e.message : String(e);
    if (/conditional|not found|does not exist/i.test(msg)) {
      return json(404, { error: "User not found" });
    }
    return json(500, { error: msg.slice(0, 400) });
  }
  const user = await loadUserDetail(email);
  return json(200, { ok: true, user });
}
