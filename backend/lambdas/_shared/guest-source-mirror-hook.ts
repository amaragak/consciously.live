/**
 * Handler wrappers that trigger the guest-source → guest@ mirror after a
 * successful write by guest-source@. Never blocks / fails the write itself.
 *
 *   export const handler = withGuestSourceMirror(handlerImpl, { surface: "journal" });
 */

import type {
  APIGatewayProxyEventV2,
  APIGatewayProxyStructuredResultV2,
} from "aws-lambda";
import { DynamoDBClient } from "@aws-sdk/client-dynamodb";
import { DynamoDBDocumentClient, GetCommand } from "@aws-sdk/lib-dynamodb";
import { optionalUserJson } from "./consciously-auth-http";
import { scheduleGuestSourceMirror } from "./guest-source-mirror";

const READ_ONLY_METHODS = new Set(["GET", "HEAD", "OPTIONS"]);

function statusOf(res: unknown): number {
  if (res && typeof res === "object" && "statusCode" in res) {
    const n = Number((res as { statusCode: unknown }).statusCode);
    if (Number.isFinite(n)) return n;
  }
  return 200;
}

async function actorEmail(
  event: APIGatewayProxyEventV2,
): Promise<string | undefined> {
  const user = await optionalUserJson(event);
  if (user?.email) return user.email;
  // Some writers (e.g. create job) accept the token in the JSON body.
  try {
    if (event.body) {
      const raw = event.isBase64Encoded
        ? Buffer.from(event.body, "base64").toString("utf8")
        : event.body;
      if (raw.length < 256 * 1024 && raw.includes("sessionToken")) {
        const j = JSON.parse(raw) as { sessionToken?: unknown };
        if (typeof j.sessionToken === "string") {
          const u = await optionalUserJson(event, j.sessionToken);
          return u?.email;
        }
      }
    }
  } catch {
    /* ignore */
  }
  return undefined;
}

/**
 * HTTP writers: after any non-GET request that did not fail with a 4xx,
 * schedule a mirror when the (verified) session belongs to guest-source@.
 */
export function withGuestSourceMirror<
  E extends APIGatewayProxyEventV2,
  R extends APIGatewayProxyStructuredResultV2 | void,
>(
  handler: (event: E) => Promise<R>,
  opts: { surface: string },
): (event: E) => Promise<R> {
  return async (event: E): Promise<R> => {
    const res = await handler(event);
    try {
      const method = event?.requestContext?.http?.method?.toUpperCase?.() ?? "";
      if (method && !READ_ONLY_METHODS.has(method)) {
        const status = statusOf(res);
        if (status < 400 || status >= 500) {
          const email = await actorEmail(event);
          await scheduleGuestSourceMirror(email, { surface: opts.surface });
        }
      }
    } catch (e) {
      console.error("[guest-source-mirror] hook failed (ignored)", e);
    }
    return res;
  };
}

let ddb: DynamoDBDocumentClient | null = null;

/**
 * Async job workers (generate-meditation-audio): the invoke payload has no
 * session, so read the job row's `email`, then schedule on completion.
 */
export function withGuestSourceMirrorJob<
  E extends { jobId?: string },
  R,
>(
  handler: (event: E) => Promise<R>,
  opts: { surface: string },
): (event: E) => Promise<R> {
  return async (event: E): Promise<R> => {
    const res = await handler(event);
    try {
      const table = process.env.MEDITATION_JOBS_TABLE_NAME?.trim();
      if (table && event?.jobId && statusOf(res) < 400) {
        ddb ??= DynamoDBDocumentClient.from(new DynamoDBClient({}));
        const got = await ddb.send(
          new GetCommand({ TableName: table, Key: { jobId: event.jobId } }),
        );
        const email =
          typeof got.Item?.email === "string" ? got.Item.email : undefined;
        await scheduleGuestSourceMirror(email, { surface: opts.surface });
      }
    } catch (e) {
      console.error("[guest-source-mirror] job hook failed (ignored)", e);
    }
    return res;
  };
}
