/**
 * Heal setup form dictation field (consciously-heal-form-dictation):
 * live strip, streaming locked/interim colours, one field at a time.
 */

import { AlertCircle, Mic } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { DictationRecordingStrip } from "@/components/dictation-recording-strip";
import type { StoryChatDictationApi } from "@/hooks/use-story-chat-dictation";

export type HealDictationFieldId = string;

export function HealDictationField({
  fieldId,
  value,
  onChange,
  rows = 3,
  placeholder,
  disabled,
  dict,
  activeFieldId,
  onStart,
  onStop,
}: {
  fieldId: HealDictationFieldId;
  value: string;
  onChange: (next: string) => void;
  rows?: number;
  placeholder?: string;
  disabled?: boolean;
  dict: StoryChatDictationApi;
  activeFieldId: HealDictationFieldId | null;
  onStart: (fieldId: HealDictationFieldId) => void | Promise<void>;
  onStop: () => void | Promise<void>;
}) {
  const taRef = useRef<HTMLTextAreaElement | null>(null);
  const boxRef = useRef<HTMLDivElement | null>(null);
  const [underError, setUnderError] = useState<string | null>(null);
  const active = activeFieldId === fieldId;
  const recording = active && dict.recording;
  const finishing = active && dict.busy;
  const live = recording || finishing;

  const onChangeRef = useRef(onChange);
  onChangeRef.current = onChange;
  useEffect(() => {
    if (!live) return;
    onChangeRef.current(dict.liveText);
  }, [live, dict.liveText]);

  useEffect(() => {
    if (!active) return;
    if (recording || finishing) {
      setUnderError(null);
      return;
    }
    if (
      dict.hint === "Didn't catch anything. Try again." ||
      (dict.hint && /microphone|Couldn't|Settings/i.test(dict.hint))
    ) {
      setUnderError(dict.hint);
    }
  }, [active, dict.hint, recording, finishing]);

  // Delay outside-tap listeners so the mic tap that started recording
  // can't immediately count as an outside press and stop it.
  useEffect(() => {
    if (!recording) return;
    let remove: (() => void) | null = null;
    const timer = window.setTimeout(() => {
      function onDoc(e: MouseEvent | TouchEvent) {
        const t = e.target as Node | null;
        if (!t || boxRef.current?.contains(t)) return;
        void onStop();
      }
      function onKey(e: KeyboardEvent) {
        if (e.key === "Escape") void onStop();
      }
      document.addEventListener("mousedown", onDoc);
      document.addEventListener("touchstart", onDoc);
      document.addEventListener("keydown", onKey);
      remove = () => {
        document.removeEventListener("mousedown", onDoc);
        document.removeEventListener("touchstart", onDoc);
        document.removeEventListener("keydown", onKey);
      };
    }, 400);
    return () => {
      window.clearTimeout(timer);
      remove?.();
    };
  }, [recording, onStop]);

  return (
    <div className="mt-2" ref={boxRef}>
      <div
        className={`relative rounded-xl border bg-background ${
          live
            ? "border-[#C8A46A]"
            : "border-border focus-within:border-[#C8A46A]"
        }`}
      >
        {live ? (
          <div
            className="min-h-[4.5rem] w-full whitespace-pre-wrap break-words px-3 py-2.5 text-[15px] leading-relaxed"
            aria-live="polite"
          >
            {dict.baseText ? (
              <span className="text-foreground">{dict.baseText}</span>
            ) : null}
            {dict.baseText && dict.lockedSpoken ? " " : null}
            {dict.lockedSpoken ? (
              <span className="text-foreground">{dict.lockedSpoken}</span>
            ) : null}
            {(dict.baseText || dict.lockedSpoken) && dict.interimSpoken
              ? " "
              : null}
            {dict.interimSpoken ? (
              <span className="text-muted">{dict.interimSpoken}</span>
            ) : null}
            {!dict.baseText && !dict.lockedSpoken && !dict.interimSpoken ? (
              <span className="text-muted">{placeholder}</span>
            ) : null}
          </div>
        ) : (
          <textarea
            ref={taRef}
            value={value}
            onChange={(e) => {
              setUnderError(null);
              onChange(e.target.value);
            }}
            onFocus={() => {
              setUnderError(null);
            }}
            rows={rows}
            disabled={disabled}
            placeholder={placeholder}
            className="w-full resize-none rounded-xl border-0 bg-transparent px-3 py-2.5 pr-12 text-[15px] leading-relaxed text-foreground outline-none placeholder:text-muted disabled:opacity-60"
          />
        )}

        {live ? (
          <div className="border-t border-border/70 px-3 pb-2">
            <DictationRecordingStrip
              bars={dict.bars}
              recording={dict.recording}
              busy={dict.busy}
              seconds={dict.seconds}
              levelMode={dict.levelMode}
              onStop={() => void onStop()}
            />
          </div>
        ) : (
          <button
            type="button"
            aria-label="Dictate with microphone"
            disabled={disabled || dict.busy}
            onClick={() => {
              setUnderError(null);
              taRef.current?.blur();
              void onStart(fieldId);
            }}
            className="absolute bottom-2 right-2 grid size-9 cursor-pointer place-items-center rounded-full border border-border bg-transparent text-foreground hover:bg-accent-soft/40 disabled:cursor-not-allowed disabled:opacity-60"
          >
            <Mic className="size-[18px]" strokeWidth={2} aria-hidden />
          </button>
        )}
      </div>
      {underError ? (
        <p
          className="mt-1.5 flex items-start gap-1.5 text-[13px] leading-snug text-danger"
          role="alert"
        >
          <AlertCircle
            className="mt-0.5 size-3.5 shrink-0"
            strokeWidth={2}
            aria-hidden
          />
          {underError}
        </p>
      ) : null}
    </div>
  );
}
