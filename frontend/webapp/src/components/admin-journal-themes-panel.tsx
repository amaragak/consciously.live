/**
 * Admin › Journal themes — bulk tagging tests (consciously-journal-themes).
 * Operates on the signed-in admin account as the test surface for now.
 */

import { useCallback, useEffect, useMemo, useState } from "react";
import {
  buildThemeRows,
  getEntryAnalysis,
  listEntryAnalyses,
  type ThemeRow,
} from "@/lib/journal-history-insights";
import {
  backfillJournalEntryAnalyses,
  invalidateJournalInsightsOptInCache,
  isJournalInsightsOptedIn,
  rerunJournalEntryAnalysis,
} from "@/lib/journal-entry-analysis-scheduler";
import {
  getThemeLinkedItem,
  listThemeAliasesFor,
  mergeThemeAlias,
  readThemeAliasStore,
  renameTheme,
  JOURNAL_THEME_ALIASES_CHANGED,
} from "@/lib/journal-theme-aliases";
import { themeDisplayName } from "@/lib/journal-theme-normalize";
import { buildSyntheticJournalSeeds } from "@/lib/journal-theme-synthetic";
import {
  enqueueJournalUpsert,
  flushJournalOutboxNow,
} from "@/lib/journal-sync";
import {
  loadJournalStore,
  saveJournalStore,
  type JournalEntry,
} from "@/lib/journal-storage";
import { getMedimadeSessionEmail, isDemoGuestAccount } from "@/lib/auth-session";
import { readGuestExpectedThemes } from "@/lib/guest-device-seed-hydrate";
import { patchUserSettings } from "@/lib/settings-api";

type LastRun = {
  at: string;
  entriesTagged: number;
  themes: number;
  aliases: number;
  seconds: number;
};

function newId(): string {
  if (typeof crypto !== "undefined" && "randomUUID" in crypto) {
    return crypto.randomUUID();
  }
  return `jt_${Date.now()}_${Math.random().toString(36).slice(2, 9)}`;
}

export function AdminJournalThemesPanel() {
  const email = getMedimadeSessionEmail() || "signed-in admin";
  const [tick, setTick] = useState(0);
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [lastRun, setLastRun] = useState<LastRun | null>(null);
  const [selected, setSelected] = useState<string | null>(null);
  const [mergeFrom, setMergeFrom] = useState("");
  const [renameTo, setRenameTo] = useState("");

  const refresh = useCallback(() => setTick((n) => n + 1), []);

  useEffect(() => {
    const on = () => refresh();
    window.addEventListener(JOURNAL_THEME_ALIASES_CHANGED, on);
    return () => window.removeEventListener(JOURNAL_THEME_ALIASES_CHANGED, on);
  }, [refresh]);

  const entries = useMemo(() => loadJournalStore().entries, [tick]);
  const analyses = useMemo(() => {
    const m = new Map(
      listEntryAnalyses().map((a) => [a.entryId, a] as const),
    );
    return m;
  }, [tick]);
  const themes = useMemo(
    () => buildThemeRows(entries, analyses, "all"),
    [entries, analyses],
  );
  const aliasStore = useMemo(() => readThemeAliasStore(), [tick]);
  const expectedThemes = useMemo(() => readGuestExpectedThemes(), [tick]);
  const expectedVsActual = useMemo(() => {
    if (!isDemoGuestAccount()) return [];
    const rows: Array<{
      entryId: string;
      title: string;
      expected: string[];
      actual: string[];
    }> = [];
    for (const e of entries) {
      const expected = expectedThemes[e.id];
      if (!expected?.length) continue;
      const a = analyses.get(e.id);
      const actual = (a?.themes ?? []).map((t) =>
        themeDisplayName(t.theme).toLowerCase(),
      );
      rows.push({
        entryId: e.id,
        title: e.title || e.id,
        expected: expected.map((t) => t.toLowerCase()),
        actual,
      });
    }
    return rows;
  }, [entries, analyses, expectedThemes]);

  const selectedRow = themes.find((t) => t.slug === selected) ?? null;

  const selectedMentions = useMemo(() => {
    if (!selectedRow) return [];
    const out: Array<{ entry: JournalEntry; sentence: string }> = [];
    for (const e of entries) {
      const a = analyses.get(e.id);
      if (!a) continue;
      for (const th of a.themes) {
        const label = themeDisplayName(th.theme);
        if (
          label.toLowerCase() !== selectedRow.name.toLowerCase() &&
          th.theme.toLowerCase() !== selectedRow.name.toLowerCase()
        ) {
          continue;
        }
        for (const s of th.sentences) out.push({ entry: e, sentence: s });
      }
    }
    return out;
  }, [selectedRow, entries, analyses]);

  async function ensureOptIn() {
    if (await isJournalInsightsOptedIn()) return;
    await patchUserSettings({ ai: { insightsFromJournal: true } });
    invalidateJournalInsightsOptInCache(true);
  }

  async function onGenerate200() {
    setError(null);
    setBusy("Generating…");
    try {
      const seeds = buildSyntheticJournalSeeds(200);
      const store = loadJournalStore();
      const now = Date.now();
      const added: JournalEntry[] = seeds.map((s) => {
        const created = new Date(now - s.daysAgo * 86_400_000).toISOString();
        return {
          id: newId(),
          entryDate: created,
          createdAt: created,
          updatedAt: created,
          title: s.title,
          contentHtml: `<p>${s.body.replace(/&/g, "&amp;").replace(/</g, "&lt;")}</p>`,
        };
      });
      const next = {
        ...store,
        entries: [...added, ...store.entries],
      };
      saveJournalStore(next, { source: "admin-journal-themes" });
      for (const e of added) enqueueJournalUpsert(e.id);
      flushJournalOutboxNow();
      refresh();
    } catch (e) {
      setError(e instanceof Error ? e.message : "Generate failed");
    } finally {
      setBusy(null);
    }
  }

  async function onImportFiles(files: FileList | null) {
    if (!files?.length) return;
    setError(null);
    setBusy("Importing…");
    try {
      const store = loadJournalStore();
      const added: JournalEntry[] = [];
      for (const file of Array.from(files)) {
        const text = await file.text();
        const name = file.name.replace(/\.(md|txt|json)$/i, "");
        const dateMatch = name.match(/(\d{4}-\d{2}-\d{2})/);
        const created = dateMatch
          ? new Date(`${dateMatch[1]}T12:00:00`).toISOString()
          : new Date().toISOString();
        if (file.name.toLowerCase().endsWith(".json")) {
          const parsed = JSON.parse(text) as unknown;
          const items = Array.isArray(parsed) ? parsed : [parsed];
          for (const item of items) {
            const o = item as {
              title?: string;
              body?: string;
              content?: string;
              date?: string;
            };
            const body = String(o.body || o.content || "").trim();
            if (!body) continue;
            const iso = o.date
              ? new Date(o.date).toISOString()
              : created;
            added.push({
              id: newId(),
              entryDate: iso,
              createdAt: iso,
              updatedAt: iso,
              title: String(o.title || name),
              contentHtml: `<p>${body
                .replace(/&/g, "&amp;")
                .replace(/</g, "&lt;")
                .replace(/\n/g, "</p><p>")}</p>`,
            });
          }
        } else {
          added.push({
            id: newId(),
            entryDate: created,
            createdAt: created,
            updatedAt: created,
            title: name,
            contentHtml: `<p>${text
              .replace(/&/g, "&amp;")
              .replace(/</g, "&lt;")
              .replace(/\n/g, "</p><p>")}</p>`,
          });
        }
      }
      saveJournalStore(
        { ...store, entries: [...added, ...store.entries] },
        { source: "admin-journal-themes" },
      );
      for (const e of added) enqueueJournalUpsert(e.id);
      flushJournalOutboxNow();
      refresh();
    } catch (e) {
      setError(e instanceof Error ? e.message : "Import failed");
    } finally {
      setBusy(null);
    }
  }

  async function onRunTagging() {
    setError(null);
    setBusy("Running tagging…");
    const started = Date.now();
    try {
      await ensureOptIn();
      // Force path: tag never-analysed + re-run a capped recent set.
      const tagged = await backfillJournalEntryAnalyses({ max: 250 });
      const store = loadJournalStore();
      let extra = 0;
      for (const e of store.entries.slice(0, 40)) {
        if (getEntryAnalysis(e.id)) continue;
        if (await rerunJournalEntryAnalysis(e)) extra += 1;
      }
      refresh();
      const themeCount = buildThemeRows(
        loadJournalStore().entries,
        new Map(listEntryAnalyses().map((a) => [a.entryId, a])),
        "all",
      ).length;
      const aliases = Object.keys(readThemeAliasStore().aliases).length;
      setLastRun({
        at: new Date().toISOString(),
        entriesTagged: tagged + extra,
        themes: themeCount,
        aliases,
        seconds: Math.round((Date.now() - started) / 1000),
      });
    } catch (e) {
      setError(e instanceof Error ? e.message : "Tagging failed");
    } finally {
      setBusy(null);
      refresh();
    }
  }

  return (
    <div className="flex flex-col gap-6">
      <div>
        <h1 className="text-xl font-semibold text-foreground">Journal themes</h1>
        <p className="mt-1 text-sm text-muted">
          Bulk test automatic tagging. Test user for now:{" "}
          <span className="font-medium text-foreground">{email}</span> (admin
          account). Only use test data here.
        </p>
      </div>

      <div className="flex flex-wrap items-end gap-3 rounded-2xl border border-border bg-card p-4">
        <label className="flex flex-col gap-1 text-[12px] font-semibold text-muted">
          Import entries
          <input
            type="file"
            accept=".md,.txt,.json,text/plain,application/json"
            multiple
            disabled={Boolean(busy)}
            onChange={(e) => void onImportFiles(e.target.files)}
            className="text-[13px] font-normal text-foreground"
          />
        </label>
        <button
          type="button"
          disabled={Boolean(busy)}
          onClick={() => void onGenerate200()}
          className="h-10 cursor-pointer rounded-full border border-border bg-background px-4 text-[13px] font-semibold text-foreground disabled:opacity-50"
        >
          Generate 200 synthetic entries
        </button>
        <button
          type="button"
          disabled={Boolean(busy)}
          onClick={() => void onRunTagging()}
          className="h-10 cursor-pointer rounded-full bg-foreground px-4 text-[13px] font-semibold text-background disabled:opacity-50"
        >
          Run tagging (batch)
        </button>
        {busy ? (
          <span className="text-[13px] text-muted">{busy}</span>
        ) : null}
      </div>

      {error ? (
        <p className="text-sm text-danger">{error}</p>
      ) : null}

      {lastRun ? (
        <p className="text-[13px] text-muted">
          Last run · {lastRun.entriesTagged} entries · {lastRun.themes} themes ·{" "}
          {lastRun.aliases} aliases · {lastRun.seconds}s ·{" "}
          {new Date(lastRun.at).toLocaleString()}
        </p>
      ) : null}

      {expectedVsActual.length > 0 ? (
        <div className="overflow-x-auto rounded-2xl border border-border">
          <div className="border-b border-border px-3 py-2 text-[12px] font-semibold text-muted">
            Guest fixture · expected vs actual themes ({expectedVsActual.length}{" "}
            entries)
          </div>
          <table className="min-w-full text-left text-[13px]">
            <thead className="border-b border-border bg-background text-[11px] font-semibold uppercase tracking-wide text-muted">
              <tr>
                <th className="px-3 py-2">Entry</th>
                <th className="px-3 py-2">Expected</th>
                <th className="px-3 py-2">Actual</th>
                <th className="px-3 py-2">Match</th>
              </tr>
            </thead>
            <tbody>
              {expectedVsActual.map((row) => {
                const exp = new Set(row.expected);
                const act = new Set(row.actual);
                const overlap = [...exp].filter((t) => act.has(t)).length;
                const match =
                  exp.size === 0
                    ? "—"
                    : overlap === exp.size && act.size === exp.size
                      ? "exact"
                      : overlap > 0
                        ? "partial"
                        : "miss";
                return (
                  <tr key={row.entryId} className="border-t border-border/70">
                    <td className="px-3 py-2">
                      <div className="font-medium">{row.title}</div>
                      <div className="text-[11px] text-muted">{row.entryId}</div>
                    </td>
                    <td className="px-3 py-2 text-muted">
                      {row.expected.join(", ") || "—"}
                    </td>
                    <td className="px-3 py-2 text-muted">
                      {row.actual.join(", ") || "—"}
                    </td>
                    <td className="px-3 py-2">{match}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      ) : null}

      <div className="overflow-x-auto rounded-2xl border border-border">
        <table className="min-w-full text-left text-[13px]">
          <thead className="border-b border-border bg-background text-[11px] font-semibold uppercase tracking-wide text-muted">
            <tr>
              <th className="px-3 py-2">Theme</th>
              <th className="px-3 py-2">Entries</th>
              <th className="px-3 py-2">Aliases</th>
              <th className="px-3 py-2">Linked item</th>
              <th className="px-3 py-2">Actions</th>
            </tr>
          </thead>
          <tbody>
            {themes.length === 0 ? (
              <tr>
                <td colSpan={5} className="px-3 py-6 text-muted">
                  No themes yet. Generate entries and run tagging.
                </td>
              </tr>
            ) : (
              themes.map((row: ThemeRow) => {
                const aliases = listThemeAliasesFor(row.name);
                const linked = getThemeLinkedItem(row.name);
                return (
                  <tr
                    key={row.slug}
                    className={`border-t border-border/70 ${
                      selected === row.slug ? "bg-accent-soft/40" : ""
                    }`}
                  >
                    <td className="px-3 py-2">
                      <button
                        type="button"
                        className="cursor-pointer font-semibold text-foreground hover:underline"
                        onClick={() => setSelected(row.slug)}
                      >
                        {row.name}
                      </button>
                    </td>
                    <td className="px-3 py-2 tabular-nums">{row.entryCount}</td>
                    <td className="px-3 py-2 text-muted">
                      {aliases.length ? aliases.join(", ") : "—"}
                    </td>
                    <td className="px-3 py-2 text-muted">{linked || "—"}</td>
                    <td className="px-3 py-2">
                      <button
                        type="button"
                        className="cursor-pointer text-accent-link hover:underline"
                        onClick={() => {
                          setSelected(row.slug);
                          setMergeFrom(row.name);
                        }}
                      >
                        Merge
                      </button>
                      <span className="mx-1 text-muted">·</span>
                      <button
                        type="button"
                        className="cursor-pointer text-accent-link hover:underline"
                        onClick={() => {
                          setSelected(row.slug);
                          setRenameTo(row.name);
                        }}
                      >
                        Rename
                      </button>
                    </td>
                  </tr>
                );
              })
            )}
          </tbody>
        </table>
      </div>

      {selectedRow ? (
        <div className="rounded-2xl border border-border bg-card p-4">
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div>
              <p className="font-display text-[22px] text-foreground">
                {selectedRow.name}
              </p>
              <p className="mt-1 text-[13px] text-muted">
                {selectedMentions.length} supporting lines
              </p>
            </div>
            <div className="flex flex-wrap gap-2">
              <input
                value={mergeFrom}
                onChange={(e) => setMergeFrom(e.target.value)}
                placeholder="Merge this theme into selected"
                className="h-9 rounded-full border border-border bg-background px-3 text-[13px]"
              />
              <button
                type="button"
                className="h-9 cursor-pointer rounded-full border border-border px-3 text-[13px] font-semibold"
                onClick={() => {
                  if (!mergeFrom.trim()) return;
                  mergeThemeAlias(mergeFrom, selectedRow.name);
                  setMergeFrom("");
                  refresh();
                }}
              >
                Apply merge
              </button>
              <input
                value={renameTo}
                onChange={(e) => setRenameTo(e.target.value)}
                placeholder="Rename"
                className="h-9 rounded-full border border-border bg-background px-3 text-[13px]"
              />
              <button
                type="button"
                className="h-9 cursor-pointer rounded-full border border-border px-3 text-[13px] font-semibold"
                onClick={() => {
                  if (!renameTo.trim()) return;
                  renameTheme(selectedRow.name, renameTo);
                  setRenameTo("");
                  refresh();
                }}
              >
                Apply rename
              </button>
            </div>
          </div>
          <ul className="mt-4 space-y-2">
            {selectedMentions.length === 0 ? (
              <li className="text-[13px] text-muted">No quotes stored yet.</li>
            ) : (
              selectedMentions.map((m, i) => (
                <li key={`${m.entry.id}-${i}`} className="text-[13px]">
                  <span className="text-muted">
                    {(m.entry.entryDate || m.entry.createdAt || "").slice(0, 10)}
                    :
                  </span>{" "}
                  <span className="text-foreground">“{m.sentence}”</span>
                </li>
              ))
            )}
          </ul>
          {Object.keys(aliasStore.aliases).length > 0 ? (
            <p className="mt-3 text-[11px] text-muted">
              Alias map entries: {Object.keys(aliasStore.aliases).length}
            </p>
          ) : null}
        </div>
      ) : null}
    </div>
  );
}
