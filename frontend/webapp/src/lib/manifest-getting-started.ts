/**
 * Manifest overview “Next step” + quiet “for now” lines
 * (consciously-manifest-getting-started + consciously-manifest-foundations).
 */

import { loadIdeateManifestoStore } from "@/lib/ideate-manifesto";
import { loadIdeateQuotesStore } from "@/lib/ideate-quotes";
import { loadIdeateReflectionQuestionsStore } from "@/lib/ideate-reflection-questions";
import { loadIdeateValuesStore } from "@/lib/ideate-values";
import { loadIdeateStore } from "@/lib/plan-ideate-store";

export type ManifestNextStepId =
  | "life_area"
  /* Commented out (manifest-foundations): values was a separate step.
  | "values"
  */
  | "foundations"
  | "manifesto";

export type ManifestNextStep = {
  id: ManifestNextStepId;
  title: string;
  feeds: string;
  /** Deep link / query. Callers may also open modals for life_area. */
  href: string;
};

export type ManifestFoundationPartId = "values" | "words" | "questions";

export type ManifestFoundationParts = {
  values: boolean;
  words: boolean;
  questions: boolean;
};

export type ManifestFilledBits = {
  lifeAreas: boolean;
  values: boolean;
  /** At least one item in every foundations part (values, words, questions). */
  foundations: boolean;
  manifesto: boolean;
  foundationParts: ManifestFoundationParts;
};

export function loadManifestFoundationParts(): ManifestFoundationParts {
  const values = loadIdeateValuesStore().values.filter((v) => v.text.trim());
  const words = loadIdeateQuotesStore().quotes.filter((q) => q.text.trim());
  const questions = loadIdeateReflectionQuestionsStore().questions.filter((q) =>
    q.text.trim(),
  );
  return {
    values: values.length > 0,
    words: words.length > 0,
    questions: questions.length > 0,
  };
}

export function loadManifestFilledBits(): ManifestFilledBits {
  const dreams = loadIdeateStore().dreams.filter((d) => !d.completedAt);
  const foundationParts = loadManifestFoundationParts();
  const foundations =
    foundationParts.values &&
    foundationParts.words &&
    foundationParts.questions;
  const manifesto = Boolean(loadIdeateManifestoStore().text.trim());
  return {
    lifeAreas: dreams.length > 0,
    values: foundationParts.values,
    foundations,
    manifesto,
    foundationParts,
  };
}

const PART_LABEL: Record<ManifestFoundationPartId, string> = {
  values: "values",
  words: "words to keep",
  questions: "questions",
};

const PART_ADD_TITLE: Record<ManifestFoundationPartId, string> = {
  values: "Add your values",
  words: "Add words to keep",
  questions: "Add your questions",
};

function missingFoundationParts(
  parts: ManifestFoundationParts,
): ManifestFoundationPartId[] {
  const out: ManifestFoundationPartId[] = [];
  if (!parts.values) out.push("values");
  if (!parts.words) out.push("words");
  if (!parts.questions) out.push("questions");
  return out;
}

function foundationsHref(firstEmpty: ManifestFoundationPartId | null): string {
  if (!firstEmpty) return "/manifest/foundations";
  return `/manifest/foundations#${firstEmpty}`;
}

/** First incomplete setup step, or null when life areas + foundations + manifesto are done. */
export function manifestNextStep(
  bits = loadManifestFilledBits(),
): ManifestNextStep | null {
  if (!bits.lifeAreas) {
    return {
      id: "life_area",
      title: "Add your first life area",
      feeds: "Your story, vision board and affirmations are built from these",
      href: "/manifest?new=1",
    };
  }

  /*
   * Commented out (manifest-foundations): separate "Add your values" step.
   * Values are part of foundations now.
   *
   * if (!bits.values) {
   *   return {
   *     id: "values",
   *     title: "Add your values",
   *     feeds: "Shapes your story and affirmations",
   *     href: "/manifest#manifest-foundations-mobile-heading",
   *   };
   * }
   */

  const missing = missingFoundationParts(bits.foundationParts);
  if (missing.length > 0) {
    const filled = 3 - missing.length;
    const first = missing[0]!;
    if (missing.length === 1) {
      return {
        id: "foundations",
        title: PART_ADD_TITLE[first],
        feeds: "Makes your affirmations more personal",
        href: foundationsHref(first),
      };
    }
    return {
      id: "foundations",
      title: "Finish your foundations",
      feeds: `${filled} of 3 done · Add ${joinMissing(
        missing.map((id) => PART_LABEL[id]),
      )}`,
      href: foundationsHref(first),
    };
  }

  if (!bits.manifesto) {
    return {
      id: "manifesto",
      title: "Write your manifesto",
      feeds: "Shapes your story and affirmations",
      href: "/manifest?write=1",
    };
  }
  return null;
}

function joinMissing(parts: string[]): string {
  if (parts.length === 0) return "";
  if (parts.length === 1) return parts[0]!;
  if (parts.length === 2) return `${parts[0]} and ${parts[1]}`;
  return `${parts.slice(0, -1).join(", ")} and ${parts[parts.length - 1]}`;
}

/**
 * Affirmations list banner. Null once foundations, manifesto and life areas
 * are all present. "Foundations" here means any foundation part.
 */
export function affirmationsForNowLine(
  bits = loadManifestFilledBits(),
): { text: string; href: string } | null {
  const hasFoundationsSection =
    bits.foundationParts.values ||
    bits.foundationParts.words ||
    bits.foundationParts.questions;
  const nothing =
    !bits.lifeAreas && !hasFoundationsSection && !bits.manifesto;

  const firstHref = !bits.lifeAreas
    ? "/manifest?new=1"
    : !bits.foundations
      ? foundationsHref(missingFoundationParts(bits.foundationParts)[0] ?? null)
      : "/manifest?write=1";

  if (nothing) {
    return {
      text: "These are general for now. Fill in your foundations, manifesto and life areas to make them about you.",
      href: firstHref,
    };
  }

  const packMissing: string[] = [];
  if (!bits.foundations) packMissing.push("foundations");
  if (!bits.manifesto) packMissing.push("manifesto");
  if (!bits.lifeAreas) packMissing.push("life areas");
  if (packMissing.length === 0) return null;

  return {
    text: `Add your ${joinMissing(packMissing)} to make these more about you.`,
    href: firstHref,
  };
}

/** Story page banner when there are no life areas (and manifesto/values can feed it). */
export function storyForNowLine(
  bits = loadManifestFilledBits(),
): { text: string; href: string } | null {
  if (bits.lifeAreas) return null;
  if (!bits.manifesto && !bits.values) return null;
  return {
    text: "Written from your manifesto for now. Add life areas to make it more specific.",
    href: "/manifest?new=1",
  };
}

/** Vision board banner when there are no life areas (and manifesto can feed it). */
export function visionBoardForNowLine(
  bits = loadManifestFilledBits(),
): { text: string; href: string } | null {
  if (bits.lifeAreas) return null;
  if (!bits.manifesto) return null;
  return {
    text: "Made from your manifesto for now. Add life areas to get a picture for each one.",
    href: "/manifest?new=1",
  };
}
