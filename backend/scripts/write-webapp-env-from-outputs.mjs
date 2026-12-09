#!/usr/bin/env node
/**
 * Write frontend env files from either:
 *   - a CDK `--outputs-file` JSON, or
 *   - the live CloudFormation stack (always fresh — preferred in CI)
 *
 * Usage:
 *   node write-webapp-env-from-outputs.mjs <cdk-outputs.json> <marketing/.env> [mobile/.env] [extension/.env] [webapp/.env]
 *   node write-webapp-env-from-outputs.mjs --stack ConsciouslyBackend <marketing/.env> [mobile/.env] [extension/.env] [webapp/.env]
 */
import { execFileSync } from "child_process";
import fs from "fs";

const args = process.argv.slice(2);

/**
 * @param {string} stackName
 * @returns {Record<string, Record<string, string>>}
 */
function outputsFromCloudFormation(stackName, region) {
  const args = [
    "cloudformation",
    "describe-stacks",
    "--stack-name",
    stackName,
    "--output",
    "json",
  ];
  if (region) {
    args.push("--region", region);
  }
  const raw = execFileSync("aws", args, { encoding: "utf8" });
  const stacks = JSON.parse(raw).Stacks ?? [];
  const stack = stacks[0];
  if (!stack) {
    throw new Error(`CloudFormation stack not found: ${stackName}`);
  }
  /** @type {Record<string, string>} */
  const map = {};
  for (const o of stack.Outputs ?? []) {
    if (o.OutputKey && o.OutputValue != null) {
      map[o.OutputKey] = String(o.OutputValue);
    }
  }
  return { [stackName]: map };
}

/** Prefer live ConsciouslyBackend outputs when both stacks are present. */
function pickStackOutputs(o) {
  if (o.ConsciouslyBackend) return o.ConsciouslyBackend;
  if (o.MedimadeBackend) return o.MedimadeBackend;
  const keys = Object.keys(o);
  return keys.length ? o[keys[0]] : undefined;
}

/** @type {Record<string, Record<string, string>>} */
let o;
/** @type {string} */
let marketingEnv;
/** @type {string | undefined} */
let mobileEnv;
/** @type {string | undefined} */
let extensionEnv;
/** @type {string | undefined} */
let viteWebappEnv;

if (args[0] === "--stack") {
  /** @type {string | undefined} */
  let region;
  /** @type {string[]} */
  const rest = args.slice(1);
  // Accept `--region` anywhere after `--stack` (CI uses `--stack Name --region …`).
  for (let i = 0; i < rest.length; ) {
    if (rest[i] === "--region") {
      region = rest[i + 1]?.trim();
      rest.splice(i, 2);
      continue;
    }
    if (typeof rest[i] === "string" && rest[i].startsWith("--")) {
      console.error(`Unknown flag: ${rest[i]}`);
      process.exit(1);
    }
    i += 1;
  }
  const stackName = rest[0]?.trim();
  marketingEnv = rest[1];
  mobileEnv = rest[2];
  extensionEnv = rest[3];
  viteWebappEnv = rest[4];
  if (!stackName || !marketingEnv || marketingEnv.startsWith("--")) {
    console.error(
      "Usage: node write-webapp-env-from-outputs.mjs --stack <StackName> [--region <region>] <marketing/.env> [mobile/.env] [extension/.env] [webapp/.env]",
    );
    process.exit(1);
  }
  o = outputsFromCloudFormation(stackName, region);
} else {
  const outputsPath = args[0];
  marketingEnv = args[1];
  mobileEnv = args[2];
  extensionEnv = args[3];
  viteWebappEnv = args[4];
  if (!outputsPath || !marketingEnv) {
    console.error(
      "Usage: node write-webapp-env-from-outputs.mjs <cdk-outputs.json> <marketing/.env> [mobile/.env] [extension/.env] [webapp/.env]",
    );
    console.error(
      "   or: node write-webapp-env-from-outputs.mjs --stack ConsciouslyBackend <marketing/.env> [mobile/.env] [extension/.env] [webapp/.env]",
    );
    process.exit(1);
  }
  o = JSON.parse(fs.readFileSync(outputsPath, "utf8"));
}

const stack = pickStackOutputs(o);
const apiUrl = stack?.ApiUrl;
const chatUrl = stack?.MedimadeChatUrl;
const assistantChatUrl = stack?.AssistantChatUrl;
const scriptLabUrl = stack?.AdminScriptLabUrl;
const visionGenerateUrl = stack?.VisionGenerateUrl;
const mediaDomain = stack?.MediaCloudFrontDomain;

if (!apiUrl || typeof apiUrl !== "string") {
  console.error("Could not read ApiUrl from stack outputs.");
  console.error("Keys:", Object.keys(o));
  process.exit(1);
}
if (!chatUrl || typeof chatUrl !== "string") {
  console.error("Could not read MedimadeChatUrl from stack outputs.");
  console.error("Stack keys:", stack ? Object.keys(stack) : []);
  process.exit(1);
}

/** @type {string | null} */
let blogRevalidateSecret = null;
const blogSecretArn =
  stack?.BlogRevalidateSecretArn &&
  typeof stack.BlogRevalidateSecretArn === "string"
    ? stack.BlogRevalidateSecretArn.trim()
    : "";
if (blogSecretArn) {
  try {
    const secretArgs = [
      "secretsmanager",
      "get-secret-value",
      "--secret-id",
      blogSecretArn,
      "--query",
      "SecretString",
      "--output",
      "text",
    ];
    // Prefer same region as stack describe when provided via env (CI sets AWS_REGION).
    const region =
      process.env.AWS_REGION?.trim() || process.env.AWS_DEFAULT_REGION?.trim();
    if (region) secretArgs.push("--region", region);
    const raw = execFileSync("aws", secretArgs, { encoding: "utf8" }).trim();
    if (raw) blogRevalidateSecret = raw;
  } catch (e) {
    console.warn(
      "Could not read BlogRevalidateSecretArn from Secrets Manager — /read on-demand purge will be unavailable until the next sync.",
      e instanceof Error ? e.message : e,
    );
  }
}

/** @type {string | null} */
let mediaBaseUrl = null;
if (mediaDomain && typeof mediaDomain === "string") {
  const d = mediaDomain.trim();
  if (d) {
    mediaBaseUrl = /^https?:\/\//i.test(d)
      ? d.replace(/\/$/, "")
      : `https://${d}`;
  }
}

/**
 * @param {string} filePath
 * @param {readonly [string, string][]} pairs
 */
function mergeEnvFile(filePath, pairs) {
  let lines;
  try {
    lines = fs.readFileSync(filePath, "utf8").split(/\r?\n/);
  } catch {
    lines = [];
  }

  for (const [key, value] of pairs) {
    let found = false;
    lines = lines.map((line) => {
      if (line.startsWith(`${key}=`)) {
        found = true;
        return `${key}=${value}`;
      }
      return line;
    });
    if (!found) {
      if (lines.length && lines[lines.length - 1] !== "") lines.push("");
      lines.push(`${key}=${value}`);
    }
  }

  fs.writeFileSync(filePath, lines.join("\n").replace(/\n+$/, "") + "\n");
}

const nextPairs = [
  ["NEXT_PUBLIC_MEDIMADE_API_URL", apiUrl],
  ["NEXT_PUBLIC_MEDIMADE_CHAT_URL", chatUrl],
  ...(assistantChatUrl && typeof assistantChatUrl === "string"
    ? [["NEXT_PUBLIC_ASSISTANT_CHAT_URL", assistantChatUrl]]
    : []),
  ...(scriptLabUrl && typeof scriptLabUrl === "string"
    ? [["NEXT_PUBLIC_MEDIMADE_SCRIPT_LAB_URL", scriptLabUrl]]
    : []),
  ...(visionGenerateUrl && typeof visionGenerateUrl === "string"
    ? [["NEXT_PUBLIC_VISION_GENERATE_URL", visionGenerateUrl]]
    : []),
  ...(mediaBaseUrl
    ? [["NEXT_PUBLIC_MEDIMADE_MEDIA_BASE_URL", mediaBaseUrl]]
    : []),
  ...(stack?.CognitoUserPoolId && typeof stack.CognitoUserPoolId === "string"
    ? [["NEXT_PUBLIC_COGNITO_USER_POOL_ID", stack.CognitoUserPoolId]]
    : []),
  ...(stack?.CognitoClientId && typeof stack.CognitoClientId === "string"
    ? [["NEXT_PUBLIC_COGNITO_CLIENT_ID", stack.CognitoClientId]]
    : []),
  ...(stack?.CognitoDomain && typeof stack.CognitoDomain === "string"
    ? [["NEXT_PUBLIC_COGNITO_DOMAIN", stack.CognitoDomain]]
    : []),
  ...(stack?.CognitoIssuer && typeof stack.CognitoIssuer === "string"
    ? [["NEXT_PUBLIC_COGNITO_ISSUER", stack.CognitoIssuer]]
    : []),
  ...(blogRevalidateSecret
    ? [["BLOG_REVALIDATE_SECRET", blogRevalidateSecret]]
    : []),
];

const expoPairs = [
  ["EXPO_PUBLIC_MEDIMADE_API_URL", apiUrl],
  ["EXPO_PUBLIC_MEDIMADE_CHAT_URL", chatUrl],
  ...(mediaBaseUrl
    ? [["EXPO_PUBLIC_MEDIMADE_MEDIA_BASE_URL", mediaBaseUrl]]
    : []),
];

const vitePairs = [
  ["VITE_MEDIMADE_API_URL", apiUrl],
  ["VITE_MEDIMADE_CHAT_URL", chatUrl],
  ...(assistantChatUrl && typeof assistantChatUrl === "string"
    ? [["VITE_ASSISTANT_CHAT_URL", assistantChatUrl]]
    : []),
  ...(scriptLabUrl && typeof scriptLabUrl === "string"
    ? [["VITE_MEDIMADE_SCRIPT_LAB_URL", scriptLabUrl]]
    : []),
  ...(visionGenerateUrl && typeof visionGenerateUrl === "string"
    ? [["VITE_VISION_GENERATE_URL", visionGenerateUrl]]
    : []),
  ...(mediaBaseUrl ? [["VITE_MEDIMADE_MEDIA_BASE_URL", mediaBaseUrl]] : []),
  ...(stack?.CognitoUserPoolId && typeof stack.CognitoUserPoolId === "string"
    ? [["VITE_COGNITO_USER_POOL_ID", stack.CognitoUserPoolId]]
    : []),
  ...(stack?.CognitoClientId && typeof stack.CognitoClientId === "string"
    ? [["VITE_COGNITO_CLIENT_ID", stack.CognitoClientId]]
    : []),
  ...(stack?.CognitoDomain && typeof stack.CognitoDomain === "string"
    ? [["VITE_COGNITO_DOMAIN", stack.CognitoDomain]]
    : []),
  ...(stack?.CognitoIssuer && typeof stack.CognitoIssuer === "string"
    ? [["VITE_COGNITO_ISSUER", stack.CognitoIssuer]]
    : []),
];

mergeEnvFile(marketingEnv, nextPairs);
console.log(
  `Wrote NEXT_PUBLIC_MEDIMADE_API_URL, NEXT_PUBLIC_MEDIMADE_CHAT_URL${
    assistantChatUrl ? ", NEXT_PUBLIC_ASSISTANT_CHAT_URL" : ""
  }${
    scriptLabUrl ? ", NEXT_PUBLIC_MEDIMADE_SCRIPT_LAB_URL" : ""
  }${mediaBaseUrl ? ", NEXT_PUBLIC_MEDIMADE_MEDIA_BASE_URL" : ""}${
    blogRevalidateSecret ? ", BLOG_REVALIDATE_SECRET" : ""
  } to ${marketingEnv}`,
);

if (mobileEnv) {
  mergeEnvFile(mobileEnv, expoPairs);
  console.log(
    `Wrote EXPO_PUBLIC_MEDIMADE_API_URL, EXPO_PUBLIC_MEDIMADE_CHAT_URL${
      mediaBaseUrl ? ", EXPO_PUBLIC_MEDIMADE_MEDIA_BASE_URL" : ""
    } to ${mobileEnv}`,
  );
}

if (extensionEnv) {
  const extPairs = [["VITE_MEDIMADE_API_URL", apiUrl]];
  mergeEnvFile(extensionEnv, extPairs);
  console.log(`Wrote VITE_MEDIMADE_API_URL to ${extensionEnv}`);
}

if (viteWebappEnv) {
  mergeEnvFile(viteWebappEnv, vitePairs);
  console.log(`Wrote VITE_MEDIMADE_* to ${viteWebappEnv}`);
}
