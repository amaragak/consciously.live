/**
 * Authenticated guest: return Heal/Focus device seed after reset/create.
 * Auto-reseeds when fixture JSON content version changed (no admin Reset).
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
  return jsonAuth(200, { ok: true, seed }, event);
}
