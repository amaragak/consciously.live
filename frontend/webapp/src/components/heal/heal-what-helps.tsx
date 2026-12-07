/**
 * What helps — big things + nested to-try / tried
 * (consciously-heal-what-helps). Replaces Finding the feelings again UI.
 */

import { Check, Pencil, Plus } from "lucide-react";
import { useMemo, useState } from "react";
import { HEAL_OUTLINE, HEAL_PRIMARY } from "@/components/heal/heal-bits";
import { SelectChevron } from "@/components/select-chevron";
import {
  addHealHelpThing,
  addHealHelpTry,
  answerHealHelpTry,
  deleteHealHelpThing,
  deleteHealHelpTry,
  formatHealDate,
  helpThingById,
  helpThingsForItem,
  helpTriesForThing,
  helpTryWhenLabel,
  loadHealStore,
  patchHealHelpThing,
  patchHealHelpTry,
  qualityLabel,
  tickHealHelpTry,
  type HealHelpThing,
  type HealHelpTry,
  type HealHelpTryWhen,
  type HealItem,
  type HealStoreV1,
} from "@/lib/heal-store";

function feelingNames(item: HealItem, ids: string[]): string {
  return item.qualities
    .filter((q) => ids.includes(q.id))
    .map((q) => qualityLabel(item, q))
    .join(", ");
}

function ThingEditor({
  item,
  initialText,
  initialFeelingIds,
  onSave,
  onCancel,
  onDelete,
}: {
  item: HealItem;
  initialText: string;
  initialFeelingIds: string[];
  onSave: (text: string, feelingIds: string[]) => void;
  onCancel: () => void;
  onDelete?: () => void;
}) {
  const [text, setText] = useState(initialText);
  const [feelingIds, setFeelingIds] = useState<string[]>(initialFeelingIds);
  const toggle = (id: string) => {
    setFeelingIds((prev) =>
      prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id],
    );
  };
  return (
    <div className="flex flex-col gap-3">
      <input
        value={text}
        onChange={(e) => setText(e.target.value)}
        placeholder="e.g. Doing something creative"
        className="w-full rounded-xl border border-border bg-background px-3 py-2.5 text-[15px] outline-none"
        autoFocus
      />
      {item.qualities.length ? (
        <div>
          <p className="text-[12px] text-muted">Feelings it gives (optional)</p>
          <div className="mt-1.5 flex flex-wrap gap-1.5">
            {item.qualities.map((q) => {
              const on = feelingIds.includes(q.id);
              return (
                <button
                  key={q.id}
                  type="button"
                  onClick={() => toggle(q.id)}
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
        </div>
      ) : null}
      <div className="flex flex-wrap gap-2">
        <button
          type="button"
          className={HEAL_PRIMARY}
          disabled={!text.trim()}
          onClick={() => onSave(text.trim(), feelingIds)}
        >
          Save
        </button>
        <button type="button" className={HEAL_OUTLINE} onClick={onCancel}>
          Cancel
        </button>
        {onDelete ? (
          <button
            type="button"
            className="ml-auto cursor-pointer text-[13px] font-semibold text-[rgb(180_72_72)]"
            onClick={onDelete}
          >
            Delete
          </button>
        ) : null}
      </div>
    </div>
  );
}

function TryEditor({
  initialText,
  initialWhen,
  onSave,
  onCancel,
  onDelete,
}: {
  initialText: string;
  initialWhen: HealHelpTryWhen;
  onSave: (text: string, when: HealHelpTryWhen) => void;
  onCancel: () => void;
  onDelete?: () => void;
}) {
  const [text, setText] = useState(initialText);
  const [when, setWhen] = useState<HealHelpTryWhen>(initialWhen);
  return (
    <div className="flex flex-col gap-3">
      <input
        value={text}
        onChange={(e) => setText(e.target.value)}
        placeholder="Something concrete to try"
        className="w-full rounded-xl border border-border bg-background px-3 py-2.5 text-[15px] outline-none"
        autoFocus
      />
      <div>
        <p className="text-[12px] text-muted">When</p>
        <div className="mt-1.5 flex flex-wrap gap-1.5">
          {(
            [
              ["this_week", "This week"],
              ["this_month", "This month"],
              ["none", "No timing"],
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
      </div>
      <div className="flex flex-wrap gap-2">
        <button
          type="button"
          className={HEAL_PRIMARY}
          disabled={!text.trim()}
          onClick={() => onSave(text.trim(), when)}
        >
          Save
        </button>
        <button type="button" className={HEAL_OUTLINE} onClick={onCancel}>
          Cancel
        </button>
        {onDelete ? (
          <button
            type="button"
            className="ml-auto cursor-pointer text-[13px] font-semibold text-[rgb(180_72_72)]"
            onClick={onDelete}
          >
            Delete
          </button>
        ) : null}
      </div>
    </div>
  );
}

/** Item-page card: one row per big thing. */
export function HealWhatHelpsCard({
  store,
  item,
  onStore,
  onOpenThing,
}: {
  store: HealStoreV1;
  item: HealItem;
  onStore: (next: HealStoreV1) => void;
  onOpenThing: (thingId: string) => void;
}) {
  const things = helpThingsForItem(store, item.id);
  const [adding, setAdding] = useState(false);

  return (
    <section className="rounded-2xl border border-border bg-card p-5 shadow-[0_2px_10px_rgb(15_27_45_/_0.04)]">
      <h2 className="text-xs font-semibold uppercase tracking-[1.6px] text-accent-strong">
        What helps
      </h2>
      <p className="mt-2 text-sm leading-snug text-muted">
        Things that bring the feelings back.
      </p>
      <ul className="mt-3">
        {things.map((thing) => {
          const openTries = helpTriesForThing(store, thing.id).filter(
            (t) => t.status === "to_try",
          ).length;
          const gives = feelingNames(item, thing.feelingIds);
          return (
            <li key={thing.id} className="border-b border-border last:border-b-0">
              <button
                type="button"
                onClick={() => onOpenThing(thing.id)}
                className="flex w-full cursor-pointer items-center gap-3 py-3.5 text-left"
              >
                <span className="min-w-0 flex-1">
                  <span className="block text-[15px] font-semibold text-foreground">
                    {thing.text}
                  </span>
                  <span className="mt-0.5 block text-[13px] text-muted">
                    Gives you: {gives || "—"}
                    {openTries > 0
                      ? ` · ${openTries} thing${openTries === 1 ? "" : "s"} to try`
                      : ""}
                  </span>
                </span>
                <SelectChevron direction="right" />
              </button>
            </li>
          );
        })}
        {adding ? (
          <li className="border-b border-border py-3 last:border-b-0">
            <ThingEditor
              item={item}
              initialText=""
              initialFeelingIds={[]}
              onCancel={() => setAdding(false)}
              onSave={(text, feelingIds) => {
                onStore(
                  addHealHelpThing(loadHealStore(), item.id, {
                    text,
                    feelingIds,
                  }),
                );
                setAdding(false);
              }}
            />
          </li>
        ) : (
          <li className="pt-3">
            <button
              type="button"
              onClick={() => setAdding(true)}
              className="flex w-full cursor-pointer items-center gap-3 text-left"
            >
              <span
                className="grid size-6 shrink-0 place-items-center rounded-full border border-dashed border-accent-strong text-accent-strong"
                aria-hidden
              >
                <Plus className="size-3.5" strokeWidth={2} />
              </span>
              <span className="text-[15px] font-semibold text-accent-strong">
                Add something that helps
              </span>
            </button>
          </li>
        )}
      </ul>
    </section>
  );
}

function DidItHelpPanel({
  onAnswer,
}: {
  onAnswer: (helped: boolean) => void;
}) {
  return (
    <div className="mt-2 rounded-xl bg-[rgb(15_27_45_/_0.04)] px-3 py-3">
      <p className="text-[14px] font-semibold text-foreground">Did it help?</p>
      <p className="mt-1 text-[12px] text-muted">
        Either way, it&apos;s added to your small wins.
      </p>
      <div className="mt-2.5 flex gap-2">
        <button
          type="button"
          className={HEAL_PRIMARY}
          onClick={() => onAnswer(true)}
        >
          Yes
        </button>
        <button
          type="button"
          className={HEAL_OUTLINE}
          onClick={() => onAnswer(false)}
        >
          No
        </button>
      </div>
    </div>
  );
}

/** Big-thing detail: to try + tried. */
export function HealWhatHelpsThingPage({
  store,
  item,
  thingId,
  onStore,
}: {
  store: HealStoreV1;
  item: HealItem;
  thingId: string;
  onStore: (next: HealStoreV1) => void;
}) {
  const thing = helpThingById(store, thingId);
  const tries = useMemo(
    () => (thing ? helpTriesForThing(store, thing.id) : []),
    [store, thing],
  );
  const toTry = tries.filter((t) => t.status === "to_try");
  const tried = tries
    .filter((t) => t.status !== "to_try")
    .slice()
    .sort((a, b) => (b.triedAt || b.createdAt).localeCompare(a.triedAt || a.createdAt));

  const [editingThing, setEditingThing] = useState(false);
  const [addingTry, setAddingTry] = useState(false);
  const [editTryId, setEditTryId] = useState<string | null>(null);

  if (!thing) {
    return (
      <p className="text-sm text-muted">This was removed.</p>
    );
  }

  const gives = feelingNames(item, thing.feelingIds);

  return (
    <div className="mx-auto flex w-full max-w-lg flex-col gap-4">
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <p className="text-[13px] text-muted">
            Gives you: {gives || "—"}
          </p>
        </div>
        <button
          type="button"
          aria-label="Edit"
          className="grid size-9 shrink-0 cursor-pointer place-items-center rounded-full border border-border text-muted"
          onClick={() => setEditingThing(true)}
        >
          <Pencil className="size-4" strokeWidth={2} />
        </button>
      </div>

      {editingThing ? (
        <section className="rounded-2xl border border-border bg-card p-5">
          <ThingEditor
            item={item}
            initialText={thing.text}
            initialFeelingIds={thing.feelingIds}
            onCancel={() => setEditingThing(false)}
            onDelete={() => {
              onStore(deleteHealHelpThing(loadHealStore(), thing.id));
              setEditingThing(false);
            }}
            onSave={(text, feelingIds) => {
              onStore(
                patchHealHelpThing(loadHealStore(), thing.id, {
                  text,
                  feelingIds,
                }),
              );
              setEditingThing(false);
            }}
          />
        </section>
      ) : null}

      <section className="rounded-2xl border border-border bg-card p-5 shadow-[0_2px_10px_rgb(15_27_45_/_0.04)]">
        <h2 className="text-xs font-semibold uppercase tracking-[1.6px] text-accent-strong">
          To try
        </h2>
        <ul className="mt-3">
          {toTry.map((row) =>
            editTryId === row.id ? (
              <li key={row.id} className="border-b border-border py-3 last:border-b-0">
                <TryEditor
                  initialText={row.text}
                  initialWhen={row.when}
                  onCancel={() => setEditTryId(null)}
                  onDelete={() => {
                    onStore(deleteHealHelpTry(loadHealStore(), row.id));
                    setEditTryId(null);
                  }}
                  onSave={(text, when) => {
                    onStore(
                      patchHealHelpTry(loadHealStore(), row.id, { text, when }),
                    );
                    setEditTryId(null);
                  }}
                />
              </li>
            ) : (
              <li key={row.id} className="border-b border-border py-3 last:border-b-0">
                <div className="flex items-start gap-3">
                  <button
                    type="button"
                    aria-label="Mark tried"
                    className="mt-0.5 grid size-6 shrink-0 cursor-pointer place-items-center rounded-full border border-border"
                    onClick={() =>
                      onStore(tickHealHelpTry(loadHealStore(), row.id))
                    }
                  />
                  <div className="min-w-0 flex-1">
                    <p className="text-[15px] font-semibold text-foreground">
                      {row.text}
                    </p>
                    {helpTryWhenLabel(row.when) ? (
                      <p className="mt-0.5 text-[13px] text-muted">
                        {helpTryWhenLabel(row.when)}
                      </p>
                    ) : null}
                    {row.pendingDidItHelp ? (
                      <DidItHelpPanel
                        onAnswer={(helped) =>
                          onStore(
                            answerHealHelpTry(loadHealStore(), row.id, helped),
                          )
                        }
                      />
                    ) : null}
                  </div>
                  <button
                    type="button"
                    aria-label="Edit"
                    className="grid size-8 shrink-0 cursor-pointer place-items-center text-muted"
                    onClick={() => setEditTryId(row.id)}
                  >
                    <Pencil className="size-3.5" strokeWidth={2} />
                  </button>
                </div>
              </li>
            ),
          )}
          {addingTry ? (
            <li className="border-b border-border py-3 last:border-b-0">
              <TryEditor
                initialText=""
                initialWhen="none"
                onCancel={() => setAddingTry(false)}
                onSave={(text, when) => {
                  onStore(
                    addHealHelpTry(loadHealStore(), {
                      itemId: item.id,
                      thingId: thing.id,
                      text,
                      when,
                    }),
                  );
                  setAddingTry(false);
                }}
              />
            </li>
          ) : (
            <li className="pt-3">
              <button
                type="button"
                onClick={() => setAddingTry(true)}
                className="flex w-full cursor-pointer items-center gap-3 text-left"
              >
                <span
                  className="grid size-6 shrink-0 place-items-center rounded-full border border-dashed border-accent-strong text-accent-strong"
                  aria-hidden
                >
                  <Plus className="size-3.5" strokeWidth={2} />
                </span>
                <span className="text-[15px] font-semibold text-accent-strong">
                  Add something to try
                </span>
              </button>
            </li>
          )}
        </ul>
      </section>

      {tried.length ? (
        <section className="rounded-2xl border border-border bg-card p-5 shadow-[0_2px_10px_rgb(15_27_45_/_0.04)]">
          <h2 className="text-xs font-semibold uppercase tracking-[1.6px] text-accent-strong">
            Tried
          </h2>
          <ul className="mt-3">
            {tried.map((row) => (
              <TriedRow key={row.id} row={row} />
            ))}
          </ul>
        </section>
      ) : null}
    </div>
  );
}

function TriedRow({ row }: { row: HealHelpTry }) {
  const helped = row.status === "helped";
  const date = formatHealDate(row.triedAt || row.createdAt);
  return (
    <li className="flex items-start gap-3 border-b border-border py-3 last:border-b-0">
      <span
        className={`mt-0.5 grid size-6 shrink-0 place-items-center rounded-full ${
          helped
            ? "bg-[rgb(61_139_110_/_0.15)] text-[rgb(61_139_110)]"
            : "bg-[rgb(15_27_45_/_0.06)] text-muted"
        }`}
        aria-hidden
      >
        <Check className="size-3.5" strokeWidth={2.5} />
      </span>
      <div className="min-w-0 flex-1">
        <p
          className={`text-[15px] font-semibold ${
            helped ? "text-foreground" : "text-muted line-through"
          }`}
        >
          {row.text}
        </p>
        <p className="mt-0.5 text-[13px] text-muted">
          {helped ? "Helped" : "Didn't help"}
          {date ? ` · ${date}` : ""}
        </p>
      </div>
    </li>
  );
}

// Keep type export for callers that list things.
export type { HealHelpThing };
