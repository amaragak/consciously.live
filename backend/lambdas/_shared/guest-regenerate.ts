/**
 * Estimate + regenerate Sam fixture from outline via Sonnet.
 */

import { readFileSync } from "fs";
import { join } from "path";
import {
  GetSecretValueCommand,
  SecretsManagerClient,
} from "@aws-sdk/client-secrets-manager";
import type { GuestFixtureV1 } from "./guest-account-types";
import { recordClaudeUsage } from "./ai-usage";

const secrets = new SecretsManagerClient({});

export function loadOutlineText(): string {
  const path = join(__dirname, "../../guest-data/sam-outline.json");
  return readFileSync(path, "utf8");
}

/** Rough Sonnet cost estimate for regenerating the full fixture. */
export function estimateRegenerateCostUsd(): {
  estimatedInputTokens: number;
  estimatedOutputTokens: number;
  estimatedUsd: number;
  model: string;
} {
  const outline = loadOutlineText();
  const estimatedInputTokens = Math.ceil(outline.length / 4) + 2500;
  const estimatedOutputTokens = 28000;
  // Approx Sonnet 4.5: $3 / $15 per MTok
  const estimatedUsd =
    (estimatedInputTokens / 1_000_000) * 3 +
    (estimatedOutputTokens / 1_000_000) * 15;
  return {
    estimatedInputTokens,
    estimatedOutputTokens,
    estimatedUsd: Math.round(estimatedUsd * 100) / 100,
    model: "claude-sonnet-4-5",
  };
}

async function claudeApiKey(): Promise<string> {
  const arn = process.env.CLAUDE_SECRET_ARN?.trim();
  if (!arn) throw new Error("CLAUDE_SECRET_ARN is not set");
  const out = await secrets.send(new GetSecretValueCommand({ SecretId: arn }));
  const s = out.SecretString?.trim();
  if (!s) throw new Error("Claude API key secret empty");
  return s;
}

export async function regenerateFixtureWithSonnet(): Promise<GuestFixtureV1> {
  const outline = loadOutlineText();
  const apiKey = await claudeApiKey();
  const system = `You expand a week-by-week outline into a Consciously guest fixture JSON.
Return ONLY valid JSON matching schema version 1:
{
  "v": 1,
  "persona": { "displayName": "Sam" },
  "lifeAreas": [{ "id", "title", "dreamLine", "description?", "values"?: [{id,text}], "tracker": [{id,title,kind?,status,parentId?,sortKey?}] }],
  "values": [{id,text}],
  "story": { "text" },
  "manifesto": { "text" },
  "journalEntries": [{ "id", "dayOffset", "hour?", "title", "bodyHtml", "mood?", "gratitudes"?, "lifeAreaIds"?, "topics"?, "kind"? }],
  "heal": { "v":1, "items":[...], "entries":[], "checkins":[{id,itemId,score,dayOffset,note?}], "practiceRuns":[{id,itemId,dayOffset,result}], "reframes":[], "manifestLinks":[], "updates":[], "views":[], "exercises":[], "actions":[], "photos":{}, "shareWithChat":false, "shareWithInsights":false },
  "focusSessions": [{id,dayOffset,minutes,lifeAreaId,taskTitle}],
  "chats": [{id,title,dayOffset,messages:[{role,text}]}],
  "libraryMeditationKeys": []
}
Rules:
- ~90–110 journal entries across ~180 dayOffsets (3–5/week for 26 weeks). Newest dayOffset=0.
- Topics recur: Jamie, pitch, sleep, money, brother, studio. NO Heal item for money.
- Heal items: "Me and Jamie" (heartbreak) + "Not good enough" (belief).
- Life area titles: Successful Business, Health, Relationships, Home.
- Successful Business has nested Launch the retail range children.
- bodyHtml uses <p> tags. Vary length. Gratitudes on most days.
- Keep IDs stable and kebab-case.`;

  const res = await fetch("https://api.anthropic.com/v1/messages", {
    method: "POST",
    headers: {
      "content-type": "application/json",
      "x-api-key": apiKey,
      "anthropic-version": "2023-06-01",
    },
    body: JSON.stringify({
      model: "claude-sonnet-4-5",
      max_tokens: 32000,
      temperature: 0.4,
      system,
      messages: [
        {
          role: "user",
          content: `Outline JSON:\n${outline}\n\nWrite the full fixture now.`,
        },
      ],
    }),
  });
  const bodyText = await res.text();
  if (!res.ok) {
    throw new Error(`Sonnet regenerate failed: ${res.status} ${bodyText.slice(0, 400)}`);
  }
  const body = JSON.parse(bodyText) as {
    content?: { type: string; text?: string }[];
    usage?: {
      input_tokens?: number;
      output_tokens?: number;
      cache_read_input_tokens?: number;
      cache_creation_input_tokens?: number;
    };
  };
  await recordClaudeUsage({
    feature: "guest-fixture-regenerate",
    model: "claude-sonnet-4-5",
    usage: body.usage ?? {},
    userId: null,
  });
  const text = (body.content ?? [])
    .filter((c) => c.type === "text" && typeof c.text === "string")
    .map((c) => c.text!)
    .join("\n")
    .trim();
  const jsonText = extractJson(text);
  const fixture = JSON.parse(jsonText) as GuestFixtureV1;
  if (fixture.v !== 1 || !Array.isArray(fixture.journalEntries)) {
    throw new Error("Regenerated fixture failed validation");
  }
  return fixture;
}

function extractJson(text: string): string {
  const fence = text.match(/```(?:json)?\s*([\s\S]*?)```/);
  if (fence?.[1]) return fence[1].trim();
  const start = text.indexOf("{");
  const end = text.lastIndexOf("}");
  if (start >= 0 && end > start) return text.slice(start, end + 1);
  return text;
}
