/**
 * Heal "Next steps out there" — status labels, tracker sync, complete flow.
 */

import {
  actionsForItem,
  addHealActions,
  completeHealNextStep,
  findingEntriesForItem,
  loadHealStore,
  patchHealAction,
  patchHealFindingEntry,
  saveHealStore,
  tickHealFindingEntry,
  type HealAction,
  type HealFindingEntry,
  type HealItem,
  type HealNextStepDestination,
  type HealNextStepWhen,
  type HealStoreV1,
} from "@/lib/heal-store";
import { lifeAreaHrefById } from "@/lib/entity-href";
import {
  addTrackerItem,
  commitTracker,
  deleteTrackerItem,
  patchTrackerItem,
  toggleTrackerDone,
  type TrackerItem,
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

export function whenLabel(when: HealNextStepWhen | null | undefined): string {
  return when === "this_month" ? "This month" : "This week";
}

/** Resolve effective destination for a step (per-step override or item default). */
export function resolveStepDestination(
  item: HealItem,
  step: Pick<HealAction, "destination"> | Pick<HealFindingEntry, "destination">,
): HealNextStepDestination {
  if (step.destination) return normalizeDestinationToLifeArea(step.destination);
  if (item.nextStepsGoTo) return normalizeDestinationToLifeArea(item.nextStepsGoTo);
  const areaId = linkedLifeAreaId(item);
  if (areaId) {
    return { kind: "life_area", lifeAreaId: areaId, trackerItemId: null };
  }
  return { kind: "heal_only", lifeAreaId: null, trackerItemId: null };
}

/**
 * Collapse Tracker-item destinations to their life area
 * (consciously-heal-steps-tracker-fix-v2).
 */
export function normalizeDestinationToLifeArea(
  dest: HealNextStepDestination | null | undefined,
): HealNextStepDestination {
  if (!dest || dest.kind === "heal_only") {
    return { kind: "heal_only", lifeAreaId: null, trackerItemId: null };
  }
  if (dest.kind === "life_area") {
    return {
      kind: "life_area",
      lifeAreaId: dest.lifeAreaId,
      trackerItemId: null,
    };
  }
  // Was: tracker_item destinations (journal-steps). Now → that item's life area.
  let lifeAreaId = dest.lifeAreaId;
  if (!lifeAreaId && dest.trackerItemId) {
    const t = (loadIdeateStore().trackerItems ?? []).find(
      (row) => row.id === dest.trackerItemId,
    );
    lifeAreaId = t?.lifeAreaId ?? null;
  }
  if (!lifeAreaId) {
    return { kind: "heal_only", lifeAreaId: null, trackerItemId: null };
  }
  return { kind: "life_area", lifeAreaId, trackerItemId: null };
}

export function destinationShortLabel(
  dest: HealNextStepDestination,
): string | null {
  const flat = normalizeDestinationToLifeArea(dest);
  if (flat.kind === "heal_only") return null;
  const dreams = loadPlanDreamsStore().dreams;
  if (flat.kind === "life_area" && flat.lifeAreaId) {
    return dreams.find((d) => d.id === flat.lifeAreaId)?.title ?? "Life area";
  }
  /* Was: tracker_item title label.
  if (dest.kind === "tracker_item" && dest.trackerItemId) { … }
  */
  return null;
}

/**
 * Status line under a step: Done <date> / This week / This month.
 * Was: Done · felt… / This week / Next / Later (order-based).
 */
export function nextStepStatusLine(
  steps: HealAction[],
  step: HealAction,
  item?: HealItem,
): string {
  if (step.done) {
    const date = formatStepDoneDate(step.doneAt);
    return date ? `Done ${date}` : "Done";
  }
  const when = whenLabel(step.when);
  if (!item) return when;
  const dest = resolveStepDestination(item, step);
  const defaultDest = normalizeDestinationToLifeArea(
    item.nextStepsGoTo ??
      (linkedLifeAreaId(item)
        ? {
            kind: "life_area" as const,
            lifeAreaId: linkedLifeAreaId(item),
            trackerItemId: null,
          }
        : {
            kind: "heal_only" as const,
            lifeAreaId: null,
            trackerItemId: null,
          }),
  );
  if (destinationsEqual(dest, defaultDest)) return when;
  const tag = destinationShortLabel(dest);
  return tag ? `${when} · → ${tag}` : when;
}

export function currentNextStep(steps: HealAction[]): HealAction | null {
  return steps.find((s) => !s.done) ?? null;
}

export function linkedLifeAreaId(item: HealItem): string | null {
  return (
    item.linkedLifeAreaIds[0] ??
    item.linkedObstacles[0]?.lifeAreaId ??
    item.nextStepsGoTo?.lifeAreaId ??
    null
  );
}

export function trackerLinkHref(item: HealItem): string | null {
  const areaId = linkedLifeAreaId(item);
  if (!areaId) return null;
  return lifeAreaHrefById(areaId, "tracker");
}

export function defaultDestinationLabel(item: HealItem): string {
  const dest = normalizeDestinationToLifeArea(
    item.nextStepsGoTo ??
      (linkedLifeAreaId(item)
        ? {
            kind: "life_area" as const,
            lifeAreaId: linkedLifeAreaId(item),
            trackerItemId: null,
          }
        : { kind: "heal_only" as const, lifeAreaId: null, trackerItemId: null }),
  );
  if (dest.kind === "heal_only") return "Don't add";
  return destinationShortLabel(dest) ?? "Don't add";
}

function destinationsEqual(
  a: HealNextStepDestination,
  b: HealNextStepDestination,
): boolean {
  const aa = normalizeDestinationToLifeArea(a);
  const bb = normalizeDestinationToLifeArea(b);
  return aa.kind === bb.kind && aa.lifeAreaId === bb.lifeAreaId;
}

/** Create/update tracker rows for To try finding entries (and legacy actions). */
export function syncNextStepsToTracker(
  heal: HealStoreV1,
  item: HealItem,
): HealStoreV1 {
  const findings = findingEntriesForItem(heal, item.id).filter(
    (e) => e.status === "to_try",
  );
  /* Was: sync actionsForItem only (consciously-heal-finding-again → findings). */
  const legacySteps = findings.length
    ? []
    : actionsForItem(heal, item.id).filter((s) => !s.done);
  const steps: Array<{
    id: string;
    text: string;
    destination: HealNextStepDestination | null;
    trackerItemId: string | null;
    trackerParentId: string | null;
    done: boolean;
    kind: "finding" | "action";
  }> = [
    ...findings.map((e) => ({
      id: e.id,
      text: e.text,
      destination: e.destination,
      trackerItemId: e.trackerItemId,
      trackerParentId: e.trackerParentId,
      done: false,
      kind: "finding" as const,
    })),
    ...legacySteps.map((s) => ({
      id: s.id,
      text: s.text,
      destination: s.destination,
      trackerItemId: s.trackerItemId,
      trackerParentId: s.trackerParentId,
      done: s.done,
      kind: "action" as const,
    })),
  ];
  if (!steps.length) return heal;

  let ideate = loadIdeateStore();
  let nextHeal = heal;

  for (const step of steps) {
    const dest = resolveStepDestination(item, step);

    if (dest.kind === "heal_only" || !dest.lifeAreaId) {
      if (step.trackerItemId) {
        ideate = deleteTrackerItem(ideate, step.trackerItemId);
        if (step.kind === "finding") {
          nextHeal = patchHealFindingEntry(nextHeal, step.id, {
            trackerItemId: null,
            trackerParentId: null,
          });
        } else {
          nextHeal = patchHealAction(nextHeal, step.id, {
            trackerItemId: null,
            trackerParentId: null,
          });
        }
      }
      continue;
    }

    // Was: nest under Tracker item when dest.kind === "tracker_item".
    // Now: always top-level under the life area (steps-tracker-fix-v2).
    const parentId = null;
    const lifeAreaId = dest.lifeAreaId;

    if (step.trackerItemId) {
      const t = (ideate.trackerItems ?? []).find(
        (row) => row.id === step.trackerItemId,
      );
      if (t) {
        const patch: Partial<TrackerItem> = {};
        if (t.title !== step.text) patch.title = step.text;
        if (t.lifeAreaId !== lifeAreaId) patch.lifeAreaId = lifeAreaId;
        if (t.parentId !== parentId) patch.parentId = parentId;
        if (t.sourceHealItemId !== item.id) patch.sourceHealItemId = item.id;
        if (t.sourceHealActionId !== step.id) {
          patch.sourceHealActionId = step.id;
        }
        if (Object.keys(patch).length) {
          ideate = patchTrackerItem(ideate, step.trackerItemId, patch);
        }
        const wantDone = step.done;
        const isDone = t.status === "done";
        if (wantDone !== isDone) {
          ideate = toggleTrackerDone(ideate, step.trackerItemId);
        }
        if (step.trackerParentId !== parentId) {
          if (step.kind === "finding") {
            nextHeal = patchHealFindingEntry(nextHeal, step.id, {
              trackerParentId: parentId,
            });
          } else {
            nextHeal = patchHealAction(nextHeal, step.id, {
              trackerParentId: parentId,
            });
          }
        }
        continue;
      }
    }

    const added = addTrackerItem(ideate, {
      lifeAreaId,
      parentId,
      title: step.text,
      kind: "task",
      sourceHealItemId: item.id,
      sourceHealActionId: step.id,
    });
    ideate = added.store;
    if (step.done) {
      ideate = toggleTrackerDone(ideate, added.id);
    }
    if (step.kind === "finding") {
      nextHeal = patchHealFindingEntry(nextHeal, step.id, {
        trackerItemId: added.id,
        trackerParentId: parentId,
      });
    } else {
      nextHeal = patchHealAction(nextHeal, step.id, {
        trackerItemId: added.id,
        trackerParentId: parentId,
      });
    }
  }

  commitTracker(() => ideate);
  return nextHeal;
}

/**
 * Mirror a Tracker tick back onto the Heal finding / action.
 * Finding: mark pendingCheckIn so the item page shows the inline question.
 */
export function mirrorTrackerDoneToHeal(
  heal: HealStoreV1,
  trackerItemId: string,
  done: boolean,
): HealStoreV1 {
  const finding = (heal.findingEntries ?? []).find(
    (e) => e.trackerItemId === trackerItemId,
  );
  if (finding) {
    if (!done) {
      return patchHealFindingEntry(heal, finding.id, {
        pendingCheckIn: false,
        doneAt: null,
        status: "to_try",
      });
    }
    if (finding.status !== "to_try" && !finding.pendingCheckIn) return heal;
    return tickHealFindingEntry(heal, finding.id);
  }
  const action = heal.actions.find((a) => a.trackerItemId === trackerItemId);
  if (!action || action.done === done) return heal;
  return patchHealAction(heal, action.id, {
    done,
    doneAt: done ? new Date().toISOString() : null,
  });
}

export function mirrorTrackerTitleToHeal(
  heal: HealStoreV1,
  trackerItemId: string,
  title: string,
): HealStoreV1 {
  const finding = (heal.findingEntries ?? []).find(
    (e) => e.trackerItemId === trackerItemId,
  );
  if (finding) {
    if (finding.text === title) return heal;
    return patchHealFindingEntry(heal, finding.id, { text: title });
  }
  const action = heal.actions.find((a) => a.trackerItemId === trackerItemId);
  if (!action || action.text === title) return heal;
  return patchHealAction(heal, action.id, { text: title });
}

export function mirrorTrackerDeleteToHeal(
  heal: HealStoreV1,
  trackerItemId: string,
): HealStoreV1 {
  const finding = (heal.findingEntries ?? []).find(
    (e) => e.trackerItemId === trackerItemId,
  );
  if (finding) {
    return {
      ...heal,
      findingEntries: (heal.findingEntries ?? []).filter(
        (e) => e.id !== finding.id,
      ),
    };
  }
  const action = heal.actions.find((a) => a.trackerItemId === trackerItemId);
  if (!action) return heal;
  return {
    ...heal,
    actions: heal.actions.filter((a) => a.id !== action.id),
  };
}

export function saveNextStepsForItem(
  itemId: string,
  texts: Array<string | { tidy: string; own?: string }>,
): HealStoreV1 {
  let store = loadHealStore();
  const item = store.items.find((i) => i.id === itemId);
  if (!item) return store;
  const normalized = texts
    .map((t) =>
      typeof t === "string"
        ? { tidy: t.trim(), own: t.trim() }
        : { tidy: t.tidy.trim(), own: (t.own ?? t.tidy).trim() },
    )
    .filter((t) => t.tidy);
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

export { destinationsEqual };

function escapeHtml(s: string): string {
  return s
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}
