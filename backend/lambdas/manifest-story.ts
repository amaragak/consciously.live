/**
 * Manifesto Story LLM:
 * POST /manifest/story/raise  — find safe phrasing + suggestions
 * POST /manifest/story/compose — first person → third person by name
 * POST /manifest/story/intake  — chat turn: coverage + next question
 * POST /manifest/story/intake-write — chat notes → third-person story
 *   (with `inputBlocks`: Input blocks → Narration sections by core topic + block→section mapping)
 * POST /manifest/story/topics — by-topic Input: file / positive / audacious / prepare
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
import {
  fillPrepromptPlaceholders,
  PREPROMPT_ID,
} from "./_shared/preprompts/preprompt-registry";
import { loadLivePrepromptText } from "./_shared/preprompts/preprompt-store";
import { withGuestSourceMirror } from "./_shared/guest-source-mirror-hook";

const secrets = new SecretsManagerClient({});
const ANTHROPIC_URL = "https://api.anthropic.com/v1/messages";
const MAX_DRAFT = 14000;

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

type ClaudeSystem =
  | string
  | Array<{
      type: "text";
      text: string;
      cache_control?: { type: "ephemeral" };
    }>;

async function haikuJson(
  system: ClaudeSystem,
  user: string,
  maxTokens = 4096,
): Promise<unknown> {
  const apiKey = await getClaudeApiKey();
  // Haiku 5.5 defaults to adaptive thinking (slow + can exhaust max_tokens
  // before any text). Disable thinking for these short JSON transforms.
  const res = await fetch(ANTHROPIC_URL, {
    method: "POST",
    headers: {
      "content-type": "application/json",
      "x-api-key": apiKey,
      "anthropic-version": "2023-06-01",
    },
    body: JSON.stringify(withClaudeThinkingOff({
      model: CLAUDE_HAIKU_45_MODEL_ID,
      max_tokens: maxTokens,
      temperature: 0.4,
      thinking: { type: "disabled" },
      output_config: { effort: "low" },
      system,
      messages: [{ role: "user", content: user }],
    })),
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
    .map((c) => c.text!)
    .join("\n");
  if (!text.trim()) {
    throw new Error("Claude returned no text (thinking-only response)");
  }
  return extractJsonObject(text);
}

function plainDraft(raw: string): string {
  return raw
    .replace(/\u00a7BREAK\u00a7/g, "\n\n")
    .replace(/§BREAK§/g, "\n\n")
    // Editor-only prompt labels — never send to the model.
    .replace(/§L§[^§\n]*§[01]§[^§\n]*§\n?/g, "")
    .trim()
    .slice(0, MAX_DRAFT);
}

/** Answers under [Prompt: …] so Raise stays true to each cue. */
function raiseModelDraft(raw: string, raiseContextRaw: unknown): string {
  if (typeof raiseContextRaw === "string" && raiseContextRaw.trim()) {
    return raiseContextRaw.trim().slice(0, MAX_DRAFT);
  }
  // Decode §L§ labels in place when the client sends the full editor draft.
  const lines = raw
    .replace(/\u00a7BREAK\u00a7/g, "\n\n")
    .replace(/§BREAK§/g, "\n\n")
    .split("\n");
  const out: string[] = [];
  for (const line of lines) {
    const m = /^§L§([^§]*)§[01]§([^§]*)§$/.exec(line.trim());
    if (m) {
      let promptText = "";
      try {
        promptText = decodeURIComponent(m[2] ?? "");
      } catch {
        promptText = m[2] ?? "";
      }
      if (promptText.trim()) out.push(`[Prompt: ${promptText.trim()}]`);
      continue;
    }
    out.push(line);
  }
  return out.join("\n").trim().slice(0, MAX_DRAFT) || plainDraft(raw);
}

function resolveOffsets(
  draft: string,
  quote: string,
  deletion = false,
): { start: number; end: number } | null {
  // Prefer exact match so leading whitespace in deletion quotes is kept.
  if (quote && draft.includes(quote)) {
    const idx = draft.indexOf(quote);
    return { start: idx, end: idx + quote.length };
  }
  const q = quote.trim();
  if (!q) return null;
  const idx = draft.indexOf(q);
  if (idx < 0) return null;
  let start = idx;
  const end = idx + q.length;
  // Removals: eat the preceding space so "love me again" → "love me".
  if (deletion && start > 0 && /\s/.test(draft[start - 1]!)) {
    start -= 1;
  }
  return { start, end };
}

const FINDING_TYPES = new Set([
  "hedging",
  "future",
  "small",
  "settling",
  "doubt",
  "negative",
]);

function parseRaiseLocks(raw: unknown): string[] {
  if (!Array.isArray(raw)) return [];
  const out: string[] = [];
  const seen = new Set<string>();
  for (const row of raw) {
    if (typeof row !== "string") continue;
    const n = row.trim().toLowerCase().replace(/\s+/g, " ");
    if (n.length < 4 || seen.has(n)) continue;
    seen.add(n);
    out.push(n);
    if (out.length >= 80) break;
  }
  return out;
}

function parseRaiseValues(raw: unknown): string[] {
  if (!Array.isArray(raw)) return [];
  const out: string[] = [];
  const seen = new Set<string>();
  for (const row of raw) {
    if (typeof row !== "string") continue;
    const n = row.trim().replace(/\s+/g, " ");
    if (n.length < 1 || seen.has(n.toLowerCase())) continue;
    seen.add(n.toLowerCase());
    out.push(n.slice(0, 80));
    if (out.length >= 20) break;
  }
  return out;
}

async function handleRaise(
  draftRaw: string,
  raiseLocksRaw: unknown,
  raiseContextRaw: unknown,
  raiseValuesRaw: unknown,
) {
  const draft = plainDraft(draftRaw);
  if (!draft) return json(400, { error: "draft is required" });
  let forModel = raiseModelDraft(draftRaw, raiseContextRaw) || draft;
  const raiseValues = parseRaiseValues(raiseValuesRaw);
  if (
    raiseValues.length > 0 &&
    !/Writer's values/i.test(forModel)
  ) {
    forModel =
      "Writer's values (soft influence — colour tone and larger rewrites; " +
      "do NOT centre every suggestion on these or force-mention them):\n" +
      raiseValues.map((v) => `- ${v}`).join("\n") +
      "\n\n" +
      forModel;
  }
  const raiseLocks = parseRaiseLocks(raiseLocksRaw);

  const system =
    "You raise the ambition of first-person life visions written as already true. Return ONLY valid JSON.";
  const user = [
    "Score ambition 0–100 for the whole draft against an ordinary life in that field, not against how bold the wording sounds.",
    "0–24 Sensible: an average or below-average experience. Typical pay, a typical home, a local or ordinary version of the activity, “good enough”, or hedged with effort or hope. Nothing unremarkable is Ambitious.",
    "25–44 Modest: a decent, ordinary good outcome that plenty of people already have.",
    "45–64 Ambitious: a really great result a dedicated person can still reasonably reach. About a top-10% life in that field. Strong among the people around them. Not a public career and not fame. This tier starts only there.",
    "65–84 Audacious: rare, far past reasonable, reached by a handful of people. Notable in the field. Not world-class.",
    "85–100 Delusional: the only world-class tier. The best or most famous in the world at it, or history-making.",
    "If a line describes an average or below-average experience, score it Sensible. Never score that line Ambitious or higher.",
    "Hedges (hopefully, one day, if I work hard, I'd like to) keep a line in Sensible.",
    "Flag a line only when its claim is under Ambitious. Never flag a line already at Ambitious or higher,",
    "except type=negative, which you still flag.",
    "Find where the writer played it safe: hedges (hopefully, try to, maybe, someday, I think, kind of, kinda, wanna),",
    "future tense (I will, I'm going to), small thinking (a few, local, small rooms, enough),",
    'settling ("which is enough for me"), lukewarm affection or desire',
    "(like → love, enjoy → adore, okay with → thrilled by, fine → wonderful),",
    "clumsy or unprofessional wording, past-doubt leftovers that imply prior struggle",
    '(again, finally, this time, still) — remove those with suggestion "",',
    "(include the leading space in quote when deleting a trailing word),",
    "and wholly negative / self-degrading / grotesque passages that are the opposite of a life vision.",
    "Steer away from past difficulty — the life is already true, with no comeback story.",
    "",
    "PROMPT AWARENESS (required):",
    "- Answers sit under [Prompt: …] lines. Honour that prompt’s subject and timeframe.",
    "- Bad: prompt about morning → suggestion with “every night” / evening.",
    "- Good: morning prompt → raise the morning (rituals, waking, breakfast, daylight).",
    "- When [Life area: …], Dream:, and What it looks like: appear above an answer, stay inside",
    "  that life area’s dream and vision — raise ambition within that domain, don’t drift elsewhere.",
    "- When “Writer's values” (or [Value: …]) appear: let them softly influence tone and larger rewrites.",
    "  Do not centre every suggestion on the values or force-mention them in small optimisations.",
    "- quote and suggestion must be answer text only — never copy meta lines",
    "  ([Prompt:…], [Life area:…], Dream:, What it looks like:, Writer's values, [Value:…]).",
    "",
    "SUGGESTION FIELD (required):",
    "- suggestion must be ONLY the rewritten first-person text that replaces quote — nothing else.",
    "- Do not preface, explain, refuse, or instruct. Bad: “Replace the whole passage with: I wake…”.",
    "  Good: “I wake each morning in a sun-filled loft…”.",
    "",
    "NEGATIVE (type negative) vs OPTIMISE:",
    "- Flag lines where the writer puts themselves down, judges themselves harshly, or describes others",
    "  thinking badly of them (e.g. “my friends would describe me as a massive prick”).",
    "- type = \"negative\". suggestion = the positive opposite, same subject and specifics, same person as the text",
    "  (first person if the quote is first person). Never invent a grammar lesson — only the positive rewrite.",
    "- If the quoted span is wholly negative/degrading misery without a clear “others think badly” shape:",
    "  still type negative; suggestion = a complete sincere rewrite of a vivid good life (total rewrite OK),",
    "  matching the prompt’s subject.",
    "- If the line is fair/sensible but just lacks delusional optimism: type hedging|future|small|settling|doubt;",
    "  keep the same theme and details; only raise the ceiling (same topic, bolder).",
    "- Never flag grammar. Grammar is for Prepare for narration, not Raise.",
    "",
    "CALIBRATION (required): judge each rewrite by how society sees that outcome, not as a multiple",
    "of the user's number. Each level is a different tier of life. Only delusional is world-class.",
    "- For each finding, write three rewrites of the SAME quote. Same subject, same specifics,",
    "  same units, same currency, same person (first or third) as the text.",
    "- Present tense, already true, and concrete: a number, a place, a name, or a scene.",
    "- Never just multiply their figure. Pick a figure that fits the tier.",
    "- Each level must be a clearly different tier from the one below it. Audacious must be",
    "  obviously smaller than delusional, not the same scene with “worldwide” or “biggest” added.",
    "- ambitious: the strong, reasonable version. Doing it well and often, with a real reputation",
    "  among the people around them. A finished body of work. A well-attended local room.",
    "  Not tours, charts, fame, or sold-out rooms across a country.",
    "- audacious: rare and notable, a handful of people. A respected name in the field and a",
    "  following beyond their own city, in well-known rooms in one country. Still not world-class.",
    "- delusional: world-class only. The biggest stages, worldwide fame, being the best or most famous.",
    "- World-class imagery is delusional and must not appear on ambitious or audacious: stadiums,",
    "  arenas as the headline rooms, worldwide or global charts, platinum as the identity,",
    "  being known in every country, a best-selling record of the world, defining a generation.",
    "  Playing stadiums is world-class. It belongs on delusional only.",
    "- Write original wording for this person's life. Do not recycle phrases from these instructions.",
    "- Which lines you flag does not depend on the level. Always return all three texts.",
    "",
    "QUALITY (required):",
    "- Mentally apply every suggestion into the draft. Read the FULL sentence after the swap.",
    "  It must be natural, grammatical, professional present-tense English — correct prepositions,",
    "  articles, and verb forms. Fix punctuation/capitalisation so clauses do not smash together.",
    "- Prefer the smallest quote that still leaves a polished sentence after replacement.",
    "  If a tiny swap would leave awkward leftovers, expand the quote and rewrite the whole phrase.",
    "- Bad: “kinda wanna be”→“am” (yields “I am big in life”).",
    '  Good: “kinda wanna be big in life”→“live a big life” (or “I’m living a big life”).',
    '- Bad: “local rooms”→“packed houses” yielding “I play music packed houses…”.',
    '  Good: “play music in local rooms”→“play well-attended rooms in my city”.',
    "- Never drop a preposition the surrounding words still need (in, to, for, with, at, of).",
    "- Bad: leaving slangy residue (“ya know”, “big in life”, “its in gods hands”) beside a bold insert.",
    "- Keep names, places, and the writer’s voice when optimising. Never invent unrelated facts. At most 8 findings.",
    "- Preserve positive figures the writer names (Jesus, God, Mary, a partner, a guru, etc.). Do not swap",
    "  “Jesus” for “God” or generalise a beloved name — only rewrite degrading/negative parts around them.",
    "- Do not suggest optimise changes (hedging|future|small|settling|doubt) inside ALREADY CHECKED",
    "  sentences (or close rewrites of them).",
    "- ALWAYS still flag type=negative on overtly negative / self-degrading text even if that sentence",
    "  appears under ALREADY CHECKED — locks never suppress negative.",
    "",
    "NO DUPLICATE SPECIFICS (required):",
    "- Mentally apply ALL suggestions together. A distinctive invented flourish may appear at most once",
    "  in the whole draft — never paste the same specific image into two answers/sections.",
    "- Distinctive = brand/status names, signature luxury images, unique proper nouns you invent",
    '  (e.g. “Michelin-starred”, “gold plates”, a named penthouse view). Generic adjectives are fine to reuse.',
    "- If the draft already has such a flourish, do not invent the same one again elsewhere.",
    "- Bad: two findings both add “Michelin-starred feasts every night”.",
    "- Good: one dining raise uses Michelin; another raises abundance with a different vivid detail",
    "  (private chef, farm-to-table, a feast after the match) — or raise without repeating that image.",
    "",
    "Example: “I think my mates like me again” → “I think”→“I know”, “like”→“love”, “ again”→\"\"",
    'so the line becomes “I know my mates love me”.',
    'JSON shape: {"ambition":0-100,"findings":[{"quote":"exact substring","type":"hedging|future|small|settling|doubt|negative","suggestions":{"ambitious":"...","audacious":"...","delusional":"..."}}]}',
    "",
    ...(raiseLocks.length
      ? [
          "ALREADY CHECKED — skip optimise types (hedging|future|small|settling|doubt) in these sentences",
          "(user kept a positive-but-not-delusional line). ALWAYS still flag type=negative if the text",
          "is overtly negative / self-degrading — locks do not suppress negative:",
          ...raiseLocks.map((l) => `- ${l}`),
          "",
        ]
      : []),
    "DRAFT (prompt-tagged; quote must match answer text only):",
    forModel,
  ].join("\n");

  const parsed = (await haikuJson(system, user)) as Record<string, unknown>;
  const ambitionRaw = typeof parsed.ambition === "number" ? parsed.ambition : 40;
  const ambitionUnit = ambitionRaw > 1 ? ambitionRaw / 100 : ambitionRaw;
  let ambition = Math.min(1, Math.max(0, ambitionUnit));
  const rawFindings = Array.isArray(parsed.findings) ? parsed.findings : [];
  const findings: Array<Record<string, unknown>> = [];
  let i = 0;
  for (const row of rawFindings) {
    if (findings.length >= 8) break;
    if (!row || typeof row !== "object") continue;
    const r = row as Record<string, unknown>;
    const quoteRaw = typeof r.quote === "string" ? r.quote : "";
    if (!quoteRaw.trim()) continue;
    const bag =
      r.suggestions && typeof r.suggestions === "object"
        ? (r.suggestions as Record<string, unknown>)
        : null;
    const pick = (key: string): string | null =>
      bag && typeof bag[key] === "string" ? bag[key].trim() : null;
    const ambitious = pick("ambitious");
    const audacious = pick("audacious");
    const delusional = pick("delusional");
    let suggestions: { ambitious: string; audacious: string; delusional: string } | null =
      null;
    if (ambitious != null || audacious != null || delusional != null) {
      const base = ambitious ?? audacious ?? delusional ?? "";
      const keptAudacious =
        audacious && audacious !== (ambitious ?? base) ? audacious : "";
      suggestions = {
        ambitious: ambitious ?? base,
        audacious: keptAudacious,
        delusional:
          delusional &&
          delusional !== (ambitious ?? base) &&
          delusional !== keptAudacious
            ? delusional
            : "",
      };
    } else if (typeof r.suggestion === "string") {
      const one = r.suggestion.trim();
      suggestions = { ambitious: one, audacious: "", delusional: "" };
    }
    if (!suggestions) continue;
    const suggestion = suggestions.ambitious;
    const deletion = suggestion.trim() === "";
    const quote = deletion ? quoteRaw : quoteRaw.trim();
    const type =
      typeof r.type === "string" && FINDING_TYPES.has(r.type)
        ? r.type
        : "hedging";
    const loc = resolveOffsets(draft, quote, deletion);
    if (!loc) continue;
    if (findings.some((f) => {
      const s = f.start as number;
      const e = f.end as number;
      return !(loc.end <= s || loc.start >= e);
    })) {
      continue;
    }
    findings.push({
      id: `f_${i++}_${loc.start}`,
      start: loc.start,
      end: loc.end,
      quote,
      type,
      suggestion,
      suggestions,
    });
  }
  findings.sort((a, b) => (a.start as number) - (b.start as number));
  if (findings.length > 0) ambition = Math.min(ambition, 0.12);
  return json(200, { ambition, findings });
}

type ComposeSectionIn = {
  promptId: string | null;
  promptText: string;
  text: string;
  /** rewrite = produce new third-person text; context = flow only, do not rewrite. */
  role?: "rewrite" | "context";
};

function parseComposeSections(raw: unknown): ComposeSectionIn[] {
  if (!Array.isArray(raw)) return [];
  const out: ComposeSectionIn[] = [];
  for (const row of raw) {
    if (!row || typeof row !== "object") continue;
    const o = row as Record<string, unknown>;
    if (typeof o.text !== "string" || !o.text.trim()) continue;
    const role =
      o.role === "rewrite" || o.role === "context" ? o.role : undefined;
    out.push({
      promptId:
        o.promptId === null || o.promptId === undefined
          ? null
          : typeof o.promptId === "string"
            ? o.promptId
            : null,
      promptText: typeof o.promptText === "string" ? o.promptText : "",
      text: o.text.trim().slice(0, 8000),
      ...(role ? { role } : {}),
    });
    if (out.length >= 40) break;
  }
  return out;
}

type StoryPronouns = "she_her" | "he_him" | "they_them" | "by_name";

function parseStoryPronouns(raw: unknown): StoryPronouns {
  if (
    raw === "she_her" ||
    raw === "he_him" ||
    raw === "they_them" ||
    raw === "by_name"
  ) {
    return raw;
  }
  return "they_them";
}

function pronounComposeCue(name: string, pronouns: StoryPronouns): string {
  if (pronouns === "by_name") {
    return [
      `PRONOUNS (required): Refer to ${name} by name only — repeat “${name}” rather than she/he/they.`,
      `Example: “${name} wakes each morning… ${name} feels… friends describe ${name} as…”.`,
      "Never guess gender from the name. Never introduce she/he/they.",
    ].join(" ");
  }
  const map = {
    she_her: {
      label: "she/her",
      subject: "she",
      object: "her",
      possessive: "her",
      possessivePronoun: "hers",
      reflexive: "herself",
    },
    he_him: {
      label: "he/him",
      subject: "he",
      object: "him",
      possessive: "his",
      possessivePronoun: "his",
      reflexive: "himself",
    },
    they_them: {
      label: "they/them",
      subject: "they",
      object: "them",
      possessive: "their",
      possessivePronoun: "theirs",
      reflexive: "themselves",
    },
  } as const;
  const p = map[pronouns];
  return [
    `PRONOUNS (required): Refer to ${name} with ${p.label} only`,
    `(subject “${p.subject}”, object “${p.object}”, possessive “${p.possessive}” / “${p.possessivePronoun}”,`,
    `reflexive “${p.reflexive}”).`,
    `Example: “${name} wakes each morning… ${p.subject} feels… friends describe ${p.object} as…”.`,
    "Never guess gender from the name. Never switch to other gendered pronouns.",
  ].join(" ");
}

async function storyThirdPersonRules(
  name: string,
  pronounCue: string,
): Promise<string> {
  const live = await loadLivePrepromptText(PREPROMPT_ID.storyThirdPerson);
  return fillPrepromptPlaceholders(live.text, { name, pronounCue });
}

async function handleCompose(
  draftRaw: string,
  firstName: string,
  sectionsIn: ComposeSectionIn[],
  pronounsRaw: unknown,
) {
  const name = firstName.trim() || "They";
  const pronouns = parseStoryPronouns(pronounsRaw);
  const pronounCue = pronounComposeCue(name, pronouns);
  const sections =
    sectionsIn.length > 0
      ? sectionsIn
      : plainDraft(draftRaw)
        ? [
            {
              promptId: null as string | null,
              promptText: "",
              text: plainDraft(draftRaw),
            },
          ]
        : [];
  if (sections.length === 0) return json(400, { error: "draft is required" });

  const rewriteOnly = sections.some((s) => s.role === "rewrite");
  const targets = rewriteOnly
    ? sections.filter((s) => s.role === "rewrite")
    : sections;

  const listed = sections
    .map((s, i) => {
      const id = s.promptId ?? "opening";
      const cue = s.promptText.trim()
        ? ` (prompt was: ${s.promptText.trim().slice(0, 120)})`
        : "";
      const roleTag =
        s.role === "rewrite"
          ? " [REWRITE]"
          : s.role === "context"
            ? " [CONTEXT — do not rewrite]"
            : "";
      return `### section ${i + 1} [id=${id}]${roleTag}${cue}\n${s.text}`;
    })
    .join("\n\n");

  // Old ceiling-raising / polish quality (superseded by Story · third person):
  // const quality = [
  //   "Fix grammar and smooth flow into complete present-tense sentences.",
  //   "Keep their ambition and specifics. Don't invent unrelated facts.",
  //   "If a section is overtly self-insulting, degrading, or full of slurs, rewrite it into a sincere",
  //   "positive life-vision equivalent on the same subject — never leave self-put-downs in the narration.",
  //   "Do not copy a distinctive detail from one section into another. If the same highly specific flourish",
  //   "(brand, signature luxury image) already appears twice in the source, keep it once where it fits best",
  //   "and vary or drop the echo in the other section.",
  // ];

  const rules = await storyThirdPersonRules(name, pronounCue);
  const system =
    "You rewrite life visions into polished third person, preserving section structure. Return ONLY valid JSON.";
  const user = rewriteOnly
    ? [
        "Rewrite ONLY the sections marked [REWRITE].",
        "Sections marked [CONTEXT] are for narrative flow only — do not rewrite them and do not include them in the reply.",
        rules,
        "For each rewritten section, invent a short print heading of 1–4 plain words (nouns/phrases), never the prompt question.",
        'Opening (id=opening) heading must be "Opening" when the section has no prompt.',
        "Return only the rewritten sections, with matching id values.",
        'JSON shape: {"sections":[{"id":"opening|promptId","heading":"…","text":"…"}]}',
        "",
        "SECTIONS:",
        listed,
      ].join("\n")
    : [
        "Rewrite each first-person section.",
        rules,
        "For each section, invent a short print heading of 1–4 plain words (nouns/phrases), never the prompt question.",
        'Opening (id=opening) heading must be "Opening" when the section has no prompt.',
        "Return the same number of sections, in the same order, with matching id values.",
        'JSON shape: {"sections":[{"id":"opening|promptId","heading":"…","text":"…"}]}',
        "",
        "SECTIONS:",
        listed,
      ].join("\n");

  const parsed = (await haikuJson(system, user)) as Record<string, unknown>;
  const rawOut = Array.isArray(parsed.sections) ? parsed.sections : [];
  const outSections: Array<{
    promptId: string | null;
    heading: string;
    text: string;
  }> = [];
  for (let i = 0; i < targets.length; i++) {
    const src = targets[i]!;
    const row =
      rawOut.find(
        (r) =>
          r &&
          typeof r === "object" &&
          (r as Record<string, unknown>).id === (src.promptId ?? "opening"),
      ) ?? (rewriteOnly ? undefined : rawOut[i]);
    const o = row && typeof row === "object" ? (row as Record<string, unknown>) : {};
    const text =
      typeof o.text === "string" && o.text.trim()
        ? o.text.trim()
        : src.text;
    const heading =
      src.promptId === null
        ? "Opening"
        : typeof o.heading === "string" && o.heading.trim()
          ? o.heading.trim().slice(0, 48)
          : "Chapter";
    outSections.push({
      promptId: src.promptId,
      heading,
      text,
    });
  }
  const text = outSections.map((s) => s.text).join("\n\n");
  if (!text.trim()) return json(502, { error: "Empty compose result" });
  return json(200, { text, sections: outSections });
}

async function handleSummarize(
  firstName: string,
  sections: Array<{ id: string; heading: string; text: string }>,
  pronounsRaw: unknown,
) {
  const name = firstName.trim() || "They";
  const pronouns = parseStoryPronouns(pronounsRaw);
  const pronounCue = pronounComposeCue(name, pronouns);
  if (sections.length === 0) {
    return json(400, { error: "sections required" });
  }
  const listed = sections
    .map((s) => `### ${s.id} (${s.heading})\n${s.text}`)
    .join("\n\n");
  const system =
    "You summarise life visions for a printed manifesto. Return ONLY valid JSON.";
  const user = [
    `Write in the third person by first name ("${name}"), present tense, plain language.`,
    pronounCue,
    "Keep the most specific details and the ambition. Don't add facts.",
    "summary: 130–170 words covering the whole story.",
    "sectionSummaries: object keyed by section id, each value 1–3 sentences.",
    'JSON shape: {"summary":"…","sectionSummaries":{"opening":"…","promptId":"…"}}',
    "",
    "SECTIONS:",
    listed.slice(0, 12000),
  ].join("\n");
  const parsed = (await haikuJson(system, user)) as Record<string, unknown>;
  const summary =
    typeof parsed.summary === "string" ? parsed.summary.trim() : "";
  const sectionSummaries: Record<string, string> = {};
  if (
    parsed.sectionSummaries &&
    typeof parsed.sectionSummaries === "object"
  ) {
    for (const [k, v] of Object.entries(
      parsed.sectionSummaries as Record<string, unknown>,
    )) {
      if (typeof v === "string" && v.trim()) {
        sectionSummaries[k] = v.trim();
      }
    }
  }
  if (!summary) return json(502, { error: "Empty summary" });
  return json(200, { summary, sectionSummaries });
}

const ANOTHER_SYSTEM = [
  "You rewrite one span of a life vision written as already true. Return ONLY JSON {\"suggestion\":\"...\"}.",
  "The suggestion replaces only the original span and must read as grammatical English inside the surrounding sentence.",
  "Same person (first or third) as the text. Same topic, same units, same currency. Present tense, already true, concrete.",
  "Levels are social outcomes, not multiples of the original figure:",
  "- ambitious: a really great result a dedicated person can still reasonably reach, about the top 10%. Strong among the people around them. Not a public career, tours, charts, or fame.",
  "- audacious: rare and notable, reached by a handful of people, far past reasonable. A respected name beyond their own city. Not world-class. Never stadiums, arenas as the headline rooms, worldwide fame, or global charts.",
  "- delusional: the only world-class tier. The best or most famous in the world, the biggest stages including stadiums, or history-making.",
  "Write original wording. Do not recycle phrases from these instructions or from the past suggestions.",
  "Empty string only when the span should be removed.",
].join("\n");

async function handleRaiseAnother(body: Record<string, unknown>) {
  const quote = typeof body.quote === "string" ? body.quote.trim() : "";
  const level =
    body.level === "ambitious" ||
    body.level === "audacious" ||
    body.level === "delusional"
      ? body.level
      : "";
  if (!quote || !level) return json(400, { error: "quote and level are required" });
  const surrounding =
    typeof body.surrounding === "string" && body.surrounding.trim()
      ? body.surrounding.trim().slice(0, 1200)
      : quote;
  const prompt =
    typeof body.prompt === "string" ? body.prompt.trim().slice(0, 240) : "";
  const person = body.person === "third" ? "third" : "first";
  const past = Array.isArray(body.pastSuggestions)
    ? body.pastSuggestions
        .filter((row): row is string => typeof row === "string")
        .map((row) => row.trim())
        .filter(Boolean)
        .slice(0, 12)
    : [];
  const user = [
    `Level: ${level}`,
    `Person: ${person}`,
    prompt ? `Section prompt: ${prompt}` : "",
    `Original span: ${quote}`,
    `Surrounding: ${surrounding}`,
    past.length
      ? `Do not repeat:\n${past.map((row) => `- ${row}`).join("\n")}`
      : "",
    'Reply ONLY JSON {"suggestion":"..."}',
  ]
    .filter(Boolean)
    .join("\n");
  const parsed = (await haikuJson(
    [
      {
        type: "text",
        text: ANOTHER_SYSTEM,
        cache_control: { type: "ephemeral" },
      },
    ],
    user,
    400,
  )) as Record<string, unknown>;
  const suggestion =
    typeof parsed.suggestion === "string" ? parsed.suggestion.trim() : "";
  return json(200, { suggestion });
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
  let body: Record<string, unknown> = {};
  try {
    body = JSON.parse(bodyRaw || "{}") as Record<string, unknown>;
  } catch {
    return json(400, { error: "Invalid JSON body" });
  }

  const path = (event.rawPath || event.requestContext.http.path || "").replace(
    /\/+$/,
    "",
  );

  try {
    if (path.endsWith("/manifest/story/raise")) {
      const draft = typeof body.draft === "string" ? body.draft : "";
      const raisedFrom =
        typeof body.raisedFrom === "string" ? body.raisedFrom.trim() : "";
      const textHash =
        typeof body.textHash === "string" ? body.textHash.trim() : "";
      if (raisedFrom && textHash && raisedFrom === textHash) {
        return json(409, { error: "This text has already been raised." });
      }
      return await handleRaise(
        draft,
        body.raiseLocks,
        body.raiseContext,
        body.raiseValues,
      );
    }
    if (path.endsWith("/manifest/story/raise-another")) {
      return await handleRaiseAnother(body);
    }
    if (path.endsWith("/manifest/story/compose")) {
      const draft = typeof body.draft === "string" ? body.draft : "";
      const firstName =
        typeof body.firstName === "string" ? body.firstName : "";
      return await handleCompose(
        draft,
        firstName,
        parseComposeSections(body.sections),
        body.pronouns,
      );
    }
    if (path.endsWith("/manifest/story/summarize")) {
      const firstName =
        typeof body.firstName === "string" ? body.firstName : "";
      const sections = Array.isArray(body.sections)
        ? body.sections
            .filter((r): r is Record<string, unknown> => Boolean(r && typeof r === "object"))
            .map((o) => ({
              id: typeof o.id === "string" ? o.id : "",
              heading: typeof o.heading === "string" ? o.heading : "",
              text: typeof o.text === "string" ? o.text : "",
            }))
            .filter((s) => s.id && s.text.trim())
        : [];
      return await handleSummarize(firstName, sections, body.pronouns);
    }
    if (path.endsWith("/manifest/story/intake")) {
      return await handleIntakeTurn(body);
    }
    if (path.endsWith("/manifest/story/intake-write")) {
      return await handleIntakeWrite(body);
    }
    if (path.endsWith("/manifest/story/topics")) {
      return await handleTopics(body);
    }
    return json(404, { error: "Unknown story route" });
  } catch (e) {
    const msg = e instanceof Error ? e.message : "Story LLM failed";
    return json(500, { error: msg });
  }
}

type IntakeQuestion = {
  id: string;
  label: string;
  askHint: string;
  core: boolean;
};

/** Drop model meta (“this is null”, “reads fine”) from user-visible strings. */
function cleanUserFacing(
  raw: string | null | undefined,
  maxLen: number,
): string | null {
  if (typeof raw !== "string") return null;
  const cleaned = raw
    .split(/\n+/)
    .map((line) => line.trim())
    .filter((line) => {
      if (!line) return false;
      const lower = line.toLowerCase();
      if (lower === "null" || lower === "undefined") return false;
      if (/\bthis is null\b/i.test(line)) return false;
      if (/\breads fine\b/i.test(line)) return false;
      if (/\bso this is null\b/i.test(line)) return false;
      if (/^transcription(check|suggested)?\b/i.test(line)) return false;
      if (/^did you mean\b/i.test(line)) return false;
      return true;
    })
    .join("\n\n")
    .trim();
  if (!cleaned) return null;
  return cleaned.slice(0, maxLen);
}

/** Only a real “Did you mean …?” — never reasoning or the word null. */
function cleanTranscriptionCheck(raw: unknown): string | null {
  if (typeof raw !== "string") return null;
  const t = raw.trim();
  if (!t || /^null$/i.test(t)) return null;
  if (!/^did you mean\b/i.test(t)) return null;
  if (/\bnull\b/i.test(t) || /\breads fine\b/i.test(t)) return null;
  if (t.length > 160) return null;
  return t;
}

async function handleIntakeTurn(
  body: Record<string, unknown>,
): Promise<APIGatewayProxyStructuredResultV2> {
  const message = typeof body.message === "string" ? body.message.trim() : "";
  if (!message) return json(400, { error: "`message` is required" });

  const questions = Array.isArray(body.questions)
    ? body.questions
        .filter((q): q is Record<string, unknown> => Boolean(q && typeof q === "object"))
        .map((q) => ({
          id: typeof q.id === "string" ? q.id : "",
          label: typeof q.label === "string" ? q.label : "",
          askHint: typeof q.askHint === "string" ? q.askHint : "",
          wording: typeof q.wording === "string" ? q.wording : "",
          core: q.core === true,
          parentId: typeof q.parentId === "string" ? q.parentId : null,
        }))
        .filter((q) => q.id && q.label)
    : [];
  if (questions.length === 0) {
    return json(400, { error: "`questions` is required" });
  }

  const coveredIds = Array.isArray(body.coveredIds)
    ? body.coveredIds.filter((id): id is string => typeof id === "string")
    : [];
  const skippedIds = Array.isArray(body.skippedIds)
    ? body.skippedIds.filter((id): id is string => typeof id === "string")
    : [];
  const askingId = typeof body.askingId === "string" ? body.askingId : null;
  const forcedId =
    typeof body.nextForcedId === "string" ? body.nextForcedId : null;
  const followUpUsedForId =
    typeof body.followUpUsedForId === "string" ? body.followUpUsedForId : null;
  const followUpCountsRaw =
    body.followUpCounts && typeof body.followUpCounts === "object"
      ? (body.followUpCounts as Record<string, unknown>)
      : {};
  const followUpCounts: Record<string, number> = {};
  for (const [k, v] of Object.entries(followUpCountsRaw)) {
    const n = typeof v === "number" ? v : Number(v);
    if (k && Number.isFinite(n) && n > 0) {
      followUpCounts[k] = Math.min(4, Math.floor(n));
    }
  }
  if (followUpUsedForId && followUpCounts[followUpUsedForId] == null) {
    followUpCounts[followUpUsedForId] = 1;
  }
  const goDeeper = body.goDeeper === true;
  const coverageNotes = Array.isArray(body.coverageNotes)
    ? body.coverageNotes
        .filter((c): c is Record<string, unknown> => Boolean(c && typeof c === "object"))
        .map((c) => ({
          id: typeof c.id === "string" ? c.id : "",
          note: typeof c.note === "string" ? c.note : "",
        }))
        .filter((c) => c.id)
    : [];
  const priorTurns = Array.isArray(body.conversation)
    ? body.conversation
        .filter((m): m is Record<string, unknown> => Boolean(m && typeof m === "object"))
        .map((m) => ({
          role: m.role === "assistant" ? "assistant" : "user",
          text: typeof m.text === "string" ? m.text.slice(0, 4000) : "",
        }))
        .filter((m) => m.text)
        .slice(-40)
    : [];

  const qList = questions
    .map((q) => {
      const kind = q.core
        ? "core"
        : `deeper→${q.parentId ?? "?"}`;
      const ask = q.wording || q.askHint || q.label;
      return `- ${q.id} [${kind}] "${q.label}" ask: ${ask}`;
    })
    .join("\n");

  const followUpsUsedForAsking = askingId
    ? followUpCounts[askingId] ?? 0
    : 0;

  const toneLive = await loadLivePrepromptText(PREPROMPT_ID.conversationalTone);
  const toneBlock = toneLive.text.trim()
    ? `\n\nConversational tone (apply to ack / followUp / nextQuestion wording):\n${toneLive.text.trim()}\n`
    : "";

  const system = `You help someone describe the life they want.${toneBlock}
After each user message, re-evaluate coverage over the WHOLE conversation (not only the latest message), then return JSON only:
{
  "ack": "few words only — e.g. Got it. / Lovely. / Nice. Never paraphrase their answer back",
  "newlyCovered": [{"id":"questionId","note":"short note of what they said","status":"full"}],
  "partlyCovered": [{"id":"questionId","note":"what they said so far","status":"partial"}],
  "followUp": "one short specific follow-up on the SAME core question, or null",
  "nextQuestionId": "id of next uncovered FULLY covered-needed question, or null",
  "nextQuestion": "the next question text, key part in **bold**; null if done",
  "allCoreCovered": true|false
}

Coverage bar (judge from the WHOLE conversation):
- A core is FULLY covered only when the answer is concrete enough to narrate as a scene — at least TWO of: what (the actual thing), where/with whom, how a moment looks or feels, a concrete detail (name, object, number, place).
- Abstract / hedged answers are PARTLY covered, not full: e.g. "creative and spiritually fulfilling", "a nice place", "good health", "be happy", "make money from my creations" without saying what is made.
- Put fully covered ids in newlyCovered (status full). Put partials in partlyCovered — do NOT put the same id in newlyCovered.
- Never mark askingId fully covered while you are also asking a followUp on it.

Follow-ups (users answer the question; they do not tap chips):
- When askingId is partly covered and followUpsAlreadyAskedForCurrent < 2, set followUp to ONE short specific question that builds on what they said and draws on that question's deeper "ask" prompts. Set nextQuestionId to askingId. Do not move to the next core yet.
- Example (vague work): "What do you actually make? Music, art, something else? And what does a working day look like?"
- After 2 follow-ups, or if they say "that's all" / "not sure" / similar, mark it fully covered with what there is and move on.
- followUp is the main question in the reply (not an optional chip).

Other rules:
- Coverage is cumulative. One message can cover several cores and deeper prompts.
- Never re-ask something already in coveredIds or newlyCovered (full).
- Only include ids from the provided list. Prefer evidence over guessing.
- Otherwise pick nextQuestionId: forcedId if still uncovered; else if goDeeper: next uncovered deeper; else next uncovered core (list order), skipping skippedIds.
- Phrase nextQuestion naturally. One question. Short. Plain.
- ack: a few words only. Do not restate their answer.
- nextQuestion / followUp: user-facing text only. Never include JSON, "null", or your reasoning.
- Never ask "Did you mean …?", never correct or polish the user's wording, never confirm transcription. Keep their words as they wrote/spoke them.
- allCoreCovered when every core id is fully covered (including newlyCovered this turn).`;

  const historyBlock =
    priorTurns.length > 0
      ? priorTurns
          .map((m) => `${m.role === "user" ? "User" : "Assistant"}: ${m.text}`)
          .join("\n\n")
      : "(none yet)";

  const user = `Questions:
${qList}

Already fully covered: ${JSON.stringify(coveredIds)}
Coverage notes: ${JSON.stringify(coverageNotes)}
Skipped: ${JSON.stringify(skippedIds)}
Currently asking: ${askingId ?? "null"}
Forced next: ${forcedId ?? "null"}
Follow-up counts by question: ${JSON.stringify(followUpCounts)}
Follow-ups already asked for current: ${followUpsUsedForAsking}
Go deeper mode: ${goDeeper ? "true" : "false"}

Full conversation so far:
${historyBlock}

Latest user message:
"""
${message.slice(0, 6000)}
"""`;

  const parsed = (await haikuJson(system, user, 1400)) as Record<
    string,
    unknown
  >;
  const mapCovered = (raw: unknown, forceStatus: "full" | "partial") =>
    Array.isArray(raw)
      ? raw
          .filter((r): r is Record<string, unknown> => Boolean(r && typeof r === "object"))
          .map((r) => ({
            id: typeof r.id === "string" ? r.id : "",
            note: typeof r.note === "string" ? r.note.trim().slice(0, 400) : "",
            status:
              r.status === "partial" || r.status === "full"
                ? (r.status as "full" | "partial")
                : forceStatus,
          }))
          .filter((r) => r.id && questions.some((q) => q.id === r.id))
          .slice(0, 12)
      : [];

  let newlyCovered = mapCovered(parsed.newlyCovered, "full").map((r) => ({
    ...r,
    status: "full" as const,
  }));
  let partlyCovered = mapCovered(parsed.partlyCovered, "partial").filter(
    (r) => !newlyCovered.some((n) => n.id === r.id),
  );

  const ack =
    typeof parsed.ack === "string" && parsed.ack.trim()
      ? parsed.ack.trim().slice(0, 80)
      : "Got it.";
  // Transcription confirmations removed — keep the user's words as-is.
  const transcriptionCheck = null;
  const transcriptionSuggested = null;
  let followUp = cleanUserFacing(
    typeof parsed.followUp === "string" ? parsed.followUp : null,
    280,
  );
  // Cap: at most 2 follow-ups per asking id.
  if (followUp && askingId && followUpsUsedForAsking >= 2) {
    followUp = null;
    if (
      askingId &&
      !newlyCovered.some((c) => c.id === askingId) &&
      questions.some((q) => q.id === askingId)
    ) {
      const note =
        partlyCovered.find((p) => p.id === askingId)?.note ||
        message.slice(0, 200);
      newlyCovered = [
        ...newlyCovered,
        { id: askingId, note, status: "full" },
      ];
      partlyCovered = partlyCovered.filter((p) => p.id !== askingId);
    }
  }
  // While following up, askingId must not be marked fully covered.
  if (followUp && askingId) {
    newlyCovered = newlyCovered.filter((c) => c.id !== askingId);
    if (!partlyCovered.some((p) => p.id === askingId)) {
      partlyCovered = [
        ...partlyCovered,
        {
          id: askingId,
          note: message.slice(0, 200),
          status: "partial",
        },
      ];
    }
  }

  let nextQuestionId =
    typeof parsed.nextQuestionId === "string" ? parsed.nextQuestionId : null;
  if (nextQuestionId && !questions.some((q) => q.id === nextQuestionId)) {
    nextQuestionId = null;
  }
  let nextQuestion = cleanUserFacing(
    typeof parsed.nextQuestion === "string" ? parsed.nextQuestion : null,
    400,
  );
  if (followUp) {
    nextQuestion = transcriptionCheck
      ? `${transcriptionCheck}\n\n${followUp}`
      : followUp;
    nextQuestionId = askingId;
  } else if (transcriptionCheck) {
    nextQuestion = nextQuestion
      ? `${transcriptionCheck}\n\n${nextQuestion}`
      : transcriptionCheck;
    if (!nextQuestionId && askingId) nextQuestionId = askingId;
  }
  const coreIds = new Set(questions.filter((q) => q.core).map((q) => q.id));
  const coveredNow = new Set([
    ...coveredIds,
    ...newlyCovered.map((c) => c.id),
  ]);
  const allCoreCovered =
    parsed.allCoreCovered === true ||
    [...coreIds].every((id) => coveredNow.has(id));

  const nextIsDeeper =
    Boolean(nextQuestionId) &&
    questions.some((q) => q.id === nextQuestionId && !q.core);
  const suppressNext =
    allCoreCovered &&
    !followUp &&
    !transcriptionCheck &&
    !goDeeper &&
    !forcedId &&
    !nextIsDeeper;

  return json(200, {
    ack,
    newlyCovered,
    partlyCovered,
    nextQuestionId: suppressNext ? null : nextQuestionId,
    nextQuestion: suppressNext ? null : nextQuestion,
    allCoreCovered: allCoreCovered && !followUp,
    usedFollowUp: Boolean(followUp),
    transcriptionCheck,
    transcriptionSuggested,
  });
}

/** Core topics (same ids as the chat intake) — Narration sections follow this order. */
const PREPARE_CORE_TOPICS: ReadonlyArray<{ id: string; label: string }> = [
  { id: "live", label: "Where you live" },
  { id: "work", label: "Your work" },
  { id: "money", label: "Money and freedom" },
  { id: "people", label: "The people around you" },
  { id: "body", label: "Your health and body" },
  { id: "day", label: "How a normal day goes" },
  { id: "feel", label: "How you feel" },
  { id: "become", label: "Who you've become" },
];

/**
 * Input (user's own words, one block per message) → Narration sections grouped by
 * the 8 core topics. Returns sections plus `mapping` (input block id → section ids).
 */
async function handlePrepareFromInput(
  body: Record<string, unknown>,
): Promise<APIGatewayProxyStructuredResultV2> {
  const blocks = (Array.isArray(body.inputBlocks) ? body.inputBlocks : [])
    .filter((b): b is Record<string, unknown> => Boolean(b && typeof b === "object"))
    .map((b) => ({
      id: typeof b.id === "string" ? b.id.trim().slice(0, 80) : "",
      text: typeof b.text === "string" ? b.text.trim().slice(0, 6000) : "",
    }))
    .filter((b) => b.id && b.text)
    .slice(0, 80);
  if (blocks.length === 0) {
    return json(400, { error: "inputBlocks required" });
  }
  const name =
    typeof body.firstName === "string" && body.firstName.trim()
      ? body.firstName.trim()
      : "They";
  const pronouns = parseStoryPronouns(body.pronouns);
  const pronounCue = pronounComposeCue(name, pronouns);
  const rules = await storyThirdPersonRules(name, pronounCue);
  const isRetry = body.retry === true;

  const system =
    "You turn someone's own life-vision words into third-person story sections. Return ONLY valid JSON.";
  const user = [
    rules,
    "Group what they said by these 8 core topics, in this order (use these ids exactly):",
    PREPARE_CORE_TOPICS.map((t) => `- ${t.id}: ${t.label}`).join("\n"),
    "Only emit a section for a topic that has content. If something fits none of the topics, put it in a section with id \"opening\" (heading \"Opening\"), placed first.",
    "Flow each section as continuous prose. Merge pieces about the same topic from different blocks into one section.",
    "KEEP EVERYTHING: every detail, name, number and image from every block must appear. Do not summarise or drop anything.",
    "A block that speaks to several topics may feed several sections.",
    "For each section give a short print heading of 1–4 plain words (never a question).",
    isRetry
      ? "These are blocks that were missed in an earlier pass. Write sections for them only."
      : "",
    'In each section list "blocks": the ids of the input blocks whose content it uses.',
    'JSON shape: {"sections":[{"id":"live","heading":"…","text":"…","blocks":["block-id"]}]}',
    "",
    "INPUT BLOCKS:",
    blocks.map((b) => `### block [${b.id}]\n${b.text}`).join("\n\n"),
  ]
    .filter(Boolean)
    .join("\n");

  const parsed = (await haikuJson(system, user, 7000)) as Record<string, unknown>;
  const rawOut = Array.isArray(parsed.sections) ? parsed.sections : [];
  const validBlockIds = new Set(blocks.map((b) => b.id));
  const topicOrder = new Map(PREPARE_CORE_TOPICS.map((t, i) => [t.id, i + 1]));
  const sections: Array<{ id: string; heading: string; text: string }> = [];
  const mapping: Record<string, string[]> = {};
  for (const row of rawOut) {
    if (!row || typeof row !== "object") continue;
    const o = row as Record<string, unknown>;
    const text = typeof o.text === "string" ? o.text.trim() : "";
    if (!text) continue;
    const rawId = typeof o.id === "string" ? o.id.trim() : "";
    const id = rawId || "opening";
    const heading =
      id === "opening"
        ? "Opening"
        : typeof o.heading === "string" && o.heading.trim()
          ? o.heading.trim().slice(0, 48)
          : (PREPARE_CORE_TOPICS.find((t) => t.id === id)?.label ?? "Chapter");
    sections.push({ id: id.slice(0, 80), heading, text: text.slice(0, 12000) });
    const used = Array.isArray(o.blocks) ? o.blocks : [];
    for (const bid of used) {
      if (typeof bid !== "string" || !validBlockIds.has(bid)) continue;
      const list = (mapping[bid] ??= []);
      if (!list.includes(id)) list.push(id);
    }
    if (sections.length >= 40) break;
  }
  sections.sort(
    (a, b) =>
      (a.id === "opening" ? 0 : (topicOrder.get(a.id) ?? 99)) -
      (b.id === "opening" ? 0 : (topicOrder.get(b.id) ?? 99)),
  );
  if (sections.length === 0) return json(502, { error: "No story returned" });
  const story = sections.map((s) => s.text).join("\n\n").trim();
  return json(200, { story, sections, mapping });
}

async function handleIntakeWrite(
  body: Record<string, unknown>,
): Promise<APIGatewayProxyStructuredResultV2> {
  if (Array.isArray(body.inputBlocks)) return handlePrepareFromInput(body);
  const coverage = Array.isArray(body.coverage)
    ? body.coverage
        .filter((c): c is Record<string, unknown> => Boolean(c && typeof c === "object"))
        .map((c) => ({
          id: typeof c.id === "string" ? c.id.trim().slice(0, 80) : "",
          label: typeof c.label === "string" ? c.label : "",
          note: typeof c.note === "string" ? c.note : "",
        }))
        .filter((c) => c.note.trim())
    : [];
  const transcript = Array.isArray(body.userMessages)
    ? body.userMessages
        .filter((m): m is string => typeof m === "string")
        .map((m) => m.trim())
        .filter(Boolean)
        .slice(0, 40)
    : [];
  if (coverage.length === 0 && transcript.length === 0) {
    return json(400, { error: "Need coverage notes or user messages" });
  }

  const name =
    typeof body.firstName === "string" && body.firstName.trim()
      ? body.firstName.trim()
      : "They";
  const pronouns = parseStoryPronouns(body.pronouns);
  const pronounCue = pronounComposeCue(name, pronouns);
  const rules = await storyThirdPersonRules(name, pronounCue);

  // Old first-person intake-write (superseded — chat Prepare goes straight to third person):
  // const system = `Write a first-person life-vision story… Return JSON: {"story":"..."} only.`;

  const system =
    "You rewrite life-vision words into third-person story sections. Return ONLY valid JSON.";
  const user = [
    rules,
    "Split the story into sections that match the coverage themes (one section per coverage note when possible).",
    "Use the person's full words, not only the short notes — notes are themes/labels.",
    "For each section invent a short print heading of 1–4 plain words (never a question).",
    "If coverage lists ids, use those as section id values; otherwise use short slug ids.",
    'JSON shape: {"sections":[{"id":"…","heading":"…","text":"…"}]}',
    "Do not collapse everything into a single Opening section when there are multiple themes.",
    "",
    "Coverage notes:",
    JSON.stringify(
      coverage.map((c, i) => ({
        id: c.id || `theme-${i + 1}`,
        label: c.label,
        note: c.note,
      })),
      null,
      2,
    ),
    "",
    "Their words:",
    transcript.map((t, i) => `${i + 1}. ${t.slice(0, 2000)}`).join("\n\n"),
  ].join("\n");

  const parsed = (await haikuJson(system, user, 3500)) as Record<
    string,
    unknown
  >;
  const rawOut = Array.isArray(parsed.sections) ? parsed.sections : [];
  const sections: Array<{
    promptId: string | null;
    heading: string;
    text: string;
  }> = [];
  for (let i = 0; i < rawOut.length; i++) {
    const row = rawOut[i];
    if (!row || typeof row !== "object") continue;
    const o = row as Record<string, unknown>;
    const text = typeof o.text === "string" ? o.text.trim() : "";
    if (!text) continue;
    const id = typeof o.id === "string" ? o.id.trim() : "";
    const heading =
      typeof o.heading === "string" && o.heading.trim()
        ? o.heading.trim().slice(0, 48)
        : "Chapter";
    sections.push({
      promptId: !id || id === "opening" ? null : id.slice(0, 80),
      heading,
      text: text.slice(0, 8000),
    });
    if (sections.length >= 40) break;
  }
  // Fallback: single story blob if the model ignored sections.
  if (sections.length === 0) {
    const story =
      typeof parsed.story === "string" ? parsed.story.trim().slice(0, 12000) : "";
    if (!story) return json(500, { error: "No story returned" });
    sections.push({ promptId: null, heading: "Opening", text: story });
  }
  const story = sections.map((s) => s.text).join("\n\n").trim();
  return json(200, { story, sections });
}

/* ------------------------------------------------------------------------
 * Story by topic (consciously-story-by-topic): POST /manifest/story/topics
 * ---------------------------------------------------------------------- */

/** Pack §8 — used as given. */
const AUDACIOUS_SYSTEM = `You rewrite lines from a person's description of the life they want, to make them more audacious.

For each line:
- Keep the same direction: the same domain, people, places and values. Amplify what they already want; never replace it or add new ambitions the line doesn't imply.
- Scale the outcome up by one big step (roughly 3–10x): local → national, rented → owned, some → many, occasional → regular.
- Use one concrete, specific detail that shows the bigger outcome, rather than stacking adjectives.
- Write in the present tense, as already true, stated positively (say what is, not what isn't). No hedging: no "maybe", "hopefully", "one day", "will".
- Keep the person's own voice and point of view (first person stays first person).
- Keep the length similar: at most 1.5x the original, and one sentence stays one sentence.
- Keep the emotional tone of the line. Calm stays calm, joyful stays joyful. No hype words ("incredible", "massive", "epic").
- Avoid clichés (private jets, mansions, fame, celebrity, "millionaire") unless the original line already points that way.
- Fix grammar.

Return each rewritten line only, in the same order.`;

const POSITIVE_SYSTEM = `You rewrite single lines from a person's description of the life they want, so each one says what IS, positively, in the present tense.

For each line:
- It was flagged as NEGATIVE (framed as what isn't: don't, no more, never, not, stop, no longer, without) or HEDGING (maybe, hopefully, one day, I'll try, I want to, I hope, I wish, or the future tense).
- Rewrite it as already true, in the present tense, stated positively: say what is and move towards what they want. Example: "I don't do market stalls any more" → "My work sells through shops I love" (never "I no longer do market stalls").
- No negation words at all (not, never, no, don't, without, no longer, stop, nothing). No hedging (maybe, hopefully, one day, try, want to, hope, wish). No future tense (will, 'll, going to).
- Keep the person's own voice and point of view (first person stays first person) and their own words where you can.
- Keep the same subject, people and places. Don't add new ambitions, details or numbers.
- Keep the length similar; one sentence stays one sentence. Fix grammar.`;

function linesIn(raw: unknown): Array<{ id: string; text: string; type?: string }> {
  return (Array.isArray(raw) ? raw : [])
    .filter((r): r is Record<string, unknown> => Boolean(r && typeof r === "object"))
    .map((r) => ({
      id: typeof r.id === "string" ? r.id.slice(0, 120) : "",
      text: typeof r.text === "string" ? r.text.trim().slice(0, 1200) : "",
      type: typeof r.type === "string" ? r.type : undefined,
    }))
    .filter((r) => r.id && r.text)
    .slice(0, 120);
}

function rewritesOut(
  lines: Array<{ id: string }>,
  parsed: Record<string, unknown>,
): Record<string, string> {
  const arr = Array.isArray(parsed.lines) ? parsed.lines : [];
  const out: Record<string, string> = {};
  lines.forEach((l, i) => {
    const v = arr[i];
    const text =
      typeof v === "string"
        ? v
        : v && typeof v === "object" && typeof (v as Record<string, unknown>).text === "string"
          ? ((v as Record<string, unknown>).text as string)
          : "";
    const clean = text.replace(/^\s*\d+[.)]\s*/, "").trim();
    if (clean) out[l.id] = clean.slice(0, 1500);
  });
  return out;
}

async function handleTopics(
  body: Record<string, unknown>,
): Promise<APIGatewayProxyStructuredResultV2> {
  const op = typeof body.op === "string" ? body.op : "";

  if (op === "file") {
    const topics = PREPARE_CORE_TOPICS;
    const blocks = (Array.isArray(body.blocks) ? body.blocks : [])
      .filter((b): b is Record<string, unknown> => Boolean(b && typeof b === "object"))
      .map((b) => ({
        id: typeof b.id === "string" ? b.id.slice(0, 80) : "",
        sentences: (Array.isArray(b.sentences) ? b.sentences : [])
          .filter((s): s is string => typeof s === "string")
          .map((s) => s.slice(0, 1200))
          .slice(0, 200),
      }))
      .filter((b) => b.id && b.sentences.length)
      .slice(0, 80);
    if (blocks.length === 0) return json(400, { error: "blocks required" });
    const hint =
      typeof body.hintTopicId === "string" &&
      topics.some((t) => t.id === body.hintTopicId)
        ? body.hintTopicId
        : null;
    const system =
      "You file a person's own words about the life they want under story topics. Return ONLY valid JSON.";
    const user = [
      "Topics (use these ids exactly):",
      topics.map((t) => `- ${t.id}: ${t.label}`).join("\n"),
      "",
      "For every numbered sentence in every block, give the id of the ONE topic it is most about.",
      "Never rewrite, merge or drop sentences — only assign a topic id to each, in order.",
      "A sentence that continues the previous one's subject gets the same topic.",
      hint
        ? `They were asked about "${topics.find((t) => t.id === hint)?.label}" — prefer "${hint}" when a sentence could fit several topics.`
        : "",
      'JSON shape: {"assignments":{"<block id>":["work","work","money"]}} — one id per sentence, same count and order.',
      "",
      ...blocks.map(
        (b) =>
          `### block [${b.id}]\n${b.sentences.map((s, i) => `${i + 1}. ${s}`).join("\n")}`,
      ),
    ]
      .filter((l) => l !== "")
      .join("\n");
    const parsed = (await haikuJson(system, user, 3000)) as Record<string, unknown>;
    const raw =
      parsed.assignments && typeof parsed.assignments === "object"
        ? (parsed.assignments as Record<string, unknown>)
        : {};
    const valid = new Set(topics.map((t) => t.id));
    const assignments: Record<string, Array<string | null>> = {};
    for (const b of blocks) {
      const row = Array.isArray(raw[b.id]) ? (raw[b.id] as unknown[]) : [];
      assignments[b.id] = b.sentences.map((_, i) => {
        const v = row[i];
        return typeof v === "string" && valid.has(v) ? v : hint;
      });
    }
    return json(200, { assignments });
  }

  if (op === "positive" || op === "audacious") {
    const lines = linesIn(body.lines);
    if (lines.length === 0) return json(200, { rewrites: {} });
    const retry = body.retry === true;
    const system = op === "audacious" ? AUDACIOUS_SYSTEM : POSITIVE_SYSTEM;
    const user = [
      op === "positive"
        ? lines
            .map((l, i) => `${i + 1}. [${(l.type ?? "hedging").toUpperCase()}] ${l.text}`)
            .join("\n")
        : lines.map((l, i) => `${i + 1}. ${l.text}`).join("\n"),
      "",
      retry
        ? "Your last rewrite of these still had a negation, a hedge or the future tense. Remove every one of them."
        : "",
      `Reply ONLY with JSON: {"lines":["rewrite 1","rewrite 2", …]} — exactly ${lines.length} strings, same order.`,
    ]
      .filter(Boolean)
      .join("\n");
    const parsed = (await haikuJson(
      [{ type: "text", text: system, cache_control: { type: "ephemeral" } }],
      user,
      Math.min(6000, 300 + lines.length * 160),
    )) as Record<string, unknown>;
    return json(200, { rewrites: rewritesOut(lines, parsed) });
  }

  if (op === "prepare") {
    const topicRaw =
      body.topic && typeof body.topic === "object"
        ? (body.topic as Record<string, unknown>)
        : {};
    const topicId = typeof topicRaw.id === "string" ? topicRaw.id : "";
    const topic = PREPARE_CORE_TOPICS.find((t) => t.id === topicId);
    if (!topic) return json(400, { error: "topic required" });
    const strList = (raw: unknown) =>
      (Array.isArray(raw) ? raw : [])
        .filter((s): s is string => typeof s === "string" && Boolean(s.trim()))
        .map((s) => s.trim().slice(0, 4000))
        .slice(0, 60);
    const notes = strList(body.notes);
    const newNotes = strList(body.newNotes);
    const mode = body.mode === "append" ? "append" : "rebuild";
    const existingText =
      typeof body.existingText === "string" ? body.existingText.trim().slice(0, 12000) : "";
    if (mode === "rebuild" && notes.length === 0) {
      return json(400, { error: "notes required" });
    }
    if (mode === "append" && (newNotes.length === 0 || !existingText)) {
      return json(400, { error: "newNotes and existingText required" });
    }
    const voice = body.voice === "first" ? "first" : "third";
    const name =
      typeof body.firstName === "string" && body.firstName.trim()
        ? body.firstName.trim()
        : "They";
    const pronouns = parseStoryPronouns(body.pronouns);
    const voiceRule =
      voice === "first"
        ? 'Write in the FIRST person ("I…", "my…"), as the person speaking about their own life.'
        : `Write in the THIRD person, by first name (${name}). ${pronounComposeCue(name, pronouns)}`;
    const system =
      "You turn a person's own notes about the life they want into narration for one topic of their story. Return ONLY valid JSON.";
    const rules = [
      voiceRule,
      "Do only these things: fix grammar, spelling and punctuation; set the point of view; join the notes into flowing prose.",
      "Keep the meaning and framing of every line exactly as written. Do not make negative or hedged lines positive, do not raise ambition, do not upgrade adjectives.",
      "Keep everything: every detail, name, number and image. Never add details they didn't give. Keep their order.",
      "Never mention the topic name or address the listener.",
    ].join("\n");
    const user =
      mode === "append"
        ? [
            rules,
            "",
            `Topic: ${topic.label}`,
            "This section is already narrated and stays exactly as it is:",
            `"""${existingText}"""`,
            "",
            "Write ONLY the new sentences to add after it, from these new notes, so they read on naturally from the existing text:",
            newNotes.map((n, i) => `${i + 1}. ${n}`).join("\n"),
            "",
            'JSON shape: {"text":"the new sentences only"}',
          ].join("\n")
        : [
            rules,
            "",
            `Topic: ${topic.label}`,
            "Notes:",
            notes.map((n, i) => `${i + 1}. ${n}`).join("\n"),
            "",
            'JSON shape: {"text":"the whole section as prose"}',
          ].join("\n");
    const parsed = (await haikuJson(system, user, 2500)) as Record<string, unknown>;
    const text = typeof parsed.text === "string" ? parsed.text.trim() : "";
    if (!text) return json(502, { error: "No narration returned" });
    return json(200, { text: text.slice(0, 12000) });
  }

  return json(400, { error: "Unknown op" });
}

/** guest-source@ writes are mirrored to guest@ (async, never blocks). */
export const handler = withGuestSourceMirror(handlerImpl, {
  surface: "manifest-story",
});
