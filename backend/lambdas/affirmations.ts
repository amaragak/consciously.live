/**
 * POST /affirmations/generate — thirty-three daily lines (Haiku). With `plan`, one
 * line per slot of the app's balanced mix; with `context` (older builds), free-form.
 * POST /affirmations/speak — read those lines in a Speechify voice.
 */

import type {
  APIGatewayProxyEventV2,
  APIGatewayProxyStructuredResultV2,
} from "aws-lambda";
import {
  GetSecretValueCommand,
  SecretsManagerClient,
} from "@aws-sdk/client-secrets-manager";
import {
  CLAUDE_HAIKU_45_MODEL_ID,
  withClaudeThinkingOff,
} from "./_shared/anthropic-pricing";
import { AFFIRMATIONS_MIX_INSTRUCTIONS } from "./_shared/affirmations-mix-prompt";
// import { requireUserJson } from "./_shared/consciously-auth-http";
import { requireWritableUserJson } from "./_shared/guest-readonly";
import { getSpeechifyApiKey, speechifyTtsMp3 } from "./_shared/speechify-tts";
import { withGuestSourceMirror } from "./_shared/guest-source-mirror-hook";

const secrets = new SecretsManagerClient({});
const ANTHROPIC_URL = "https://api.anthropic.com/v1/messages";

/* Older free-form path (pre-mix). Kept for older app builds. */
const INSTRUCTIONS = `You write thirty-three short daily affirmations for one person.

Below is what they've written in the app. Use it only to understand who they are, what they want and what they're working through. It is context, not a checklist: you don't need to cover any particular part of it, and the lines don't need to map to it.

CONTEXT (JSON):
- dreams: life areas with their dream, "the moment", and current goal
- values: their values
- foundations: questions to self and answers
- manifesto: their manifesto line
- story: a short excerpt of their story
- working_through: Heal items — only the good thing they point towards (never the bad day)
- recent: affirmations from the last 14 days, kept lines, and lines they marked "not for me"

RULES FOR EVERY LINE:
- First person, present tense, one sentence, max 16 words.
- Believable today. A stretch, not a fantasy. If they wouldn't nod while reading it, rewrite it.
- Never invent achievements, numbers, fame, money or outcomes they haven't written about.
- Prefer process and identity ("I make time for…", "I'm becoming someone who…", "I can…") over finished results.
- Heal / hard things: only through the good they point towards. Never name or hint at the bad thing.
- Reuse their own words and phrases where it helps.
- Plain language: no "universe", "abundance", "vibration", "manifesting", no exclamation marks, no emoji, no clichés ("I am enough", "everything happens for a reason").
- Don't repeat or closely paraphrase anything in recent, and steer away from the themes of "not for me" lines.
- The thirty-three lines should feel different from each other; don't write several variations of the same idea.

OUTPUT (JSON only):
{"affirmations":[
 {"text":"…","drew_on":"Music"},
 …33 items
]}
"drew_on" is the short name of the life area, value or Heal item the line most clearly comes from, or null if it isn't clearly from one.`;

const MIX_INSTRUCTIONS = AFFIRMATIONS_MIX_INSTRUCTIONS;

let cachedClaudeKey: string | undefined;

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

function options(): APIGatewayProxyStructuredResultV2 {
  return {
    statusCode: 204,
    headers: {
      "Access-Control-Allow-Origin": "*",
      "Access-Control-Allow-Methods": "POST,OPTIONS",
      "Access-Control-Allow-Headers":
        "Content-Type,Authorization,X-Medimade-Authorization",
      "Access-Control-Max-Age": "86400",
    },
    body: "",
  };
}

async function getClaudeApiKey(): Promise<string> {
  if (cachedClaudeKey) return cachedClaudeKey;
  const arn = process.env.CLAUDE_SECRET_ARN;
  if (!arn) throw new Error("CLAUDE_SECRET_ARN is not set");
  const out = await secrets.send(new GetSecretValueCommand({ SecretId: arn }));
  const s = out.SecretString?.trim();
  if (!s) throw new Error("Claude API key secret is empty");
  cachedClaudeKey = s;
  return cachedClaudeKey;
}

function extractJsonObject(text: string): unknown {
  const trimmed = text.trim();
  const fence = trimmed.match(/```(?:json)?\s*([\s\S]*?)```/i);
  const body = fence?.[1]?.trim() ?? trimmed;
  const start = body.indexOf("{");
  const end = body.lastIndexOf("}");
  if (start < 0 || end <= start) throw new Error("No JSON object in model reply");
  return JSON.parse(body.slice(start, end + 1)) as unknown;
}

async function haikuJson(
  user: string,
  opts: { system?: string; maxTokens?: number; temperature?: number } = {},
): Promise<unknown> {
  const apiKey = await getClaudeApiKey();
  const res = await fetch(ANTHROPIC_URL, {
    method: "POST",
    headers: {
      "content-type": "application/json",
      "x-api-key": apiKey,
      "anthropic-version": "2023-06-01",
    },
    body: JSON.stringify(
      withClaudeThinkingOff({
        model: CLAUDE_HAIKU_45_MODEL_ID,
        max_tokens: opts.maxTokens ?? 1400,
        temperature: opts.temperature ?? 0.4,
        thinking: { type: "disabled" },
        output_config: { effort: "low" },
        system: opts.system ?? INSTRUCTIONS,
        messages: [{ role: "user", content: user }],
      }),
    ),
  });
  const data = (await res.json()) as {
    content?: Array<{ type?: string; text?: string }>;
    error?: { message?: string };
  };
  if (!res.ok) {
    throw new Error(data.error?.message || `Claude request failed (${res.status})`);
  }
  const text = (data.content ?? [])
    .filter((block) => block.type === "text" && block.text)
    .map((block) => block.text)
    .join("\n");
  return extractJsonObject(text);
}

function parseAffirmations(raw: unknown): { text: string; drew_on: string | null }[] {
  const root = raw && typeof raw === "object" ? (raw as Record<string, unknown>) : {};
  const rows = Array.isArray(root.affirmations) ? root.affirmations : [];
  return rows.flatMap((row) => {
    if (!row || typeof row !== "object") return [];
    const o = row as Record<string, unknown>;
    const text = typeof o.text === "string" ? o.text.trim() : "";
    if (!text) return [];
    const drew = typeof o.drew_on === "string" ? o.drew_on.trim() : "";
    return [{ text, drew_on: drew || null }];
  });
}

function parseMixLines(raw: unknown): { slot: number; text: string; alt: string | null }[] {
  const root = raw && typeof raw === "object" ? (raw as Record<string, unknown>) : {};
  const rows = Array.isArray(root.affirmations) ? root.affirmations : [];
  return rows.flatMap((row) => {
    if (!row || typeof row !== "object") return [];
    const o = row as Record<string, unknown>;
    const slot = typeof o.slot === "number" ? Math.round(o.slot) : Number(o.slot);
    const text = typeof o.text === "string" ? o.text.trim() : "";
    if (!Number.isFinite(slot) || !text) return [];
    const alt = typeof o.alt === "string" && o.alt.trim() ? o.alt.trim() : null;
    return [{ slot, text, alt }];
  });
}

// Was: export async function handler(  (wrapped for guest-source mirror)
async function handlerImpl(
  event: APIGatewayProxyEventV2,
): Promise<APIGatewayProxyStructuredResultV2> {
  const method = event.requestContext.http.method;
  if (method === "OPTIONS") return options();
  if (method !== "POST") return json(405, { error: "Method not allowed" });

  const auth = await requireWritableUserJson(event);
  if ("statusCode" in auth) return auth;

  let bodyRaw = event.body ?? "";
  if (event.isBase64Encoded && bodyRaw) {
    bodyRaw = Buffer.from(bodyRaw, "base64").toString("utf-8");
  }
  let body: Record<string, unknown>;
  try {
    body = JSON.parse(bodyRaw || "{}") as Record<string, unknown>;
  } catch {
    return json(400, { error: "Invalid JSON" });
  }

  const path = event.rawPath || "";
  try {
    if (path.endsWith("/speak")) {
      const text = typeof body.text === "string" ? body.text.trim().slice(0, 4000) : "";
      const voiceId = typeof body.voiceId === "string" ? body.voiceId.trim() : "";
      if (!text || !voiceId) return json(400, { error: "text and voiceId are required" });
      const apiKey = await getSpeechifyApiKey();
      const audio = await speechifyTtsMp3({
        apiKey,
        text,
        voiceId,
        rate: "0%",
        emotion: "calm",
        sentenceBreakMs: 420,
      });
      return json(200, {
        audioBase64: audio.toString("base64"),
        contentType: "audio/aac",
      });
    }

    if (body.plan && typeof body.plan === "object") {
      const parsed = await haikuJson(`INPUT:\n${JSON.stringify(body.plan).slice(0, 48000)}`, {
        system: MIX_INSTRUCTIONS,
        maxTokens: 8000,
        temperature: 0.7,
      });
      const affirmations = parseMixLines(parsed).slice(0, 33);
      if (!affirmations.length) return json(502, { error: "No affirmations in the reply" });
      return json(200, { affirmations });
    }

    // Older app builds send the whole context and get free-form lines.
    const context = body.context && typeof body.context === "object" ? body.context : {};
    const parsed = await haikuJson(`CONTEXT:\n${JSON.stringify(context).slice(0, 48000)}`, {
      maxTokens: 8000,
    });
    const affirmations = parseAffirmations(parsed).slice(0, 33);
    if (!affirmations.length) return json(502, { error: "No affirmations in the reply" });
    return json(200, { affirmations });
  } catch (e) {
    const msg = e instanceof Error ? e.message : "Affirmations failed";
    console.error("affirmations", msg);
    return json(502, { error: msg });
  }
}

/** guest-source@ writes are mirrored to guest@ (async, never blocks). */
export const handler = withGuestSourceMirror(handlerImpl, {
  surface: "affirmations",
});
