/**
 * Default mountain vision-board picture after the first Photos of you upload.
 * Illustrated style, no life area, no remake after delete (store flag).
 */

import {
  loadIdeateVisionBoardStore,
  moveVisionItemToArea,
  pickVisionSwatchColor,
  placeVisionItemInComposeSlot,
  saveIdeateVisionBoardStoreLocal,
  shortCaption,
  showStylePicture,
  upsertVisionBoardItem,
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

/** Fire-and-forget after the first Photos of you lands. */
export async function maybeSeedDefaultHeroPicture(opts: {
  /** True when the store had no Photos of you before this upload. */
  wasEmpty: boolean;
}): Promise<void> {
  if (!opts.wasEmpty) return;
  const store = loadIdeateVisionBoardStore();
  if (store.defaultHeroSeeded) return;
  const selves = visionSelfReferences(store);
  if (!selves.length) return;
  if (!isMedimadeSessionActive()) {
    // Guest: still mark so we don't loop; generate needs signed-in cloud media.
    saveIdeateVisionBoardStoreLocal({ ...store, defaultHeroSeeded: true });
    return;
  }

  const primary = selves[0]!;
  const referenceKey = primary.key?.trim();
  if (!referenceKey) return;

  try {
    const result = await generateVisionBoardScene({
      prompt: DEFAULT_HERO_VISION_PROMPT,
      referenceKey,
      mimeType: primary.mimeType || "image/jpeg",
      style: "illustrated",
      skipAllowance: true,
      selfReferences: selves.slice(1, 3).map((s) => ({
        ...(s.key ? { referenceKey: s.key } : {}),
        mimeType: s.mimeType || "image/jpeg",
      })),
    });
    if (!result.url) return;

    const finalPrompt = result.prompt?.trim() || DEFAULT_HERO_VISION_PROMPT;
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
      userIdea: DEFAULT_HERO_VISION_PROMPT,
      caption: caption || shortCaption(DEFAULT_HERO_VISION_PROMPT),
      captionVoice: true,
      captionTidied: true,
      imageStyle: "illustrated",
      createdAt: new Date().toISOString(),
      // No lifeAreaIds — shows under the untagged card.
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
  } catch (e) {
    console.warn("[vision] default hero seed failed", e);
  }
}

/**
 * When the user has a manifesto but no life areas yet, seed one mountain-style
 * vision tile from the manifesto (no likeness). Does not remake after delete.
 * (consciously-manifest-getting-started)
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
  if (store.items.some((item) => item.kind === "image")) {
    saveIdeateVisionBoardStoreLocal({ ...store, defaultHeroSeeded: true });
    return;
  }
  if (!isMedimadeSessionActive()) {
    saveIdeateVisionBoardStoreLocal({ ...store, defaultHeroSeeded: true });
    return;
  }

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
  } catch (e) {
    console.warn("[vision] manifesto mountain seed failed", e);
  }
}
