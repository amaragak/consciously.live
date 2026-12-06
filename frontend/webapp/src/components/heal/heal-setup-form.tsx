/**
 * Fill it in yourself — structured Heal setup form
 * (consciously-heal-setup-choice-form + form-dictation).
 */

import { Plus, X } from "lucide-react";
import { useCallback, useEffect, useRef, useState } from "react";
import { HEAL_PRIMARY } from "@/components/heal/heal-bits";
import {
  HealDictationField,
  type HealDictationFieldId,
} from "@/components/heal/heal-dictation-field";
import { useStoryChatDictation } from "@/hooks/use-story-chat-dictation";

export type HealSetupFormAnswers = {
  whatHappened: string;
  thought: string;
  whenChip: "this_year" | "few_years" | "longer" | null;
  feelings: string[];
  places: string[];
  sensitiveChip: "no" | "yes" | "unsure";
};

const WHEN_CHIPS: Array<{
  id: NonNullable<HealSetupFormAnswers["whenChip"]>;
  label: string;
}> = [
  { id: "this_year", label: "This year" },
  { id: "few_years", label: "A few years ago" },
  { id: "longer", label: "Longer ago" },
];

const SENSITIVE_CHIPS: Array<{
  id: HealSetupFormAnswers["sensitiveChip"];
  label: string;
}> = [
  { id: "no", label: "No" },
  { id: "yes", label: "Yes" },
  { id: "unsure", label: "Not sure" },
];

function ChipSelect<T extends string>({
  value,
  options,
  onChange,
  disabled,
}: {
  value: T | null;
  options: Array<{ id: T; label: string }>;
  onChange: (next: T) => void;
  disabled?: boolean;
}) {
  return (
    <div className="mt-2 flex flex-wrap gap-2">
      {options.map((opt) => {
        const on = value === opt.id;
        return (
          <button
            key={opt.id}
            type="button"
            disabled={disabled}
            onClick={() => onChange(opt.id)}
            className={`cursor-pointer rounded-full border px-3.5 py-1.5 text-[14px] font-medium disabled:opacity-50 ${
              on
                ? "border-[#C8A46A] bg-[rgb(200_164_106_/_0.14)] text-foreground"
                : "border-border bg-card text-muted"
            }`}
          >
            {opt.label}
          </button>
        );
      })}
    </div>
  );
}

export function HealSetupForm({
  busy,
  onCreate,
}: {
  busy?: boolean;
  onCreate: (answers: HealSetupFormAnswers) => void | Promise<void>;
}) {
  const [whatHappened, setWhatHappened] = useState("");
  const [thought, setThought] = useState("");
  const [whenChip, setWhenChip] =
    useState<HealSetupFormAnswers["whenChip"]>(null);
  const [feelings, setFeelings] = useState<string[]>([""]);
  const [places, setPlaces] = useState<string[]>([""]);
  const [sensitiveChip, setSensitiveChip] =
    useState<HealSetupFormAnswers["sensitiveChip"]>("no");

  const dict = useStoryChatDictation();
  const [activeFieldId, setActiveFieldId] =
    useState<HealDictationFieldId | null>(null);
  const valuesRef = useRef({
    whatHappened: "",
    thought: "",
    places: [""] as string[],
  });
  valuesRef.current = { whatHappened, thought, places };
  const activeFieldIdRef = useRef<HealDictationFieldId | null>(null);
  activeFieldIdRef.current = activeFieldId;

  const applyStoppedText = useCallback(
    (fieldId: HealDictationFieldId, text: string) => {
      if (fieldId === "whatHappened") setWhatHappened(text);
      else if (fieldId === "thought") setThought(text);
      else if (fieldId.startsWith("place:")) {
        const i = Number(fieldId.slice("place:".length));
        if (!Number.isFinite(i)) return;
        setPlaces((prev) => {
          const next = [...prev];
          if (i >= 0 && i < next.length) next[i] = text;
          return next;
        });
      }
    },
    [],
  );

  // Clear active field after silence auto-stop / finish.
  // Always reset wasLive when idle — if activeFieldId was already cleared
  // while wasLive stayed true, the next mic tap would clear the new field
  // before recording started (no strip, no streaming words).
  const wasLiveRef = useRef(false);
  const startingRef = useRef(false);
  useEffect(() => {
    if (startingRef.current) return;
    const live = dict.recording || dict.busy;
    if (live) {
      wasLiveRef.current = true;
      return;
    }
    if (!wasLiveRef.current) return;
    wasLiveRef.current = false;
    const id = activeFieldIdRef.current;
    if (id) {
      applyStoppedText(id, dict.liveText);
      setActiveFieldId(null);
    }
  }, [applyStoppedText, dict.busy, dict.liveText, dict.recording]);

  const stopActive = useCallback(async () => {
    const id = activeFieldIdRef.current;
    if (!id) return;
    if (!dict.recording && !dict.busy) {
      setActiveFieldId(null);
      return;
    }
    const text = await dict.stop();
    applyStoppedText(id, text);
    wasLiveRef.current = false;
    setActiveFieldId(null);
  }, [applyStoppedText, dict]);

  const startField = useCallback(
    async (fieldId: HealDictationFieldId) => {
      if (busy || dict.busy || startingRef.current) return;
      if (dict.recording && activeFieldIdRef.current && activeFieldIdRef.current !== fieldId) {
        const text = await dict.stop();
        applyStoppedText(activeFieldIdRef.current, text);
        wasLiveRef.current = false;
      } else if (dict.recording && activeFieldIdRef.current === fieldId) {
        const text = await dict.stop();
        applyStoppedText(fieldId, text);
        wasLiveRef.current = false;
        setActiveFieldId(null);
        return;
      }
      let base = "";
      if (fieldId === "whatHappened") base = valuesRef.current.whatHappened;
      else if (fieldId === "thought") base = valuesRef.current.thought;
      else if (fieldId.startsWith("place:")) {
        const i = Number(fieldId.slice("place:".length));
        base = valuesRef.current.places[i] ?? "";
      }
      // Prevent idle-clear effect from wiping this field while start() awaits mic.
      startingRef.current = true;
      wasLiveRef.current = false;
      setActiveFieldId(fieldId);
      try {
        await dict.start(base);
      } finally {
        startingRef.current = false;
        // So silence / finish still clears even if start's setRecording hasn't painted yet.
        wasLiveRef.current = true;
      }
    },
    [applyStoppedText, busy, dict],
  );

  const sensitive = sensitiveChip === "yes";
  const feelingRows = feelings.map((f) => f.trim()).filter(Boolean);
  const canCreate =
    whatHappened.trim().length > 0 &&
    thought.trim().length > 0 &&
    feelingRows.length > 0 &&
    !busy;

  return (
    <div className="mx-auto flex w-full max-w-3xl flex-col px-4 pb-28 pt-2 sm:px-6">
      {/* Was: "Fill it in yourself" (setup-choice-form). */}
      <h1 className="font-display text-[26px] leading-tight text-foreground lg:text-[30px]">
        New Heal item
      </h1>
      <p className="mt-2 text-[15px] leading-snug text-muted">
        A regret, a loss or a hurt from your past that still bothers you. Answer
        these questions and we&apos;ll set up a page to work through it.
      </p>

      <section className="mt-5 rounded-2xl border border-border bg-card p-4 shadow-[0_2px_10px_rgb(15_27_45_/_0.04)] sm:p-5">
        <div>
          <p className="text-[15px] font-semibold text-foreground">
            What happened?
          </p>
          {/* Was: "The facts, in a few sentences." */}
          <p className="mt-0.5 text-[13px] text-muted">
            Tell it like you&apos;d tell a friend.
          </p>
          {/* Was: DictationMicButton inset (consciously-heal-form-dictation). */}
          <HealDictationField
            fieldId="whatHappened"
            value={whatHappened}
            onChange={setWhatHappened}
            rows={4}
            disabled={busy}
            placeholder="e.g. I went through a break-up."
            dict={dict}
            activeFieldId={activeFieldId}
            onStart={startField}
            onStop={stopActive}
          />
        </div>
        <div className="mt-5">
          {/* Was: "What do you tell yourself about it?" + help line
              "The thought that comes back, in your own words."
              Still saves to the thought / "What you tell yourself about it" field. */}
          <p className="text-[15px] font-semibold text-foreground">
            When you think about it now, what goes through your head?
          </p>
          <HealDictationField
            fieldId="thought"
            value={thought}
            onChange={setThought}
            rows={3}
            disabled={busy}
            placeholder="e.g. I'll never find someone like them again."
            dict={dict}
            activeFieldId={activeFieldId}
            onStart={startField}
            onStop={stopActive}
          />
        </div>
        <div className="mt-5">
          {/* Was: "When was it?" */}
          <p className="text-[15px] font-semibold text-foreground">
            When did it happen?
          </p>
          <ChipSelect
            value={whenChip}
            options={WHEN_CHIPS}
            onChange={setWhenChip}
            disabled={busy}
          />
        </div>
      </section>

      <section className="mt-4 rounded-2xl border border-border bg-card p-4 shadow-[0_2px_10px_rgb(15_27_45_/_0.04)] sm:p-5">
        <div>
          <p className="text-[15px] font-semibold text-foreground">
            {sensitive ? "What have you lost?" : "What feelings did you lose?"}
          </p>
          <p className="mt-0.5 text-[13px] text-muted">
            {sensitive
              ? "Name what you’ve lost, each on its own."
              : "The good feelings you want back, each on its own."}
          </p>
          <ul className="mt-3 space-y-2">
            {feelings.map((feeling, i) => (
              <li key={i} className="flex items-center gap-2">
                <input
                  value={feeling}
                  onChange={(e) => {
                    const next = [...feelings];
                    next[i] = e.target.value;
                    setFeelings(next);
                  }}
                  disabled={busy}
                  placeholder="e.g. Feeling at home"
                  className="min-w-0 flex-1 rounded-full border border-border bg-background px-3.5 py-2 text-[15px] outline-none disabled:opacity-60"
                />
                {feelings.length > 1 ? (
                  <button
                    type="button"
                    aria-label="Remove feeling"
                    disabled={busy}
                    onClick={() =>
                      setFeelings(feelings.filter((_, j) => j !== i))
                    }
                    className="grid size-9 shrink-0 place-items-center rounded-full border border-border text-muted disabled:opacity-50"
                  >
                    <X className="size-3.5" strokeWidth={2.25} />
                  </button>
                ) : null}
              </li>
            ))}
          </ul>
          <button
            type="button"
            disabled={busy}
            onClick={() => setFeelings([...feelings, ""])}
            className="mt-2 inline-flex cursor-pointer items-center gap-1.5 text-[14px] font-semibold text-accent-strong disabled:opacity-50"
          >
            <Plus className="size-4" strokeWidth={2.25} />
            Add a feeling
          </button>
        </div>

        {!sensitive ? (
          <div className="mt-5">
            {/* Was: "Where do you still find them? (optional)" +
                "Things already in your life that give you any of these feelings." */}
            <p className="text-[15px] font-semibold text-foreground">
              What already gives you these feelings?{" "}
              <span className="font-medium text-muted">(optional)</span>
            </p>
            <ul className="mt-3 space-y-2">
              {places.map((place, i) => (
                <li key={i}>
                  <HealDictationField
                    fieldId={`place:${i}`}
                    value={place}
                    onChange={(v) => {
                      const next = [...places];
                      next[i] = v;
                      setPlaces(next);
                    }}
                    rows={2}
                    disabled={busy}
                    // Was: "e.g. making music at home, meditating"
                    // Then: "e.g. walks with the dog, cooking for friends"
                    placeholder={
                      i === 0 ? "e.g. time with friends, the gym" : undefined
                    }
                    dict={dict}
                    activeFieldId={activeFieldId}
                    onStart={startField}
                    onStop={stopActive}
                  />
                </li>
              ))}
            </ul>
            <button
              type="button"
              disabled={busy}
              onClick={() => setPlaces([...places, ""])}
              className="mt-2 inline-flex cursor-pointer items-center gap-1.5 text-[14px] font-semibold text-accent-strong disabled:opacity-50"
            >
              <Plus className="size-4" strokeWidth={2.25} />
              Add another
            </button>
          </div>
        ) : null}

        <div className="mt-5">
          <p className="text-[15px] font-semibold text-foreground">
            Is it about a death or serious harm?
          </p>
          <p className="mt-0.5 text-[13px] text-muted">
            Sensitive items get a gentler page.
          </p>
          <ChipSelect
            value={sensitiveChip}
            options={SENSITIVE_CHIPS}
            onChange={setSensitiveChip}
            disabled={busy}
          />
        </div>
      </section>

      <button
        type="button"
        disabled={!canCreate}
        onClick={() =>
          void onCreate({
            whatHappened: whatHappened.trim(),
            thought: thought.trim(),
            whenChip,
            feelings: feelingRows,
            places: places.map((p) => p.trim()).filter(Boolean),
            sensitiveChip,
          })
        }
        className={`${HEAL_PRIMARY} mt-5 h-12 w-full text-[15px] disabled:opacity-40`}
      >
        {busy ? "Working it out…" : "Create"}
      </button>
    </div>
  );
}
