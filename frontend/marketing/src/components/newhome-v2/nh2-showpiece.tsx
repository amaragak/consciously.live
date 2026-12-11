"use client";

import { useEffect, useRef, type ReactNode } from "react";
import type { Nh2ShowpieceData } from "./showpieces-data";

type Controls = { jump: (start: number) => void };

function StepTitle({ title, note }: { title: string; note?: string }) {
  return (
    <>
      {title}
      {note ? (
        <>
          {" "}
          <span className="nh2-sp-note">{note}</span>
        </>
      ) : null}
    </>
  );
}

function durationMs(animation: Animation): number | null {
  const raw = animation.effect?.getTiming().duration;
  if (typeof raw === "number" && Number.isFinite(raw) && raw > 0) return raw;
  return null;
}

/**
 * One showpiece band. Every CSS animation inside (phone, art, tabs, story
 * bars) runs on the same loop, so the whole band is driven as one timeline:
 * reset on mount, paused while offscreen, and seeked together when a step is
 * picked or the layout swaps tabs for the story card.
 */
export function Nh2Showpiece({
  data,
  children,
}: {
  data: Nh2ShowpieceData;
  children: ReactNode;
}) {
  const rowRef = useRef<HTMLDivElement>(null);
  const controls = useRef<Controls | null>(null);
  const { ns, tab, progress, steps } = data;

  useEffect(() => {
    const row = rowRef.current;
    const phone = row?.querySelector<HTMLElement>(".nh2-sp-phone");
    if (!row || !phone) return;
    // Keep ms integer — CSS 12.8s / 14.4s / 28.8s must match getTiming().duration.
    const loopMs = Math.round(data.seconds * 1000);
    const reduceMotion = window.matchMedia("(prefers-reduced-motion: reduce)");
    const desktop = window.matchMedia("(min-width: 1024px)");
    let visible = false;
    let frame = 0;
    let keepAlive: number | null = null;

    const isBandLoop = (animation: Animation) => {
      const ms = durationMs(animation);
      // Only the shared showpiece loop (not caret blinks / wave bars).
      return ms != null && Math.abs(ms - loopMs) < 1.5;
    };

    const loopAnimations = () =>
      row.getAnimations({ subtree: true }).filter(isBandLoop);

    const now = () => {
      const clock =
        phone
          .getAnimations({ subtree: true })
          .find(isBandLoop) ?? loopAnimations()[0];
      const time = clock?.currentTime;
      if (typeof time !== "number" || !Number.isFinite(time)) return 0;
      const wrapped = time % loopMs;
      return wrapped < 0 ? wrapped + loopMs : wrapped;
    };

    /**
     * Pause → set the same currentTime on every band loop → play with one
     * shared startTime. play()-then-set in a loop used to leave tabs and the
     * phone a frame or two apart, so the progress bars drifted from the UI.
     */
    const sync = (time?: number) => {
      const play = visible && !reduceMotion.matches;
      const list = loopAnimations();
      if (list.length === 0) return false;

      const target = time === undefined ? now() : time;
      for (const animation of list) {
        try {
          animation.pause();
          animation.currentTime = target;
        } catch {
          /* ignore finished / replaced */
        }
      }

      if (!play) return true;

      const timelineNow =
        typeof document.timeline?.currentTime === "number"
          ? document.timeline.currentTime
          : performance.now();
      const startTime = timelineNow - target;
      for (const animation of list) {
        try {
          animation.startTime = startTime;
          animation.play();
        } catch {
          try {
            animation.currentTime = target;
            animation.play();
          } catch {
            /* ignore */
          }
        }
      }
      return true;
    };

    const syncWhenReady = (time = 0, tries = 0) => {
      cancelAnimationFrame(frame);
      if (sync(time)) return;
      if (tries > 120) return;
      frame = requestAnimationFrame(() => syncWhenReady(time, tries + 1));
    };

    const resync = () => {
      cancelAnimationFrame(frame);
      frame = requestAnimationFrame(() => syncWhenReady(now()));
    };

    const onMotionChange = () => {
      if (reduceMotion.matches) sync(now());
      else syncWhenReady(now());
    };

    controls.current = {
      jump: (start) => {
        syncWhenReady(start * loopMs);
      },
    };

    // Right after hydration the browser can report no animations yet, so the
    // reset to the first frame waits until the loop animations exist.
    let started = false;
    const observer = new IntersectionObserver(([entry]) => {
      visible = Boolean(entry?.isIntersecting);
      if (!started) {
        started = true;
        syncWhenReady(0);
      } else if (visible) {
        syncWhenReady(now());
      } else {
        sync(now());
      }
    });
    observer.observe(row);
    desktop.addEventListener("change", resync);
    reduceMotion.addEventListener("change", onMotionChange);

    // Re-lock every few seconds while on screen — display toggles / late
    // paints can restart one loop without the others.
    keepAlive = window.setInterval(() => {
      if (!visible || reduceMotion.matches) return;
      sync(now());
    }, 4000);

    return () => {
      cancelAnimationFrame(frame);
      if (keepAlive != null) window.clearInterval(keepAlive);
      observer.disconnect();
      desktop.removeEventListener("change", resync);
      reduceMotion.removeEventListener("change", onMotionChange);
      controls.current = null;
    };
  }, [data.seconds]);

  const jump = (start: number) => controls.current?.jump(start);

  return (
    <section
      id={data.id}
      className={`nh2-sp nh2-sp--${ns} nh2-band ${data.dark ? "nh2-dark nh2-pzn" : "nh2-cream"}`}
    >
      <div className="nh2-wrap nh2-stack">
        <div className="nh2-head">
          <p className="nh2-eyebrow">{data.eyebrow}</p>
          <h2 className="nh2-h2">{data.title}</h2>
          <p className="nh2-intro">{data.intro}</p>
        </div>
        <div ref={rowRef} className="nh2-sp-row">
          <div className="nh2-sp-tabs">
            {steps.map((step, index) => (
              <button
                key={step.title}
                type="button"
                className="nh2-sp-tab nh2-loop"
                style={{
                  animationName: `nh2-${ns}-${tab}${index + 1}`,
                  opacity: index === 0 ? 1 : 0.42,
                }}
                onClick={() => jump(step.start)}
              >
                <span className="nh2-sp-tab-row">
                  <span className="nh2-sp-tab-num">{index + 1}</span>
                  <span className="nh2-sp-tab-text">
                    <span className="nh2-sp-tab-title">
                      <StepTitle title={step.title} note={step.note} />
                    </span>
                    <span className="nh2-sp-tab-line">{step.line}</span>
                  </span>
                </span>
                <span className="nh2-sp-tab-track">
                  <span
                    className="nh2-sp-tab-fill nh2-loop"
                    style={{ animationName: `nh2-${ns}-${progress}${index + 1}` }}
                  />
                </span>
              </button>
            ))}
          </div>
          <div className={`nh2-sp-panel nh2-sp-panel--${ns}`}>
            {children}
            <div className="nh2-sp-glass">
              <div className="nh2-sp-bars">
                {steps.map((step, index) => (
                  <button
                    key={step.title}
                    type="button"
                    className="nh2-sp-bar"
                    aria-label={`Step ${index + 1}: ${step.title}`}
                    onClick={() => jump(step.start)}
                  >
                    <span className="nh2-sp-bar-track">
                      <span
                        className="nh2-sp-bar-fill nh2-loop"
                        style={{
                          animationName: `nh2-${ns}-${progress}${index + 1}s`,
                        }}
                      />
                    </span>
                  </button>
                ))}
              </div>
              <div className="nh2-sp-caps">
                {steps.map((step, index) => (
                  <div
                    key={step.title}
                    className="nh2-sp-cap nh2-loop"
                    style={{
                      animationName: `nh2-${ns}-${tab}${index + 1}c`,
                      opacity: index === 0 ? 1 : 0,
                    }}
                  >
                    <span className="nh2-sp-cap-step">
                      STEP {index + 1} OF {steps.length}
                    </span>
                    <span className="nh2-sp-cap-title">
                      <StepTitle title={step.title} note={step.note} />
                    </span>
                    <span className="nh2-sp-cap-line">{step.line}</span>
                  </div>
                ))}
              </div>
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}
