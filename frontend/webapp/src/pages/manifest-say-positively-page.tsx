import { Sparkles } from "lucide-react";
import { useEffect, useState } from "react";
import {
  applySayPositivelySuggestion,
  collectSayPositivelyCandidates,
  dismissSayPositivelyFinding,
  loadSayPositivelyFindings,
  resolveSayPositivelyFinding,
  subscribeSayPositively,
  type SayPositivelyFinding,
} from "@/lib/say-positively";

export function ManifestSayPositivelyPage() {
  const [findings, setFindings] = useState<SayPositivelyFinding[]>(
    () => loadSayPositivelyFindings(),
  );

  useEffect(() => {
    const current = new Map(
      collectSayPositivelyCandidates().map((row) => [row.sourceKey, row.text]),
    );
    for (const finding of loadSayPositivelyFindings()) {
      if (current.get(finding.sourceKey)?.trim() !== finding.text.trim()) {
        resolveSayPositivelyFinding(finding.sourceKey);
      }
    }
    const sync = () => setFindings(loadSayPositivelyFindings());
    sync();
    return subscribeSayPositively(sync);
  }, []);

  return (
    <div className="mx-auto flex w-full max-w-3xl flex-col gap-3 px-4 pb-[calc(var(--app-mobile-tab-h,5.5rem)+1.5rem)] pt-3 sm:px-6">
      <p className="text-[14px] leading-snug text-muted">
        A few lines may feel stronger when they say what you want, rather than
        what you want to avoid.
      </p>

      {findings.length === 0 ? (
        <section className="rounded-2xl border border-border bg-card px-4 py-10 text-center shadow-[0_2px_10px_rgb(15_27_45_/_0.04)]">
          <Sparkles
            className="mx-auto size-5 text-accent-link"
            strokeWidth={1.8}
            aria-hidden
          />
          <p className="mt-2 text-[14px] text-muted">
            Everything is already framed positively.
          </p>
        </section>
      ) : (
        findings.map((finding) => (
          <article
            key={finding.sourceKey}
            className="rounded-2xl border border-border bg-card p-4 shadow-[0_2px_10px_rgb(15_27_45_/_0.04)]"
          >
            <p className="text-[11px] font-semibold uppercase tracking-[1.4px] text-accent-link">
              {finding.eyebrow}
            </p>
            {finding.question ? (
              <p className="mt-2 text-[13px] italic leading-snug text-muted">
                {finding.question}
              </p>
            ) : null}
            <p className="mt-3 text-[15px] leading-[1.45] text-muted line-through decoration-foreground/35">
              {finding.text}
            </p>
            <p className="mt-2 text-[16px] leading-[1.45] text-foreground">
              {finding.suggestion}
            </p>
            <div className="mt-4 flex flex-wrap gap-2">
              <button
                type="button"
                onClick={() => applySayPositivelySuggestion(finding)}
                className="accent-fill-gradient inline-flex h-9 cursor-pointer items-center justify-center rounded-full px-4 text-[13px] font-semibold text-on-accent"
              >
                Use this
              </button>
              <button
                type="button"
                onClick={() => dismissSayPositivelyFinding(finding)}
                className="inline-flex h-9 cursor-pointer items-center justify-center rounded-full border border-border px-4 text-[13px] font-semibold text-foreground"
              >
                Keep mine
              </button>
            </div>
          </article>
        ))
      )}
    </div>
  );
}
