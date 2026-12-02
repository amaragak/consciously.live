/**
 * Guided practice chat + find-thought chat + end screen
 * (consciously-heal-deeper). Uses StreamingChatComposer like Story/Shape.
 */

import { useEffect, useRef, useState } from "react";
import { StreamingChatComposer } from "@/components/streaming-chat-composer";
import {
  HEAL_OUTLINE,
  HEAL_PAGE,
  HEAL_PRIMARY,
} from "@/components/heal/heal-bits";
import { HealFeelBeforeAfter } from "@/components/heal/heal-feel-slider";
import { healPracticeChat } from "@/lib/heal-ai";
import {
  healJournalContext,
  HEAL_GUIDED_PRACTICES,
  practiceResultLabel,
  practiceSteps,
  scoreToFeelLabel,
  type HealGuidedPracticeId,
} from "@/lib/heal-deeper";
import {
  addHealCheckin,
  addHealEntry,
  addHealPracticeRun,
  latestCheckin,
  loadHealStore,
  patchHealItem,
  setHealThoughtBehind,
  type HealItem,
  type HealStoreV1,
} from "@/lib/heal-store";
import { useRouter } from "@/lib/spa-nav";

type Msg = { role: "user" | "assistant"; text: string };

type EndPayload = {
  practiceId: HealGuidedPracticeId | "find_thought";
  resultText: string;
  resultLabel: string;
  checkinBefore: number | null;
};

export function HealPracticeChatView({
  item,
  practiceId,
  store,
  onStore,
  onClose,
}: {
  item: HealItem;
  practiceId: HealGuidedPracticeId | "find_thought";
  store: HealStoreV1;
  onStore: (next: HealStoreV1) => void;
  onClose: () => void;
}) {
  const def =
    practiceId === "find_thought"
      ? null
      : HEAL_GUIDED_PRACTICES.find((p) => p.id === practiceId) ?? null;
  const steps =
    practiceId === "find_thought"
      ? [
          "The thought",
          "What brings it up",
          "Where you feel it",
          "What it stops",
          "Confirm",
        ]
      : practiceSteps(practiceId);
  const [stepIndex, setStepIndex] = useState(0);
  const [messages, setMessages] = useState<Msg[]>([]);
  const [input, setInput] = useState("");
  const [busy, setBusy] = useState(false);
  const [end, setEnd] = useState<EndPayload | null>(null);
  const [afterScore, setAfterScore] = useState<number | null>(null);
  const [findDraft, setFindDraft] = useState<{
    thought: string;
    broughtUpBy: string;
    whereYouFeelIt: string;
    stopsYouFrom: string;
  } | null>(null);
  const opened = useRef(false);
  const scroller = useRef<HTMLDivElement>(null);
  const checkinBefore = latestCheckin(store, item.id)?.score ?? null;

  const title =
    practiceId === "find_thought"
      ? "Find the thought behind it"
      : def?.name ?? "Practice";

  useEffect(() => {
    if (opened.current) return;
    opened.current = true;
    void openStep(0, []);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    scroller.current?.scrollTo({ top: scroller.current.scrollHeight });
  }, [messages, busy]);

  async function openStep(index: number, history: Msg[]) {
    setBusy(true);
    const result = await healPracticeChat({
      type: item.type,
      title: item.title,
      practiceId,
      stepIndex: index,
      stepLabel: steps[index] ?? "",
      stepCount: steps.length,
      thought: item.thoughtBehind?.thought ?? "",
      thoughtRows: thoughtRowsText(item),
      journal: healJournalContext(item),
      messages: history,
      opening: true,
    });
    setBusy(false);
    if (result?.reply) {
      setMessages([...history, { role: "assistant", text: result.reply }]);
    } else {
      setMessages([
        ...history,
        {
          role: "assistant",
          text: fallbackOpening(practiceId, index, item),
        },
      ]);
    }
  }

  async function send(text: string) {
    const trimmed = text.trim();
    if (!trimmed || busy) return;
    const history = [...messages, { role: "user" as const, text: trimmed }];
    setMessages(history);
    setInput("");
    setBusy(true);
    const result = await healPracticeChat({
      type: item.type,
      title: item.title,
      practiceId,
      stepIndex,
      stepLabel: steps[stepIndex] ?? "",
      stepCount: steps.length,
      thought: item.thoughtBehind?.thought ?? "",
      thoughtRows: thoughtRowsText(item),
      journal: healJournalContext(item),
      messages: history,
      userText: trimmed,
    });
    setBusy(false);

    if (!result) {
      setMessages([
        ...history,
        {
          role: "assistant",
          text: "Say a bit more in your own words — I'll stay with you.",
        },
      ]);
      return;
    }

    let nextMessages = [...history, { role: "assistant" as const, text: result.reply }];
    let nextStep = stepIndex;

    if (result.advance && stepIndex < steps.length - 1) {
      nextStep = stepIndex + 1;
      setStepIndex(nextStep);
    }

    if (result.done || (result.advance && stepIndex >= steps.length - 1)) {
      const resultText =
        result.resultText ||
        trimmed ||
        history.filter((m) => m.role === "user").slice(-1)[0]?.text ||
        "";
      finishPractice(resultText, nextMessages);
      return;
    }

    setMessages(nextMessages);
    if (result.advance && nextStep !== stepIndex) {
      void openStep(nextStep, nextMessages);
    }
  }

  function finishPractice(resultText: string, history: Msg[]) {
    if (practiceId === "find_thought") {
      const parsed = parseFindThought(history, resultText);
      setFindDraft(parsed);
      setEnd({
        practiceId,
        resultText: parsed.thought,
        resultLabel: "The thought behind it",
        checkinBefore,
      });
      setMessages(history);
      return;
    }
    setEnd({
      practiceId,
      resultText,
      resultLabel: practiceResultLabel(practiceId),
      checkinBefore,
    });
    setMessages(history);
  }

  function saveEnd() {
    let next = loadHealStore();
    if (practiceId === "find_thought") {
      const draft =
        findDraft ?? parseFindThought(messages, end?.resultText ?? "");
      next = setHealThoughtBehind(next, item.id, draft);
      if (!next.items.find((row) => row.id === item.id)?.aiEnabled) {
        next = patchHealItem(next, item.id, { aiEnabled: true });
      }
      onStore(next);
      onClose();
      return;
    }

    const after = afterScore ?? checkinBefore ?? 7;
    if (afterScore != null) {
      next = addHealCheckin(next, item.id, after, null);
    }
    const added = addHealPracticeRun(next, {
      itemId: item.id,
      practiceId,
      resultText: end?.resultText ?? "",
      resultLabel: end?.resultLabel ?? "",
      checkinBefore,
      checkinAfter: afterScore,
    });
    next = added.store;
    if (practiceId === "unsent_letter" && end?.resultText) {
      const entry = addHealEntry(next, {
        itemId: item.id,
        kind: "letter",
        promptKey: "unsent_letter",
        text: end.resultText,
      });
      next = entry.store;
    }
    onStore(next);
  }

  if (end) {
    return (
      <div className={HEAL_PAGE}>
        <p className="text-[11px] font-semibold uppercase tracking-[1.6px] text-muted">
          Done · {title}
        </p>
        <h1 className="mt-2 font-display text-[28px] leading-tight">
          How you see it now
        </h1>
        <section className="mt-5 rounded-2xl border border-border bg-card p-5 shadow-[0_2px_10px_rgb(15_27_45_/_0.04)]">
          <p className="font-display text-[18px] italic leading-snug">
            &ldquo;{end.resultText}&rdquo;
          </p>
          <p className="mt-3 text-[13px] text-muted">
            Saved to {item.title}. Shown on bad days.
          </p>
        </section>
        {practiceId !== "find_thought" ? (
          <div className="mt-4">
            <HealFeelBeforeAfter
              before={end.checkinBefore}
              after={afterScore}
              onChange={setAfterScore}
            />
          </div>
        ) : null}
        <div className="mt-6 flex flex-col gap-2 sm:flex-row">
          {practiceId !== "find_thought" ? (
            <CreateMeditationButton
              item={item}
              resultText={end.resultText}
              onBefore={() => saveEnd()}
            />
          ) : null}
          <button
            type="button"
            className={HEAL_OUTLINE}
            onClick={() => {
              saveEnd();
              onClose();
            }}
          >
            {practiceId === "find_thought"
              ? `Save to ${item.title}`
              : `Back to ${item.title}`}
          </button>
        </div>
        {end.checkinBefore != null && afterScore != null ? (
          <p className="mt-3 text-[12px] text-muted">
            Before: {scoreToFeelLabel(end.checkinBefore)} → Now:{" "}
            {scoreToFeelLabel(afterScore)}
          </p>
        ) : null}
      </div>
    );
  }

  return (
    <div className="mx-auto flex min-h-[calc(100dvh-7rem)] w-full max-w-6xl flex-col px-4 sm:px-6 lg:flex-row lg:gap-8">
      <div className="flex min-w-0 flex-1 flex-col">
        <div className="pt-4">
          <p className="text-[12px] font-semibold text-muted">
            {title} · step {stepIndex + 1} of {steps.length}
          </p>
          <div className="mt-2 h-1.5 overflow-hidden rounded-full bg-border">
            <div
              className="h-full rounded-full bg-heal-accent transition-[width]"
              style={{
                width: `${((stepIndex + 1) / steps.length) * 100}%`,
              }}
            />
          </div>
        </div>
        <div ref={scroller} className="mt-4 flex-1 space-y-3 overflow-y-auto pb-4">
          {messages.map((m, i) => (
            <div
              key={`${i}-${m.role}`}
              className={`max-w-[92%] rounded-2xl px-3.5 py-2.5 text-[15px] leading-relaxed ${
                m.role === "user"
                  ? "ml-auto bg-[color-mix(in_srgb,var(--heal-tint)_80%,white)] text-foreground"
                  : "bg-transparent text-foreground"
              }`}
            >
              {m.text}
            </div>
          ))}
          {busy ? (
            <p className="text-[13px] text-muted">…</p>
          ) : null}
        </div>
        <div className="sticky bottom-0 pb-[calc(12px+env(safe-area-inset-bottom,0px))] pt-2">
          <StreamingChatComposer
            value={input}
            onChange={setInput}
            onSend={send}
            busy={busy}
            placeholder="Type, or tap the mic and talk…"
          />
          <button
            type="button"
            className="mt-2 cursor-pointer text-[13px] font-semibold text-muted"
            onClick={onClose}
          >
            Leave practice
          </button>
        </div>
      </div>
      <aside className="hidden w-72 shrink-0 border-l border-border py-6 pl-6 lg:block">
        {item.thoughtBehind?.thought ? (
          <div className="mb-6">
            <p className="text-[11px] font-semibold uppercase tracking-[1.2px] text-muted">
              The thought
            </p>
            <p className="mt-2 font-display text-[16px] italic leading-snug">
              &ldquo;{item.thoughtBehind.thought}&rdquo;
            </p>
          </div>
        ) : null}
        <p className="text-[11px] font-semibold uppercase tracking-[1.2px] text-muted">
          {title} · {steps.length} steps
        </p>
        <ol className="mt-3 space-y-2">
          {steps.map((label, i) => {
            const done = i < stepIndex;
            const current = i === stepIndex;
            return (
              <li key={label} className="flex items-start gap-2 text-sm">
                <span
                  className={`mt-0.5 grid size-6 shrink-0 place-items-center rounded-full text-[11px] font-semibold ${
                    done
                      ? "bg-heal-accent text-white"
                      : current
                        ? "bg-[#C8A46A] text-[#1E232E]"
                        : "bg-border text-muted"
                  }`}
                >
                  {done ? "✓" : i + 1}
                </span>
                <span className={current ? "font-semibold text-foreground" : "text-muted"}>
                  {label}
                </span>
              </li>
            );
          })}
        </ol>
      </aside>
    </div>
  );
}

function CreateMeditationButton({
  item,
  resultText,
  onBefore,
}: {
  item: HealItem;
  resultText: string;
  onBefore: () => void;
}) {
  const router = useRouter();
  return (
    <button
      type="button"
      className={HEAL_PRIMARY}
      onClick={() => {
        onBefore();
        const q = new URLSearchParams({
          step: "shape",
          fromHeal: item.urlSlug || item.id,
          healResult: resultText.slice(0, 500),
        });
        router.push(`/meditate/create?${q.toString()}`);
      }}
    >
      Create meditation from this
    </button>
  );
}

function thoughtRowsText(item: HealItem): string {
  const t = item.thoughtBehind;
  if (!t) return "";
  return [
    t.broughtUpBy ? `Brought up by: ${t.broughtUpBy}` : "",
    t.whereYouFeelIt ? `Where you feel it: ${t.whereYouFeelIt}` : "",
    t.stopsYouFrom ? `Stops you from: ${t.stopsYouFrom}` : "",
  ]
    .filter(Boolean)
    .join("\n");
}

function fallbackOpening(
  practiceId: HealGuidedPracticeId | "find_thought",
  stepIndex: number,
  item: HealItem,
): string {
  const thought = item.thoughtBehind?.thought;
  if (practiceId === "find_thought") {
    return stepIndex === 0
      ? `What's the thought that keeps coming back about ${item.title}? Write it how it sounds in your head.`
      : "What brings that thought up?";
  }
  if (practiceId === "question_thought" && thought) {
    return `You said it feels like “${thought}”. Does that feel true right now?`;
  }
  if (practiceId === "friend") {
    return "If a friend were carrying this, what would you say to them?";
  }
  if (practiceId === "unsent_letter") {
    return "Who or what is this letter for?";
  }
  if (practiceId === "let_it_go") {
    return "Notice where it is in your body right now. Where do you feel it?";
  }
  return "Take your time — answer in your own words.";
}

function parseFindThought(
  messages: Msg[],
  fallbackThought: string,
): {
  thought: string;
  broughtUpBy: string;
  whereYouFeelIt: string;
  stopsYouFrom: string;
} {
  const userLines = messages.filter((m) => m.role === "user").map((m) => m.text.trim());
  return {
    thought: userLines[0] || fallbackThought,
    broughtUpBy: userLines[1] || "",
    whereYouFeelIt: userLines[2] || "",
    stopsYouFrom: userLines[3] || "",
  };
}
