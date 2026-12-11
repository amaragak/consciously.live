/**
 * Authenticated guest: return Heal/Focus device seed.
 * Missing → one-off full seed. Fixture hash change → overlay update (no wipe).
 * GET /guest/device-seed
 */

import type {
  APIGatewayProxyEventV2,
  APIGatewayProxyStructuredResultV2,
} from "aws-lambda";
import {
  jsonAuth,
  optionsAuth,
  requireUserJson,
} from "./_shared/consciously-auth-http";
import { isGuestEmail } from "./_shared/guest-account-types";
import { ensureFreshGuestDeviceSeed } from "./_shared/guest-seed";
import {
  SURFACE_HINTS,
  applyGuestDateShiftToPayload,
  buildGuestDateShiftCtx,
  clearGuestDateShiftAnchorCache,
  guestDateShiftSignature,
} from "./_shared/guest-date-shift";
import { DynamoDBClient } from "@aws-sdk/client-dynamodb";
import { DynamoDBDocumentClient, GetCommand } from "@aws-sdk/lib-dynamodb";

const ddb = DynamoDBDocumentClient.from(new DynamoDBClient({}));

export async function handler(
  event: APIGatewayProxyEventV2,
): Promise<APIGatewayProxyStructuredResultV2> {
  const method = event.requestContext.http.method;
  if (method === "OPTIONS") return optionsAuth(event);
  if (method !== "GET") {
    return jsonAuth(405, { error: "Method not allowed" }, event);
  }

  const auth = await requireUserJson(event);
  if ("statusCode" in auth) return auth;
  const email = auth.email?.trim().toLowerCase() ?? "";
  if (!isGuestEmail(email)) {
    return jsonAuth(403, { error: "Guest accounts only" }, event);
  }

  // Confirm Users row is flagged guest (not a spoofed email on a normal account).
  const usersTable = process.env.USERS_TABLE_NAME?.trim();
  if (usersTable) {
    const got = await ddb.send(
      new GetCommand({ TableName: usersTable, Key: { email } }),
    );
    if (got.Item?.isGuestAccount !== true) {
      return jsonAuth(403, { error: "Not a guest account" }, event);
    }
  }

  const seed = await ensureFreshGuestDeviceSeed({
    userId: auth.sub,
    email,
  });
  if (!seed) {
    return jsonAuth(404, { error: "No device seed" }, event);
  }
  // Heal + Focus live only in this blob, so shift their dates here with the
  // Heal / Focus offsets (display only — the stored seed is never written).
  // Fresh anchors: the seed may have just been overlaid above.
  // Was: return jsonAuth(200, { ok: true, seed }, event);
  clearGuestDateShiftAnchorCache(auth.sub);
  const ctx = await buildGuestDateShiftCtx(event, email, auth.sub);
  if (!ctx) return jsonAuth(200, { ok: true, seed }, event);
  const shifted = applyGuestDateShiftToPayload(
    seed,
    ctx,
    SURFACE_HINTS["guest-device-seed"]!,
  );
  return jsonAuth(
    200,
    {
      ok: true,
      seed: {
        ...shifted,
        // The client re-applies seed dates when this changes (first launch
        // fixed → offsets only move when the mirror changes the masters).
        guestDateShift: {
          firstLaunch: ctx.firstLaunch,
          offsets: { heal: ctx.offsets.heal, focus: ctx.offsets.focus },
          signature: guestDateShiftSignature(ctx, ["heal", "focus"]),
        },
      },
    },
    event,
  );
}
