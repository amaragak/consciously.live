/**
 * Guided practice chat + find-thought chat + end screen
 * (consciously-heal-deeper). Uses StreamingChatComposer like Story/Shape.
 */

import { useEffect, useRef, useState } from "react";
import { ChatThread } from "@/components/chat-thread";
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
  type HealGuidedPracticeId,
} from "@/lib/heal-deeper";
import { setupKindFromHealType } from "@/lib/heal-setup-kinds";
import { CreateOneFlowStepper } from "@/components/create-one-flow-stepper";
// Was: MobileHeaderSubPillPortal stepper (moved in-page — under breadcrumb, above thread).
import {
  addHealCheckin,
  addHealPracticeRun,
  clearHealPracticeDraft,
  latestCheckin,
  loadHealStore,
  patchHealItem,
  practiceDraftFor,
  setHealThoughtBehind,
  upsertHealPracticeDraft,
  type HealItem,
  type HealStoreV1,
} from "@/lib/heal-store";
import { useAssistantTypewriter } from "@/hooks/use-assistant-typewriter";
import { useComposerDockBottom } from "@/hooks/use-composer-dock-bottom";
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
      : practiceSteps(practiceId, { sensitive: item.sensitive });
  const skipThenWho =
    practiceId === "then_and_now" &&
    Boolean(item.thoughtBehind?.whoYouWereThen?.trim());
  const existingDraft =
    practiceId === "find_thought"
      ? null
      : practiceDraftFor(store, item.id, practiceId);
  const [stepIndex, setStepIndex] = useState(
    existingDraft?.stepIndex ?? (skipThenWho ? 1 : 0),
  );
  const [messages, setMessages] = useState<Msg[]>(
    () => existingDraft?.messages ?? [],
  );
  const [input, setInput] = useState("");
  const [busy, setBusy] = useState(false);
  const [end, setEnd] = useState<EndPayload | null>(null);
  const [editingResult, setEditingResult] = useState(false);
  const [resultDraft, setResultDraft] = useState("");
  const checkinBefore = latestCheckin(store, item.id)?.score ?? null;
  const [afterScore, setAfterScore] = useState<number | null>(checkinBefore);
  const [findDraft, setFindDraft] = useState<{
    thought: string;
    broughtUpBy: string;
    whereYouFeelIt: string;
    stopsYouFrom: string;
  } | null>(null);
  const opened = useRef(false);
  const scroller = useRef<HTMLDivElement>(null);
  const composerRef = useRef<HTMLDivElement | null>(null);
  const [composerH, setComposerH] = useState(56);
  const dockBottom = useComposerDockBottom(true);
  const typewriter = useAssistantTypewriter();

  const title =
    practiceId === "find_thought"
      ? "Find what you tell yourself about it"
      : practiceId === "then_and_now" && item.type === "pattern"
        ? "Before it starts"
      : def?.name ?? "Practice";

  useEffect(() => {
    if (opened.current) return;
    opened.current = true;
    if (existingDraft?.messages?.length) return;
    void openStep(existingDraft?.stepIndex ?? (skipThenWho ? 1 : 0), []);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    scroller.current?.scrollTo({ top: scroller.current.scrollHeight });
  }, [messages, busy, composerH, dockBottom]);

  useEffect(() => {
    const el = composerRef.current;
    if (!el || typeof ResizeObserver === "undefined") return;
    const sync = () => setComposerH(el.getBoundingClientRect().height);
    sync();
    const ro = new ResizeObserver(sync);
    ro.observe(el);
    return () => ro.disconnect();
  }, [end, stepIndex]);

  useEffect(() => {
    if (end || practiceId === "find_thought") return;
    onStore(
      upsertHealPracticeDraft(loadHealStore(), {
        itemId: item.id,
        practiceId,
        stepIndex,
        messages,
        letterText: null,
        answers: [],
      }),
    );
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [stepIndex, messages, end]);

  async function typeAssistant(history: Msg[], text: string): Promise<Msg[]> {
    // Keep typing dots until the first glyphs, then typewriter like Name-it / Story.
    let started = false;
    await typewriter.reveal(text, (visible) => {
      if (!started && visible) {
        started = true;
        setBusy(false);
      }
      setMessages([...history, { role: "assistant", text: visible }]);
    });
    setBusy(false);
    const next = [...history, { role: "assistant" as const, text }];
    setMessages(next);
    return next;
  }

  async function openStep(index: number, history: Msg[]) {
    setBusy(true);
    setMessages(history);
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
      sensitive: item.sensitive === true,
    });
    // Always typewriter — Haiku when available, contextual fallback otherwise.
    const reply =
      result?.reply?.trim() || fallbackOpening(practiceId, index, item);
    await typeAssistant(history, reply);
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
      sensitive: item.sensitive === true,
    });

    if (!result) {
      await typeAssistant(
        history,
        "Say a bit more in your own words — I'll stay with you.",
      );
      return;
    }

    let nextStep = stepIndex;

    if (result.advance && stepIndex < steps.length - 1) {
      nextStep = stepIndex + 1;
      setStepIndex(nextStep);
    }

    const nextMessages = await typeAssistant(history, result.reply);

    if (result.done || (result.advance && stepIndex >= steps.length - 1)) {
      const resultText =
        result.resultText ||
        trimmed ||
        history.filter((m) => m.role === "user").slice(-1)[0]?.text ||
        "";
      finishPractice(resultText, nextMessages);
      return;
    }

    // advance only updates stepIndex — the reply already asks the next
    // question. Calling openStep here duplicated it.
  }

  function finishPractice(resultText: string, history: Msg[]) {
    if (practiceId === "find_thought") {
      const parsed = parseFindThought(history, resultText);
      setFindDraft(parsed);
      setEnd({
        practiceId,
        resultText: parsed.thought,
        resultLabel: "What you tell yourself about it",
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

  function saveEnd(resultOverride?: string) {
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

    const resultText =
      (resultOverride ?? end?.resultText ?? "").trim() || end?.resultText || "";
    const moodMoved =
      afterScore != null &&
      (checkinBefore == null || afterScore !== checkinBefore);
    if (moodMoved) {
      next = addHealCheckin(next, item.id, afterScore, null);
    }
    const added = addHealPracticeRun(next, {
      itemId: item.id,
      practiceId: practiceId as HealGuidedPracticeId,
      resultText,
      resultLabel: end?.resultLabel ?? "",
      checkinBefore,
      checkinAfter: moodMoved ? afterScore : checkinBefore,
      messages: historyMsgs(messages),
    });
    next = added.store;
    if (practiceId === "then_and_now" && resultText) {
      next = patchHealItem(next, item.id, {
        thenAndNowText: resultText,
        thenAndNowAt: new Date().toISOString(),
        lastPracticeResult: resultText,
        lastPracticeResultAt: new Date().toISOString(),
      });
    } else if (resultText) {
      next = patchHealItem(next, item.id, {
        lastPracticeResult: resultText,
        lastPracticeResultAt: new Date().toISOString(),
      });
    }
    if (practiceId !== "find_thought") {
      next = clearHealPracticeDraft(next, item.id, practiceId);
    }
    onStore(next);
  }

  if (end) {
    const resultText = editingResult ? resultDraft : end.resultText;
    return (
      <div className={HEAL_PAGE}>
        <p className="text-[11px] font-semibold uppercase tracking-[1.6px] text-muted">
          Done · {title}
        </p>
        <h1 className="mt-2 font-display text-[28px] leading-tight">
          {practiceId === "then_and_now"
            ? item.type === "pattern"
              ? "Here's what you'd tell yourself just before it kicks off:"
              : "Here's what you'd say to yourself back then:"
            : practiceId === "friend"
              ? "Here's what you'd tell them:"
              : "How you see it now"}
        </h1>
        <section className="mt-5 rounded-2xl border border-border bg-card p-5 shadow-[0_2px_10px_rgb(15_27_45_/_0.04)]">
          {editingResult ? (
            <textarea
              value={resultDraft}
              onChange={(e) => setResultDraft(e.target.value)}
              rows={4}
              className="w-full resize-none whitespace-pre-wrap break-words rounded-xl border border-border bg-background px-3 py-2 text-[16px] leading-snug outline-none"
            />
          ) : (
            <p className="font-display text-[18px] italic leading-snug">
              &ldquo;{resultText}&rdquo;
            </p>
          )}
        </section>
        {practiceId !== "find_thought" ? (
          <div className="mt-4">
            <HealFeelBeforeAfter
              before={end.checkinBefore}
              after={afterScore}
              onChange={setAfterScore}
              healType={item.type}
              setupKind={setupKindFromHealType(item.type)}
            />
          </div>
        ) : null}
        <div className="mt-6 flex flex-col gap-2">
          <button
            type="button"
            className={HEAL_PRIMARY}
            onClick={() => {
              const text = editingResult
                ? resultDraft.trim() || end.resultText
                : end.resultText;
              saveEnd(text);
              onClose();
            }}
          >
            Save to item
          </button>
          <button
            type="button"
            className={HEAL_OUTLINE}
            onClick={() => {
              if (editingResult) {
                setEnd({
                  ...end,
                  resultText: resultDraft.trim() || end.resultText,
                });
                setEditingResult(false);
                return;
              }
              setResultDraft(end.resultText);
              setEditingResult(true);
            }}
          >
            {editingResult ? "Done editing" : "Change the wording"}
          </button>
        </div>
      </div>
    );
  }

  return (
    <div
      className="mx-auto flex w-full max-w-6xl flex-col px-4 sm:px-6 lg:flex-row lg:gap-8"
      style={{
        minHeight: "calc(100dvh - var(--app-header-h, 3.5rem))",
        /* Clear fixed composer + tab pill so messages never sit under them. */
        paddingBottom: composerH + dockBottom + 12,
      }}
    >
      <div className="flex min-h-0 min-w-0 flex-1 flex-col">
        {/*
          Stepper in-page (under breadcrumb), not header sub-pill.
          Back = breadcrumb only — Leave practice removed.
        */}
        <div className="shrink-0 pb-2 pt-1 md:pt-2">
          <CreateOneFlowStepper
            step={steps[stepIndex] ? `s${stepIndex}` : "s0"}
            steps={steps.map((label, i) => ({
              id: `s${i}`,
              label,
            }))}
          />
        </div>
        <ChatThread
          messages={messages}
          showTyping={busy}
          textSize="text-[15px]"
          scrollRef={scroller}
          composerContainerRef={composerRef}
          composerPlacement="fixed"
          composerVariant="pill"
          dockBottom={dockBottom}
          fixedComposerPad={false}
          input={input}
          onInputChange={setInput}
          onSend={(text) => void send(text)}
          composerBusy={busy}
          composerPlaceholder="Type, or tap the mic and talk…"
          scrollClassName="min-h-0"
          composerClassName="px-4 sm:px-6"
        />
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

function historyMsgs(
  messages: Msg[],
): Array<{ role: "user" | "assistant"; text: string }> {
  return messages
    .filter((m) => m.text.trim())
    .map((m) => ({ role: m.role, text: m.text }))
    .slice(-40);
}

function thoughtRowsText(item: HealItem): string {
  const t = item.thoughtBehind;
  if (!t) return "";
  return [
    t.broughtUpBy ? `Brought up by: ${t.broughtUpBy}` : "",
    t.whereYouFeelIt ? `Where you feel it: ${t.whereYouFeelIt}` : "",
    t.stopsYouFrom ? `Stops you from: ${t.stopsYouFrom}` : "",
    t.whoYouWereThen ? `Who you were then: ${t.whoYouWereThen}` : "",
    t.whatYouDidntKnow ? `What you didn't know: ${t.whatYouDidntKnow}` : "",
    t.whatYouMiss ? `What you miss: ${t.whatYouMiss}` : "",
    t.whatYouDont ? `What you don't: ${t.whatYouDont}` : "",
    t.whatYouWantToKeep ? `What you'd keep: ${t.whatYouWantToKeep}` : "",
    t.whereBeliefFrom ? `Where the belief comes from: ${t.whereBeliefFrom}` : "",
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
  if (practiceId === "then_and_now") {
    if (stepIndex === 0) {
      return item.type === "pattern"
        ? "Just before it starts, what's usually going on for you?"
        : "Who were you back then? What was going on?";
    }
    if (stepIndex === 1) {
      const who = item.thoughtBehind?.whoYouWereThen?.trim();
      if (item.type === "pattern") {
        return who
          ? `You said just before it starts: “${who}”. What do you most need to remember in that moment?`
          : "What do you most need to remember in that moment?";
      }
      return who
        ? `You said back then: “${who}”. What did you believe at the time, about yourself or what you had to do?`
        : "What did you believe at the time, about yourself or what you had to do?";
    }
    return item.type === "pattern"
      ? "What would you say to yourself just before it kicks off?"
      : "What would you say to that version of you now?";
  }
  if (practiceId === "question_thought" && thought) {
    return `You said it feels like “${thought}”. Does that feel true right now?`;
  }
  if (practiceId === "friend") {
    const label = (item.title || "this").trim();
    const thoughtBit = thought?.trim();
    const step = practiceSteps(practiceId, {
      sensitive: item.sensitive === true,
    })[stepIndex];
    if (item.sensitive || step === "What you'd tell them") {
      return thoughtBit
        ? `If a close friend told you they were carrying “${label}”, and that it felt like “${thoughtBit}”, what would you want them to hear from you?`
        : `If a close friend were carrying “${label}”, what would you want them to hear from you?`;
    }
    if (step === "Read it back") {
      return "Here's what I'm hearing you'd tell them. Does that sound right, or would you change anything?";
    }
    // Their story
    return thoughtBit
      ? `Picture a close friend carrying something like “${label}”, that feeling of “${thoughtBit}”. How would you know they were struggling with it?`
      : `Picture a close friend carrying “${label}”. How would you know they were struggling with it?`;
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
