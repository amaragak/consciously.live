/**
 * Default mountain vision-board picture after the first Photos of you upload.
 * Illustrated likeness from the user's photo — no life area, no remake after delete.
 * (consciously-vision-board-default-picture)
 */

import {
  boardVisionItems,
  loadIdeateVisionBoardStore,
  moveVisionItemToArea,
  pickVisionSwatchColor,
  placeVisionItemInComposeSlot,
  saveIdeateVisionBoardStoreLocal,
  shortCaption,
  showStylePicture,
  upsertVisionBoardItem,
  visionHowYouLook,
  visionLabelFromPrompt,
  visionSelfReferences,
  type VisionBoardItem,
  type VisionStylePicture,
} from "@/lib/ideate-vision-board";
import { flushIdeateCloudNow } from "@/lib/ideate-cloud";
import { isMedimadeSessionActive } from "@/lib/auth-session";
import { generateVisionBoardScene } from "@/lib/medimade-api";
import { DEFAULT_HERO_VISION_PROMPT } from "@/lib/story-slideshow";

function newTileId(): string {
  if (typeof crypto !== "undefined" && "randomUUID" in crypto) {
    return `tile_${crypto.randomUUID()}`;
  }
  return `tile_${Date.now().toString(36)}`;
}

/**
 * Prior free-hero scene strings. Changing DEFAULT_HERO_VISION_PROMPT must not
 * make an existing free hero "missing" and trigger a second skipAllowance generate.
 */
const LEGACY_DEFAULT_HERO_USER_IDEAS = [
  "Me sitting on a rocky ridge, seen from slightly behind and to one side with my face visible in three-quarter profile, looking out over a wide valley with a winding river at golden hour",
  "Me sitting on a rocky ridge, seen from slightly behind and to one side with my face visible in three-quarter profile, looking out over a wide valley with a winding river at golden hour.",
] as const;

export function isDefaultHeroVisionItem(item: VisionBoardItem): boolean {
  /* Likeness seed sets userIdea to the default hero prompt; manifesto seed does not. */
  const idea = item.userIdea?.trim() ?? "";
  if (!idea) return false;
  if (idea === DEFAULT_HERO_VISION_PROMPT) return true;
  if (LEGACY_DEFAULT_HERO_USER_IDEAS.some((legacy) => legacy === idea)) return true;
  /* Stable guest / seed id — never re-seed when this tile already exists. */
  if (item.id === "guest-vb-hero") return true;
  return false;
}

/** Prefer the current-prompt hero; otherwise the newest matching free hero. */
export function findDefaultHeroVisionItem(
  items: readonly VisionBoardItem[],
): VisionBoardItem | undefined {
  const matches = items.filter(isDefaultHeroVisionItem);
  if (!matches.length) return undefined;
  const current = matches.find(
    (item) => (item.userIdea?.trim() ?? "") === DEFAULT_HERO_VISION_PROMPT,
  );
  if (current) return current;
  return matches.slice().sort((a, b) =>
    (b.createdAt ?? "").localeCompare(a.createdAt ?? ""),
  )[0];
}

/** True when this account still needs the free likeness mountain picture. */
export function needsDefaultHeroPicture(): boolean {
  if (!isMedimadeSessionActive()) return false;
  const store = loadIdeateVisionBoardStore();
  if (store.defaultHeroSeeded) return false;
  if (!visionSelfReferences(store).length) return false;
  if (store.items.some(isDefaultHeroVisionItem)) {
    saveIdeateVisionBoardStoreLocal({ ...store, defaultHeroSeeded: true });
    return false;
  }
  return true;
}

/**
 * Generate the default mountain picture from Photos of you (skipAllowance).
 * Caller shows Creating… with `tileId` and clears it on settle.
 */
export async function seedDefaultHeroPicture(opts?: {
  tileId?: string;
}): Promise<VisionBoardItem | null> {
  if (!needsDefaultHeroPicture()) return null;
  const store = loadIdeateVisionBoardStore();
  const selves = visionSelfReferences(store);
  const primary = selves[0]!;
  const referenceKey = primary.key?.trim();
  if (!referenceKey) return null;

  const howYouLook = visionHowYouLook(store);
  const result = await generateVisionBoardScene({
    prompt: DEFAULT_HERO_VISION_PROMPT,
    referenceKey,
    mimeType: primary.mimeType || "image/jpeg",
    style: "illustrated",
    skipAllowance: true,
    ...(howYouLook ? { howYouLook } : {}),
    selfReferences: selves.slice(1, 3).map((s) => ({
      ...(s.key ? { referenceKey: s.key } : {}),
      mimeType: s.mimeType || "image/jpeg",
    })),
  });
  if (!result.url) throw new Error("Generated image did not sync to the cloud.");

  const finalPrompt = result.prompt?.trim() || DEFAULT_HERO_VISION_PROMPT;
  const caption =
    result.caption?.trim() ||
    DEFAULT_HERO_VISION_PROMPT.replace(/[.]+$/g, "");
  const id = opts?.tileId || newTileId();
  const item: VisionBoardItem = {
    id,
    color: pickVisionSwatchColor(finalPrompt),
    label: visionLabelFromPrompt(finalPrompt),
    kind: "image",
    imageUrl: result.url,
    ...(result.key ? { mediaKey: result.key } : {}),
    prompt: finalPrompt,
    userIdea: DEFAULT_HERO_VISION_PROMPT,
    caption: caption || shortCaption(DEFAULT_HERO_VISION_PROMPT),
    captionVoice: true,
    captionTidied: true,
    imageStyle: "illustrated",
    createdAt: new Date().toISOString(),
  };
  const picture: VisionStylePicture = {
    ...(item.imageUrl ? { imageUrl: item.imageUrl } : {}),
    ...(item.mediaKey ? { mediaKey: item.mediaKey } : {}),
  };
  const stamped = showStylePicture(
    { ...item, styles: { illustrated: picture } },
    "illustrated",
    picture,
  );

  let next = upsertVisionBoardItem(loadIdeateVisionBoardStore(), stamped);
  next = { ...next, defaultHeroSeeded: true, imageStyle: "illustrated" };
  next = moveVisionItemToArea(next, stamped.id, null, 0, []);
  const placed = next.items.find((row) => row.id === stamped.id);
  if (placed && typeof placed.boardOrder !== "number") {
    next = placeVisionItemInComposeSlot(next, stamped.id, 0);
  }
  saveIdeateVisionBoardStoreLocal(next);
  try {
    await flushIdeateCloudNow();
  } catch {
    /* local already saved */
  }
  try {
    const { notifyIdeateStoreChanged } = await import("@/lib/ideate-cloud");
    notifyIdeateStoreChanged();
  } catch {
    /* */
  }
  return next.items.find((row) => row.id === stamped.id) ?? stamped;
}

/** Fire-and-forget after the first Photos of you lands (legacy entry). */
export async function maybeSeedDefaultHeroPicture(opts: {
  /** True when the store had no Photos of you before this upload. */
  wasEmpty: boolean;
}): Promise<VisionBoardItem | null> {
  if (!opts.wasEmpty) return null;
  if (!needsDefaultHeroPicture()) return null;
  try {
    return await seedDefaultHeroPicture();
  } catch (e) {
    console.warn("[vision] default hero seed failed", e);
    return null;
  }
}

/**
 * When the user has a manifesto but no life areas yet, seed one mountain-style
 * vision tile from the manifesto (no likeness). Does not remake after delete.
 * Must not set defaultHeroSeeded — that flag is for the Photos-of-you likeness hero.
 */
export async function maybeSeedManifestoMountainPicture(opts: {
  manifestoText: string;
  hasLifeAreas: boolean;
}): Promise<void> {
  if (opts.hasLifeAreas) return;
  const manifesto = opts.manifestoText.trim();
  if (!manifesto) return;
  const store = loadIdeateVisionBoardStore();
  if (store.defaultHeroSeeded) return;
  if (store.items.some((item) => item.kind === "image")) return;
  if (!isMedimadeSessionActive()) return;

  const prompt = `${DEFAULT_HERO_VISION_PROMPT}. Atmosphere that fits this manifesto: ${manifesto.slice(0, 280)}`;

  try {
    const result = await generateVisionBoardScene({
      prompt,
      style: "illustrated",
      skipLikeness: true,
      skipAllowance: true,
    });
    if (!result.url) return;

    const finalPrompt = result.prompt?.trim() || prompt;
    const caption =
      result.caption?.trim() ||
      DEFAULT_HERO_VISION_PROMPT.replace(/[.]+$/g, "");
    const id = newTileId();
    const item: VisionBoardItem = {
      id,
      color: pickVisionSwatchColor(finalPrompt),
      label: visionLabelFromPrompt(finalPrompt),
      kind: "image",
      imageUrl: result.url,
      ...(result.key ? { mediaKey: result.key } : {}),
      prompt: finalPrompt,
      userIdea: manifesto.slice(0, 200),
      caption: caption || shortCaption(DEFAULT_HERO_VISION_PROMPT),
      captionVoice: true,
      captionTidied: true,
      imageStyle: "illustrated",
      createdAt: new Date().toISOString(),
    };
    const picture: VisionStylePicture = {
      ...(item.imageUrl ? { imageUrl: item.imageUrl } : {}),
      ...(item.mediaKey ? { mediaKey: item.mediaKey } : {}),
    };
    const stamped = showStylePicture(
      { ...item, styles: { illustrated: picture } },
      "illustrated",
      picture,
    );

    let next = upsertVisionBoardItem(loadIdeateVisionBoardStore(), stamped);
    next = { ...next, imageStyle: "illustrated" };
    next = moveVisionItemToArea(next, stamped.id, null, 0, []);
    const placed = next.items.find((row) => row.id === stamped.id);
    if (placed && typeof placed.boardOrder !== "number") {
      next = placeVisionItemInComposeSlot(next, stamped.id, 0);
    }
    saveIdeateVisionBoardStoreLocal(next);
    try {
      await flushIdeateCloudNow();
    } catch {
      /* local already saved */
    }
  } catch (e) {
    console.warn("[vision] manifesto mountain seed failed", e);
  }
}

/** Keep likeness hero on the board if it lost boardOrder (no generate). */
export function ensureDefaultHeroOnBoard(): boolean {
  const store = loadIdeateVisionBoardStore();
  const hero = findDefaultHeroVisionItem(store.items);
  if (!hero || !hero.imageUrl?.trim()) return false;
  if (boardVisionItems(store.items).some((item) => item.id === hero.id)) {
    return false;
  }
  let next = moveVisionItemToArea(store, hero.id, null, 0, []);
  if (!boardVisionItems(next.items).some((item) => item.id === hero.id)) {
    next = placeVisionItemInComposeSlot(next, hero.id, 0);
  }
  if (!boardVisionItems(next.items).some((item) => item.id === hero.id)) {
    return false;
  }
  saveIdeateVisionBoardStoreLocal({ ...next, defaultHeroSeeded: true });
  return true;
}
