/**
 * Remember a foundations pin choice while the user adds the missing part
 * (consciously-manifest-hero-pins-v2 / home-hero-pins).
 */

import {
  readAccountLocalStorage,
  removeAccountLocalStorage,
  writeAccountLocalStorage,
} from "@/lib/account-scoped-storage";

const LS_KEY = "mm_pending_foundation_pin_v1";

export type PendingFoundationPinTarget = "manifest" | "home";

export type PendingFoundationPinOption =
  | "daily_quote"
  | "fixed_quote"
  | "daily_question"
  | "values";

export type PendingFoundationPin = {
  target: PendingFoundationPinTarget;
  option: PendingFoundationPinOption;
  /** Foundations hash: values | words | questions */
  part: "values" | "words" | "questions";
};

export function readPendingFoundationPin(): PendingFoundationPin | null {
  try {
    const raw = readAccountLocalStorage(LS_KEY);
    if (!raw) return null;
    const o = JSON.parse(raw) as Partial<PendingFoundationPin>;
    if (o.target !== "manifest" && o.target !== "home") return null;
    if (
      o.option !== "daily_quote" &&
      o.option !== "fixed_quote" &&
      o.option !== "daily_question" &&
      o.option !== "values"
    ) {
      return null;
    }
    if (o.part !== "values" && o.part !== "words" && o.part !== "questions") {
      return null;
    }
    return { target: o.target, option: o.option, part: o.part };
  } catch {
    return null;
  }
}

export function writePendingFoundationPin(next: PendingFoundationPin): void {
  try {
    writeAccountLocalStorage(LS_KEY, JSON.stringify(next));
  } catch {
    /* */
  }
}

export function clearPendingFoundationPin(): void {
  try {
    removeAccountLocalStorage(LS_KEY);
  } catch {
    /* */
  }
}

export function foundationsHrefForPending(part: PendingFoundationPin["part"]): string {
  return `/manifest/foundations#${part}`;
}
