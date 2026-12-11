/**
 * Admin › Guest accounts — list/create/reset/delete/sign-in-as/regenerate/rotate.
 */

import type {
  APIGatewayProxyEventV2,
  APIGatewayProxyStructuredResultV2,
} from "aws-lambda";
import { requireAdminJson } from "./_shared/admin-auth";
import { optionsAuth } from "./_shared/consciously-auth-http";
import { signConsciouslyJwt } from "./_shared/consciously-jwt";
import {
  newOpaqueToken,
  REFRESH_TOKEN_TTL_SEC,
  sessionSetCookieHeaders,
  sha256Hex,
  corsHeadersForEvent,
} from "./_shared/consciously-auth-tokens";
import { resolvePrivileges } from "./_shared/consciously-privileges";
import { getUserPrivilegesByEmail } from "./_shared/consciously-users";
import { DynamoDBClient } from "@aws-sdk/client-dynamodb";
import {
  DynamoDBDocumentClient,
  PutCommand,
} from "@aws-sdk/lib-dynamodb";
import {
  ALWAYS_NEW_EMAIL,
  guestEmailForIndex,
  guestLabelForIndex,
  DEFAULT_GUEST_AI_SPEND_LIMIT_USD,
} from "./_shared/guest-account-types";
import {
  deleteGuestUserRow,
  getAlwaysNewAccountStatus,
  listGuestUsers,
  markGuestReset,
  nextGuestIndex,
  seedGuestUserFromFixture,
  upsertAlwaysNewUserRow,
  upsertGuestUserRow,
  wipeAlwaysNewAccount,
  wipeGuestUserData,
} from "./_shared/guest-seed";
import {
  ensureGuestSourceAccount,
  guestSourceStatus,
  resolveGuestSourceUser,
  resyncGuestPublicFromSource,
  seedGuestSourceFromPublic,
} from "./_shared/guest-source-mirror";
import { GUEST_SOURCE_EMAIL } from "./_shared/guest-account-types";
import {
  deleteGuestCognitoUser,
  ensureGuestCognitoUser,
  generateStrongPassword,
  getGuestAccountPassword,
  putGuestAccountPassword,
  setPasswordOnAllGuestEmails,
} from "./_shared/guest-cognito";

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

async function issueGuestSession(
  event: APIGatewayProxyEventV2,
  user: { userId: string; email: string; displayName: string },
  // guest-source@ is a normal writable account — never flagged as a guest session.
  opts: { isGuestAccount: boolean } = { isGuestAccount: true },
): Promise<APIGatewayProxyStructuredResultV2> {
  const dbPriv = await getUserPrivilegesByEmail(user.email);
  const privileges = resolvePrivileges({
    email: user.email,
    role: dbPriv.role,
    plan: dbPriv.plan,
  });
  const accessToken = await signConsciouslyJwt({
    sub: user.userId,
    email: user.email,
    name: user.displayName,
    role: privileges.role,
    plan: privileges.plan,
  });
  const refreshToken = newOpaqueToken(32);
  const refreshTable = process.env.REFRESH_TABLE_NAME?.trim();
  if (refreshTable) {
    const nowSec = Math.floor(Date.now() / 1000);
    await ddb.send(
      new PutCommand({
        TableName: refreshTable,
        Item: {
          tokenHash: sha256Hex(refreshToken),
          userId: user.userId,
          email: user.email,
          displayName: user.displayName,
          role: privileges.role,
          plan: privileges.plan,
          createdAt: new Date().toISOString(),
          ttl: nowSec + REFRESH_TOKEN_TTL_SEC,
        },
      }),
    );
  }
  return json(
    event,
    200,
    {
      ok: true,
      token: accessToken,
      refreshToken,
      userId: user.userId,
      email: user.email,
      displayName: user.displayName,
      role: privileges.role,
      plan: privileges.plan,
      isGuestAccount: opts.isGuestAccount,
    },
    sessionSetCookieHeaders({ accessToken, refreshToken }),
  );
}

export async function handler(
  event: APIGatewayProxyEventV2,
): Promise<APIGatewayProxyStructuredResultV2> {
  const method = event.requestContext.http.method;
  if (method === "OPTIONS") return optionsAuth(event);

  const admin = await requireAdminJson(event);
  if ("statusCode" in admin) return admin;

  const action =
    (event.queryStringParameters?.action ?? "").trim() ||
    String(parseBody(event).action ?? "").trim();

  try {
    if (method === "GET" && action === "guest-source-status") {
      return json(event, 200, {
        ok: true,
        ...(await guestSourceStatus({
          compare: event.queryStringParameters?.compare !== "0",
        })),
      });
    }

    if (method === "GET" && (!action || action === "list")) {
      const guests = await listGuestUsers();
      let alwaysNew = null;
      try {
        alwaysNew = await getAlwaysNewAccountStatus();
      } catch (e) {
        console.error("admin-guest-accounts alwaysNew status", e);
      }
      return json(event, 200, {
        guests,
        alwaysNew,
        // Sonnet regenerate disabled — hand fixture is the source of truth.
        regenerateDisabled: true,
        regenerateEstimate: null,
      });
    }

    if (method === "POST") {
      const body = parseBody(event);
      const act = String(body.action ?? action).trim();

      if (act === "create") {
        const index = await nextGuestIndex();
        const email = guestEmailForIndex(index);
        const password = await getGuestAccountPassword();
        const row = await upsertGuestUserRow({
          email,
          guestIndex: index,
          displayName: "Sam",
          aiSpendLimitUsd:
            typeof body.aiSpendLimitUsd === "number"
              ? body.aiSpendLimitUsd
              : DEFAULT_GUEST_AI_SPEND_LIMIT_USD,
        });
        await ensureGuestCognitoUser({
          email,
          displayName: "Sam",
          password,
        });
        const seeded = await seedGuestUserFromFixture({
          userId: row.userId,
          email,
        });
        await markGuestReset(email, seeded.counts);
        return json(event, 200, {
          ok: true,
          guest: {
            ...row,
            lastResetAt: new Date().toISOString(),
            guestLabel: guestLabelForIndex(index),
          },
          counts: seeded.counts,
        });
      }

      if (act === "reset") {
        const email = String(body.email ?? "").trim().toLowerCase();
        if (!email.startsWith("guest") || !email.endsWith("@consciously.live")) {
          return json(event, 400, { error: "Invalid guest email" });
        }
        const guests = await listGuestUsers();
        const guest = guests.find((g) => g.email === email);
        if (!guest) return json(event, 404, { error: "Guest not found" });
        const password = await getGuestAccountPassword();
        const row = await upsertGuestUserRow({
          email,
          userId: guest.userId,
          guestIndex: guest.guestIndex,
          displayName: "Sam",
          aiSpendLimitUsd: guest.aiSpendLimitUsd,
        });
        await ensureGuestCognitoUser({
          email,
          displayName: "Sam",
          password,
        });
        const seeded = await seedGuestUserFromFixture({
          userId: row.userId,
          email,
        });
        await markGuestReset(email, seeded.counts);
        return json(event, 200, { ok: true, counts: seeded.counts });
      }

      if (act === "delete") {
        const email = String(body.email ?? "").trim().toLowerCase();
        const guests = await listGuestUsers();
        const guest = guests.find((g) => g.email === email);
        if (!guest) return json(event, 404, { error: "Guest not found" });
        await wipeGuestUserData(guest.userId);
        await deleteGuestCognitoUser(email);
        await deleteGuestUserRow(email);
        return json(event, 200, { ok: true });
      }

      if (act === "sign-in-as") {
        const email = String(body.email ?? "").trim().toLowerCase();
        const guests = await listGuestUsers();
        const guest = guests.find((g) => g.email === email);
        if (!guest) return json(event, 404, { error: "Guest not found" });
        return issueGuestSession(event, guest);
      }

      // --- guest-source@ (admin-only editable twin of guest@) ---------------
      if (act === "ensure-guest-source") {
        const r = await ensureGuestSourceAccount();
        return json(event, 200, {
          ok: true,
          email: r.email,
          userId: r.userId,
          createdRow: r.createdRow,
          // Admin-only endpoint: same as rotate-password, return the secret.
          password: r.password,
          passwordSecretName: "medimade/GUEST_SOURCE_ACCOUNT_PASSWORD",
        });
      }

      if (act === "seed-guest-source-from-guest") {
        const r = await seedGuestSourceFromPublic();
        return json(event, 200, { ok: true, ...r });
      }

      if (act === "resync-guest-from-source") {
        const r = await resyncGuestPublicFromSource();
        return json(event, 200, { ok: true, ...r });
      }

      if (act === "guest-source-status") {
        return json(event, 200, {
          ok: true,
          ...(await guestSourceStatus({ compare: body.compare !== false })),
        });
      }

      if (act === "sign-in-as-guest-source") {
        const src = await resolveGuestSourceUser();
        return issueGuestSession(
          event,
          {
            userId: src.userId,
            email: GUEST_SOURCE_EMAIL,
            displayName: "Guest source",
          },
          { isGuestAccount: false },
        );
      }

      if (act === "set-spend-limit") {
        const email = String(body.email ?? "").trim().toLowerCase();
        const limit = Number(body.aiSpendLimitUsd);
        if (!Number.isFinite(limit) || limit < 0) {
          return json(event, 400, { error: "Invalid limit" });
        }
        const guests = await listGuestUsers();
        const guest = guests.find((g) => g.email === email);
        if (!guest) return json(event, 404, { error: "Guest not found" });
        await upsertGuestUserRow({
          email,
          userId: guest.userId,
          guestIndex: guest.guestIndex,
          displayName: guest.displayName,
          aiSpendLimitUsd: limit,
        });
        return json(event, 200, { ok: true });
      }

      // Sonnet "Regenerate data" commented out — edit sam-guest-fixture.json by hand.
      // if (act === "regenerate") { ... }

      if (act === "regenerate") {
        return json(event, 400, {
          error:
            "Regenerate is disabled. Edit backend/guest-data/sam-guest-fixture.json by hand, then Reset.",
        });
      }

      if (act === "ensure-always-new") {
        const password = await getGuestAccountPassword();
        const row = await upsertAlwaysNewUserRow();
        await ensureGuestCognitoUser({
          email: ALWAYS_NEW_EMAIL,
          displayName: "New",
          password,
        });
        await wipeAlwaysNewAccount(row.userId);
        const status = await getAlwaysNewAccountStatus();
        return json(event, 200, { ok: true, alwaysNew: status });
      }

      if (act === "wipe-always-new") {
        const password = await getGuestAccountPassword();
        const row = await upsertAlwaysNewUserRow();
        await ensureGuestCognitoUser({
          email: ALWAYS_NEW_EMAIL,
          displayName: "New",
          password,
        });
        await wipeAlwaysNewAccount(row.userId);
        const status = await getAlwaysNewAccountStatus();
        return json(event, 200, { ok: true, alwaysNew: status });
      }

      if (act === "rotate-password") {
        const password = generateStrongPassword();
        await putGuestAccountPassword(password);
        const guests = await listGuestUsers();
        const emails = [...guests.map((g) => g.email), ALWAYS_NEW_EMAIL];
        await setPasswordOnAllGuestEmails(emails, password);
        // Ensure Cognito user exists for always-new.
        await ensureGuestCognitoUser({
          email: ALWAYS_NEW_EMAIL,
          displayName: "New",
          password,
        });
        return json(event, 200, {
          ok: true,
          password,
          appliedTo: emails,
        });
      }

      if (act === "ensure-password-secret") {
        // Ops helper: create/read current password without rotating.
        try {
          const password = await getGuestAccountPassword();
          return json(event, 200, { ok: true, hasPassword: Boolean(password) });
        } catch {
          const password = generateStrongPassword();
          await putGuestAccountPassword(password);
          return json(event, 200, { ok: true, password, created: true });
        }
      }

      return json(event, 400, { error: `Unknown action: ${act}` });
    }

    return json(event, 405, { error: "Method not allowed" });
  } catch (e: unknown) {
    const message = e instanceof Error ? e.message : String(e);
    console.error("admin-guest-accounts", message);
    return json(event, 500, { error: message });
  }
}
