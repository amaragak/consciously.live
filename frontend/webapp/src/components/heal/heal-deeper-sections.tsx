/**
 * Heal deeper item sections: change card, thought card, work-on-it list,
 * theme link, released offer.
 */

import { useState, type ReactNode } from "react";
import {
  ChevronRight,
  Clock,
  Mail,
  MessageCircle,
  Wind,
} from "lucide-react";
import { HealHardDayLetterIcon } from "@/components/heal/heal-hard-day-letter";
import {
  buildHealChangeSnapshot,
  HEAL_GUIDED_PRACTICES,
  itemEyebrow,
  latestRunForPractice,
  linkedThemeDisplay,
  listHealThemeOptions,
  practiceStatusLine,
  practicesForItem,
  HEAL_WORK_ON_IT_IDS,
  practiceRunsForItem,
  suggestedNextPractice,
  thoughtIsEmpty,
  type HealGuidedPracticeId,
  type HealPracticeRun,
} from "@/lib/heal-deeper";
import { hardDayLetterStatusLine } from "@/lib/heal-hard-day-letter";
import {
  piecesForSetupKind,
  setupKindFromHealType,
} from "@/lib/heal-setup-kinds";
import {
  formatHealDate,
  patchHealItem,
  qualitiesNotComeBack,
  qualityFeelingState,
  qualityLabel,
  resolveThoughtField,
  type HealFillItIdea,
  type HealItem,
  type HealStoreV1,
  type HealThoughtBehind,
  type HealThoughtFieldKey,
} from "@/lib/heal-store";
import { HEAL_OUTLINE, HEAL_PRIMARY } from "@/components/heal/heal-bits";
import { HEAL_SETUP_GOLD } from "@/lib/heal-setup-kinds";

export function HealItemHeader({ item }: { item: HealItem }) {
  return (
    <header className="mb-4">
      <p className="text-[11px] font-semibold uppercase tracking-[1.6px] text-accent-strong">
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
        <h2 className="text-xs font-semibold uppercase tracking-[1.6px] text-accent-strong">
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
          {snap.stepMarks.map((m) => {
            const x = m.t * w;
            const scores = snap.checkinPoints.map((p) => p.score);
            const yApprox =
              scores.length < 2
                ? h / 2
                : (() => {
                    const i = m.t * (scores.length - 1);
                    const i0 = Math.floor(i);
                    const i1 = Math.min(scores.length - 1, i0 + 1);
                    const f = i - i0;
                    const score =
                      scores[i0]! * (1 - f) + scores[i1]! * f;
                    return h - ((score - min) / (max - min)) * (h - 8) - 4;
                  })();
            return (
              <g key={m.key}>
                <line
                  x1={x}
                  y1={0}
                  x2={x}
                  y2={h}
                  stroke="var(--heal-accent)"
                  strokeWidth="1"
                  strokeDasharray="3 3"
                  opacity={0.55}
                />
                <circle
                  cx={x}
                  cy={yApprox}
                  r={3.5}
                  fill="var(--heal-accent)"
                />
              </g>
            );
          })}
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
      {snap.stepMarks.length ? (
        <ul className="mt-3 space-y-1 border-t border-border/70 pt-3">
          {snap.stepMarks.map((m) => (
            <li key={m.key} className="text-[12px] text-muted">
              <span className="text-foreground">{m.label}</span>
              {m.dateLabel ? ` · ${m.dateLabel}` : ""}
            </li>
          ))}
        </ul>
      ) : null}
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

type ThoughtDraft = {
  thought: string;
  whatHappened: string;
  broughtUpBy: string;
  whereYouFeelIt: string;
  stopsYouFrom: string;
  whoYouWereThen: string;
  whatYouDidntKnow: string;
  whatYouMiss: string;
  whatYouDont: string;
  whatYouWantToKeep: string;
  whereBeliefFrom: string;
};

function draftFromBehind(
  tb: HealThoughtBehind | null | undefined,
  useOwnWords: boolean,
): ThoughtDraft {
  const field = (key: HealThoughtFieldKey) =>
    resolveThoughtField(tb, key, useOwnWords);
  return {
    thought: field("thought"),
    whatHappened: field("whatHappened"),
    broughtUpBy: field("broughtUpBy"),
    whereYouFeelIt: field("whereYouFeelIt"),
    stopsYouFrom: field("stopsYouFrom"),
    whoYouWereThen: field("whoYouWereThen"),
    whatYouDidntKnow: field("whatYouDidntKnow"),
    whatYouMiss: field("whatYouMiss"),
    whatYouDont: field("whatYouDont"),
    whatYouWantToKeep: field("whatYouWantToKeep"),
    whereBeliefFrom: field("whereBeliefFrom"),
  };
}

function historyLine(
  tb: HealThoughtBehind | null | undefined,
  key: string,
): string | null {
  const rows = tb?.history?.[key];
  const last = rows?.[rows.length - 1];
  if (!last?.text) return null;
  const when = last.at ? formatHealDate(last.at) : "";
  return when ? `${last.text} · ${when}` : last.text;
}

export function HealThoughtCard({
  item,
  onFind,
  onSave,
  onToggleOwnWords,
}: {
  item: HealItem;
  onFind: () => void;
  onSave: (next: ThoughtDraft) => void;
  onToggleOwnWords?: (next: boolean) => void;
}) {
  const empty = thoughtIsEmpty(item.thoughtBehind);
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState(() =>
    draftFromBehind(item.thoughtBehind, item.useOwnWords),
  );
  const kind = setupKindFromHealType(item.type);
  const pieces = piecesForSetupKind(kind);

  if (empty && !editing) {
    return (
      <section className="rounded-2xl border border-border bg-card p-5 shadow-[0_2px_10px_rgb(15_27_45_/_0.04)]">
        <h2 className="text-xs font-semibold uppercase tracking-[1.6px] text-accent-strong">
          What you tell yourself about it
        </h2>
        <p className="mt-3 text-sm text-muted">
          Find the thought that sits under this — what brings it up, where you feel it,
          and what it stops you doing.
        </p>
        <button type="button" className={`${HEAL_PRIMARY} mt-4`} onClick={onFind}>
          Add what you tell yourself about it
        </button>
      </section>
    );
  }

  const t = editing
    ? draft
    : draftFromBehind(item.thoughtBehind, item.useOwnWords);
  const extraFields: Array<{ key: keyof ThoughtDraft; histKey: string; label: string }> = [
    { key: "whatHappened", histKey: "whatHappened", label: "What happened" },
    { key: "broughtUpBy", histKey: "broughtUpBy", label: "When it hits" },
    { key: "stopsYouFrom", histKey: "stopsYouFrom", label: "Stops you from" },
  ];
  for (const p of pieces) {
    if (
      p.key === "whatHappened" ||
      p.key === "howYouFeel" ||
      p.key === "whenItHits" ||
      p.key === "whatItStops" ||
      p.key === "whatItMeant" ||
      p.key === "aWayToFillIt"
    ) {
      continue;
    }
    const map: Record<string, keyof ThoughtDraft> = {
      whoYouWereThen: "whoYouWereThen",
      whatYouDidntKnow: "whatYouDidntKnow",
      whatYouMiss: "whatYouMiss",
      whatYouDont: "whatYouDont",
      whatYouWantToKeep: "whatYouWantToKeep",
      whereBeliefFrom: "whereBeliefFrom",
    };
    const key = map[p.key];
    if (key) extraFields.push({ key, histKey: key, label: p.label });
  }
  const visibleExtra = editing
    ? extraFields
    : extraFields.filter((f) => Boolean(t[f.key]?.trim()));

  return (
    <section className="rounded-2xl border border-border bg-card p-5 shadow-[0_2px_10px_rgb(15_27_45_/_0.04)]">
      <div className="flex items-start justify-between gap-2">
        <h2 className="text-xs font-semibold uppercase tracking-[1.6px] text-accent-strong">
          What you said
        </h2>
        {!editing ? (
          <button
            type="button"
            className="cursor-pointer text-[13px] font-semibold text-accent-strong"
            onClick={() => {
              setDraft(draftFromBehind(item.thoughtBehind, item.useOwnWords));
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
            What you tell yourself
            <textarea
              value={draft.thought}
              onChange={(e) => setDraft((d) => ({ ...d, thought: e.target.value }))}
              rows={2}
              className="mt-1 w-full resize-none whitespace-pre-wrap break-words rounded-xl border border-border bg-background px-3 py-2 font-display text-[16px] leading-snug outline-none"
            />
          </label>
          {visibleExtra.map(({ key, label }) => (
            <label key={key} className="block text-[12px] font-semibold text-muted">
              {label}
              <textarea
                value={draft[key]}
                onChange={(e) => setDraft((d) => ({ ...d, [key]: e.target.value }))}
                rows={2}
                className="mt-1 w-full resize-none whitespace-pre-wrap break-words rounded-xl border border-border bg-background px-3 py-2 text-sm leading-snug outline-none"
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
          <p className="mt-3 whitespace-pre-wrap break-words text-[16px] leading-snug text-foreground">
            &ldquo;{t.thought}&rdquo;
          </p>
          {historyLine(item.thoughtBehind, "thought") ? (
            <p className="mt-1 whitespace-pre-wrap break-words text-[12px] text-muted line-through">
              {historyLine(item.thoughtBehind, "thought")}
            </p>
          ) : null}
          <dl className="mt-4 space-y-3">
            {visibleExtra.map(({ key, histKey, label }) => (
              <div key={key}>
                <dt
                  className="text-[11px] font-semibold uppercase tracking-[1.6px]"
                  style={{ color: HEAL_SETUP_GOLD }}
                >
                  {label}
                </dt>
                <dd className="mt-0.5 whitespace-pre-wrap break-words text-sm leading-snug text-foreground">
                  {t[key]}
                </dd>
                {historyLine(item.thoughtBehind, histKey) ? (
                  <dd className="mt-0.5 text-[12px] text-muted line-through">
                    {historyLine(item.thoughtBehind, histKey)}
                  </dd>
                ) : null}
              </div>
            ))}
          </dl>
          {onToggleOwnWords && item.thoughtBehind ? (
            <label className="mt-4 flex cursor-pointer items-center gap-2.5 text-[13px] text-foreground">
              <input
                type="checkbox"
                checked={item.useOwnWords}
                onChange={(e) => onToggleOwnWords(e.target.checked)}
                className="size-4 rounded border-border accent-[#C8A46A]"
              />
              Use my own words
            </label>
          ) : null}
        </>
      )}
    </section>
  );
}

export function HealWhatItMeantCard({
  store,
  item,
}: {
  store: HealStoreV1;
  item: HealItem;
}) {
  if (!item.qualities.length) return null;
  const missing = qualitiesNotComeBack(store, item, 5);
  const desc =
    item.useOwnWords && item.whatItMeantTextOwn?.trim()
      ? item.whatItMeantTextOwn
      : item.whatItMeantText;

  return (
    <section className="rounded-2xl border border-border bg-card p-5 shadow-[0_2px_10px_rgb(15_27_45_/_0.04)]">
      <h2 className="text-xs font-semibold uppercase tracking-[1.6px] text-accent-strong">
        What it meant
      </h2>
      <p className="mt-1 text-[13px] text-muted">
        How each one is coming back, from your check-ins.
      </p>
      {desc?.trim() ? (
        <p className="mt-2 text-[14px] leading-snug text-foreground/80">{desc}</p>
      ) : null}
      <ul className="mt-4 space-y-3">
        {item.qualities.map((q) => {
          const state = qualityFeelingState(store, item.id, q.id, 5);
          const label =
            state === "back"
              ? "Back"
              : state === "coming_back"
                ? "Coming back"
                : "Not yet";
          const dot =
            state === "back"
              ? "var(--success, #3d8b6e)"
              : state === "coming_back"
                ? HEAL_SETUP_GOLD
                : "rgb(15 27 45 / 0.22)";
          return (
            <li
              key={q.id}
              className="flex items-center justify-between gap-3"
            >
              <span className="flex min-w-0 items-center gap-2.5 text-[15px] font-medium text-foreground">
                <span
                  className="size-2 shrink-0 rounded-full"
                  style={{ backgroundColor: dot }}
                  aria-hidden
                />
                <span className="min-w-0 break-words">
                  {qualityLabel(item, q)}
                </span>
              </span>
              <span className="shrink-0 text-[13px] text-muted">{label}</span>
            </li>
          );
        })}
      </ul>
      {missing.length ? (
        <p className="mt-4 text-[14px] text-muted">
          {qualityLabel(item, missing[0]!)} hasn&apos;t come back yet.
        </p>
      ) : null}
    </section>
  );
}

/** Legacy full-page list — hero now owns this (heal-item-page-v4). Kept for Something else. */
export function HealWaysToFillIt({
  item,
  onAdd,
  onTried,
}: {
  store: HealStoreV1;
  item: HealItem;
  onAdd: () => void;
  onTried: (idea: HealFillItIdea) => void;
  onStore: (next: HealStoreV1) => void;
}) {
  const show =
    item.type === "regret" ||
    item.type === "grief" ||
    item.fillItIdeas.length > 0 ||
    item.qualities.length > 0;
  if (!show) return null;

  return (
    <section className="rounded-2xl border border-border bg-card p-5 shadow-[0_2px_10px_rgb(15_27_45_/_0.04)]">
      <h2 className="text-xs font-semibold uppercase tracking-[1.6px] text-accent-strong">
        Where you&apos;re finding these feelings again
      </h2>
      {item.fillItIdeas.length ? (
        <ul className="mt-3 space-y-4">
          {item.fillItIdeas.map((idea) => {
            const text =
              item.useOwnWords && idea.textOwn?.trim()
                ? idea.textOwn
                : idea.text;
            const already = idea.kind !== "to_try";
            return (
              <li
                key={idea.id}
                className="border-b border-border/50 pb-4 last:border-0 last:pb-0"
              >
                <p className="whitespace-pre-wrap break-words text-[15px] leading-snug text-foreground">
                  {text}
                  <span className="text-muted">
                    {" "}
                    · {already ? "Already in your life" : "To try"}
                  </span>
                </p>
                <button
                  type="button"
                  className="mt-2 cursor-pointer text-[13px] font-semibold text-accent-strong"
                  onClick={() => onTried(idea)}
                >
                  {already ? "Check in" : "I tried this"}
                </button>
              </li>
            );
          })}
        </ul>
      ) : (
        <p className="mt-3 text-sm text-muted">
          Nothing here yet. When something gives even a bit of that feeling, add
          it.
        </p>
      )}
      <button
        type="button"
        className="mt-4 cursor-pointer text-[13px] font-semibold text-accent-strong"
        onClick={onAdd}
      >
        + Add
      </button>
    </section>
  );
}

export function HealUpdateRow({ onUpdate }: { onUpdate: () => void }) {
  return (
    <button
      type="button"
      onClick={onUpdate}
      className="flex w-full cursor-pointer flex-col items-start gap-0.5 rounded-2xl border border-border bg-card px-5 py-4 text-left shadow-[0_2px_10px_rgb(15_27_45_/_0.04)]"
    >
      <span className="text-sm font-semibold text-foreground">Update this item</span>
      <span className="text-[12px] text-muted">
        Reopens the setup chat to say what&apos;s changed
      </span>
    </button>
  );
}

export function HealThenAndNowCard({ text }: { text: string }) {
  if (!text.trim()) return null;
  return (
    <section className="rounded-2xl border border-border bg-card p-5 shadow-[0_2px_10px_rgb(15_27_45_/_0.04)]">
      <h2 className="text-xs font-semibold uppercase tracking-[1.6px] text-accent-strong">
        What you&apos;d say to you back then
      </h2>
      <p className="mt-3 font-display text-[17px] italic leading-snug text-foreground">
        &ldquo;{text}&rdquo;
      </p>
    </section>
  );
}

export function HealPracticesDone({
  store,
  item,
  onOpen,
}: {
  store: HealStoreV1;
  item: HealItem;
  onOpen: (run: HealPracticeRun) => void;
}) {
  const runs = practiceRunsForItem(store, item.id);
  if (!runs.length) return null;
  return (
    <section className="rounded-2xl border border-border bg-card p-5 shadow-[0_2px_10px_rgb(15_27_45_/_0.04)]">
      <h2 className="text-xs font-semibold uppercase tracking-[1.6px] text-accent-strong">
        Practices done
      </h2>
      <ul className="mt-2">
        {runs.map((run) => {
          const def = HEAL_GUIDED_PRACTICES.find((p) => p.id === run.practiceId);
          const name = def?.name || run.resultLabel || run.practiceId;
          const day = formatHealDate(run.completedAt) || "";
          return (
            <li key={run.id}>
              <button
                type="button"
                onClick={() => onOpen(run)}
                className="flex w-full cursor-pointer items-baseline justify-between gap-3 border-b border-border/70 py-3 text-left last:border-b-0"
              >
                <span className="text-sm font-semibold text-foreground">{name}</span>
                <span className="shrink-0 text-[12px] text-muted">{day}</span>
              </button>
            </li>
          );
        })}
      </ul>
    </section>
  );
}

/** Leading kind icon in a mist circle (consciously-heal-exercise-rows). */
function HealExerciseKindIcon({ id }: { id: HealGuidedPracticeId }) {
  const icon: ReactNode =
    id === "then_and_now" ? (
      <Clock className="size-[15px]" strokeWidth={1.85} aria-hidden />
    ) : id === "friend" ? (
      <MessageCircle className="size-[15px]" strokeWidth={1.85} aria-hidden />
    ) : id === "unsent_letter" ? (
      <Mail className="size-[15px]" strokeWidth={1.85} aria-hidden />
    ) : id === "hard_day_letter" ? (
      <HealHardDayLetterIcon />
    ) : id === "let_it_go" ? (
      <Wind className="size-[15px]" strokeWidth={1.85} aria-hidden />
    ) : (
      <MessageCircle className="size-[15px]" strokeWidth={1.85} aria-hidden />
    );
  return (
    <span
      className="mt-0.5 grid size-9 shrink-0 place-items-center rounded-full bg-accent-soft text-foreground"
      aria-hidden
    >
      {icon}
    </span>
  );
}

export function HealWorkOnItList({
  store,
  item,
  onOpen,
  onOpenLetters,
}: {
  store: HealStoreV1;
  item: HealItem;
  onOpen: (id: HealGuidedPracticeId) => void;
  /** Unsent letter with kept letters → Your letters list. */
  onOpenLetters?: () => void;
}) {
  const defs = practicesForItem(item).filter((d) =>
    HEAL_WORK_ON_IT_IDS.includes(d.id),
  );
  const runs = practiceRunsForItem(store, item.id);
  const suggested = suggestedNextPractice(item, runs);

  return (
    <section className="rounded-2xl border border-border bg-card px-4 py-5 shadow-[0_2px_10px_rgb(15_27_45_/_0.04)]">
      <h2 className="px-1 text-xs font-semibold uppercase tracking-[1.6px] text-accent-strong">
        Exercises
      </h2>
      <ul className="mt-1">
        {defs.map((def) => {
          const run = latestRunForPractice(runs, item.id, def.id);
          const isSuggested = suggested === def.id;
          const displayName =
            def.id === "then_and_now" && item.type === "pattern"
              ? "Before it starts"
              : def.name;
          const letterCount =
            def.id === "unsent_letter"
              ? store.entries.filter(
                  (e) =>
                    e.itemId === item.id &&
                    e.kind === "letter" &&
                    e.promptKey !== "hard_day_letter",
                ).length
              : 0;
          const status =
            def.id === "unsent_letter"
              ? letterCount
                ? (() => {
                    const latest = store.entries
                      .filter(
                        (e) =>
                          e.itemId === item.id &&
                          e.kind === "letter" &&
                          e.promptKey !== "hard_day_letter",
                      )
                      .sort((a, b) => b.createdAt.localeCompare(a.createdAt))[0]!;
                    const day = formatHealDate(latest.createdAt) || "";
                    return `${letterCount} letter${letterCount === 1 ? "" : "s"} · last ${day}`;
                  })()
                : "Private, never sent"
              : def.id === "hard_day_letter"
                ? hardDayLetterStatusLine(store, item.id)
                : def.id === "let_it_go" && !run
                  ? def.statusHint
                  : !run && def.mode === "chat"
                    ? def.statusHint
                    : practiceStatusLine(def, run);
          return (
            <li key={def.id}>
              <button
                type="button"
                onClick={() => {
                  if (def.id === "unsent_letter" && letterCount && onOpenLetters) {
                    onOpenLetters();
                    return;
                  }
                  onOpen(def.id);
                }}
                className="flex w-full cursor-pointer items-center gap-3 border-b border-border py-3.5 text-left last:border-b-0"
              >
                <HealExerciseKindIcon id={def.id} />
                <span className="min-w-0 flex-1">
                  {isSuggested ? (
                    <span className="text-[11px] font-semibold uppercase tracking-[1.2px] text-accent-strong">
                      Suggested next
                    </span>
                  ) : null}
                  <span
                    className={`block text-[15px] font-semibold text-foreground ${
                      isSuggested ? "mt-0.5" : ""
                    }`}
                  >
                    {displayName}
                  </span>
                  <span className="mt-0.5 block text-[13px] text-muted">
                    {status}
                  </span>
                </span>
                <ChevronRight
                  className="size-4 shrink-0 text-muted"
                  strokeWidth={1.85}
                  aria-hidden
                />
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
          className="cursor-pointer text-[13px] font-semibold text-accent-strong"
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
        What it meant has been coming back in most check-ins lately. Mark this as
        resolved?
      </p>
      <div className="mt-3 flex flex-wrap gap-2">
        <button type="button" className={HEAL_PRIMARY} onClick={onMark}>
          Mark as resolved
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
