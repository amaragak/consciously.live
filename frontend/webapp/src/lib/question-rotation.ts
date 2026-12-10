/**
 * Daily rotating Ideate questions (consciously-manifest-hero-pins-v2).
 * Same day-cycle pattern as quote-rotation.
 */

import {
  readAccountLocalStorage,
  writeAccountLocalStorage,
} from "@/lib/account-scoped-storage";
import type { IdeateReflectionQuestion } from "@/lib/ideate-reflection-questions";

const LS_KEY = "mm_question_cycle_v1";

type CycleState = {
  day: string;
  shown: string[];
  remaining: string[];
  todayId: string;
};

function localDay(d = new Date()): string {
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, "0");
  const day = String(d.getDate()).padStart(2, "0");
  return `${y}-${m}-${day}`;
}

function hashString(s: string): number {
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

function seededShuffle<T>(items: readonly T[], seed: number): T[] {
  const arr = [...items];
  let s = seed || 1;
  for (let i = arr.length - 1; i > 0; i--) {
    s = (Math.imul(s, 1664525) + 1013904223) >>> 0;
    const j = s % (i + 1);
    const tmp = arr[i]!;
    arr[i] = arr[j]!;
    arr[j] = tmp;
  }
  return arr;
}

function readCycle(): CycleState | null {
  if (typeof window === "undefined") return null;
  try {
    const raw = readAccountLocalStorage(LS_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<CycleState>;
    if (
      typeof parsed.day !== "string" ||
      typeof parsed.todayId !== "string" ||
      !Array.isArray(parsed.shown) ||
      !Array.isArray(parsed.remaining)
    ) {
      return null;
    }
    return {
      day: parsed.day,
      todayId: parsed.todayId,
      shown: parsed.shown.filter((id): id is string => typeof id === "string"),
      remaining: parsed.remaining.filter(
        (id): id is string => typeof id === "string",
      ),
    };
  } catch {
    return null;
  }
}

function writeCycle(state: CycleState) {
  if (typeof window === "undefined") return;
  try {
    writeAccountLocalStorage(LS_KEY, JSON.stringify(state));
  } catch {
    /* */
  }
}

function freshCycle(
  questions: readonly IdeateReflectionQuestion[],
  day: string,
): CycleState {
  const order = seededShuffle(
    questions.map((q) => q.id),
    hashString(day),
  );
  const todayId = order[0] ?? "";
  return {
    day,
    todayId,
    shown: todayId ? [todayId] : [],
    remaining: order.slice(1),
  };
}

function syncCycle(
  questions: readonly IdeateReflectionQuestion[],
): CycleState | null {
  if (questions.length === 0) return null;
  const today = localDay();
  const live = new Set(questions.map((q) => q.id));
  let state = readCycle();
  if (!state) {
    state = freshCycle(questions, today);
    writeCycle(state);
    return state;
  }

  state.shown = state.shown.filter((id) => live.has(id));
  state.remaining = state.remaining.filter((id) => live.has(id));
  const known = new Set([...state.shown, ...state.remaining]);
  for (const q of questions) {
    if (!known.has(q.id)) state.remaining.push(q.id);
  }

  if (state.day !== today) {
    if (state.remaining.length === 0) {
      state = freshCycle(questions, today);
    } else {
      const next = state.remaining.shift() ?? "";
      if (next) state.shown.push(next);
      state.todayId = next;
      state.day = today;
    }
  } else if (!live.has(state.todayId)) {
    const next = state.remaining.shift() ?? state.shown[0] ?? "";
    state.todayId = next;
    if (next && !state.shown.includes(next)) state.shown.push(next);
  }

  writeCycle(state);
  return state;
}

export function questionOfDay(
  questions: readonly IdeateReflectionQuestion[],
): IdeateReflectionQuestion | null {
  const state = syncCycle(questions);
  if (!state?.todayId) return null;
  return questions.find((q) => q.id === state.todayId) ?? null;
}

export function advanceQuestionOfDay(
  questions: readonly IdeateReflectionQuestion[],
): IdeateReflectionQuestion | null {
  const state = syncCycle(questions);
  if (!state || questions.length === 0) return null;
  const byId = new Map(questions.map((q) => [q.id, q]));
  if (state.remaining.length === 0) {
    const order = seededShuffle(
      questions.map((q) => q.id),
      hashString(`${state.day}-advance`),
    );
    const withoutCurrent = order.filter((id) => id !== state.todayId);
    const nextId = withoutCurrent[0] ?? state.todayId;
    state.todayId = nextId;
    state.shown = nextId ? [nextId] : [];
    state.remaining = order.filter((id) => id !== nextId);
  } else {
    const next = state.remaining.shift() ?? state.todayId;
    if (state.todayId && !state.shown.includes(state.todayId)) {
      state.shown.push(state.todayId);
    }
    state.todayId = next;
    if (next && !state.shown.includes(next)) state.shown.push(next);
  }
  writeCycle(state);
  return byId.get(state.todayId) ?? null;
}
