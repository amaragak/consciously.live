/**
 * Guest login — issues a normal session for the shared guest@ account.
 * POST /auth/guest (no body). No email / magic link.
 * Session is always read-only (consciously-guest-account-v4).
 */

import type {
  APIGatewayProxyEventV2,
  APIGatewayProxyStructuredResultV2,
} from "aws-lambda";
import { DynamoDBClient } from "@aws-sdk/client-dynamodb";
import {
  DynamoDBDocumentClient,
  GetCommand,
  PutCommand,
} from "@aws-sdk/lib-dynamodb";
import { signConsciouslyJwt } from "./_shared/consciously-jwt";
import { optionsAuth } from "./_shared/consciously-auth-http";
import {
  corsHeadersForEvent,
  newOpaqueToken,
  REFRESH_TOKEN_TTL_SEC,
  sessionSetCookieHeaders,
  sha256Hex,
} from "./_shared/consciously-auth-tokens";
import { resolvePrivileges } from "./_shared/consciously-privileges";
import { guestEmailForIndex } from "./_shared/guest-account-types";
import { rateLimited } from "./_shared/rate-limit";

/** Shared public guest — Continue-as-guest logs into this user (read-only). */
export const GUEST_ACCOUNT_EMAIL = guestEmailForIndex(1);
/** Never show a persona name to visitors. */
export const GUEST_ACCOUNT_DISPLAY_NAME = "Guest";

/* Was (Continue-as-guest → personal hotmail account):
export const GUEST_ACCOUNT_EMAIL = "alexmaragakis@hotmail.co.uk";
export const GUEST_ACCOUNT_DISPLAY_NAME = "Alex";
*/

const ddb = DynamoDBDocumentClient.from(new DynamoDBClient({}));

function json(
  event: APIGatewayProxyEventV2,
  statusCode: number,
  payload: Record<string, unknown>,
  setCookies?: string[],
): APIGatewayProxyStructuredResultV2 {
  return {
    statusCode,
    headers: {
      "Content-Type": "application/json",
      ...corsHeadersForEvent(event),
    },
    ...(setCookies?.length ? { cookies: setCookies } : {}),
    body: JSON.stringify(payload),
  };
}

function clientIp(event: APIGatewayProxyEventV2): string {
  const xf =
    event.headers?.["x-forwarded-for"] ?? event.headers?.["X-Forwarded-For"];
  if (typeof xf === "string" && xf.trim()) {
    return xf.split(",")[0]!.trim().slice(0, 64);
  }
  return event.requestContext.http.sourceIp?.trim() || "unknown";
}

async function getSharedGuestUser(usersTable: string): Promise<{
  userId: string;
  email: string;
  displayName: string;
}> {
  const email = GUEST_ACCOUNT_EMAIL.trim().toLowerCase();
  const got = await ddb.send(
    new GetCommand({
      TableName: usersTable,
      Key: { email },
    }),
  );
  const existingId = got.Item?.userId;
  if (typeof existingId !== "string" || !existingId.trim()) {
    throw new Error(
      "Shared guest account is not set up. Seed guest@consciously.live first.",
    );
  }
  // Visitors never see Sam / persona names — JWT + API display as Guest.
  return {
    userId: existingId.trim(),
    email,
    displayName: GUEST_ACCOUNT_DISPLAY_NAME,
  };
}

export async function handler(
  event: APIGatewayProxyEventV2,
): Promise<APIGatewayProxyStructuredResultV2> {
  const method = event.requestContext.http.method;
  if (method === "OPTIONS") return optionsAuth(event);
  if (method !== "POST") {
    return json(event, 405, { error: "Method not allowed" });
  }

  const usersTable = process.env.USERS_TABLE_NAME?.trim();
  const refreshTable = process.env.REFRESH_TABLE_NAME?.trim();
  if (!usersTable || !refreshTable) {
    return json(event, 500, { error: "Auth tables are not configured" });
  }

  // Rate-limit guest session mint per IP (consciously-guest-account-v4).
  // rateLimited() needs a `token`-keyed table (magic-link table), not the refresh table.
  const rateTable = process.env.MAGIC_LINK_TABLE_NAME?.trim();
  if (rateTable) {
    try {
      /* Was: rateLimited(refreshTable, ...) — refresh table has no `token` PK. */
      const limited = await rateLimited(
        rateTable,
        `rl:guest-login:ip:${clientIp(event)}`,
        60,
        30,
      );
      if (limited) {
        console.warn(
          JSON.stringify({
            guestRateLimit: true,
            kind: "auth-guest",
            ip: clientIp(event),
          }),
        );
        return json(event, 429, { error: "Too many guest sessions. Try again shortly." });
      }
    } catch (e) {
      console.warn("[auth-guest] rate limit check failed", e);
    }
  }

  try {
    const guest = await getSharedGuestUser(usersTable);
    const gotPriv = await ddb.send(
      new GetCommand({ TableName: usersTable, Key: { email: guest.email } }),
    );
    const privileges = resolvePrivileges({
      email: guest.email,
      role: gotPriv.Item?.role,
      plan: gotPriv.Item?.plan,
    });
    const accessToken = await signConsciouslyJwt({
      sub: guest.userId,
      email: guest.email,
      name: guest.displayName,
      role: privileges.role,
      plan: privileges.plan,
    });
    const refreshToken = newOpaqueToken(32);
    const refreshHash = sha256Hex(refreshToken);
    const nowSec = Math.floor(Date.now() / 1000);

    await ddb.send(
      new PutCommand({
        TableName: refreshTable,
        Item: {
          tokenHash: refreshHash,
          userId: guest.userId,
          email: guest.email,
          displayName: guest.displayName,
          role: privileges.role,
          plan: privileges.plan,
          createdAt: new Date().toISOString(),
          ttl: nowSec + REFRESH_TOKEN_TTL_SEC,
        },
      }),
    );

    return json(
      event,
      200,
      {
        token: accessToken,
        refreshToken,
        userId: guest.userId,
        email: guest.email,
        needsProfileName: false,
        displayName: guest.displayName,
        role: privileges.role,
        plan: privileges.plan,
        guestReadOnly: true,
      },
      sessionSetCookieHeaders({ accessToken, refreshToken }),
    );
  } catch (e) {
    const msg = e instanceof Error ? e.message : "Guest login failed";
    return json(event, 500, { error: msg });
  }
}
