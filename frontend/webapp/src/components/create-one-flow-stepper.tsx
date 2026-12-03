import type { CreateOneFlowStep } from "@/lib/create-one-flow-state";

const CREATE_STEPS: { id: CreateOneFlowStep; label: string; n: number }[] = [
  { id: "start", label: "Start", n: 1 },
  { id: "shape", label: "Shape", n: 2 },
  { id: "sound", label: "Sound", n: 3 },
];

export type FlowStepperStep = { id: string; label: string };

function stepIndexOf(steps: FlowStepperStep[], step: string): number {
  return steps.findIndex((s) => s.id === step);
}

/**
 * Create-flow step bar (Start / Shape / Sound by default).
 * Pass `steps` + string `step` to reuse for Heal exercises
 * (consciously-heal-unsent-letter).
 */
export function CreateOneFlowStepper({
  step,
  onStepClick,
  compact = false,
  shapeSkipped = false,
  steps: stepsProp,
}: {
  step: CreateOneFlowStep | string;
  /** Optional — only past/current steps are clickable when provided. */
  onStepClick?: (step: CreateOneFlowStep | string) => void;
  /** Tighter chrome for the desktop header slot. */
  compact?: boolean;
  /** Sound was opened without Shape — show "Shape · skipped". */
  shapeSkipped?: boolean;
  /** Custom steps (Heal exercises). Defaults to Start / Shape / Sound. */
  steps?: FlowStepperStep[];
}) {
  const steps: FlowStepperStep[] =
    stepsProp ?? CREATE_STEPS.map((s) => ({ id: s.id, label: s.label }));
  const current = stepIndexOf(steps, String(step));
  const showShapeSkipped =
    !stepsProp && shapeSkipped && step === "sound";

  /**
   * Mobile page step bar (consciously-mobile-floating-nav): equal
   * segments — navy line for done, gold for current, muted for later.
   */
  if (!compact) {
    return (
      <nav aria-label="Steps" className="flex w-full items-start gap-2">
        {steps.map((s, i) => {
          const skipped = showShapeSkipped && s.id === "shape";
          const done = !skipped && i < current;
          const active = i === current;
          const clickable =
            Boolean(onStepClick) && (i <= current || skipped);
          const ariaLabel = skipped ? `${s.label} · skipped` : s.label;
          return (
            <button
              key={s.id}
              type="button"
              disabled={!clickable}
              onClick={() => onStepClick?.(s.id)}
              aria-label={ariaLabel}
              aria-current={active ? "step" : undefined}
              className={`flex min-w-0 flex-1 flex-col items-center gap-1 ${
                clickable ? "cursor-pointer" : "cursor-default"
              }`}
            >
              <span
                aria-hidden
                className="flex h-[3px] w-full items-center justify-center"
              >
                <span
                  className={`h-[3px] w-[72%] max-w-[3.25rem] rounded-full ${
                    active
                      ? "bg-accent"
                      : done
                        ? "bg-[var(--deep,#0f1b2d)]"
                        : "bg-foreground/20"
                  }`}
                />
              </span>
              <span
                className={`w-full truncate text-center text-[13px] leading-tight ${
                  active
                    ? "font-semibold text-foreground"
                    : "font-normal text-muted"
                }`}
              >
                {s.label}
                {skipped ? (
                  <span className="font-normal text-muted"> · skipped</span>
                ) : null}
              </span>
            </button>
          );
        })}
      </nav>
    );
  }

  return (
    <div className="flex w-max max-w-full justify-center">
      <nav
        aria-label="Steps"
        className="flex min-w-0 items-center gap-1.5 sm:gap-2"
      >
        {steps.map((s, i) => {
          const skipped = showShapeSkipped && s.id === "shape";
          const done = !skipped && i < current;
          const active = i === current;
          const clickable =
            Boolean(onStepClick) && (i <= current || skipped);
          const lit = active || done;
          const hasLine = i < steps.length - 1;
          const label = skipped ? "Shape · skipped" : s.label;
          const n =
            CREATE_STEPS.find((c) => c.id === s.id)?.n ?? i + 1;
          return (
            <div
              key={s.id}
              className="flex shrink-0 items-center gap-1.5 sm:gap-2"
            >
              <button
                type="button"
                disabled={!clickable}
                onClick={() => onStepClick?.(s.id)}
                aria-label={label}
                className={`flex items-center gap-1 sm:gap-1.5 ${
                  clickable ? "cursor-pointer" : "cursor-default"
                }`}
                aria-current={active ? "step" : undefined}
              >
                <span
                  className={`hidden h-6 w-6 shrink-0 items-center justify-center rounded-full border text-[11px] font-semibold sm:flex ${
                    skipped
                      ? "border-[rgb(246_241_231_/_0.35)] bg-transparent text-nav-muted"
                      : lit
                        ? "header-gold-sunlit-fill border-transparent text-on-accent"
                        : "border-[rgb(246_241_231_/_0.35)] bg-transparent text-nav-muted"
                  }`}
                >
                  {done ? (
                    <svg
                      viewBox="0 0 16 16"
                      className="h-3 w-3"
                      fill="none"
                      aria-hidden
                    >
                      <path
                        d="M3.5 8.5 6.5 11.5 12.5 4.5"
                        stroke="currentColor"
                        strokeWidth="2"
                        strokeLinecap="round"
                        strokeLinejoin="round"
                      />
                    </svg>
                  ) : (
                    n
                  )}
                </span>
                <span
                  className={`text-[13px] sm:hidden ${
                    skipped
                      ? "font-normal text-nav-muted"
                      : lit
                        ? "header-gold-sunlit font-bold"
                        : "font-normal text-nav-muted"
                  }`}
                >
                  {label}
                </span>
                <span
                  className={`hidden text-[13px] sm:inline ${
                    skipped
                      ? "font-normal text-nav-muted"
                      : lit
                        ? "font-bold text-nav-foreground"
                        : "font-normal text-nav-muted"
                  }`}
                >
                  {label}
                </span>
              </button>
              {hasLine ? (
                <span
                  aria-hidden
                  className={`h-px w-3 shrink-0 rounded-full sm:w-5 ${
                    done
                      ? "header-gold-sunlit-fill"
                      : "bg-[rgb(246_241_231_/_0.28)]"
                  }`}
                />
              ) : null}
            </div>
          );
        })}
      </nav>
    </div>
  );
}
