/**
 * "Next steps out there" on a Heal item (consciously-heal-journal-steps).
 */

import { Check, Pencil, Plus } from "lucide-react";
import { useMemo, useState } from "react";
import { HEAL_OUTLINE, HEAL_PRIMARY } from "@/components/heal/heal-bits";
import { SelectChevron } from "@/components/select-chevron";
import {
  actionsForItem,
  addHealAction,
  clearDoneHealActions,
  doneHealActionTrackerIds,
  healActionDisplayText,
  loadHealStore,
  patchHealAction,
  patchHealItem,
  saveHealStore,
  toggleHealActionDone,
  type HealAction,
  type HealItem,
  type HealNextStepDestination,
  type HealNextStepWhen,
  type HealStoreV1,
} from "@/lib/heal-store";
import {
  defaultDestinationLabel,
  destinationsEqual,
  nextStepStatusLine,
  normalizeDestinationToLifeArea,
  resolveStepDestination,
  syncNextStepsToTracker,
} from "@/lib/heal-next-steps";
import { lifeAreaColorToken } from "@/lib/ideate-life-area-colors";
import { loadPlanDreamsStore } from "@/lib/plan-dreams";
import { commitTracker, deleteTrackerItem } from "@/lib/tracker-items";
import { LifeAreaChip } from "@/components/plan/life-area-chip";

type EditState = {
  actionId: string | "new";
  text: string;
  when: HealNextStepWhen;
  destination: HealNextStepDestination;
};

function defaultDestForItem(item: HealItem): HealNextStepDestination {
  return normalizeDestinationToLifeArea(
    item.nextStepsGoTo ??
      (item.linkedLifeAreaIds[0] || item.linkedObstacles[0]?.lifeAreaId
        ? {
            kind: "life_area",
            lifeAreaId:
              item.linkedLifeAreaIds[0] ??
              item.linkedObstacles[0]?.lifeAreaId ??
              null,
            trackerItemId: null,
          }
        : { kind: "heal_only", lifeAreaId: null, trackerItemId: null }),
  );
}

function destSelectValue(dest: HealNextStepDestination): string {
  const flat = normalizeDestinationToLifeArea(dest);
  if (flat.kind === "life_area" && flat.lifeAreaId) {
    return `area:${flat.lifeAreaId}`;
  }
  return "heal_only";
}

function parseDestSelect(value: string): HealNextStepDestination {
  if (value.startsWith("area:")) {
    return {
      kind: "life_area",
      lifeAreaId: value.slice(5),
      trackerItemId: null,
    };
  }
  return { kind: "heal_only", lifeAreaId: null, trackerItemId: null };
}

/** Compact pill select — life areas + Don't add (steps-tracker-fix-v2). */
function TrackerDestPill({
  value,
  onChange,
  ariaLabel,
}: {
  value: HealNextStepDestination;
  onChange: (next: HealNextStepDestination) => void;
  ariaLabel: string;
}) {
  const dreams = loadPlanDreamsStore().dreams;
  const flat = normalizeDestinationToLifeArea(value);
  const selectedDream =
    flat.kind === "life_area"
      ? dreams.find((d) => d.id === flat.lifeAreaId)
      : null;
  const label =
    flat.kind === "heal_only"
      ? "Don't add"
      : selectedDream?.title ?? "Life area";
  const colorToken = selectedDream
    ? lifeAreaColorToken(selectedDream.colorId)
    : null;

  return (
    <div className="relative inline-flex shrink-0">
      {/* Sized to the current label; options list is still full. */}
      <select
        aria-label={ariaLabel}
        value={destSelectValue(flat)}
        onChange={(e) => onChange(parseDestSelect(e.target.value))}
        className="cursor-pointer appearance-none rounded-full border-0 py-1.5 pl-3 pr-8 text-[13px] font-semibold outline-none"
        style={{
          width: `${Math.min(32, Math.max(label.length + 5, 11))}ch`,
          background: colorToken?.light ?? "var(--background)",
          color: colorToken?.deep ?? "var(--foreground)",
          border: colorToken ? "none" : "1px solid var(--border)",
        }}
      >
        {dreams.map((d) => (
          <option key={d.id} value={`area:${d.id}`}>
            {d.title}
          </option>
        ))}
        <option value="heal_only">Don&apos;t add</option>
      </select>
      <span className="pointer-events-none absolute right-2.5 top-1/2 -translate-y-1/2">
        <SelectChevron className="!h-2.5 !w-2.5" />
      </span>
    </div>
  );
}

/* Was: GoesToSelect with Tracker items + Only in Heal (journal-steps).
function GoesToSelect({ … }) { … }
*/

function StepEditor({
  edit,
  item,
  onChange,
  onSave,
  onCancel,
}: {
  edit: EditState;
  item: HealItem;
  onChange: (next: EditState) => void;
  onSave: () => void;
  onCancel: () => void;
}) {
  return (
    <div className="flex flex-col gap-3 rounded-xl border border-border bg-background p-3">
      <label className="block">
        <span className="text-[12px] text-muted">Step</span>
        <textarea
          value={edit.text}
          onChange={(e) => onChange({ ...edit, text: e.target.value })}
          rows={2}
          placeholder="Your step…"
          className="mt-1 w-full resize-none whitespace-pre-wrap break-words rounded-xl border border-border bg-card px-3 py-2 text-[15px] leading-snug outline-none focus:border-heal-accent"
        />
      </label>
      <div>
        <p className="text-[12px] text-muted">When</p>
        <div className="mt-1.5 flex flex-wrap gap-1.5">
          {(
            [
              ["this_week", "This week"],
              ["this_month", "This month"],
            ] as const
          ).map(([id, label]) => {
            const on = edit.when === id;
            return (
              <button
                key={id}
                type="button"
                onClick={() => onChange({ ...edit, when: id })}
                className={`cursor-pointer rounded-full px-3 py-1.5 text-[13px] font-semibold ${
                  on
                    ? "bg-[#1E232E] text-[#F3EDE2]"
                    : "bg-[rgb(15_27_45_/_0.06)] text-foreground"
                }`}
              >
                {label}
              </button>
            );
          })}
        </div>
      </div>
      <div>
        <p className="text-[12px] text-muted">Add to tracker</p>
        <div className="mt-1.5">
          <TrackerDestPill
            value={edit.destination}
            onChange={(destination) => onChange({ ...edit, destination })}
            ariaLabel="Add to tracker"
          />
        </div>
        <p className="mt-1.5 text-[12px] text-muted">
          {defaultDestinationLabel(item) === "Don't add"
            ? "Usually not added for this item."
            : `Usually ${defaultDestinationLabel(item)} for this item. Pick another life area, or Don't add.`}
        </p>
      </div>
      <div className="flex flex-col gap-2">
        <button
          type="button"
          className={HEAL_PRIMARY}
          disabled={!edit.text.trim()}
          onClick={onSave}
        >
          Save
        </button>
        <button type="button" className={HEAL_OUTLINE} onClick={onCancel}>
          Cancel
        </button>
      </div>
    </div>
  );
}

export function HealNextStepsCard({
  store,
  item,
  onStore,
}: {
  store: HealStoreV1;
  item: HealItem;
  onStore: (next: HealStoreV1) => void;
}) {
  const steps = actionsForItem(store, item.id);
  const [edit, setEdit] = useState<EditState | null>(null);
  const hasDone = steps.some((s) => s.done);
  const itemDefault = defaultDestForItem(item);

  function commit(next: HealStoreV1) {
    const synced = syncNextStepsToTracker(next, item);
    saveHealStore(synced);
    onStore(synced);
  }

  function openEdit(step: HealAction) {
    setEdit({
      actionId: step.id,
      text: healActionDisplayText(step, item.useOwnWords),
      when: step.when ?? "this_week",
      destination: resolveStepDestination(item, step),
    });
  }

  function openAdd() {
    setEdit({
      actionId: "new",
      text: "",
      when: "this_week",
      destination: itemDefault,
    });
  }

  function saveEdit() {
    if (!edit) return;
    const text = edit.text.trim();
    if (!text) return;
    const flatDest = normalizeDestinationToLifeArea(edit.destination);
    const destOverride = destinationsEqual(flatDest, itemDefault)
      ? null
      : flatDest;
    let next = loadHealStore();
    if (edit.actionId === "new") {
      next = addHealAction(next, item.id, text);
      const created = actionsForItem(next, item.id).slice(-1)[0];
      if (created) {
        next = patchHealAction(next, created.id, {
          when: edit.when,
          destination: destOverride,
        });
      }
    } else {
      next = patchHealAction(next, edit.actionId, {
        text,
        when: edit.when,
        destination: destOverride,
        ...(item.useOwnWords ? { textOwn: text } : {}),
      });
    }
    commit(next);
    setEdit(null);
  }

  function setItemDefault(dest: HealNextStepDestination) {
    const flat = normalizeDestinationToLifeArea(dest);
    let next = patchHealItem(loadHealStore(), item.id, {
      nextStepsGoTo: flat,
      ...(flat.lifeAreaId && !item.linkedLifeAreaIds.includes(flat.lifeAreaId)
        ? {
            linkedLifeAreaIds: [...item.linkedLifeAreaIds, flat.lifeAreaId],
          }
        : {}),
    });
    // Drop per-step overrides that now match the default (no → tag).
    for (const step of actionsForItem(next, item.id)) {
      if (!step.destination) continue;
      if (
        destinationsEqual(
          normalizeDestinationToLifeArea(step.destination),
          flat,
        )
      ) {
        next = patchHealAction(next, step.id, { destination: null });
      }
    }
    commit(next);
  }

  return (
    <section className="rounded-2xl border border-border bg-card p-5 shadow-[0_2px_10px_rgb(15_27_45_/_0.04)]">
      <div className="flex items-start justify-between gap-2">
        <h2 className="text-xs font-semibold uppercase tracking-[1.6px] text-accent-strong">
          Next steps out there
        </h2>
        {hasDone ? (
          <button
            type="button"
            className="shrink-0 cursor-pointer text-[13px] font-semibold text-accent-strong"
            onClick={() => {
              const before = loadHealStore();
              const trackerIds = doneHealActionTrackerIds(before, item.id);
              if (trackerIds.length) {
                commitTracker((ideate) => {
                  let next = ideate;
                  for (const id of trackerIds) {
                    next = deleteTrackerItem(next, id);
                  }
                  return next;
                });
              }
              commit(clearDoneHealActions(before, item.id));
            }}
          >
            Clear done
          </button>
        ) : null}
        {/* Was: Edit + Add header buttons (bulk edit / question sheet). */}
      </div>
      <p className="mt-2 text-sm leading-snug text-muted">
        Small things to do out there, in your own words.
      </p>

      <ul className="mt-4">
        {steps.map((step) => {
          const editingThis = edit?.actionId === step.id;
          if (editingThis && edit) {
            return (
              <li key={step.id} className="border-b border-border py-3 last:border-b-0">
                <StepEditor
                  edit={edit}
                  item={item}
                  onChange={setEdit}
                  onSave={saveEdit}
                  onCancel={() => setEdit(null)}
                />
              </li>
            );
          }
          const status = nextStepStatusLine(steps, step, item);
          return (
            <li
              key={step.id}
              className="flex items-start gap-3 border-b border-border py-3 last:border-b-0"
            >
              <button
                type="button"
                aria-label={step.done ? "Mark not done" : "Mark done"}
                onClick={() =>
                  commit(toggleHealActionDone(loadHealStore(), step.id))
                }
                className={`mt-0.5 grid size-6 shrink-0 place-items-center rounded-full ${
                  step.done
                    ? "bg-heal-accent text-white"
                    : "border border-border text-transparent"
                }`}
              >
                {step.done ? (
                  <Check className="size-3.5" strokeWidth={2.5} aria-hidden />
                ) : null}
              </button>
              <div className="min-w-0 flex-1">
                <p
                  className={`whitespace-pre-wrap break-words text-[15px] leading-snug ${
                    step.done
                      ? "text-muted line-through"
                      : "text-foreground"
                  }`}
                >
                  {healActionDisplayText(step, item.useOwnWords)}
                </p>
                <p className="mt-0.5 flex flex-wrap items-center gap-1.5 text-[12px] text-muted">
                  {status.includes("→") ? (
                    <>
                      <span>{status.split(" · → ")[0]}</span>
                      <LifeAreaChip
                        label={`→ ${status.split(" · → ")[1] ?? ""}`}
                        dreamId={
                          resolveStepDestination(item, step).kind === "life_area"
                            ? resolveStepDestination(item, step).lifeAreaId
                            : null
                        }
                        className="!h-[22px] !text-[11px]"
                      />
                    </>
                  ) : (
                    status
                  )}
                </p>
                {/* Was: I did it / Not yet buttons on current step. */}
              </div>
              <button
                type="button"
                aria-label="Edit step"
                onClick={() => openEdit(step)}
                className="mt-0.5 inline-flex size-8 shrink-0 cursor-pointer items-center justify-center rounded-lg text-accent-strong"
              >
                <Pencil className="size-3.5" strokeWidth={1.85} aria-hidden />
              </button>
            </li>
          );
        })}

        {edit?.actionId === "new" ? (
          <li className="border-b border-border py-3 last:border-b-0">
            <StepEditor
              edit={edit}
              item={item}
              onChange={setEdit}
              onSave={saveEdit}
              onCancel={() => setEdit(null)}
            />
          </li>
        ) : (
          <li className="pt-3">
            <button
              type="button"
              onClick={openAdd}
              className="flex w-full cursor-pointer items-center gap-3 text-left"
            >
              <span
                className="grid size-6 shrink-0 place-items-center rounded-full border border-border text-muted"
                aria-hidden
              >
                <Plus className="size-3.5" strokeWidth={2} />
              </span>
              <span className="text-[15px] font-medium text-foreground">
                Add a next step
              </span>
            </button>
          </li>
        )}
      </ul>

      {/* Was: full-width "Goes to" select (journal-steps).
          Now: compact "Add new steps to tracker" + pill (steps-tracker-fix-v2). */}
      <div className="mt-4 flex flex-wrap items-center gap-2 border-t border-border pt-4">
        <p className="text-[12px] text-muted">Add new steps to tracker</p>
        <TrackerDestPill
          value={itemDefault}
          onChange={setItemDefault}
          ariaLabel="Add new steps to tracker"
        />
      </div>

      {steps.some((s) => s.textOwn?.trim()) ? (
        <label className="mt-4 flex cursor-pointer items-center gap-2.5 text-[13px] text-foreground">
          <input
            type="checkbox"
            checked={item.useOwnWords}
            onChange={(e) =>
              onStore(
                patchHealItem(loadHealStore(), item.id, {
                  useOwnWords: e.target.checked,
                }),
              )
            }
            className="size-4 rounded border-border accent-[#C8A46A]"
          />
          Use my own words
        </label>
      ) : null}
    </section>
  );
}
