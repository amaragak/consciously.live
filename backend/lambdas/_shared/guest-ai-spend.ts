/**
 * Per-guest AI spend since last reset — hard limit for demo accounts.
 */

import { DynamoDBClient } from "@aws-sdk/client-dynamodb";
import {
  DynamoDBDocumentClient,
  GetCommand,
  UpdateCommand,
} from "@aws-sdk/lib-dynamodb";
import { isTestDemoEmail } from "./guest-account-types";

const ddb = DynamoDBDocumentClient.from(new DynamoDBClient({}));

export async function guestAiSpendBlocked(params: {
  email?: string | null;
  userId?: string | null;
}): Promise<{ blocked: boolean; spent?: number; limit?: number }> {
  const email = params.email?.trim().toLowerCase() ?? "";
  if (!isTestDemoEmail(email)) return { blocked: false };
  const users = process.env.USERS_TABLE_NAME?.trim();
  if (!users) return { blocked: false };
  const got = await ddb.send(
    new GetCommand({ TableName: users, Key: { email } }),
  );
  if (got.Item?.isGuestAccount !== true && got.Item?.isAlwaysNewAccount !== true) {
    return { blocked: false };
  }
  const spent =
    typeof got.Item.aiSpendSinceResetUsd === "number"
      ? got.Item.aiSpendSinceResetUsd
      : 0;
  const limit =
    typeof got.Item.aiSpendLimitUsd === "number"
      ? got.Item.aiSpendLimitUsd
      : 5;
  if (spent >= limit) return { blocked: true, spent, limit };
  return { blocked: false, spent, limit };
}

export async function addGuestAiSpendUsd(params: {
  email?: string | null;
  usd: number;
}): Promise<void> {
  const email = params.email?.trim().toLowerCase() ?? "";
  if (!isTestDemoEmail(email) || !(params.usd > 0)) return;
  const users = process.env.USERS_TABLE_NAME?.trim();
  if (!users) return;
  try {
    await ddb.send(
      new UpdateCommand({
        TableName: users,
        Key: { email },
        UpdateExpression:
          "SET aiSpendSinceResetUsd = if_not_exists(aiSpendSinceResetUsd, :z) + :u, updatedAt = :now",
        ConditionExpression:
          "isGuestAccount = :t OR isAlwaysNewAccount = :t",
        ExpressionAttributeValues: {
          ":z": 0,
          ":u": params.usd,
          ":now": new Date().toISOString(),
          ":t": true,
        },
      }),
    );
  } catch {
    /* soft-fail */
  }
}
