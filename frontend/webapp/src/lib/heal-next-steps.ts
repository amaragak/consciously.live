/**
 * Heal "Next steps out there" — status labels, tracker sync, complete flow.
 */

import {
  actionsForItem,
  addHealActions,
  completeHealNextStep,
  loadHealStore,
  patchHealAction,
  saveHealStore,
  type HealAction,
  type HealItem,
  type HealStoreV1,
} from "@/lib/heal-store";
import { scoreToFeelLabel } from "@/lib/heal-deeper";
import { lifeAreaHrefById } from "@/lib/entity-href";
import {
  addTrackerItem,
  commitTracker,
  patchTrackerItem,
  toggleTrackerDone,
} from "@/lib/tracker-items";
import {
  loadIdeateStore,
  type IdeateStoreV2,
} from "@/lib/plan-ideate-store";
import { loadPlanDreamsStore } from "@/lib/plan-dreams";
import {
  loadJournalStore,
  newJournalEntry,
  saveJournalStore,
} from "@/lib/journal-storage";
import { newJournalLink } from "@/lib/journal-links";

export function formatStepDoneDate(iso: string | null | undefined): string {
  if (!iso) return "";
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "";
  return d.toLocaleDateString(undefined, { day: "numeric", month: "short" });
}

/** Status line under a step: Done · felt… / This week / Next / Later */
export function nextStepStatusLine(
  steps: HealAction[],
  step: HealAction,
): string {
  if (step.done) {
    const date = formatStepDoneDate(step.doneAt);
    const feel =
      step.feelAfter != null ? scoreToFeelLabel(step.feelAfter) : null;
    const bits = [
      date ? `Done ${date}` : "Done",
      feel ? `felt ${feel.toLowerCase()} after` : null,
    ].filter(Boolean);
    return bits.join(" · ");
  }
  const open = steps.filter((s) => !s.done);
  const idx = open.findIndex((s) => s.id === step.id);
  if (idx === 0) return "This week";
  if (idx === 1) return "Next";
  return "Later";
}

export function currentNextStep(steps: HealAction[]): HealAction | null {
  return steps.find((s) => !s.done) ?? null;
}

export function linkedLifeAreaId(item: HealItem): string | null {
  return (
    item.linkedLifeAreaIds[0] ??
    item.linkedObstacles[0]?.lifeAreaId ??
    null
  );
}

export function trackerLinkHref(item: HealItem): string | null {
  const areaId = linkedLifeAreaId(item);
  if (!areaId) return null;
  return lifeAreaHrefById(areaId, "tracker");
}

function ensureTrackerParent(
  ideate: IdeateStoreV2,
  item: HealItem,
  lifeAreaId: string,
  existingParentId: string | null,
): { store: IdeateStoreV2; parentId: string } {
  if (existingParentId) {
    const found = (ideate.trackerItems ?? []).find(
      (t) => t.id === existingParentId,
    );
    if (found) return { store: ideate, parentId: existingParentId };
  }
  const title = `${item.title}: next steps`;
  const { store, id } = addTrackerItem(ideate, {
    lifeAreaId,
    parentId: null,
    title,
    kind: "goal",
  });
  return { store, parentId: id };
}

/** Create/update tracker children for all next steps; returns updated heal store. */
export function syncNextStepsToTracker(
  heal: HealStoreV1,
  item: HealItem,
): HealStoreV1 {
  const lifeAreaId = linkedLifeAreaId(item);
  if (!lifeAreaId) return heal;
  const steps = actionsForItem(heal, item.id);
  if (!steps.length) return heal;

  let ideate = loadIdeateStore();
  const existingParent =
    steps.map((s) => s.trackerParentId).find(Boolean) ?? null;
  const parent = ensureTrackerParent(ideate, item, lifeAreaId, existingParent);
  ideate = parent.store;
  let nextHeal = heal;

  for (const step of steps) {
    if (step.trackerItemId) {
      const t = (ideate.trackerItems ?? []).find(
        (row) => row.id === step.trackerItemId,
      );
      if (t && t.title !== step.text) {
        ideate = patchTrackerItem(ideate, step.trackerItemId, {
          title: step.text,
        });
      }
      const wantDone = step.done;
      const isDone = t?.status === "done";
      if (t && wantDone !== isDone) {
        ideate = toggleTrackerDone(ideate, step.trackerItemId);
      }
      if (step.trackerParentId !== parent.parentId) {
        nextHeal = patchHealAction(nextHeal, step.id, {
          trackerParentId: parent.parentId,
        });
      }
      continue;
    }
    const added = addTrackerItem(ideate, {
      lifeAreaId,
      parentId: parent.parentId,
      title: step.text,
      kind: "task",
    });
    ideate = added.store;
    if (step.done) {
      ideate = toggleTrackerDone(ideate, added.id);
    }
    nextHeal = patchHealAction(nextHeal, step.id, {
      trackerItemId: added.id,
      trackerParentId: parent.parentId,
    });
  }

  commitTracker(() => ideate);
  return nextHeal;
}

export function saveNextStepsForItem(
  itemId: string,
  texts: Array<string | { tidy: string; own?: string }>,
): HealStoreV1 {
  let store = loadHealStore();
  const item = store.items.find((i) => i.id === itemId);
  if (!item) return store;
  const normalized = texts.map((t) =>
    typeof t === "string"
      ? { tidy: t.trim(), own: t.trim() }
      : { tidy: t.tidy.trim(), own: (t.own ?? t.tidy).trim() },
  ).filter((t) => t.tidy);
  // Replace empty → add; if already has steps, append unique.
  const existing = actionsForItem(store, itemId);
  if (!existing.length) {
    store = addHealActions(store, itemId, normalized);
  } else {
    const have = new Set(existing.map((s) => s.text.toLowerCase()));
    for (const t of normalized) {
      if (!have.has(t.tidy.toLowerCase())) {
        store = addHealActions(store, itemId, [t]);
      }
    }
  }
  store = syncNextStepsToTracker(store, item);
  saveHealStore(store);
  return store;
}

export function completeNextStepWithNote(input: {
  actionId: string;
  score: number;
  note: string;
  item: HealItem;
}): HealStoreV1 {
  let store = loadHealStore();
  const action = store.actions.find((a) => a.id === input.actionId);
  if (!action) return store;

  const completed = completeHealNextStep(
    store,
    input.actionId,
    input.score,
    input.note.trim() || null,
  );
  store = completed.store;

  const note = input.note.trim();
  if (note) {
    const areaId = linkedLifeAreaId(input.item);
    const entry = newJournalEntry({
      title: action.text.slice(0, 80),
      contentHtml: `<p>${escapeHtml(note)}</p>`,
    });
    const links = [
      newJournalLink({
        entryId: entry.id,
        targetType: "heal_item",
        targetId: input.item.id,
        label: input.item.title,
      }),
    ];
    if (areaId) {
      const dream = loadPlanDreamsStore().dreams.find((d) => d.id === areaId);
      links.push(
        newJournalLink({
          entryId: entry.id,
          targetType: "life_area",
          targetId: areaId,
          label: dream?.title ?? "Life area",
        }),
      );
    }
    entry.links = links;
    const jStore = loadJournalStore();
    saveJournalStore({
      ...jStore,
      entries: [entry, ...jStore.entries],
    });
    store = patchHealAction(store, input.actionId, {
      journalEntryId: entry.id,
    });
  }

  const item = store.items.find((i) => i.id === input.item.id) ?? input.item;
  store = syncNextStepsToTracker(store, item);

  // Mirror done onto tracker child
  const updated = store.actions.find((a) => a.id === input.actionId);
  if (updated?.trackerItemId) {
    commitTracker((ideate) => {
      const t = (ideate.trackerItems ?? []).find(
        (row) => row.id === updated.trackerItemId,
      );
      if (t && t.status !== "done") return toggleTrackerDone(ideate, t.id);
      return ideate;
    });
  }

  saveHealStore(store);
  return store;
}

function escapeHtml(s: string): string {
  return s
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}
