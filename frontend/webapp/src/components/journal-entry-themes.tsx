/**
 * Automatic themes on a journal entry (consciously-journal-themes).
 * Production: Themes eyebrow + chips. Dev: tagging debug box + Re-run.
 */

import { useEffect, useState } from "react";
import { useNavigate } from "react-router-dom";
import {
  getEntryAnalysis,
  themeSlug,
  type JournalEntryAnalysis,
} from "@/lib/journal-history-insights";
import {
  JOURNAL_ENTRY_ANALYSIS_CHANGED,
  isJournalInsightsOptedIn,
  rerunJournalEntryAnalysis,
} from "@/lib/journal-entry-analysis-scheduler";
import { themeDisplayName } from "@/lib/journal-theme-normalize";
import type { JournalEntry } from "@/lib/journal-storage";

function isDevTaggingHost(): boolean {
  return import.meta.env.DEV || import.meta.env.VITE_INTERNAL_BUILD === "1";
}

type Props = {
  entry: JournalEntry;
};

export function JournalEntryThemes({ entry }: Props) {
  const navigate = useNavigate();
  const [optIn, setOptIn] = useState(false);
  const [analysis, setAnalysis] = useState<JournalEntryAnalysis | null>(() =>
    getEntryAnalysis(entry.id),
  );
  const [rerunning, setRerunning] = useState(false);

  useEffect(() => {
    let cancelled = false;
    void isJournalInsightsOptedIn().then((v) => {
      if (!cancelled) setOptIn(v);
    });
    return () => {
      cancelled = true;
    };
  }, []);

  useEffect(() => {
    const sync = () => setAnalysis(getEntryAnalysis(entry.id));
    sync();
    window.addEventListener(JOURNAL_ENTRY_ANALYSIS_CHANGED, sync);
    return () =>
      window.removeEventListener(JOURNAL_ENTRY_ANALYSIS_CHANGED, sync);
  }, [entry.id]);

  const themes = analysis?.themes ?? [];
  const showThemes = optIn && themes.length > 0;
  const showDev = isDevTaggingHost() && optIn;

  if (!showThemes && !showDev) return null;

  return (
    <div className="mt-3 border-t border-border/70 pt-3">
      {showThemes ? (
        <div>
          <p className="text-[10px] font-semibold uppercase tracking-[1.4px] text-muted">
            Themes
          </p>
          <div className="mt-2 flex flex-wrap gap-1.5">
            {themes.map((t) => {
              const label = themeDisplayName(t.theme);
              return (
                <button
                  key={t.theme}
                  type="button"
                  onClick={() =>
                    navigate(
                      `/journal/insights/theme/${encodeURIComponent(themeSlug(label))}`,
                    )
                  }
                  className="inline-flex cursor-pointer items-center rounded-full border border-border bg-card px-3 py-1 text-[12.5px] font-semibold text-foreground transition-colors hover:border-accent/40"
                >
                  {label}
                </button>
              );
            })}
          </div>
        </div>
      ) : null}

      {showDev ? (
        <div
          className="mt-3 border border-dashed border-[#c026d3] bg-[#fdf4ff] px-3 py-2.5 font-mono text-[10px] leading-snug text-[#86198e] dark:border-[#e879f9] dark:bg-[#4a044e]/40 dark:text-[#f0abfc]"
          style={{ borderRadius: 0 }}
        >
          <p className="font-semibold uppercase tracking-wide">
            Dev · tagging
          </p>
          {analysis?.debug ? (
            <>
              <p className="mt-1.5">
                <span className="opacity-70">raw:</span>{" "}
                {analysis.debug.rawThemes.length
                  ? analysis.debug.rawThemes.map((t) => `"${t}"`).join(", ")
                  : "—"}
              </p>
              {analysis.debug.mappings.length > 0 ? (
                <ul className="mt-1 space-y-0.5">
                  {analysis.debug.mappings.map((m, i) => (
                    <li key={`${m.raw}-${i}`}>
                      “{m.raw}” → {m.canonical} ({m.reason}
                      {typeof m.similarity === "number"
                        ? ` ${m.similarity.toFixed(2)}`
                        : ""}
                      )
                    </li>
                  ))}
                </ul>
              ) : null}
              <p className="mt-1.5 opacity-80">
                {analysis.analyzedAt
                  ? new Date(analysis.analyzedAt).toLocaleString(undefined, {
                      day: "numeric",
                      month: "short",
                      hour: "2-digit",
                      minute: "2-digit",
                    })
                  : "—"}
                {analysis.debug.model ? ` · ${analysis.debug.model}` : ""}
                {typeof analysis.debug.inputTokens === "number" &&
                typeof analysis.debug.outputTokens === "number"
                  ? ` · ${analysis.debug.inputTokens + analysis.debug.outputTokens} tok`
                  : ""}
              </p>
            </>
          ) : (
            <p className="mt-1.5 opacity-80">
              {analysis
                ? "Tagged (no debug payload — re-run to capture)."
                : "Not tagged yet. Settles ~10 min after the last meaningful save."}
            </p>
          )}
          <button
            type="button"
            disabled={rerunning}
            onClick={() => {
              setRerunning(true);
              void rerunJournalEntryAnalysis(entry)
                .then(() => setAnalysis(getEntryAnalysis(entry.id)))
                .finally(() => setRerunning(false));
            }}
            className="mt-2 cursor-pointer font-semibold text-[#86198e] underline-offset-2 hover:underline disabled:opacity-50 dark:text-[#f0abfc]"
          >
            {rerunning ? "Re-running…" : "Re-run tagging"}
          </button>
        </div>
      ) : null}
    </div>
  );
}
