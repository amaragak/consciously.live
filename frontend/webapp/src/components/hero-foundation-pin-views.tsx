/**
 * Shared Manifest / Home hero rendering for foundations pins
 * (consciously-manifest-hero-pins-v2 / home-hero-pins).
 */

import {
  useLayoutEffect,
  useRef,
  useState,
  type ReactNode,
} from "react";
import { RefreshCw, X } from "lucide-react";
import { LIGHT_ACCENT_TEXT } from "@/components/plan/manifesto-section";
import type { IdeateQuote } from "@/lib/ideate-quotes";
import type { IdeateReflectionQuestion } from "@/lib/ideate-reflection-questions";
import type { IdeateValue } from "@/lib/ideate-values";

const HERO_GOLD = LIGHT_ACCENT_TEXT;
const CHIP =
  "inline-flex shrink-0 items-center rounded-full bg-white/[0.12] px-2.5 py-1 text-[12.5px] text-white/90";

export function HeroPinsDivider({ opacity = 0.18 }: { opacity?: number }) {
  return (
    <div
      className="h-px w-full"
      style={{ backgroundColor: `rgb(243 237 226 / ${opacity})` }}
      aria-hidden
    />
  );
}

export function HeroPinSomethingButton({ onClick }: { onClick: () => void }) {
  return (
    <button
      type="button"
      onClick={onClick}
      className={`inline-flex cursor-pointer items-center gap-1.5 self-start ${HERO_GOLD}`}
    >
      <span className="text-[13px] leading-none" aria-hidden>
        +
      </span>
      <span className="text-[11px] font-semibold uppercase tracking-[1.4px]">
        Pin something
      </span>
    </button>
  );
}

export function HeroPinsHeader({
  canAdd,
  editing,
  onEditToggle,
  onAdd,
}: {
  canAdd: boolean;
  editing: boolean;
  onEditToggle: () => void;
  onAdd: () => void;
}) {
  return (
    <div className="flex items-center justify-between gap-3">
      <span className={`text-[11px] font-semibold uppercase tracking-[1.4px] ${HERO_GOLD}`}>
        Pinned
      </span>
      <span className="flex items-center gap-3">
        {canAdd && !editing ? (
          <button
            type="button"
            onClick={onAdd}
            className={`cursor-pointer text-[12.5px] font-semibold ${HERO_GOLD}`}
          >
            + Pin
          </button>
        ) : null}
        <button
          type="button"
          onClick={onEditToggle}
          className={`cursor-pointer text-[12.5px] font-semibold ${HERO_GOLD}`}
        >
          {editing ? "Done" : "Edit"}
        </button>
      </span>
    </div>
  );
}

export function HeroPinRemoveButton({ onClick }: { onClick: () => void }) {
  return (
    <button
      type="button"
      aria-label="Remove pin"
      onClick={onClick}
      className="inline-flex size-[26px] shrink-0 cursor-pointer items-center justify-center rounded-full bg-white/[0.14] text-white"
    >
      <X className="size-3.5" strokeWidth={2.2} />
    </button>
  );
}

function RotateAffordance({ visible }: { visible: boolean }) {
  if (!visible) return <span className="size-[13px] shrink-0" aria-hidden />;
  return (
    <RefreshCw
      className={`size-[13px] shrink-0 ${HERO_GOLD} opacity-80`}
      strokeWidth={2}
      aria-hidden
    />
  );
}

export function HeroQuotePin({
  quote,
  rotating,
  editing,
  fading,
  onRotate,
  onRemove,
}: {
  quote: IdeateQuote;
  rotating: boolean;
  editing: boolean;
  fading?: boolean;
  onRotate?: () => void;
  onRemove: () => void;
}) {
  const body = (
    <>
      <p
        className={`line-clamp-2 min-w-0 flex-1 font-display text-[15.5px] italic leading-[1.4] text-white transition-opacity duration-[250ms] ${
          fading ? "opacity-0" : "opacity-100"
        }`}
      >
        &ldquo;{quote.text}&rdquo;
      </p>
      {editing ? (
        <HeroPinRemoveButton onClick={onRemove} />
      ) : (
        <RotateAffordance visible={rotating} />
      )}
    </>
  );

  return (
    <div className="flex flex-col gap-[3px]">
      {rotating && !editing && onRotate ? (
        <button
          type="button"
          onClick={onRotate}
          className="flex w-full cursor-pointer items-start gap-2 text-left"
        >
          {body}
        </button>
      ) : (
        <div className="flex items-start gap-2">{body}</div>
      )}
      {quote.attribution?.trim() ? (
        <p
          className={`text-[12px] font-semibold ${HERO_GOLD} transition-opacity duration-[250ms] ${
            fading ? "opacity-0" : "opacity-100"
          }`}
        >
          — {quote.attribution.trim()}
        </p>
      ) : null}
    </div>
  );
}

export function HeroQuestionPin({
  question,
  editing,
  fading,
  onRotate,
  onRemove,
}: {
  question: IdeateReflectionQuestion;
  editing: boolean;
  fading?: boolean;
  onRotate?: () => void;
  onRemove: () => void;
}) {
  const body = (
    <>
      <p
        className={`line-clamp-2 min-w-0 flex-1 text-[15px] leading-[1.45] text-white transition-opacity duration-[250ms] ${
          fading ? "opacity-0" : "opacity-100"
        }`}
      >
        {question.text}
      </p>
      {editing ? (
        <HeroPinRemoveButton onClick={onRemove} />
      ) : (
        <RotateAffordance visible />
      )}
    </>
  );

  if (!editing && onRotate) {
    return (
      <button
        type="button"
        onClick={onRotate}
        className="flex w-full cursor-pointer items-start gap-2 text-left"
      >
        {body}
      </button>
    );
  }
  return <div className="flex items-start gap-2">{body}</div>;
}

/** One row of value chips + +n, never wraps. */
export function HeroValuesPin({
  values,
  editing,
  onOpen,
  onRemove,
}: {
  values: IdeateValue[];
  editing: boolean;
  onOpen: () => void;
  onRemove: () => void;
}) {
  const measureRef = useRef<HTMLDivElement>(null);
  const [fit, setFit] = useState({ n: values.length, plus: 0 });

  useLayoutEffect(() => {
    const root = measureRef.current;
    if (!root || values.length === 0) return;
    const fitNow = () => {
      const chips = Array.from(
        root.querySelectorAll<HTMLElement>("[data-vchip]"),
      );
      const plus = root.querySelector<HTMLElement>("[data-vplus]");
      if (!chips.length) return;
      const budget = root.clientWidth;
      if (budget <= 0) return;
      const widths = chips.map((el) => el.offsetWidth);
      const plusW = plus?.offsetWidth ?? 0;
      const gap = 6;
      let used = 0;
      let count = 0;
      for (let i = 0; i < widths.length; i++) {
        const w = widths[i]!;
        const remaining = widths.length - (i + 1);
        const next = used + (count > 0 ? gap : 0) + w;
        const total = remaining > 0 ? next + gap + plusW : next;
        if (total > budget + 0.5) break;
        used = next;
        count += 1;
      }
      if (count === 0) count = 1;
      setFit({
        n: count,
        plus: Math.max(0, widths.length - count),
      });
    };
    fitNow();
    const ro = new ResizeObserver(fitNow);
    ro.observe(root);
    return () => ro.disconnect();
  }, [values]);

  const shown = values.slice(0, fit.n);

  const row = (
    <div ref={measureRef} className="relative min-w-0 flex-1 overflow-hidden">
      <div
        aria-hidden
        className="pointer-events-none absolute left-0 top-0 flex gap-1.5 opacity-0"
      >
        {values.map((v) => (
          <span key={v.id} data-vchip className={CHIP}>
            {v.text}
          </span>
        ))}
        <span data-vplus className={CHIP}>
          +99
        </span>
      </div>
      <ul className="flex flex-nowrap gap-1.5 overflow-hidden">
        {shown.map((v) => (
          <li key={v.id} className="shrink-0">
            <span className={CHIP}>{v.text}</span>
          </li>
        ))}
        {fit.plus > 0 ? (
          <li className="shrink-0">
            <span className={CHIP}>+{fit.plus}</span>
          </li>
        ) : null}
      </ul>
    </div>
  );

  return (
    <div className="flex items-center gap-2">
      {editing ? (
        <>
          {row}
          <HeroPinRemoveButton onClick={onRemove} />
        </>
      ) : (
        <button
          type="button"
          onClick={onOpen}
          className="flex min-w-0 flex-1 cursor-pointer items-center text-left"
        >
          {row}
        </button>
      )}
    </div>
  );
}

export function HeroPinsBlock({
  children,
  header,
  empty,
}: {
  children?: ReactNode;
  header?: ReactNode;
  empty?: ReactNode;
}) {
  return (
    <div className="flex flex-col gap-3">
      <HeroPinsDivider />
      {empty ? (
        <div className="pt-0">{empty}</div>
      ) : (
        <>
          {header}
          <div className="flex flex-col gap-2.5">{children}</div>
        </>
      )}
    </div>
  );
}
