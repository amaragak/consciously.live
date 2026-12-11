"use client";

import { ChevronDown } from "lucide-react";
import { useEffect, useState, useSyncExternalStore } from "react";
import { createPortal } from "react-dom";
import { pageScroller } from "@/components/new-home/new-home-scroll";

/** Distance from the scrollport top to the bottom of the sticky header. */
function headerClearance(scroller: HTMLElement): number {
  const header = document.querySelector(".new-home-nav-bar");
  if (!(header instanceof HTMLElement)) return 60;
  return Math.max(0, header.getBoundingClientRect().bottom - scroller.getBoundingClientRect().top);
}

/** Scroll the next strip's top edge to just under the header. */
function scrollToNextStrip() {
  const scroller = pageScroller();
  const strips = Array.from(document.querySelectorAll(".nh2 > section")).filter(
    (el): el is HTMLElement => el instanceof HTMLElement,
  );
  if (!strips.length) return;
  const line = scroller.getBoundingClientRect().top + headerClearance(scroller);
  // A strip whose top is only just below the header counts as the current one,
  // so one click always moves on.
  const next = strips.find((el) => el.getBoundingClientRect().top > line + 72);
  const reduce = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  const top = next
    ? next.getBoundingClientRect().top - scroller.getBoundingClientRect().top + scroller.scrollTop - headerClearance(scroller)
    : scroller.scrollHeight;
  scroller.scrollTo({ top: Math.max(0, top), behavior: reduce ? "auto" : "smooth" });
}

const noSubscribe = () => () => {};

/** Same floating down-chevron as the previous homepage. Hidden at the bottom. */
export function Nh2ScrollCue() {
  const [atBottom, setAtBottom] = useState(false);
  const mounted = useSyncExternalStore(noSubscribe, () => true, () => false);

  useEffect(() => {
    const scroller = pageScroller();
    const sync = () => {
      const remaining = scroller.scrollHeight - scroller.scrollTop - scroller.clientHeight;
      setAtBottom(remaining < 28);
    };
    const first = requestAnimationFrame(sync);
    scroller.addEventListener("scroll", sync, { passive: true });
    window.addEventListener("resize", sync);
    return () => {
      cancelAnimationFrame(first);
      scroller.removeEventListener("scroll", sync);
      window.removeEventListener("resize", sync);
    };
  }, []);

  const cue = (
    <a
      href="#"
      className={`new-home-next${atBottom ? " is-gone" : ""}`}
      aria-label="Next section"
      aria-hidden={atBottom}
      tabIndex={atBottom ? -1 : 0}
      onClick={(event) => {
        event.preventDefault();
        scrollToNextStrip();
      }}
    >
      <ChevronDown aria-hidden width={18} height={18} strokeWidth={1.8} />
    </a>
  );

  // Fixed inside the scrolling main is clipped in Safari; anchor it to the viewport.
  if (mounted) return createPortal(cue, document.body);
  return cue;
}
