/**
 * Affirmations › Kept (consciously-affirmations-page).
 */

import { Heart } from "lucide-react";
import { useState, useSyncExternalStore } from "react";
import {
  formatKeptAffirmationLabel,
  loadAffirmations,
  removeSavedAffirmation,
  restoreSavedAffirmation,
  subscribeAffirmations,
  type SavedAffirmation,
} from "@/lib/daily-affirmations";
import { pushAppToast } from "@/lib/app-toast";

export function ManifestAffirmationsKeptPage() {
  const store = useSyncExternalStore(
    subscribeAffirmations,
    loadAffirmations,
    loadAffirmations,
  );
  const [fading, setFading] = useState<Set<string>>(() => new Set());
  const rows = store.saved;

  function unkeep(row: SavedAffirmation) {
    setFading((prev) => new Set(prev).add(row.id));
    window.setTimeout(() => {
      removeSavedAffirmation(row.id);
      setFading((prev) => {
        const next = new Set(prev);
        next.delete(row.id);
        return next;
      });
      pushAppToast("No longer kept.", {
        durationMs: 4000,
        action: {
          label: "Undo",
          onClick: () => restoreSavedAffirmation(row),
        },
      });
    }, 220);
  }

  return (
    <div className="mx-auto flex w-full max-w-6xl flex-col gap-3 px-4 pb-[calc(var(--app-mobile-tab-h,5.5rem)+1.5rem)] pt-3 sm:px-6">
      <p className="text-[14px] leading-snug text-muted">
        Lines you&apos;ve kept come back on later days. Tap the heart to stop keeping one.
      </p>

      <section className="rounded-2xl border border-border bg-card p-4 shadow-[0_2px_10px_rgba(15,27,45,0.04)]">
        {rows.length === 0 ? (
          <p className="py-8 text-center text-[14px] text-muted">
            Nothing kept yet. Tap the heart on any affirmation to keep it.
          </p>
        ) : (
          <ul>
            {rows.map((row) => (
              <li
                key={row.id}
                className={`flex items-start gap-3 border-b border-border py-3.5 last:border-b-0 transition-opacity duration-200 ${
                  fading.has(row.id) ? "opacity-0" : "opacity-100"
                }`}
              >
                <div className="min-w-0 flex-1">
                  <p className="text-[16px] leading-[1.45] text-foreground">{row.text}</p>
                  <div className="mt-2 flex flex-wrap items-center gap-2">
                    {row.source ? (
                      <span className="inline-flex rounded-full border border-border px-2 py-0.5 text-[12px] font-semibold text-accent-link">
                        {row.source}
                      </span>
                    ) : null}
                    <span className="text-[12.5px] text-muted">
                      {formatKeptAffirmationLabel(row.keptAt)}
                    </span>
                  </div>
                </div>
                <button
                  type="button"
                  aria-label="Stop keeping"
                  onClick={() => unkeep(row)}
                  className="inline-flex h-8 w-8 shrink-0 cursor-pointer items-center justify-center text-accent-link"
                >
                  <Heart className="h-[18px] w-[18px]" fill="currentColor" aria-hidden />
                </button>
              </li>
            ))}
          </ul>
        )}
      </section>
    </div>
  );
}
