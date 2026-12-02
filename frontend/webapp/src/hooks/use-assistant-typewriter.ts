/**
 * Client-side type-in for assistant replies when the API returns a full
 * block (Heal, Story). Chat / Shape already SSE-stream; this matches that feel.
 */

import { useEffect, useRef } from "react";

export type AssistantTypewriterOptions = {
  /** ms between ticks (default 14, same as Create coach letter stream). */
  tickMs?: number;
  /** Characters revealed per tick (default 2). */
  charsPerTick?: number;
};

export function useAssistantTypewriter(options: AssistantTypewriterOptions = {}) {
  const tickMs = options.tickMs ?? 14;
  const charsPerTick = options.charsPerTick ?? 2;
  const timerRef = useRef<number | null>(null);

  const abort = () => {
    if (timerRef.current !== null) {
      window.clearInterval(timerRef.current);
      timerRef.current = null;
    }
  };

  useEffect(() => () => abort(), []);

  function reveal(
    fullText: string,
    onVisible: (visible: string) => void,
  ): Promise<void> {
    abort();
    const text = fullText;
    if (!text) {
      onVisible("");
      return Promise.resolve();
    }
    return new Promise((resolve) => {
      let i = 0;
      let pauseTicks = 0;
      onVisible("");
      timerRef.current = window.setInterval(() => {
        if (pauseTicks > 0) {
          pauseTicks -= 1;
          return;
        }
        if (i >= text.length) {
          abort();
          onVisible(text);
          resolve();
          return;
        }
        const next = Math.min(text.length, i + charsPerTick);
        // Brief pause after paragraph breaks so it reads as speech, not a dump.
        if (text.slice(i, next).includes("\n\n") || text[next - 1] === "\n") {
          pauseTicks = 10;
        }
        i = next;
        onVisible(text.slice(0, i));
      }, tickMs);
    });
  }

  return { reveal, abort };
}
