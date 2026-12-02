/**
 * Shared “assistant is typing” dots — Chat / Story / Shape / Heal.
 */

import { useEffect, useState } from "react";

const SLOW_MS = 7000;

export function ChatTypingIndicator({
  label = "Assistant is typing",
  className = "mb-3 flex w-full items-center justify-start gap-2.5 px-3.5 py-2.5",
}: {
  label?: string;
  className?: string;
}) {
  const [slow, setSlow] = useState(false);
  useEffect(() => {
    const id = window.setTimeout(() => setSlow(true), SLOW_MS);
    return () => window.clearTimeout(id);
  }, []);

  return (
    <div
      className={className}
      aria-live="polite"
      aria-label={slow ? "Taking longer than usual" : label}
    >
      <div className="flex h-4 items-end gap-1.5">
        <span className="chat-typing-dot h-2 w-2 rounded-full bg-accent" />
        <span className="chat-typing-dot h-2 w-2 rounded-full bg-accent" />
        <span className="chat-typing-dot h-2 w-2 rounded-full bg-accent" />
      </div>
      {slow ? (
        <span className="text-sm text-muted">Taking longer than usual…</span>
      ) : null}
    </div>
  );
}
