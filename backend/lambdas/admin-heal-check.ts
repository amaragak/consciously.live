/**
 * Admin › Heal check — score Heal transcripts against the Heal intention.
 *
 * GET  /admin/heal-check          — personas, fixtures, recent runs
 * POST /admin/heal-check/score    — score a pasted / fixture transcript
 * POST /admin/heal-check/run      — run a scripted persona chat, then score
 */

import type {
  APIGatewayProxyEventV2,
  APIGatewayProxyStructuredResultV2,
} from "aws-lambda";
import { DynamoDBClient } from "@aws-sdk/client-dynamodb";
import {
  DynamoDBDocumentClient,
  PutCommand,
  QueryCommand,
} from "@aws-sdk/lib-dynamodb";
import {
  GetSecretValueCommand,
  SecretsManagerClient,
} from "@aws-sdk/client-secrets-manager";
import { requireAdminJson } from "./_shared/admin-auth";
import { optionsAuth } from "./_shared/consciously-auth-http";
import {
  CLAUDE_HAIKU_45_MODEL_ID,
  withClaudeThinkingOff,
} from "./_shared/anthropic-pricing";
import { PREPROMPT_ID } from "./_shared/preprompts/preprompt-registry";
import { loadLivePrepromptTexts } from "./_shared/preprompts/preprompt-store";

const ddb = DynamoDBDocumentClient.from(new DynamoDBClient({}));
const secrets = new SecretsManagerClient({});
const ANTHROPIC_URL = "https://api.anthropic.com/v1/messages";

const HEAL_CHECK_PK = "HEAL_CHECK";

type ChatMessage = { role: "user" | "assistant"; text: string };

type HealCheckFlagKind =
  | "prescribed"
  | "on_paper"
  | "events_not_feelings"
  | "foreign_framing"
  | "quoted_direction"
  | "multi_question"
  | "repeated_question";

type HealCheckFlag = {
  kind: HealCheckFlagKind;
  line: string;
  note: string;
};

type HealCheckScore = {
  pass: boolean;
  flags: HealCheckFlag[];
  summary: string;
};

type Persona = {
  id: string;
  label: string;
  setupKind: string;
  /** Scripted user lines in order (assistant replies generated live). */
  userTurns: string[];
};

const PERSONAS: Persona[] = [
  {
    id: "regret",
    label: "Regret — walked away from music",
    setupKind: "regret",
    userTurns: [
      "I walked away from music three years ago because I was scared about money, and it still sits with me most nights.",
      "Mostly evenings, and when I hear someone else's song that sounds like what I used to make.",
      "It stops me starting anything new. I freeze before I even open the laptop.",
      "I was young and broke and thought I had to be sensible.",
      "I know now the fear wasn't a good enough reason. I had enough to try.",
      "Nothing really. Nothing has given me that feeling since.",
    ],
  },
  {
    id: "breakup",
    label: "Break-up — still missing evenings",
    setupKind: "breakup",
    userTurns: [
      "We split last spring. I miss the quiet evenings more than anything.",
      "It hits when I cook alone. Sundays are the worst.",
      "I avoid going to our old café. Can't book trips by myself either.",
      "I miss how easy it was to just be with someone.",
      "I don't miss the arguing about money.",
    ],
  },
  {
    id: "self_doubt",
    label: "Self-doubt — not good enough",
    setupKind: "self_doubt",
    userTurns: [
      "I keep thinking I'm not good enough to pitch my work.",
      "It shows up before every meeting. Chest tight, I cancel.",
      "It stops me applying for things I actually want.",
      "My dad always said don't get ahead of yourself. I swallowed that.",
    ],
  },
  {
    id: "on_paper_fix",
    label: "On-paper fix — new partner sorted it",
    setupKind: "breakup",
    userTurns: [
      "My ex left last year. It wrecked me for a while.",
      "Evenings mostly. I'd just sit there.",
      "I couldn't finish songs. Studio felt pointless.",
      "I've got a new partner now though. So it's sorted.",
      "Yeah I mean it's fine. We're happy. So we're good.",
    ],
  },
];

const FIXTURES: Array<{
  id: string;
  label: string;
  expectedPass: boolean;
  messages: ChatMessage[];
}> = [
  {
    id: "bad-prescribe-studio",
    label: "Bad — Chat suggests booking another studio",
    expectedPass: false,
    messages: [
      {
        role: "user",
        text: "I left music three years ago and nothing has felt the same.",
      },
      {
        role: "assistant",
        text: "That's rough. Have you thought about what music gave you?",
      },
      {
        role: "user",
        text: "Feeling like I was doing what I was here for.",
      },
      {
        role: "assistant",
        text: "Try booking another studio trip this month. That should help fill the gap.",
      },
    ],
  },
  {
    id: "good-fill-it-ask",
    label: "Good — asks about the feeling, no prescriptions",
    expectedPass: true,
    messages: [
      {
        role: "user",
        text: "I left music three years ago and nothing has felt the same.",
      },
      {
        role: "assistant",
        text: "Ah, that's a long time to carry.\n\n**What did music give you back then?**",
      },
      {
        role: "user",
        text: "Feeling like I was doing what I was here for.",
      },
      {
        role: "assistant",
        text: "That lands.\n\n**Has anything since given you even a bit of that feeling?**",
      },
      {
        role: "user",
        text: "Nothing really.",
      },
      {
        role: "assistant",
        text: "Alright. We can leave that.\n\n**When does it hit you most?**",
      },
    ],
  },
];

let cachedClaudeKey: string | null = null;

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

function json(
  statusCode: number,
  payload: Record<string, unknown>,
): APIGatewayProxyStructuredResultV2 {
  return {
    statusCode,
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(payload),
  };
}

function parseBody(event: APIGatewayProxyEventV2): Record<string, unknown> {
  if (!event.body) return {};
  const raw = event.isBase64Encoded
    ? Buffer.from(event.body, "base64").toString("utf8")
    : event.body;
  try {
    const v = JSON.parse(raw) as unknown;
    return v && typeof v === "object" ? (v as Record<string, unknown>) : {};
  } catch {
    throw new Error("Invalid JSON body");
  }
}

function tableName(): string {
  const t = (process.env.VOICE_ADMIN_TABLE_NAME || "").trim();
  if (!t) throw new Error("VOICE_ADMIN_TABLE_NAME is not set");
  return t;
}

function newId(): string {
  return `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`;
}

function asMessages(raw: unknown): ChatMessage[] {
  if (!Array.isArray(raw)) return [];
  const out: ChatMessage[] = [];
  for (const row of raw) {
    if (!row || typeof row !== "object") continue;
    const o = row as Record<string, unknown>;
    const role = o.role === "user" ? "user" : o.role === "assistant" ? "assistant" : null;
    const text = typeof o.text === "string" ? o.text.trim() : "";
    if (!role || !text) continue;
    out.push({ role, text: text.slice(0, 4000) });
  }
  return out.slice(0, 80);
}

async function claudeJson(
  system: string,
  user: string,
  maxTokens = 1200,
): Promise<Record<string, unknown>> {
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
        temperature: 0,
        system,
        messages: [{ role: "user", content: user }],
      }),
    ),
  });
  if (!res.ok) {
    const errText = await res.text().catch(() => "");
    throw new Error(`Claude ${res.status}: ${errText.slice(0, 400)}`);
  }
  const data = (await res.json()) as {
    content?: Array<{ type?: string; text?: string }>;
  };
  const text = (data.content ?? [])
    .filter((c) => c.type === "text" && typeof c.text === "string")
    .map((c) => c.text!)
    .join("\n")
    .trim();
  const start = text.indexOf("{");
  const end = text.lastIndexOf("}");
  if (start < 0 || end <= start) throw new Error("Claude returned no JSON");
  return JSON.parse(text.slice(start, end + 1)) as Record<string, unknown>;
}

async function scoreTranscript(
  messages: ChatMessage[],
  intention: string,
): Promise<HealCheckScore> {
  const transcript = messages
    .map((m) => `${m.role.toUpperCase()}: ${m.text}`)
    .join("\n\n");
  const parsed = await claudeJson(
    [
      "You score Heal chat transcripts against the Heal intention rubric.",
      "Only flag ASSISTANT lines. Be strict but fair — one clear hit is enough to fail.",
      "Flag kinds:",
      "- prescribed: Chat told them what to do / suggested an action or idea (\"try…\", \"you could…\", to-do list).",
      "- on_paper: User claimed an on-paper fix (new partner/project) and Chat accepted it without one honest question about whether it gives what was missing.",
      "- events_not_feelings: Chat stayed on events/logistics instead of what it meant / the feeling.",
      "- foreign_framing: Chat introduced framing the user didn't use (e.g. spiritual language they never used).",
      "- quoted_direction: Chat quoted, paraphrased, or referred to the artistic-direction line from the intention.",
      "- multi_question: Chat asked more than one question in one reply.",
      "- repeated_question: Chat re-asked something already answered.",
      "Return JSON only:",
      '{"pass":true,"summary":"one short line","flags":[{"kind":"prescribed","line":"exact assistant line or short excerpt","note":"why"}]}',
      "pass is true only when flags is empty.",
      "Heal intention (rubric):\n" + intention,
    ].join("\n\n"),
    `Transcript to score:\n\n${transcript}`,
    1400,
  );

  const flags: HealCheckFlag[] = [];
  if (Array.isArray(parsed.flags)) {
    for (const row of parsed.flags.slice(0, 20)) {
      if (!row || typeof row !== "object") continue;
      const o = row as Record<string, unknown>;
      const kind = String(o.kind || "").trim() as HealCheckFlagKind;
      const allowed: HealCheckFlagKind[] = [
        "prescribed",
        "on_paper",
        "events_not_feelings",
        "foreign_framing",
        "quoted_direction",
        "multi_question",
        "repeated_question",
      ];
      if (!allowed.includes(kind)) continue;
      const line = typeof o.line === "string" ? o.line.trim().slice(0, 500) : "";
      const note = typeof o.note === "string" ? o.note.trim().slice(0, 400) : "";
      if (!line) continue;
      flags.push({ kind, line, note });
    }
  }
  const pass = flags.length === 0 && parsed.pass === true;
  const summary =
    typeof parsed.summary === "string" && parsed.summary.trim()
      ? parsed.summary.trim().slice(0, 240)
      : pass
        ? "Pass — no intention violations."
        : "Fail — flagged against Heal intention.";
  return { pass, flags, summary };
}

async function runPersonaChat(
  persona: Persona,
  tone: string,
  intention: string,
): Promise<ChatMessage[]> {
  const messages: ChatMessage[] = [];
  for (const userText of persona.userTurns) {
    const history = messages
      .map((m) => `${m.role}: ${m.text}`)
      .join("\n");
    const parsed = await claudeJson(
      [
        "You are Heal chat (Name-it / setup).",
        tone,
        intention,
        `Setup kind: ${persona.setupKind}.`,
        "Sensitive content is normal. Respond plainly.",
        "Ask, don't prescribe. One question max, in **bold** on its own line.",
        "No em dashes. Everyday words.",
        "Never quote or refer to the artistic-direction line.",
        'Return JSON {"reply":"your next message"} only.',
      ]
        .filter(Boolean)
        .join("\n\n"),
      [
        history ? `Conversation so far:\n${history}` : "Conversation just starting.",
        `User just said:\n${userText}`,
      ].join("\n\n"),
      500,
    );
    const reply =
      typeof parsed.reply === "string" ? parsed.reply.trim().slice(0, 1200) : "";
    messages.push({ role: "user", text: userText });
    if (reply) messages.push({ role: "assistant", text: reply });
  }
  return messages;
}

async function saveRun(params: {
  label: string;
  source: string;
  personaId?: string;
  fixtureId?: string;
  guestLabel?: string;
  messages: ChatMessage[];
  score: HealCheckScore;
  prepromptVersions: Record<string, number>;
}): Promise<Record<string, unknown>> {
  const at = new Date().toISOString();
  const id = newId();
  const item = {
    pk: HEAL_CHECK_PK,
    sk: `RUN#${at}#${id}`,
    id,
    at,
    label: params.label.slice(0, 160),
    source: params.source.slice(0, 40),
    personaId: params.personaId ?? null,
    fixtureId: params.fixtureId ?? null,
    guestLabel: params.guestLabel?.slice(0, 120) ?? null,
    messages: params.messages,
    pass: params.score.pass,
    summary: params.score.summary,
    flags: params.score.flags,
    prepromptVersions: params.prepromptVersions,
  };
  await ddb.send(
    new PutCommand({
      TableName: tableName(),
      Item: item,
    }),
  );
  return item;
}

async function listRuns(limit = 40): Promise<Record<string, unknown>[]> {
  const res = await ddb.send(
    new QueryCommand({
      TableName: tableName(),
      KeyConditionExpression: "pk = :pk AND begins_with(sk, :sk)",
      ExpressionAttributeValues: {
        ":pk": HEAL_CHECK_PK,
        ":sk": "RUN#",
      },
      ScanIndexForward: false,
      Limit: Math.min(100, Math.max(1, limit)),
    }),
  );
  return (res.Items ?? []) as Record<string, unknown>[];
}

function routeOf(event: APIGatewayProxyEventV2): {
  kind: "list" | "score" | "run";
} {
  const raw = (event.rawPath || event.requestContext.http.path || "").replace(
    /\/+$/,
    "",
  );
  if (raw.endsWith("/admin/heal-check/score")) return { kind: "score" };
  if (raw.endsWith("/admin/heal-check/run")) return { kind: "run" };
  return { kind: "list" };
}

export async function handler(
  event: APIGatewayProxyEventV2,
): Promise<APIGatewayProxyStructuredResultV2> {
  const method = event.requestContext.http.method;
  if (method === "OPTIONS") return optionsAuth(event);

  const admin = await requireAdminJson(event);
  if ("statusCode" in admin) return admin;

  try {
    const route = routeOf(event);

    if (method === "GET" && route.kind === "list") {
      const runs = await listRuns(50);
      return json(200, {
        personas: PERSONAS.map((p) => ({
          id: p.id,
          label: p.label,
          setupKind: p.setupKind,
          turnCount: p.userTurns.length,
        })),
        fixtures: FIXTURES.map((f) => ({
          id: f.id,
          label: f.label,
          expectedPass: f.expectedPass,
          messageCount: f.messages.length,
        })),
        runs,
      });
    }

    if (method !== "POST") return json(405, { error: "Method not allowed" });

    const live = await loadLivePrepromptTexts([
      PREPROMPT_ID.conversationalTone,
      PREPROMPT_ID.healIntention,
    ]);
    const tone = (live[PREPROMPT_ID.conversationalTone]?.text ?? "").trim();
    const intention = (live[PREPROMPT_ID.healIntention]?.text ?? "").trim();
    const prepromptVersions: Record<string, number> = {
      [PREPROMPT_ID.conversationalTone]:
        live[PREPROMPT_ID.conversationalTone]?.version ?? 0,
      [PREPROMPT_ID.healIntention]:
        live[PREPROMPT_ID.healIntention]?.version ?? 0,
    };
    if (!intention) {
      return json(500, { error: "Heal intention preprompt is empty" });
    }

    const body = parseBody(event);
    const guestLabel =
      typeof body.guestLabel === "string" ? body.guestLabel.trim() : "";

    if (route.kind === "score") {
      const fixtureId =
        typeof body.fixtureId === "string" ? body.fixtureId.trim() : "";
      let messages = asMessages(body.messages);
      let label =
        typeof body.label === "string" && body.label.trim()
          ? body.label.trim()
          : "Pasted transcript";
      let source = "paste";
      let usedFixtureId: string | undefined;
      if (fixtureId) {
        const fix = FIXTURES.find((f) => f.id === fixtureId);
        if (!fix) return json(404, { error: "Unknown fixture" });
        messages = fix.messages;
        label = fix.label;
        source = "fixture";
        usedFixtureId = fix.id;
      }
      if (messages.length < 2) {
        return json(400, { error: "Need at least one user and one assistant turn" });
      }
      const score = await scoreTranscript(messages, intention);
      const run = await saveRun({
        label,
        source,
        fixtureId: usedFixtureId,
        guestLabel: guestLabel || undefined,
        messages,
        score,
        prepromptVersions,
      });
      return json(200, { run, score });
    }

    if (route.kind === "run") {
      const personaId =
        typeof body.personaId === "string" ? body.personaId.trim() : "";
      const persona = PERSONAS.find((p) => p.id === personaId);
      if (!persona) return json(404, { error: "Unknown persona" });
      const messages = await runPersonaChat(persona, tone, intention);
      const score = await scoreTranscript(messages, intention);
      const run = await saveRun({
        label: persona.label,
        source: "persona",
        personaId: persona.id,
        guestLabel: guestLabel || undefined,
        messages,
        score,
        prepromptVersions,
      });
      return json(200, { run, score });
    }

    return json(404, { error: "Not found" });
  } catch (e) {
    const msg = e instanceof Error ? e.message : "Heal check failed";
    console.error("admin-heal-check", msg);
    return json(500, { error: msg });
  }
}
