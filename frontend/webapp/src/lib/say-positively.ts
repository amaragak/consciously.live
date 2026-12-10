import { CLAUDE_HAIKU_55_MODEL_ID } from "@/lib/claude-pricing";
import {
  readAccountLocalStorage,
  writeAccountLocalStorage,
} from "@/lib/account-scoped-storage";
import {
  loadIdeateManifestoStore,
  saveIdeateManifestoManual,
} from "@/lib/ideate-manifesto";
import {
  loadManifestoStoryStore,
  saveManifestoStoryStore,
} from "@/lib/manifesto-story";
import { storyChatQuestionById } from "@/lib/manifesto-story-chat-questions";
import { streamMedimadeChat } from "@/lib/medimade-api";
import {
  loadIdeateStore,
  saveIdeateStore,
} from "@/lib/plan-ideate-store";
import { ensureTracker } from "@/lib/tracker-items";

const STORE_KEY = "mm_say_positively_v1";
const SCAN_KEY = "mm_say_positively_initial_scan_v1";
const CHANGE_EVENT = "mm-say-positively-changed";

export type SayPositivelyKind =
  | "manifesto"
  | "dream"
  | "moment"
  | "tracker"
  | "story";

export type SayPositivelyCandidate = {
  sourceKey: string;
  kind: SayPositivelyKind;
  sourceId: string;
  text: string;
  question?: string;
  eyebrow: string;
};

export type SayPositivelyFinding = SayPositivelyCandidate & {
  suggestion: string;
  wordingHash: string;
};

type SayPositivelyStore = {
  v: 1;
  findings: SayPositivelyFinding[];
  dismissedHashes: string[];
};

const EMPTY: SayPositivelyStore = {
  v: 1,
  findings: [],
  dismissedHashes: [],
};

function hashText(value: string): string {
  let hash = 2166136261;
  for (let i = 0; i < value.length; i += 1) {
    hash ^= value.charCodeAt(i);
    hash = Math.imul(hash, 16777619);
  }
  return (hash >>> 0).toString(36);
}

export function sayPositivelyWordingHash(
  text: string,
  question?: string,
): string {
  return hashText(
    `${question?.trim().toLowerCase() ?? ""}\n${text.trim().toLowerCase()}`,
  );
}

function normalizeStore(raw: string | null): SayPositivelyStore {
  if (!raw) return EMPTY;
  try {
    const parsed = JSON.parse(raw) as Partial<SayPositivelyStore>;
    const findings = Array.isArray(parsed.findings)
      ? parsed.findings.filter(
          (row): row is SayPositivelyFinding =>
            Boolean(
              row &&
                typeof row.sourceKey === "string" &&
                typeof row.sourceId === "string" &&
                typeof row.text === "string" &&
                typeof row.suggestion === "string" &&
                typeof row.wordingHash === "string",
            ),
        )
      : [];
    const dismissedHashes = Array.isArray(parsed.dismissedHashes)
      ? parsed.dismissedHashes.filter(
          (hash): hash is string => typeof hash === "string",
        )
      : [];
    return { v: 1, findings, dismissedHashes };
  } catch {
    return EMPTY;
  }
}

function loadStore(): SayPositivelyStore {
  return normalizeStore(readAccountLocalStorage(STORE_KEY));
}

function saveStore(store: SayPositivelyStore): void {
  writeAccountLocalStorage(
    STORE_KEY,
    JSON.stringify({
      v: 1,
      findings: store.findings.slice(0, 300),
      dismissedHashes: [...new Set(store.dismissedHashes)].slice(-1000),
    }),
  );
  if (typeof window !== "undefined") {
    window.dispatchEvent(new Event(CHANGE_EVENT));
  }
}

export function loadSayPositivelyFindings(): SayPositivelyFinding[] {
  const store = loadStore();
  const dismissed = new Set(store.dismissedHashes);
  return store.findings.filter(
    (finding) => !dismissed.has(finding.wordingHash),
  );
}

export function subscribeSayPositively(listener: () => void): () => void {
  if (typeof window === "undefined") return () => undefined;
  window.addEventListener(CHANGE_EVENT, listener);
  window.addEventListener("storage", listener);
  return () => {
    window.removeEventListener(CHANGE_EVENT, listener);
    window.removeEventListener("storage", listener);
  };
}

function replaceFinding(
  sourceKey: string,
  finding: SayPositivelyFinding | null,
): void {
  const store = loadStore();
  const findings = store.findings.filter((row) => row.sourceKey !== sourceKey);
  if (finding && !store.dismissedHashes.includes(finding.wordingHash)) {
    findings.push(finding);
  }
  saveStore({ ...store, findings });
}

export function dismissSayPositivelyFinding(
  finding: SayPositivelyFinding,
): void {
  const store = loadStore();
  saveStore({
    ...store,
    findings: store.findings.filter(
      (row) => row.sourceKey !== finding.sourceKey,
    ),
    dismissedHashes: [...store.dismissedHashes, finding.wordingHash],
  });
}

export function resolveSayPositivelyFinding(sourceKey: string): void {
  replaceFinding(sourceKey, null);
}

export function collectSayPositivelyCandidates(): SayPositivelyCandidate[] {
  const candidates: SayPositivelyCandidate[] = [];
  const manifesto = loadIdeateManifestoStore().text.trim();
  if (manifesto) {
    candidates.push({
      sourceKey: "manifesto",
      kind: "manifesto",
      sourceId: "manifesto",
      text: manifesto,
      eyebrow: "MANIFESTO",
    });
  }

  const ideate = loadIdeateStore();
  const trackerItems = ensureTracker(ideate).trackerItems ?? [];
  for (const dream of ideate.dreams) {
    const area = dream.title.trim().toUpperCase() || "LIFE AREA";
    if (dream.dreamText.trim()) {
      candidates.push({
        sourceKey: `dream:${dream.id}`,
        kind: "dream",
        sourceId: dream.id,
        text: dream.dreamText.trim(),
        question: "What does this look like when it’s working?",
        eyebrow: `${area} · DREAM`,
      });
    }
    if (dream.visionText.trim()) {
      candidates.push({
        sourceKey: `moment:${dream.id}`,
        kind: "moment",
        sourceId: dream.id,
        text: dream.visionText.trim(),
        question:
          "What is the concrete moment when it has happened — where are you, what are you doing, and how does it feel?",
        eyebrow: `${area} · MOMENT`,
      });
    }
  }

  for (const item of trackerItems) {
    if (item.parentId !== null || !item.title.trim()) continue;
    const area =
      ideate.dreams
        .find((dream) => dream.id === item.lifeAreaId)
        ?.title.trim()
        .toUpperCase() || "TRACKER";
    candidates.push({
      sourceKey: `tracker:${item.id}`,
      kind: "tracker",
      sourceId: item.id,
      text: item.title.trim(),
      question: "What is the top-level goal you want to achieve?",
      eyebrow: `${area} · GOAL`,
    });
  }

  const story = loadManifestoStoryStore();
  for (const coverage of story.chatIntake?.coverage ?? []) {
    const text = coverage.note.trim();
    if (!text) continue;
    const question = storyChatQuestionById(coverage.questionId);
    candidates.push({
      sourceKey: `story:${coverage.questionId}`,
      kind: "story",
      sourceId: coverage.questionId,
      text,
      question: question?.wording ?? question?.label ?? coverage.questionId,
      eyebrow: "STORY · QUESTION",
    });
  }

  return candidates;
}

type ModelResult = {
  id?: unknown;
  status?: unknown;
  suggestion?: unknown;
};

function parseModelResults(raw: string): ModelResult[] {
  const cleaned = raw
    .trim()
    .replace(/^```(?:json)?\s*/i, "")
    .replace(/\s*```$/, "");
  const start = cleaned.indexOf("[");
  const end = cleaned.lastIndexOf("]");
  if (start < 0 || end < start) return [];
  try {
    const parsed = JSON.parse(cleaned.slice(start, end + 1)) as unknown;
    return Array.isArray(parsed) ? (parsed as ModelResult[]) : [];
  } catch {
    return [];
  }
}

export async function checkSayPositively(
  candidates: SayPositivelyCandidate[],
): Promise<SayPositivelyFinding[]> {
  const unique = candidates
    .filter((row) => row.text.trim())
    .filter(
      (row, index, all) =>
        all.findIndex((other) => other.sourceKey === row.sourceKey) === index,
    );
  if (unique.length === 0) return [];

  const dismissed = new Set(loadStore().dismissedHashes);
  const eligible = unique.filter(
    (row) =>
      !dismissed.has(sayPositivelyWordingHash(row.text, row.question)),
  );
  for (const row of unique) {
    if (!eligible.includes(row)) replaceFinding(row.sourceKey, null);
  }
  if (eligible.length === 0) return [];

  const input = eligible.map((row, index) => ({
    id: index,
    q: row.question ?? "",
    text: row.text,
  }));
  const raw = await streamMedimadeChat(
    {
      meditationStyle: "General",
      journalMode: true,
      claudeModel: CLAUDE_HAIKU_55_MODEL_ID,
      messages: [
        {
          role: "user",
          content:
            "Judge whether each answer is framed positively and toward what the person wants. Always judge an answer with q. If q asks about a negative, obstacle, stress, what stopped, or what is no longer tolerated, return fine even when the answer is negative. Do not flag factual neutral wording. Return only JSON array [{\"id\":number,\"status\":\"fine\"|\"rewrite\",\"suggestion\":\"\"}]. For rewrite, preserve meaning and voice, make it concise, affirmative, and present-tense where natural.\n" +
            JSON.stringify(input),
        },
      ],
    },
    () => undefined,
  );
  const results = parseModelResults(raw);
  const complete =
    results.length === eligible.length &&
    eligible.every((_, index) => {
      const result = results.find((row) => row.id === index);
      return (
        result?.status === "fine" ||
        (result?.status === "rewrite" &&
          typeof result.suggestion === "string" &&
          Boolean(result.suggestion.trim()))
      );
    });
  if (!complete) {
    throw new Error("Incomplete positive-language check");
  }
  const findings: SayPositivelyFinding[] = [];

  eligible.forEach((candidate, index) => {
    const result = results.find((row) => row.id === index);
    const suggestion =
      result?.status === "rewrite" && typeof result.suggestion === "string"
        ? result.suggestion.trim()
        : "";
    if (!suggestion || suggestion === candidate.text.trim()) {
      replaceFinding(candidate.sourceKey, null);
      return;
    }
    const finding: SayPositivelyFinding = {
      ...candidate,
      text: candidate.text.trim(),
      suggestion,
      wordingHash: sayPositivelyWordingHash(
        candidate.text,
        candidate.question,
      ),
    };
    replaceFinding(candidate.sourceKey, finding);
    findings.push(finding);
  });

  return findings;
}

export function hasRunInitialSayPositivelyScan(): boolean {
  return readAccountLocalStorage(SCAN_KEY) === "1";
}

export async function runInitialSayPositivelyScan(): Promise<void> {
  if (hasRunInitialSayPositivelyScan()) return;
  await checkSayPositively(collectSayPositivelyCandidates());
  writeAccountLocalStorage(SCAN_KEY, "1");
}

export function applySayPositivelySuggestion(
  finding: SayPositivelyFinding,
): boolean {
  const nextText = finding.suggestion.trim();
  if (!nextText) return false;

  if (finding.kind === "manifesto") {
    saveIdeateManifestoManual({
      values: [],
      lifeAreaTitles: [],
      text: nextText,
    });
  } else if (finding.kind === "dream" || finding.kind === "moment") {
    const store = loadIdeateStore();
    const dreams = store.dreams.map((dream) =>
      dream.id === finding.sourceId
        ? {
            ...dream,
            ...(finding.kind === "dream"
              ? { dreamText: nextText }
              : { visionText: nextText }),
            updatedAt: new Date().toISOString(),
          }
        : dream,
    );
    if (!dreams.some((dream) => dream.id === finding.sourceId)) return false;
    saveIdeateStore({ ...store, dreams });
  } else if (finding.kind === "tracker") {
    const store = ensureTracker(loadIdeateStore());
    const trackerItems = (store.trackerItems ?? []).map((item) =>
      item.id === finding.sourceId
        ? {
            ...item,
            title: nextText,
            updatedAt: new Date().toISOString(),
            lastTouchedAt: new Date().toISOString(),
          }
        : item,
    );
    if (!trackerItems.some((item) => item.id === finding.sourceId)) return false;
    saveIdeateStore({ ...store, trackerItems });
  } else {
    const store = loadManifestoStoryStore();
    if (!store.chatIntake) return false;
    let changed = false;
    const coverage = store.chatIntake.coverage.map((row) => {
      if (row.questionId !== finding.sourceId) return row;
      changed = true;
      return { ...row, note: nextText };
    });
    if (!changed) return false;
    saveManifestoStoryStore({
      ...store,
      chatIntake: {
        ...store.chatIntake,
        coverage,
        updatedAt: new Date().toISOString(),
      },
    });
  }

  resolveSayPositivelyFinding(finding.sourceKey);
  return true;
}
