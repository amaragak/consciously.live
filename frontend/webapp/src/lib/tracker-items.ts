/**
 * Life-area tracker: one tree of items. Goals and steps migrate in with their ids.
 */

import {
  loadIdeateStore,
  saveIdeateStore,
  upsertSubtask,
  upsertTodo,
  type IdeateStoreV2,
  type IdeateSubtask,
  type IdeateTodo,
} from "@/lib/plan-ideate-store";
import type { PlanDream } from "@/lib/plan-dreams";
import {
  contentTitleSlug,
  looksLikeUuid,
  uniquifySlug,
} from "@/lib/readable-url";

export type TrackerKind = "goal" | "project" | "feature" | "task";
export type TrackerStatus = "not_started" | "doing" | "waiting" | "done";

export type TrackerItem = {
  id: string;
  lifeAreaId: string;
  parentId: string | null;
  sortKey: string;
  title: string;
  /** Readable `/manifest/<area>/tracker/<slug>` segment. */
  urlSlug?: string;
  urlSlugHistory?: string[];
  kind: TrackerKind | null;
  status: TrackerStatus | null;
  waitingOn: string | null;
  due: string | null;
  plan: string | null;
  pinned: boolean;
  completedAt: string | null;
  createdAt: string;
  updatedAt: string;
  lastTouchedAt: string;
  /** Thought this item was added from, when it came from the Thoughts tab. */
  sourceThoughtId?: string | null;
  /** Heal next step that owns this tracker row (consciously-heal-journal-steps). */
  sourceHealItemId?: string | null;
  sourceHealActionId?: string | null;
};

const KINDS: TrackerKind[] = ["goal", "project", "feature", "task"];
const STATUSES: TrackerStatus[] = ["not_started", "doing", "waiting", "done"];

export function parseTrackerItems(raw: unknown): TrackerItem[] {
  if (!Array.isArray(raw)) return [];
  const out: TrackerItem[] = [];
  for (const row of raw) {
    if (!row || typeof row !== "object") continue;
    const o = row as Record<string, unknown>;
    if (typeof o.id !== "string" || typeof o.lifeAreaId !== "string") continue;
    const title = typeof o.title === "string" ? o.title : "";
    const now = new Date().toISOString();
    const kind = KINDS.includes(o.kind as TrackerKind) ? (o.kind as TrackerKind) : null;
    const status = STATUSES.includes(o.status as TrackerStatus)
      ? (o.status as TrackerStatus)
      : null;
    const urlSlug =
      typeof o.urlSlug === "string" && o.urlSlug.trim()
        ? o.urlSlug.trim().slice(0, 80)
        : undefined;
    const urlSlugHistory = Array.isArray(o.urlSlugHistory)
      ? o.urlSlugHistory
          .filter((h): h is string => typeof h === "string" && Boolean(h.trim()))
          .map((h) => h.trim().slice(0, 80))
          .slice(0, 24)
      : undefined;
    out.push({
      id: o.id,
      lifeAreaId: o.lifeAreaId,
      parentId: typeof o.parentId === "string" ? o.parentId : null,
      sortKey: typeof o.sortKey === "string" ? o.sortKey : "1024",
      title,
      ...(urlSlug ? { urlSlug } : {}),
      ...(urlSlugHistory?.length ? { urlSlugHistory } : {}),
      kind,
      status,
      waitingOn: typeof o.waitingOn === "string" ? o.waitingOn : null,
      due: typeof o.due === "string" ? o.due : null,
      plan: typeof o.plan === "string" ? o.plan : null,
      pinned: o.pinned === true,
      completedAt: typeof o.completedAt === "string" ? o.completedAt : null,
      createdAt: typeof o.createdAt === "string" ? o.createdAt : now,
      updatedAt: typeof o.updatedAt === "string" ? o.updatedAt : now,
      lastTouchedAt: typeof o.lastTouchedAt === "string" ? o.lastTouchedAt : now,
      sourceThoughtId: typeof o.sourceThoughtId === "string" ? o.sourceThoughtId : null,
      sourceHealItemId:
        typeof o.sourceHealItemId === "string" ? o.sourceHealItemId : null,
      sourceHealActionId:
        typeof o.sourceHealActionId === "string" ? o.sourceHealActionId : null,
    });
  }
  return out.slice(0, 4000);
}

function takenTrackerSlugs(
  items: TrackerItem[],
  lifeAreaId: string,
  parentId: string | null,
  exceptId?: string,
): Set<string> {
  const taken = new Set<string>();
  for (const it of items) {
    if (it.lifeAreaId !== lifeAreaId) continue;
    if (it.parentId !== parentId) continue;
    if (exceptId && it.id === exceptId) continue;
    if (it.urlSlug) taken.add(it.urlSlug);
    for (const h of it.urlSlugHistory ?? []) taken.add(h);
  }
  return taken;
}

export function trackerPathSlug(
  item: Pick<TrackerItem, "id" | "title" | "urlSlug">,
): string {
  return item.urlSlug || contentTitleSlug(item.title) || item.id;
}

export function findTrackerByPathSlug(
  items: TrackerItem[],
  raw: string,
): TrackerItem | null {
  const key = decodeURIComponent(raw).trim().toLowerCase();
  if (!key) return null;
  if (looksLikeUuid(key) || key.startsWith("item_") || key.startsWith("todo_")) {
    return items.find((x) => x.id === key || x.id.toLowerCase() === key) ?? null;
  }
  return (
    items.find((x) => x.urlSlug?.toLowerCase() === key) ??
    items.find((x) =>
      (x.urlSlugHistory ?? []).some((h) => h.toLowerCase() === key),
    ) ??
    items.find((x) => x.id === raw || x.id.toLowerCase() === key) ??
    null
  );
}

function assignTrackerUrlSlug(
  item: TrackerItem,
  siblings: TrackerItem[],
): TrackerItem {
  const nextSlug = uniquifySlug(
    contentTitleSlug(item.title),
    takenTrackerSlugs(siblings, item.lifeAreaId, item.parentId, item.id),
    item.urlSlug,
  );
  if (item.urlSlug === nextSlug) return item;
  const history = [...(item.urlSlugHistory ?? [])];
  if (item.urlSlug && !history.includes(item.urlSlug)) history.unshift(item.urlSlug);
  return {
    ...item,
    urlSlug: nextSlug,
    urlSlugHistory: history.slice(0, 24),
  };
}

function statusFromSubtask(status: IdeateSubtask["status"]): TrackerStatus {
  if (status === "done") return "done";
  if (status === "in_progress") return "doing";
  return "not_started";
}

/** Build the tree once from goals and steps. Existing ids stay so links keep working. */
export function migrateTrackerItems(store: IdeateStoreV2): TrackerItem[] {
  const items: TrackerItem[] = [];
  const dreams = new Map(store.dreams.map((d) => [d.id, d]));
  store.subtasks.forEach((sub, index) => {
    const dream = dreams.get(sub.projectId);
    const goal: TrackerItem = {
      id: sub.id,
      lifeAreaId: sub.projectId,
      parentId: null,
      sortKey: String((index + 1) * 1024),
      title: sub.title,
      kind: "goal",
      status: statusFromSubtask(sub.status),
      waitingOn: null,
      due: null,
      plan: sub.dreamText?.trim() || null,
      pinned: dream?.overviewGoalId === sub.id,
      completedAt: sub.completedAt,
      createdAt: sub.createdAt,
      updatedAt: sub.updatedAt,
      lastTouchedAt: sub.updatedAt,
    };
    items.push(assignTrackerUrlSlug(goal, items));
    const todos = store.todos
      .filter((t) => t.subtaskId === sub.id)
      .sort((a, b) => a.order - b.order);
    todos.forEach((todo, i) => {
      const step: TrackerItem = {
        id: todo.id,
        lifeAreaId: sub.projectId,
        parentId: sub.id,
        sortKey: String((i + 1) * 1024),
        title: todo.title,
        kind: null,
        status: todo.isChecked ? "done" : null,
        waitingOn: null,
        due: null,
        plan: null,
        pinned: false,
        completedAt: todo.checkedAt,
        createdAt: sub.createdAt,
        updatedAt: sub.updatedAt,
        lastTouchedAt: todo.checkedAt ?? sub.updatedAt,
      };
      items.push(assignTrackerUrlSlug(step, items));
    });
  });
  return items;
}

export function ensureTracker(store: IdeateStoreV2): IdeateStoreV2 {
  if (!Array.isArray(store.trackerItems)) {
    return { ...store, trackerItems: migrateTrackerItems(store) };
  }
  let changed = false;
  const items = store.trackerItems.slice();
  for (let i = 0; i < items.length; i += 1) {
    const row = items[i]!;
    // Top-level "project" cards are goals now (consciously-manifest-positive-moment-goals).
    if (row.parentId == null && row.kind === "project") {
      items[i] = { ...row, kind: "goal" };
      changed = true;
    }
    if (row.urlSlug) continue;
    const next = assignTrackerUrlSlug(items[i]!, items);
    if (next !== items[i]) {
      items[i] = next;
      changed = true;
    }
  }
  // Migrate any leftover IdeateSubtask goals that aren't already top-level tracker items.
  for (const sub of store.subtasks) {
    const title = sub.title.trim();
    if (!title) continue;
    const exists = items.some(
      (item) =>
        item.id === sub.id ||
        (item.lifeAreaId === sub.projectId &&
          item.parentId == null &&
          item.title.trim().toLowerCase() === title.toLowerCase()),
    );
    if (exists) continue;
    const siblings = items.filter(
      (item) => item.lifeAreaId === sub.projectId && item.parentId == null,
    );
    const minSort = siblings.reduce(
      (min, row) => Math.min(min, Number(row.sortKey) || 1024),
      2048,
    );
    const dream = store.dreams.find((d) => d.id === sub.projectId);
    const goal: TrackerItem = {
      id: sub.id,
      lifeAreaId: sub.projectId,
      parentId: null,
      sortKey: String(minSort - 1024),
      title: sub.title,
      kind: "goal",
      status: statusFromSubtask(sub.status),
      waitingOn: null,
      due: null,
      plan: sub.dreamText?.trim() || null,
      pinned: dream?.overviewGoalId === sub.id,
      completedAt: sub.completedAt,
      createdAt: sub.createdAt,
      updatedAt: sub.updatedAt,
      lastTouchedAt: sub.updatedAt,
    };
    items.unshift(assignTrackerUrlSlug(goal, items));
    changed = true;
  }
  return changed ? { ...store, trackerItems: items } : store;
}

/** Top-level tracker goals for a life area (open first, then by recency). */
export function goalsForAreaTracker(
  store: IdeateStoreV2,
  lifeAreaId: string,
): TrackerItem[] {
  const tracked = ensureTracker(store);
  return itemsForArea(tracked, lifeAreaId)
    .filter((item) => item.parentId == null)
    .sort((a, b) => {
      const aDone = a.status === "done" ? 1 : 0;
      const bDone = b.status === "done" ? 1 : 0;
      if (aDone !== bDone) return aDone - bDone;
      return (
        Date.parse(b.lastTouchedAt || b.updatedAt) -
        Date.parse(a.lastTouchedAt || a.updatedAt)
      );
    });
}

/** Display line for an optional goal target (`plan` free text, else due date). */
export function trackerTargetLine(item: TrackerItem): string {
  const plan = item.plan?.trim();
  if (plan) return plan;
  if (!item.due) return "";
  const date = new Date(item.due);
  if (Number.isNaN(date.getTime())) return "";
  const label = date.toLocaleDateString(undefined, {
    month: "short",
    day: "numeric",
  });
  return label ? `By ${label}` : "";
}

export function itemsForArea(store: IdeateStoreV2, lifeAreaId: string): TrackerItem[] {
  return (store.trackerItems ?? []).filter((item) => item.lifeAreaId === lifeAreaId);
}

export function childrenOf(items: TrackerItem[], parentId: string | null): TrackerItem[] {
  return items
    .filter((item) => item.parentId === parentId)
    .sort((a, b) => Number(a.sortKey) - Number(b.sortKey) || a.title.localeCompare(b.title));
}

export function descendantsOf(items: TrackerItem[], id: string): TrackerItem[] {
  const out: TrackerItem[] = [];
  const walk = (parentId: string) => {
    for (const child of childrenOf(items, parentId)) {
      out.push(child);
      walk(child.id);
    }
  };
  walk(id);
  return out;
}

export function leavesOf(items: TrackerItem[], id: string): TrackerItem[] {
  const kids = childrenOf(items, id);
  if (kids.length === 0) {
    const self = items.find((item) => item.id === id);
    return self ? [self] : [];
  }
  return kids.flatMap((child) => leavesOf(items, child.id));
}

export type TrackerRollup = {
  leaves: number;
  doneLeaves: number;
  openLeaves: number;
  doing: number;
  tickable: boolean;
  progress: number;
};

export function rollup(items: TrackerItem[], id: string): TrackerRollup {
  const self = items.find((item) => item.id === id);
  const kids = childrenOf(items, id);
  if (!self) {
    return { leaves: 0, doneLeaves: 0, openLeaves: 0, doing: 0, tickable: false, progress: 0 };
  }
  if (kids.length === 0) {
    const tickable = self.status != null;
    const done = self.status === "done";
    return {
      leaves: 1,
      doneLeaves: done ? 1 : 0,
      openLeaves: done ? 0 : 1,
      doing: self.status === "doing" ? 1 : 0,
      tickable,
      progress: done ? 1 : 0,
    };
  }
  const leaves = leavesOf(items, id);
  const doneLeaves = leaves.filter((leaf) => leaf.status === "done").length;
  const doing = leaves.filter((leaf) => leaf.status === "doing").length;
  const tickable = leaves.some((leaf) => leaf.status != null);
  return {
    leaves: leaves.length,
    doneLeaves,
    openLeaves: leaves.length - doneLeaves,
    doing,
    tickable,
    progress: leaves.length ? doneLeaves / leaves.length : 0,
  };
}

export function openItemCount(items: TrackerItem[]): number {
  return items.filter((item) => item.parentId == null && item.status !== "done").length === 0
    ? items.filter((item) => item.status !== "done").length
    : items.filter((item) => item.status !== "done").length;
}

export function inFocusItem(store: IdeateStoreV2, dream: PlanDream): TrackerItem | null {
  const items = itemsForArea(store, dream.id);
  const pinned = items.find((item) => item.pinned && item.parentId == null && item.status !== "done");
  if (pinned) return pinned;
  const goals = items
    .filter((item) => item.parentId == null && item.kind === "goal" && item.status !== "done")
    .sort((a, b) => Date.parse(b.lastTouchedAt) - Date.parse(a.lastTouchedAt));
  if (goals[0]) return goals[0];
  const top = items
    .filter((item) => item.parentId == null && item.status !== "done")
    .sort((a, b) => Date.parse(b.lastTouchedAt) - Date.parse(a.lastTouchedAt));
  return top[0] ?? null;
}

function nowIso(): string {
  return new Date().toISOString();
}

export function newTrackerId(): string {
  return `item_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 7)}`;
}

function sortBetween(before: string | null, after: string | null): string {
  const lo = before == null ? 0 : Number(before);
  const hi = after == null ? lo + 2048 : Number(after);
  if (!Number.isFinite(lo) || !Number.isFinite(hi) || hi - lo < 0.0001) {
    return String((Number.isFinite(lo) ? lo : 0) + 1024);
  }
  return String((lo + hi) / 2);
}

function touch(item: TrackerItem, patch: Partial<TrackerItem>): TrackerItem {
  const now = nowIso();
  return { ...item, ...patch, updatedAt: now, lastTouchedAt: now };
}

function mirrorLegacy(store: IdeateStoreV2, item: TrackerItem): IdeateStoreV2 {
  const sub = store.subtasks.find((row) => row.id === item.id);
  if (sub) {
    const status: IdeateSubtask["status"] =
      item.status === "done" ? "done" : item.status === "doing" ? "in_progress" : "not_started";
    return upsertSubtask(store, {
      ...sub,
      title: item.title,
      dreamText: item.plan ?? sub.dreamText,
      status,
      completedAt: item.status === "done" ? item.completedAt : null,
    });
  }
  const todo = store.todos.find((row) => row.id === item.id);
  if (todo) {
    const next: IdeateTodo = {
      ...todo,
      title: item.title,
      isChecked: item.status === "done",
      checkedAt: item.status === "done" ? item.completedAt : null,
    };
    return upsertTodo(store, next);
  }
  return store;
}

function writeItems(store: IdeateStoreV2, items: TrackerItem[]): IdeateStoreV2 {
  return { ...store, trackerItems: items };
}

export function patchTrackerItem(
  store: IdeateStoreV2,
  id: string,
  patch: Partial<TrackerItem>,
): IdeateStoreV2 {
  const items = store.trackerItems ?? [];
  const current = items.find((item) => item.id === id);
  if (!current) return store;
  let next = touch(current, patch);
  if (patch.title !== undefined && patch.title !== current.title) {
    next = assignTrackerUrlSlug(next, items);
  } else if (!next.urlSlug) {
    next = assignTrackerUrlSlug(next, items);
  }
  if (patch.status === "done" && current.status !== "done") {
    next = { ...next, completedAt: nowIso() };
  }
  if (patch.status && patch.status !== "done") {
    next = { ...next, completedAt: null };
  }
  if (patch.pinned === true) {
    const cleared = items.map((item) =>
      item.lifeAreaId === current.lifeAreaId && item.id !== id ? { ...item, pinned: false } : item,
    );
    const replaced = cleared.map((item) => (item.id === id ? next : item));
    let out = writeItems(store, replaced);
    out = mirrorLegacy(out, next);
    if (next.parentId == null) {
      out = {
        ...out,
        dreams: out.dreams.map((dream) =>
          dream.id === next.lifeAreaId ? { ...dream, overviewGoalId: next.id } : dream,
        ),
      };
    }
    return out;
  }
  const replaced = items.map((item) => (item.id === id ? next : item));
  return mirrorLegacy(writeItems(store, replaced), next);
}

export function addTrackerItem(
  store: IdeateStoreV2,
  input: {
    lifeAreaId: string;
    parentId: string | null;
    title?: string;
    kind?: TrackerKind | null;
    afterId?: string | null;
    sourceThoughtId?: string | null;
    sourceHealItemId?: string | null;
    sourceHealActionId?: string | null;
  },
): { store: IdeateStoreV2; id: string } {
  const items = store.trackerItems ?? [];
  const siblings = childrenOf(
    items.filter((item) => item.lifeAreaId === input.lifeAreaId),
    input.parentId,
  );
  const afterIndex = input.afterId ? siblings.findIndex((item) => item.id === input.afterId) : siblings.length - 1;
  const before = afterIndex >= 0 ? siblings[afterIndex]?.sortKey ?? null : null;
  const after = afterIndex >= 0 ? siblings[afterIndex + 1]?.sortKey ?? null : siblings[0]?.sortKey ?? null;
  const sortKey =
    input.afterId == null && siblings.length
      ? String(Number(siblings[siblings.length - 1]!.sortKey) + 1024)
      : input.afterId == null
        ? "1024"
        : sortBetween(before, after);
  const now = nowIso();
  const id = newTrackerId();
  const draft: TrackerItem = {
    id,
    lifeAreaId: input.lifeAreaId,
    parentId: input.parentId,
    sortKey,
    title: input.title ?? "",
    kind: input.kind ?? null,
    status: null,
    waitingOn: null,
    due: null,
    plan: null,
    pinned: false,
    completedAt: null,
    createdAt: now,
    updatedAt: now,
    lastTouchedAt: now,
    sourceThoughtId: input.sourceThoughtId ?? null,
    sourceHealItemId: input.sourceHealItemId ?? null,
    sourceHealActionId: input.sourceHealActionId ?? null,
  };
  const item = assignTrackerUrlSlug(draft, items);
  return { store: writeItems(store, [...items, item]), id };
}

export function deleteTrackerItem(store: IdeateStoreV2, id: string): IdeateStoreV2 {
  const items = store.trackerItems ?? [];
  const drop = new Set([id, ...descendantsOf(items, id).map((item) => item.id)]);
  return writeItems(
    store,
    items.filter((item) => !drop.has(item.id)),
  );
}

export function moveTrackerItem(
  store: IdeateStoreV2,
  id: string,
  parentId: string | null,
  beforeId: string | null,
): IdeateStoreV2 {
  const items = store.trackerItems ?? [];
  const item = items.find((row) => row.id === id);
  if (!item) return store;
  if (parentId === id || descendantsOf(items, id).some((row) => row.id === parentId)) return store;
  const siblings = childrenOf(
    items.filter((row) => row.lifeAreaId === item.lifeAreaId && row.id !== id),
    parentId,
  );
  const index = beforeId ? siblings.findIndex((row) => row.id === beforeId) : siblings.length;
  const prev = index > 0 ? siblings[index - 1]?.sortKey ?? null : null;
  const next = index >= 0 && index < siblings.length ? siblings[index]?.sortKey ?? null : null;
  const sortKey = sortBetween(prev, next ?? (prev ? String(Number(prev) + 2048) : null));
  const moved = touch(item, { parentId, sortKey });
  return writeItems(
    store,
    items.map((row) => (row.id === id ? moved : row)),
  );
}

/** Ticking a parent marks every item under it. Ticking a leaf sets done, or clears it when it had no status. */
export function toggleTrackerDone(store: IdeateStoreV2, id: string): IdeateStoreV2 {
  const items = store.trackerItems ?? [];
  const item = items.find((row) => row.id === id);
  if (!item) return store;
  const kids = descendantsOf(items, id);
  const now = nowIso();
  if (kids.length > 0) {
    const ids = new Set([id, ...kids.map((row) => row.id)]);
    const marking = item.status !== "done";
    let next = writeItems(
      store,
      items.map((row) => {
        if (!ids.has(row.id)) return row;
        return {
          ...row,
          status: marking ? "done" : null,
          completedAt: marking ? now : null,
          updatedAt: now,
          lastTouchedAt: now,
        };
      }),
    );
    const updated = next.trackerItems?.find((row) => row.id === id);
    if (updated) next = mirrorLegacy(next, updated);
    for (const child of kids) {
      const row = next.trackerItems?.find((entry) => entry.id === child.id);
      if (row) next = mirrorLegacy(next, row);
    }
    return next;
  }
  if (item.status == null) return patchTrackerItem(store, id, { status: "done" });
  if (item.status === "done") return patchTrackerItem(store, id, { status: null });
  return patchTrackerItem(store, id, { status: "done" });
}

export function moveTrackerToArea(
  store: IdeateStoreV2,
  id: string,
  lifeAreaId: string,
): IdeateStoreV2 {
  const items = store.trackerItems ?? [];
  const ids = new Set([id, ...descendantsOf(items, id).map((item) => item.id)]);
  return writeItems(
    store,
    items.map((item) => {
      if (!ids.has(item.id)) return item;
      if (item.id === id) return touch(item, { lifeAreaId, parentId: null, pinned: false });
      return touch(item, { lifeAreaId, pinned: false });
    }),
  );
}

export function duplicateTrackerItem(store: IdeateStoreV2, id: string): IdeateStoreV2 {
  const items = store.trackerItems ?? [];
  const item = items.find((row) => row.id === id);
  if (!item) return store;
  const copyTree = (sourceId: string, parentId: string | null, bucket: TrackerItem[]) => {
    const source = items.find((row) => row.id === sourceId);
    if (!source) return;
    const created = addTrackerItem(
      { ...store, trackerItems: [...items, ...bucket] },
      {
        lifeAreaId: source.lifeAreaId,
        parentId,
        title: sourceId === id ? `${source.title} copy` : source.title,
        kind: source.kind,
        afterId: sourceId === id ? id : null,
      },
    );
    const added = created.store.trackerItems?.find((row) => row.id === created.id);
    if (!added) return;
    bucket.push({
      ...added,
      status: source.status,
      waitingOn: source.waitingOn,
      due: source.due,
      plan: source.plan,
    });
    for (const child of childrenOf(items, sourceId)) copyTree(child.id, created.id, bucket);
  };
  const bucket: TrackerItem[] = [];
  copyTree(id, item.parentId, bucket);
  return writeItems(store, [...items, ...bucket]);
}

export function commitTracker(recipe: (store: IdeateStoreV2) => IdeateStoreV2): IdeateStoreV2 {
  const next = recipe(ensureTracker(loadIdeateStore()));
  saveIdeateStore(next, { immediate: true });
  return next;
}

export function relativeTouched(iso: string): string {
  const then = Date.parse(iso);
  if (!Number.isFinite(then)) return "";
  const days = Math.round((Date.now() - then) / 86400000);
  if (days <= 0) return "today";
  if (days === 1) return "yesterday";
  if (days < 14) return `${days}d ago`;
  return new Date(then).toLocaleDateString(undefined, { month: "short", day: "numeric" });
}

export function dueLabel(iso: string | null): string {
  if (!iso) return "";
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return "";
  return date.toLocaleDateString(undefined, { month: "short", day: "numeric" });
}
