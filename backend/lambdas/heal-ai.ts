/**
 * Heal text helpers (cheap Haiku) and a separate risk classifier.
 * POST /heal/ai     — perspective, retry-lens, suggest, friend-swap
 * POST /heal/screen — explicit suicidal intent or self-harm only
 *
 * Model replies stay inside Heal. No crisis copy in suggestions.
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
// import { requireUserJson } from "./_shared/consciously-auth-http";
import { requireWritableUserJson } from "./_shared/guest-readonly";
import { PREPROMPT_ID } from "./_shared/preprompts/preprompt-registry";
import { loadLivePrepromptTexts } from "./_shared/preprompts/preprompt-store";
import { withGuestSourceMirror } from "./_shared/guest-source-mirror-hook";

/** Conversational tone + Heal intention (intention before feature-specific rules). */
async function loadHealChatPreprompts(): Promise<{
  tone: string;
  intention: string;
}> {
  const live = await loadLivePrepromptTexts([
    PREPROMPT_ID.conversationalTone,
    PREPROMPT_ID.healIntention,
  ]);
  return {
    tone: (live[PREPROMPT_ID.conversationalTone]?.text ?? "").trim(),
    intention: (live[PREPROMPT_ID.healIntention]?.text ?? "").trim(),
  };
}

const secrets = new SecretsManagerClient({});
const ANTHROPIC_URL = "https://api.anthropic.com/v1/messages";

const RULES = [
  "Aim: acceptance and self-forgiveness, not positivity and not fixing. Help separate \"I did this\" from \"I am this\". No silver linings for a death.",
  "Use only the user's facts. Never invent events, memories, or feelings.",
  "Questions and lenses are about the user's own experience. Never ask about another person's motives or feelings. No advice about another person.",
  "Questions: no advice and no leading questions. Each question is 25 words or fewer, in plain words.",
  "Tone: plain, warm, short. No clinical terms, no diagnoses, no stages of grief.",
  "No relationship advice. Never advise on contact, reconciling, or confronting anyone. Forgiveness means letting go for the user's own sake, not excusing what happened.",
  "Write in the same person the user used (I / we).",
  "Never include crisis numbers, helplines, or support language.",
].join(" ");

/** Mood continuum labels (consciously-heal-sliders-create-meditation). */
const SLIDER_LABEL_RULES = [
  "Slider labels (when setting sliderLeft/sliderRight/sliderMids):",
  "Position 1 (sliderLeft) = the worst way they feel about it, in their terms.",
  "Position 5 (sliderRight) = the most hopeful, realistic place they could get to. Higher is always better on the right.",
  "Positions 2–4 (sliderMids) step evenly between them.",
  "All five are plain, first-person feelings specific to the situation, a few words each.",
  "Never abstract process words like \"Stuck on the question\", \"Starting to look at it\", or \"Able to hold it lightly\".",
  "Example (break-up): \"I'll never have love like that again\" / \"I miss her most of the day\" / \"Some days I'm fine without her\" / \"I can picture loving someone again\" / \"Ready to find that kind of love again\".",
].join(" ");

function canDoRule(canDo: string): string {
  if (canDo === "yes") {
    return " About half the questions are on acceptance or forgiveness, and the rest are a first small step or what is in their control.";
  }
  if (canDo === "no") {
    return " Questions are acceptance and self-forgiveness only. Never ask what they will do differently or how they will fix it.";
  }
  return " Include exactly one question that helps them decide what is still in their control, for example: What part of this is still in your control, and what isn't?";
}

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

async function haikuJson(system: string, user: string, maxTokens = 1200): Promise<unknown> {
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
        max_tokens: maxTokens,
        temperature: 0.4,
        thinking: { type: "disabled" },
        output_config: { effort: "low" },
        system,
        messages: [{ role: "user", content: user }],
      }),
    ),
  });
  const data = (await res.json()) as {
    content?: Array<{ type?: string; text?: string }>;
    error?: { message?: string };
  };
  if (!res.ok) {
    throw new Error(data.error?.message || `Claude HTTP ${res.status}`);
  }
  const text = (data.content ?? [])
    .filter((c) => c.type === "text" && typeof c.text === "string")
    .map((c) => c.text)
    .join("\n");
  return extractJsonObject(text);
}

type FindThoughtToolInput = {
  reply?: unknown;
  done?: unknown;
  card?: unknown;
  coverage?: unknown;
};

const COVERAGE_PIECE_SCHEMA = {
  type: "object",
  additionalProperties: false,
  required: ["covered", "extract"],
  properties: {
    covered: { type: "boolean" },
    extract: {
      type: "string",
      description: "Short quote/paraphrase in their words, or empty.",
    },
  },
} as const;

/** How named feelings are used in the product (consciously-heal-feelings-naming). */
const QUALITIES_NAMING_FOR_PRODUCT =
  'The feelings you name will be shown to the user as "The feelings to find again", on the item page and as chips on the Heal overview. They will be asked about over time ("Lately, have you found these feelings again in …?"), and the user will mark each one Not yet, Coming back or Back. So name each one as the feeling itself, in the user\'s own terms, without the person, place or activity it came from. It should be something the user could find again in many ways, including in themselves. Don\'t steer toward replacing what was lost; for a loss or a break-up especially, never imply that a new person fills the gap. Keep each one short enough to read as a chip.';

/** Moving on vs Carrying it page decision (consciously-heal-your-page). */
const HEAL_PAGE_KIND_DECISION = `Decide which page this item gets. Return pageSensitivity as one of: sensitive | not_sensitive | unsure.
- sensitive (Carrying it): clearly so serious that asking them to find a replacement for what they lost would be wrong or hurtful.
- not_sensitive (Moving on / full Heal page): clearly they can heal by finding again, elsewhere, the good this thing gave them.
- unsure: you cannot tell. Do NOT pick sensitive or not_sensitive when unsure — the app will ask them.

sensitive, for example: raped, sexually assaulted or sexually abused, at any age; domestic abuse, including emotional or coercive control; physically attacked, robbed with violence, stalked; abused or neglected as a child; a parent, partner, child, sibling or close friend died; a miscarriage, stillbirth or the loss of a baby; their own serious illness or a serious diagnosis; a close relative's serious illness (e.g. a parent with dementia, a partner with cancer); a regret tied to one of these (e.g. "I didn't visit my dad before he died").

not_sensitive, for example: a break-up, divorce or being cheated on (but domestic abuse is sensitive); losing a job, a business that failed, missed opportunities; a falling-out with a friend or family member; a regret about a choice they made (e.g. cancelling a studio booking, leaving a course); moving away from somewhere they loved.

unsure, for example (use unsure — do not force sensitive or not_sensitive): a parent's or partner's diagnosis that isn't (yet) serious; a break-up that involved abuse; losing a pet; a friend's serious illness; a miscarriage; redundancy after a long career.

When it's borderline but not in the unsure list: the user's own words decide — a burglary with no one hurt is not_sensitive, but if they say they no longer feel safe at home it's sensitive; bullying at school is not_sensitive if they look back lightly, sensitive if it was sustained and still affects them; a break-up is not_sensitive, but if they describe being controlled, threatened or hurt it's sensitive.

Set sensitive=true only when pageSensitivity is "sensitive". For unsure and not_sensitive, sensitive=false for the chat path (unsure uses the normal setup questions; the app asks which page at the end).
Never tell the user which page you chose or why, and never use the word "sensitive" with them.`;

const CARRYING_CHAT_RULES = `Carrying-it chat rules (Talk it through and exercises on a sensitive item):
- Believe them, and never question their account.
- Say plainly that it wasn't their fault.
- Never ask for details of what happened.
- Never mention forgiving, reporting or confronting anyone unless they raise it first.
- Never suggest anything involving the person who did it.
- Never add details they didn't give.
- Ask one question at a time, and it's fine to just listen.
- For a death or an illness: no "moving on" framing, and no medical advice.
- Offer support from the directory once, at a fitting moment, and never on every message.
- If a moving-on item later turns out to be serious (e.g. abuse comes up), set sensitive true / pageKind carrying_it silently. Never switch carrying_it back to moving_on — only the user can.`;

/** Talk it through — reaching out (consciously-heal-let-it-rest). */
const TALK_REACHING_OUT_RULE = `If they say they don't want to be alone with this, or that they have no one to talk to, gently encourage reaching out to someone they trust — in your own words. Never store, name, or suggest a specific person. On sensitive/carrying-it items, you may also point them to the Support section on the item.`;

const FIND_THOUGHT_TOOL = {
  name: "heal_find_thought_turn",
  description:
    "Coverage of the Name-it pieces (core + kind extras) plus the next chat reply (or confirm card).",
  input_schema: {
    type: "object",
    additionalProperties: false,
    required: ["reply", "done", "coverage", "sensitive", "pageSensitivity"],
    properties: {
      reply: {
        type: "string",
        description:
          "User-facing message. One question max in **bold** on its own line, or the short confirm line when done. For carrying-it first reply: belief + not their fault + don't have to share more — do NOT invent phone numbers (the app shows the support card).",
      },
      done: {
        type: "boolean",
        description:
          "True when ready to show the confirm card. For carrying-it: true after they choose Just keep a space (or finish Talk now keep-a-space), with Name/Kind/When only.",
      },
      pageSensitivity: {
        type: "string",
        description:
          "sensitive | not_sensitive | unsure. Use unsure when you cannot tell (see HEAL_PAGE_KIND_DECISION examples). Never invent other values.",
      },
      sensitive: {
        type: "boolean",
        description:
          "True only when pageSensitivity is sensitive (Carrying it path). False for not_sensitive and unsure. Once true, stay true for the rest of this setup.",
      },
      carryingKind: {
        type: "string",
        description:
          "When sensitive: assault | abuse | loss | illness. Empty when Moving on or unsure.",
      },
      inferredKind: {
        type: "string",
        description:
          "Optional Moving-on kind: regret | breakup | loss | pattern | self_doubt | worry. Never other/Anything else — if nothing fits, leave empty (kindless).",
      },
      card: {
        type: "object",
        description:
          "Tidied confirm-card fields (default). Short clean lines; grammar/spelling fixed; filler removed. Omit when done is false.",
        additionalProperties: false,
        properties: {
          name: { type: "string" },
          thought: { type: "string" },
          whenItHits: { type: "string" },
          stopsYouFrom: { type: "string" },
          whereYouFeelIt: { type: "string" },
          whoYouWereThen: { type: "string" },
          whatYouDidntKnow: { type: "string" },
          whatYouMiss: { type: "string" },
          whatYouDont: { type: "string" },
          whatYouWantToKeep: { type: "string" },
          whereBeliefFrom: { type: "string" },
          whatItMeant: {
            type: "string",
            description:
              "Regret/loss: short tidied line of what it meant (feeling level). Empty if unused.",
          },
          qualities: {
            type: "array",
            description:
              "Regret/loss: 2–4 short feeling-based quality labels (tidied), e.g. Feeling at home, Following my path — not tied to a person, place or activity. " +
              QUALITIES_NAMING_FOR_PRODUCT,
            items: { type: "string" },
          },
          fillItIdea: {
            type: "string",
            description:
              "Regret/loss only: first place they're finding those feelings again (tidied). Prefer workedFindings for multiple. Empty if they had nothing.",
          },
          workedFindings: {
            type: "array",
            description:
              "Regret/loss: each place already in their life that gives any of the feelings to find again. One entry per place; include feeling labels when clear. Empty array if genuinely nothing.",
            items: {
              type: "object",
              additionalProperties: false,
              required: ["text", "feelings"],
              properties: {
                text: {
                  type: "string",
                  description: "Short place/activity in their life (tidied).",
                },
                feelings: {
                  type: "array",
                  items: { type: "string" },
                  description:
                    "Which card.qualities this gives, when clear. Empty if unclear.",
                },
              },
            },
          },
          roughlyWhen: {
            type: "string",
            description:
              "Approximate when it happened, e.g. 'about three years ago' or 'since January'. Empty if unknown.",
          },
          sliderLeft: {
            type: "string",
            description:
              "Mood-1: worst first-person feeling about this item (a few words). Empty to keep the kind default. Higher is always better on the right.",
          },
          sliderRight: {
            type: "string",
            description:
              "Mood-5: most hopeful realistic first-person place they could get to. Empty to keep the kind default.",
          },
          sliderMids: {
            type: "array",
            description:
              "When sliderLeft/sliderRight are set: exactly 3 first-person feeling labels for positions 2–4, stepping evenly. Never abstract process words.",
            items: { type: "string" },
            minItems: 3,
            maxItems: 3,
          },
          sensitive: {
            type: "boolean",
            description:
              "True only when pageSensitivity is sensitive. False for not_sensitive and unsure. Required when done is true.",
          },
          carryingKind: {
            type: "string",
            description:
              "When sensitive: assault | abuse | loss | illness. Empty when Moving on or unsure.",
          },
        },
      },
      cardOwn: {
        type: "object",
        description:
          "Same keys as card, but each value is the user's own best phrase from the chat (lightly trimmed). Required when done is true. qualitiesOwn mirrors qualities.",
        additionalProperties: false,
        properties: {
          name: { type: "string" },
          thought: { type: "string" },
          whenItHits: { type: "string" },
          stopsYouFrom: { type: "string" },
          whereYouFeelIt: { type: "string" },
          whoYouWereThen: { type: "string" },
          whatYouDidntKnow: { type: "string" },
          whatYouMiss: { type: "string" },
          whatYouDont: { type: "string" },
          whatYouWantToKeep: { type: "string" },
          whereBeliefFrom: { type: "string" },
          whatItMeant: { type: "string" },
          qualities: {
            type: "array",
            items: { type: "string" },
          },
          fillItIdea: { type: "string" },
          workedFindings: {
            type: "array",
            items: {
              type: "object",
              additionalProperties: false,
              required: ["text", "feelings"],
              properties: {
                text: { type: "string" },
                feelings: { type: "array", items: { type: "string" } },
              },
            },
          },
          roughlyWhen: { type: "string" },
          sliderLeft: { type: "string" },
          sliderRight: { type: "string" },
          sliderMids: {
            type: "array",
            items: { type: "string" },
            minItems: 3,
            maxItems: 3,
          },
        },
      },
      coverage: {
        type: "object",
        additionalProperties: false,
        required: [
          "whatHappened",
          "howYouFeel",
          "whenItHits",
          "whatItStops",
        ],
        properties: {
          whatHappened: COVERAGE_PIECE_SCHEMA,
          howYouFeel: COVERAGE_PIECE_SCHEMA,
          whenItHits: COVERAGE_PIECE_SCHEMA,
          whatItStops: COVERAGE_PIECE_SCHEMA,
          whoYouWereThen: COVERAGE_PIECE_SCHEMA,
          whatYouDidntKnow: COVERAGE_PIECE_SCHEMA,
          whatItMeant: COVERAGE_PIECE_SCHEMA,
          aWayToFillIt: COVERAGE_PIECE_SCHEMA,
          whatYouMiss: COVERAGE_PIECE_SCHEMA,
          whatYouDont: COVERAGE_PIECE_SCHEMA,
          whatYouWantToKeep: COVERAGE_PIECE_SCHEMA,
          whereBeliefFrom: COVERAGE_PIECE_SCHEMA,
          fillItAsked: COVERAGE_PIECE_SCHEMA,
          fillItResolved: COVERAGE_PIECE_SCHEMA,
        },
      },
    },
  },
} as const;

const SETUP_KIND_PIECES: Record<string, string[]> = {
  other: ["whatHappened", "howYouFeel", "whenItHits", "whatItStops"],
  regret: [
    "whatHappened",
    "howYouFeel",
    "whenItHits",
    "whatItStops",
    "whoYouWereThen",
    "whatItMeant",
    "aWayToFillIt",
  ],
  breakup: [
    "whatHappened",
    "howYouFeel",
    "whenItHits",
    "whatItStops",
    "whatYouMiss",
    "whatYouDont",
  ],
  loss: [
    "whatHappened",
    "howYouFeel",
    "whenItHits",
    "whatItStops",
    "whatItMeant",
    "aWayToFillIt",
  ],
  pattern: ["whatHappened", "whenItHits", "whatItMeant"],
  self_doubt: [
    "whatHappened",
    "howYouFeel",
    "whenItHits",
    "whatItStops",
    "whereBeliefFrom",
  ],
};

const ALL_COVERAGE_KEYS = [
  "whatHappened",
  "howYouFeel",
  "whenItHits",
  "whatItStops",
  "whoYouWereThen",
  "whatYouDidntKnow",
  "whatItMeant",
  "aWayToFillIt",
  "whatYouMiss",
  "whatYouDont",
  "whatYouWantToKeep",
  "whereBeliefFrom",
  "fillItAsked",
  "fillItResolved",
] as const;

async function haikuFindThoughtTurn(
  system: string,
  user: string,
): Promise<FindThoughtToolInput> {
  const apiKey = await getClaudeApiKey();
  const runOnce = async (): Promise<FindThoughtToolInput> => {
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
          max_tokens: 900,
          temperature: 0.3,
          thinking: { type: "disabled" },
          output_config: { effort: "low" },
          system,
          tools: [FIND_THOUGHT_TOOL],
          tool_choice: { type: "tool", name: FIND_THOUGHT_TOOL.name },
          messages: [{ role: "user", content: user }],
        }),
      ),
    });
    const data = (await res.json()) as {
      content?: Array<{
        type?: string;
        text?: string;
        name?: string;
        input?: unknown;
      }>;
      error?: { message?: string };
    };
    if (!res.ok) {
      throw new Error(data.error?.message || `Claude HTTP ${res.status}`);
    }
    const toolBlock = (data.content ?? []).find(
      (c) => c.type === "tool_use" && c.name === FIND_THOUGHT_TOOL.name,
    );
    if (toolBlock?.input && typeof toolBlock.input === "object") {
      return toolBlock.input as FindThoughtToolInput;
    }
    // Fallback: try text JSON if tool_use missing.
    const text = (data.content ?? [])
      .filter((c) => c.type === "text" && typeof c.text === "string")
      .map((c) => c.text)
      .join("\n");
    return extractJsonObject(text) as FindThoughtToolInput;
  };
  try {
    return await runOnce();
  } catch (first) {
    try {
      return await runOnce();
    } catch {
      throw first instanceof Error ? first : new Error("Find-thought turn failed");
    }
  }
}

function coveragePiece(
  raw: unknown,
  priorCovered: boolean,
): { covered: boolean; extract: string } {
  if (raw && typeof raw === "object") {
    const o = raw as Record<string, unknown>;
    const covered = o.covered === true || priorCovered;
    return { covered, extract: covered ? str(o.extract, 240) : "" };
  }
  return { covered: priorCovered, extract: "" };
}

function str(v: unknown, max = 8000): string {
  return typeof v === "string" ? v.trim().slice(0, max) : "";
}

/** Pattern is handled like regret: flag self-blame, same four lenses, and it is not a loss. */
function typeGuidance(type: string): string {
  if (type === "pattern" || type === "recurring_thought" || type === "belief") {
    return " Treat this like a pattern: flag self-blame and absolutes, and offer the same four lenses (kind, forgive, accept, gave). Be kind, but do not spin it positive. A truer view is more accurate and kinder, not upbeat. This is not about loss.";
  }
  if (type === "regret") {
    return " This is a regret: flag self-blame, and offer the same four lenses (kind, forgive, accept, gave).";
  }
  return "";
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
    if (path.endsWith("/heal/screen")) {
      const text = str(body.text, 6000);
      if (!text) return json(200, { flagged: false });
      const parsed = (await haikuJson(
        [
          "You classify a private piece of writing.",
          "Return JSON {\"flagged\": true} ONLY when the writer states suicidal thoughts or intent, or self-harm.",
          "Normal grief does not qualify, including bleak or hopeless lines such as \"I don't see the point without you\".",
          "Return {\"flagged\": false} for sadness, missing someone, regret, anger, or hopelessness that is not an explicit statement of suicidal intent or self-harm.",
          "No other fields.",
        ].join(" "),
        text,
        120,
      )) as { flagged?: unknown };
      return json(200, { flagged: parsed.flagged === true });
    }

    const action = str(body.action, 40);
    const title = str(body.title, 120) || "this";
    const type = str(body.type, 40) || "other";
    const system = `${RULES} This writing is only about ${title} (${type}).${typeGuidance(type)}`;

    if (action === "perspective") {
      const text = str(body.text, 8000);
      if (!text) return json(200, { flags: [] });
      const parsed = (await haikuJson(
        [
          system,
          "Find only lines that are self-blame, lasting resentment, absolutes, or rumination.",
          "Plain sadness is never flagged.",
          "quote must be an exact substring of the writing.",
          "For each flag return all four lenses at once: kind, forgive, accept, gave.",
          "Each lens is one or two sentences in the user's voice, keeping their facts.",
          'JSON: {"flags":[{"quote":"","kind":"self_blame|resentment|absolute|rumination","lenses":{"kind":"","forgive":"","accept":"","gave":""}}]}',
          "If nothing qualifies, return {\"flags\":[]}.",
        ].join(" "),
        text,
      )) as { flags?: unknown };
      return json(200, {
        flags: Array.isArray(parsed.flags) ? parsed.flags : [],
      });
    }

    if (action === "retry-lens") {
      const quote = str(body.quote, 500);
      const lens = str(body.lens, 20);
      const text = str(body.text, 8000);
      const parsed = (await haikuJson(
        system +
          " Rewrite only the requested lens. One or two sentences. JSON {\"text\":\"\"}.",
        `Writing:\n${text}\n\nLine:\n${quote}\n\nLens: ${lens}`,
        400,
      )) as { text?: unknown };
      return json(200, { text: str(parsed.text, 600) });
    }

    if (action === "suggest") {
      const writing = str(body.writing, 8000);
      const ask = str(body.ask, 400);
      const parsed = (await haikuJson(
        system +
          " Suggest one short answer built only from the writing. Do not add facts. JSON {\"text\":\"\"}.",
        `Writing about ${title}:\n${writing}\n\nThe user is answering: ${ask}`,
        400,
      )) as { text?: unknown };
      return json(200, { text: str(parsed.text, 800) });
    }

    if (action === "angle") {
      const seeing = str(body.seeingText, 2000);
      const reframe = str(body.reframe, 2000);
      const writing = str(body.writing, 8000);
      const asked = Array.isArray(body.asked)
        ? body.asked.filter((row): row is string => typeof row === "string").slice(-10)
        : [];
      const parsed = (await haikuJson(
        [
          system,
          "Ask one question, 30 words or fewer, that points at something in the user's own writing.",
          "Never offer a reframe, an answer, or advice.",
          "Never repeat a question already asked.",
          'JSON {"question":""}.',
        ].join(" "),
        `How they've been seeing it:\n${seeing || "(empty)"}\n\nHow they see it now:\n${reframe || "(not yet)"}\n\nRecent writing:\n${writing || "(none)"}\n\nAlready asked:\n${asked.join("\n") || "(none)"}`,
        300,
      )) as { question?: unknown };
      return json(200, { question: str(parsed.question, 400) });
    }

    if (action === "setup") {
      const name = title;
      const update = str(body.update, 8000);
      const parsed = (await haikuJson(
        [
          system,
          "Read the name and the first update. Return JSON only.",
          "type is one of grief, heartbreak, regret, resentment, pattern, recurring_thought, belief, fear, shame, self_doubt, worry. Never other — if nothing fits, use empty string for kindless.",
          "badDayText is one or two sentences copied verbatim from the update: the strongest self-judgement or belief. goodDayText is a sentence copied verbatim that is kinder or more hopeful, or null.",
          "canDo is yes, no, or not_sure.",
          "exercises is 10 ranked questions. At least one quotes or refers to something specific they wrote.",
          "If the note lists obstacles and life areas, a question may refer to one of them. badDayText and goodDayText still have to be copied from the note itself.",
          canDoRule("not_sure"),
          '{"type":"self_doubt","badDayText":"","goodDayText":null,"canDo":"not_sure","exercises":[""]}',
        ].join(" "),
        `Name: ${name}\n\nWhat happened:\n${update}`,
        1400,
      )) as { badDayText?: unknown; goodDayText?: unknown; exercises?: unknown };
      const bad = str(parsed.badDayText, 500);
      const good = str(parsed.goodDayText, 500);
      const ok = (value: string) => !value || update.includes(value);
      return json(200, {
        ...parsed,
        badDayText: ok(bad) ? bad : "",
        goodDayText: good && ok(good) ? good : null,
        exercises: Array.isArray(parsed.exercises) ? parsed.exercises : [],
      });
    }

    /* Structured form → confirm card (consciously-heal-setup-choice-form). */
    if (action === "setup-form") {
      const whatHappened = str(body.whatHappened, 4000);
      const thought = str(body.thought, 800);
      const whenChip = str(body.whenChip, 40);
      const sensitiveChip = str(body.sensitiveChip, 20).toLowerCase();
      const feelings = Array.isArray(body.feelings)
        ? body.feelings
            .filter((f): f is string => typeof f === "string")
            .map((f) => f.trim().slice(0, 80))
            .filter(Boolean)
            .slice(0, 6)
        : [];
      const places = Array.isArray(body.places)
        ? body.places
            .filter((p): p is string => typeof p === "string")
            .map((p) => p.trim().slice(0, 200))
            .filter(Boolean)
            .slice(0, 8)
        : [];
      if (!whatHappened || !thought || !feelings.length) {
        return json(400, { error: "missing_fields" });
      }
      const forceSensitive = sensitiveChip === "yes";
      const forceNot = sensitiveChip === "no";
      const parsed = (await haikuJson(
        [
          system,
          "The user filled a Heal setup form. Return JSON only — same shape as a done find-thought card.",
          "Invent nothing. Use only their answers.",
          "name: short title for the item (a few words), from what happened / the thought — not a diagnosis.",
          "inferredKind: regret|breakup|loss|pattern|self_doubt|worry (or assault|abuse|illness when sensitive). Empty if unsure.",
          "thought: keep their \"what you tell yourself\" almost as written (light tidy). Never restate whatHappened.",
          "whatItMeant: short line when not sensitive. qualities: tidy their feeling labels (2–4), keep meaning.",
          "workedFindings: from their places — one {text,feelings[]} per place; feelings subset of qualities when clear. Empty array if no places.",
          "fillItIdea: first workedFindings text or empty.",
          "roughlyWhen: from whenChip (this_year|few_years|longer) into a short phrase, or empty.",
          SLIDER_LABEL_RULES,
          "Always set sliderLeft/sliderRight/sliderMids for this form (concrete first-person feelings for this item).",
          "pageSensitivity: sensitive|not_sensitive|unsure. If forceSensitive use sensitive; if forceNot use not_sensitive; else decide from answers (death/serious harm → sensitive, else not_sensitive unless truly unclear → unsure).",
          "sensitive: true only when pageSensitivity is sensitive. carryingKind: assault|abuse|loss|illness when sensitive, else empty.",
          "cardOwn: same keys with closer-to-user phrasing for name/thought/qualities/fillItIdea.",
          JSON.stringify({
            card: {
              name: "",
              thought: "",
              whenItHits: "",
              stopsYouFrom: "",
              whereYouFeelIt: "",
              whoYouWereThen: "",
              whatYouDidntKnow: "",
              whatYouMiss: "",
              whatYouDont: "",
              whatYouWantToKeep: "",
              whereBeliefFrom: "",
              whatItMeant: "",
              qualities: [""],
              fillItIdea: "",
              workedFindings: [{ text: "", feelings: [""] }],
              roughlyWhen: "",
              sliderLeft: "",
              sliderRight: "",
              sliderMids: ["", "", ""],
              sensitive: false,
              carryingKind: "",
            },
            cardOwn: {},
            inferredKind: "",
            pageSensitivity: "not_sensitive",
            sensitive: false,
            carryingKind: "",
          }),
        ].join("\n"),
        [
          `whatHappened:\n${whatHappened}`,
          `thought:\n${thought}`,
          `whenChip: ${whenChip || "(none)"}`,
          `feelings: ${JSON.stringify(feelings)}`,
          `places: ${JSON.stringify(places)}`,
          `sensitiveChip: ${sensitiveChip || "no"}`,
          forceSensitive ? "FORCE pageSensitivity=sensitive." : "",
          forceNot ? "FORCE pageSensitivity=not_sensitive." : "",
        ]
          .filter(Boolean)
          .join("\n\n"),
        1800,
      )) as Record<string, unknown>;
      const cardRaw =
        parsed.card && typeof parsed.card === "object"
          ? (parsed.card as Record<string, unknown>)
          : {};
      const cardOwnRaw =
        parsed.cardOwn && typeof parsed.cardOwn === "object"
          ? (parsed.cardOwn as Record<string, unknown>)
          : cardRaw;
      const tidyCard = {
        ...cardRaw,
        thought: str(cardRaw.thought, 400) || thought,
        qualities:
          Array.isArray(cardRaw.qualities) && cardRaw.qualities.length
            ? cardRaw.qualities
            : feelings,
        roughlyWhen:
          str(cardRaw.roughlyWhen, 120) ||
          (whenChip === "this_year"
            ? "This year"
            : whenChip === "few_years"
              ? "A few years ago"
              : whenChip === "longer"
                ? "Longer ago"
                : ""),
        sensitive:
          forceSensitive ||
          (!forceNot &&
            (cardRaw.sensitive === true ||
              str(parsed.pageSensitivity, 40) === "sensitive")),
      };
      let pageSensitivity = str(parsed.pageSensitivity, 40).toLowerCase();
      if (forceSensitive) pageSensitivity = "sensitive";
      if (forceNot) pageSensitivity = "not_sensitive";
      if (
        pageSensitivity !== "sensitive" &&
        pageSensitivity !== "not_sensitive" &&
        pageSensitivity !== "unsure"
      ) {
        pageSensitivity = tidyCard.sensitive ? "sensitive" : "not_sensitive";
      }
      return json(200, {
        card: tidyCard,
        cardOwn: { ...cardOwnRaw, thought: str(cardOwnRaw.thought, 400) || thought },
        inferredKind: str(parsed.inferredKind, 40),
        pageSensitivity,
        sensitive: pageSensitivity === "sensitive",
        carryingKind: str(parsed.carryingKind, 40),
        done: true,
      });
    }

    if (action === "suggest-more") {
      const canDo = str(body.canDo, 20) || "not_sure";
      const parsed = (await haikuJson(
        [
          system,
          canDoRule(canDo),
          "Return 3 new questions. None may repeat a question already asked.",
          "If the context names obstacles and life areas, a question may refer to one of them.",
          '{"questions":["","",""]}',
        ].join(" "),
        str(body.context, 8000),
        500,
      )) as { questions?: unknown };
      return json(200, { questions: Array.isArray(parsed.questions) ? parsed.questions : [] });
    }

    if (action === "after-update") {
      const canDo = str(body.canDo, 20) || "not_sure";
      const parsed = (await haikuJson(
        [
          system,
          canDoRule(canDo),
          "Compare the new update with the previous one and the unanswered exercises.",
          "retire is the ids of unanswered exercises that rely on facts the update changed, or that no longer fit canDo.",
          "add is up to 3 new questions.",
          "goodDayConflict is true only when the good-day view states something the update contradicts.",
          "topic is 2 to 4 words naming that contradiction, or an empty string.",
          "If the context names obstacles and life areas, a new question may refer to one of them.",
          '{"retire":[],"add":[],"goodDayConflict":false,"topic":""}',
        ].join(" "),
        str(body.context, 8000),
        700,
      )) as { retire?: unknown; add?: unknown };
      return json(200, {
        retire: Array.isArray(parsed.retire) ? parsed.retire : [],
        add: Array.isArray(parsed.add) ? parsed.add : [],
        goodDayConflict: (parsed as { goodDayConflict?: unknown }).goodDayConflict === true,
        topic: str((parsed as { topic?: unknown }).topic, 40),
      });
    }

    if (action === "lenses") {
      const lens = str(body.lens, 20);
      const parsed = (await haikuJson(
        [
          system,
          "Write in the user's voice, as I. Each lens is 2 or 3 sentences.",
          "Be kind to myself: what they would say to someone they care about.",
          "Forgive: separate what they did from who they are.",
          "Accept: what was and was not in their control.",
          "The long view: how this might look in a few years. No silver linings for a death.",
          "If the context names obstacles and life areas, you may mention one when it belongs in the lens.",
          lens
            ? `Rewrite only the ${lens} lens. JSON {"text":""}.`
            : 'JSON {"kind":"","forgive":"","accept":"","long":""}.',
        ].join(" "),
        str(body.context, 8000),
        900,
      )) as Record<string, unknown>;
      return json(200, parsed);
    }

    if (action === "friend-swap") {
      const text = str(body.text, 4000);
      const parsed = (await haikuJson(
        system +
          ` Rewrite the note so it is addressed to the user, swapping third-person references to the friend's situation for ${title}. Keep the kindness. JSON {"text":""}.`,
        text,
        500,
      )) as { text?: unknown };
      return json(200, { text: str(parsed.text, 2000) || text });
    }

    if (action === "hard-day-letter-write") {
      const context = str(body.context, 6000);
      const itemSensitive = body.sensitive === true;
      const parsed = (await haikuJson(
        [
          system,
          "Write a short letter TO the user (second person: you / your) for a hard day with this item.",
          "Warm and plain. 3–6 short paragraphs. No therapy jargon. No em dashes.",
          "Never invent facts, people, or events. Never minimise what happened.",
          itemSensitive
            ? "Sensitive/carrying-it item: follow CARRYING_CHAT_RULES — do not retell the event; stay with support and steadiness."
            : "",
          CARRYING_CHAT_RULES,
          'JSON {"text":""}',
        ]
          .filter(Boolean)
          .join("\n\n"),
        [
          `Item: "${title}" (${type})`,
          context || "(No extra context — keep the letter short and general to coming through a hard day with this.)",
        ].join("\n\n"),
        900,
      )) as { text?: unknown };
      return json(200, { text: str(parsed.text, 3500) });
    }

    if (action === "hard-day-letter-gentler") {
      const text = str(body.text, 8000);
      const parsed = (await haikuJson(
        [
          system,
          "Find lines that are hard on the writer themselves: name-calling, writing themselves off, or predicting they'll fail.",
          "Only flag those. For each, offer a kinder rewrite that keeps the same meaning, tense, and voice.",
          "Do not add positivity or advice that was not there. Change only the flagged lines.",
          "If nothing is harsh, return an empty lines array.",
          'JSON {"lines":[{"original":"","kinder":""}]}',
        ].join("\n\n"),
        `Letter:\n${text}`,
        900,
      )) as { lines?: unknown };
      const lines = Array.isArray(parsed.lines)
        ? parsed.lines
            .filter((row): row is Record<string, unknown> => !!row && typeof row === "object")
            .map((row) => ({
              original: str(row.original, 600),
              kinder: str(row.kinder, 600),
            }))
            .filter((row) => row.original && row.kinder)
            .slice(0, 12)
        : [];
      return json(200, { lines });
    }

    if (action === "practice-chat") {
      const practiceId = str(body.practiceId, 40);
      const stepIndex = Math.max(0, Math.min(20, Number(body.stepIndex) || 0));
      const stepLabel = str(body.stepLabel, 120);
      const stepCount = Math.max(1, Math.min(20, Number(body.stepCount) || 1));
      const thought = str(body.thought, 800);
      const thoughtRows = str(body.thoughtRows, 1200);
      const journal = str(body.journal, 2000);
      const history = Array.isArray(body.messages)
        ? body.messages
            .filter((row): row is { role?: unknown; text?: unknown } => !!row && typeof row === "object")
            .slice(-16)
            .map((row) => {
              const role = row.role === "user" ? "user" : "assistant";
              return `${role}: ${str(row.text, 1200)}`;
            })
            .join("\n")
        : "";
      const userText = str(body.userText, 2000);
      const isOpening = body.opening === true || !userText;
      const chipOnly = body.chip === true;
      const itemSensitive = body.sensitive === true;
      const { tone, intention } = await loadHealChatPreprompts();

      if (practiceId === "find_thought") {
        const followUpsAsked = Array.isArray(body.messages)
          ? body.messages.filter(
              (row): row is { role?: unknown } =>
                !!row &&
                typeof row === "object" &&
                row.role === "assistant",
            ).length
          : 0;
        const setupKindRaw = str(body.setupKind, 40).toLowerCase();
        const setupKind = SETUP_KIND_PIECES[setupKindRaw]
          ? setupKindRaw
          : "other";
        const isUpdate = body.updateMode === true;
        const requiredKeys = (
          SETUP_KIND_PIECES[setupKind] ?? SETUP_KIND_PIECES.other
        ).filter((k) => !(isUpdate && k === "aWayToFillIt"));
        const priorCard =
          body.priorCard && typeof body.priorCard === "object"
            ? (body.priorCard as Record<string, unknown>)
            : null;
        const priorCovRaw =
          body.priorCoverage && typeof body.priorCoverage === "object"
            ? (body.priorCoverage as Record<string, unknown>)
            : {};
        const priorCoverage: Record<string, boolean> = {};
        for (const key of ALL_COVERAGE_KEYS) {
          priorCoverage[key] = priorCovRaw[key] === true;
        }
        // Legacy fillItResolved → aWayToFillIt strip piece.
        if (
          priorCoverage.fillItResolved === true &&
          priorCoverage.aWayToFillIt !== true
        ) {
          priorCoverage.aWayToFillIt = true;
        }
        const kindAskHints: Record<string, string> = {
          howYouFeel: 'howYouFeel ask: "How do you feel about it now, most days?"',
          whenItHits: 'whenItHits ask: "When does it hit you most?"',
          whatItStops: 'whatItStops ask: "Is it stopping you from doing anything?"',
          whoYouWereThen:
            'whoYouWereThen ask: "Thinking back, who were you then? What was going on for you?"',
          whatItMeant:
            'whatItMeant — SPECIFIC FIRST. Name the concrete thing this item is about (the studio trip, Mexico, the person, the moment) — not the broad category (music, calling, life). Example: regret about cancelling a studio → "**What did that studio trip mean to you, deep down?**" or "**What would saying yes to Mexico have meant for you?**" — NOT "What did making music mean to you?". Optional one-line framing before the question is OK ("Moving on doesn\'t mean forgetting it…"). After they answer the specific question, you MAY ask ONE separate follow-up about the bigger thing only if it adds something (e.g. "**And music itself, what does it mean to you?**") — never in the same message. Do not mark whatItMeant covered until you have finished with this piece (specific answer, and the bigger follow-up if you asked it). Then name 2–4 qualities from BOTH answers into card.qualities / cardOwn.qualities, plus card.whatItMeant. No leading interpretations: never attribute a belief they did not say. ' +
            QUALITIES_NAMING_FOR_PRODUCT +
            ' Where the source was mentioned, it stays in What you said / card.whatItMeant. Only the feeling\'s name drops it.',
          aWayToFillIt:
            'aWayToFillIt (optional; label: "Where you\'re finding these feelings") — ask once: **Has anything since given you even a bit of that feeling?** Pick out things already in their life (e.g. making this app, meditation, travelling). If they name one or more: put each in card.workedFindings with feelings when clear, fillItIdea = first/join, cover aWayToFillIt. If they say no / nothing / skip: cover with extract "skipped", leave workedFindings/fillItIdea empty. Never invent places. Never ask further questions after this piece — go to the confirm card.',
          whatYouMiss: 'whatYouMiss ask: "What do you miss?"',
          whatYouDont: 'whatYouDont ask: "And what don\'t you miss?"',
          whatYouWantToKeep:
            'whatYouWantToKeep ask: "What would you want to keep of them, or of it?"',
          whereBeliefFrom:
            'whereBeliefFrom ask: "Where does that belief come from — who or what taught you this?"',
        };
        const nextGapKey =
          requiredKeys.find((k) => priorCoverage[k] !== true) ?? null;
        const nextGapAsk = nextGapKey
          ? kindAskHints[nextGapKey] ||
            `Ask only for the missing piece: ${nextGapKey}.`
          : null;
        const extraHints = requiredKeys
          .filter((k) => kindAskHints[k])
          .map((k) => kindAskHints[k])
          .join("\n");
        const parsed = await haikuFindThoughtTurn(
          [
            system,
            tone,
            intention,
            isUpdate
              ? "You are helping them update something they're already carrying (Heal › Update / Talk it through)."
              : "You are helping them name something they're carrying (Heal › New).",
            "A Pattern is something that keeps happening, like the same argument, a reaction that keeps catching them, or a habit they fall back into. Examples: keep arguing with my brother; I snap when I'm interrupted; I get defensive about money; I always cancel plans last minute; I spiral after scrolling.",
            "Sensitive content is normal here: break-ups, affairs, sex, money problems, shame. Treat it as ordinary Heal material. Respond plainly. Never stall, deflect, moralise, or refuse because of the topic.",
            HEAL_PAGE_KIND_DECISION,
            "If pageSensitivity is sensitive (sensitive=true): NO checklist strip and NO questions about what happened / how it feels / what it stopped. First reply: believe them; say it wasn't their fault; say they don't have to share more than they want; show support once for their country/situation (do not invent a phone number — the app attaches the card); ask Talk now or Just keep a space as two chips. Item card has only Name, Kind (assault|abuse|loss|illness) and When — all editable. Suggest a plain non-graphic name (e.g. What happened to me). Looks right finishes; the app shows the calmer-page closing line.",
            "If pageSensitivity is unsure: keep sensitive=false, run the normal Moving-on coverage questions, and when done=true set pageSensitivity to unsure (the app asks which page). Never tell them you're unsure.",
            "If pageSensitivity is not_sensitive: normal Moving-on setup; never mention the other page.",
            CARRYING_CHAT_RULES,
            TALK_REACHING_OUT_RULE,
            "This chat always moves toward the confirm card (or the carrying-it keep-a-space card). Every reply either asks for the next missing piece or shows the card. Never open-ended venting.",
            "Never write: \"Say a bit more in your own words\", \"I'm here\", or similar stalling. If an answer is short but usable, take it and move on.",
            "No em dashes in replies. Use a period or comma instead.",
            isUpdate
              ? "Update flow: you already have their earlier answers. Ask what's changed, piece by piece, starting with what they tell themselves about it (e.g. Last time, what you told yourself was \"…\". Is that still how it feels?). Skip pieces they say are unchanged. Keep prior card text for unchanged fields."
              : "Flow: ramble first → ask only for gaps IN STRIP ORDER → draft the thought yourself → show a confirm card.",
            "Chip-only turns: the user only picked a topic label. Reply with one short invitation to tell it in their own words (e.g. \"Tell me what happened, or what keeps happening.\"). Do not ask gap questions yet. done false. card null. Coverage stays as prior.",
            `Setup kind for this item: ${setupKind}. Required coverage keys IN ORDER: ${requiredKeys.join(" → ")}. Only require those keys.`,
            "STRICT ORDER: Always ask the first uncovered required key. Never skip ahead (e.g. do not ask whoYouWereThen or whatItMeant before howYouFeel, whenItHits, and whatItStops are covered). Later pieces stay uncovered until earlier ones are done — even if their answer hints at them.",
            nextGapKey
              ? `RIGHT NOW the only piece to ask about is: ${nextGapKey}. ${nextGapAsk ?? ""} Your bold question must be for this piece only.`
              : "All required pieces are covered — proceed to fill-it (if needed) or the confirm card.",
            "Coverage is CUMULATIVE over the WHOLE conversation (not only the latest message). Once a piece is covered it stays covered. For each piece set covered + a short extract in their words.",
            "Mark covered:true only when you have FINISHED with that piece (user answered, including any clarifying follow-up you needed). Never mark covered when you merely ask, or while a follow-up on that same piece is still open.",
            "Short clarifying follow-ups are OK only on the current open piece (e.g. \"Does that feel true, or more of a stretch?\"). Never ask a question that belongs to an already-covered piece, or to no strip piece at all.",
            "You may note later-piece info they volunteered, but do NOT mark later keys covered:true while an earlier required key is still false, and do NOT ask about those later keys yet.",
            "whatHappened: they described the situation/events (more than a topic chip). Do NOT mark whatHappened covered until you also know roughly when it happened. If they didn't say when, ask **Roughly when was that?** Put the answer in card.roughlyWhen (e.g. \"about three years ago\", \"since January\") and fold a short form into the whatHappened extract / card fields. If they won't say, mark covered without roughlyWhen.",
            "howYouFeel: how they feel about it now.",
            "whenItHits: what sets it off / when it lands.",
            "whatItStops: what it stops them doing.",
            "Pattern setup special case: keep it to three visible steps. For pattern, whatHappened = the present effect in their life now (what keeps showing up), plus roughly how often — never name the item after a suspected cause. whenItHits = what it sets off in them, including the feeling, where they feel it in the body, and what they tell themselves about it. whatItMeant = how they'd like to meet it, returned mainly as 2-4 short qualities in card.qualities.",
            "Pattern naming: card.name is always the present effect (e.g. \"Guarded around women\"), never a cause (e.g. \"All-boys school\"). If they start with a cause (\"I went to an all-boys school\", \"my dad was never around\"), ask what that shows up as now, then name from their answer. If they offer an origin, keep it only in whatHappened / What you told us context — never ask for an origin, never use it as the title. Reflect their framing (\"you think it affected…\"); never state a cause or diagnosis as fact.",
            SLIDER_LABEL_RULES,
            "Pattern slider: prefer custom first-person ends for this pattern (e.g. \"It still runs my day\" / \"I can meet it without shrinking\"). Leave empty only when the default Happening a lot ↔ Hardly happening already fits as concrete feelings.",
            extraHints,
            "Ask only for gaps. Never re-ask a covered piece in any wording.",
            "Never ask them to name \"the thought\". Never put two questions in one message.",
            "One question max, in **bold** on its own line (blank line before the bold question). Brief human reaction OK. Do not restate their words in full.",
            "Once EVERY required strip piece is covered (including optional aWayToFillIt answered or skipped), the next turn MUST be done:true with the confirm card. No further questions after the strip is full.",
            `When all required pieces are covered, or after ${isUpdate ? 6 : 5} assistant follow-ups already in the chat, finish with the card.`,
            "What it meant (regret/loss): only after every earlier required piece is covered. Ask about the SPECIFIC opportunity/person/event first; optional bigger-category follow-up in a later turn only. Qualities are short feeling labels (2–4) drawn from both answers, tidied like card wording — e.g. \"Feeling at home\", \"Following my path\", \"Higher fulfilment\". Never invent qualities they didn't imply. Never put words in their mouth (no \"that's a big belief that you're not meant to…\").",
            QUALITIES_NAMING_FOR_PRODUCT,
            "Qualities naming rules: only newly named or suggested feelings. Never change feelings the user has already confirmed or edited on an existing item (keep prior card.qualities / qualitiesOwn when they already set them). If the user wants to keep a source in the wording, keep it as they wrote it — \"Use my own words\" still overrides tidying. Where the source was mentioned, it stays in What you said / card.whatItMeant; only the feeling's name drops it.",
            "aWayToFillIt is the last strip piece for regret/loss (optional). Skip → covered with extract \"skipped\". When they name places already in their life that give any of the feelings: put each in card.workedFindings (text + feelings when clear), set fillItIdea to the first (or a short join), cover aWayToFillIt. Never invent places. Then immediately the confirm card.",
            "done requires: all required strip pieces covered. For regret/loss/pattern, card.qualities must have 2–4 labels when whatItMeant is covered.",
            "card = TIDIED summary (shown by default): short clean line per field; fix grammar and spelling; drop filler; keep emotional weight — not clinical. Examples: \"At bad times, and most nights, three years on\" → \"Most nights, and on bad days\". \"Money fear is not a good reason to skip a soul decision, especially when I had the money\" → \"Fear about money isn't a reason to give up something that mattered this much, especially when I could afford it\".",
            "Tidy, never harsher: keep the weight of what they said, but never use stronger or harsher words than they did. Example: \"it wasn't what it could have been\" must NOT become \"I wrecked the album\". Soften grammar, don't escalate blame.",
            "card.thought stays first person in their voice (e.g. \"I threw away my calling out of fear.\").",
            "cardOwn = their own words: for each field, the most fitting phrase from the chat, lightly trimmed — not the whole message, not rewritten into tidy prose. For qualitiesOwn, prefer their phrasing of the feeling itself; if they insist on keeping a person/place/activity in the feeling name, keep that in qualitiesOwn.",
            "card / cardOwn fields: name, thought (= what they tell themselves about it in their own words — never restate whatHappened; ask for it when unclear; leave empty if unknown), whenItHits, stopsYouFrom, whereYouFeelIt (empty if unused), plus kind extras when relevant, plus whatItMeant + qualities (regret/loss), plus workedFindings/fillItIdea when they gave places, plus sliderLeft/sliderRight/sliderMids when custom slider ends are set (follow SLIDER rules above).",
            "If kind becomes clearer from their words, set inferredKind to regret|breakup|loss|pattern|self_doubt|worry (or assault|abuse|illness when carrying it). Never other/Anything else — if nothing fits, leave inferredKind empty (kindless).",
            "When done is true, set pageSensitivity and card.sensitive (true only for sensitive). If prior card was sensitive true, keep sensitive true and pageSensitivity sensitive (never downgrade). For carrying-it done cards, qualities may be empty; name/kind/when are enough.",
            "Call the tool every turn. When done is false, card and cardOwn must be null. When done is true, both are required (except the app may still show a Your page step when pageSensitivity is unsure).",
          ]
            .filter(Boolean)
            .join("\n\n"),
          [
            journal ? `Journal snippets:\n${journal}` : "",
            priorCard
              ? `Prior card (keep unchanged fields unless they revise them):\n${JSON.stringify(priorCard)}`
              : "",
            history ? `Full conversation so far:\n${history}` : "",
            `Prior coverage (must stay true if already true): ${JSON.stringify(priorCoverage)}`,
            nextGapKey
              ? `Next required gap (ask this only): ${nextGapKey}`
              : "No required gaps left.",
            `Assistant follow-ups so far: ${followUpsAsked}`,
            chipOnly
              ? `User tapped topic chip only:\n${userText}\nInvite them to ramble. No gap questions.`
              : isOpening && !userText
                ? isUpdate
                  ? "Open Update: briefly note you're reopening setup, then ask if what they tell themselves about it is still how it feels (quote the prior thought)."
                : "Open with one short invitation to say what happened, or what keeps happening, in their own words."
                : `User just said:\n${userText}`,
          ]
            .filter(Boolean)
            .join("\n\n"),
        );
        const parseQualities = (raw: unknown): string[] => {
          if (!Array.isArray(raw)) return [];
          return raw
            .filter((q): q is string => typeof q === "string")
            .map((q) => q.trim().slice(0, 80))
            .filter(Boolean)
            .slice(0, 4);
        };
        const parseCard = (raw: unknown) => {
          if (!raw || typeof raw !== "object") return null;
          const o = raw as Record<string, unknown>;
          return {
            name: str(o.name, 120),
            thought: str(o.thought, 400),
            whenItHits: str(o.whenItHits, 400),
            stopsYouFrom: str(o.stopsYouFrom, 400),
            whereYouFeelIt: str(o.whereYouFeelIt, 400),
            whoYouWereThen: str(o.whoYouWereThen, 400),
            whatYouDidntKnow: str(o.whatYouDidntKnow, 400),
            whatYouMiss: str(o.whatYouMiss, 400),
            whatYouDont: str(o.whatYouDont, 400),
            whatYouWantToKeep: str(o.whatYouWantToKeep, 400),
            whereBeliefFrom: str(o.whereBeliefFrom, 400),
            whatItMeant: str(o.whatItMeant, 400),
            qualities: parseQualities(o.qualities),
            fillItIdea: str(o.fillItIdea, 400),
            workedFindings: Array.isArray(o.workedFindings)
              ? o.workedFindings
                  .filter(
                    (row): row is Record<string, unknown> =>
                      !!row && typeof row === "object",
                  )
                  .map((row) => ({
                    text: str(row.text, 200),
                    feelings: Array.isArray(row.feelings)
                      ? row.feelings
                          .filter((f): f is string => typeof f === "string")
                          .map((f) => f.trim().slice(0, 80))
                          .filter(Boolean)
                          .slice(0, 6)
                      : [],
                  }))
                  .filter((row) => row.text)
                  .slice(0, 8)
              : [],
            roughlyWhen: str(o.roughlyWhen, 120),
            sliderLeft: str(o.sliderLeft, 80),
            sliderRight: str(o.sliderRight, 80),
            sliderMids: Array.isArray(o.sliderMids)
              ? o.sliderMids
                  .filter((x): x is string => typeof x === "string")
                  .map((x) => x.trim().slice(0, 80))
                  .filter(Boolean)
                  .slice(0, 3)
              : [],
            sensitive: o.sensitive === true,
            carryingKind: str(o.carryingKind, 40),
          };
        };
        const card = parseCard(parsed.card);
        const cardOwn =
          parseCard((parsed as { cardOwn?: unknown }).cardOwn) ??
          (card ? { ...card } : null);
        const covRaw =
          parsed.coverage && typeof parsed.coverage === "object"
            ? (parsed.coverage as Record<string, unknown>)
            : {};
        const pieces: Record<string, { covered: boolean; extract: string }> = {};
        const coverage: Record<string, boolean> = {};
        for (const key of ALL_COVERAGE_KEYS) {
          pieces[key] = coveragePiece(covRaw[key], priorCoverage[key] === true);
          coverage[key] = pieces[key]!.covered;
        }
        // Keep strip order: don't mark a later required piece covered while an
        // earlier required piece is still open (stops random jump-ahead lighting).
        {
          let blocked = false;
          for (const key of requiredKeys) {
            if (blocked) {
              coverage[key] = priorCoverage[key] === true;
              if (pieces[key] && !coverage[key]) {
                pieces[key] = { covered: false, extract: "" };
              }
              continue;
            }
            if (!coverage[key]) blocked = true;
          }
        }
        if (card?.thought) {
          for (const key of requiredKeys) {
            if (key === "aWayToFillIt") {
              const idea = str(
                (card as { fillItIdea?: unknown }).fillItIdea,
                400,
              );
              if (idea || coverage.aWayToFillIt === true) {
                coverage.aWayToFillIt = true;
                if (pieces.aWayToFillIt) {
                  pieces.aWayToFillIt = {
                    covered: true,
                    extract:
                      pieces.aWayToFillIt.extract ||
                      idea ||
                      "skipped",
                  };
                }
              }
              continue;
            }
            coverage[key] = true;
            if (pieces[key]) pieces[key]!.covered = true;
          }
        }
        const allCovered = requiredKeys.every((k) => coverage[k] === true);
        const inferredRaw = str(
          (parsed as { inferredKind?: unknown }).inferredKind,
          40,
        ).toLowerCase();
        const inferredKind = SETUP_KIND_PIECES[inferredRaw]
          ? inferredRaw
          : null;
        const effectiveKind = inferredKind || setupKind;
        // Keep fillItResolved in sync with the strip piece for older clients.
        if (coverage.aWayToFillIt === true) {
          coverage.fillItResolved = true;
          coverage.fillItAsked = true;
          if (pieces.aWayToFillIt) {
            const extract = pieces.aWayToFillIt.extract.trim().toLowerCase();
            if (
              !extract &&
              !str((card as { fillItIdea?: unknown } | null)?.fillItIdea, 40)
            ) {
              pieces.aWayToFillIt = {
                covered: true,
                extract: "skipped",
              };
            }
          }
        } else if (coverage.fillItResolved === true) {
          coverage.aWayToFillIt = true;
          if (pieces.aWayToFillIt) pieces.aWayToFillIt.covered = true;
        }
        const pageSensitivityRaw = str(
          (parsed as { pageSensitivity?: unknown }).pageSensitivity,
          40,
        ).toLowerCase();
        let pageSensitivity: "sensitive" | "not_sensitive" | "unsure" =
          pageSensitivityRaw === "sensitive" ||
          pageSensitivityRaw === "not_sensitive" ||
          pageSensitivityRaw === "unsure"
            ? pageSensitivityRaw
            : parsed.sensitive === true
              ? "sensitive"
              : "not_sensitive";
        // Never downgrade a prior sensitive card.
        if (priorCard?.sensitive === true) {
          pageSensitivity = "sensitive";
        }
        const turnSensitive = pageSensitivity === "sensitive";
        const carryingKindRaw = str(
          (parsed as { carryingKind?: unknown }).carryingKind ??
            (card as { carryingKind?: unknown } | null)?.carryingKind,
          40,
        ).toLowerCase();
        const carryingKind =
          carryingKindRaw === "assault" ||
          carryingKindRaw === "abuse" ||
          carryingKindRaw === "loss" ||
          carryingKindRaw === "illness"
            ? carryingKindRaw
            : "";
        if (card) {
          (card as { sensitive?: boolean }).sensitive = turnSensitive;
          if (turnSensitive && carryingKind) {
            (card as { carryingKind?: string }).carryingKind = carryingKind;
          }
        }
        if (cardOwn) {
          (cardOwn as { sensitive?: boolean }).sensitive = turnSensitive;
          if (turnSensitive && carryingKind) {
            (cardOwn as { carryingKind?: string }).carryingKind = carryingKind;
          }
        }
        const isSensitiveCard = turnSensitive;
        const needsQualities =
          !isSensitiveCard &&
          requiredKeys.includes("whatItMeant") &&
          coverage.whatItMeant === true;
        const qualitiesOk =
          !needsQualities || (card?.qualities?.length ?? 0) >= 2;
        // Strip complete → card. Carrying-it: name (+ optional when) is enough.
        const done = isSensitiveCard
          ? parsed.done === true && !!card?.name
          : parsed.done === true &&
            !!card?.thought &&
            allCovered &&
            qualitiesOk;
        const reply = str(parsed.reply, 1200).replace(/\u2014/g, ",");
        if (!reply) {
          throw new Error("Find-thought reply was empty");
        }
        return json(200, {
          reply,
          done,
          resultText: card?.thought || card?.name || "",
          advance: false,
          card: done ? card : null,
          cardOwn: done ? cardOwn : null,
          coverage: isSensitiveCard
            ? {
                whatHappened: true,
                howYouFeel: true,
                whenItHits: true,
                whatItStops: true,
              }
            : coverage,
          coverageDetail: pieces,
          inferredKind,
          sensitive: turnSensitive,
          pageSensitivity,
          carryingKind: turnSensitive ? carryingKind : "",
        });
      }

      const practiceHints: Record<string, string> = {
        question_thought:
          "Guide Inquiry into the thought in four steps. Never state the thought as fact — say \"you said it feels…\". End step 4 by reflecting their turned-around statement in their words.",
        friend:
          "Default three steps: (1) Their story — help them picture a close friend carrying this, using only details they gave; (2) What they'd tell them; (3) Read it back. If the item is sensitive/carrying-it: skip Their story entirely — only What they'd tell them, then Read it back, so they never retell what happened. Chat only asks questions, never prescribes, never invents details. End with resultText = what they'd tell the friend, in their words. " +
          CARRYING_CHAT_RULES,
        unsent_letter:
          "Legacy chat path — prefer the writing UI. If used: private letter only; do not send or advise contact.",
        let_it_go:
          "Legacy chat path — prefer the No/Maybe/Yes UI. Keep replies under 40 words.",
        then_and_now:
          "Then and now (for regrets). Three steps: (1) Who you were — skip if already known from setup; (2) What you believed / didn't know yet; (3) What you'd say. Chat only asks questions, never prescribes, never invents details. End with resultText = what they'd say to themselves back then.",
      };
      const hint = practiceHints[practiceId] || "Guide a short reflective chat in plain words.";
      const parsed = (await haikuJson(
        [
          system,
          tone,
          intention,
          HEAL_PAGE_KIND_DECISION,
          CARRYING_CHAT_RULES,
          hint,
          "Never use therapy jargon. Answers stay in the user's words.",
          "Never state their thought as fact.",
          "Chat only asks questions — never prescribe what they should do or feel.",
          "Never invent details the user did not give.",
          "Reply with one short message only (2–4 sentences).",
          "When the practice is complete, set done true and put the final user-owned result in resultText.",
          'JSON {"reply":"","done":false,"resultText":"","advance":false}',
          "advance true when the user's last answer clearly finishes the current step so the UI can move to the next.",
          "When advance is true, end your reply with the next step's question (one question only). Do not ask the same question twice.",
        ]
          .filter(Boolean)
          .join("\n\n"),
        [
          `Practice: ${practiceId}`,
          `Item: "${title}" (${str(body.type, 40) || "other"})`,
          `Step ${stepIndex + 1} of ${stepCount}: ${stepLabel || "(n/a)"}`,
          itemSensitive
            ? "Sensitive/carrying-it item: yes — follow CARRYING_CHAT_RULES; for friend skip Their story."
            : "Sensitive/carrying-it item: no",
          thought ? `Thought: ${thought}` : "Thought: (not yet)",
          thoughtRows ? `Rows:\n${thoughtRows}` : "",
          journal ? `Journal snippets:\n${journal}` : "",
          history ? `Chat so far:\n${history}` : "",
          isOpening
            ? practiceId === "friend"
              ? [
                  "OPENING TURN for If a friend were carrying this.",
                  "Write one short warm question (2–3 sentences max) that is specific to THIS item — weave in the title and thought (and rows/journal if useful). Never invent facts.",
                  itemSensitive ||
                  (stepLabel || "").toLowerCase().includes("tell")
                    ? `Step is "${stepLabel || "What you'd tell them"}": ask what they would want a close friend to hear if that friend were carrying this same thing. Name the item in ordinary words (e.g. the title), not clinical labels.`
                    : (stepLabel || "").toLowerCase().includes("read")
                      ? `Step is "Read it back": briefly mirror what they'd tell the friend (from chat so far), then ask if that sounds right.`
                      : `Step is "${stepLabel || "Their story"}": invite them to picture a close friend in this same spot (grounded in the item title/thought). Ask how they'd notice that friend was struggling — one question only.`,
                  "No preamble about being an AI. No therapy jargon. No em dashes.",
                ].join(" ")
              : "Open this step with one warm question grounded in the item. No preamble about being an AI."
            : `User just said:\n${userText}`,
        ]
          .filter(Boolean)
          .join("\n\n"),
        700,
      )) as {
        reply?: unknown;
        done?: unknown;
        resultText?: unknown;
        advance?: unknown;
      };
      return json(200, {
        reply: str(parsed.reply, 1200),
        done: parsed.done === true,
        resultText: str(parsed.resultText, 2000),
        advance: parsed.advance === true,
        card: null,
      });
    }

    if (action === "suggest-next-steps") {
      const thought = str(body.thought, 400);
      const stopsYouFrom = str(body.stopsYouFrom, 400);
      const whenItHits = str(body.whenItHits, 400);
      const { tone, intention } = await loadHealChatPreprompts();
      const parsed = (await haikuJson(
        [
          system,
          tone,
          intention,
          "Suggest 3 or 4 small real-world next steps for this Heal item.",
          "Ground them in what it stops them doing. Easiest first. Concrete, doable within a week. Everyday words.",
          "Sensitive topics (break-ups, sex, money, shame) are normal — respond plainly.",
          "No therapy jargon. No vague goals like \"practise self-care\".",
          "Each step has tidy (short clean line, grammar fixed) and own (closer to their phrasing, lightly trimmed).",
          'JSON {"steps":[{"tidy":"","own":""}]}',
        ]
          .filter(Boolean)
          .join("\n\n"),
        [
          `Item: ${title}`,
          thought ? `Thought: ${thought}` : "",
          stopsYouFrom ? `Stops them from: ${stopsYouFrom}` : "",
          whenItHits ? `When it hits: ${whenItHits}` : "",
        ]
          .filter(Boolean)
          .join("\n"),
        700,
      )) as { steps?: unknown };
      const steps: Array<{ tidy: string; own: string }> = [];
      if (Array.isArray(parsed.steps)) {
        for (const row of parsed.steps.slice(0, 4)) {
          if (typeof row === "string" && row.trim()) {
            const t = row.trim();
            steps.push({ tidy: t, own: t });
            continue;
          }
          if (!row || typeof row !== "object") continue;
          const o = row as Record<string, unknown>;
          const tidy = str(o.tidy ?? o.text, 200);
          const own = str(o.own, 200) || tidy;
          if (tidy) steps.push({ tidy, own });
        }
      }
      return json(200, {
        steps: steps.map((s) => s.tidy),
        stepsWording: steps,
      });
    }

    if (action === "match-obstacle") {
      const obstacle = str(body.obstacle, 200);
      const items = Array.isArray(body.items) ? body.items.slice(0, 20) : [];
      const brief = items
        .map((row) => {
          if (!row || typeof row !== "object") return "";
          const item = row as { id?: unknown; title?: unknown; bad?: unknown; description?: unknown };
          const id = typeof item.id === "string" ? item.id : "";
          if (!id) return "";
          return `${id} | ${str(item.title, 120)} | ${str(item.bad, 240)} | ${str(item.description, 240)}`;
        })
        .filter(Boolean)
        .join("\n");
      const parsed = (await haikuJson(
        [
          system,
          "Pick the one existing item that is the closest home for this obstacle.",
          "Judge by the item name, the bad-day line, and the description.",
          "Return that item's id. If none are close, still pick the least distant.",
          '{"itemId":""}',
        ].join(" "),
        `Obstacle: ${obstacle}\n\nItems:\n${brief}`,
        80,
      )) as { itemId?: unknown };
      return json(200, { itemId: str(parsed.itemId, 80) });
    }

    return json(400, { error: "Unknown action" });
  } catch (err) {
    const message = err instanceof Error ? err.message : "Heal AI failed";
    return json(502, { error: message });
  }
}

/** guest-source@ writes are mirrored to guest@ (async, never blocks). */
export const handler = withGuestSourceMirror(handlerImpl, {
  surface: "heal-ai",
});
