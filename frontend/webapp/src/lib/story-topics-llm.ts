/**
 * POST /manifest/story/topics (consciously-story-by-topic):
 *   op "file"      — assign each sentence of a block to one of the 8 topics
 *   op "positive"  — present-tense positive rewrites for flagged lines
 *   op "audacious" — the pack §8 audacious rewrite, once per line
 *   op "prepare"   — one topic's narration section (rebuild, or lines to append)
 */

import {
  getMedimadeApiBase,
  medimadeApiAuthHeaders,
  medimadeFetch,
} from "@/lib/medimade-api";
import {
  isStoryTopicId,
  type StoryNarrationVoice,
  type StoryTopicId,
} from "@/lib/manifesto-story";
import type { AccountPronouns } from "@/lib/story-pronouns";
import { STORY_TOPICS, splitIntoLines } from "@/lib/story-topics";

async function postTopics(
  body: Record<string, unknown>,
  timeoutMs = 28_000,
): Promise<Record<string, unknown>> {
  const base = getMedimadeApiBase();
  if (!base) throw new Error("Story service isn’t available right now.");
  const controller = new AbortController();
  const timer = window.setTimeout(() => controller.abort(), timeoutMs);
  try {
    const res = await medimadeFetch(`${base}/manifest/story/topics`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        ...medimadeApiAuthHeaders(),
      },
      body: JSON.stringify(body),
      signal: controller.signal,
    });
    const data = (await res.json().catch(() => ({}))) as Record<string, unknown>;
    if (!res.ok) {
      throw new Error(
        typeof data.error === "string" && data.error
          ? data.error
          : "Couldn’t reach the story service. Try again.",
      );
    }
    return data;
  } finally {
    window.clearTimeout(timer);
  }
}

export type FileBlockIn = { id: string; text: string };

/**
 * Split each block into sentences and file every sentence under a topic.
 * Words are never changed: the model only returns a topic per sentence.
 */
export async function fileStoryBlocksIntoTopics(opts: {
  blocks: FileBlockIn[];
  hintTopicId?: StoryTopicId | null;
}): Promise<Record<string, { sentences: string[]; topics: Array<StoryTopicId | null> }>> {
  const prepared = opts.blocks
    .map((b) => ({ id: b.id, sentences: splitIntoLines(b.text) }))
    .filter((b) => b.sentences.length > 0);
  const out: Record<string, { sentences: string[]; topics: Array<StoryTopicId | null> }> = {};
  if (prepared.length === 0) return out;
  const data = await postTopics(
    {
      op: "file",
      blocks: prepared,
      ...(opts.hintTopicId ? { hintTopicId: opts.hintTopicId } : {}),
      topics: STORY_TOPICS.map((t) => ({ id: t.id, label: t.label })),
    },
    45_000,
  );
  const assignments =
    data.assignments && typeof data.assignments === "object"
      ? (data.assignments as Record<string, unknown>)
      : {};
  for (const b of prepared) {
    const raw = Array.isArray(assignments[b.id]) ? (assignments[b.id] as unknown[]) : [];
    out[b.id] = {
      sentences: b.sentences,
      topics: b.sentences.map((_, i) => (isStoryTopicId(raw[i]) ? raw[i] : null)),
    };
  }
  return out;
}

export async function positiveStoryRewrites(
  lines: Array<{ key: string; text: string; flag: "negative" | "hedging" }>,
  opts?: { retry?: boolean },
): Promise<Record<string, string>> {
  if (lines.length === 0) return {};
  const data = await postTopics({
    op: "positive",
    lines: lines.map((l) => ({ id: l.key, text: l.text, type: l.flag })),
    ...(opts?.retry ? { retry: true } : {}),
  });
  return readRewrites(data, lines.map((l) => l.key));
}

export async function audaciousStoryRewrites(
  lines: Array<{ key: string; text: string }>,
  opts?: { retry?: boolean },
): Promise<Record<string, string>> {
  if (lines.length === 0) return {};
  const data = await postTopics(
    {
      op: "audacious",
      lines: lines.map((l) => ({ id: l.key, text: l.text })),
      ...(opts?.retry ? { retry: true } : {}),
    },
    45_000,
  );
  return readRewrites(data, lines.map((l) => l.key));
}

function readRewrites(
  data: Record<string, unknown>,
  keys: string[],
): Record<string, string> {
  const raw =
    data.rewrites && typeof data.rewrites === "object"
      ? (data.rewrites as Record<string, unknown>)
      : {};
  const out: Record<string, string> = {};
  for (const k of keys) {
    const v = raw[k];
    if (typeof v === "string" && v.trim()) out[k] = v.trim();
  }
  return out;
}

/** One topic's narration: full section text (rebuild) or only the lines to add (append). */
export async function prepareStoryTopicSection(opts: {
  topicId: StoryTopicId;
  mode: "rebuild" | "append";
  notes: string[];
  newNotes?: string[];
  existingText?: string;
  voice: StoryNarrationVoice;
  firstName: string;
  pronouns: AccountPronouns;
}): Promise<string> {
  const label = STORY_TOPICS.find((t) => t.id === opts.topicId)?.label ?? opts.topicId;
  const data = await postTopics(
    {
      op: "prepare",
      topic: { id: opts.topicId, label },
      mode: opts.mode,
      notes: opts.notes,
      ...(opts.newNotes ? { newNotes: opts.newNotes } : {}),
      ...(opts.existingText ? { existingText: opts.existingText } : {}),
      voice: opts.voice,
      firstName: opts.firstName,
      pronouns: opts.pronouns,
    },
    28_000,
  );
  const text = typeof data.text === "string" ? data.text.trim() : "";
  if (!text) throw new Error("Couldn’t prepare every topic. Try again.");
  return text;
}
