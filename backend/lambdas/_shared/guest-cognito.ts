/**
 * Cognito helpers for password guest accounts (skip verification, suppress email).
 */

import {
  AdminCreateUserCommand,
  AdminDeleteUserCommand,
  AdminSetUserPasswordCommand,
  CognitoIdentityProviderClient,
  ListUsersCommand,
  UserNotFoundException,
} from "@aws-sdk/client-cognito-identity-provider";
import {
  GetSecretValueCommand,
  PutSecretValueCommand,
  SecretsManagerClient,
} from "@aws-sdk/client-secrets-manager";
import { randomBytes } from "crypto";

const cognito = new CognitoIdentityProviderClient({});
const secrets = new SecretsManagerClient({});

function userPoolId(): string {
  const id = process.env.COGNITO_USER_POOL_ID?.trim();
  if (!id) throw new Error("COGNITO_USER_POOL_ID is not set");
  return id;
}

function passwordSecretId(): string {
  const arn =
    process.env.GUEST_ACCOUNT_PASSWORD_SECRET_ARN?.trim() ||
    process.env.GUEST_ACCOUNT_PASSWORD_SECRET_NAME?.trim();
  if (!arn) throw new Error("GUEST_ACCOUNT_PASSWORD secret is not configured");
  return arn;
}

export async function getGuestAccountPassword(): Promise<string> {
  const out = await secrets.send(
    new GetSecretValueCommand({ SecretId: passwordSecretId() }),
  );
  const s = out.SecretString?.trim();
  if (!s) throw new Error("Guest account password secret is empty");
  // Allow plain string or {"password":"…"}
  if (s.startsWith("{")) {
    try {
      const j = JSON.parse(s) as { password?: string };
      if (j.password?.trim()) return j.password.trim();
    } catch {
      /* use raw */
    }
  }
  return s;
}

export function generateStrongPassword(): string {
  const alphabet =
    "ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz23456789!@#$%";
  const bytes = randomBytes(24);
  let out = "";
  for (let i = 0; i < 20; i++) out += alphabet[bytes[i]! % alphabet.length];
  // Guarantee complexity
  return `Aa1!${out}`;
}

export async function putGuestAccountPassword(password: string): Promise<void> {
  await secrets.send(
    new PutSecretValueCommand({
      SecretId: passwordSecretId(),
      SecretString: password,
    }),
  );
}

export async function ensureGuestCognitoUser(params: {
  email: string;
  displayName: string;
  password: string;
}): Promise<void> {
  const pool = userPoolId();
  const email = params.email.trim().toLowerCase();
  try {
    await cognito.send(
      new AdminCreateUserCommand({
        UserPoolId: pool,
        Username: email,
        MessageAction: "SUPPRESS",
        UserAttributes: [
          { Name: "email", Value: email },
          { Name: "email_verified", Value: "true" },
          { Name: "name", Value: params.displayName },
        ],
      }),
    );
  } catch (e: unknown) {
    const name =
      e && typeof e === "object" && "name" in e
        ? String((e as { name: string }).name)
        : "";
    if (name !== "UsernameExistsException") throw e;
  }
  await cognito.send(
    new AdminSetUserPasswordCommand({
      UserPoolId: pool,
      Username: email,
      Password: params.password,
      Permanent: true,
    }),
  );
}

export async function deleteGuestCognitoUser(email: string): Promise<void> {
  const pool = userPoolId();
  try {
    await cognito.send(
      new AdminDeleteUserCommand({
        UserPoolId: pool,
        Username: email.trim().toLowerCase(),
      }),
    );
  } catch (e: unknown) {
    if (e instanceof UserNotFoundException) return;
    const name =
      e && typeof e === "object" && "name" in e
        ? String((e as { name: string }).name)
        : "";
    if (name === "UserNotFoundException") return;
    throw e;
  }
}

export async function setPasswordOnAllGuestEmails(
  emails: string[],
  password: string,
): Promise<void> {
  for (const email of emails) {
    await ensureGuestCognitoUser({
      email,
      displayName: "Sam",
      password,
    });
  }
}

/** Resolve Cognito username if email alias differs. */
export async function findCognitoUsernameByEmail(
  email: string,
): Promise<string | null> {
  const pool = userPoolId();
  const r = await cognito.send(
    new ListUsersCommand({
      UserPoolId: pool,
      Filter: `email = "${email.trim().toLowerCase()}"`,
      Limit: 1,
    }),
  );
  const u = r.Users?.[0]?.Username;
  return typeof u === "string" ? u : null;
}

// ---------------------------------------------------------------------------
// guest-source@ (admin-only editable twin of guest@) — separate secret
// medimade/GUEST_SOURCE_ACCOUNT_PASSWORD, env GUEST_SOURCE_ACCOUNT_PASSWORD_SECRET_ARN.
// ---------------------------------------------------------------------------

function guestSourcePasswordSecretId(): string {
  const arn =
    process.env.GUEST_SOURCE_ACCOUNT_PASSWORD_SECRET_ARN?.trim() ||
    process.env.GUEST_SOURCE_ACCOUNT_PASSWORD_SECRET_NAME?.trim() ||
    // Ops scripts (no Lambda env): same account-owned name as the CDK secret.
    "medimade/GUEST_SOURCE_ACCOUNT_PASSWORD";
  return arn;
}

export async function getGuestSourceAccountPassword(): Promise<string> {
  const out = await secrets.send(
    new GetSecretValueCommand({ SecretId: guestSourcePasswordSecretId() }),
  );
  const s = out.SecretString?.trim();
  if (!s) throw new Error("Guest source account password secret is empty");
  if (s.startsWith("{")) {
    try {
      const j = JSON.parse(s) as { password?: string };
      if (j.password?.trim()) return j.password.trim();
    } catch {
      /* use raw */
    }
  }
  return s;
}

export async function putGuestSourceAccountPassword(
  password: string,
): Promise<void> {
  await secrets.send(
    new PutSecretValueCommand({
      SecretId: guestSourcePasswordSecretId(),
      SecretString: password,
    }),
  );
}
