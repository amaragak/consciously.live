import type {
  APIGatewayProxyEventV2,
  APIGatewayProxyStructuredResultV2,
} from "aws-lambda";
import { DynamoDBClient } from "@aws-sdk/client-dynamodb";
import { DynamoDBDocumentClient } from "@aws-sdk/lib-dynamodb";
import { optionalUserJson } from "./_shared/consciously-auth-http";
import { guestReadonlyForbidden, isSharedGuestUser } from "./_shared/guest-readonly";
import { updateMeditationRowFirstMatchingPartition } from "./_shared/meditation-library-update";
import {
  LEGACY_MEDITATION_PARTITION_PK,
  meditationGlobalUserPk,
  meditationUserPk,
} from "./_shared/meditation-user-pk";
import { withGuestSourceMirror } from "./_shared/guest-source-mirror-hook";

const ddb = DynamoDBDocumentClient.from(new DynamoDBClient({}));

function json(
  statusCode: number,
  payload: Record<string, unknown>,
): APIGatewayProxyStructuredResultV2 {
  return {
    statusCode,
    headers: {
      "Content-Type": "application/json",
      "Access-Control-Allow-Origin": "*",
    },
    body: JSON.stringify(payload),
  };
}

// Was: export async function handler(  (wrapped for guest-source mirror)
async function handlerImpl(
  event: APIGatewayProxyEventV2,
): Promise<APIGatewayProxyStructuredResultV2> {
  if (event.requestContext.http.method !== "PATCH") {
    return json(405, { error: "Method not allowed" });
  }

  let body: Record<string, unknown>;
  try {
    body = JSON.parse(event.body ?? "{}") as Record<string, unknown>;
  } catch {
    return json(400, { error: "Invalid JSON body" });
  }

  const auth = await optionalUserJson(
    event,
    typeof body.sessionToken === "string" ? body.sessionToken : null,
  );
  // Shared guest@ is read-only (guest-account-v4).
  if (isSharedGuestUser(auth)) return guestReadonlyForbidden(event);
  const partitionKeys = auth?.sub
    ? [
        meditationUserPk(auth.sub),
        meditationGlobalUserPk(),
        LEGACY_MEDITATION_PARTITION_PK,
      ]
    : [meditationGlobalUserPk(), LEGACY_MEDITATION_PARTITION_PK];

  const tableName = process.env.MEDITATION_ANALYTICS_TABLE_NAME;
  if (!tableName) {
    return json(500, { error: "MEDITATION_ANALYTICS_TABLE_NAME is not set" });
  }

  const sk = typeof body.sk === "string" ? body.sk.trim() : "";
  if (!sk) {
    return json(400, { error: "`sk` (sort key from library item) is required" });
  }

  const raw = body.isPublic;
  if (raw !== true && raw !== false) {
    return json(400, { error: "`isPublic` must be boolean" });
  }

  try {
    const ok = await updateMeditationRowFirstMatchingPartition({
      ddb,
      tableName,
      partitionKeys,
      sk,
      update: {
        UpdateExpression: "SET #p = :p",
        ExpressionAttributeNames: { "#p": "isPublic" },
        ExpressionAttributeValues: { ":p": raw },
        ConditionExpression: "attribute_exists(pk)",
      },
    });
    if (!ok) {
      return json(404, { error: "Meditation not found" });
    }
  } catch (e) {
    const msg = e instanceof Error ? e.message : "Update failed";
    return json(500, { error: msg });
  }

  return json(200, { ok: true, isPublic: raw });
}

/** guest-source@ writes are mirrored to guest@ (async, never blocks). */
export const handler = withGuestSourceMirror(handlerImpl, {
  surface: "meditation-public",
});
