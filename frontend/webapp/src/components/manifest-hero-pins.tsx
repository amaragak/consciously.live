/**
 * Manifest navy hero pins (consciously-manifest-hero-pins-v2).
 */

import {
  HelpCircle,
  MessageSquareQuote,
  Plus,
  Quote,
  Sparkles,
} from "lucide-react";
import {
  useEffect,
  useMemo,
  useState,
  useSyncExternalStore,
  type ReactNode,
} from "react";
import { createPortal } from "react-dom";
import {
  HeroPinSomethingButton,
  HeroPinsBlock,
  HeroPinsHeader,
  HeroQuestionPin,
  HeroQuotePin,
  HeroValuesPin,
} from "@/components/hero-foundation-pin-views";
import { SelectChevron } from "@/components/select-chevron";
import {
  APP_OVERLAY_PANEL_MOTION_CLASS,
  APP_OVERLAY_SCRIM_CLASS,
  overlayDurationClass,
  useOverlayEnterExit,
} from "@/hooks/use-overlay-enter-exit";
import { subscribeIdeateCloud } from "@/lib/ideate-cloud";
import { loadIdeateQuotesStore } from "@/lib/ideate-quotes";
import { loadIdeateReflectionQuestionsStore } from "@/lib/ideate-reflection-questions";
import { loadIdeateValuesStore } from "@/lib/ideate-values";
import {
  isManifestFixedQuotePinned,
  isManifestKindPinned,
  loadManifestPinsStore,
  MANIFEST_PIN_MAX,
  pinManifestItem,
  pruneManifestPins,
  subscribeManifestPins,
  unpinManifestById,
  type ManifestPin,
} from "@/lib/manifest-pins";
import {
  foundationsHrefForPending,
  writePendingFoundationPin,
} from "@/lib/pending-foundation-pin";
import {
  advanceQuestionOfDay,
  questionOfDay,
} from "@/lib/question-rotation";
import { advanceQuoteOfDay, quoteOfDay } from "@/lib/quote-rotation";
import { useRouter } from "@/lib/spa-nav";

function useManifestPins(): ManifestPin[] {
  return useSyncExternalStore(
    subscribeManifestPins,
    () => loadManifestPinsStore().pins,
    () => loadManifestPinsStore().pins,
  );
}

type PickerStep = "root" | "fixed_quote";

export function ManifestHeroPins() {
  const pins = useManifestPins();
  const router = useRouter();
  const [editing, setEditing] = useState(false);
  const [pickerOpen, setPickerOpen] = useState(false);
  const [tick, setTick] = useState(0);
  const [fadeIds, setFadeIds] = useState<Set<string>>(() => new Set());

  useEffect(() => {
    return subscribeIdeateCloud(() => setTick((n) => n + 1));
  }, []);

  const quotes = useMemo(() => {
    void tick;
    return loadIdeateQuotesStore().quotes.filter((q) => q.text.trim());
  }, [tick]);
  const questions = useMemo(() => {
    void tick;
    return loadIdeateReflectionQuestionsStore().questions.filter((q) =>
      q.text.trim(),
    );
  }, [tick]);
  const values = useMemo(() => {
    void tick;
    return loadIdeateValuesStore().values.filter((v) => v.text.trim());
  }, [tick]);

  useEffect(() => {
    pruneManifestPins({
      quoteIds: new Set(quotes.map((q) => q.id)),
      hasQuotes: quotes.length > 0,
      hasQuestions: questions.length > 0,
      hasValues: values.length > 0,
    });
  }, [quotes, questions, values]);

  useEffect(() => {
    if (pins.length === 0) setEditing(false);
  }, [pins.length]);

  function flash(pinId: string) {
    setFadeIds((prev) => new Set(prev).add(pinId));
    window.setTimeout(() => {
      setFadeIds((prev) => {
        const next = new Set(prev);
        next.delete(pinId);
        return next;
      });
      setTick((n) => n + 1);
    }, 250);
  }

  if (pins.length === 0) {
    return (
      <>
        <HeroPinsBlock
          empty={
            <div className="pt-3">
              <HeroPinSomethingButton onClick={() => setPickerOpen(true)} />
            </div>
          }
        />
        {pickerOpen ? (
          <ManifestPinPicker onClose={() => setPickerOpen(false)} />
        ) : null}
      </>
    );
  }

  return (
    <>
      <HeroPinsBlock
        header={
          <div className="pt-3">
            <HeroPinsHeader
              canAdd={pins.length < MANIFEST_PIN_MAX}
              editing={editing}
              onEditToggle={() => setEditing((v) => !v)}
              onAdd={() => setPickerOpen(true)}
            />
          </div>
        }
      >
        {pins.map((pin) => {
          if (pin.kind === "daily_quote") {
            const q = quoteOfDay(quotes)?.today;
            if (!q) return null;
            return (
              <HeroQuotePin
                key={pin.id}
                quote={q}
                rotating
                editing={editing}
                fading={fadeIds.has(pin.id)}
                onRotate={() => {
                  advanceQuoteOfDay(quotes);
                  flash(pin.id);
                }}
                onRemove={() => unpinManifestById(pin.id)}
              />
            );
          }
          if (pin.kind === "fixed_quote") {
            const q = quotes.find((x) => x.id === pin.quoteId);
            if (!q) return null;
            return (
              <HeroQuotePin
                key={pin.id}
                quote={q}
                rotating={false}
                editing={editing}
                onRemove={() => unpinManifestById(pin.id)}
              />
            );
          }
          if (pin.kind === "daily_question") {
            const q = questionOfDay(questions);
            if (!q) return null;
            return (
              <HeroQuestionPin
                key={pin.id}
                question={q}
                editing={editing}
                fading={fadeIds.has(pin.id)}
                onRotate={() => {
                  advanceQuestionOfDay(questions);
                  flash(pin.id);
                }}
                onRemove={() => unpinManifestById(pin.id)}
              />
            );
          }
          if (pin.kind === "values") {
            if (values.length === 0) return null;
            return (
              <HeroValuesPin
                key={pin.id}
                values={values}
                editing={editing}
                onOpen={() => router.push("/manifest/foundations#values")}
                onRemove={() => unpinManifestById(pin.id)}
              />
            );
          }
          return null;
        })}
      </HeroPinsBlock>
      {pickerOpen ? (
        <ManifestPinPicker onClose={() => setPickerOpen(false)} />
      ) : null}
    </>
  );
}

function ManifestPinPicker({ onClose }: { onClose: () => void }) {
  const router = useRouter();
  const { entered, exiting, requestClose } = useOverlayEnterExit(true, onClose);
  const [step, setStep] = useState<PickerStep>("root");
  const [tick, setTick] = useState(0);

  useEffect(() => {
    return subscribeIdeateCloud(() => setTick((n) => n + 1));
  }, []);

  const quotes = useMemo(() => {
    void tick;
    return loadIdeateQuotesStore().quotes.filter((q) => q.text.trim());
  }, [tick]);
  const questions = useMemo(() => {
    void tick;
    return loadIdeateReflectionQuestionsStore().questions.filter((q) =>
      q.text.trim(),
    );
  }, [tick]);
  const values = useMemo(() => {
    void tick;
    return loadIdeateValuesStore().values.filter((v) => v.text.trim());
  }, [tick]);

  const hasDailyQuote = isManifestKindPinned("daily_quote");
  const hasDailyQuestion = isManifestKindPinned("daily_question");
  const hasValues = isManifestKindPinned("values");

  function goPending(
    option: "daily_quote" | "fixed_quote" | "daily_question" | "values",
    part: "values" | "words" | "questions",
  ) {
    writePendingFoundationPin({ target: "manifest", option, part });
    requestClose();
    router.push(foundationsHrefForPending(part));
  }

  function pinSingleton(
    kind: "daily_quote" | "daily_question" | "values",
  ) {
    pinManifestItem({ kind });
    requestClose();
  }

  if (typeof document === "undefined") return null;

  return createPortal(
    <div className="fixed inset-0 z-[220] flex items-end justify-center">
      <button
        type="button"
        aria-label="Close"
        className={`${APP_OVERLAY_SCRIM_CLASS} ${overlayDurationClass(entered, exiting)}`}
        onClick={requestClose}
      />
      <div
        role="dialog"
        aria-label="Pin something"
        className={`relative z-[1] w-full max-w-lg rounded-t-2xl border border-border bg-card px-5 pb-[max(1.25rem,env(safe-area-inset-bottom))] pt-3 shadow-xl ${APP_OVERLAY_PANEL_MOTION_CLASS} ${overlayDurationClass(entered, exiting)}`}
      >
        <div className="mx-auto mb-3 h-1 w-10 rounded-full bg-border" aria-hidden />
        {step === "fixed_quote" ? (
          <>
            <div className="mb-3 flex items-center gap-2">
              <button
                type="button"
                aria-label="Back"
                onClick={() => setStep("root")}
                className="inline-flex size-9 cursor-pointer items-center justify-center rounded-full border border-border"
              >
                <SelectChevron direction="right" className="rotate-180" />
              </button>
              <h2 className="font-display text-[22px] font-medium text-foreground">
                A quote
              </h2>
            </div>
            <ul className="flex max-h-[50vh] flex-col overflow-y-auto">
              {quotes.map((q) => {
                const pinned = isManifestFixedQuotePinned(q.id);
                return (
                  <li
                    key={q.id}
                    className="flex items-start gap-3 border-b border-border py-3 last:border-b-0"
                  >
                    <div className="min-w-0 flex-1">
                      <p className="font-display text-[15px] italic leading-snug text-foreground">
                        &ldquo;{q.text}&rdquo;
                      </p>
                      {q.attribution?.trim() ? (
                        <p className="mt-1 text-[12px] font-semibold text-accent-link">
                          — {q.attribution.trim()}
                        </p>
                      ) : null}
                    </div>
                    <button
                      type="button"
                      disabled={pinned || loadManifestPinsStore().pins.length >= MANIFEST_PIN_MAX}
                      onClick={() => {
                        pinManifestItem({ kind: "fixed_quote", quoteId: q.id });
                        requestClose();
                      }}
                      className="shrink-0 rounded-full accent-fill-gradient px-3 py-1.5 text-[12.5px] font-semibold text-on-accent disabled:opacity-40"
                    >
                      {pinned ? "Pinned" : "Pin"}
                    </button>
                  </li>
                );
              })}
            </ul>
          </>
        ) : (
          <>
            <h2 className="font-display text-[22px] font-medium text-foreground">
              Pin something
            </h2>
            <ul className="mt-3 flex flex-col">
              {!hasDailyQuote ? (
                <PickerRow
                  icon={<MessageSquareQuote className="size-4" strokeWidth={1.8} />}
                  title="A quote each day"
                  description="One of your words to keep, a new one each day"
                  empty={quotes.length === 0}
                  emptyLabel="Add a quote first ›"
                  onPick={() =>
                    quotes.length === 0
                      ? goPending("daily_quote", "words")
                      : pinSingleton("daily_quote")
                  }
                />
              ) : null}
              <PickerRow
                icon={<Quote className="size-4" strokeWidth={1.8} />}
                title="A quote"
                description="Always the same one"
                empty={quotes.length === 0}
                emptyLabel="Add a quote first ›"
                chevron={quotes.length > 0}
                onPick={() =>
                  quotes.length === 0
                    ? goPending("fixed_quote", "words")
                    : setStep("fixed_quote")
                }
              />
              {!hasDailyQuestion ? (
                <PickerRow
                  icon={<HelpCircle className="size-4" strokeWidth={1.8} />}
                  title="A question each day"
                  description="One of your questions, a new one each day"
                  empty={questions.length === 0}
                  emptyLabel="Add a question first ›"
                  onPick={() =>
                    questions.length === 0
                      ? goPending("daily_question", "questions")
                      : pinSingleton("daily_question")
                  }
                />
              ) : null}
              {!hasValues ? (
                <PickerRow
                  icon={<Sparkles className="size-4" strokeWidth={1.8} />}
                  title="Your values"
                  description="All your values as a row"
                  empty={values.length === 0}
                  emptyLabel="Add values first ›"
                  onPick={() =>
                    values.length === 0
                      ? goPending("values", "values")
                      : pinSingleton("values")
                  }
                />
              ) : null}
            </ul>
          </>
        )}
      </div>
    </div>,
    document.body,
  );
}

function PickerRow({
  icon,
  title,
  description,
  empty,
  emptyLabel,
  chevron,
  onPick,
}: {
  icon: ReactNode;
  title: string;
  description: string;
  empty?: boolean;
  emptyLabel?: string;
  chevron?: boolean;
  onPick: () => void;
}) {
  return (
    <li className="border-b border-border last:border-b-0">
      <button
        type="button"
        onClick={onPick}
        className={`flex w-full cursor-pointer items-center gap-3 py-3 text-left ${
          empty ? "opacity-50" : ""
        }`}
      >
        <span className="inline-flex size-[38px] shrink-0 items-center justify-center rounded-full bg-accent-soft text-accent-link">
          {icon}
        </span>
        <span className="min-w-0 flex-1">
          <span className="block text-[15px] font-semibold text-foreground">
            {title}
          </span>
          {empty && emptyLabel ? (
            <span className="mt-0.5 block text-[12.5px] font-semibold text-accent-link">
              {emptyLabel}
            </span>
          ) : (
            <span className="mt-0.5 block text-[12.5px] text-muted">
              {description}
            </span>
          )}
        </span>
        {chevron && !empty ? (
          <SelectChevron direction="right" className="shrink-0" />
        ) : empty ? (
          <Plus className="size-4 shrink-0 text-accent-link opacity-0" aria-hidden />
        ) : null}
      </button>
    </li>
  );
}
