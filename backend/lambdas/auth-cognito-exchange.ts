import type {
  APIGatewayProxyEventV2,
  APIGatewayProxyStructuredResultV2,
} from "aws-lambda";
import { CognitoJwtVerifier } from "aws-jwt-verify";
import { optionsAuth } from "./_shared/consciously-auth-http";
import { corsHeadersForEvent } from "./_shared/consciously-auth-tokens";
import { issueConsciouslySession } from "./_shared/consciously-session";
import {
  getOrCreateUserByEmail,
  getUserPrivilegesByEmail,
} from "./_shared/consciously-users";
import { isAlwaysNewEmail } from "./_shared/guest-account-types";
import {
  upsertAlwaysNewUserRow,
  wipeAlwaysNewAccount,
} from "./_shared/guest-seed";

function json(
  event: APIGatewayProxyEventV2,
  statusCode: number,
  payload: Record<string, unknown>,
): APIGatewayProxyStructuredResultV2 {
  return {
    statusCode,
    headers: {
      "Content-Type": "application/json",
      ...corsHeadersForEvent(event),
    },
    body: JSON.stringify(payload),
  };
}

type Verifier = ReturnType<typeof CognitoJwtVerifier.create>;
let verifier: Verifier | null = null;

function getVerifier(): Verifier {
  if (verifier) return verifier;
  const userPoolId = process.env.COGNITO_USER_POOL_ID?.trim();
  const clientId = process.env.COGNITO_CLIENT_ID?.trim();
  if (!userPoolId || !clientId) {
    throw new Error("COGNITO_USER_POOL_ID / COGNITO_CLIENT_ID are not set");
  }
  verifier = CognitoJwtVerifier.create({
    userPoolId,
    tokenUse: "id",
    clientId,
  });
  return verifier;
}

/**
 * Exchange a Cognito ID token for a Consciously session (same JWT as magic-link).
 * Body: `{ idToken: string }`
 */
export async function handler(
  event: APIGatewayProxyEventV2,
): Promise<APIGatewayProxyStructuredResultV2> {
  const method = event.requestContext.http.method;
  if (method === "OPTIONS") return optionsAuth(event);
  if (method !== "POST") return json(event, 405, { error: "Method not allowed" });

  if (!process.env.USERS_TABLE_NAME?.trim()) {
    return json(event, 500, { error: "USERS_TABLE_NAME is not set" });
  }

  let body: { idToken?: unknown };
  try {
    body = JSON.parse(event.body || "{}") as { idToken?: unknown };
  } catch {
    return json(event, 400, { error: "Invalid JSON body" });
  }
  const idToken =
    typeof body.idToken === "string" && body.idToken.trim()
      ? body.idToken.trim()
      : null;
  if (!idToken) {
    return json(event, 400, { error: "`idToken` is required" });
  }

  try {
    const payload = await getVerifier().verify(idToken);
    const emailRaw =
      typeof payload.email === "string" ? payload.email.trim().toLowerCase() : "";
    if (!emailRaw || !emailRaw.includes("@")) {
      return json(event, 400, {
        error: "Cognito token is missing a verified email",
      });
    }
    if (payload.email_verified === false) {
      return json(event, 403, { error: "Email is not verified" });
    }

    const cognitoSub =
      typeof payload.sub === "string" && payload.sub.trim()
        ? payload.sub.trim()
        : null;
    const nameFromToken =
      (typeof payload.name === "string" && payload.name.trim()) ||
      (typeof payload["cognito:username"] === "string" &&
        payload["cognito:username"].trim()) ||
      null;

    let user = await getOrCreateUserByEmail(emailRaw, { cognitoSub });

    // Always-new test account: end other sessions, wipe to empty signup, then issue JWT.
    // Plan (Free/Paid) is preserved on the Users row through wipe.
    if (isAlwaysNewEmail(emailRaw)) {
      const row = await upsertAlwaysNewUserRow({ userId: user.userId });
      await wipeAlwaysNewAccount(row.userId);
      const priv = await getUserPrivilegesByEmail(row.email);
      user = {
        ...user,
        userId: row.userId,
        email: row.email,
        displayName: "",
        role: priv.role,
        plan: priv.plan,
      };
    }

    const displayName = isAlwaysNewEmail(emailRaw)
      ? ""
      : user.displayName || nameFromToken;
    const needsProfileName = !Boolean(displayName?.trim());

    return issueConsciouslySession({
      event,
      userId: user.userId,
      email: user.email,
      displayName,
      needsProfileName,
      role: user.role,
      plan: user.plan,
    });
  } catch (e) {
    const msg = e instanceof Error ? e.message : "Cognito exchange failed";
    console.error("auth-cognito-exchange", msg);
    return json(event, 401, { error: "Invalid Cognito token", detail: msg });
  }
}
