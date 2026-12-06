/**
 * How do you want to set this up? — chat vs form
 * (consciously-heal-setup-choice-form).
 */

import { ClipboardList, MessageCircle } from "lucide-react";
import { SelectChevron } from "@/components/select-chevron";
import { HEAL_SETUP_GOLD } from "@/lib/heal-setup-kinds";

export function HealSetupChoice({
  onTalk,
  onForm,
}: {
  onTalk: () => void;
  onForm: () => void;
}) {
  return (
    <div className="mx-auto flex w-full max-w-3xl flex-col px-4 pb-10 pt-2 sm:px-6">
      <h1 className="font-display text-[26px] leading-tight text-foreground lg:text-[30px]">
        How do you want to set this up?
      </h1>
      <p className="mt-2 text-[15px] leading-snug text-muted">
        {/* Was: "…afterwards in Details" (consciously-heal-hero-colour-edit). */}
        Either way, you can change anything afterwards in Edit.
      </p>
      <ul className="mt-6 space-y-3">
        <li>
          <button
            type="button"
            onClick={onTalk}
            className="flex w-full cursor-pointer items-center gap-3.5 rounded-2xl border border-border bg-card px-4 py-4 text-left shadow-[0_2px_10px_rgb(15_27_45_/_0.04)]"
          >
            <span
              className="grid size-11 shrink-0 place-items-center rounded-full"
              style={{ backgroundColor: "rgb(200 164 106 / 0.16)" }}
            >
              <MessageCircle
                className="size-5"
                style={{ color: HEAL_SETUP_GOLD }}
                strokeWidth={1.85}
                aria-hidden
              />
            </span>
            <span className="min-w-0 flex-1">
              <span className="flex flex-wrap items-center gap-2">
                <span className="text-[16px] font-semibold text-foreground">
                  Talk it through
                </span>
                <span
                  className="rounded-full px-2 py-0.5 text-[11px] font-semibold"
                  style={{
                    color: HEAL_SETUP_GOLD,
                    backgroundColor: "rgb(200 164 106 / 0.14)",
                  }}
                >
                  Recommended
                </span>
              </span>
              <span className="mt-0.5 block text-[13px] leading-snug text-muted">
                A short chat that asks one thing at a time. Type or dictate your
                answers.
              </span>
            </span>
            <SelectChevron direction="right" />
          </button>
        </li>
        <li>
          <button
            type="button"
            onClick={onForm}
            className="flex w-full cursor-pointer items-center gap-3.5 rounded-2xl border border-border bg-card px-4 py-4 text-left shadow-[0_2px_10px_rgb(15_27_45_/_0.04)]"
          >
            <span
              className="grid size-11 shrink-0 place-items-center rounded-full"
              style={{ backgroundColor: "rgb(200 164 106 / 0.16)" }}
            >
              <ClipboardList
                className="size-5"
                style={{ color: HEAL_SETUP_GOLD }}
                strokeWidth={1.85}
                aria-hidden
              />
            </span>
            <span className="min-w-0 flex-1">
              <span className="text-[16px] font-semibold text-foreground">
                Fill it in yourself
              </span>
              <span className="mt-0.5 block text-[13px] leading-snug text-muted">
                Answer the main questions on one page. Type or dictate. We work
                out the rest, then you check it.
              </span>
            </span>
            <SelectChevron direction="right" />
          </button>
        </li>
      </ul>
    </div>
  );
}
