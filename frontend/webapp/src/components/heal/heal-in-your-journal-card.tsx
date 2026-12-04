/**
 * In your journal — linked + might-be-related entries
 * (consciously-heal-journal-steps).
 */

import { ChevronRight } from "lucide-react";
import { useMemo, useState } from "react";
import { HEAL_EYEBROW } from "@/components/heal/heal-bits";
import { entriesForHealTheme } from "@/lib/heal-deeper";
import {
  entryWithLinks,
  journalNewEntryHref,
  journalRowsForHealItem,
  newJournalLink,
} from "@/lib/journal-links";
import {
  journalEntryHref,
  journalEntryDateIso,
  loadJournalStore,
  saveJournalStore,
  stripHtmlToText,
  type JournalEntry,
} from "@/lib/journal-storage";
import type { HealItem } from "@/lib/heal-store";
import { Link, useRouter } from "@/lib/spa-nav";

const GROUP_BLUE = "text-[rgb(90_120_155)]";
const GROUP_BLUE_COUNT = "text-[rgb(90_120_155_/_0.65)]";

function entryPreview(entry: JournalEntry): string {
  const raw = stripHtmlToText(entry.contentHtml).replace(/\s+/g, " ").trim();
  if (!raw) return "";
  return raw.length > 90 ? `${raw.slice(0, 89)}…` : raw;
}

function formatEntryDate(entry: JournalEntry): string {
  const iso = journalEntryDateIso(entry);
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "";
  return d.toLocaleDateString(undefined, { day: "numeric", month: "short" });
}

function GroupHeading({
  label,
  count,
}: {
  label: string;
  count: number;
}) {
  return (
    <p className={`text-[11px] font-semibold uppercase tracking-[1.4px] ${GROUP_BLUE}`}>
      {label}{" "}
      <span className={GROUP_BLUE_COUNT}>{count}</span>
    </p>
  );
}

export function HealInYourJournalCard({ item }: { item: HealItem }) {
  const router = useRouter();
  const [tick, setTick] = useState(0);

  const linked = useMemo(() => {
    void tick;
    return journalRowsForHealItem(item.id)
      .slice()
      .sort((a, b) => Date.parse(b.at) - Date.parse(a.at));
  }, [item.id, tick]);

  const linkedIds = useMemo(
    () => new Set(linked.map((r) => r.entry.id)),
    [linked],
  );

  const related = useMemo(() => {
    void tick;
    return entriesForHealTheme(item.journalThemeKey)
      .filter((e) => !linkedIds.has(e.id))
      .slice()
      .sort(
        (a, b) =>
          Date.parse(journalEntryDateIso(b)) -
          Date.parse(journalEntryDateIso(a)),
      );
  }, [item.journalThemeKey, linkedIds, tick]);

  const linkedShow = linked.slice(0, 3);
  const relatedShow = related.slice(0, 3);
  if (!linkedShow.length && !relatedShow.length) return null;

  const allHref = `/journal/entries?healFilter=${encodeURIComponent(item.id)}`;

  function linkEntry(entry: JournalEntry) {
    const store = loadJournalStore();
    const existing = store.entries.find((e) => e.id === entry.id);
    if (!existing) return;
    const links = [
      ...(existing.links ?? []).filter(
        (l) => !(l.targetType === "heal_item" && l.targetId === item.id),
      ),
      newJournalLink({
        entryId: entry.id,
        targetType: "heal_item",
        targetId: item.id,
        label: item.title,
      }),
    ];
    const patched = {
      ...existing,
      ...entryWithLinks(existing, links),
      links,
      updatedAt: new Date().toISOString(),
    };
    saveJournalStore({
      ...store,
      entries: store.entries.map((e) => (e.id === entry.id ? patched : e)),
    });
    setTick((n) => n + 1);
  }

  return (
    <section className="overflow-hidden rounded-2xl border border-border bg-card shadow-[0_2px_10px_rgb(15_27_45_/_0.04)]">
      <div className="flex items-baseline justify-between gap-2 px-5 pt-5">
        <h2 className={HEAL_EYEBROW}>In your journal</h2>
        <Link
          href={allHref}
          className="shrink-0 text-[12px] font-semibold text-muted"
        >
          All ›
        </Link>
      </div>

      {linkedShow.length ? (
        <div className="px-5 pb-1 pt-3">
          <GroupHeading label="Linked entries" count={linked.length} />
          <p className="mt-1 text-[12px] text-muted">
            Attached here or in Journal.
          </p>
          <ul className="mt-2">
            {linkedShow.map((row, i) => {
              const href = journalEntryHref(row.entry);
              return (
                <li key={row.entry.id}>
                  <button
                    type="button"
                    onClick={() => router.push(href)}
                    className={`flex w-full cursor-pointer items-start gap-2 py-3 text-left ${
                      i < linkedShow.length - 1 ? "border-b border-border" : ""
                    }`}
                  >
                    <span className="min-w-0 flex-1">
                      <span className="flex flex-wrap items-baseline gap-x-2">
                        <span className="text-[15px] font-semibold text-foreground">
                          {row.entry.title.trim() || "Untitled"}
                        </span>
                        <span className="text-[12px] text-muted">
                          {formatEntryDate(row.entry)}
                        </span>
                      </span>
                      {entryPreview(row.entry) ? (
                        <span className="mt-0.5 block truncate text-[13px] text-muted">
                          {entryPreview(row.entry)}
                        </span>
                      ) : null}
                    </span>
                    <ChevronRight
                      className="mt-1 size-4 shrink-0 text-muted"
                      strokeWidth={1.85}
                      aria-hidden
                    />
                  </button>
                </li>
              );
            })}
          </ul>
        </div>
      ) : null}

      {linkedShow.length && relatedShow.length ? (
        <div
          className="my-1 border-y border-border py-1.5"
          style={{ backgroundColor: "var(--background)" }}
          aria-hidden
        />
      ) : null}

      {relatedShow.length ? (
        <div className="px-5 pb-4 pt-3">
          <GroupHeading label="Might be related" count={related.length} />
          <p className="mt-1 text-[12px] text-muted">
            Same themes, not attached yet.
          </p>
          <ul className="mt-2">
            {relatedShow.map((entry, i) => {
              const href = journalEntryHref(entry);
              return (
                <li key={entry.id}>
                  <div
                    className={`flex items-start gap-2 py-3 ${
                      i < relatedShow.length - 1 ? "border-b border-border" : ""
                    }`}
                  >
                    <button
                      type="button"
                      onClick={() => router.push(href)}
                      className="min-w-0 flex-1 cursor-pointer text-left"
                    >
                      <span className="flex flex-wrap items-baseline gap-x-2">
                        <span className="text-[15px] font-semibold text-foreground">
                          {entry.title.trim() || "Untitled"}
                        </span>
                        <span className="text-[12px] text-muted">
                          {formatEntryDate(entry)}
                        </span>
                      </span>
                      {entryPreview(entry) ? (
                        <span className="mt-0.5 block truncate text-[13px] text-muted">
                          {entryPreview(entry)}
                        </span>
                      ) : null}
                    </button>
                    <button
                      type="button"
                      onClick={() => linkEntry(entry)}
                      className="mt-0.5 shrink-0 cursor-pointer text-[13px] font-semibold text-accent-strong"
                    >
                      Link
                    </button>
                  </div>
                </li>
              );
            })}
          </ul>
        </div>
      ) : linkedShow.length ? (
        <div className="pb-4" />
      ) : null}
    </section>
  );
}

export { journalNewEntryHref };
