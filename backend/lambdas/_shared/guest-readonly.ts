/**
 * Shared public guest account is read-only on the server
 * (consciously-guest-account-v4). Flag is the account email / isGuestAccount —
 * not a client-sent claim.
 */

import type {
  APIGatewayProxyEventV2,
  APIGatewayProxyStructuredResultV2,
} from "aws-lambda";
import { isGuestEmail } from "./guest-account-types";
import {
  type ConsciouslyAuthUser,
  jsonAuth,
  requireUserJson,
} from "./consciously-auth-http";

export const GUEST_READONLY_CODE = "guest_readonly";
export const GUEST_READONLY_ERROR =
  "Guest accounts are read-only. Create an account to save or generate.";

/** True when this session is the shared Sam guest@ (or guestNN@) account. */
export function isSharedGuestUser(
  user: Pick<ConsciouslyAuthUser, "email"> | null | undefined,
): boolean {
  return isGuestEmail(user?.email);
}

export function guestReadonlyForbidden(
  event: APIGatewayProxyEventV2,
): APIGatewayProxyStructuredResultV2 {
  return jsonAuth(
    403,
    { error: GUEST_READONLY_ERROR, code: GUEST_READONLY_CODE },
    event,
  );
}

/**
 * Like requireUserJson, but refuses guest@ / guestNN@ for writes and AI.
 * Password login to guest@ still gets a session — this blocks mutating use.
 */
export async function requireWritableUserJson(
  event: APIGatewayProxyEventV2,
  extraToken?: string | null,
): Promise<ConsciouslyAuthUser | APIGatewayProxyStructuredResultV2> {
  const auth = await requireUserJson(event, extraToken);
  if ("statusCode" in auth) return auth;
  if (isSharedGuestUser(auth as ConsciouslyAuthUser)) return guestReadonlyForbidden(event);
  return auth;
}
