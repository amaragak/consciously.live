"use client";

import { useEffect, useRef, useState, type FormEvent } from "react";
import { useRouter } from "next/navigation";
import {
  getMedimadeSessionJwt,
  isMedimadeSessionActive,
} from "@/lib/medimade-api";
import { marketingSignInUrl } from "@/lib/app-routes";
import { createMeditationHref } from "@/lib/create-meditation-path";
import { startHomepageOneShotGeneration } from "@/lib/homepage-one-shot-handoff";
import { stashHomeV2OneShotPrompt } from "@/lib/home-v2-oneshot-prompt";

function hasSession(): boolean {
  return isMedimadeSessionActive() && Boolean(getMedimadeSessionJwt());
}

const EXAMPLES = [
  "A quiet morning",
  "Calm before my pitch tomorrow",
  "Letting go of Jamie",
] as const;

/** Length of the `nh2-hero-ex*` crossfade loop in newhome-v2.css. */
const EXAMPLE_LOOP_MS = 9000;

/** The example on screen, read from the running crossfade (midpoints of each fade). */
function visibleExample(el: HTMLElement | null): number {
  const time = el?.getAnimations()[0]?.currentTime;
  if (typeof time !== "number") return 0;
  const progress = (time % EXAMPLE_LOOP_MS) / EXAMPLE_LOOP_MS;
  if (progress < 0.32) return 0;
  if (progress < 0.65) return 1;
  if (progress < 0.98) return 2;
  return 0;
}

export function Nh2HeroPrompt({
  onLineIntent,
}: {
  /** Homepage pre-release: open the waitlist instead of creating a meditation. */
  onLineIntent?: (brief: string) => void;
}) {
  const router = useRouter();
  const firstExampleRef = useRef<HTMLSpanElement>(null);
  const [reduceMotion, setReduceMotion] = useState(false);
  const [prompt, setPrompt] = useState("");
  const [showingExample, setShowingExample] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [phoneLayout, setPhoneLayout] = useState(false);

  useEffect(() => {
    const mq = window.matchMedia("(min-width: 768px)");
    const sync = () => setPhoneLayout(!mq.matches);
    sync();
    mq.addEventListener("change", sync);
    return () => mq.removeEventListener("change", sync);
  }, []);

  useEffect(() => {
    const mq = window.matchMedia("(prefers-reduced-motion: reduce)");
    const sync = () => setReduceMotion(mq.matches);
    sync();
    mq.addEventListener("change", sync);
    return () => mq.removeEventListener("change", sync);
  }, []);

  async function onSubmit(e: FormEvent) {
    e.preventDefault();
    if (onLineIntent) {
      onLineIntent(showingExample ? "" : prompt.trim());
      return;
    }
    const exampleBrief =
      showingExample && phoneLayout
        ? EXAMPLES[reduceMotion ? 0 : visibleExample(firstExampleRef.current)]
        : "";
    const trimmed = prompt.trim() || exampleBrief;
    if (!trimmed || busy) return;
    setBusy(true);
    setError(null);

    const createHref = createMeditationHref({ path: "oneShot" });

    if (!hasSession()) {
      stashHomeV2OneShotPrompt(trimmed);
      router.push(marketingSignInUrl(createHref));
      return;
    }

    try {
      const { libraryHref } = await startHomepageOneShotGeneration({
        prompt: trimmed,
      });
      router.push(libraryHref);
    } catch (err) {
      setBusy(false);
      setError(
        err instanceof Error ? err.message : "Could not create your meditation.",
      );
    }
  }

  const entered = !showingExample && Boolean(prompt.trim());
  const exampleReady = phoneLayout && showingExample;

  return (
    <form onSubmit={(e) => void onSubmit(e)} className="new-home-line">
      <div className="new-home-line-row new-home-prompt-card">
        <div className="new-home-line-field">
          <label className="new-home-line-label" htmlFor="nh2-manifest-prompt">
            What do you want to manifest?
          </label>
          <input
            id="nh2-manifest-prompt"
            type="text"
            value={showingExample ? "" : prompt}
            onFocus={() => {
              if (!showingExample) return;
              setShowingExample(false);
              setPrompt("");
            }}
            onBlur={() => {
              if (prompt.trim()) return;
              setShowingExample(true);
            }}
            onChange={(e) => {
              setShowingExample(false);
              setPrompt(e.target.value);
            }}
            disabled={busy}
            placeholder=""
          />
          {showingExample ? (
            <span className="new-home-line-example" aria-hidden>
              {EXAMPLES.map((example, index) => (
                <span
                  key={example}
                  ref={index === 0 ? firstExampleRef : undefined}
                  className={`nh2-ex nh2-ex-${index}`}
                >
                  {example}
                  <i className="new-home-caret" />
                </span>
              ))}
            </span>
          ) : null}
        </div>
        <button
          type="submit"
          disabled={busy || (!onLineIntent && !entered && !exampleReady)}
          className={`new-home-mist${entered && !busy ? " home-v2-create-meditate-pulse" : ""}`}
        >
          <span>{busy ? "Starting…" : "Create meditation"}</span>
          <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden>
            <path d="M5 12h14M13 6l6 6-6 6" />
          </svg>
        </button>
      </div>
      {error ? (
        <p className="m-0 text-sm text-red-700" role="alert">
          {error}
        </p>
      ) : null}
    </form>
  );
}
