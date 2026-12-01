/**
 * Chat stick-to-bottom.
 * - Open: always bottom.
 * - New content: bottom if pinned (user hasn't scrolled up).
 * - User send / jump: force pin + bottom.
 */

import {
  useCallback,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  type RefObject,
} from "react";

const NEAR_BOTTOM_PX = 80;
const SUPPRESS_UNPIN_MS = 700;

function appScrollRoot(): HTMLElement | null {
  if (typeof document === "undefined") return null;
  return document.querySelector<HTMLElement>("[data-app-scroll-root]");
}

function findOverflowParent(start: HTMLElement | null): HTMLElement | null {
  let node: HTMLElement | null = start;
  while (node) {
    const { overflowY } = window.getComputedStyle(node);
    if (
      (overflowY === "auto" || overflowY === "scroll" || overflowY === "overlay") &&
      node.scrollHeight > node.clientHeight + 4
    ) {
      return node;
    }
    node = node.parentElement;
  }
  return null;
}

function pickScroller(thread: HTMLElement | null): HTMLElement | null {
  const root = appScrollRoot();
  if (root && root.scrollHeight > root.clientHeight + 4) return root;
  if (thread && thread.scrollHeight > thread.clientHeight + 4) return thread;
  return findOverflowParent(thread) ?? root ?? thread;
}

export function useChatStickToBottom(
  threadRef: RefObject<HTMLElement | null>,
  deps: unknown[],
): {
  showNew: boolean;
  onScroll: () => void;
  /** Force pin + scroll (open, user send, tap New). */
  jumpToLatest: () => void;
  bottomSentinelRef: RefObject<HTMLDivElement | null>;
} {
  const pinnedRef = useRef(true);
  const suppressUntil = useRef(0);
  const programmaticRef = useRef(false);
  const bottomSentinelRef = useRef<HTMLDivElement | null>(null);
  const [showNew, setShowNew] = useState(false);

  const scrollNow = useCallback(() => {
    const scroller = pickScroller(threadRef.current);
    if (!scroller) return;
    programmaticRef.current = true;
    scroller.scrollTop = scroller.scrollHeight;
    bottomSentinelRef.current?.scrollIntoView({
      block: "end",
      inline: "nearest",
      behavior: "auto",
    });
    // Second pass after layout (composer / keyboard / markdown).
    requestAnimationFrame(() => {
      scroller.scrollTop = scroller.scrollHeight;
      window.setTimeout(() => {
        scroller.scrollTop = scroller.scrollHeight;
        programmaticRef.current = false;
      }, 80);
    });
  }, [threadRef]);

  const pinAndScroll = useCallback(() => {
    pinnedRef.current = true;
    suppressUntil.current = Date.now() + SUPPRESS_UNPIN_MS;
    setShowNew(false);
    scrollNow();
    window.setTimeout(scrollNow, 120);
    window.setTimeout(scrollNow, 320);
  }, [scrollNow]);

  const onScroll = useCallback(() => {
    if (programmaticRef.current) return;
    if (Date.now() < suppressUntil.current) {
      pinnedRef.current = true;
      return;
    }
    const scroller = pickScroller(threadRef.current);
    if (!scroller) return;
    const dist = scroller.scrollHeight - scroller.scrollTop - scroller.clientHeight;
    const atBottom = dist <= NEAR_BOTTOM_PX;
    pinnedRef.current = atBottom;
    if (atBottom) setShowNew(false);
  }, [threadRef]);

  const jumpToLatest = useCallback(() => {
    pinAndScroll();
  }, [pinAndScroll]);

  // Always bottom on open.
  useLayoutEffect(() => {
    pinAndScroll();
    // eslint-disable-next-line react-hooks/exhaustive-deps -- mount
  }, []);

  // New messages / typing / composer growth while pinned.
  useLayoutEffect(() => {
    if (pinnedRef.current) {
      pinAndScroll();
    } else {
      setShowNew(true);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps -- caller deps
  }, deps);

  useEffect(() => {
    const scroller = pickScroller(threadRef.current);
    const onAnyScroll = () => onScroll();
    scroller?.addEventListener("scroll", onAnyScroll, { passive: true });
    const root = appScrollRoot();
    if (root && root !== scroller) {
      root.addEventListener("scroll", onAnyScroll, { passive: true });
    }
    const ro = new ResizeObserver(() => {
      if (pinnedRef.current) scrollNow();
    });
    if (threadRef.current) ro.observe(threadRef.current);
    if (scroller) ro.observe(scroller);
    return () => {
      scroller?.removeEventListener("scroll", onAnyScroll);
      root?.removeEventListener("scroll", onAnyScroll);
      ro.disconnect();
    };
  }, [threadRef, onScroll, scrollNow]);

  return { showNew, onScroll, jumpToLatest, bottomSentinelRef };
}
