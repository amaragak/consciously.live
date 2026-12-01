import { useEffect, useRef } from "react";
import { useStoryChatDictation } from "@/hooks/use-story-chat-dictation";
import { appendSpokenText } from "@/hooks/use-whisper-dictation";

export { appendSpokenText };

function IconMic({ className }: { className?: string }) {
  return (
    <svg
      className={className}
      viewBox="0 0 24 24"
      width="18"
      height="18"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden
    >
      <path d="M12 1a3 3 0 0 0-3 3v8a3 3 0 0 0 6 0V4a3 3 0 0 0-3-3z" />
      <path d="M19 10v2a7 7 0 0 1-14 0v-2" />
      <line x1="12" y1="19" x2="12" y2="23" />
      <line x1="8" y1="23" x2="16" y2="23" />
    </svg>
  );
}

function IconStop({ className }: { className?: string }) {
  return (
    <svg
      className={className}
      viewBox="0 0 24 24"
      width="12"
      height="12"
      fill="currentColor"
      aria-hidden
    >
      <rect x="6" y="6" width="12" height="12" rx="1.5" />
    </svg>
  );
}

type Props = {
  disabled?: boolean;
  /**
   * Current field value. With `onChange`, text streams in live (Story-style).
   * Omit both and pass `onTranscript` for stop-only append.
   */
  value?: string;
  /** Full field text while recording and after stop/cancel. */
  onChange?: (text: string) => void;
  /** Final spoken segment only — caller appends. Used when `onChange` is omitted. */
  onTranscript?: (text: string) => void;
  /**
   * `composer` matches the chat send button; `inset` sits on a textarea;
   * `round` is the overview desktop hero mic; `navy` is outlined on the
   * paisley hero field (mobile quick create).
   */
  variant?: "composer" | "inset" | "round" | "navy";
};

function spokenBeyondBase(base: string, finalText: string): string {
  const b = base.trimEnd();
  const t = finalText.trim();
  if (!t) return "";
  if (!b) return t;
  if (t === b) return "";
  if (t.startsWith(b)) return t.slice(b.length).trim();
  return t;
}

export function DictationMicButton({
  disabled = false,
  value,
  onChange,
  onTranscript,
  variant = "composer",
}: Props) {
  const dict = useStoryChatDictation();
  const baseRef = useRef("");
  const onChangeRef = useRef(onChange);
  onChangeRef.current = onChange;

  // Stream full field text into the bound input (locked + tail).
  useEffect(() => {
    if (!onChangeRef.current) return;
    if (!dict.recording && !dict.busy) return;
    onChangeRef.current(dict.liveText);
  }, [dict.liveText, dict.recording, dict.busy]);

  const size =
    variant === "round"
      ? "size-[42px]"
      : variant === "inset" || variant === "navy"
        ? "h-9 w-9"
        : "h-11 w-11";

  const onMicClick = async () => {
    if (disabled || dict.busy) return;
    if (dict.recording) {
      const text = await dict.stop();
      if (onChange) {
        onChange(text);
      } else if (onTranscript) {
        const spoken = spokenBeyondBase(baseRef.current, text);
        if (spoken) onTranscript(spoken);
      }
      return;
    }
    // Live-bound fields keep existing text as the dictation base.
    // Stop-only callers append the spoken segment themselves.
    const base = onChange ? (value ?? "") : "";
    baseRef.current = base;
    await dict.start(base);
  };

  const onCancelClick = async () => {
    const restored = await dict.cancel();
    if (onChange) onChange(restored);
  };

  return (
    <div className="relative flex shrink-0 items-center gap-1">
      {dict.recording ? (
        <button
          type="button"
          onClick={() => void onCancelClick()}
          aria-label="Cancel dictation"
          title="Cancel"
          className={`${size} flex cursor-pointer items-center justify-center rounded-full border border-border bg-surface text-muted shadow-sm transition-colors hover:bg-accent-soft/40 hover:text-foreground`}
        >
          <span className="text-lg leading-none" aria-hidden>
            ×
          </span>
        </button>
      ) : null}
      <button
        type="button"
        onClick={() => void onMicClick()}
        disabled={disabled || dict.busy}
        aria-label={
          dict.busy
            ? "Transcribing…"
            : dict.recording
              ? "Stop dictation"
              : "Dictate with microphone"
        }
        aria-pressed={dict.recording}
        title={
          dict.busy
            ? "Transcribing…"
            : dict.recording
              ? "Stop"
              : "Dictate"
        }
        className={`${size} flex cursor-pointer items-center justify-center rounded-full border transition-colors disabled:cursor-not-allowed disabled:opacity-60 ${
          dict.recording
            ? "animate-pulse border-transparent accent-fill-gradient text-on-accent hover:opacity-90"
            : variant === "navy"
              ? "border-[rgb(243_237_226_/_0.35)] bg-transparent text-[#F3EDE2] hover:bg-[rgb(243_237_226_/_0.1)]"
              : variant === "round"
                ? "border-border bg-white text-foreground hover:bg-accent-soft/40"
                : "border-border bg-transparent text-foreground hover:bg-accent-soft/40"
        }`}
      >
        {dict.busy ? (
          <span className="text-sm font-medium" aria-hidden>
            …
          </span>
        ) : dict.recording ? (
          <IconStop />
        ) : (
          <IconMic />
        )}
      </button>
      {dict.hint ? (
        <p
          className="absolute top-full right-0 z-10 mt-1 max-w-[14rem] text-right text-xs text-danger"
          role="status"
        >
          {dict.hint}
        </p>
      ) : null}
    </div>
  );
}
