/**
 * Manifest overview · single Foundations row
 * (consciously-manifest-foundations). Replaces the mobile accordion.
 */

import { Home } from "lucide-react";
import { SelectChevron } from "@/components/select-chevron";
import type { IdeateQuote } from "@/lib/ideate-quotes";
import type { IdeateReflectionQuestion } from "@/lib/ideate-reflection-questions";
import type { IdeateValue } from "@/lib/ideate-values";
import { Link } from "@/lib/spa-nav";

export function ManifestFoundationsRow({
  values,
  quotes,
  questions,
}: {
  values: IdeateValue[];
  quotes: IdeateQuote[];
  questions: IdeateReflectionQuestion[];
}) {
  const nValues = values.filter((v) => v.text.trim()).length;
  const nWords = quotes.filter((q) => q.text.trim()).length;
  const nQuestions = questions.filter((q) => q.text.trim()).length;
  const meta = `${nValues} value${nValues === 1 ? "" : "s"} · ${nWords} words to keep · ${nQuestions} question${nQuestions === 1 ? "" : "s"}`;

  return (
    <section
      className="mx-auto flex max-w-6xl flex-col px-4"
      aria-label="Foundations"
    >
      <Link
        href="/manifest/foundations"
        className="flex w-full items-center gap-3 rounded-2xl border border-border bg-card p-3.5 text-left shadow-[0_2px_10px_rgb(15_27_45_/_0.04)]"
      >
        <span
          className="inline-flex size-10 shrink-0 items-center justify-center rounded-full bg-accent-soft text-accent-link"
          aria-hidden
        >
          <Home className="size-[18px]" strokeWidth={1.8} />
        </span>
        <span className="min-w-0 flex-1">
          <span className="block text-[15px] font-semibold leading-tight text-foreground">
            Foundations
          </span>
          <span className="mt-0.5 block truncate text-[12.5px] leading-snug text-muted">
            {meta}
          </span>
        </span>
        <SelectChevron direction="right" className="shrink-0" />
      </Link>
    </section>
  );
}
