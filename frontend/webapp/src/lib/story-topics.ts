/**
 * Manifest › Story by topic (consciously-story-by-topic): the eight core topics,
 * Input notes per topic, "new since the last prepare" tracking, and the plan
 * for which narration sections a prepare reuses, extends or rebuilds.
 */

import { STORY_CHAT_CORE } from "@/lib/manifesto-story-chat-questions";
import {
  STORY_TOPIC_IDS,
  countWords,
  hashStorySectionText,
  isStoryTopicId,
  versionSections,
  type ManifestoStoryStoreV1,
  type StoryNarrationVoice,
  type StoryTopicId,
  type StoryTopicNoteSource,
  type StoryTopicNoteV1,
  type StoryVersion,
  type StoryVersionSection,
} from "@/lib/manifesto-story";

export type StoryTopic = { id: StoryTopicId; label: string };

/** Pack §1 order and names (chat core labels, with the curly apostrophe). */
export const STORY_TOPICS: readonly StoryTopic[] = STORY_TOPIC_IDS.map((id) => {
  const core = STORY_CHAT_CORE.find((q) => q.id === id);
  return { id, label: (core?.label ?? id).replace(/'/g, "\u2019") };
});

export function storyTopicLabel(id: string | null | undefined): string {
  return STORY_TOPICS.find((t) => t.id === id)?.label ?? "";
}

/** "Add more about your work" — the topic name in lower case. */
export function storyTopicLower(id: StoryTopicId): string {
  const label = storyTopicLabel(id);
  return label.charAt(0).toLowerCase() + label.slice(1);
}

export function newTopicNoteId(): string {
  if (typeof crypto !== "undefined" && "randomUUID" in crypto) {
    return `tn_${crypto.randomUUID()}`;
  }
  return `tn_${Date.now().toString(16)}_${Math.random().toString(16).slice(2)}`;
}

export function notesForTopic(
  notes: readonly StoryTopicNoteV1[],
  topicId: StoryTopicId,
): StoryTopicNoteV1[] {
  return notes
    .filter((n) => n.topicId === topicId && n.text.trim())
    .sort((a, b) => (Date.parse(a.createdAt) || 0) - (Date.parse(b.createdAt) || 0));
}

export function topicWordCount(notes: readonly StoryTopicNoteV1[]): number {
  return notes.reduce((n, note) => n + countWords(note.text), 0);
}

/** A topic counts as covered when it has at least one note. */
export function topicsCoveredCount(notes: readonly StoryTopicNoteV1[]): number {
  return STORY_TOPICS.filter((t) => notesForTopic(notes, t.id).length > 0).length;
}

/** New = added or edited since the last prepare. */
export function topicNoteIsNew(note: StoryTopicNoteV1): boolean {
  return !note.processedHash || note.processedHash !== hashStorySectionText(note.text);
}

export function topicNoteSourceLabel(source: StoryTopicNoteSource): string {
  if (source === "chat") return "Said in chat";
  if (source === "voice") return "Said aloud";
  return "Typed";
}

export function formatTopicNoteDate(iso: string): string {
  try {
    const d = new Date(iso);
    if (Number.isNaN(d.getTime())) return "";
    return d.toLocaleDateString("en-GB", { day: "numeric", month: "short" });
  } catch {
    return "";
  }
}

/** Version sections keyed by topic id (non-topic legacy sections are skipped). */
function topicSectionsOf(
  version: StoryVersion | null | undefined,
): Map<StoryTopicId, StoryVersionSection> {
  const out = new Map<StoryTopicId, StoryVersionSection>();
  if (!version) return out;
  for (const s of versionSections(version)) {
    if (isStoryTopicId(s.promptId) && !out.has(s.promptId)) out.set(s.promptId, s);
  }
  return out;
}

export type TopicPrepareMode = "reuse" | "append" | "rebuild";

export type TopicPreparePlanRow = {
  topicId: StoryTopicId;
  mode: TopicPrepareMode;
  notes: StoryTopicNoteV1[];
  /** Section from the base version (reuse / append). */
  base: StoryVersionSection | null;
};

/**
 * Per topic, what a prepare has to do against the base (active) version:
 *  - reuse: every note processed and already in that section → copy as is
 *  - append: only brand-new notes → keep the section text, add the new lines
 *  - rebuild: a note was edited/removed, the voice changed, or no section yet
 */
export function planTopicPrepare(
  store: ManifestoStoryStoreV1,
  base: StoryVersion | null | undefined,
  voice: StoryNarrationVoice,
): TopicPreparePlanRow[] {
  const sections = topicSectionsOf(base);
  const voiceSame = Boolean(base) && (base?.narrationVoice ?? "third") === voice;
  const rows: TopicPreparePlanRow[] = [];
  for (const t of STORY_TOPICS) {
    const notes = notesForTopic(store.topicNotes, t.id);
    if (notes.length === 0) continue;
    const sec = sections.get(t.id) ?? null;
    if (!sec || !voiceSame || !sec.noteIds?.length) {
      rows.push({ topicId: t.id, mode: "rebuild", notes, base: sec });
      continue;
    }
    const inSection = new Set(sec.noteIds);
    const present = new Set(notes.map((n) => n.id));
    const removed = sec.noteIds.some((id) => !present.has(id));
    const edited = notes.some((n) => inSection.has(n.id) && topicNoteIsNew(n));
    const added = notes.filter((n) => !inSection.has(n.id));
    if (removed || edited) {
      rows.push({ topicId: t.id, mode: "rebuild", notes, base: sec });
    } else if (added.length > 0) {
      rows.push({ topicId: t.id, mode: "append", notes, base: sec });
    } else {
      rows.push({ topicId: t.id, mode: "reuse", notes, base: sec });
    }
  }
  return rows;
}

/**
 * Topics whose Input changed since `version` was prepared (new / edited notes,
 * or notes removed from a prepared section). Drives the "Prepare again" hint.
 */
export function staleStoryTopicIds(
  store: ManifestoStoryStoreV1,
  version: StoryVersion | null | undefined,
): StoryTopicId[] {
  if (!version) return [];
  const sections = topicSectionsOf(version);
  const present = new Set(store.topicNotes.map((n) => n.id));
  const out: StoryTopicId[] = [];
  for (const t of STORY_TOPICS) {
    const notes = notesForTopic(store.topicNotes, t.id);
    const anyNew = notes.some(topicNoteIsNew);
    const sec = sections.get(t.id);
    const removed = Boolean(sec?.noteIds?.some((id) => !present.has(id)));
    if (anyNew || removed) out.push(t.id);
  }
  return out;
}

/* ------------------------------------------------------------ lines */

export type TextLineSpan = { start: number; end: number; text: string };

/**
 * Sentence-level "lines" of a note with their offsets, so a single line can be
 * swapped for its rewrite without touching the rest of the note.
 */
export function splitIntoLineSpans(text: string): TextLineSpan[] {
  const out: TextLineSpan[] = [];
  const re = /[^.!?\n]+(?:[.!?]+["”’')\]]*|(?=\n)|$)/g;
  let m: RegExpExecArray | null;
  while ((m = re.exec(text))) {
    const raw = m[0];
    const lead = raw.length - raw.trimStart().length;
    const trimmed = raw.trim();
    if (!trimmed || !/[A-Za-z0-9]/.test(trimmed)) continue;
    const start = m.index + lead;
    out.push({ start, end: start + trimmed.length, text: trimmed });
  }
  return out;
}

export function splitIntoLines(text: string): string[] {
  return splitIntoLineSpans(text).map((s) => s.text);
}

export type NewStoryLine = {
  /** `${noteId}:${index}` */
  key: string;
  noteId: string;
  topicId: StoryTopicId;
  index: number;
  text: string;
};

/** Every line of every new note, in topic order. */
export function newStoryLines(store: ManifestoStoryStoreV1): NewStoryLine[] {
  const out: NewStoryLine[] = [];
  for (const t of STORY_TOPICS) {
    for (const note of notesForTopic(store.topicNotes, t.id)) {
      if (!topicNoteIsNew(note)) continue;
      splitIntoLines(note.text).forEach((text, index) => {
        out.push({ key: `${note.id}:${index}`, noteId: note.id, topicId: t.id, index, text });
      });
    }
  }
  return out;
}

/** Note text with accepted line rewrites applied — narration only, never saved to Input. */
export function noteTextForNarration(
  note: StoryTopicNoteV1,
  rewrites: Readonly<Record<string, string>>,
): string {
  const spans = splitIntoLineSpans(note.text);
  let text = note.text;
  for (let i = spans.length - 1; i >= 0; i--) {
    const rw = rewrites[`${note.id}:${i}`]?.trim();
    if (!rw) continue;
    const s = spans[i]!;
    text = text.slice(0, s.start) + rw + text.slice(s.end);
  }
  return text;
}

/** First line of a topic's Input, for the one-line preview on the topic row. */
export function topicFirstLine(notes: readonly StoryTopicNoteV1[]): string {
  const first = notes[0]?.text ?? "";
  return first.split("\n").map((l) => l.trim()).find(Boolean) ?? "";
}

/**
 * Rewrites for {@link noteTextForNarration}: rewrites accepted by earlier
 * prepares (kept on the note by original line) plus this run's accepted ones.
 */
export function narrationRewritesFor(
  notes: readonly StoryTopicNoteV1[],
  accepted: Readonly<Record<string, string>>,
): Record<string, string> {
  const out: Record<string, string> = {};
  for (const note of notes) {
    const saved = note.lineRewrites;
    if (!saved) continue;
    splitIntoLineSpans(note.text).forEach((span, i) => {
      const rw = saved[span.text];
      if (rw) out[`${note.id}:${i}`] = rw;
    });
  }
  return { ...out, ...accepted };
}

/** Keep this run's accepted rewrites on their notes (by original line), narration only. */
export function saveAcceptedLineRewrites(
  store: ManifestoStoryStoreV1,
  accepted: Readonly<Record<string, string>>,
): ManifestoStoryStoreV1 {
  const byNote = new Map<string, Record<string, string>>();
  for (const [key, rw] of Object.entries(accepted)) {
    const cut = key.lastIndexOf(":");
    if (cut < 0) continue;
    const noteId = key.slice(0, cut);
    const index = Number(key.slice(cut + 1));
    const note = store.topicNotes.find((n) => n.id === noteId);
    const line = note ? splitIntoLineSpans(note.text)[index]?.text : undefined;
    if (!line) continue;
    byNote.set(noteId, { ...(byNote.get(noteId) ?? {}), [line]: rw });
  }
  if (byNote.size === 0) return store;
  return {
    ...store,
    topicNotes: store.topicNotes.map((n) => {
      const add = byNote.get(n.id);
      if (!add) return n;
      const present = new Set(splitIntoLines(n.text));
      const kept = Object.fromEntries(
        Object.entries(n.lineRewrites ?? {}).filter(([line]) => present.has(line)),
      );
      return { ...n, lineRewrites: { ...kept, ...add } };
    }),
  };
}

/**
 * Prepared narration pasted into the old draft ("Sam wakes before…") rather
 * than the user's own first-person words. Never shown as Input.
 */
export function looksLikePreparedNarration(text: string, firstName: string): boolean {
  const t = text.trim();
  if (!t) return false;
  const name = firstName.trim();
  if (name && name.toLowerCase() !== "you") {
    const re = new RegExp(`^${name.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}\\b`, "i");
    if (re.test(t)) return true;
  }
  if (/^sam\b/i.test(t)) return true;
  const sample = t.slice(0, 1200);
  const firstPerson = (sample.match(/\b(I|I'm|I’m|I've|I’ve|my|me|mine)\b/g) ?? []).length;
  return firstPerson === 0 && /^[A-Z][a-z]+ [a-z]+s\b/.test(t);
}

/** After a successful prepare: every covered note is processed at its current text. */
export function markTopicNotesProcessed(
  store: ManifestoStoryStoreV1,
  covered: ReadonlyMap<string, string>,
): ManifestoStoryStoreV1 {
  return {
    ...store,
    topicNotes: store.topicNotes.map((n) => {
      const text = covered.get(n.id);
      if (text === undefined || text !== n.text) return n;
      return { ...n, processedHash: hashStorySectionText(text) };
    }),
  };
}

/** Group sentences that share a topic into notes, keeping the words exactly. */
export function notesFromTopicAssignments(opts: {
  sentences: string[];
  topics: Array<StoryTopicId | null>;
  fallbackTopic: StoryTopicId;
  source: StoryTopicNoteSource;
  createdAt: string;
  fromMessageId?: string;
}): StoryTopicNoteV1[] {
  const out: StoryTopicNoteV1[] = [];
  let lastTopic: StoryTopicId | null = null;
  opts.sentences.forEach((sentence, i) => {
    const text = sentence.trim();
    if (!text) return;
    const topic = opts.topics[i] ?? lastTopic ?? opts.fallbackTopic;
    const prev = out[out.length - 1];
    if (prev && prev.topicId === topic) {
      prev.text = `${prev.text} ${text}`;
    } else {
      out.push({
        id: newTopicNoteId(),
        topicId: topic,
        text,
        source: opts.source,
        createdAt: opts.createdAt,
        updatedAt: opts.createdAt,
        ...(opts.fromMessageId ? { fromMessageId: opts.fromMessageId } : {}),
      });
    }
    lastTopic = topic;
  });
  return out;
}
