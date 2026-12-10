/**
 * Story slideshow — section life-area tags, chunk start times, two-line pages,
 * and picture selection for the vision-board story player.
 */

import {
  loadIdeateVisionBoardStore,
  visionAreaId,
  type VisionBoardItem,
} from "@/lib/ideate-vision-board";
import {
  loadManifestoStoryStore,
  saveManifestoStoryStore,
  versionSections,
  type StoryVersion,
  type StoryVersionSection,
} from "@/lib/manifesto-story";
import {
  scriptChunksFromLibraryItem,
  scriptChunksHaveTimings,
  type ScriptChunk,
} from "@/lib/library-meditation-detail";
import type { LibraryMeditationItem } from "@/lib/medimade-api";
import { streamPlanCoachReply } from "@/lib/plan-claude";
import type { PlanDream } from "@/lib/plan-dreams";

export type StorySlideshowSection = {
  index: number;
  heading: string;
  text: string;
  lifeAreaId: string | null;
  lifeAreaTitle: string | null;
  /** Absolute audio start (seconds). */
  startSec: number;
  /** Absolute audio end (seconds) — next section start or duration. */
  endSec: number;
};

export type StoryTextPage = {
  text: string;
  /** Share of the parent chunk’s duration (by character count). */
  weight: number;
};

/** True when the board has at least one picture (slideshow can open). */
export function visionBoardHasPictures(
  items: VisionBoardItem[] = loadIdeateVisionBoardStore().items,
): boolean {
  return items.some(
    (item) =>
      Boolean(item.imageUrl?.trim()) ||
      Boolean(item.mediaId?.trim()) ||
      Boolean(item.mediaKey?.trim()) ||
      Boolean(item.styles?.illustrated?.imageUrl) ||
      Boolean(item.styles?.realistic?.imageUrl),
  );
}

/** Pictures tagged to a life area (first id wins), board order then created. */
export function visionPicturesForLifeArea(
  lifeAreaId: string | null,
  items: VisionBoardItem[] = loadIdeateVisionBoardStore().items,
): VisionBoardItem[] {
  const withUrl = items.filter((item) => visionItemHasDisplayUrl(item));
  if (lifeAreaId) {
    const tagged = withUrl.filter((item) => visionAreaId(item) === lifeAreaId);
    if (tagged.length) return sortVisionPictures(tagged);
  }
  const untagged = withUrl.filter((item) => !visionAreaId(item));
  if (untagged.length) return sortVisionPictures(untagged);
  return sortVisionPictures(withUrl);
}

function visionItemHasDisplayUrl(item: VisionBoardItem): boolean {
  return Boolean(
    item.imageUrl?.trim() ||
      item.styles?.illustrated?.imageUrl?.trim() ||
      item.styles?.realistic?.imageUrl?.trim() ||
      item.mediaId?.trim() ||
      item.mediaKey?.trim(),
  );
}

function sortVisionPictures(items: VisionBoardItem[]): VisionBoardItem[] {
  return [...items].sort((a, b) => {
    const ao = typeof a.boardOrder === "number" ? a.boardOrder : 999;
    const bo = typeof b.boardOrder === "number" ? b.boardOrder : 999;
    if (ao !== bo) return ao - bo;
    return (a.createdAt ?? "").localeCompare(b.createdAt ?? "");
  });
}

export function visionPictureUrl(
  item: VisionBoardItem,
  tileUrls?: Record<string, string>,
): string {
  const fromTiles = tileUrls?.[item.id]?.trim();
  if (fromTiles) return fromTiles;
  return (
    item.imageUrl?.trim() ||
    item.styles?.illustrated?.imageUrl?.trim() ||
    item.styles?.realistic?.imageUrl?.trim() ||
    ""
  );
}

/** First vision-board picture URL for a life-area meditation cover. */
export function firstVisionArtworkForLifeArea(
  lifeAreaId: string | null | undefined,
): string | null {
  const id = lifeAreaId?.trim();
  if (!id) return null;
  const pics = visionPicturesForLifeArea(id);
  for (const pic of pics) {
    if (visionAreaId(pic) !== id) continue;
    const url = visionPictureUrl(pic);
    if (url) return url;
  }
  return null;
}

/**
 * Tag each prepared section with a life area (or none) via a cheap Haiku call.
 * Opening/closing usually come back as none.
 */
export async function tagStorySectionsWithLifeAreas(
  sections: StoryVersionSection[],
  lifeAreas: Array<Pick<PlanDream, "id" | "title" | "visionText">>,
): Promise<StoryVersionSection[]> {
  if (!sections.length) return sections;
  if (!lifeAreas.length) {
    return sections.map((s) => ({ ...s, lifeAreaId: null }));
  }

  const areaLines = lifeAreas
    .map((a, i) => {
      const vision = a.visionText?.trim() ? ` — ${a.visionText.trim().slice(0, 120)}` : "";
      return `${i + 1}. id=${a.id} title=${a.title.trim()}${vision}`;
    })
    .join("\n");
  const sectionLines = sections
    .map((s, i) => `${i + 1}. [${s.heading}]\n${s.text.trim().slice(0, 600)}`)
    .join("\n\n");

  const raw = await streamPlanCoachReply(
    [
      {
        role: "user",
        content:
          "Tag each story narration section with the life area it is mainly about, or none.\n" +
          "Match on what the section says vs the user's life areas — not on prompt ids.\n" +
          "Openings and closings are usually none.\n" +
          "Reply with ONLY a JSON array of strings, one per section in order: either a life area id or \"none\".\n\n" +
          `Life areas:\n${areaLines}\n\nSections:\n${sectionLines}`,
      },
    ],
    () => undefined,
  );

  const ids = parseTagReply(raw, lifeAreas.map((a) => a.id), sections.length);
  return sections.map((s, i) => ({
    ...s,
    lifeAreaId: ids[i] ?? null,
  }));
}

function parseTagReply(
  raw: string,
  validIds: string[],
  expected: number,
): Array<string | null> {
  const valid = new Set(validIds);
  const out: Array<string | null> = Array.from({ length: expected }, () => null);
  const start = raw.indexOf("[");
  const end = raw.lastIndexOf("]");
  if (start < 0 || end <= start) return out;
  try {
    const parsed = JSON.parse(raw.slice(start, end + 1)) as unknown;
    if (!Array.isArray(parsed)) return out;
    for (let i = 0; i < expected; i++) {
      const v = parsed[i];
      if (typeof v !== "string") continue;
      const t = v.trim();
      if (!t || /^none$/i.test(t) || t === "-" || t === "null") {
        out[i] = null;
      } else if (valid.has(t)) {
        out[i] = t;
      } else {
        const byTitle = [...valid].find(
          (id) => id.toLowerCase() === t.toLowerCase(),
        );
        out[i] = byTitle ?? null;
      }
    }
  } catch {
    /* leave nulls */
  }
  return out;
}

/**
 * Assign each section’s startMs from timed script chunks by walking section
 * text against chunk text in order. A section starts at its first chunk.
 */
export function assignSectionStartTimes(
  sections: StoryVersionSection[],
  chunks: ScriptChunk[],
): StoryVersionSection[] {
  if (!sections.length) return sections;
  if (!scriptChunksHaveTimings(chunks)) {
    return sections.map((s, i) => ({
      ...s,
      startMs: i === 0 ? 0 : s.startMs,
    }));
  }

  const norm = (t: string) => t.toLowerCase().replace(/\s+/g, " ").trim();
  let chunkIdx = 0;
  return sections.map((section, sectionIndex) => {
    const needle = norm(section.text).slice(0, 80);
    let startMs =
      typeof chunks[chunkIdx]?.startMs === "number"
        ? chunks[chunkIdx]!.startMs!
        : sectionIndex === 0
          ? 0
          : (chunks[chunks.length - 1]?.startMs ?? 0);

    if (needle) {
      for (let i = chunkIdx; i < chunks.length; i++) {
        const hay = norm(chunks[i]!.text);
        if (hay.includes(needle.slice(0, 40)) || needle.includes(hay.slice(0, 40))) {
          startMs = chunks[i]!.startMs!;
          chunkIdx = i;
          break;
        }
      }
    }

    // Advance past this section’s approximate character share.
    const sectionChars = Math.max(1, section.text.replace(/\s+/g, " ").trim().length);
    let covered = 0;
    while (chunkIdx < chunks.length && covered < sectionChars * 0.85) {
      covered += chunks[chunkIdx]!.text.replace(/\s+/g, " ").trim().length;
      chunkIdx += 1;
    }

    return { ...section, startMs };
  });
}

/** Build playback sections with absolute start/end seconds. */
export function buildSlideshowSections(
  version: StoryVersion,
  lifeAreas: Array<Pick<PlanDream, "id" | "title">>,
  durationSec: number,
): StorySlideshowSection[] {
  const sections = versionSections(version);
  if (!sections.length) {
    return [
      {
        index: 0,
        heading: "Opening",
        text: version.thirdPersonText.trim(),
        lifeAreaId: null,
        lifeAreaTitle: null,
        startSec: 0,
        endSec: Math.max(durationSec, 1),
      },
    ];
  }

  const titled = new Map(lifeAreas.map((a) => [a.id, a.title.trim()] as const));
  const starts = sections.map((s, i) => {
    if (typeof s.startMs === "number" && s.startMs >= 0) return s.startMs / 1000;
    // Untagged legacy: even split across the timeline.
    return (i / sections.length) * Math.max(durationSec, 1);
  });

  return sections.map((s, i) => {
    const startSec = starts[i] ?? 0;
    const endSec =
      i + 1 < starts.length
        ? Math.max(starts[i + 1]!, startSec + 0.25)
        : Math.max(durationSec, startSec + 0.25);
    const lifeAreaId = s.lifeAreaId?.trim() || null;
    return {
      index: i,
      heading: s.heading,
      text: s.text,
      lifeAreaId,
      lifeAreaTitle: lifeAreaId ? titled.get(lifeAreaId) ?? null : null,
      startSec,
      endSec,
    };
  });
}

/**
 * Split a narration chunk into pages that each fit two lines at `maxWidthPx`
 * using the panel’s font. Breaks at sentence ends, then commas / "and", else mid-clause.
 */
export function paginateChunkToTwoLines(
  chunkText: string,
  measure: (text: string) => number,
  maxWidthPx: number,
): StoryTextPage[] {
  const text = chunkText.replace(/\s+/g, " ").trim();
  if (!text) return [];
  if (measure(text) <= maxWidthPx * 2.02) {
    return [{ text, weight: Math.max(1, text.length) }];
  }

  const pages: string[] = [];
  let rest = text;
  while (rest) {
    const page = takeTwoLinePage(rest, measure, maxWidthPx);
    pages.push(page);
    rest = rest.slice(page.length).replace(/^\s+/, "");
  }
  return pages.map((p) => ({ text: p, weight: Math.max(1, p.length) }));
}

function takeTwoLinePage(
  text: string,
  measure: (text: string) => number,
  maxWidthPx: number,
): string {
  if (measure(text) <= maxWidthPx * 2.02) return text;

  // Grow word-by-word until two lines would overflow, then back up to a break.
  const words = text.split(" ");
  let lo = 1;
  let hi = words.length;
  while (lo < hi) {
    const mid = Math.ceil((lo + hi) / 2);
    const candidate = words.slice(0, mid).join(" ");
    if (fitsTwoLines(candidate, measure, maxWidthPx)) lo = mid;
    else hi = mid - 1;
  }
  let cut = Math.max(1, lo);
  let page = words.slice(0, cut).join(" ");

  // Prefer sentence / comma / "and" breaks inside the page.
  const better = preferBreak(page);
  if (better && better.length >= Math.min(12, page.length)) {
    page = better;
  }
  return page.trim();
}

function fitsTwoLines(
  text: string,
  measure: (text: string) => number,
  maxWidthPx: number,
): boolean {
  // Soft wrap into at most two lines of maxWidthPx.
  const words = text.split(" ");
  let line = "";
  let lines = 1;
  for (const w of words) {
    const next = line ? `${line} ${w}` : w;
    if (measure(next) <= maxWidthPx) {
      line = next;
    } else {
      lines += 1;
      if (lines > 2) return false;
      line = w;
      if (measure(line) > maxWidthPx) return false;
    }
  }
  return true;
}

function preferBreak(page: string): string | null {
  const sentence = Math.max(
    page.lastIndexOf(". "),
    page.lastIndexOf("! "),
    page.lastIndexOf("? "),
  );
  if (sentence >= 12) return page.slice(0, sentence + 1).trim();
  const andAt = page.toLowerCase().lastIndexOf(" and ");
  if (andAt >= 12) return page.slice(0, andAt).trim();
  const comma = page.lastIndexOf(", ");
  if (comma >= 12) return page.slice(0, comma + 1).trim();
  return null;
}

/** Active text page within a chunk from elapsed time (resyncs each chunk). */
export function activePageForChunk(
  pages: StoryTextPage[],
  chunkStartSec: number,
  chunkEndSec: number,
  nowSec: number,
): { index: number; page: StoryTextPage } {
  if (!pages.length) {
    return { index: 0, page: { text: "", weight: 1 } };
  }
  const dur = Math.max(0.05, chunkEndSec - chunkStartSec);
  const t = Math.min(Math.max(0, nowSec - chunkStartSec), dur);
  const total = pages.reduce((a, p) => a + p.weight, 0) || 1;
  let acc = 0;
  for (let i = 0; i < pages.length; i++) {
    acc += pages[i]!.weight / total;
    if (t <= acc * dur || i === pages.length - 1) {
      return { index: i, page: pages[i]! };
    }
  }
  return { index: pages.length - 1, page: pages[pages.length - 1]! };
}

/** Picture index within a section (equal share of section time). */
export function activePictureIndex(
  pictureCount: number,
  sectionStartSec: number,
  sectionEndSec: number,
  nowSec: number,
): number {
  if (pictureCount <= 1) return 0;
  const dur = Math.max(0.05, sectionEndSec - sectionStartSec);
  const t = Math.min(Math.max(0, nowSec - sectionStartSec), dur - 0.001);
  return Math.min(pictureCount - 1, Math.floor((t / dur) * pictureCount));
}

/**
 * Ensure a narrated version has life-area tags + startMs.
 * Safe to call on play / re-narrate for legacy rows.
 */
export async function ensureStorySlideshowMeta(opts: {
  version: StoryVersion;
  lifeAreas: Array<Pick<PlanDream, "id" | "title" | "visionText">>;
  libraryItem?: LibraryMeditationItem | null;
}): Promise<StoryVersion> {
  let sections = versionSections(opts.version);
  if (!sections.length) return opts.version;

  const needsTags = sections.some((s) => s.lifeAreaId === undefined);
  if (needsTags) {
    sections = await tagStorySectionsWithLifeAreas(sections, opts.lifeAreas);
  }

  const chunks = opts.libraryItem
    ? scriptChunksFromLibraryItem(opts.libraryItem)
    : [];
  const needsTimes =
    scriptChunksHaveTimings(chunks) &&
    sections.some((s) => typeof s.startMs !== "number");
  if (needsTimes) {
    sections = assignSectionStartTimes(sections, chunks);
  }

  const unchanged =
    sections.length === (opts.version.sections?.length ?? 0) &&
    sections.every((s, i) => {
      const prev = opts.version.sections?.[i];
      return (
        prev &&
        prev.lifeAreaId === s.lifeAreaId &&
        prev.startMs === s.startMs
      );
    });
  if (unchanged && opts.version.sections?.length) return opts.version;

  const next: StoryVersion = { ...opts.version, sections };
  const store = loadManifestoStoryStore();
  saveManifestoStoryStore({
    ...store,
    versions: store.versions.map((v) => (v.id === next.id ? next : v)),
    updatedAt: new Date().toISOString(),
  });
  return next;
}

export const DEFAULT_HERO_VISION_PROMPT =
  "Square 1:1. The person from the reference photo stands on a mountain summit at golden hour, waist-up, slightly left of centre, leaning one forearm on a small stacked-stone cairn on the right. Relaxed, quietly confident expression, gaze up and to the right toward the sun. Wearing an olive-green hooded outdoor jacket over a dark navy t-shirt, with dark backpack straps over both shoulders. Behind them, layered mountain ridges fade into warm haze, with a wide river valley winding through the right side and a low sun on the right horizon. Soft scattered clouds in a warm sky.";

/** Strip may open the slideshow when the story is playing and the board has pictures. */
export function canOpenStorySlideshow(
  trackS3Key: string | null | undefined,
): boolean {
  if (!trackS3Key || !visionBoardHasPictures()) return false;
  const store = loadManifestoStoryStore();
  return store.versions.some((v) => v.audioId === trackS3Key);
}
