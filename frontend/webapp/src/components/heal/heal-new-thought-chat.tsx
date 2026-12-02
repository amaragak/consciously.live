/**
 * First-visit / New Heal intake: find-the-thought chat that creates the item
 * on confirm (consciously-heal-first-visit).
 */

import { useEffect, useRef, useState } from "react";
import { StreamingChatComposer } from "@/components/streaming-chat-composer";
import {
  HEAL_OUTLINE,
  HEAL_PRIMARY,
} from "@/components/heal/heal-bits";
import { healPracticeChat } from "@/lib/heal-ai";
import {
  healJournalContext,
  listOpenHealJournalThemes,
} from "@/lib/heal-deeper";
import {
  createHealItem,
  loadHealStore,
  saveHealStore,
  setHealThoughtBehind,
  type HealItem,
} from "@/lib/heal-store";
import { healItemHref } from "@/lib/entity-href";
import { useRouter } from "@/lib/spa-nav";

type Msg = { role: "user" | "assistant"; text: string };

const STATIC_CHIPS = ["A break-up", "A loss", "Self-doubt", "A regret"] as const;

const STEPS = [
  "The thought",
  "What brings it up",
  "Where you feel it",
  "What it stops",
  "Confirm",
] as const;

type Draft = {
  thought: string;
  broughtUpBy: string;
  whereYouFeelIt: string;
  stopsYouFrom: string;
};

export function HealNewThoughtChat({
  seedText = "",
  journalThemeKey = null,
  onClose,
  onCreated,
}: {
  seedText?: string;
  journalThemeKey?: string | null;
  onClose: () => void;
  onCreated: () => void;
}) {
  const router = useRouter();
  const [stepIndex, setStepIndex] = useState(0);
  const [messages, setMessages] = useState<Msg[]>([]);
  const [input, setInput] = useState("");
  const [busy, setBusy] = useState(false);
  const [draft, setDraft] = useState<Draft | null>(null);
  const [done, setDone] = useState(false);
  const seeded = useRef(false);
  const scroller = useRef<HTMLDivElement>(null);
  const themeChips = listOpenHealJournalThemes().slice(0, 2);
  const chips = [
    ...STATIC_CHIPS.map((label) => ({ label, themeKey: null as string | null })),
    ...themeChips.map((t) => ({ label: t.name, themeKey: t.key })),
  ];
  const [themeKey, setThemeKey] = useState<string | null>(journalThemeKey);
  const provisionalTitle =
    messages.find((m) => m.role === "user")?.text.trim().slice(0, 80) || "New";

  useEffect(() => {
    scroller.current?.scrollTo({ top: scroller.current.scrollHeight });
  }, [messages, busy, done]);

  useEffect(() => {
    if (seeded.current) return;
    const seed = seedText.trim();
    if (!seed) return;
    seeded.current = true;
    void send(seed);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  async function openStep(index: number, history: Msg[], title: string) {
    setBusy(true);
    const result = await healPracticeChat({
      type: "other",
      title,
      practiceId: "find_thought",
      stepIndex: index,
      stepLabel: STEPS[index] ?? "",
      stepCount: STEPS.length,
      thought: "",
      thoughtRows: "",
      journal: healJournalContext({
        id: "new",
        journalThemeKey: themeKey,
      } as HealItem),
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
          text:
            index === 0
              ? "What's the thought that keeps coming back? Write it how it sounds in your head."
              : "What brings that thought up?",
        },
      ]);
    }
  }

  async function send(text: string, chipTheme: string | null = null) {
    const trimmed = text.trim();
    if (!trimmed || busy || done) return;
    if (chipTheme) setThemeKey(chipTheme);

    const history = [...messages, { role: "user" as const, text: trimmed }];
    setMessages(history);
    setInput("");

    const title = history.find((m) => m.role === "user")?.text.slice(0, 80) || "New";

    // First user message: ask the first guided question (no empty opening).
    if (messages.length === 0) {
      setStepIndex(0);
      await openStep(0, history, title);
      return;
    }

    setBusy(true);
    const result = await healPracticeChat({
      type: "other",
      title,
      practiceId: "find_thought",
      stepIndex,
      stepLabel: STEPS[stepIndex] ?? "",
      stepCount: STEPS.length,
      thought: "",
      thoughtRows: "",
      journal: healJournalContext({
        id: "new",
        journalThemeKey: chipTheme ?? themeKey,
      } as HealItem),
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

    const nextMessages = [
      ...history,
      { role: "assistant" as const, text: result.reply },
    ];
    let nextStep = stepIndex;
    if (result.advance && stepIndex < STEPS.length - 1) {
      nextStep = stepIndex + 1;
      setStepIndex(nextStep);
    }

    if (result.done || (result.advance && stepIndex >= STEPS.length - 1)) {
      const parsed = parseFindThought(
        nextMessages,
        result.resultText || trimmed,
      );
      setDraft(parsed);
      setMessages(nextMessages);
      setDone(true);
      return;
    }

    setMessages(nextMessages);
    if (result.advance && nextStep !== stepIndex) {
      await openStep(nextStep, nextMessages, title);
    }
  }

  function saveItem() {
    const parsed =
      draft ?? parseFindThought(messages, provisionalTitle);
    const title =
      parsed.thought.trim().slice(0, 80) ||
      provisionalTitle ||
      "Something I'm carrying";
    let next = createHealItem(loadHealStore(), {
      type: "other",
      title,
      since: null,
      aboutText: messages
        .filter((m) => m.role === "user")
        .map((m) => m.text)
        .join("\n\n")
        .slice(0, 2000),
      photoDataUrl: null,
      journalThemeKey: themeKey,
    });
    const item = next.items[0];
    if (!item) return;
    next = setHealThoughtBehind(next, item.id, parsed);
    saveHealStore(next);
    onCreated();
    router.push(healItemHref(item));
  }

  const empty = messages.length === 0 && !busy;

  return (
    <div className="mx-auto flex min-h-[calc(100dvh-7rem)] w-full max-w-6xl flex-col px-4 sm:px-6 lg:flex-row lg:gap-8">
      <div className="flex min-w-0 flex-1 flex-col">
        <div className="flex items-center gap-2 pt-4 text-[13px]">
          <button
            type="button"
            className="cursor-pointer font-semibold text-muted hover:text-foreground"
            onClick={onClose}
          >
            Heal
          </button>
          <span className="text-muted" aria-hidden>
            ›
          </span>
          <span className="font-semibold text-foreground">New</span>
        </div>

        {done && draft ? (
          <div className="mt-6 max-w-lg">
            <p className="text-[11px] font-semibold uppercase tracking-[1.6px] text-muted">
              Done · Find the thought behind it
            </p>
            <h1 className="mt-2 font-display text-[28px] leading-tight">
              How you see it now
            </h1>
            <section className="mt-5 rounded-2xl border border-border bg-card p-5 shadow-[0_2px_10px_rgb(15_27_45_/_0.04)]">
              <p className="font-display text-[18px] italic leading-snug">
                &ldquo;{draft.thought}&rdquo;
              </p>
              <p className="mt-3 text-[13px] text-muted">
                Confirm to create this Heal item and keep the thought on its
                card.
              </p>
            </section>
            <div className="mt-6 flex flex-col gap-2 sm:flex-row">
              <button type="button" className={HEAL_PRIMARY} onClick={saveItem}>
                Save
              </button>
              <button type="button" className={HEAL_OUTLINE} onClick={onClose}>
                Cancel
              </button>
            </div>
          </div>
        ) : (
          <>
            {!empty ? (
              <div className="pt-3">
                <p className="text-[12px] font-semibold text-muted">
                  Find the thought behind it · step {stepIndex + 1} of{" "}
                  {STEPS.length}
                </p>
                <div className="mt-2 h-1.5 overflow-hidden rounded-full bg-border">
                  <div
                    className="h-full rounded-full bg-heal-accent transition-[width]"
                    style={{
                      width: `${((stepIndex + 1) / STEPS.length) * 100}%`,
                    }}
                  />
                </div>
              </div>
            ) : null}

            <div
              ref={scroller}
              className="mt-4 flex flex-1 flex-col overflow-y-auto pb-4"
            >
              {empty ? (
                <div className="flex flex-1 flex-col items-center justify-center px-2 text-center">
                  <h1 className="font-display text-[28px] leading-tight tracking-[-0.02em] text-foreground sm:text-[32px]">
                    What&apos;s weighing on you?
                  </h1>
                  <p className="mt-3 max-w-md text-[15px] leading-relaxed text-muted">
                    Say it however it comes out, in as much detail as you like. A
                    few questions will follow to find the thought behind it.
                  </p>
                  <div className="mt-5 flex max-w-lg flex-wrap justify-center gap-2">
                    {chips.map((chip) => (
                      <button
                        key={chip.label}
                        type="button"
                        disabled={busy}
                        onClick={() => void send(chip.label, chip.themeKey)}
                        className="cursor-pointer rounded-full border border-border bg-card px-3.5 py-2 text-[13px] font-medium text-foreground transition-colors hover:bg-surface-2 disabled:opacity-50"
                      >
                        {chip.label}
                      </button>
                    ))}
                  </div>
                </div>
              ) : (
                <div className="space-y-3">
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
              )}
            </div>

            <div className="sticky bottom-0 pb-[calc(12px+env(safe-area-inset-bottom,0px))] pt-2">
              <StreamingChatComposer
                value={input}
                onChange={setInput}
                onSend={send}
                busy={busy}
                placeholder="Type or talk…"
              />
              <button
                type="button"
                className="mt-2 cursor-pointer text-[13px] font-semibold text-muted"
                onClick={onClose}
              >
                Back to Heal
              </button>
            </div>
          </>
        )}
      </div>

      <aside className="hidden w-72 shrink-0 border-l border-border py-6 pl-6 lg:block">
        <p className="text-[11px] font-semibold uppercase tracking-[1.2px] text-muted">
          Find the thought · {STEPS.length} steps
        </p>
        <ol className="mt-3 space-y-2">
          {STEPS.map((label, i) => {
            const isDone = !empty && i < stepIndex;
            const current = !empty && i === stepIndex && !done;
            return (
              <li key={label} className="flex items-start gap-2 text-sm">
                <span
                  className={`mt-0.5 grid size-6 shrink-0 place-items-center rounded-full text-[11px] font-semibold ${
                    isDone
                      ? "bg-heal-accent text-white"
                      : current
                        ? "bg-[#C8A46A] text-[#1E232E]"
                        : "bg-border text-muted"
                  }`}
                >
                  {isDone ? "✓" : i + 1}
                </span>
                <span
                  className={
                    current ? "font-semibold text-foreground" : "text-muted"
                  }
                >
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

function parseFindThought(messages: Msg[], fallbackThought: string): Draft {
  const userLines = messages
    .filter((m) => m.role === "user")
    .map((m) => m.text.trim());
  return {
    thought: userLines[0] || fallbackThought,
    broughtUpBy: userLines[1] || "",
    whereYouFeelIt: userLines[2] || "",
    stopsYouFrom: userLines[3] || "",
  };
}
