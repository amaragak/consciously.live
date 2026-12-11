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
    const loopMs = data.seconds * 1000;
    const reduceMotion = window.matchMedia("(prefers-reduced-motion: reduce)");
    const desktop = window.matchMedia("(min-width: 1024px)");
    let visible = false;
    let frame = 0;

    const animations = () => row.getAnimations({ subtree: true });

    // The phone is on screen in both layouts, so its loop is the clock.
    const now = () => {
      const loop = phone
        .getAnimations({ subtree: true })
        .find((animation) => animation.effect?.getTiming().duration === loopMs);
      const time = loop?.currentTime;
      return typeof time === "number" ? time % loopMs : 0;
    };

    // Seek after play/pause: setting currentTime settles a pending play or
    // pause at that time, instead of whenever the next frame lands.
    const sync = (time?: number) => {
      const play = visible && !reduceMotion.matches;
      for (const animation of animations()) {
        if (play) animation.play();
        else animation.pause();
        if (time !== undefined) animation.currentTime = time;
      }
    };

    // Swapping layouts shows elements whose animations start again at 0.
    const resync = () => {
      cancelAnimationFrame(frame);
      frame = requestAnimationFrame(() => sync(now()));
    };

    const onMotionChange = () => sync();

    controls.current = { jump: (start) => sync(start * loopMs) };

    // Right after hydration the browser can report no animations yet, so the
    // reset to the first frame waits for the observer's first callback.
    let started = false;
    const observer = new IntersectionObserver(([entry]) => {
      visible = Boolean(entry?.isIntersecting);
      sync(started ? undefined : 0);
      started = true;
    });
    observer.observe(row);
    desktop.addEventListener("change", resync);
    reduceMotion.addEventListener("change", onMotionChange);

    return () => {
      cancelAnimationFrame(frame);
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
                        style={{ animationName: `nh2-${ns}-${progress}${index + 1}s` }}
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
