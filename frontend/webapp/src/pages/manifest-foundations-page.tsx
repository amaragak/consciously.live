/**
 * Manifest › Foundations — values, words to keep, questions
 * (consciously-manifest-foundations + hero-pins pending CTA).
 */

import { useEffect, useLayoutEffect, useState } from "react";
import { Pin } from "lucide-react";
import { useIdeateCloud } from "@/components/plan/ideate-cloud-provider";
import {
  AddQuestionDialog,
  QuoteComposerDialog,
  ValuesEditorDialog,
} from "@/components/plan/manifesto-editors";
import { pinHomeItem } from "@/lib/home-pins";
import {
  loadIdeateQuotesStore,
  saveIdeateQuotesStore,
  setIdeateQuotePinned,
  type IdeateQuote,
} from "@/lib/ideate-quotes";
import {
  loadIdeateReflectionQuestionsStore,
  saveIdeateReflectionQuestionsStore,
  type IdeateReflectionQuestion,
} from "@/lib/ideate-reflection-questions";
import {
  loadIdeateValuesStore,
  MAX_VALUES,
  saveIdeateValuesStore,
  type IdeateValue,
} from "@/lib/ideate-values";
import { pinManifestItem } from "@/lib/manifest-pins";
import {
  clearPendingFoundationPin,
  readPendingFoundationPin,
  type PendingFoundationPin,
} from "@/lib/pending-foundation-pin";
import { useRouter } from "@/lib/spa-nav";

const CARD =
  "scroll-mt-24 rounded-2xl border border-border bg-card p-4 shadow-[0_2px_10px_rgba(15,27,45,0.04)]";
const CHIP =
  "inline-flex items-center rounded-full bg-accent-soft px-[13px] py-[7px] text-[14px] text-foreground";
const ADD_PILL =
  "accent-fill-gradient inline-flex h-11 cursor-pointer items-center justify-center gap-1.5 rounded-full px-[18px] text-sm font-semibold text-on-accent disabled:cursor-not-allowed disabled:opacity-40";

function FoundationsPageBody() {
  const { ready, revision } = useIdeateCloud();
  const router = useRouter();
  const [values, setValues] = useState<IdeateValue[]>([]);
  const [quotes, setQuotes] = useState<IdeateQuote[]>([]);
  const [questions, setQuestions] = useState<IdeateReflectionQuestion[]>([]);
  const [valuesOpen, setValuesOpen] = useState(false);
  const [quoteOpen, setQuoteOpen] = useState(false);
  const [questionOpen, setQuestionOpen] = useState(false);
  const [pending, setPending] = useState<PendingFoundationPin | null>(null);

  useEffect(() => {
    if (!ready) return;
    setValues(loadIdeateValuesStore().values);
    setQuotes(loadIdeateQuotesStore().quotes);
    setQuestions(loadIdeateReflectionQuestionsStore().questions);
    setPending(readPendingFoundationPin());
  }, [ready, revision]);

  useLayoutEffect(() => {
    if (!ready) return;
    const id = window.location.hash.replace(/^#/, "");
    if (!id) return;
    const el = document.getElementById(id);
    if (!el) return;
    el.scrollIntoView({ block: "start" });
  }, [ready, values, quotes, questions]);

  useEffect(() => {
    return () => {
      const p = readPendingFoundationPin();
      if (!p) return;
      /* Left without adding to that part — drop the pending pin. */
      const has =
        p.part === "values"
          ? loadIdeateValuesStore().values.some((v) => v.text.trim())
          : p.part === "words"
            ? loadIdeateQuotesStore().quotes.some((q) => q.text.trim())
            : loadIdeateReflectionQuestionsStore().questions.some((q) =>
                q.text.trim(),
              );
      if (!has) clearPendingFoundationPin();
    };
  }, []);

  function persistValues(next: IdeateValue[]) {
    saveIdeateValuesStore({ v: 1, values: next });
    setValues(next);
    setPending(readPendingFoundationPin());
  }

  function persistQuotes(next: IdeateQuote[]) {
    saveIdeateQuotesStore({ v: 1, quotes: next });
    setQuotes(next);
    setPending(readPendingFoundationPin());
  }

  function persistQuestions(next: IdeateReflectionQuestion[]) {
    saveIdeateReflectionQuestionsStore({ v: 1, questions: next });
    setQuestions(next);
    setPending(readPendingFoundationPin());
  }

  function confirmPendingPin() {
    const p = readPendingFoundationPin();
    if (!p) return;
    if (p.target === "manifest") {
      if (p.option === "fixed_quote") {
        const first = loadIdeateQuotesStore().quotes[0];
        if (first) pinManifestItem({ kind: "fixed_quote", quoteId: first.id });
      } else {
        pinManifestItem({ kind: p.option });
      }
      clearPendingFoundationPin();
      setPending(null);
      router.push("/manifest");
      return;
    }
    if (
      p.option === "daily_quote" ||
      p.option === "daily_question" ||
      p.option === "values"
    ) {
      pinHomeItem({ kind: p.option });
    }
    clearPendingFoundationPin();
    setPending(null);
    router.push("/");
  }

  const atValueCap = values.length >= MAX_VALUES;
  const showPinValues =
    pending?.part === "values" && values.length > 0;
  const showPinWords =
    pending?.part === "words" && quotes.length > 0;
  const showPinQuestions =
    pending?.part === "questions" && questions.length > 0;
  const pinCtaLabel =
    pending?.target === "home" ? "Pin it to Home" : "Pin it to Manifest";

  return (
    <div className="mx-auto flex w-full max-w-6xl flex-col gap-3 px-4 pb-28 pt-4 sm:px-6 sm:pt-6">
      {/* Values */}
      <section id="values" className={CARD} aria-labelledby="foundations-values-h">
        <div className="flex items-baseline gap-2">
          <h2
            id="foundations-values-h"
            className="text-[16px] font-semibold text-foreground"
          >
            Values
          </h2>
          <span className="text-[14px] text-muted">
            {values.length} of {MAX_VALUES}
          </span>
        </div>
        {values.length > 0 ? (
          <ul className="mt-3 flex flex-wrap gap-2">
            {values.map((v) => (
              <li key={v.id}>
                <span className={CHIP}>{v.text}</span>
              </li>
            ))}
          </ul>
        ) : null}
        <div className="mt-3 flex flex-col items-start gap-1.5">
          <button
            type="button"
            disabled={atValueCap}
            onClick={() => setValuesOpen(true)}
            className={ADD_PILL}
          >
            + Add a value
          </button>
          {atValueCap ? (
            <p className="text-[12.5px] text-muted">
              Up to 10 values. Remove one to add another.
            </p>
          ) : null}
          {showPinValues ? (
            <button
              type="button"
              onClick={confirmPendingPin}
              className={ADD_PILL}
            >
              {pinCtaLabel}
            </button>
          ) : null}
        </div>
      </section>

      {/* Words to keep */}
      <section id="words" className={CARD} aria-labelledby="foundations-words-h">
        <div className="flex items-baseline gap-2">
          <h2
            id="foundations-words-h"
            className="text-[16px] font-semibold text-foreground"
          >
            Words to keep
          </h2>
          <span className="text-[14px] text-muted">{quotes.length}</span>
        </div>
        {quotes.length === 0 ? (
          <p className="mt-3 text-[14px] text-muted">
            Words you want to keep close.
          </p>
        ) : (
          <ul className="mt-3 flex flex-col">
            {quotes.map((q, i) => (
              <li
                key={q.id}
                className={`flex items-start gap-3 py-3 ${
                  i > 0 ? "border-t border-border" : ""
                }`}
              >
                <div className="min-w-0 flex-1">
                  <p className="font-display text-[17px] italic leading-[1.4] text-foreground">
                    &ldquo;{q.text}&rdquo;
                  </p>
                  {q.attribution?.trim() ? (
                    <p className="mt-1 text-[12.5px] font-semibold text-accent-link">
                      — {q.attribution.trim()}
                    </p>
                  ) : null}
                </div>
                <button
                  type="button"
                  aria-label={q.pinned ? "Unpin quote" : "Pin quote"}
                  aria-pressed={Boolean(q.pinned)}
                  onClick={() =>
                    persistQuotes(
                      setIdeateQuotePinned(
                        { v: 1, quotes },
                        q.id,
                        !q.pinned,
                      ).quotes,
                    )
                  }
                  className={`inline-flex size-9 shrink-0 cursor-pointer items-center justify-center rounded-full border border-border ${
                    q.pinned
                      ? "bg-accent-soft text-accent-link"
                      : "bg-card text-muted"
                  }`}
                >
                  <Pin
                    className="size-4"
                    strokeWidth={1.8}
                    fill={q.pinned ? "currentColor" : "none"}
                  />
                </button>
              </li>
            ))}
          </ul>
        )}
        <div className="mt-3 flex flex-col items-start gap-1.5">
          <button
            type="button"
            onClick={() => setQuoteOpen(true)}
            className={ADD_PILL}
          >
            + Add quote
          </button>
          {showPinWords ? (
            <button
              type="button"
              onClick={confirmPendingPin}
              className={ADD_PILL}
            >
              {pinCtaLabel}
            </button>
          ) : null}
        </div>
      </section>

      {/* Questions */}
      <section
        id="questions"
        className={CARD}
        aria-labelledby="foundations-questions-h"
      >
        <div className="flex items-baseline gap-2">
          <h2
            id="foundations-questions-h"
            className="text-[16px] font-semibold text-foreground"
          >
            Questions
          </h2>
          <span className="text-[14px] text-muted">{questions.length}</span>
        </div>
        {questions.length === 0 ? (
          <p className="mt-3 text-[14px] text-muted">
            Questions you want to keep asking yourself, like “What would I do if
            I trusted myself?”
          </p>
        ) : (
          <ul className="mt-3 flex flex-col">
            {questions.map((q, i) => (
              <li
                key={q.id}
                className={`py-3 text-[15px] leading-snug text-foreground ${
                  i > 0 ? "border-t border-border" : ""
                }`}
              >
                {q.text}
              </li>
            ))}
          </ul>
        )}
        <div className="mt-3 flex flex-col items-start gap-1.5">
          <button
            type="button"
            onClick={() => setQuestionOpen(true)}
            className={ADD_PILL}
          >
            + Add a question
          </button>
          {showPinQuestions ? (
            <button
              type="button"
              onClick={confirmPendingPin}
              className={ADD_PILL}
            >
              {pinCtaLabel}
            </button>
          ) : null}
        </div>
      </section>

      <ValuesEditorDialog
        open={valuesOpen}
        values={values}
        startWithBlank
        onClose={() => setValuesOpen(false)}
        onChange={persistValues}
      />
      <QuoteComposerDialog
        open={quoteOpen}
        quotes={quotes}
        editing={null}
        onClose={() => setQuoteOpen(false)}
        onChange={persistQuotes}
      />
      <AddQuestionDialog
        open={questionOpen}
        questions={questions}
        onClose={() => setQuestionOpen(false)}
        onChange={persistQuestions}
      />
    </div>
  );
}

export function ManifestFoundationsPage() {
  return <FoundationsPageBody />;
}
