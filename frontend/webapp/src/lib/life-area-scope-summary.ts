/**
 * Life-area scope summary (Haiku) — settle ~10 min like journal themes
 * (consciously-chat-suggest-items-cost-v2).
 */

import {
  getMedimadeApiBase,
  medimadeApiAuthHeaders,
  medimadeFetch,
} from "@/lib/medimade-api";
import { isDemoIdeateDream } from "@/lib/ideate-demo-seed";
import { doingItemsForLifeArea } from "@/lib/life-area-doing";
import type { PlanDream } from "@/lib/plan-dreams";
import {
  loadIdeateStore,
  saveIdeateStore,
  upsertDream,
} from "@/lib/plan-ideate-store";
import { itemsForArea, ensureTracker } from "@/lib/tracker-items";

const SETTLE_MS = 10 * 60 * 1000;
const CHECK_MS = 60_000;
let timer: number | null = null;

function sourceKey(dream: PlanDream, store = loadIdeateStore()): string {
  const tracked = ensureTracker(store);
  const tops = itemsForArea(tracked, dream.id)
    .filter((t) => !t.parentId)
    .slice(0, 8)
    .map((t) => t.title.trim())
    .join("|");
  const kids = itemsForArea(tracked, dream.id)
    .filter((t) => t.parentId)
    .slice(0, 12)
    .map((t) => t.title.trim())
    .join("|");
  const doing = doingItemsForLifeArea(store, dream.id)
    .slice(0, 6)
    .map((t) => t.title)
    .join("|");
  return [
    dream.title,
    dream.dreamText?.slice(0, 120) || "",
    dream.description || "",
    tops,
    kids,
    doing,
  ].join("::");
}

async function requestScopeSummary(prompt: string): Promise<string | null> {
  const base = getMedimadeApiBase();
  if (!base) return null;
  try {
    const res = await medimadeFetch(`${base}/heal/ai`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        ...medimadeApiAuthHeaders(),
      },
      body: JSON.stringify({
        action: "suggest",
        type: "other",
        title: "life area scope",
        writing: prompt,
        ask: "One plain line naming what this life area covers (places, topics, bills). Max 16 words. No advice.",
      }),
    });
    if (!res.ok) return null;
    const data = (await res.json()) as { text?: unknown };
    const text = typeof data.text === "string" ? data.text.trim() : "";
    return text.slice(0, 160) || null;
  } catch {
    return null;
  }
}

export async function maybeRefreshLifeAreaScopeSummaries(): Promise<void> {
  const store = loadIdeateStore();
  const now = Date.now();
  let next = store;
  let changed = false;
  for (const dream of store.dreams) {
    if (isDemoIdeateDream(dream) || dream.completedAt) continue;
    if (dream.scopeSummaryUserEdited) continue;
    const updated = Date.parse(dream.updatedAt || dream.createdAt);
    if (!Number.isFinite(updated) || now - updated < SETTLE_MS) continue;
    const key = sourceKey(dream, store);
    if (dream.scopeSummary && dream.scopeSummarySourceKey === key) continue;
    const outline = itemsForArea(ensureTracker(store), dream.id)
      .filter((t) => !t.parentId)
      .slice(0, 6)
      .map((t) => t.title)
      .join(", ");
    const doing = doingItemsForLifeArea(store, dream.id)
      .slice(0, 4)
      .map((t) => t.title)
      .join(", ");
    const prompt = [
      `Name: ${dream.title}`,
      dream.dreamText ? `Dream: ${dream.dreamText.slice(0, 200)}` : "",
      dream.description ? `Description: ${dream.description}` : "",
      outline ? `Tracker: ${outline}` : "",
      doing ? `Doing: ${doing}` : "",
    ]
      .filter(Boolean)
      .join("\n");
    const text = await requestScopeSummary(prompt);
    if (!text) continue;
    next = upsertDream(next, {
      ...dream,
      scopeSummary: text,
      scopeSummaryAt: new Date().toISOString(),
      scopeSummarySourceKey: key,
      scopeSummaryUserEdited: false,
    });
    changed = true;
  }
  if (changed) saveIdeateStore(next);
}

export function startLifeAreaScopeSummaryScheduler(): () => void {
  if (typeof window === "undefined") return () => {};
  const tick = () => {
    void maybeRefreshLifeAreaScopeSummaries();
  };
  tick();
  timer = window.setInterval(tick, CHECK_MS);
  return () => {
    if (timer != null) window.clearInterval(timer);
    timer = null;
  };
}
