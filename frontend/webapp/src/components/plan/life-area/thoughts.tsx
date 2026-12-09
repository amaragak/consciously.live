/**
 * Life area Thoughts tab (consciously-life-area-thoughts).
 * Shared Journal thoughts attached to this life area.
 */

import { ChevronRight, Pin } from "lucide-react";
import { useEffect, useMemo, useRef, useState } from "react";
import { useSearchParams } from "react-router-dom";
import { DictationMicButton } from "@/components/dictation-mic-button";
import { AREA_LABEL, MIST, formatShortDate } from "@/components/plan/life-area/kit";
import {
  createJournalThought,
  deleteJournalThought,
  JOURNAL_THOUGHT_TAG_OPTIONS,
  journalThoughtsForLifeArea,
  journalThoughtTagLabel,
  migrateLifeAreaThoughtsToJournal,
  patchJournalThought,
  thoughtPlainText,
  type JournalThoughtTag,
} from "@/lib/journal-thoughts";
import {
  JOURNAL_STORE_CHANGED,
  type JournalEntry,
} from "@/lib/journal-storage";
import type { PlanDream, ThoughtKind } from "@/lib/plan-dreams";
import { subscribeIdeateCloud } from "@/lib/ideate-cloud";

/* Was: legacy ThoughtKind chips / dots (Hard blocker, Resistance, …).
export const THOUGHT_KIND_DOT: Record<ThoughtKind, string> = { … };
*/
export const THOUGHT_KIND_DOT: Record<ThoughtKind, string> = {
  win: "bg-emerald-600",
  hard_blocker: "bg-rose-600",
  resistance: "bg-amber-600",
  insight: "bg-sky-600",
  question: "bg-accent",
  intention: "bg-teal-600",
  progress: "bg-lime-700",
};

export function ThoughtKindChip({ kind }: { kind: ThoughtKind | null }) {
  if (!kind) return null;
  const mapped =
    kind === "hard_blocker" || kind === "resistance"
      ? "blocker"
      : kind === "progress"
        ? "win"
        : kind === "intention"
          ? "insight"
          : kind === "win" || kind === "insight" || kind === "question"
            ? kind
            : null;
  const label = journalThoughtTagLabel(mapped);
  if (!label) return null;
  return (
    <span className="inline-flex items-center gap-1 rounded-full bg-accent-soft px-2 py-0.5 text-[11px] font-semibold text-accent-link">
      {label}
    </span>
  );
}

type Props = {
  dream: PlanDream;
  onPatch: (partial: Partial<PlanDream>) => void;
  onRefresh: () => void;
};

type FilterId = "all" | JournalThoughtTag | `theme:${string}`;

export function LifeAreaThoughts({ dream, onPatch, onRefresh }: Props) {
  void onPatch;
  const [search] = useSearchParams();
  const [draft, setDraft] = useState("");
  const [tag, setTag] = useState<JournalThoughtTag | null>(null);
  const [filter, setFilter] = useState<FilterId>("all");
  const [tick, setTick] = useState(0);
  const [editId, setEditId] = useState<string | null>(null);
  const inputRef = useRef<HTMLTextAreaElement | null>(null);
  const filterRef = useRef<HTMLDivElement | null>(null);
  const [filterOverflow, setFilterOverflow] = useState(false);

  useEffect(() => {
    if (migrateLifeAreaThoughtsToJournal(dream)) {
      onRefresh();
      setTick((n) => n + 1);
    }
  }, [dream.id, dream.lifeAreaThoughtsMigrated, onRefresh]);

  useEffect(() => {
    return subscribeIdeateCloud(() => setTick((n) => n + 1));
  }, []);

  useEffect(() => {
    const bump = () => setTick((n) => n + 1);
    window.addEventListener("storage", bump);
    window.addEventListener(JOURNAL_STORE_CHANGED, bump);
    return () => {
      window.removeEventListener("storage", bump);
      window.removeEventListener(JOURNAL_STORE_CHANGED, bump);
    };
  }, []);

  const thoughts = useMemo(() => {
    void tick;
    return journalThoughtsForLifeArea(dream.id);
  }, [dream.id, tick]);

  useEffect(() => {
    const id = search.get("thought");
    if (!id) return;
    setFilter("all");
    const timer = window.setTimeout(() => {
      const el = document.getElementById(`thought-${id}`);
      if (!el) return;
      el.scrollIntoView({ block: "center" });
      el.classList.add("rounded-xl", "bg-accent-soft");
      window.setTimeout(
        () => el.classList.remove("rounded-xl", "bg-accent-soft"),
        2200,
      );
    }, 80);
    return () => window.clearTimeout(timer);
  }, [search, thoughts]);

  const counts = useMemo(() => {
    const map = new Map<JournalThoughtTag, number>();
    for (const row of thoughts) {
      const t = row.thoughtTag;
      if (!t) continue;
      map.set(t, (map.get(t) ?? 0) + 1);
    }
    return map;
  }, [thoughts]);

  const recent30 = useMemo(() => {
    const cut = Date.now() - 30 * 86_400_000;
    return thoughts.filter((t) => Date.parse(t.entryDate || t.createdAt) >= cut);
  }, [thoughts]);

  const themes = useMemo(() => themeChips(recent30), [recent30]);

  const filtered = useMemo(() => {
    let rows = [...thoughts];
    if (filter !== "all") {
      if (typeof filter === "string" && filter.startsWith("theme:")) {
        const word = filter.slice(6);
        rows = rows.filter((e) =>
          thoughtPlainText(e).toLowerCase().includes(word),
        );
      } else {
        rows = rows.filter((e) => e.thoughtTag === filter);
      }
    }
    rows.sort((a, b) => {
      const pin = Number(Boolean(b.thoughtPinned)) - Number(Boolean(a.thoughtPinned));
      if (pin) return pin;
      return (
        Date.parse(b.entryDate || b.createdAt) -
        Date.parse(a.entryDate || a.createdAt)
      );
    });
    return rows;
  }, [thoughts, filter]);

  useEffect(() => {
    const el = filterRef.current;
    if (!el) return;
    const sync = () =>
      setFilterOverflow(el.scrollWidth > el.clientWidth + 4);
    sync();
    const ro = new ResizeObserver(sync);
    ro.observe(el);
    return () => ro.disconnect();
  }, [thoughts.length, counts]);

  function bump() {
    setTick((n) => n + 1);
    onRefresh();
  }

  function add() {
    const value = draft.trim();
    if (!value) return;
    createJournalThought({
      text: value,
      tag,
      lifeAreaId: dream.id,
      lifeAreaLabel: dream.title,
    });
    setDraft("");
    setTag(null);
    bump();
    window.setTimeout(() => inputRef.current?.focus(), 40);
  }

  const showComposer = filter === "all";
  const showThemes = recent30.length >= 5 && themes.length > 0;

  const editing = editId
    ? thoughts.find((t) => t.id === editId) ?? null
    : null;

  return (
    <div className="flex flex-col gap-3.5 pb-8">
      {showComposer ? (
        <section className="rounded-2xl border border-border bg-card p-4 shadow-[0_2px_10px_rgb(15_27_45_/_0.04)]">
          <div className="relative">
            <textarea
              ref={inputRef}
              value={draft}
              onChange={(e) => setDraft(e.target.value)}
              onKeyDown={(e) => {
                if ((e.metaKey || e.ctrlKey) && e.key === "Enter") {
                  e.preventDefault();
                  add();
                }
              }}
              rows={3}
              placeholder={`What's on your mind about ${dream.title.trim() || "this"}?`}
              className="w-full resize-none bg-transparent pr-10 text-[16px] leading-relaxed text-foreground outline-none placeholder:text-muted"
            />
            <div className="absolute right-0 top-0">
              <DictationMicButton
                variant="inset"
                value={draft}
                onChange={setDraft}
              />
            </div>
          </div>
          <div className="mt-3 flex flex-wrap items-center gap-2 border-t border-border pt-3">
            {/* Was: "Tag (or AI will)" + Hard blocker / Resistance / Intention / Progress. */}
            {JOURNAL_THOUGHT_TAG_OPTIONS.map((opt) => {
              const on = tag === opt.id;
              return (
                <button
                  key={opt.id}
                  type="button"
                  onClick={() => setTag((v) => (v === opt.id ? null : opt.id))}
                  className={`rounded-full px-2.5 py-1 text-xs font-semibold ${
                    on
                      ? "bg-foreground text-background"
                      : "bg-background text-foreground"
                  }`}
                >
                  {opt.label}
                </button>
              );
            })}
            <button
              type="button"
              onClick={add}
              className={`${MIST} ml-auto h-9 px-4 text-sm`}
            >
              Add
            </button>
          </div>
        </section>
      ) : null}

      {thoughts.length > 0 ? (
        <div className="relative">
          <div
            ref={filterRef}
            className="flex gap-2 overflow-x-auto [-webkit-overflow-scrolling:touch] [scrollbar-width:none] [&::-webkit-scrollbar]:hidden"
          >
            <FilterChip
              on={filter === "all"}
              label={`All · ${thoughts.length}`}
              onClick={() => setFilter("all")}
            />
            {JOURNAL_THOUGHT_TAG_OPTIONS.filter((o) => counts.get(o.id)).map(
              (o) => (
                <FilterChip
                  key={o.id}
                  on={filter === o.id}
                  label={`${o.filterLabel} · ${counts.get(o.id)}`}
                  onClick={() => setFilter(o.id)}
                />
              ),
            )}
            {typeof filter === "string" && filter.startsWith("theme:") ? (
              <FilterChip
                on
                label={filter.slice(6)}
                onClick={() => setFilter("all")}
              />
            ) : null}
          </div>
          {filterOverflow ? (
            <>
              <span
                className="pointer-events-none absolute inset-y-0 right-9 w-10 bg-gradient-to-l from-[color:var(--background)] to-transparent"
                aria-hidden
              />
              <button
                type="button"
                aria-label="Scroll filters"
                className="absolute right-0 top-1/2 grid size-8 -translate-y-1/2 place-items-center rounded-full border border-border bg-card text-foreground shadow-sm"
                onClick={() => {
                  filterRef.current?.scrollBy({ left: 120, behavior: "smooth" });
                }}
              >
                <ChevronRight className="size-4" strokeWidth={2} />
              </button>
            </>
          ) : null}
        </div>
      ) : null}
      {/* Was: Always-on "All · 0" filter card when empty. */}

      {filtered.length > 0 ? (
        <section className="overflow-hidden rounded-2xl border border-border bg-card shadow-[0_2px_10px_rgb(15_27_45_/_0.04)]">
          <ul>
            {filtered.map((row, index) => {
              const text = thoughtPlainText(row);
              const tagLabel = journalThoughtTagLabel(row.thoughtTag ?? null);
              return (
                <li
                  key={row.id}
                  id={`thought-${row.id}`}
                  className={index > 0 ? "border-t border-border" : undefined}
                >
                  <button
                    type="button"
                    onClick={() => setEditId(row.id)}
                    className="flex w-full gap-3 px-4 py-3.5 text-left"
                  >
                    <span className="min-w-0 flex-1">
                      <span className="block text-[15px] leading-snug text-foreground">
                        {text || (
                          <span className="italic text-muted">Empty thought</span>
                        )}
                      </span>
                      <span className="mt-1.5 flex flex-wrap items-center gap-2 text-[12px] text-muted">
                        {tagLabel ? (
                          <span className="rounded-full bg-accent-soft px-2 py-0.5 text-[11px] font-semibold text-accent-link">
                            {tagLabel}
                          </span>
                        ) : null}
                        <span>
                          {row.thoughtPinned
                            ? "Pinned"
                            : formatShortDate(row.entryDate || row.createdAt)}
                        </span>
                      </span>
                    </span>
                    {row.thoughtPinned ? (
                      <Pin
                        className="mt-0.5 size-4 shrink-0 fill-[color:var(--accent,#c4a574)] text-[color:var(--accent,#c4a574)]"
                        strokeWidth={1.8}
                      />
                    ) : null}
                  </button>
                </li>
              );
            })}
          </ul>
        </section>
      ) : null}

      {/* Was: separate Pinned card + empty “Pin a thought…”. */}

      {showThemes ? (
        <section className="rounded-2xl border border-border bg-card px-5 py-[18px] shadow-[0_2px_10px_rgb(15_27_45_/_0.04)]">
          <p className={AREA_LABEL}>Recurring themes · last 30 days</p>
          <ul className="mt-3 flex flex-col gap-2">
            {themes.map((theme) => (
              <li key={theme.label}>
                <button
                  type="button"
                  className="text-left text-[15px] text-foreground"
                  onClick={() => setFilter(`theme:${theme.label}`)}
                >
                  <span className="font-semibold capitalize">{theme.label}</span>
                  <span className="text-muted">
                    {" "}
                    ({theme.count} thought{theme.count === 1 ? "" : "s"})
                  </span>
                </button>
              </li>
            ))}
          </ul>
        </section>
      ) : null}
      {/* Was: Themes empty state “Themes show up as thoughts repeat.” */}

      {editing ? (
        <ThoughtEditSheet
          entry={editing}
          onClose={() => setEditId(null)}
          onSave={(patch) => {
            patchJournalThought(editing.id, patch);
            bump();
          }}
          onDelete={() => {
            deleteJournalThought(editing.id);
            setEditId(null);
            bump();
          }}
        />
      ) : null}
    </div>
  );
}

function FilterChip({
  on,
  label,
  onClick,
}: {
  on: boolean;
  label: string;
  onClick: () => void;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      className={`inline-flex shrink-0 items-center rounded-full px-3 py-1.5 text-[13px] font-semibold ${
        on
          ? "bg-foreground text-background"
          : "border border-border bg-card text-foreground"
      }`}
    >
      {label}
    </button>
  );
}

function themeChips(entries: JournalEntry[]) {
  const counts = new Map<string, { count: number; ids: string[] }>();
  for (const row of entries) {
    const words = thoughtPlainText(row).toLowerCase().match(/[a-z]{5,}/g) ?? [];
    for (const word of words.slice(0, 5)) {
      const cur = counts.get(word) ?? { count: 0, ids: [] };
      cur.count += 1;
      cur.ids.push(row.id);
      counts.set(word, cur);
    }
  }
  return [...counts.entries()]
    .filter(([, v]) => v.count > 1)
    .sort((a, b) => b[1].count - a[1].count)
    .slice(0, 6)
    .map(([label, v]) => ({ label, count: v.count }));
}

function ThoughtEditSheet({
  entry,
  onClose,
  onSave,
  onDelete,
}: {
  entry: JournalEntry;
  onClose: () => void;
  onSave: (patch: {
    text?: string;
    thoughtTag?: JournalThoughtTag | null;
    thoughtPinned?: boolean;
  }) => void;
  onDelete: () => void;
}) {
  const [text, setText] = useState(() => thoughtPlainText(entry));
  const [tag, setTag] = useState<JournalThoughtTag | null>(
    entry.thoughtTag ?? null,
  );
  const [pinned, setPinned] = useState(entry.thoughtPinned === true);

  useEffect(() => {
    setText(thoughtPlainText(entry));
    setTag(entry.thoughtTag ?? null);
    setPinned(entry.thoughtPinned === true);
  }, [entry]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [onClose]);

  function commit() {
    const nextText = text.trim();
    if (!nextText) {
      if (window.confirm("Delete this empty thought?")) onDelete();
      return;
    }
    onSave({
      text: nextText,
      thoughtTag: tag,
      thoughtPinned: pinned,
    });
    onClose();
  }

  return (
    <div className="fixed inset-0 z-[80]">
      <button
        type="button"
        aria-label="Close"
        className="absolute inset-0 bg-foreground/25"
        onClick={commit}
      />
      <div className="absolute inset-x-0 bottom-0 max-h-[90dvh] overflow-y-auto rounded-t-[20px] border border-border bg-card px-5 pb-[max(1.25rem,env(safe-area-inset-bottom))] pt-2 shadow-[0_-8px_30px_rgb(15_27_45_/_0.12)]">
        <div className="flex justify-center pb-3 pt-1" aria-hidden>
          <span className="h-1 w-10 rounded-full bg-border" />
        </div>
        <textarea
          value={text}
          onChange={(e) => setText(e.target.value)}
          rows={4}
          className="w-full resize-none bg-transparent text-[16px] leading-relaxed text-foreground outline-none"
        />
        <div className="mt-3 flex flex-wrap gap-2">
          {JOURNAL_THOUGHT_TAG_OPTIONS.map((opt) => {
            const on = tag === opt.id;
            return (
              <button
                key={opt.id}
                type="button"
                onClick={() => setTag((v) => (v === opt.id ? null : opt.id))}
                className={`rounded-full px-2.5 py-1 text-xs font-semibold ${
                  on
                    ? "bg-foreground text-background"
                    : "bg-background text-foreground"
                }`}
              >
                {opt.label}
              </button>
            );
          })}
        </div>
        <div className="mt-4 flex items-center justify-between gap-3">
          <button
            type="button"
            className="inline-flex items-center gap-1.5 text-[14px] font-semibold text-foreground"
            onClick={() => setPinned((v) => !v)}
          >
            <Pin
              className={`size-4 ${
                pinned
                  ? "fill-[color:var(--accent,#c4a574)] text-[color:var(--accent,#c4a574)]"
                  : "text-muted"
              }`}
              strokeWidth={1.8}
            />
            {pinned ? "Unpin" : "Pin"}
          </button>
          <button
            type="button"
            className="text-[14px] font-semibold text-red-600"
            onClick={() => {
              if (window.confirm("Delete this thought?")) onDelete();
            }}
          >
            Delete
          </button>
        </div>
        <button
          type="button"
          className={`${MIST} mt-4 h-11 w-full text-sm`}
          onClick={commit}
        >
          Done
        </button>
      </div>
    </div>
  );
}
