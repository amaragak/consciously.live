/**
 * Finding the feelings again — unified places + next steps
 * (consciously-heal-finding-again).
 */

import { Check, Pencil, Plus } from "lucide-react";
// Was: MoreHorizontal (entry-page menu).
import { useEffect, useMemo, useState } from "react";
import { HEAL_OUTLINE, HEAL_PRIMARY } from "@/components/heal/heal-bits";
// Was: HealAnswerSegment / HealFindingsCheckInSheet (per-thing check-ins).
import { SelectChevron } from "@/components/select-chevron";
import { LifeAreaChip } from "@/components/plan/life-area-chip";
import {
  addHealFindingEntry,
  // Was: addHealQualityCheckin / completeHealFindingCheckIn (per-thing check-ins).
  answerHealFindingHelped,
  deleteHealFindingEntry,
  findingBroughtBackLabels,
  findingDisplayText,
  findingEntriesForItem,
  formatHealDate,
  loadHealStore,
  patchHealFindingEntry,
  patchHealItem,
  qualityLabel,
  saveHealStore,
  saveHealFindingFeelings,
  skipHealFindingFeelings,
  tickHealFindingEntry,
  type HealFindingEntry,
  type HealItem,
  type HealNextStepDestination,
  type HealNextStepWhen,
  type HealStoreV1,
} from "@/lib/heal-store";
import {
  defaultDestinationLabel,
  destinationsEqual,
  normalizeDestinationToLifeArea,
  resolveStepDestination,
  syncNextStepsToTracker,
  whenLabel,
} from "@/lib/heal-next-steps";
import { lifeAreaColorToken } from "@/lib/ideate-life-area-colors";
import { loadPlanDreamsStore } from "@/lib/plan-dreams";

/* Was: ANSWER_COLOR for per-thing check-in answers. */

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

function FeelingChips({
  item,
  selected,
  onChange,
}: {
  item: HealItem;
  selected: string[];
  onChange: (next: string[]) => void;
}) {
  if (!item.qualities.length) return null;
  return (
    <div className="flex flex-wrap gap-1.5">
      {item.qualities.map((q) => {
        const on = selected.includes(q.id);
        return (
          <button
            key={q.id}
            type="button"
            onClick={() =>
              onChange(
                on
                  ? selected.filter((id) => id !== q.id)
                  : [...selected, q.id],
              )
            }
            className={`cursor-pointer rounded-full px-3 py-1.5 text-[13px] font-semibold ${
              on
                ? "bg-[#1E232E] text-[#F3EDE2]"
                : "bg-[rgb(15_27_45_/_0.06)] text-foreground"
            }`}
          >
            {qualityLabel(item, q)}
          </button>
        );
      })}
    </div>
  );
}

/** After tick: Did it help? → optional feelings (simplify-checkins). */
function InlineAfterTickPanel({
  item,
  entry,
  onHelped,
  onSaveFeelings,
  onSkipFeelings,
}: {
  item: HealItem;
  entry: HealFindingEntry;
  onHelped: (helped: boolean) => void;
  onSaveFeelings: (ids: string[]) => void;
  onSkipFeelings: () => void;
}) {
  const [picked, setPicked] = useState<string[]>(entry.feelingIds ?? []);
  if (entry.status === "to_try") {
    return (
      <div className="mt-2 rounded-xl bg-[rgb(15_27_45_/_0.04)] px-3 py-3">
        <p className="text-[14px] font-semibold text-foreground">Did it help?</p>
        <div className="mt-3 flex flex-wrap gap-2">
          <button
            type="button"
            className={HEAL_PRIMARY}
            onClick={() => onHelped(true)}
          >
            Yes
          </button>
          <button
            type="button"
            className={HEAL_OUTLINE}
            onClick={() => onHelped(false)}
          >
            No
          </button>
        </div>
      </div>
    );
  }
  if (entry.status === "worked") {
    return (
      <div className="mt-2 rounded-xl bg-[rgb(15_27_45_/_0.04)] px-3 py-3">
        <p className="text-[14px] font-semibold text-foreground">
          Which feelings does it give you?
        </p>
        <div className="mt-2">
          <FeelingChips item={item} selected={picked} onChange={setPicked} />
        </div>
        <div className="mt-3 flex flex-wrap items-center gap-3">
          <button
            type="button"
            className={`${HEAL_PRIMARY} !h-9 !px-4 !text-[13px]`}
            onClick={() => onSaveFeelings(picked)}
          >
            Save
          </button>
          <button
            type="button"
            className="cursor-pointer text-[13px] font-semibold text-muted"
            onClick={onSkipFeelings}
          >
            Skip
          </button>
        </div>
      </div>
    );
  }
  return null;
}

/* Was: InlineFeelingsPanel with Yes/A bit/No per feeling + note. */

export type FindingAgainGroup = "worked" | "to_try" | "didnt_work";

export function HealFindingAgainCard({
  store,
  item,
  onStore,
  onOpenGroup,
}: {
  store: HealStoreV1;
  item: HealItem;
  onStore: (next: HealStoreV1) => void;
  onOpenGroup: (group: FindingAgainGroup) => void;
}) {
  const entries = findingEntriesForItem(store, item.id);
  // Pending-feelings Worked stays in the To try slot until Save/Skip.
  const worked = entries
    .filter((e) => e.status === "worked" && !e.pendingCheckIn)
    .sort((a, b) =>
      (b.doneAt || b.createdAt).localeCompare(a.doneAt || a.createdAt),
    );
  const toTry = entries.filter(
    (e) =>
      e.status === "to_try" ||
      (e.status === "worked" && e.pendingCheckIn),
  );
  const didnt = entries
    .filter((e) => e.status === "didnt_work")
    .sort((a, b) =>
      (b.doneAt || b.createdAt).localeCompare(a.doneAt || a.createdAt),
    );

  const [adding, setAdding] = useState(false);
  const [draftText, setDraftText] = useState("");
  const [draftWhen, setDraftWhen] = useState<HealNextStepWhen>("this_week");
  const [draftFeelings, setDraftFeelings] = useState<string[]>([]);
  const [editId, setEditId] = useState<string | null>(null);
  const [editText, setEditText] = useState("");
  const defaultDest = defaultDestForItem(item);

  function commit(next: HealStoreV1) {
    const synced = syncNextStepsToTracker(
      next,
      next.items.find((i) => i.id === item.id) ?? item,
    );
    saveHealStore(synced);
    onStore(synced);
  }

  const title =
    item.type === "pattern"
      ? "Meeting it differently"
      : "Finding the feelings again";

  /* Was: description + WORKED/TO TRY section labels + expanded Worked rows
     + All n › + tracker select on the card (consciously-heal-finding-again). */

  return (
    <section className="min-w-0 max-w-full overflow-x-hidden rounded-2xl border border-border bg-card p-5 shadow-[0_2px_10px_rgb(15_27_45_/_0.04)]">
      <button
        type="button"
        onClick={() => onOpenGroup("to_try")}
        className="cursor-pointer text-left"
      >
        <h2 className="text-xs font-semibold uppercase tracking-[1.6px] text-accent-strong">
          {title}
        </h2>
      </button>
      {/* Was:
      <p className="mt-1.5 text-[13px] text-muted">
        What you're doing to get the feelings back, and whether it's working.
      </p>
      */}

      <ul className="mt-4 space-y-3">
        {toTry.slice(0, 3).map((e) => {
          const dest = resolveStepDestination(item, e);
          const showArea =
            dest.kind === "life_area" &&
            !destinationsEqual(dest, defaultDest);
          const dreams = loadPlanDreamsStore().dreams;
          const area = showArea
            ? dreams.find((d) => d.id === dest.lifeAreaId)
            : null;
          const ticking = e.pendingCheckIn;
          return (
            <li key={e.id}>
              <div className="flex items-start gap-2.5">
                <button
                  type="button"
                  aria-label={`Mark ${findingDisplayText(e, item.useOwnWords)} done`}
                  disabled={ticking}
                  onClick={() =>
                    commit(tickHealFindingEntry(loadHealStore(), e.id))
                  }
                  className={`mt-0.5 grid size-5 shrink-0 place-items-center rounded-full border ${
                    ticking
                      ? "border-[rgb(61_139_110)] bg-[rgb(61_139_110_/_0.18)]"
                      : "border-border bg-transparent"
                  }`}
                >
                  {ticking ? (
                    <Check
                      className="size-3 text-[rgb(61_139_110)]"
                      strokeWidth={2.5}
                      aria-hidden
                    />
                  ) : null}
                </button>
                <div className="min-w-0 flex-1">
                  {editId === e.id ? (
                    <div>
                      <input
                        value={editText}
                        onChange={(ev) => setEditText(ev.target.value)}
                        className="w-full rounded-xl border border-border bg-background px-3 py-2 text-[15px] outline-none"
                        autoFocus
                      />
                      <div className="mt-2 flex gap-2">
                        <button
                          type="button"
                          className={HEAL_PRIMARY}
                          onClick={() => {
                            commit(
                              patchHealFindingEntry(loadHealStore(), e.id, {
                                text: editText.trim() || e.text,
                              }),
                            );
                            setEditId(null);
                          }}
                        >
                          Save
                        </button>
                        <button
                          type="button"
                          className={HEAL_OUTLINE}
                          onClick={() => setEditId(null)}
                        >
                          Cancel
                        </button>
                      </div>
                    </div>
                  ) : (
                    <button
                      type="button"
                      onClick={() => onOpenGroup("to_try")}
                      className="w-full cursor-pointer text-left"
                    >
                      <p
                        className={`text-[15px] font-semibold leading-snug ${
                          ticking
                            ? "text-muted line-through"
                            : "text-foreground"
                        }`}
                      >
                        {findingDisplayText(e, item.useOwnWords)}
                      </p>
                      {ticking ? (
                        <p className="mt-0.5 text-[13px] text-muted">
                          Done today
                        </p>
                      ) : (
                        <p className="mt-0.5 flex flex-wrap items-center gap-1.5 text-[13px] text-muted">
                          <span>{whenLabel(e.when)}</span>
                          {area ? (
                            <LifeAreaChip
                              label={`→ ${area.title}`}
                              colorId={area.colorId}
                              className="!text-[11px]"
                            />
                          ) : null}
                        </p>
                      )}
                    </button>
                  )}
                  {ticking ? (
                    <InlineAfterTickPanel
                      item={item}
                      entry={e}
                      onHelped={(helped) =>
                        commit(
                          answerHealFindingHelped(
                            loadHealStore(),
                            e.id,
                            helped,
                          ),
                        )
                      }
                      onSaveFeelings={(ids) =>
                        commit(
                          saveHealFindingFeelings(
                            loadHealStore(),
                            e.id,
                            ids,
                          ),
                        )
                      }
                      onSkipFeelings={() =>
                        commit(
                          skipHealFindingFeelings(loadHealStore(), e.id),
                        )
                      }
                    />
                  ) : null}
                </div>
                {!ticking && editId !== e.id ? (
                  <button
                    type="button"
                    aria-label="Edit"
                    onClick={() => {
                      setEditText(findingDisplayText(e, item.useOwnWords));
                      setEditId(e.id);
                    }}
                    className="inline-flex size-8 shrink-0 items-center justify-center rounded-lg text-accent-strong"
                  >
                    <Pencil className="size-3.5" strokeWidth={1.85} />
                  </button>
                ) : null}
              </div>
            </li>
          );
        })}
        <li>
          {adding ? (
            <div className="flex flex-col gap-2">
              <input
                value={draftText}
                onChange={(e) => setDraftText(e.target.value)}
                placeholder="Something to try"
                className="w-full rounded-xl border border-border bg-background px-3 py-2 text-[15px] outline-none"
                autoFocus
              />
              {item.qualities.length ? (
                <div>
                  <p className="mb-1.5 text-[12px] text-muted">
                    What feelings does it give you?
                  </p>
                  <FeelingChips
                    item={item}
                    selected={draftFeelings}
                    onChange={setDraftFeelings}
                  />
                </div>
              ) : null}
              <div className="flex flex-wrap gap-1.5">
                {(
                  [
                    ["this_week", "This week"],
                    ["this_month", "This month"],
                  ] as const
                ).map(([id, label]) => (
                  <button
                    key={id}
                    type="button"
                    onClick={() => setDraftWhen(id)}
                    className={`cursor-pointer rounded-full px-3 py-1.5 text-[13px] font-semibold ${
                      draftWhen === id
                        ? "bg-[#1E232E] text-[#F3EDE2]"
                        : "bg-[rgb(15_27_45_/_0.06)] text-foreground"
                    }`}
                  >
                    {label}
                  </button>
                ))}
              </div>
              <div className="flex gap-2">
                <button
                  type="button"
                  className={HEAL_PRIMARY}
                  onClick={() => {
                    commit(
                      addHealFindingEntry(loadHealStore(), item.id, {
                        text: draftText,
                        when: draftWhen,
                        destination: null,
                        feelingIds: draftFeelings,
                      }),
                    );
                    setDraftText("");
                    setDraftFeelings([]);
                    setAdding(false);
                  }}
                >
                  Save
                </button>
                <button
                  type="button"
                  className={HEAL_OUTLINE}
                  onClick={() => {
                    setDraftText("");
                    setDraftFeelings([]);
                    setAdding(false);
                  }}
                >
                  Cancel
                </button>
              </div>
            </div>
          ) : (
            <button
              type="button"
              className="inline-flex cursor-pointer items-center gap-1.5 text-[15px] font-semibold text-accent-strong"
              onClick={() => setAdding(true)}
            >
              <Plus className="size-4" strokeWidth={2} aria-hidden />
              Add something to try
            </button>
          )}
        </li>
      </ul>

      {worked.length ? (
        <button
          type="button"
          onClick={() => onOpenGroup("worked")}
          className="mt-4 flex w-full cursor-pointer items-center gap-2 text-left"
        >
          <span className="min-w-0 flex-1">
            <span className="block text-[15px] font-semibold text-foreground">
              Worked · {worked.length}
            </span>
            <span className="mt-0.5 block truncate text-[13px] text-muted">
              {worked
                .map((e) => findingDisplayText(e, item.useOwnWords))
                .join(" · ")}
            </span>
          </span>
          <SelectChevron direction="right" />
        </button>
      ) : null}

      {didnt.length ? (
        <button
          type="button"
          onClick={() => onOpenGroup("didnt_work")}
          className="mt-3 flex w-full cursor-pointer items-center gap-2 text-left"
        >
          <span className="min-w-0 flex-1">
            <span className="block text-[15px] font-semibold text-foreground">
              Didn&apos;t work · {didnt.length}
            </span>
            <span className="mt-0.5 block truncate text-[13px] text-muted">
              {didnt
                .map((e) => findingDisplayText(e, item.useOwnWords))
                .join(" · ")}
            </span>
          </span>
          <SelectChevron direction="right" />
        </button>
      ) : null}

      {/* Was: All n › row + tracker select footer on the card. */}
      <p className="sr-only">{defaultDestinationLabel(item)}</p>
    </section>
  );
}

function FindingRowEditor({
  item,
  entry,
  onSave,
  onCancel,
  onDelete,
}: {
  item: HealItem;
  entry: HealFindingEntry;
  onSave: (patch: {
    text: string;
    feelingIds: string[];
    when: HealNextStepWhen;
  }) => void;
  onCancel: () => void;
  onDelete: () => void;
}) {
  const [text, setText] = useState(findingDisplayText(entry, item.useOwnWords));
  const [feelings, setFeelings] = useState(entry.feelingIds ?? []);
  const [when, setWhen] = useState<HealNextStepWhen>(entry.when);
  return (
    <div className="rounded-xl border border-border bg-background p-3">
      <input
        value={text}
        onChange={(e) => setText(e.target.value)}
        className="w-full rounded-xl border border-border bg-card px-3 py-2 text-[15px] outline-none"
        autoFocus
      />
      {item.qualities.length ? (
        <div className="mt-2">
          <p className="mb-1.5 text-[12px] text-muted">
            What feelings does it give you?
          </p>
          <FeelingChips item={item} selected={feelings} onChange={setFeelings} />
        </div>
      ) : null}
      {entry.status === "to_try" ? (
        <div className="mt-2 flex flex-wrap gap-1.5">
          {(
            [
              ["this_week", "This week"],
              ["this_month", "This month"],
            ] as const
          ).map(([id, label]) => (
            <button
              key={id}
              type="button"
              onClick={() => setWhen(id)}
              className={`cursor-pointer rounded-full px-3 py-1.5 text-[13px] font-semibold ${
                when === id
                  ? "bg-[#1E232E] text-[#F3EDE2]"
                  : "bg-[rgb(15_27_45_/_0.06)] text-foreground"
              }`}
            >
              {label}
            </button>
          ))}
        </div>
      ) : null}
      <div className="mt-3 flex flex-wrap gap-2">
        <button
          type="button"
          className={HEAL_PRIMARY}
          onClick={() =>
            onSave({ text: text.trim() || entry.text, feelingIds: feelings, when })
          }
        >
          Save
        </button>
        <button type="button" className={HEAL_OUTLINE} onClick={onCancel}>
          Cancel
        </button>
        <button
          type="button"
          className="cursor-pointer text-[13px] font-semibold text-red-600"
          onClick={onDelete}
        >
          Delete
        </button>
      </div>
    </div>
  );
}

export function HealFindingAgainAllPage({
  store,
  item,
  onStore,
  scrollToGroup = "to_try",
  scrollToDidntWork = false,
  initialEditId,
}: {
  store: HealStoreV1;
  item: HealItem;
  onStore: (next: HealStoreV1) => void;
  /** @deprecated rows edit in place (simplify-checkins). */
  onOpenEntry?: (entryId: string) => void;
  scrollToGroup?: FindingAgainGroup;
  scrollToDidntWork?: boolean;
  initialEditId?: string;
}) {
  const entries = findingEntriesForItem(store, item.id);
  const worked = entries
    .filter((e) => e.status === "worked" && !e.pendingCheckIn)
    .sort((a, b) => (b.doneAt || "").localeCompare(a.doneAt || ""));
  const toTry = entries.filter(
    (e) =>
      e.status === "to_try" ||
      (e.status === "worked" && e.pendingCheckIn),
  );
  const didnt = entries
    .filter((e) => e.status === "didnt_work")
    .sort((a, b) => (b.doneAt || "").localeCompare(a.doneAt || ""));
  const [adding, setAdding] = useState(false);
  const [draft, setDraft] = useState("");
  const [draftFeelings, setDraftFeelings] = useState<string[]>([]);
  const [draftWhen, setDraftWhen] = useState<HealNextStepWhen>("this_week");
  const [editId, setEditId] = useState<string | null>(initialEditId ?? null);
  const defaultDest = defaultDestForItem(item);
  const [footerDest, setFooterDest] = useState(defaultDest);
  const targetGroup: FindingAgainGroup = scrollToDidntWork
    ? "didnt_work"
    : scrollToGroup;

  function commit(next: HealStoreV1) {
    const synced = syncNextStepsToTracker(
      next,
      next.items.find((i) => i.id === item.id) ?? item,
    );
    saveHealStore(synced);
    onStore(synced);
  }

  useEffect(() => {
    const id =
      targetGroup === "worked"
        ? "finding-worked"
        : targetGroup === "didnt_work"
          ? "finding-didnt-work"
          : "finding-to-try";
    const el = document.getElementById(id);
    if (el) el.scrollIntoView({ behavior: "smooth", block: "start" });
  }, [targetGroup]);

  useEffect(() => {
    if (initialEditId) setEditId(initialEditId);
  }, [initialEditId]);

  return (
    <div className="mx-auto flex w-full max-w-lg flex-col gap-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <button
          type="button"
          className="cursor-pointer text-[14px] font-semibold text-accent-strong"
          onClick={() => setAdding(true)}
        >
          + Add
        </button>
        <div className="flex flex-wrap items-center gap-2">
          <p className="text-[13px] text-muted">
            Add new things to try to tracker
          </p>
          <TrackerDestPill
            value={footerDest}
            ariaLabel="Tracker destination"
            onChange={(next) => {
              setFooterDest(next);
              const flat = normalizeDestinationToLifeArea(next);
              commit(
                patchHealItem(loadHealStore(), item.id, {
                  nextStepsGoTo: flat,
                  ...(flat.lifeAreaId &&
                  !item.linkedLifeAreaIds.includes(flat.lifeAreaId)
                    ? {
                        linkedLifeAreaIds: [
                          ...item.linkedLifeAreaIds,
                          flat.lifeAreaId,
                        ],
                      }
                    : {}),
                }),
              );
            }}
          />
        </div>
      </div>
      {adding ? (
        <div className="rounded-2xl border border-border bg-card p-4">
          <input
            value={draft}
            onChange={(e) => setDraft(e.target.value)}
            placeholder="Something to try"
            className="w-full rounded-xl border border-border bg-background px-3 py-2 text-[15px] outline-none"
            autoFocus
          />
          {item.qualities.length ? (
            <div className="mt-2">
              <p className="mb-1.5 text-[12px] text-muted">
                What feelings does it give you?
              </p>
              <FeelingChips
                item={item}
                selected={draftFeelings}
                onChange={setDraftFeelings}
              />
            </div>
          ) : null}
          <div className="mt-2 flex flex-wrap gap-1.5">
            {(
              [
                ["this_week", "This week"],
                ["this_month", "This month"],
              ] as const
            ).map(([id, label]) => (
              <button
                key={id}
                type="button"
                onClick={() => setDraftWhen(id)}
                className={`cursor-pointer rounded-full px-3 py-1.5 text-[13px] font-semibold ${
                  draftWhen === id
                    ? "bg-[#1E232E] text-[#F3EDE2]"
                    : "bg-[rgb(15_27_45_/_0.06)] text-foreground"
                }`}
              >
                {label}
              </button>
            ))}
          </div>
          <div className="mt-2 flex gap-2">
            <button
              type="button"
              className={HEAL_PRIMARY}
              onClick={() => {
                commit(
                  addHealFindingEntry(loadHealStore(), item.id, {
                    text: draft,
                    when: draftWhen,
                    feelingIds: draftFeelings,
                    destination: destinationsEqual(footerDest, defaultDest)
                      ? null
                      : footerDest,
                  }),
                );
                setDraft("");
                setDraftFeelings([]);
                setAdding(false);
              }}
            >
              Save
            </button>
            <button
              type="button"
              className={HEAL_OUTLINE}
              onClick={() => {
                setDraft("");
                setDraftFeelings([]);
                setAdding(false);
              }}
            >
              Cancel
            </button>
          </div>
        </div>
      ) : null}

      {worked.length ? (
        <section
          id="finding-worked"
          className="rounded-2xl border border-border bg-card p-5"
        >
          <h2 className="text-xs font-semibold uppercase tracking-[1.6px] text-accent-strong">
            Worked
          </h2>
          <ul className="mt-3 space-y-3">
            {worked.map((e) => {
              const brought = findingBroughtBackLabels(store, item, e.id);
              const date = brought.at
                ? formatHealDate(brought.at) || ""
                : e.doneAt
                  ? formatHealDate(e.doneAt) || ""
                  : "";
              return (
                <li key={e.id}>
                  {editId === e.id ? (
                    <FindingRowEditor
                      item={item}
                      entry={e}
                      onSave={(patch) => {
                        commit(
                          patchHealFindingEntry(loadHealStore(), e.id, {
                            text: patch.text,
                            feelingIds: patch.feelingIds,
                          }),
                        );
                        setEditId(null);
                      }}
                      onCancel={() => setEditId(null)}
                      onDelete={() => {
                        commit(deleteHealFindingEntry(loadHealStore(), e.id));
                        setEditId(null);
                      }}
                    />
                  ) : (
                    <div className="flex items-start gap-2.5">
                      <span className="mt-0.5 grid size-5 shrink-0 place-items-center rounded-full bg-[rgb(61_139_110_/_0.18)] text-[rgb(61_139_110)]">
                        <Check className="size-3" strokeWidth={2.5} aria-hidden />
                      </span>
                      <div className="min-w-0 flex-1">
                        <p className="text-[15px] font-semibold">
                          {findingDisplayText(e, item.useOwnWords)}
                        </p>
                        {brought.labels.length ? (
                          <p className="mt-0.5 text-[13px] text-[rgb(61_139_110)]">
                            {brought.labels.join(", ")}
                            {date ? ` · ${date}` : ""}
                          </p>
                        ) : date ? (
                          <p className="mt-0.5 text-[13px] text-muted">{date}</p>
                        ) : null}
                      </div>
                      <button
                        type="button"
                        aria-label="Edit"
                        onClick={() => setEditId(e.id)}
                        className="inline-flex size-8 shrink-0 items-center justify-center rounded-lg text-accent-strong"
                      >
                        <Pencil className="size-3.5" strokeWidth={1.85} />
                      </button>
                    </div>
                  )}
                </li>
              );
            })}
          </ul>
        </section>
      ) : null}

      <section
        id="finding-to-try"
        className="rounded-2xl border border-border bg-card p-5"
      >
        <h2 className="text-xs font-semibold uppercase tracking-[1.6px] text-accent-strong">
          To try
        </h2>
        {toTry.length ? (
          <ul className="mt-3 space-y-3">
            {toTry.map((e) => {
              const ticking = e.pendingCheckIn;
              return (
                <li key={e.id}>
                  {editId === e.id ? (
                    <FindingRowEditor
                      item={item}
                      entry={e}
                      onSave={(patch) => {
                        commit(
                          patchHealFindingEntry(loadHealStore(), e.id, {
                            text: patch.text,
                            feelingIds: patch.feelingIds,
                            when: patch.when,
                          }),
                        );
                        setEditId(null);
                      }}
                      onCancel={() => setEditId(null)}
                      onDelete={() => {
                        commit(deleteHealFindingEntry(loadHealStore(), e.id));
                        setEditId(null);
                      }}
                    />
                  ) : (
                    <div className="flex items-start gap-2.5">
                      <button
                        type="button"
                        aria-label={`Mark ${findingDisplayText(e, item.useOwnWords)} done`}
                        disabled={ticking}
                        onClick={() =>
                          commit(tickHealFindingEntry(loadHealStore(), e.id))
                        }
                        className={`mt-0.5 grid size-5 shrink-0 place-items-center rounded-full border ${
                          ticking
                            ? "border-[rgb(61_139_110)] bg-[rgb(61_139_110_/_0.18)]"
                            : "border-border bg-transparent"
                        }`}
                      >
                        {ticking ? (
                          <Check
                            className="size-3 text-[rgb(61_139_110)]"
                            strokeWidth={2.5}
                            aria-hidden
                          />
                        ) : null}
                      </button>
                      <div className="min-w-0 flex-1">
                        <p
                          className={`text-[15px] font-semibold ${
                            ticking ? "text-muted line-through" : ""
                          }`}
                        >
                          {findingDisplayText(e, item.useOwnWords)}
                        </p>
                        {!ticking ? (
                          <p className="mt-0.5 text-[13px] font-normal text-muted">
                            {whenLabel(e.when)}
                          </p>
                        ) : null}
                        {ticking ? (
                          <InlineAfterTickPanel
                            item={item}
                            entry={e}
                            onHelped={(helped) =>
                              commit(
                                answerHealFindingHelped(
                                  loadHealStore(),
                                  e.id,
                                  helped,
                                ),
                              )
                            }
                            onSaveFeelings={(ids) =>
                              commit(
                                saveHealFindingFeelings(
                                  loadHealStore(),
                                  e.id,
                                  ids,
                                ),
                              )
                            }
                            onSkipFeelings={() =>
                              commit(
                                skipHealFindingFeelings(
                                  loadHealStore(),
                                  e.id,
                                ),
                              )
                            }
                          />
                        ) : null}
                      </div>
                      {!ticking ? (
                        <button
                          type="button"
                          aria-label="Edit"
                          onClick={() => setEditId(e.id)}
                          className="inline-flex size-8 shrink-0 items-center justify-center rounded-lg text-accent-strong"
                        >
                          <Pencil className="size-3.5" strokeWidth={1.85} />
                        </button>
                      ) : null}
                    </div>
                  )}
                </li>
              );
            })}
          </ul>
        ) : (
          <p className="mt-3 text-[14px] text-muted">Nothing to try yet.</p>
        )}
      </section>

      {didnt.length ? (
        <section
          id="finding-didnt-work"
          className="rounded-2xl border border-border bg-card p-5"
        >
          <h2 className="text-xs font-semibold uppercase tracking-[1.6px] text-accent-strong">
            Didn&apos;t work
          </h2>
          <ul className="mt-3 space-y-3">
            {didnt.map((e) => {
              const date = e.doneAt ? formatHealDate(e.doneAt) || "" : "";
              return (
                <li key={e.id}>
                  {editId === e.id ? (
                    <FindingRowEditor
                      item={item}
                      entry={e}
                      onSave={(patch) => {
                        commit(
                          patchHealFindingEntry(loadHealStore(), e.id, {
                            text: patch.text,
                            feelingIds: patch.feelingIds,
                          }),
                        );
                        setEditId(null);
                      }}
                      onCancel={() => setEditId(null)}
                      onDelete={() => {
                        commit(deleteHealFindingEntry(loadHealStore(), e.id));
                        setEditId(null);
                      }}
                    />
                  ) : (
                    <div className="flex items-start gap-2.5">
                      <div className="min-w-0 flex-1">
                        <p className="text-[15px] font-semibold">
                          {findingDisplayText(e, item.useOwnWords)}
                        </p>
                        {date ? (
                          <p className="mt-0.5 text-[13px] text-muted">{date}</p>
                        ) : null}
                      </div>
                      <button
                        type="button"
                        aria-label="Edit"
                        onClick={() => setEditId(e.id)}
                        className="inline-flex size-8 shrink-0 items-center justify-center rounded-lg text-accent-strong"
                      >
                        <Pencil className="size-3.5" strokeWidth={1.85} />
                      </button>
                    </div>
                  )}
                </li>
              );
            })}
          </ul>
        </section>
      ) : null}
    </div>
  );
}

export function HealFindingEntryPage({
  onBack,
}: {
  store: HealStoreV1;
  item: HealItem;
  entryId: string;
  onStore: (next: HealStoreV1) => void;
  onBack: () => void;
}) {
  /* Was: Latest check-in / Earlier table / Check-in notes / Check in button
     (consciously-heal-simplify-checkins — rows edit in place on the list). */
  return (
    <div className="mx-auto max-w-lg">
      <p className="text-sm text-muted">Edit this from the list.</p>
      <button type="button" className={`${HEAL_OUTLINE} mt-3`} onClick={onBack}>
        Back
      </button>
    </div>
  );
}

export function useFindingGroups(store: HealStoreV1, itemId: string) {
  return useMemo(() => {
    const all = findingEntriesForItem(store, itemId);
    return {
      worked: all.filter((e) => e.status === "worked"),
      toTry: all.filter((e) => e.status === "to_try"),
      didnt: all.filter((e) => e.status === "didnt_work"),
      all,
    };
  }, [store, itemId]);
}
