/**
 * Shared Story / Shape / Chat composer: auto-grow field, live VoiceNote
 * dictation (waveform + ✕ / ■ / ↑), send.
 *
 * `variant="card"` — tall rounded card (Story / Shape / Chat default).
 * `variant="pill"` — one white pill: field + mic + send on one row.
 */

import {
  useCallback,
  useEffect,
  useLayoutEffect,
  useRef,
  type ReactNode,
  type Ref,
} from "react";
import { ArrowUp, Mic, Square, X } from "lucide-react";
import { DictationWaveform } from "@/components/dictation-waveform";
import { useStoryChatDictation } from "@/hooks/use-story-chat-dictation";

const CARD =
  "rounded-[18px] border border-border bg-card shadow-[0_4px_18px_rgb(0_0_0_/_0.08)]";
/** Fixed radius — `rounded-full` balloons into stadium ends as the field grows. */
const PILL =
  "rounded-[22px] border border-border bg-card shadow-[0_4px_18px_rgb(0_0_0_/_0.08)]";

function formatClock(seconds: number): string {
  const m = Math.floor(seconds / 60);
  const s = seconds % 60;
  return `${m}:${s.toString().padStart(2, "0")}`;
}

export type StreamingChatComposerProps = {
  value: string;
  onChange: (text: string) => void;
  onSend: (text: string) => void;
  /** When true, field + mic are disabled (assistant typing, etc.). */
  busy?: boolean;
  disabled?: boolean;
  placeholder?: string;
  /** Soft status under the field (errors, hints). */
  status?: string | null;
  statusTone?: "muted" | "danger";
  /** Extra row above the field (e.g. Heal focus chips). */
  above?: ReactNode;
  className?: string;
  /** Called when dictation starts / stops so parents can collapse chrome. */
  onDictatingChange?: (dictating: boolean) => void;
  /** Forward the outer card ref (height measure / dock). */
  containerRef?: Ref<HTMLDivElement | null>;
  inputRef?: Ref<HTMLTextAreaElement | null>;
  /** `card` = tall field + actions below. `pill` = one-row field + mic + send. */
  variant?: "card" | "pill";
};

export function StreamingChatComposer({
  value,
  onChange,
  onSend,
  busy = false,
  disabled = false,
  placeholder = "Type, or tap the mic and talk…",
  status = null,
  statusTone = "muted",
  above,
  className = "",
  onDictatingChange,
  containerRef,
  inputRef,
  variant = "card",
}: StreamingChatComposerProps) {
  const pill = variant === "pill";
  const dict = useStoryChatDictation();
  const localInputRef = useRef<HTMLTextAreaElement | null>(null);
  const setInputRef = useCallback(
    (el: HTMLTextAreaElement | null) => {
      localInputRef.current = el;
      if (typeof inputRef === "function") inputRef(el);
      else if (inputRef) inputRef.current = el;
    },
    [inputRef],
  );

  const fieldValue =
    dict.recording || dict.busy ? dict.liveText : value;
  const showTranscribing =
    dict.busy && dict.hint === "Transcribing…" && !dict.liveText.trim();
  const locked = dict.recording || dict.busy;

  const onChangeRef = useRef(onChange);
  onChangeRef.current = onChange;
  const onDictatingRef = useRef(onDictatingChange);
  onDictatingRef.current = onDictatingChange;

  useEffect(() => {
    onDictatingRef.current?.(dict.recording || dict.busy);
  }, [dict.recording, dict.busy]);

  useEffect(() => {
    if (dict.recording) onChangeRef.current(dict.liveText);
  }, [dict.recording, dict.liveText]);

  useLayoutEffect(() => {
    const el = localInputRef.current;
    if (!el) return;
    el.style.height = "auto";
    const min = pill ? 24 : 40;
    const max = pill ? 72 : 144;
    el.style.height = `${Math.min(max, Math.max(min, el.scrollHeight))}px`;
  }, [fieldValue, showTranscribing, locked, pill]);

  const startMic = async () => {
    if (busy || disabled || dict.busy) return;
    await dict.start(value);
  };

  const onCancelDictation = async () => {
    const restored = await dict.cancel();
    onChange(restored);
  };

  const onStopDictation = async () => {
    const text = await dict.stop();
    onChange(text);
  };

  const onSendDictation = async () => {
    const text = await dict.stopAndSend();
    if (!text?.trim()) return;
    onChange("");
    onSend(text);
  };

  const sendTyped = () => {
    const t = value.trim();
    if (!t || busy || disabled || locked) return;
    onChange("");
    onSend(t);
  };

  const statusLine =
    status || dict.hint ? (
      <p
        className={`px-2 text-xs ${
          statusTone === "danger" ||
          (dict.hint && /fail|error|Could|No speech/i.test(dict.hint))
            ? "text-danger"
            : "text-muted"
        }`}
        role={statusTone === "danger" ? "alert" : "status"}
      >
        {status || dict.hint}
      </p>
    ) : null;

  if (pill) {
    return (
      <div ref={containerRef} className={`min-w-0 ${className}`}>
        {above}
        <div
          className={`${PILL} flex min-w-0 items-end gap-1 py-1.5 pl-4 pr-1.5`}
        >
          {dict.recording ? (
            <>
              <button
                type="button"
                aria-label="Cancel dictation"
                onClick={() => void onCancelDictation()}
                className="mb-0.5 flex h-9 w-9 shrink-0 items-center justify-center rounded-full border border-border bg-background text-foreground/80 hover:bg-card"
              >
                <X className="h-4 w-4" strokeWidth={2.25} />
              </button>
              <DictationWaveform
                bars={dict.bars}
                recording={dict.recording}
                mode={dict.levelMode}
              />
              <div className="mb-0.5 flex shrink-0 items-center gap-1.5">
                <span className="font-ui w-8 text-right text-xs tabular-nums leading-none text-muted">
                  {formatClock(dict.seconds)}
                </span>
                <button
                  type="button"
                  aria-label="Stop recording"
                  onClick={() => void onStopDictation()}
                  className="flex h-9 w-9 items-center justify-center rounded-full bg-danger text-white"
                >
                  <Square className="h-3.5 w-3.5 fill-current" />
                </button>
                <button
                  type="button"
                  aria-label="Send"
                  disabled={dict.busy}
                  onClick={() => void onSendDictation()}
                  className="accent-fill-gradient flex h-9 w-9 items-center justify-center rounded-full text-on-accent disabled:opacity-40"
                >
                  <ArrowUp className="h-5 w-5" strokeWidth={2.5} />
                </button>
              </div>
            </>
          ) : (
            <>
              <textarea
                ref={setInputRef}
                rows={1}
                value={showTranscribing ? "" : fieldValue}
                disabled={busy || disabled}
                readOnly={locked}
                onChange={(e) => {
                  if (locked) return;
                  onChange(e.target.value);
                }}
                onKeyDown={(e) => {
                  if (locked) return;
                  if (e.key === "Enter" && !e.shiftKey) {
                    e.preventDefault();
                    sendTyped();
                  }
                }}
                placeholder={
                  showTranscribing
                    ? "Transcribing…"
                    : dict.busy
                      ? "Listening…"
                      : placeholder
                }
                className="max-h-[72px] min-h-[24px] min-w-0 flex-1 resize-none overflow-y-auto bg-transparent py-2 text-[15px] leading-relaxed text-foreground outline-none placeholder:text-muted"
              />
              <button
                type="button"
                aria-label="Dictate"
                disabled={busy || disabled || dict.busy}
                onClick={() => void startMic()}
                className="mb-0.5 flex h-10 w-10 shrink-0 items-center justify-center rounded-full text-foreground/70 hover:bg-background disabled:opacity-40"
              >
                <Mic className="h-5 w-5" />
              </button>
              <button
                type="button"
                aria-label="Send"
                disabled={!value.trim() || busy || disabled || dict.busy}
                onClick={sendTyped}
                className="accent-fill-gradient mb-0.5 flex h-10 w-10 shrink-0 items-center justify-center rounded-full text-on-accent disabled:opacity-40"
              >
                <ArrowUp className="h-5 w-5" strokeWidth={2.5} />
              </button>
            </>
          )}
        </div>
        {statusLine ? <div className="mt-1.5">{statusLine}</div> : null}
      </div>
    );
  }

  return (
    <div
      ref={containerRef}
      className={`${CARD} flex min-w-0 flex-col gap-1.5 p-2.5 ${className}`}
    >
      {above}
      <textarea
        ref={setInputRef}
        rows={1}
        value={showTranscribing ? "" : fieldValue}
        disabled={busy || disabled}
        readOnly={locked}
        onChange={(e) => {
          if (locked) return;
          onChange(e.target.value);
        }}
        onKeyDown={(e) => {
          if (locked) return;
          if (e.key === "Enter" && !e.shiftKey) {
            e.preventDefault();
            sendTyped();
          }
        }}
        placeholder={
          showTranscribing
            ? "Transcribing…"
            : dict.recording
              ? "Listening…"
              : placeholder
        }
        className="max-h-[144px] min-h-[40px] w-full resize-none overflow-y-auto bg-transparent px-2 py-2 text-[15px] leading-relaxed text-foreground outline-none placeholder:text-muted"
      />

      {dict.recording ? (
        <div className="flex min-w-0 items-center gap-1.5 px-0.5 pb-0.5">
          <button
            type="button"
            aria-label="Cancel dictation"
            onClick={() => void onCancelDictation()}
            className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full border border-border bg-background text-foreground/80 hover:bg-card"
          >
            <X className="h-4 w-4" strokeWidth={2.25} />
          </button>
          <DictationWaveform
            bars={dict.bars}
            recording={dict.recording}
            mode={dict.levelMode}
          />
          <div className="flex shrink-0 items-center gap-1.5">
            <span className="font-ui w-8 text-right text-xs tabular-nums leading-none text-muted">
              {formatClock(dict.seconds)}
            </span>
            <button
              type="button"
              aria-label="Stop recording"
              onClick={() => void onStopDictation()}
              className="flex h-9 w-9 items-center justify-center rounded-full bg-danger text-white"
            >
              <Square className="h-3.5 w-3.5 fill-current" />
            </button>
            <button
              type="button"
              aria-label="Send"
              disabled={dict.busy}
              onClick={() => void onSendDictation()}
              className="accent-fill-gradient flex h-9 w-9 items-center justify-center rounded-full text-on-accent disabled:opacity-40"
            >
              <ArrowUp className="h-5 w-5" strokeWidth={2.5} />
            </button>
          </div>
        </div>
      ) : (
        <div className="flex items-center justify-end gap-1.5 px-0.5">
          <button
            type="button"
            aria-label="Dictate"
            disabled={busy || disabled || dict.busy}
            onClick={() => void startMic()}
            className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full text-foreground/70 hover:bg-background disabled:opacity-40"
          >
            <Mic className="h-5 w-5" />
          </button>
          <button
            type="button"
            aria-label="Send"
            disabled={!value.trim() || busy || disabled || dict.busy}
            onClick={sendTyped}
            className="accent-fill-gradient flex h-10 w-10 shrink-0 items-center justify-center rounded-full text-on-accent disabled:opacity-40"
          >
            <ArrowUp className="h-5 w-5" strokeWidth={2.5} />
          </button>
        </div>
      )}

      {statusLine}
    </div>
  );
}
