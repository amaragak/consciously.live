/**
 * Heal deeper item sections: change card, thought card, work-on-it list,
 * theme link, released offer.
 */

import { useState } from "react";
import {
  buildHealChangeSnapshot,
  itemEyebrow,
  latestRunForPractice,
  linkedThemeDisplay,
  listHealThemeOptions,
  practiceStatusLine,
  practicesForItem,
  practiceRunsForItem,
  suggestedNextPractice,
  thoughtIsEmpty,
  type HealGuidedPracticeId,
} from "@/lib/heal-deeper";
import {
  patchHealItem,
  type HealItem,
  type HealStoreV1,
} from "@/lib/heal-store";
import { HEAL_OUTLINE, HEAL_PRIMARY } from "@/components/heal/heal-bits";

export function HealItemHeader({ item }: { item: HealItem }) {
  return (
    <header className="mb-4">
      <p className="text-[11px] font-semibold uppercase tracking-[1.6px] text-heal-accent">
        {itemEyebrow(item)}
      </p>
      <h1 className="mt-1 font-display text-[28px] leading-[1.1] text-foreground lg:text-[36px]">
        {item.title}
      </h1>
    </header>
  );
}

export function HealChangeCard({
  store,
  item,
}: {
  store: HealStoreV1;
  item: HealItem;
}) {
  const snap = buildHealChangeSnapshot(store, item);
  if (!snap) return null;
  const maxJ = Math.max(1, ...snap.journalBars.map((b) => b.count));
  const scores = snap.checkinPoints.map((p) => p.score);
  const min = 1;
  const max = 10;
  const w = 220;
  const h = 48;
  const pts =
    scores.length < 2
      ? ""
      : scores
          .map((score, i) => {
            const x = (i / (scores.length - 1)) * w;
            const y = h - ((score - min) / (max - min)) * (h - 8) - 4;
            return `${x},${y}`;
          })
          .join(" ");

  return (
    <section className="rounded-2xl border border-border bg-card p-5 shadow-[0_2px_10px_rgb(15_27_45_/_0.04)]">
      <div className="flex items-baseline justify-between gap-2">
        <h2 className="text-xs font-semibold uppercase tracking-[1.6px] text-heal-accent">
          How it&apos;s changing
        </h2>
        {snap.sinceLabel ? (
          <p className="text-[12px] text-muted">Since {snap.sinceLabel}</p>
        ) : null}
      </div>
      <p className="mt-3 font-display text-[18px] leading-snug text-foreground">
        {snap.sentence}
      </p>
      {pts ? (
        <svg
          className="mt-4 w-full"
          viewBox={`0 0 ${w} ${h}`}
          preserveAspectRatio="none"
          aria-hidden
          height={48}
        >
          <polyline
            points={pts}
            fill="none"
            stroke="var(--heal-accent)"
            strokeWidth="2"
            strokeLinejoin="round"
            strokeLinecap="round"
          />
        </svg>
      ) : null}
      <div className="mt-1 flex justify-between text-[11px] text-muted">
        {snap.checkinPoints.map((p) => (
          <span key={p.key}>{p.label}</span>
        ))}
      </div>
      <p className="mt-4 text-[12px] font-semibold text-muted">
        Journal entries about it
      </p>
      <div className="mt-2 flex items-end gap-2">
        {snap.journalBars.map((b) => (
          <div key={b.key} className="flex min-w-0 flex-1 flex-col items-center gap-1">
            <div
              className="w-full rounded-sm bg-heal-accent/70"
              style={{ height: `${Math.max(4, (b.count / maxJ) * 36)}px` }}
              title={`${b.count}`}
            />
            <span className="text-[10px] text-muted">{b.label}</span>
          </div>
        ))}
      </div>
    </section>
  );
}

export function HealThoughtCard({
  item,
  onFind,
  onSave,
}: {
  item: HealItem;
  onFind: () => void;
  onSave: (next: {
    thought: string;
    broughtUpBy: string;
    whereYouFeelIt: string;
    stopsYouFrom: string;
  }) => void;
}) {
  const empty = thoughtIsEmpty(item.thoughtBehind);
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState({
    thought: item.thoughtBehind?.thought ?? "",
    broughtUpBy: item.thoughtBehind?.broughtUpBy ?? "",
    whereYouFeelIt: item.thoughtBehind?.whereYouFeelIt ?? "",
    stopsYouFrom: item.thoughtBehind?.stopsYouFrom ?? "",
  });

  if (empty && !editing) {
    return (
      <section className="rounded-2xl border border-border bg-card p-5 shadow-[0_2px_10px_rgb(15_27_45_/_0.04)]">
        <h2 className="text-xs font-semibold uppercase tracking-[1.6px] text-heal-accent">
          The thought behind it
        </h2>
        <p className="mt-3 text-sm text-muted">
          Find the thought that sits under this — what brings it up, where you feel it,
          and what it stops you doing.
        </p>
        <button type="button" className={`${HEAL_PRIMARY} mt-4`} onClick={onFind}>
          Find the thought behind it
        </button>
      </section>
    );
  }

  const t = editing ? draft : {
    thought: item.thoughtBehind?.thought ?? "",
    broughtUpBy: item.thoughtBehind?.broughtUpBy ?? "",
    whereYouFeelIt: item.thoughtBehind?.whereYouFeelIt ?? "",
    stopsYouFrom: item.thoughtBehind?.stopsYouFrom ?? "",
  };

  return (
    <section className="rounded-2xl border border-border bg-card p-5 shadow-[0_2px_10px_rgb(15_27_45_/_0.04)]">
      <div className="flex items-start justify-between gap-2">
        <h2 className="text-xs font-semibold uppercase tracking-[1.6px] text-heal-accent">
          The thought behind it
        </h2>
        {!editing ? (
          <button
            type="button"
            className="cursor-pointer text-[13px] font-semibold text-heal-accent"
            onClick={() => {
              setDraft({
                thought: item.thoughtBehind?.thought ?? "",
                broughtUpBy: item.thoughtBehind?.broughtUpBy ?? "",
                whereYouFeelIt: item.thoughtBehind?.whereYouFeelIt ?? "",
                stopsYouFrom: item.thoughtBehind?.stopsYouFrom ?? "",
              });
              setEditing(true);
            }}
          >
            Edit
          </button>
        ) : null}
      </div>
      {editing ? (
        <div className="mt-3 space-y-3">
          <label className="block text-[12px] font-semibold text-muted">
            The thought
            <textarea
              value={draft.thought}
              onChange={(e) => setDraft((d) => ({ ...d, thought: e.target.value }))}
              rows={2}
              className="mt-1 w-full resize-none rounded-xl border border-border bg-background px-3 py-2 font-display text-[16px] outline-none"
            />
          </label>
          {(
            [
              ["broughtUpBy", "Brought up by"],
              ["whereYouFeelIt", "Where you feel it"],
              ["stopsYouFrom", "Stops you from"],
            ] as const
          ).map(([key, label]) => (
            <label key={key} className="block text-[12px] font-semibold text-muted">
              {label}
              <input
                value={draft[key]}
                onChange={(e) => setDraft((d) => ({ ...d, [key]: e.target.value }))}
                className="mt-1 w-full rounded-xl border border-border bg-background px-3 py-2 text-sm outline-none"
              />
            </label>
          ))}
          <div className="flex gap-2">
            <button
              type="button"
              className={HEAL_PRIMARY}
              onClick={() => {
                onSave(draft);
                setEditing(false);
              }}
            >
              Save
            </button>
            <button
              type="button"
              className={HEAL_OUTLINE}
              onClick={() => setEditing(false)}
            >
              Cancel
            </button>
          </div>
        </div>
      ) : (
        <>
          <p className="mt-3 font-display text-[18px] italic leading-snug text-foreground">
            &ldquo;{t.thought}&rdquo;
          </p>
          <dl className="mt-4 space-y-3">
            {(
              [
                ["Brought up by", t.broughtUpBy],
                ["Where you feel it", t.whereYouFeelIt],
                ["Stops you from", t.stopsYouFrom],
              ] as const
            ).map(([label, value]) => (
              <div key={label}>
                <dt className="text-[11px] font-semibold uppercase tracking-[1.2px] text-muted">
                  {label}
                </dt>
                <dd className="mt-0.5 text-sm text-foreground">{value || "—"}</dd>
              </div>
            ))}
          </dl>
        </>
      )}
    </section>
  );
}

export function HealWorkOnItList({
  store,
  item,
  onOpen,
}: {
  store: HealStoreV1;
  item: HealItem;
  onOpen: (id: HealGuidedPracticeId) => void;
}) {
  const defs = practicesForItem(item);
  const runs = practiceRunsForItem(store, item.id);
  const suggested = suggestedNextPractice(item, runs);

  return (
    <section className="rounded-2xl border border-border bg-card p-5 shadow-[0_2px_10px_rgb(15_27_45_/_0.04)]">
      <h2 className="text-xs font-semibold uppercase tracking-[1.6px] text-heal-accent">
        Work on it
      </h2>
      <ul className="mt-2">
        {defs.map((def) => {
          const run = latestRunForPractice(runs, item.id, def.id);
          const isSuggested = suggested === def.id;
          const status =
            def.id === "let_it_go" && !run
              ? def.statusHint
              : !run && def.mode === "chat"
                ? def.statusHint
                : practiceStatusLine(def, run);
          return (
            <li key={def.id}>
              <button
                type="button"
                onClick={() => onOpen(def.id)}
                className="flex w-full cursor-pointer flex-col items-start gap-0.5 border-b border-border/70 py-3 text-left last:border-b-0"
              >
                {isSuggested ? (
                  <span className="text-[11px] font-semibold uppercase tracking-[1.2px] text-heal-accent">
                    Suggested next
                  </span>
                ) : null}
                <span className="text-sm font-semibold text-foreground">{def.name}</span>
                <span className="text-[12px] text-muted">{status}</span>
              </button>
            </li>
          );
        })}
      </ul>
    </section>
  );
}

export function HealThemeLink({
  store,
  item,
  onStore,
}: {
  store: HealStoreV1;
  item: HealItem;
  onStore: (next: HealStoreV1) => void;
}) {
  const linked = linkedThemeDisplay(item);
  const [open, setOpen] = useState(false);
  const options = open ? listHealThemeOptions() : [];

  return (
    <section className="rounded-2xl border border-border bg-card p-4 shadow-[0_2px_10px_rgb(15_27_45_/_0.04)]">
      <div className="flex items-center justify-between gap-2">
        <div>
          <p className="text-[11px] font-semibold uppercase tracking-[1.2px] text-muted">
            Journal theme
          </p>
          <p className="mt-0.5 text-sm text-foreground">
            {linked ? linked : "Not linked yet"}
          </p>
        </div>
        <button
          type="button"
          className="cursor-pointer text-[13px] font-semibold text-heal-accent"
          onClick={() => setOpen((v) => !v)}
        >
          {linked ? "Change" : "Pick a theme"}
        </button>
      </div>
      {open ? (
        <ul className="mt-3 max-h-48 overflow-y-auto border-t border-border/70 pt-2">
          {options.length === 0 ? (
            <li className="py-2 text-[13px] text-muted">No themes yet.</li>
          ) : (
            options.map((opt) => (
              <li key={opt.key}>
                <button
                  type="button"
                  className="w-full cursor-pointer py-2 text-left text-sm"
                  onClick={() => {
                    onStore(
                      patchHealItem(store, item.id, { journalThemeKey: opt.key }),
                    );
                    setOpen(false);
                  }}
                >
                  {opt.name}
                </button>
              </li>
            ))
          )}
        </ul>
      ) : null}
    </section>
  );
}

export function HealReleasedOffer({
  onMark,
  onDismiss,
}: {
  onMark: () => void;
  onDismiss: () => void;
}) {
  return (
    <section className="rounded-2xl border border-heal-border bg-heal-tint p-4">
      <p className="text-sm text-foreground">
        Check-ins have stayed on good days for a few weeks. Mark this as Released?
      </p>
      <div className="mt-3 flex flex-wrap gap-2">
        <button type="button" className={HEAL_PRIMARY} onClick={onMark}>
          Mark as Released
        </button>
        <button type="button" className={HEAL_OUTLINE} onClick={onDismiss}>
          Not yet
        </button>
      </div>
    </section>
  );
}

export function HealBadDayResult({ text }: { text: string }) {
  if (!text.trim()) return null;
  return (
    <section className="rounded-2xl border border-border bg-card p-4 shadow-[0_2px_10px_rgb(15_27_45_/_0.04)]">
      <p className="text-[11px] font-semibold uppercase tracking-[1.2px] text-muted">
        On bad days
      </p>
      <p className="mt-2 font-display text-[16px] italic leading-snug">
        &ldquo;{text}&rdquo;
      </p>
    </section>
  );
}
