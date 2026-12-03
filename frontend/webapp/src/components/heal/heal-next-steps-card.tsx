/**
 * "Next steps out there" on a Heal item (consciously-heal-next-steps + after-setup).
 */

import { useState } from "react";
import { Link } from "@/lib/spa-nav";
import { BottomSheet } from "@/components/plan/raise-ceiling-panel";
import { HealFeelSlider } from "@/components/heal/heal-feel-slider";
import { HEAL_OUTLINE, HEAL_PRIMARY } from "@/components/heal/heal-bits";
import {
  actionsForItem,
  addHealAction,
  deleteHealAction,
  healActionDisplayText,
  loadHealStore,
  patchHealAction,
  patchHealItem,
  reorderHealActions,
  resolveThoughtField,
  saveHealStore,
  type HealAction,
  type HealItem,
  type HealStoreV1,
} from "@/lib/heal-store";
import {
  completeNextStepWithNote,
  currentNextStep,
  linkedLifeAreaId,
  nextStepStatusLine,
  syncNextStepsToTracker,
  trackerLinkHref,
} from "@/lib/heal-next-steps";
import { lifeAreaHrefById } from "@/lib/entity-href";
import { loadPlanDreamsStore } from "@/lib/plan-dreams";

/** Short user-owned questions (never AI-prescribed steps). */
const FIRST_STEP_QUESTIONS = [
  "What's the smallest thing you've been avoiding because of this?",
  "What would one small, doable version of that look like this week?",
  "Is there anything else that feels doable out there?",
] as const;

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
  const current = currentNextStep(steps);
  const [editing, setEditing] = useState(false);
  const [didOpen, setDidOpen] = useState<HealAction | null>(null);
  const [feel, setFeel] = useState(7);
  const [note, setNote] = useState("");
  const [pickArea, setPickArea] = useState(false);
  const [addFlowOpen, setAddFlowOpen] = useState(false);
  const [qIndex, setQIndex] = useState(0);
  const [answer, setAnswer] = useState("");
  // Always quote the tidied summary when reflecting their words back (heal-after-setup).
  const stopsTidy =
    resolveThoughtField(item.thoughtBehind, "stopsYouFrom", false).trim() ||
    item.thoughtBehind?.stopsYouFrom?.trim() ||
    "";
  const areaId = linkedLifeAreaId(item);
  const areaDream = areaId
    ? loadPlanDreamsStore().dreams.find((d) => d.id === areaId)
    : null;
  const trackerHref = trackerLinkHref(item);

  function commit(next: HealStoreV1) {
    const synced = syncNextStepsToTracker(next, item);
    saveHealStore(synced);
    onStore(synced);
  }

  function linkArea(id: string) {
    const next = {
      ...store,
      items: store.items.map((row) =>
        row.id === item.id
          ? {
              ...row,
              linkedLifeAreaIds: row.linkedLifeAreaIds.includes(id)
                ? row.linkedLifeAreaIds
                : [...row.linkedLifeAreaIds, id],
            }
          : row,
      ),
    };
    saveHealStore(next);
    const synced = syncNextStepsToTracker(next, {
      ...item,
      linkedLifeAreaIds: [
        ...(item.linkedLifeAreaIds.includes(id)
          ? item.linkedLifeAreaIds
          : [...item.linkedLifeAreaIds, id]),
      ],
    });
    saveHealStore(synced);
    onStore(synced);
    setPickArea(false);
  }

  function openAddFlow() {
    setQIndex(0);
    setAnswer("");
    setAddFlowOpen(true);
  }

  function closeAddFlow() {
    setAddFlowOpen(false);
    setAnswer("");
    setQIndex(0);
  }

  function saveAnswerAsStep() {
    const text = answer.trim();
    if (!text) return;
    commit(addHealAction(loadHealStore(), item.id, text, text));
    setAnswer("");
  }

  function goNextQuestion() {
    if (qIndex >= FIRST_STEP_QUESTIONS.length - 1) {
      closeAddFlow();
      return;
    }
    setQIndex((i) => i + 1);
    setAnswer("");
  }

  const addFlowSheet = (
    <BottomSheet
      open={addFlowOpen}
      onClose={closeAddFlow}
      title="Next steps out there"
      top={120}
      footer={
        <div className="flex flex-col gap-2">
          <button
            type="button"
            className={HEAL_PRIMARY}
            disabled={!answer.trim()}
            onClick={() => {
              saveAnswerAsStep();
              goNextQuestion();
            }}
          >
            {qIndex >= FIRST_STEP_QUESTIONS.length - 1
              ? "Save step"
              : "Add this step"}
          </button>
          <button
            type="button"
            className={HEAL_OUTLINE}
            onClick={() => {
              if (qIndex >= FIRST_STEP_QUESTIONS.length - 1) {
                closeAddFlow();
                return;
              }
              goNextQuestion();
            }}
          >
            {qIndex >= FIRST_STEP_QUESTIONS.length - 1 ? "Done" : "Skip"}
          </button>
        </div>
      }
    >
      <div className="flex flex-col gap-3 px-1 pb-2">
        <p className="text-[13px] text-muted">
          In your own words — Chat won&apos;t suggest what to do.
        </p>
        <p className="text-[15px] font-medium leading-snug text-foreground">
          {FIRST_STEP_QUESTIONS[qIndex]}
        </p>
        <textarea
          value={answer}
          onChange={(e) => setAnswer(e.target.value)}
          rows={3}
          placeholder="Your step…"
          className="w-full resize-none whitespace-pre-wrap break-words rounded-xl border border-border bg-background px-3 py-2 text-[15px] leading-snug outline-none focus:border-heal-accent"
        />
        <p className="text-[12px] text-muted">
          {qIndex + 1} of {FIRST_STEP_QUESTIONS.length}
        </p>
      </div>
    </BottomSheet>
  );

  if (!steps.length && !editing) {
    return (
      <section className="rounded-2xl border border-border bg-card p-5 shadow-[0_2px_10px_rgb(15_27_45_/_0.04)]">
        <div className="flex items-start justify-between gap-2">
          <h2 className="text-xs font-semibold uppercase tracking-[1.6px] text-accent-strong">
            Next steps out there
          </h2>
          <button
            type="button"
            className="shrink-0 cursor-pointer text-[13px] font-semibold text-accent-strong"
            onClick={openAddFlow}
          >
            + Add
          </button>
        </div>
        <p className="mt-2 text-sm leading-snug text-muted">
          Small things to do in real life, in your own words.
        </p>
        {pickArea ? <AreaPicker onPick={linkArea} /> : null}
        {addFlowSheet}
      </section>
    );
  }

  return (
    <section className="rounded-2xl border border-border bg-card p-5 shadow-[0_2px_10px_rgb(15_27_45_/_0.04)]">
      <div className="flex items-start justify-between gap-2">
        <h2 className="text-xs font-semibold uppercase tracking-[1.6px] text-accent-strong">
          Next steps out there
        </h2>
        <div className="flex items-center gap-3">
          <button
            type="button"
            className="cursor-pointer text-[13px] font-semibold text-accent-strong"
            onClick={() => setEditing((v) => !v)}
          >
            {editing ? "Done" : "Edit"}
          </button>
          <button
            type="button"
            className="cursor-pointer text-[13px] font-semibold text-accent-strong"
            onClick={openAddFlow}
          >
            + Add
          </button>
        </div>
      </div>
      <p className="mt-2 text-sm leading-snug text-muted">
        Small things to do out there, in your own words
        {stopsTidy ? (
          <>
            . From what it stops you doing: {stopsTidy.toLowerCase()}.
          </>
        ) : (
          "."
        )}
      </p>

      <ul className="mt-4 space-y-3">
        {steps.map((step, i) => {
          const isCurrent = current?.id === step.id;
          const status = nextStepStatusLine(steps, step);
          return (
            <li key={step.id} className="flex gap-3">
              <span
                className={`mt-0.5 grid size-6 shrink-0 place-items-center rounded-full text-[11px] font-semibold ${
                  step.done
                    ? "bg-heal-accent text-white"
                    : isCurrent
                      ? "border-2 border-[#C8A46A] text-[#C8A46A]"
                      : "border border-border text-muted"
                }`}
                aria-hidden
              >
                {step.done ? "✓" : ""}
              </span>
              <div className="min-w-0 flex-1">
                {editing ? (
                  <div className="flex flex-col gap-1.5">
                    <textarea
                      value={healActionDisplayText(step, item.useOwnWords)}
                      onChange={(e) => {
                        const v = e.target.value;
                        commit(
                          patchHealAction(
                            loadHealStore(),
                            step.id,
                            item.useOwnWords
                              ? { textOwn: v }
                              : { text: v },
                          ),
                        );
                      }}
                      rows={2}
                      className="w-full resize-none whitespace-pre-wrap break-words rounded-xl border border-border bg-background px-3 py-1.5 text-[15px] leading-snug outline-none focus:border-heal-accent"
                    />
                    <div className="flex gap-2 text-[12px]">
                      <button
                        type="button"
                        className="text-muted"
                        disabled={i === 0}
                        onClick={() => {
                          const ids = steps.map((s) => s.id);
                          [ids[i - 1], ids[i]] = [ids[i]!, ids[i - 1]!];
                          commit(
                            reorderHealActions(loadHealStore(), item.id, ids),
                          );
                        }}
                      >
                        Up
                      </button>
                      <button
                        type="button"
                        className="text-muted"
                        disabled={i === steps.length - 1}
                        onClick={() => {
                          const ids = steps.map((s) => s.id);
                          [ids[i], ids[i + 1]] = [ids[i + 1]!, ids[i]!];
                          commit(
                            reorderHealActions(loadHealStore(), item.id, ids),
                          );
                        }}
                      >
                        Down
                      </button>
                      <button
                        type="button"
                        className="text-danger"
                        onClick={() =>
                          commit(deleteHealAction(loadHealStore(), step.id))
                        }
                      >
                        Delete
                      </button>
                    </div>
                  </div>
                ) : (
                  <>
                    <p
                      className={`whitespace-pre-wrap break-words text-[15px] leading-snug ${
                        step.done
                          ? "text-muted line-through"
                          : "text-foreground"
                      }`}
                    >
                      {healActionDisplayText(step, item.useOwnWords)}
                    </p>
                    <p className="mt-0.5 text-[12px] text-muted">{status}</p>
                    {isCurrent && !editing ? (
                      <div className="mt-2 flex flex-wrap gap-2">
                        <button
                          type="button"
                          className={HEAL_PRIMARY}
                          onClick={() => {
                            setFeel(7);
                            setNote("");
                            setDidOpen(step);
                          }}
                        >
                          I did it
                        </button>
                        <button type="button" className={HEAL_OUTLINE}>
                          Not yet
                        </button>
                      </div>
                    ) : null}
                  </>
                )}
              </div>
            </li>
          );
        })}
      </ul>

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

      {trackerHref && areaDream ? (
        <p className="mt-4 text-[13px] text-muted">
          Also in{" "}
          <Link
            href={trackerHref}
            className="font-semibold text-heal-accent underline-offset-2 hover:underline"
          >
            {areaDream.title} › Tracker
          </Link>
        </p>
      ) : areaId ? (
        <p className="mt-4 text-[13px] text-muted">
          Also in{" "}
          <Link
            href={lifeAreaHrefById(areaId, "tracker")}
            className="font-semibold text-heal-accent underline-offset-2 hover:underline"
          >
            Tracker
          </Link>
        </p>
      ) : (
        <button
          type="button"
          className="mt-4 text-[13px] font-semibold text-heal-accent"
          onClick={() => setPickArea(true)}
        >
          Link a life area to put these in Tracker
        </button>
      )}

      {pickArea ? <AreaPicker onPick={linkArea} /> : null}

      <BottomSheet
        open={!!didOpen}
        onClose={() => setDidOpen(null)}
        title="How did it go?"
        top={120}
        footer={
          <div className="flex flex-col gap-2">
            <button
              type="button"
              className={HEAL_PRIMARY}
              onClick={() => {
                if (!didOpen) return;
                onStore(
                  completeNextStepWithNote({
                    actionId: didOpen.id,
                    score: feel,
                    note,
                    item,
                  }),
                );
                setDidOpen(null);
              }}
            >
              Save
            </button>
            <p className="text-center text-[12px] text-muted">
              Saves a check-in, marks the step done
              {note.trim() ? ", and adds a journal note" : ""}.
            </p>
          </div>
        }
      >
        {didOpen ? (
          <div className="flex flex-col gap-4 px-1 pb-2">
            <p className="whitespace-pre-wrap break-words text-[15px] text-foreground">
              {healActionDisplayText(didOpen, item.useOwnWords)}
            </p>
            <HealFeelSlider
              score={feel}
              onChange={setFeel}
              title="How you feel now"
              dark={false}
            />
            <label className="block">
              <span className="text-[13px] text-muted">
                Anything worth remembering? (optional)
              </span>
              <textarea
                value={note}
                onChange={(e) => setNote(e.target.value)}
                rows={3}
                className="mt-1.5 w-full resize-none whitespace-pre-wrap break-words rounded-xl border border-border bg-background px-3 py-2 text-[15px] outline-none focus:border-heal-accent"
              />
            </label>
          </div>
        ) : null}
      </BottomSheet>
      {addFlowSheet}
    </section>
  );
}

function AreaPicker({ onPick }: { onPick: (id: string) => void }) {
  const areas = loadPlanDreamsStore().dreams;
  if (!areas.length) {
    return (
      <p className="mt-3 text-[13px] text-muted">
        No life areas yet. Add one in Manifest first.
      </p>
    );
  }
  return (
    <div className="mt-3 flex flex-wrap gap-2">
      {areas.map((d) => (
        <button
          key={d.id}
          type="button"
          className={HEAL_OUTLINE}
          onClick={() => onPick(d.id)}
        >
          {d.title}
        </button>
      ))}
    </div>
  );
}
