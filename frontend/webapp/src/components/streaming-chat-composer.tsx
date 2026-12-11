/**
 * Shared Story / Shape / Chat composer: auto-grow field, live VoiceNote
 * dictation (strip + streaming words), send.
 *
 * `variant="card"` — tall rounded card (Story / Shape / Chat default).
 * `variant="pill"` — one white pill: field + mic + send on one row.
 *
 * Recording strip shared with Heal setup form (consciously-heal-form-dictation).
 */

import {
  useCallback,
  useEffect,
  useLayoutEffect,
  useRef,
  type ReactNode,
  type Ref,
} from "react";
import { AlertCircle, ArrowUp, Mic } from "lucide-react";
import { DictationRecordingStrip } from "@/components/dictation-recording-strip";
import { useStoryChatDictation } from "@/hooks/use-story-chat-dictation";

const CARD =
  "rounded-[18px] border border-border bg-card shadow-[0_4px_18px_rgb(0_0_0_/_0.08)]";
/** Fixed radius — `rounded-full` balloons into stadium ends as the field grows. */
const PILL =
  "rounded-[22px] border border-border bg-card shadow-[0_4px_18px_rgb(0_0_0_/_0.08)]";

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
  /** Left of mic/send on card variant (e.g. Chat “+” context). */
  leadingActions?: ReactNode;
  className?: string;
  /** Called when dictation starts / stops so parents can collapse chrome. */
  onDictatingChange?: (dictating: boolean) => void;
  /** Forward the outer card ref (height measure / dock). */
  containerRef?: Ref<HTMLDivElement | null>;
  inputRef?: Ref<HTMLTextAreaElement | null>;
  /** `card` = tall field + actions below. `pill` = one-row field + mic + send. */
  variant?: "card" | "pill";
  /** Hide the mic (guest create flows: dictation is a model call). */
  hideMic?: boolean;
};

function StreamingText({
  dict,
  placeholder,
}: {
  dict: ReturnType<typeof useStoryChatDictation>;
  placeholder?: string;
}) {
  return (
    <div
      className="min-h-[24px] w-full whitespace-pre-wrap break-words text-[15px] leading-relaxed"
      aria-live="polite"
    >
      {dict.baseText ? (
        <span className="text-foreground">{dict.baseText}</span>
      ) : null}
      {dict.baseText && dict.lockedSpoken ? " " : null}
      {dict.lockedSpoken ? (
        <span className="text-foreground">{dict.lockedSpoken}</span>
      ) : null}
      {(dict.baseText || dict.lockedSpoken) && dict.interimSpoken ? " " : null}
      {dict.interimSpoken ? (
        <span className="text-muted">{dict.interimSpoken}</span>
      ) : null}
      {!dict.baseText && !dict.lockedSpoken && !dict.interimSpoken ? (
        <span className="text-muted">{placeholder ?? "Listening…"}</span>
      ) : null}
    </div>
  );
}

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
  leadingActions,
  className = "",
  onDictatingChange,
  containerRef,
  inputRef,
  variant = "card",
  hideMic = false,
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

  const live = dict.recording || dict.busy;
  const fieldValue = live ? dict.liveText : value;

  const onChangeRef = useRef(onChange);
  onChangeRef.current = onChange;
  const onDictatingRef = useRef(onDictatingChange);
  onDictatingRef.current = onDictatingChange;

  useEffect(() => {
    onDictatingRef.current?.(dict.recording || dict.busy);
  }, [dict.recording, dict.busy]);

  useEffect(() => {
    if (dict.recording || dict.busy) onChangeRef.current(dict.liveText);
  }, [dict.recording, dict.busy, dict.liveText]);

  useLayoutEffect(() => {
    const el = localInputRef.current;
    if (!el || live) return;
    el.style.height = "auto";
    const min = pill ? 24 : 40;
    const max = pill ? 72 : 144;
    el.style.height = `${Math.min(max, Math.max(min, el.scrollHeight))}px`;
  }, [fieldValue, live, pill]);

  const startMic = async () => {
    if (busy || disabled || dict.busy) return;
    localInputRef.current?.blur();
    await dict.start(value);
  };

  const onStopDictation = async () => {
    const text = await dict.stop();
    onChange(text);
    queueMicrotask(() => {
      const el = localInputRef.current;
      if (!el) return;
      el.focus();
      const n = el.value.length;
      el.setSelectionRange(n, n);
    });
  };

  const sendTyped = () => {
    const t = value.trim();
    if (!t || busy || disabled || live) return;
    onChange("");
    onSend(t);
  };

  const dictError =
    dict.hint &&
    (/microphone|Couldn't|Settings|catch anything/i.test(dict.hint)
      ? dict.hint
      : null);
  const statusLine =
    status || dictError || (dict.hint && !live ? dict.hint : null) ? (
      <p
        className={`mt-1.5 flex items-start gap-1.5 px-2 text-xs ${
          statusTone === "danger" || dictError
            ? "text-danger"
            : "text-muted"
        }`}
        role={statusTone === "danger" || dictError ? "alert" : "status"}
      >
        {dictError ? (
          <AlertCircle
            className="mt-0.5 size-3.5 shrink-0"
            strokeWidth={2}
            aria-hidden
          />
        ) : null}
        {status || dictError || dict.hint}
      </p>
    ) : null;

  if (pill) {
    return (
      <div ref={containerRef} className={`min-w-0 ${className}`}>
        {above}
        <div
          className={`${PILL} flex min-w-0 flex-col gap-1.5 px-3 py-1.5 ${
            live ? "pb-2" : "pl-4 pr-1.5"
          }`}
        >
          {live ? (
            <>
              <div className="px-1 py-1.5">
                <StreamingText dict={dict} placeholder="Listening…" />
              </div>
              <div className="border-t border-border/70 px-0.5">
                <DictationRecordingStrip
                  bars={dict.bars}
                  recording={dict.recording}
                  busy={dict.busy}
                  seconds={dict.seconds}
                  levelMode={dict.levelMode}
                  onStop={() => void onStopDictation()}
                />
              </div>
            </>
          ) : (
            <div className="flex min-w-0 items-end gap-1">
              <textarea
                ref={setInputRef}
                rows={1}
                value={fieldValue}
                disabled={busy || disabled}
                onChange={(e) => onChange(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === "Enter" && !e.shiftKey) {
                    e.preventDefault();
                    sendTyped();
                  }
                }}
                placeholder={placeholder}
                className="max-h-[72px] min-h-[24px] min-w-0 flex-1 resize-none overflow-y-auto bg-transparent py-2 text-[15px] leading-relaxed text-foreground outline-none placeholder:text-muted"
              />
              {hideMic ? null : (
              <button
                type="button"
                aria-label="Dictate"
                disabled={busy || disabled || dict.busy}
                onClick={() => void startMic()}
                className="mb-0.5 flex h-10 w-10 shrink-0 cursor-pointer items-center justify-center rounded-full text-foreground/70 hover:bg-background disabled:opacity-40"
              >
                <Mic className="h-5 w-5" />
              </button>
              )}
              <button
                type="button"
                aria-label="Send"
                disabled={!value.trim() || busy || disabled || dict.busy}
                onClick={sendTyped}
                className="accent-fill-gradient mb-0.5 flex h-10 w-10 shrink-0 cursor-pointer items-center justify-center rounded-full text-on-accent disabled:opacity-40"
              >
                <ArrowUp className="h-5 w-5" strokeWidth={2.5} />
              </button>
            </div>
          )}
        </div>
        {statusLine}
      </div>
    );
  }

  return (
    <div
      ref={containerRef}
      className={`${CARD} flex min-w-0 flex-col gap-1.5 p-2.5 ${className}`}
    >
      {above}
      {live ? (
        <>
          <div className="px-2 py-2">
            <StreamingText dict={dict} placeholder="Listening…" />
          </div>
          <div className="border-t border-border/70 px-0.5">
            <DictationRecordingStrip
              bars={dict.bars}
              recording={dict.recording}
              busy={dict.busy}
              seconds={dict.seconds}
              levelMode={dict.levelMode}
              onStop={() => void onStopDictation()}
            />
          </div>
        </>
      ) : (
        <>
          <textarea
            ref={setInputRef}
            rows={1}
            value={fieldValue}
            disabled={busy || disabled}
            onChange={(e) => onChange(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter" && !e.shiftKey) {
                e.preventDefault();
                sendTyped();
              }
            }}
            placeholder={placeholder}
            className="max-h-[144px] min-h-[40px] w-full resize-none overflow-y-auto bg-transparent px-2 py-2 text-[15px] leading-relaxed text-foreground outline-none placeholder:text-muted"
          />
          <div className="flex items-center gap-1.5 px-0.5">
            {leadingActions ? (
              <div className="flex shrink-0 items-center gap-1.5">
                {leadingActions}
              </div>
            ) : null}
            <div className="ml-auto flex items-center gap-1.5">
              {hideMic ? null : (
              <button
                type="button"
                aria-label="Dictate"
                disabled={busy || disabled || dict.busy}
                onClick={() => void startMic()}
                className="flex h-10 w-10 shrink-0 cursor-pointer items-center justify-center rounded-full text-foreground/70 hover:bg-background disabled:opacity-40"
              >
                <Mic className="h-5 w-5" />
              </button>
              )}
              <button
                type="button"
                aria-label="Send"
                disabled={!value.trim() || busy || disabled || dict.busy}
                onClick={sendTyped}
                className="accent-fill-gradient flex h-10 w-10 shrink-0 cursor-pointer items-center justify-center rounded-full text-on-accent disabled:opacity-40"
              >
                <ArrowUp className="h-5 w-5" strokeWidth={2.5} />
              </button>
            </div>
          </div>
        </>
      )}

      {statusLine}
    </div>
  );
}
