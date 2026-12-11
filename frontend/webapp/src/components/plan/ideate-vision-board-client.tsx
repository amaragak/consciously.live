import {
  guestBlocks, // "picture" gate moved to the final Create image tap (consciously-guest-create-flows); "generic" stays
  clearGuestCreateDraftSoon,
  guestCreateFinal,
  isSharedGuestSession,
  peekGuestCreateDraftFor,
} from "@/lib/shared-guest";
import { useCallback, useEffect, useLayoutEffect, useRef, useState } from "react";
import { useSearchParams } from "react-router-dom";
import {
  applyVisionBoardRefinement,
  boardVisionItems,
  getComposeSlotIds,
  insertVisionItemInLibrary,
  loadIdeateVisionBoardStore,
  MAX_HOW_YOU_LOOK_CHARS,
  MAX_VISION_EXTRA_REFERENCES,
  MAX_VISION_SELF_REFERENCES,
  pickVisionSwatchColor,
  visionHowYouLook,
  placeVisionItemInComposeSlot,
  removeVisionBoardItem,
  removeVisionItemFromBoard,
  restoreVisionBoardVersion,
  saveIdeateVisionBoardStore,
  saveIdeateVisionBoardStoreLocal,
  setVisionItemCrop,
  setVisionItemDimensions,
  setVisionItemFavourite,
  setVisionItemFeatured,
  setVisionItemLifeAreaIds,
  activeStylePicture,
  showStylePicture,
  stashVisionBoardTake,
  upsertVisionBoardItem,
  moveVisionItemToArea,
  seedGroupedBoard,
  shortCaption,
  stampActiveStyle,
  visionAreaId,
  visionSelfReferences,
  withVisionSelfReferences,
  resolvedVisionImageStyle,
  visionImageStyleOf,
  visionItemHasImage,
  visionLabelFromPrompt,
  type VisionImageStyle,
  type VisionBoardItem,
  type VisionCrop,
  type VisionExtraReference,
  type VisionSelfReference,
  type VisionStylePicture,
} from "@/lib/ideate-vision-board";
import { isDemoIdeateDream } from "@/lib/ideate-demo-seed";
import { ManifestForNowLine } from "@/components/plan/manifest-for-now-line";
import { MIST, OUTLINE } from "@/components/plan/life-area/kit";
import { WhiteboardBackChip } from "@/components/plan/life-area/whiteboard-return";
import { visionBoardForNowLine } from "@/lib/manifest-getting-started";
import { loadIdeateStore, saveIdeateStore } from "@/lib/plan-ideate-store";
import { subscribeIdeateCloud } from "@/lib/ideate-cloud";
import {
  blobToArrayBuffer,
  deleteVisionMedia,
  getVisionMedia,
  newVisionMediaId,
  putVisionMedia,
  resizeImageFileForApi,
  visionMediaToBase64,
  visionMediaToObjectUrl,
} from "@/lib/ideate-vision-media";
import { flushIdeateCloudNow } from "@/lib/ideate-cloud";
import {
  fetchVisionPictureAllowance,
  generateVisionBoardScene,
  getMedimadeApiBase,
  uploadIdeateVisionMedia,
  type VisionPictureAllowance,
} from "@/lib/medimade-api";
import { useIdeateCloud } from "@/components/plan/ideate-cloud-provider";
import { VisionBoardLayout } from "@/components/plan/vision-board-layout";
import { VisionBoardPhotosOfYou } from "@/components/plan/vision-board-photos-of-you";
import { VisionBoardCreateImage } from "@/components/plan/vision-board-create-image";
import { VisionBoardUpload } from "@/components/plan/vision-board-upload";
import { VisionBoardPicture } from "@/components/plan/vision-board-picture";
import type { VisionBoardPendingTile } from "@/components/plan/vision-board-loading-tile";
import { setAppMobileSubpage } from "@/lib/app-mobile-subpage";
import {
  notifyMeditationGenerationComplete,
  notifyMeditationGenerationFailed,
} from "@/lib/meditation-generation-notifications";
import {
  hasVisionLikeness,
  illustratedNeedsLikeness,
  missingStyleIds,
  setPendingStyleRedraw,
  setVisionRedrawing,
  shapeVisionCaptions,
  subscribeVisionFrames,
  switchVisionImageStyle,
  takePendingStyleRedraw,
  viewVisionImageStyle,
  visionHasUploads,
} from "@/lib/vision-image-jobs";
import {
  ensureDefaultHeroOnBoard,
  isDefaultHeroVisionItem,
  needsDefaultHeroPicture,
  seedDefaultHeroPicture,
} from "@/lib/story-default-hero";
import {
  VisionBoardImage,
  VisionBoardImageSkeleton,
} from "@/components/plan/vision-board-image";
import { visionDescriptionMentionsYou } from "@/lib/vision-you-in-picture";
import { firstNameFromAccount } from "@/lib/manifesto-print";
import {
  getMedimadeSessionDisplayName,
  getMedimadeSessionEmail,
} from "@/lib/auth-session";
import { visionPictureUrl } from "@/lib/story-slideshow";

type VisionBoardView =
  | { kind: "board" }
  | { kind: "photos"; next?: "create" | "board" }
  | { kind: "create" }
  | { kind: "upload" }
  | { kind: "picture"; itemId: string };

const SECTION_LABEL =
  "text-sm font-medium uppercase tracking-widest text-[#8A7566]";

const VISION_TILE_DRAG_MIME = "application/x-ideate-vision-tile";

type TileMenu = "actions" | "refine" | "versions" | "lifeAreas";

function newTileId(): string {
  if (typeof crypto !== "undefined" && "randomUUID" in crypto) {
    return `tile_${crypto.randomUUID()}`;
  }
  return `tile_${Date.now().toString(16)}`;
}

function newExtraRefId(): string {
  if (typeof crypto !== "undefined" && "randomUUID" in crypto) {
    return `xref_${crypto.randomUUID()}`;
  }
  return `xref_${Date.now().toString(16)}`;
}

/** Recover S3 object key from a vision CloudFront URL when `key` was dropped from the store. */
function visionKeyFromUrl(url: string | undefined | null): string | null {
  if (!url?.trim()) return null;
  try {
    const path = new URL(url.trim()).pathname.replace(/^\/+/, "");
    if (path.startsWith("ideate/vision/")) return path;
    return null;
  } catch {
    return null;
  }
}

function StyleConfirm({
  style,
  count,
  uploads,
  onConfirm,
  onCancel,
}: {
  style: VisionImageStyle;
  count: number;
  uploads: boolean;
  onConfirm: () => void;
  onCancel: () => void;
}) {
  const illustrated = style === "illustrated";
  const noun = count === 1 ? "image" : "images";
  return (
    <div
      className="fixed inset-0 z-[180] flex items-center justify-center bg-foreground/40 p-4"
      role="presentation"
      onClick={onCancel}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="vision-style-confirm-title"
        className="w-full max-w-md rounded-2xl border border-border bg-card p-5 shadow-lg"
        onClick={(event) => event.stopPropagation()}
      >
        <h2 id="vision-style-confirm-title" className="font-display text-lg font-medium text-foreground">
          {illustrated
            ? `Make illustrated versions of ${count} ${noun}?`
            : `Make photorealistic versions of ${count} ${noun}?`}
        </h2>
        <p className="mt-2 text-sm leading-relaxed text-foreground">
          {illustrated
            ? "Each image gets an illustrated version of the same scene. It takes a minute or two and you can keep using the app. Your photorealistic versions are kept, so you can switch back at any time."
            : "Each image gets a photorealistic version of the same scene. It takes a minute or two and you can keep using the app. Your illustrated versions are kept, so you can switch back at any time."}
        </p>
        {uploads ? (
          <p className="mt-2 text-xs text-muted">Uploads stay as they are.</p>
        ) : null}
        <div className="mt-5 flex flex-wrap justify-end gap-2">
          <button type="button" className={`${OUTLINE} h-10 px-4 text-sm`} onClick={onCancel}>
            Cancel
          </button>
          <button type="button" className={`${MIST} h-10 px-4 text-sm`} onClick={onConfirm}>
            {illustrated ? "Make illustrations" : "Make photorealistic"}
          </button>
        </div>
      </div>
    </div>
  );
}

/**
 * Vision board — same content shell as My Ideas (`max-w-6xl`).
 * Signed-in: S3 + Ideate cloud store only (no IndexedDB).
 * Guests: device IndexedDB only.
 */
export function IdeateVisionBoardClient() {
  const [boardSearch] = useSearchParams();
  const referencePromptHandled = useRef(false);
  const [items, setItems] = useState<VisionBoardItem[]>([]);
  // TEMP: illustration-first default (photoreal / switchers parked).
  const [imageStyle, setImageStyle] = useState<VisionImageStyle>("illustrated");
  const [photoAsk, setPhotoAsk] = useState<VisionBoardItem | null>(null);
  const [photoAskStyle, setPhotoAskStyle] = useState<VisionImageStyle>("realistic");
  const [styleConfirm, setStyleConfirm] = useState<VisionImageStyle | null>(null);
  const [undoMove, setUndoMove] = useState<{ label: string; apply: () => void } | null>(null);
  const [selfRef, setSelfRef] = useState<VisionSelfReference | null>(null);
  const [selfRefs, setSelfRefs] = useState<VisionSelfReference[]>([]);
  const [extraRefs, setExtraRefs] = useState<VisionExtraReference[]>([]);
  const [selfPreviewUrl, setSelfPreviewUrl] = useState<string | null>(null);
  const [selfPreviewUrls, setSelfPreviewUrls] = useState<string[]>([]);
  const [extraPreviewUrls, setExtraPreviewUrls] = useState<
    Record<string, string>
  >({});
  const [tileUrls, setTileUrls] = useState<Record<string, string>>({});
  const [scenePrompt, setScenePrompt] = useState("");
  const [createAreaId, setCreateAreaId] = useState<string | null>(null);
  const [uploadAreaId, setUploadAreaId] = useState<string | null>(null);
  const [pendingUploadFiles, setPendingUploadFiles] = useState<File[]>([]);
  const [illustratingIds, setIllustratingIds] = useState<Set<string>>(
    () => new Set(),
  );
  const [view, setView] = useState<VisionBoardView>({ kind: "board" });
  const [pendingTiles, setPendingTiles] = useState<VisionBoardPendingTile[]>(
    [],
  );
  const [uploadingPhotoSlot, setUploadingPhotoSlot] = useState<number | null>(
    null,
  );
  const photoSlotRef = useRef(0);
  const defaultHeroSeedInFlight = useRef(false);
  const defaultHeroBackfillDone = useRef(false);
  const selfBlobUrlsRef = useRef<string[]>([]);
  const [busy, setBusy] = useState<"ref" | "gen" | "extra" | "upload" | null>(
    null,
  );
  const [refiningId, setRefiningId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [pictureAllowance, setPictureAllowance] =
    useState<VisionPictureAllowance | null>(null);
  const [hydrated, setHydrated] = useState(false);
  const [menuTileId, setMenuTileId] = useState<string | null>(null);
  const [menuMode, setMenuMode] = useState<TileMenu>("actions");
  const [refineDraft, setRefineDraft] = useState("");
  const [composeDragOver, setComposeDragOver] = useState<number | null>(null);
  const [draggingTileId, setDraggingTileId] = useState<string | null>(null);
  const [lifeAreas, setLifeAreas] = useState<
    { id: string; title: string; visionText: string; colorId?: string | null }[]
  >(() =>
    loadIdeateStore()
      .dreams.filter((d) => !isDemoIdeateDream(d))
      .map((d) => ({
        id: d.id,
        title: d.title.trim() || "Untitled",
        visionText: d.visionText?.trim() ?? "",
        colorId: d.colorId ?? d.cardColor ?? null,
      })),
  );
  const [freshId, setFreshId] = useState<string | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const extraFileInputRef = useRef<HTMLInputElement | null>(null);
  const boardFileInputRef = useRef<HTMLInputElement | null>(null);
  const previewUrlRef = useRef<string | null>(null);
  const extraPreviewUrlsRef = useRef<Record<string, string>>({});
  const tileUrlsRef = useRef<Record<string, string>>({});
  const boardRef = useRef<HTMLUListElement | null>(null);
  const pickedTile = useRef<string | null>(null);
  const { ready: cloudReady, signedIn, revision } = useIdeateCloud();

  const revokePreview = useCallback(() => {
    if (previewUrlRef.current?.startsWith("blob:")) {
      URL.revokeObjectURL(previewUrlRef.current);
    }
    previewUrlRef.current = null;
    setSelfPreviewUrl(null);
  }, []);

  const closeTileMenu = useCallback(() => {
    setMenuTileId(null);
    setMenuMode("actions");
    setRefineDraft("");
  }, []);

  useEffect(() => {
    const id = window.location.hash.replace(/^#/, "");
    if (!id.startsWith("vision-tile-")) return;
    document.getElementById(id)?.scrollIntoView({ block: "center" });
  }, [items]);

  useEffect(() => {
    const needsAllowance =
      view.kind === "create" ||
      view.kind === "upload" ||
      view.kind === "picture";
    if (!needsAllowance || !signedIn) {
      if (!needsAllowance) setPictureAllowance(null);
      return;
    }
    let cancelled = false;
    void (async () => {
      try {
        const next = await fetchVisionPictureAllowance();
        if (!cancelled) setPictureAllowance(next);
      } catch {
        if (!cancelled) setPictureAllowance(null);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [view.kind, signedIn, revision]);

  useEffect(() => {
    if (boardSearch.get("add") !== "1") return;
    const area = boardSearch.get("area")?.trim() || null;
    if (area) setUploadAreaId(area);
    boardFileInputRef.current?.click();
  }, [boardSearch]);

  const autoCreateKey = useRef<string | null>(null);
  const onGenerateRef = useRef<
    ((areaId?: string | null, promptOverride?: string) => void) | null
  >(null);
  useEffect(() => {
    if (boardSearch.get("create") !== "1") return;
    const area = boardSearch.get("area")?.trim() || null;
    const prompt = boardSearch.get("prompt")?.trim() || "";
    const auto = boardSearch.get("auto") === "1";
    if (area) setCreateAreaId(area);
    if (prompt) setScenePrompt(prompt);
    if (auto && prompt.length >= 3) {
      const key = `${area ?? ""}|${prompt}`;
      if (autoCreateKey.current === key) return;
      autoCreateKey.current = key;
      setView({ kind: "board" });
      // Fire after onGenerate is wired — see onGenerateRef below.
      window.setTimeout(() => {
        void onGenerateRef.current?.(area, prompt);
      }, 0);
      return;
    }
    setView({ kind: "create" });
  }, [boardSearch]);

  useEffect(() => {
    const id = boardSearch.get("select");
    if (!id || !hydrated || pickedTile.current === id) return;
    const tile = document.getElementById(`vision-tile-${id}`);
    if (!tile) return;
    pickedTile.current = id;
    setMenuTileId(id);
    tile.scrollIntoView({ block: "center" });
    tile.classList.add("ring-2", "ring-accent");
    const timer = window.setTimeout(() => tile.classList.remove("ring-2", "ring-accent"), 2200);
    return () => window.clearTimeout(timer);
  }, [boardSearch, hydrated, items]);

  const refreshLifeAreas = useCallback(() => {
    setLifeAreas(
      loadIdeateStore()
        .dreams.filter((d) => !isDemoIdeateDream(d))
        .map((d) => ({
          id: d.id,
          title: d.title.trim() || "Untitled",
          visionText: d.visionText?.trim() ?? "",
          colorId: d.colorId ?? d.cardColor ?? null,
        })),
    );
  }, []);

  useEffect(() => {
    refreshLifeAreas();
    return subscribeIdeateCloud(refreshLifeAreas);
  }, [refreshLifeAreas, revision]);

  const refresh = useCallback(async () => {
    let store = loadIdeateVisionBoardStore();
    if (!store.boardGrouped) {
      const areaIds = loadIdeateStore()
        .dreams.filter((dream) => !isDemoIdeateDream(dream))
        .map((dream) => dream.id);
      const seeded = seedGroupedBoard(store.items, areaIds).map((item) => {
        const stamped = stampActiveStyle(item);
        const prompt = stamped.prompt?.trim() ?? "";
        const rough = /^(medium-wide|wide|medium|a medium|a wide)\b/i.test(stamped.caption ?? "");
        if (prompt && (!stamped.caption || rough)) {
          return { ...stamped, caption: shortCaption(prompt) };
        }
        return stamped;
      });
      store = { ...store, v: 2, items: seeded, boardGrouped: true };
      saveIdeateVisionBoardStore(store);
    }
    const repaired = store.items.map((item) => {
      const prompt = item.prompt?.trim() ?? "";
      const rough = /^(medium-wide|wide|medium|a medium|a wide)\b/i.test(item.caption ?? "");
      if (!prompt || !rough) return item;
      return { ...item, caption: shortCaption(prompt) };
    });
    if (repaired.some((item, index) => item !== store.items[index])) {
      store = { ...store, v: 2, items: repaired };
      saveIdeateVisionBoardStore(store);
    }
    setItems(store.items);
    void shapeVisionCaptions()
      .then(() => setItems(loadIdeateVisionBoardStore().items))
      .catch(() => undefined);
    setImageStyle(resolvedVisionImageStyle(store));
    const selves = visionSelfReferences(store);
    setSelfRefs(selves);
    setSelfRef(selves[0] ?? null);
    setExtraRefs(store.extraReferences ?? []);

    revokePreview();
    for (const u of selfBlobUrlsRef.current) {
      if (u.startsWith("blob:")) URL.revokeObjectURL(u);
    }
    selfBlobUrlsRef.current = [];
    for (const u of Object.values(extraPreviewUrlsRef.current)) {
      if (u.startsWith("blob:")) URL.revokeObjectURL(u);
    }
    extraPreviewUrlsRef.current = {};

    const nextExtraPreviews: Record<string, string> = {};
    const nextSelfPreviews: string[] = [];

    if (signedIn) {
      for (const ref of selves) {
        if (ref.url) nextSelfPreviews.push(ref.url);
      }
      setSelfPreviewUrls(nextSelfPreviews);
      setSelfPreviewUrl(nextSelfPreviews[0] ?? null);
      for (const xr of store.extraReferences ?? []) {
        if (xr.url) nextExtraPreviews[xr.id] = xr.url;
      }
      const nextTiles: Record<string, string> = {};
      for (const item of store.items) {
        if (item.imageUrl) nextTiles[item.id] = item.imageUrl;
        for (const v of item.versions ?? []) {
          if (v.imageUrl) nextTiles[v.id] = v.imageUrl;
        }
      }
      tileUrlsRef.current = nextTiles;
      setTileUrls(nextTiles);
    } else {
      for (const ref of selves) {
        if (ref.url) {
          nextSelfPreviews.push(ref.url);
          continue;
        }
        if (!ref.mediaId) continue;
        const rec = await getVisionMedia(ref.mediaId);
        if (!rec) continue;
        const url = visionMediaToObjectUrl(rec);
        selfBlobUrlsRef.current.push(url);
        nextSelfPreviews.push(url);
      }
      setSelfPreviewUrls(nextSelfPreviews);
      setSelfPreviewUrl(nextSelfPreviews[0] ?? null);
      if (nextSelfPreviews[0]) previewUrlRef.current = nextSelfPreviews[0];

      for (const xr of store.extraReferences ?? []) {
        if (xr.url) {
          nextExtraPreviews[xr.id] = xr.url;
          continue;
        }
        if (!xr.mediaId) continue;
        const rec = await getVisionMedia(xr.mediaId);
        if (!rec) continue;
        nextExtraPreviews[xr.id] = visionMediaToObjectUrl(rec);
      }

      const nextTiles: Record<string, string> = {};
      const loadMedia = async (id: string, mediaId?: string, imageUrl?: string) => {
        if (imageUrl) {
          nextTiles[id] = imageUrl;
          return;
        }
        if (!mediaId) return;
        const rec = await getVisionMedia(mediaId);
        if (!rec) return;
        nextTiles[id] = visionMediaToObjectUrl(rec);
      };
      for (const item of store.items) {
        await loadMedia(item.id, item.mediaId, item.imageUrl);
        for (const v of item.versions ?? []) {
          await loadMedia(v.id, v.mediaId, v.imageUrl);
        }
      }
      for (const u of Object.values(tileUrlsRef.current)) {
        if (u.startsWith("blob:")) URL.revokeObjectURL(u);
      }
      tileUrlsRef.current = nextTiles;
      setTileUrls(nextTiles);
    }
    extraPreviewUrlsRef.current = nextExtraPreviews;
    setExtraPreviewUrls(nextExtraPreviews);
    setHydrated(true);
  }, [revokePreview, signedIn]);

  useEffect(() => {
    if (!cloudReady && signedIn) return;
    const id = requestAnimationFrame(() => {
      void refresh();
    });
    return () => {
      cancelAnimationFrame(id);
    };
  }, [refresh, cloudReady, revision, signedIn]);

  // Get set up → Add a photo (`?reference=1`) opens the likeness picker once.
  useEffect(() => {
    if (!hydrated || boardSearch.get("reference") !== "1") {
      referencePromptHandled.current = false;
      return;
    }
    if (referencePromptHandled.current) return;
    referencePromptHandled.current = true;
    const t = window.setTimeout(() => fileInputRef.current?.click(), 200);
    return () => window.clearTimeout(t);
  }, [hydrated, boardSearch]);

  const runDefaultHeroSeed = useCallback(async () => {
    if (defaultHeroSeedInFlight.current) return;
    if (!needsDefaultHeroPicture()) return;
    defaultHeroSeedInFlight.current = true;
    const pendingId = newTileId();
    setPendingTiles((prev) => [
      { id: pendingId, lifeAreaId: null, phase: "creating" },
      ...prev,
    ]);
    try {
      const live = await seedDefaultHeroPicture({ tileId: pendingId });
      setPendingTiles((prev) => prev.filter((tile) => tile.id !== pendingId));
      if (!live) return;
      const paintUrl = live.imageUrl?.trim() || "";
      setItems(loadIdeateVisionBoardStore().items);
      if (paintUrl) {
        setTileUrls((prev) => {
          const merged = { ...prev, [live.id]: paintUrl };
          tileUrlsRef.current = merged;
          return merged;
        });
      }
      setFreshId(live.id);
      await refresh();
      notifyMeditationGenerationComplete({
        jobId: pendingId,
        title: live.caption || live.label || "Your vision picture",
        href: "/manifest/vision-board",
      });
    } catch (e) {
      setPendingTiles((prev) => prev.filter((tile) => tile.id !== pendingId));
      const message = e instanceof Error ? e.message : "Generation failed";
      notifyMeditationGenerationFailed({
        jobId: pendingId,
        title: "Vision picture",
        error: message,
      });
      console.warn("[vision] default hero seed failed", e);
    } finally {
      defaultHeroSeedInFlight.current = false;
    }
  }, [refresh]);

  /* Likeness hero can lose boardOrder after later membership writes — put it back. */
  useEffect(() => {
    if (!hydrated) return;
    if (!ensureDefaultHeroOnBoard()) return;
    setItems(loadIdeateVisionBoardStore().items);
  }, [hydrated, revision]);

  /* One-off backfill: accounts that already had a photo before the default hero. */
  useEffect(() => {
    if (!hydrated || !signedIn) return;
    if (defaultHeroBackfillDone.current) return;
    defaultHeroBackfillDone.current = true;
    ensureDefaultHeroOnBoard();
    if (!needsDefaultHeroPicture()) return;
    void runDefaultHeroSeed();
  }, [hydrated, signedIn, runDefaultHeroSeed]);

  useEffect(() => {
    return () => {
      if (previewUrlRef.current?.startsWith("blob:")) {
        URL.revokeObjectURL(previewUrlRef.current);
      }
      for (const u of Object.values(extraPreviewUrlsRef.current)) {
        if (u.startsWith("blob:")) URL.revokeObjectURL(u);
      }
      for (const u of Object.values(tileUrlsRef.current)) {
        if (u.startsWith("blob:")) URL.revokeObjectURL(u);
      }
    };
  }, []);

  useEffect(() => {
    if (!menuTileId) return;
    const onDoc = (e: MouseEvent) => {
      const t = e.target as Node | null;
      if (!t) return;
      if (boardRef.current?.contains(t)) return;
      closeTileMenu();
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") closeTileMenu();
    };
    document.addEventListener("mousedown", onDoc);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("mousedown", onDoc);
      document.removeEventListener("keydown", onKey);
    };
  }, [menuTileId, closeTileMenu]);

  const persistBoard = useCallback(
    async (store: ReturnType<typeof loadIdeateVisionBoardStore>) => {
      saveIdeateVisionBoardStore(store);
      if (signedIn) {
        await flushIdeateCloudNow();
      }
    },
    [signedIn],
  );

  const toggleTileLifeArea = useCallback(
    async (item: VisionBoardItem, lifeAreaId: string) => {
      const current = item.lifeAreaIds ?? [];
      const next = current.includes(lifeAreaId)
        ? current.filter((id) => id !== lifeAreaId)
        : [...current, lifeAreaId];
      await persistBoard(
        setVisionItemLifeAreaIds(
          loadIdeateVisionBoardStore(),
          item.id,
          next,
        ),
      );
      await refresh();
    },
    [persistBoard, refresh],
  );

  const runGenerate = useCallback(
    async (params: {
      prompt: string;
      changeRequest?: string;
      polishPrompt?: boolean;
      continuityKey?: string;
      continuityMediaId?: string;
      style?: VisionImageStyle;
      skipLikeness?: boolean;
      sceneKey?: string;
      sceneBase64?: string;
      sceneMimeType?: string;
    }) => {
      await import("@/lib/auth-session").then((m) =>
        m.ensureMedimadeSession({ force: false }),
      );
      const auth = await import("@/lib/auth-session");
      // Refresh once if memory JWT missing (common after reload).
      if (!auth.getMedimadeSessionJwt()) {
        await auth.ensureMedimadeSession({ force: true });
      }

      const store = loadIdeateVisionBoardStore();
      const style = params.style ?? visionImageStyleOf(store.imageStyle);
      const hasScene = Boolean(params.sceneKey || params.sceneBase64);
      // Upload → illustration: scene only, no Photos of you.
      const sceneOnlyUpload =
        style === "illustrated" && hasScene && params.skipLikeness === true;
      // Was: illustrated always forced likeness —
      // (style !== "illustrated" && params.skipLikeness === true)
      // Now: Create image skips Photos of you when the description does not
      // put the user in the picture (consciously-vision-board-create-from-life-area).
      const skipLikeness =
        sceneOnlyUpload || params.skipLikeness === true;
      const selves = visionSelfReferences(store);
      const refMeta = selves[0] ?? store.selfReference ?? null;
      if (
        !skipLikeness &&
        !refMeta &&
        !params.sceneKey &&
        !params.sceneBase64
      ) {
        throw new Error("Upload a clear photo of yourself first.");
      }

      const howYouLook = visionHowYouLook(store);
      const common = {
        prompt: params.prompt,
        ...(params.changeRequest
          ? { changeRequest: params.changeRequest }
          : {}),
        ...(params.polishPrompt === false ? { polishPrompt: false } : {}),
        ...(params.sceneKey ? { sceneKey: params.sceneKey } : {}),
        ...(params.sceneBase64
          ? {
              sceneBase64: params.sceneBase64,
              sceneMimeType: params.sceneMimeType,
            }
          : {}),
        ...(!skipLikeness && howYouLook ? { howYouLook } : {}),
      };

      const jwt = Boolean(auth.getMedimadeSessionJwt());
      const referenceKey =
        refMeta?.key?.trim() || visionKeyFromUrl(refMeta?.url) || "";

      // Persist recovered key so later generates don't need URL parsing.
      if (jwt && referenceKey && refMeta && !refMeta.key) {
        await persistBoard(
          withVisionSelfReferences(store, [
            { ...refMeta, key: referenceKey },
            ...selves.slice(1),
          ]),
        );
      }

      const buildSelfReferences = async (): Promise<
        Array<{
          referenceKey?: string;
          referenceBase64?: string;
          mimeType?: string;
        }>
      > => {
        if (skipLikeness) return [];
        const out: Array<{
          referenceKey?: string;
          referenceBase64?: string;
          mimeType?: string;
        }> = [];
        // Primary goes on referenceKey; remaining Photos of you are identity refs.
        for (const extra of selves.slice(1)) {
          if (out.length >= MAX_VISION_SELF_REFERENCES - 1) break;
          const xKey = extra.key?.trim() || visionKeyFromUrl(extra.url) || "";
          if (jwt && xKey) {
            out.push({ referenceKey: xKey, mimeType: extra.mimeType });
            continue;
          }
          if (extra.mediaId) {
            const rec = await getVisionMedia(extra.mediaId);
            if (!rec) continue;
            const blob = new Blob([rec.bytes], { type: rec.mimeType });
            const prepared = await resizeImageFileForApi(blob, 1280, 0.88);
            const apiBuf = await blobToArrayBuffer(prepared.blob);
            const referenceBase64 = await visionMediaToBase64({
              id: "tmp",
              mimeType: prepared.mimeType,
              bytes: apiBuf,
              updatedAt: new Date().toISOString(),
            });
            out.push({
              referenceBase64,
              mimeType: prepared.mimeType,
            });
          }
        }
        return out;
      };

      const buildExtras = async (): Promise<
        Array<{
          description: string;
          referenceKey?: string;
          referenceBase64?: string;
          mimeType?: string;
        }>
      > => {
        const out: Array<{
          description: string;
          referenceKey?: string;
          referenceBase64?: string;
          mimeType?: string;
        }> = [];
        for (const xr of store.extraReferences ?? []) {
          if (out.length >= MAX_VISION_EXTRA_REFERENCES) break;
          const description = xr.description.trim();
          if (!description) continue;
          const xKey = xr.key?.trim() || visionKeyFromUrl(xr.url) || "";
          if (jwt && xKey) {
            out.push({
              description,
              referenceKey: xKey,
              mimeType: xr.mimeType,
            });
            continue;
          }
          if (xr.mediaId) {
            const rec = await getVisionMedia(xr.mediaId);
            if (!rec) continue;
            const blob = new Blob([rec.bytes], { type: rec.mimeType });
            const prepared = await resizeImageFileForApi(blob, 1280, 0.88);
            const apiBuf = await blobToArrayBuffer(prepared.blob);
            const referenceBase64 = await visionMediaToBase64({
              id: "tmp",
              mimeType: prepared.mimeType,
              bytes: apiBuf,
              updatedAt: new Date().toISOString(),
            });
            out.push({
              description,
              referenceBase64,
              mimeType: prepared.mimeType,
            });
          }
        }
        if (
          out.length < MAX_VISION_EXTRA_REFERENCES &&
          (params.continuityKey || params.continuityMediaId)
        ) {
          const description =
            "This scene as it looks now. Keep the same people and place, and make a fresh moment.";
          if (params.continuityKey) {
            out.push({ description, referenceKey: params.continuityKey });
          } else if (params.continuityMediaId) {
            const rec = await getVisionMedia(params.continuityMediaId);
            if (rec) {
              const blob = new Blob([rec.bytes], { type: rec.mimeType });
              const prepared = await resizeImageFileForApi(blob, 1280, 0.88);
              const apiBuf = await blobToArrayBuffer(prepared.blob);
              const referenceBase64 = await visionMediaToBase64({
                id: "tmp",
                mimeType: prepared.mimeType,
                bytes: apiBuf,
                updatedAt: new Date().toISOString(),
              });
              out.push({
                description,
                referenceBase64,
                mimeType: prepared.mimeType,
              });
            }
          }
        }
        return out.slice(0, MAX_VISION_EXTRA_REFERENCES);
      };

      const [extraReferences, selfReferences] = await Promise.all([
        buildExtras(),
        sceneOnlyUpload ? Promise.resolve([]) : buildSelfReferences(),
      ]);

      // Cloud path: Lambda reads the object from S3 (no browser CORS to CloudFront).
      if (jwt && (referenceKey || params.sceneKey || skipLikeness)) {
        try {
          return await generateVisionBoardScene({
            ...common,
            style,
            ...(sceneOnlyUpload || skipLikeness
              ? { skipLikeness: true }
              : referenceKey
                ? { referenceKey, mimeType: refMeta?.mimeType }
                : {}),
            ...(!sceneOnlyUpload && selfReferences.length
              ? { selfReferences }
              : {}),
            ...(!sceneOnlyUpload && extraReferences.length
              ? { extraReferences }
              : {}),
          });
        } catch (e) {
          const msg = e instanceof Error ? e.message : String(e);
          if (/failed to fetch/i.test(msg)) {
            throw new Error(
              "Could not reach the API. Check your connection and try again.",
            );
          }
          throw e;
        }
      }

      // Guest IndexedDB binary.
      if (!skipLikeness && !sceneOnlyUpload && refMeta?.mediaId) {
        const rec = await getVisionMedia(refMeta.mediaId);
        if (!rec) {
          throw new Error("Reference photo is missing — upload it again.");
        }
        const blob = new Blob([rec.bytes], { type: rec.mimeType });
        const prepared = await resizeImageFileForApi(blob, 1536, 0.9);
        const apiBuf = await blobToArrayBuffer(prepared.blob);
        const referenceBase64 = await visionMediaToBase64({
          id: "tmp",
          mimeType: prepared.mimeType,
          bytes: apiBuf,
          updatedAt: new Date().toISOString(),
        });
        return generateVisionBoardScene({
          ...common,
          style,
          referenceBase64,
          mimeType: prepared.mimeType,
          ...(selfReferences.length ? { selfReferences } : {}),
          ...(extraReferences.length ? { extraReferences } : {}),
        });
      }

      if (skipLikeness || params.sceneBase64 || params.sceneKey) {
        return generateVisionBoardScene({
          ...common,
          style,
          ...(skipLikeness ? { skipLikeness: true } : {}),
        });
      }

      if (refMeta?.url && !jwt) {
        throw new Error(
          "Your session expired. Sign in again to regenerate with your cloud photo.",
        );
      }

      throw new Error(
        "Your reference photo is incomplete — re-upload it, then try again.",
      );
    },
    [persistBoard],
  );

  const onPickReference = useCallback(
    async (file: File | null) => {
      if (!file) {
        takePendingStyleRedraw();
        return;
      }
      setError(null);
      setBusy("ref");
      const slot = Math.max(
        0,
        Math.min(MAX_VISION_SELF_REFERENCES - 1, photoSlotRef.current),
      );
      setUploadingPhotoSlot(slot);
      try {
        if (!file.type.startsWith("image/")) {
          throw new Error("Choose a photo (JPEG, PNG, or HEIC).");
        }
        if (signedIn && !getMedimadeApiBase()) {
          throw new Error("API URL is not configured.");
        }

        const probe = await createImageBitmap(file);
        const width = probe.width;
        const height = probe.height;
        probe.close();

        const store = loadIdeateVisionBoardStore();
        const slots: (VisionSelfReference | null)[] = Array.from(
          { length: MAX_VISION_SELF_REFERENCES },
          (_, i) => visionSelfReferences(store)[i] ?? null,
        );
        const wasEmpty = visionSelfReferences(store).length === 0;
        const prev = slots[slot];

        if (signedIn) {
          const prepared = await resizeImageFileForApi(file, 2048, 0.92);
          const apiBuf = await blobToArrayBuffer(prepared.blob);
          const imageBase64 = await visionMediaToBase64({
            id: "tmp",
            mimeType: prepared.mimeType,
            bytes: apiBuf,
            updatedAt: new Date().toISOString(),
          });
          const uploaded = await uploadIdeateVisionMedia({
            imageBase64,
            mimeType: prepared.mimeType,
            kind: "self",
          });

          const meta: VisionSelfReference = {
            url: uploaded.url,
            key: uploaded.key,
            mimeType: prepared.mimeType,
            fileName: file.name || "reference.jpg",
            width: prepared.width || width,
            height: prepared.height || height,
            byteLength: uploaded.byteLength ?? apiBuf.byteLength,
            updatedAt: new Date().toISOString(),
          };
          slots[slot] = meta;
          await persistBoard(withVisionSelfReferences(store, slots));
        } else {
          const fullBuf = await blobToArrayBuffer(file);
          const mediaId = newVisionMediaId("self");
          if (prev?.mediaId) await deleteVisionMedia(prev.mediaId);
          await putVisionMedia({
            id: mediaId,
            mimeType: file.type || "image/jpeg",
            bytes: fullBuf,
            updatedAt: new Date().toISOString(),
          });
          const meta: VisionSelfReference = {
            mediaId,
            mimeType: file.type || "image/jpeg",
            fileName: file.name || "reference.jpg",
            width,
            height,
            byteLength: fullBuf.byteLength,
            updatedAt: new Date().toISOString(),
          };
          slots[slot] = meta;
          await persistBoard(withVisionSelfReferences(store, slots));
        }
        await refresh();
        // First Photos of you → one default mountain illustration (Creating… + notify).
        if (wasEmpty && signedIn) void runDefaultHeroSeed();
      } catch (e) {
        setError(e instanceof Error ? e.message : "Could not save that photo");
      } finally {
        setBusy(null);
        setUploadingPhotoSlot(null);
        if (fileInputRef.current) fileInputRef.current.value = "";
      }
    },
    [persistBoard, refresh, runDefaultHeroSeed, signedIn],
  );

  const clearReferenceSlot = useCallback(
    async (slotIndex: number) => {
      setError(null);
      const store = loadIdeateVisionBoardStore();
      const slots: (VisionSelfReference | null)[] = Array.from(
        { length: MAX_VISION_SELF_REFERENCES },
        (_, i) => visionSelfReferences(store)[i] ?? null,
      );
      const prev = slots[slotIndex];
      if (!signedIn && prev?.mediaId) {
        await deleteVisionMedia(prev.mediaId);
      }
      slots[slotIndex] = null;
      await persistBoard(withVisionSelfReferences(store, slots));
      await refresh();
    },
    [persistBoard, refresh, signedIn],
  );

  const clearReference = useCallback(async () => {
    await clearReferenceSlot(0);
  }, [clearReferenceSlot]);

  const onPickExtraReference = useCallback(
    async (file: File | null) => {
      if (!file) return;
      setError(null);
      const store = loadIdeateVisionBoardStore();
      const current = store.extraReferences ?? [];
      if (current.length >= MAX_VISION_EXTRA_REFERENCES) {
        setError(`You can add up to ${MAX_VISION_EXTRA_REFERENCES} extra references.`);
        if (extraFileInputRef.current) extraFileInputRef.current.value = "";
        return;
      }
      setBusy("extra");
      try {
        if (!file.type.startsWith("image/")) {
          throw new Error("Choose a photo (JPEG, PNG, or HEIC).");
        }
        if (signedIn && !getMedimadeApiBase()) {
          throw new Error("API URL is not configured.");
        }

        const probe = await createImageBitmap(file);
        const width = probe.width;
        const height = probe.height;
        probe.close();
        const id = newExtraRefId();

        let meta: VisionExtraReference;
        if (signedIn) {
          const prepared = await resizeImageFileForApi(file, 1600, 0.9);
          const apiBuf = await blobToArrayBuffer(prepared.blob);
          const imageBase64 = await visionMediaToBase64({
            id: "tmp",
            mimeType: prepared.mimeType,
            bytes: apiBuf,
            updatedAt: new Date().toISOString(),
          });
          const uploaded = await uploadIdeateVisionMedia({
            imageBase64,
            mimeType: prepared.mimeType,
            kind: "extra",
          });
          meta = {
            id,
            description: "",
            url: uploaded.url,
            key: uploaded.key,
            mimeType: prepared.mimeType,
            fileName: file.name || "extra.jpg",
            width: prepared.width || width,
            height: prepared.height || height,
            byteLength: uploaded.byteLength ?? apiBuf.byteLength,
            updatedAt: new Date().toISOString(),
          };
        } else {
          const fullBuf = await blobToArrayBuffer(file);
          const mediaId = newVisionMediaId("extra");
          await putVisionMedia({
            id: mediaId,
            mimeType: file.type || "image/jpeg",
            bytes: fullBuf,
            updatedAt: new Date().toISOString(),
          });
          meta = {
            id,
            description: "",
            mediaId,
            mimeType: file.type || "image/jpeg",
            fileName: file.name || "extra.jpg",
            width,
            height,
            byteLength: fullBuf.byteLength,
            updatedAt: new Date().toISOString(),
          };
        }

        await persistBoard({
          ...store,
          v: 2,
          extraReferences: [...current, meta].slice(
            0,
            MAX_VISION_EXTRA_REFERENCES,
          ),
        });
        await refresh();
      } catch (e) {
        setError(e instanceof Error ? e.message : "Could not save that photo");
      } finally {
        setBusy(null);
        if (extraFileInputRef.current) extraFileInputRef.current.value = "";
      }
    },
    [persistBoard, refresh, signedIn],
  );

  const updateExtraDescription = useCallback(
    async (id: string, description: string) => {
      const store = loadIdeateVisionBoardStore();
      const next = (store.extraReferences ?? []).map((r) =>
        r.id === id
          ? { ...r, description: description.slice(0, 280) }
          : r,
      );
      setExtraRefs(next);
      await persistBoard({ ...store, v: 2, extraReferences: next });
    },
    [persistBoard],
  );

  const clearExtraReference = useCallback(
    async (id: string) => {
      setError(null);
      const store = loadIdeateVisionBoardStore();
      const target = (store.extraReferences ?? []).find((r) => r.id === id);
      if (!signedIn && target?.mediaId) {
        await deleteVisionMedia(target.mediaId);
      }
      await persistBoard({
        ...store,
        v: 2,
        extraReferences: (store.extraReferences ?? []).filter((r) => r.id !== id),
      });
      await refresh();
    },
    [persistBoard, refresh, signedIn],
  );

  /** Guest: "Add a photo of you" sheet (uploads are writes). True = handled. */
  const guestAddPhotoSheet = () =>
    guestCreateFinal("add_photo", {
      flow: "add_photo",
      resumePath: "/manifest/vision-board?create=1",
      payload: {
        prompt: scenePrompt.trim(),
        areaTitle: lifeAreas.find((area) => area.id === createAreaId)?.title ?? null,
      },
    });

  // After sign-up from "Create your own picture" / "Add a photo of you": the
  // Create image screen with the description and life area filled in.
  const guestDraftAppliedRef = useRef(false);
  const guestDraftAreaRef = useRef("");
  const guestDraftStopRef = useRef<(() => void) | null>(null);
  // Bounced away (e.g. onboarding gate) before it stuck? Keep the draft.
  useEffect(() => () => guestDraftStopRef.current?.(), []);
  useEffect(() => {
    if (!guestDraftAppliedRef.current) {
      const draft = peekGuestCreateDraftFor(["picture", "add_photo"]);
      if (!draft) return;
      guestDraftAppliedRef.current = true;
      const prompt =
        typeof draft.payload.prompt === "string" ? draft.payload.prompt : "";
      guestDraftAreaRef.current =
        typeof draft.payload.areaTitle === "string"
          ? draft.payload.areaTitle.trim().toLowerCase()
          : "";
      if (prompt) setScenePrompt(prompt);
      setView({ kind: "create" });
      guestDraftStopRef.current = clearGuestCreateDraftSoon([
        "picture",
        "add_photo",
      ]);
    }
    // Life areas load after mount — match the draft's area by title when they do.
    if (guestDraftAreaRef.current) {
      const match = lifeAreas.find(
        (area) => area.title.trim().toLowerCase() === guestDraftAreaRef.current,
      );
      if (match) {
        setCreateAreaId(match.id);
        guestDraftAreaRef.current = "";
      }
    }
  }, [lifeAreas]);

  const onGenerate = useCallback(async (
    areaId?: string | null,
    promptOverride?: string,
  ) => {
    setError(null);
    // Shared guest: Create image is the final tap — sheet, never a model call.
    // Description + life area stay on screen (and go in the sign-up draft).
    if (isSharedGuestSession()) {
      const guestArea = areaId === undefined ? createAreaId : areaId;
      guestCreateFinal("create_picture", {
        flow: "picture",
        resumePath: "/manifest/vision-board?create=1",
        payload: {
          prompt: (promptOverride ?? scenePrompt).trim(),
          areaTitle:
            lifeAreas.find((area) => area.id === guestArea)?.title ?? null,
        },
      });
      return;
    }
    if (!getMedimadeApiBase()) {
      setError("API URL is not configured.");
      return;
    }
    const fromMoment = typeof promptOverride === "string";
    const prompt = (promptOverride ?? scenePrompt).trim();
    if (prompt.length < 3) {
      setError("Describe the scene you want to step into.");
      return;
    }
    if (pictureAllowance && !pictureAllowance.canCreate) {
      setError(pictureAllowance.label);
      return;
    }
    // Was: always required Photos of you before Create image.
    // if (!hasVisionLikeness()) {
    //   setView({ kind: "photos", next: "create" });
    //   return;
    // }
    // Likeness only when the description puts the user in the picture
    // (consciously-vision-board-create-from-life-area). No photos → invent.
    const wantsYou = visionDescriptionMentionsYou(prompt);
    const skipLikeness = !wantsYou || !hasVisionLikeness();

    const resolvedArea = areaId === undefined ? createAreaId : areaId;
    const pendingId = newTileId();
    const areaIds = lifeAreas.map((area) => area.id);
    // Creating… tile on the board immediately (was delayed 900ms on the create form,
    // so a quick navigate / missed spin looked like nothing was happening).
    setPendingTiles((prev) => [
      {
        id: pendingId,
        lifeAreaId: resolvedArea,
        phase: "creating",
        startedAt: Date.now(),
        retry: { prompt, skipLikeness, fromMoment },
      },
      ...prev,
    ]);
    setScenePrompt("");
    setCreateAreaId(null);
    setView({ kind: "board" });
    setBusy(null);

    void (async () => {
      try {
        // Illustrated-only. Pass Photos of you only when detected + present.
        const result = await runGenerate({
          prompt,
          style: "illustrated",
          ...(skipLikeness ? { skipLikeness: true } : {}),
        });
        if (result.allowance) setPictureAllowance(result.allowance);
        const finalPrompt = result.prompt?.trim() || prompt;
        // From the moment: caption is the moment text (consciously-manifest-positive-moment-goals).
        // Otherwise: tidied user idea from the same Haiku polish call — never the image prompt.
        const userCaption = fromMoment
          ? prompt
          : result.caption?.trim() ||
            prompt.replace(/\s+/g, " ").trim().replace(/[.]+$/g, "").replace(/^./, (c) =>
              c.toUpperCase(),
            );

        let item: VisionBoardItem;
        if (signedIn) {
          if (!result.url) {
            throw new Error("Generated image did not sync to the cloud.");
          }
          item = {
            id: pendingId,
            color: pickVisionSwatchColor(finalPrompt),
            label: visionLabelFromPrompt(finalPrompt),
            kind: "image",
            imageUrl: result.url,
            ...(result.key ? { mediaKey: result.key } : {}),
            prompt: finalPrompt,
            userIdea: prompt,
            caption: userCaption,
            captionVoice: true,
            captionTidied: true,
            imageStyle: "illustrated",
            createdAt: new Date().toISOString(),
            ...(resolvedArea ? { lifeAreaIds: [resolvedArea] } : {}),
          };
        } else {
          const outBytes = Uint8Array.from(atob(result.imageBase64), (c) =>
            c.charCodeAt(0),
          );
          const mediaId = newVisionMediaId("scene");
          await putVisionMedia({
            id: mediaId,
            mimeType: result.mimeType,
            bytes: outBytes.buffer.slice(
              outBytes.byteOffset,
              outBytes.byteOffset + outBytes.byteLength,
            ),
            updatedAt: new Date().toISOString(),
          });
          item = {
            id: pendingId,
            color: pickVisionSwatchColor(finalPrompt),
            label: visionLabelFromPrompt(finalPrompt),
            kind: "image",
            mediaId,
            ...(result.url ? { imageUrl: result.url } : {}),
            ...(result.key ? { mediaKey: result.key } : {}),
            prompt: finalPrompt,
            userIdea: prompt,
            caption: userCaption,
            captionVoice: true,
            captionTidied: true,
            imageStyle: "illustrated",
            createdAt: new Date().toISOString(),
            ...(resolvedArea ? { lifeAreaIds: [resolvedArea] } : {}),
          };
        }

        const illustratedPicture: VisionStylePicture = {
          ...(item.imageUrl ? { imageUrl: item.imageUrl } : {}),
          ...(item.mediaId ? { mediaId: item.mediaId } : {}),
          ...(item.mediaKey ? { mediaKey: item.mediaKey } : {}),
        };
        const stamped = showStylePicture(
          {
            ...item,
            styles: { illustrated: illustratedPicture },
          },
          "illustrated",
          illustratedPicture,
        );

        let next = upsertVisionBoardItem(loadIdeateVisionBoardStore(), stamped);
        next = { ...next, imageStyle: "illustrated" };
        next = moveVisionItemToArea(
          next,
          stamped.id,
          resolvedArea ?? null,
          0,
          areaIds,
        );
        // If the board was full, moveVisionItemToArea leaves the item library-only
        // (no boardOrder) — force it onto the board so the tile is visible.
        const placed = next.items.find((row) => row.id === stamped.id);
        if (placed && typeof placed.boardOrder !== "number") {
          next = placeVisionItemInComposeSlot(next, stamped.id, 0);
        }
        const live = next.items.find((row) => row.id === stamped.id) ?? stamped;
        const paintUrl = live.imageUrl?.trim() || "";
        // Paint the tile before any cloud flush can race and briefly empty memory.
        setItems(next.items);
        if (paintUrl) {
          setTileUrls((prev) => {
            const merged = { ...prev, [live.id]: paintUrl };
            tileUrlsRef.current = merged;
            return merged;
          });
        }
        setFreshId(live.id);
        setPendingTiles((prev) => prev.filter((tile) => tile.id !== pendingId));
        // Local memory first; flush without the extra scheduleIdeateCloudPush(0) race.
        saveIdeateVisionBoardStoreLocal(next);
        if (signedIn) {
          try {
            await flushIdeateCloudNow();
          } catch {
            /* tile already on screen; sync can retry */
          }
        }
        await refresh();
        notifyMeditationGenerationComplete({
          jobId: pendingId,
          title: live.caption || live.label || "Your vision picture",
          href: "/manifest/vision-board",
        });
      } catch (e) {
        // Failed tile stays — tap to retry (consciously-vision-board-gpt-image).
        // Was: remove pending tile on failure.
        setPendingTiles((prev) =>
          prev.map((tile) =>
            tile.id === pendingId
              ? {
                  ...tile,
                  phase: "failed",
                  retry: { prompt, skipLikeness, fromMoment },
                }
              : tile,
          ),
        );
        const message =
          e instanceof Error ? e.message : "Generation failed";
        notifyMeditationGenerationFailed({
          jobId: pendingId,
          title: "Vision picture",
          error: message,
        });
        setError(message);
      }
    })();
  }, [
    createAreaId,
    lifeAreas,
    persistBoard,
    pictureAllowance,
    refresh,
    runGenerate,
    scenePrompt,
    signedIn,
  ]);
  onGenerateRef.current = onGenerate;

  /* Never leave Creating… spinning past 3 minutes. */
  useEffect(() => {
    const tick = window.setInterval(() => {
      const now = Date.now();
      setPendingTiles((prev) => {
        let changed = false;
        const next = prev.map((tile) => {
          if (
            tile.phase === "creating" &&
            typeof tile.startedAt === "number" &&
            now - tile.startedAt >= 180_000
          ) {
            changed = true;
            return { ...tile, phase: "failed" as const };
          }
          return tile;
        });
        return changed ? next : prev;
      });
    }, 5_000);
    return () => window.clearInterval(tick);
  }, []);

  const onRetryPending = useCallback(
    (tileId: string) => {
      const tile = pendingTiles.find((t) => t.id === tileId);
      if (!tile?.retry?.prompt) return;
      const { prompt, skipLikeness, fromMoment } = tile.retry;
      setPendingTiles((prev) =>
        prev.map((row) =>
          row.id === tileId
            ? { ...row, phase: "creating", startedAt: Date.now() }
            : row,
        ),
      );
      setError(null);
      void (async () => {
        try {
          const result = await runGenerate({
            prompt,
            style: "illustrated",
            ...(skipLikeness ? { skipLikeness: true } : {}),
          });
          if (result.allowance) setPictureAllowance(result.allowance);
          const finalPrompt = result.prompt?.trim() || prompt;
          const userCaption = fromMoment
            ? prompt
            : result.caption?.trim() ||
              prompt.replace(/\s+/g, " ").trim().replace(/[.]+$/g, "").replace(/^./, (c) =>
                c.toUpperCase(),
              );
          if (signedIn && !result.url) {
            throw new Error("Generated image did not sync to the cloud.");
          }
          let item: VisionBoardItem;
          if (signedIn) {
            item = {
              id: tileId,
              color: pickVisionSwatchColor(finalPrompt),
              label: visionLabelFromPrompt(finalPrompt),
              kind: "image",
              imageUrl: result.url!,
              ...(result.key ? { mediaKey: result.key } : {}),
              prompt: finalPrompt,
              userIdea: prompt,
              caption: userCaption,
              captionVoice: true,
              captionTidied: true,
              imageStyle: "illustrated",
              createdAt: new Date().toISOString(),
              ...(tile.lifeAreaId ? { lifeAreaIds: [tile.lifeAreaId] } : {}),
            };
          } else {
            const outBytes = Uint8Array.from(atob(result.imageBase64), (c) =>
              c.charCodeAt(0),
            );
            const mediaId = newVisionMediaId("scene");
            await putVisionMedia({
              id: mediaId,
              mimeType: result.mimeType,
              bytes: outBytes.buffer.slice(
                outBytes.byteOffset,
                outBytes.byteOffset + outBytes.byteLength,
              ),
              updatedAt: new Date().toISOString(),
            });
            item = {
              id: tileId,
              color: pickVisionSwatchColor(finalPrompt),
              label: visionLabelFromPrompt(finalPrompt),
              kind: "image",
              mediaId,
              ...(result.url ? { imageUrl: result.url } : {}),
              ...(result.key ? { mediaKey: result.key } : {}),
              prompt: finalPrompt,
              userIdea: prompt,
              caption: userCaption,
              captionVoice: true,
              captionTidied: true,
              imageStyle: "illustrated",
              createdAt: new Date().toISOString(),
              ...(tile.lifeAreaId ? { lifeAreaIds: [tile.lifeAreaId] } : {}),
            };
          }
          const illustratedPicture: VisionStylePicture = {
            ...(item.imageUrl ? { imageUrl: item.imageUrl } : {}),
            ...(item.mediaId ? { mediaId: item.mediaId } : {}),
            ...(item.mediaKey ? { mediaKey: item.mediaKey } : {}),
          };
          const stamped = showStylePicture(
            { ...item, styles: { illustrated: illustratedPicture } },
            "illustrated",
            illustratedPicture,
          );
          const areaIds = lifeAreas.map((area) => area.id);
          let next = upsertVisionBoardItem(loadIdeateVisionBoardStore(), stamped);
          next = { ...next, imageStyle: "illustrated" };
          next = moveVisionItemToArea(
            next,
            stamped.id,
            tile.lifeAreaId ?? null,
            0,
            areaIds,
          );
          const placed = next.items.find((row) => row.id === stamped.id);
          if (placed && typeof placed.boardOrder !== "number") {
            next = placeVisionItemInComposeSlot(next, stamped.id, 0);
          }
          const live = next.items.find((row) => row.id === stamped.id) ?? stamped;
          const paintUrl = live.imageUrl?.trim() || "";
          setItems(next.items);
          if (paintUrl) {
            setTileUrls((prev) => {
              const merged = { ...prev, [live.id]: paintUrl };
              tileUrlsRef.current = merged;
              return merged;
            });
          }
          setFreshId(live.id);
          setPendingTiles((prev) => prev.filter((row) => row.id !== tileId));
          saveIdeateVisionBoardStoreLocal(next);
          if (signedIn) {
            try {
              await flushIdeateCloudNow();
            } catch {
              /* */
            }
          }
          await refresh();
          notifyMeditationGenerationComplete({
            jobId: tileId,
            title: live.caption || live.label || "Your vision picture",
            href: "/manifest/vision-board",
          });
        } catch (e) {
          setPendingTiles((prev) =>
            prev.map((row) =>
              row.id === tileId ? { ...row, phase: "failed" } : row,
            ),
          );
          const message =
            e instanceof Error ? e.message : "Generation failed";
          notifyMeditationGenerationFailed({
            jobId: tileId,
            title: "Vision picture",
            error: message,
          });
        }
      })();
    },
    [lifeAreas, pendingTiles, refresh, runGenerate, signedIn],
  );

  const onPickUploadFiles = useCallback((list: FileList | null) => {
    if (!list?.length) return;
    const next = Array.from(list).filter((file) =>
      file.type.startsWith("image/"),
    );
    if (!next.length) {
      setError("Choose a photo or image file.");
      return;
    }
    setError(null);
    setPendingUploadFiles(next);
    setView({ kind: "upload" });
    if (boardFileInputRef.current) boardFileInputRef.current.value = "";
  }, []);

  const illustrateUploadItem = useCallback(
    async (itemId: string) => {
      const store = loadIdeateVisionBoardStore();
      const item = store.items.find((row) => row.id === itemId);
      if (!item || item.prompt?.trim()) return;

      const existing = item.styles?.illustrated;
      if (existing?.imageUrl || existing?.mediaId) {
        const next = upsertVisionBoardItem(
          store,
          showStylePicture(item, "illustrated", existing),
        );
        await persistBoard(next);
        await refresh();
        return;
      }

      setIllustratingIds((prev) => new Set(prev).add(itemId));
      setVisionRedrawing(itemId, true);
      setPendingTiles((prev) => prev.filter((tile) => tile.id !== itemId));

      try {
        const original = item.styles?.realistic ?? activeStylePicture(item);
        const sceneKey =
          original.mediaKey?.trim() ||
          visionKeyFromUrl(original.imageUrl) ||
          "";
        let sceneBase64: string | undefined;
        let sceneMimeType: string | undefined;
        if (!sceneKey && original.mediaId) {
          const rec = await getVisionMedia(original.mediaId);
          if (!rec) throw new Error("That picture is missing on this device.");
          const blob = new Blob([rec.bytes], { type: rec.mimeType });
          const prepared = await resizeImageFileForApi(blob, 1536, 0.9);
          const buf = await prepared.blob.arrayBuffer();
          sceneBase64 = await visionMediaToBase64({
            id: "tmp",
            mimeType: prepared.mimeType,
            bytes: buf,
            updatedAt: new Date().toISOString(),
          });
          sceneMimeType = prepared.mimeType;
        }
        if (!sceneKey && !sceneBase64) {
          throw new Error("That picture has no image to illustrate.");
        }

        const prompt =
          item.caption?.trim() ||
          item.label?.trim() ||
          "Redraw this photo as an illustration.";
        const result = await runGenerate({
          prompt,
          polishPrompt: false,
          style: "illustrated",
          skipLikeness: true,
          ...(sceneKey ? { sceneKey } : {}),
          ...(sceneBase64 ? { sceneBase64, sceneMimeType } : {}),
        });
        if (result.allowance) setPictureAllowance(result.allowance);

        let mediaId: string | undefined;
        if (!signedIn) {
          const outBytes = Uint8Array.from(atob(result.imageBase64), (c) =>
            c.charCodeAt(0),
          );
          mediaId = newVisionMediaId("scene");
          await putVisionMedia({
            id: mediaId,
            mimeType: result.mimeType,
            bytes: outBytes.buffer.slice(
              outBytes.byteOffset,
              outBytes.byteOffset + outBytes.byteLength,
            ),
            updatedAt: new Date().toISOString(),
          });
        } else if (!result.url) {
          throw new Error("Generated image did not sync to the cloud.");
        }

        const basis = sceneKey
          ? `scene:${sceneKey}`
          : original.mediaId
            ? `scene:${original.mediaId}`
            : "";
        const illustrated: VisionStylePicture = {
          ...(result.url ? { imageUrl: result.url } : {}),
          ...(mediaId ? { mediaId } : {}),
          ...(result.key ? { mediaKey: result.key } : {}),
          ...(basis ? { sourceKey: basis } : {}),
        };
        const stamped = showStylePicture(
          {
            ...item,
            styles: {
              ...item.styles,
              realistic: original,
            },
            imageStyle: "realistic",
          },
          "illustrated",
          illustrated,
        );
        await persistBoard(
          upsertVisionBoardItem(loadIdeateVisionBoardStore(), stamped),
        );
        await refresh();
      } catch (e) {
        const message =
          e instanceof Error ? e.message : "Could not illustrate that picture";
        notifyMeditationGenerationFailed({
          jobId: itemId,
          title: item.caption || item.label || "Vision upload",
          error: message,
        });
        setError(message);
      } finally {
        setVisionRedrawing(itemId, false);
        setIllustratingIds((prev) => {
          const next = new Set(prev);
          next.delete(itemId);
          return next;
        });
      }
    },
    [persistBoard, refresh, runGenerate, signedIn],
  );

  const useOriginalUpload = useCallback(
    async (itemId: string) => {
      const store = loadIdeateVisionBoardStore();
      const item = store.items.find((row) => row.id === itemId);
      const original = item?.styles?.realistic;
      if (!item || !original) return;
      await persistBoard(
        upsertVisionBoardItem(
          store,
          showStylePicture(item, "realistic", original),
        ),
      );
      await refresh();
    },
    [persistBoard, refresh],
  );

  const onAddUploadsToBoard = useCallback(
    async (opts: { illustrate: boolean }) => {
      const files = pendingUploadFiles;
      if (!files.length) return;
      setError(null);
      if (signedIn && !getMedimadeApiBase()) {
        setError("API URL is not configured.");
        return;
      }
      if (opts.illustrate && pictureAllowance && !pictureAllowance.canCreate) {
        setError(pictureAllowance.label);
        return;
      }
      if (
        opts.illustrate &&
        pictureAllowance &&
        pictureAllowance.remaining < files.length
      ) {
        setError(pictureAllowance.label);
        return;
      }

      const areaId = uploadAreaId;
      const areaIds = lifeAreas.map((area) => area.id);
      setBusy("upload");
      setPendingUploadFiles([]);
      setUploadAreaId(null);
      setView({ kind: "board" });

      const createdIds: string[] = [];
      try {
        for (const file of files) {
          const label =
            file.name.replace(/\.[^.]+$/, "").trim().slice(0, 48) ||
            "Uploaded";
          const id = newTileId();
          createdIds.push(id);
          setPendingTiles((prev) => [
            { id, lifeAreaId: areaId, phase: "uploading" },
            ...prev,
          ]);

          let item: VisionBoardItem;
          if (signedIn) {
            const prepared = await resizeImageFileForApi(file, 2048, 0.92);
            const apiBuf = await blobToArrayBuffer(prepared.blob);
            const imageBase64 = await visionMediaToBase64({
              id: "tmp",
              mimeType: prepared.mimeType,
              bytes: apiBuf,
              updatedAt: new Date().toISOString(),
            });
            const uploaded = await uploadIdeateVisionMedia({
              imageBase64,
              mimeType: prepared.mimeType,
              kind: "tile",
            });
            item = {
              id,
              color: pickVisionSwatchColor(label),
              label,
              kind: "image",
              imageUrl: uploaded.url,
              mediaKey: uploaded.key,
              imageStyle: "realistic",
              styles: {
                realistic: {
                  imageUrl: uploaded.url,
                  mediaKey: uploaded.key,
                },
              },
              createdAt: new Date().toISOString(),
              ...(areaId ? { lifeAreaIds: [areaId] } : {}),
            };
          } else {
            const fullBuf = await blobToArrayBuffer(file);
            const mediaId = newVisionMediaId("tile");
            await putVisionMedia({
              id: mediaId,
              mimeType: file.type || "image/jpeg",
              bytes: fullBuf,
              updatedAt: new Date().toISOString(),
            });
            item = {
              id,
              color: pickVisionSwatchColor(label),
              label,
              kind: "image",
              mediaId,
              imageStyle: "realistic",
              styles: { realistic: { mediaId } },
              createdAt: new Date().toISOString(),
              ...(areaId ? { lifeAreaIds: [areaId] } : {}),
            };
          }

          setFreshId(item.id);
          let next = upsertVisionBoardItem(loadIdeateVisionBoardStore(), item);
          next = moveVisionItemToArea(next, item.id, areaId, 0, areaIds);
          await persistBoard(next);
          setPendingTiles((prev) => prev.filter((tile) => tile.id !== id));
        }
        await refresh();

        if (opts.illustrate) {
          for (const id of createdIds) {
            void illustrateUploadItem(id);
          }
        }
      } catch (e) {
        for (const id of createdIds) {
          setPendingTiles((prev) => prev.filter((tile) => tile.id !== id));
        }
        const message =
          e instanceof Error ? e.message : "Could not add that image";
        notifyMeditationGenerationFailed({
          jobId: createdIds[0] || "upload",
          title: "Vision upload",
          error: message,
        });
        setError(message);
      } finally {
        setBusy(null);
        if (boardFileInputRef.current) boardFileInputRef.current.value = "";
      }
    },
    [
      illustrateUploadItem,
      lifeAreas,
      pendingUploadFiles,
      persistBoard,
      pictureAllowance,
      refresh,
      signedIn,
      uploadAreaId,
    ],
  );

  const onRemoveTile = useCallback(
    async (item: VisionBoardItem) => {
      if (!signedIn) {
        if (item.mediaId) await deleteVisionMedia(item.mediaId);
        for (const v of item.versions ?? []) {
          if (v.mediaId) await deleteVisionMedia(v.mediaId);
        }
      }
      closeTileMenu();
      let next = removeVisionBoardItem(loadIdeateVisionBoardStore(), item.id);
      /* Deleting the default hero / guest stand-in must not remake it. */
      if (
        isDefaultHeroVisionItem(item) ||
        item.id === "guest-vb-1" ||
        item.id === "demo-vb-1"
      ) {
        next = { ...next, defaultHeroSeeded: true };
      }
      await persistBoard(next);
      await refresh();
    },
    [closeTileMenu, persistBoard, refresh, signedIn],
  );

  const onRegenerateTile = useCallback(
    async (item: VisionBoardItem) => {
      setError(null);
      if (!getMedimadeApiBase()) {
        setError("API URL is not configured.");
        return;
      }
      const basePrompt = item.prompt?.trim();
      if (!basePrompt) {
        setError("This tile has no scene prompt to regenerate.");
        return;
      }

      setRefiningId(item.id);
      try {
        const result = await runGenerate({
          prompt: basePrompt,
          polishPrompt: false,
          style: visionImageStyleOf(item.imageStyle),
        });
        const finalPrompt = result.prompt?.trim() || basePrompt;

        let nextMediaId: string | undefined;
        let nextUrl = result.url;
        let nextKey = result.key;

        if (signedIn) {
          if (!result.url) {
            throw new Error("Generated image did not sync to the cloud.");
          }
        } else {
          const outBytes = Uint8Array.from(atob(result.imageBase64), (c) =>
            c.charCodeAt(0),
          );
          nextMediaId = newVisionMediaId("scene");
          await putVisionMedia({
            id: nextMediaId,
            mimeType: result.mimeType,
            bytes: outBytes.buffer.slice(
              outBytes.byteOffset,
              outBytes.byteOffset + outBytes.byteLength,
            ),
            updatedAt: new Date().toISOString(),
          });
        }

        const updated = applyVisionBoardRefinement(item, {
          prompt: finalPrompt,
          ...(nextUrl ? { imageUrl: nextUrl } : {}),
          ...(nextMediaId ? { mediaId: nextMediaId } : {}),
          ...(nextKey ? { mediaKey: nextKey } : {}),
          ...(item.changeRequest
            ? { changeRequest: item.changeRequest }
            : {}),
        });
        await persistBoard(
          upsertVisionBoardItem(loadIdeateVisionBoardStore(), updated),
        );
        closeTileMenu();
        await refresh();
      } catch (e) {
        setError(e instanceof Error ? e.message : "Regenerate failed");
      } finally {
        setRefiningId(null);
      }
    },
    [closeTileMenu, persistBoard, refresh, runGenerate, signedIn],
  );

  const onRefineTile = useCallback(
    async (item: VisionBoardItem) => {
      setError(null);
      if (!getMedimadeApiBase()) {
        setError("API URL is not configured.");
        return;
      }
      const change = refineDraft.trim();
      if (change.length < 2) {
        setError("Say how you’d like to change this image.");
        return;
      }
      const basePrompt = item.prompt?.trim();
      if (!basePrompt) {
        setError("This tile has no scene prompt to refine.");
        return;
      }

      setRefiningId(item.id);
      try {
        const result = await runGenerate({
          prompt: basePrompt,
          changeRequest: change,
          style: visionImageStyleOf(item.imageStyle),
        });
        const finalPrompt = result.prompt?.trim() || basePrompt;

        let nextMediaId: string | undefined;
        let nextUrl = result.url;
        let nextKey = result.key;

        if (signedIn) {
          if (!result.url) {
            throw new Error("Generated image did not sync to the cloud.");
          }
        } else {
          const outBytes = Uint8Array.from(atob(result.imageBase64), (c) =>
            c.charCodeAt(0),
          );
          nextMediaId = newVisionMediaId("scene");
          await putVisionMedia({
            id: nextMediaId,
            mimeType: result.mimeType,
            bytes: outBytes.buffer.slice(
              outBytes.byteOffset,
              outBytes.byteOffset + outBytes.byteLength,
            ),
            updatedAt: new Date().toISOString(),
          });
        }

        const updated = applyVisionBoardRefinement(item, {
          prompt: finalPrompt,
          ...(nextUrl ? { imageUrl: nextUrl } : {}),
          ...(nextMediaId ? { mediaId: nextMediaId } : {}),
          ...(nextKey ? { mediaKey: nextKey } : {}),
          changeRequest: change,
        });
        await persistBoard(
          upsertVisionBoardItem(loadIdeateVisionBoardStore(), updated),
        );
        closeTileMenu();
        await refresh();
      } catch (e) {
        setError(e instanceof Error ? e.message : "Refine failed");
      } finally {
        setRefiningId(null);
      }
    },
    [closeTileMenu, persistBoard, refineDraft, refresh, runGenerate, signedIn],
  );

  const onRestoreVersion = useCallback(
    async (item: VisionBoardItem, versionId: string) => {
      const updated = restoreVisionBoardVersion(item, versionId);
      if (!updated) return;
      closeTileMenu();
      await persistBoard(
        upsertVisionBoardItem(loadIdeateVisionBoardStore(), updated),
      );
      await refresh();
    },
    [closeTileMenu, persistBoard, refresh],
  );

  const onPlaceInCompose = useCallback(
    async (itemId: string, slotIndex: number) => {
      const next = placeVisionItemInComposeSlot(
        loadIdeateVisionBoardStore(),
        itemId,
        slotIndex,
      );
      await persistBoard(next);
      setItems(next.items);
    },
    [persistBoard],
  );

  const onToggleFavourite = useCallback(
    async (item: VisionBoardItem) => {
      const next = setVisionItemFavourite(
        loadIdeateVisionBoardStore(),
        item.id,
        !item.favourite,
      );
      await persistBoard(next);
      setItems(next.items);
    },
    [persistBoard],
  );

  const onRemoveFromBoard = useCallback(
    async (item: VisionBoardItem) => {
      const next = removeVisionItemFromBoard(
        loadIdeateVisionBoardStore(),
        item.id,
      );
      await persistBoard(next);
      setItems(next.items);
    },
    [persistBoard],
  );

  const onAddToBoard = useCallback(
    async (item: VisionBoardItem) => {
      const store = loadIdeateVisionBoardStore();
      const slots = getComposeSlotIds(store.items);
      const empty = slots.findIndex((id) => !id);
      if (empty < 0) {
        setError("Your board is full. Remove one to add another.");
                          return;
                        }
      const next = moveVisionItemToArea(
        store,
        item.id,
        visionAreaId(item),
        999,
        lifeAreas.map((area) => area.id),
      );
      await persistBoard(next);
      setItems(next.items);
    },
    [lifeAreas, persistBoard],
  );

  const onFeature = useCallback(
    async (item: VisionBoardItem) => {
      const store = loadIdeateVisionBoardStore();
      const slots = getComposeSlotIds(store.items);
      const onBoard = slots.includes(item.id);
      if (!onBoard && slots.every(Boolean)) {
        setError("Your board is full. Remove one to add another.");
        return;
      }
      const next = setVisionItemFeatured(store, item.id);
      await persistBoard(next);
      setItems(next.items);
    },
    [persistBoard],
  );

  const onApplyCrop = useCallback(
    async (item: VisionBoardItem, crop: VisionCrop | null, featured: boolean) => {
      const store = loadIdeateVisionBoardStore();
      const slots = getComposeSlotIds(store.items);
      const onBoard = slots.includes(item.id);
      if (featured && !onBoard && slots.every(Boolean)) {
        setError("Your board is full. Remove one to add another.");
                          return;
                        }
      const next = setVisionItemCrop(store, item.id, crop, featured);
      await persistBoard(next);
      setItems(next.items);
    },
    [persistBoard],
  );

  const onMeasure = useCallback(
    async (item: VisionBoardItem, width: number, height: number) => {
      const store = loadIdeateVisionBoardStore();
      const next = setVisionItemDimensions(store, item.id, width, height);
      if (next === store) return;
      await persistBoard(next);
      setItems(next.items);
    },
    [persistBoard],
  );

  const onNewTake = useCallback(
    async (item: VisionBoardItem): Promise<{ versionId: string } | null> => {
                          setError(null);
      const basePrompt = item.prompt?.trim();
      if (!basePrompt) {
        setError("This image has no scene to take again.");
        return null;
      }
      if (!getMedimadeApiBase()) {
        setError("API URL is not configured.");
        return null;
      }
      setRefiningId(item.id);
      try {
        const result = await runGenerate({
          prompt: basePrompt,
          polishPrompt: false,
          style: visionImageStyleOf(item.imageStyle),
          ...(item.mediaKey ? { continuityKey: item.mediaKey } : {}),
          ...(!item.mediaKey && item.mediaId
            ? { continuityMediaId: item.mediaId }
            : {}),
        });
        let nextMediaId: string | undefined;
        if (!signedIn) {
          const outBytes = Uint8Array.from(atob(result.imageBase64), (c) =>
            c.charCodeAt(0),
          );
          nextMediaId = newVisionMediaId("scene");
          await putVisionMedia({
            id: nextMediaId,
            mimeType: result.mimeType,
            bytes: outBytes.buffer.slice(
              outBytes.byteOffset,
              outBytes.byteOffset + outBytes.byteLength,
            ),
            updatedAt: new Date().toISOString(),
          });
        } else if (!result.url) {
          throw new Error("Generated image did not sync to the cloud.");
        }
        const current =
          loadIdeateVisionBoardStore().items.find((x) => x.id === item.id) ??
          item;
        const stashed = stashVisionBoardTake(current, {
          prompt: result.prompt?.trim() || basePrompt,
          ...(result.url ? { imageUrl: result.url } : {}),
          ...(nextMediaId ? { mediaId: nextMediaId } : {}),
          ...(result.key ? { mediaKey: result.key } : {}),
        });
        await persistBoard(
          upsertVisionBoardItem(loadIdeateVisionBoardStore(), stashed.item),
        );
        await refresh();
        return { versionId: stashed.versionId };
      } catch (e) {
        setError(e instanceof Error ? e.message : "New take failed");
        return null;
      } finally {
        setRefiningId(null);
      }
    },
    [persistBoard, refresh, runGenerate, signedIn],
  );

  const onUseVersion = useCallback(
    async (item: VisionBoardItem, versionId: string) => {
      const current =
        loadIdeateVisionBoardStore().items.find((x) => x.id === item.id) ??
        item;
      const restored = restoreVisionBoardVersion(current, versionId);
      if (!restored) return;
      await persistBoard(
        upsertVisionBoardItem(loadIdeateVisionBoardStore(), restored),
      );
      await refresh();
    },
    [persistBoard, refresh],
  );

  const hasReference = signedIn
    ? Boolean(selfRef?.url && (selfRef?.key || visionKeyFromUrl(selfRef?.url)))
    : Boolean(selfRef?.mediaId || selfRef?.url);

  const beginStyleSwitch = useCallback((next: VisionImageStyle, opts?: { skipLikeness?: boolean }) => {
    setImageStyle(next);
    /* Board toggle is view-only; opts path kept for photo-ask backfill. */
    if (opts) {
      void switchVisionImageStyle(next, opts).catch((e) =>
        setError(e instanceof Error ? e.message : "Couldn't switch image style"),
      );
      return;
    }
    viewVisionImageStyle(next);
  }, []);

  useLayoutEffect(() => {
    if (view.kind === "board") {
      setAppMobileSubpage(null);
      return () => setAppMobileSubpage(null);
    }
    if (view.kind === "photos") {
      setAppMobileSubpage({
        parent: "Vision board",
        title: "Photos of you",
        onBack: () => setView({ kind: "board" }),
      });
      return () => setAppMobileSubpage(null);
    }
    if (view.kind === "create") {
      setAppMobileSubpage({
        parent: "Vision board",
        title: "Create image",
        onBack: () => setView({ kind: "board" }),
      });
      return () => setAppMobileSubpage(null);
    }
    if (view.kind === "upload") {
      setAppMobileSubpage({
        parent: "Vision board",
        title: "Upload",
        onBack: () => setView({ kind: "board" }),
      });
      return () => setAppMobileSubpage(null);
    }
    setAppMobileSubpage({
      parent: "Vision board",
      title: "Picture",
      onBack: () => setView({ kind: "board" }),
    });
    return () => setAppMobileSubpage(null);
  }, [view]);

  useEffect(() => {
    return subscribeVisionFrames(() => {
      const store = loadIdeateVisionBoardStore();
      setItems(store.items);
      setImageStyle(resolvedVisionImageStyle(store));
      setTileUrls((prev) => {
        let changed = false;
        const next = { ...prev };
        for (const item of store.items) {
          if (item.imageUrl && next[item.id] !== item.imageUrl) {
            next[item.id] = item.imageUrl;
            changed = true;
          }
        }
        if (changed) tileUrlsRef.current = next;
        return changed ? next : prev;
      });
    });
  }, []);

  useEffect(() => {
    if (!styleConfirm) return;
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") setStyleConfirm(null);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [styleConfirm]);

  useEffect(() => {
    if (!hasReference) return;
    const pending = takePendingStyleRedraw();
    if (!pending) return;
    setPhotoAsk(null);
    beginStyleSwitch(pending);
  }, [beginStyleSwitch, hasReference, photoAsk]);

  const vbForNow = visionBoardForNowLine();

  return (
    <>
      {vbForNow ? (
        <div className="px-4 pt-3">
          <ManifestForNowLine text={vbForNow.text} href={vbForNow.href} />
        </div>
      ) : null}
      {undoMove ? (
        <button
          type="button"
          onClick={() => {
            undoMove.apply();
            setUndoMove(null);
          }}
          className="fixed bottom-[calc(58px+env(safe-area-inset-bottom,0px)+76px)] left-1/2 z-40 -translate-x-1/2 cursor-pointer rounded-full bg-foreground px-4 py-2 text-sm text-background"
        >
          {undoMove.label}
        </button>
      ) : null}
      {boardSearch.get("add") === "1" ? (
        <div className="px-4 pt-3">
          <button
            type="button"
            onClick={() => boardFileInputRef.current?.click()}
            className="inline-flex h-10 cursor-pointer items-center rounded-full border border-[#AFC2DC] px-4 text-sm font-semibold text-on-accent"
            style={{ backgroundColor: "var(--accent-button)", backgroundImage: "var(--accent-gradient-button)" }}
          >
            Choose an image
          </button>
        </div>
      ) : null}
      {boardSearch.get("reference") === "1" ? (
        <div className="px-4 pt-3">
          <button
            type="button"
            onClick={() => fileInputRef.current?.click()}
            className="inline-flex h-10 cursor-pointer items-center rounded-full border border-[#AFC2DC] px-4 text-sm font-semibold text-on-accent"
            style={{ backgroundColor: "var(--accent-button)", backgroundImage: "var(--accent-gradient-button)" }}
          >
            Add a photo of yourself
          </button>
        </div>
      ) : null}
      {boardSearch.get("wb") ? (
        <div className="px-4 pt-3">
          <WhiteboardBackChip areaId={boardSearch.get("wb")!} />
        </div>
      ) : null}
              <input
                ref={fileInputRef}
                type="file"
                accept="image/*"
                className="hidden"
        onChange={(e) => void onPickReference(e.target.files?.[0] ?? null)}
      />
              <input
                ref={extraFileInputRef}
                type="file"
                accept="image/*"
                className="hidden"
        onChange={(e) => void onPickExtraReference(e.target.files?.[0] ?? null)}
      />
      <input
        ref={boardFileInputRef}
        type="file"
        accept="image/*"
        multiple
        className="hidden"
        onChange={(e) => onPickUploadFiles(e.target.files)}
      />
      {view.kind === "photos" ? (
        <VisionBoardPhotosOfYou
          previewUrls={Array.from(
            { length: MAX_VISION_SELF_REFERENCES },
            (_, i) => selfPreviewUrls[i] ?? null,
          )}
          busy={busy === "ref"}
          uploadingSlot={uploadingPhotoSlot}
          howYouLook={visionHowYouLook(loadIdeateVisionBoardStore())}
          onHowYouLook={(value) => {
            const store = loadIdeateVisionBoardStore();
            const next = value.trim().slice(0, MAX_HOW_YOU_LOOK_CHARS);
            if (!next) {
              const { howYouLook: _drop, ...rest } = store;
              void _drop;
              void persistBoard({ ...rest, v: 2 });
              return;
            }
            void persistBoard({ ...store, v: 2, howYouLook: next });
          }}
          onPick={(slot) => {
            if (guestAddPhotoSheet()) return;
            photoSlotRef.current = slot;
            fileInputRef.current?.click();
          }}
          onClear={(slot) => void clearReferenceSlot(slot)}
          canContinue={selfRefs.length > 0 && uploadingPhotoSlot === null}
          onContinue={() => {
            if (view.next === "create") {
              setView({ kind: "create" });
              return;
            }
            setView({ kind: "board" });
          }}
        />
      ) : null}
      {view.kind === "create" ? (
        <VisionBoardCreateImage
          lifeAreas={lifeAreas}
          selectedAreaId={createAreaId}
          onSelectArea={setCreateAreaId}
          prompt={scenePrompt}
          onPrompt={(value) => {
            setError(null);
            setScenePrompt(value);
          }}
          onCreate={() => {
            // Was: if (guestBlocks("picture")) return;  (onGenerate opens the sheet for guests)
            void onGenerate(createAreaId);
          }}
          busy={busy === "gen"}
          error={error}
          allowance={pictureAllowance}
          areaPictures={
            createAreaId
              ? boardVisionItems(items)
                  .filter((item) => visionAreaId(item) === createAreaId)
                  .slice()
                  .sort((a, b) =>
                    (b.createdAt ?? "").localeCompare(a.createdAt ?? ""),
                  )
                  .map((item) => ({
                    id: item.id,
                    url: tileUrls[item.id] || visionPictureUrl(item) || null,
                    color: item.color || "var(--accent-soft)",
                    caption:
                      item.caption?.trim() ||
                      item.userIdea?.trim() ||
                      item.label?.trim() ||
                      "Picture",
                    userIdea: item.userIdea,
                  }))
              : []
          }
          selfPreviewUrl={selfPreviewUrl}
          userInitial={
            firstNameFromAccount(
              getMedimadeSessionDisplayName(),
              getMedimadeSessionEmail(),
            ).charAt(0) || "Y"
          }
          onAddPhoto={() => {
            // Shared guest: uploading a photo is a write — sheet, stay here.
            if (guestAddPhotoSheet()) return;
            setView({ kind: "photos", next: "create" });
          }}
        />
      ) : null}
      {view.kind === "upload" ? (
        <VisionBoardUpload
          files={pendingUploadFiles}
          lifeAreas={lifeAreas}
          selectedAreaId={uploadAreaId}
          onSelectArea={setUploadAreaId}
          onChooseFile={() => boardFileInputRef.current?.click()}
          onAddToBoard={(opts) => void onAddUploadsToBoard(opts)}
          busy={busy === "upload"}
          error={error}
          allowance={pictureAllowance}
        />
      ) : null}
      {view.kind === "picture"
        ? (() => {
            const item = items.find((row) => row.id === view.itemId);
            if (!item) return null;
            const url = tileUrls[item.id] || item.imageUrl || null;
            return (
              <VisionBoardPicture
                item={item}
                url={url}
                lifeAreas={lifeAreas}
                imageStyle={imageStyle}
                onStyle={(next) => beginStyleSwitch(next)}
                illustrating={illustratingIds.has(item.id)}
                allowance={pictureAllowance}
                onIllustrate={() => void illustrateUploadItem(item.id)}
                onUseOriginal={() => void useOriginalUpload(item.id)}
                onSelectArea={(areaId) => {
                  const next = moveVisionItemToArea(
                    loadIdeateVisionBoardStore(),
                    item.id,
                    areaId,
                    999,
                    lifeAreas.map((area) => area.id),
                  );
                  void persistBoard(next).then(() => setItems(next.items));
                }}
              >
                <div className="rounded-[20px] border border-border bg-card px-5 py-4 shadow-[0_2px_10px_rgb(15_27_45_/_0.04)] sm:px-6">
                  <div className="flex flex-wrap gap-2">
                    {item.prompt?.trim() ? (
                      <button
                        type="button"
                        className="h-10 cursor-pointer rounded-full border border-border px-3.5 text-sm font-semibold"
                        onClick={() => void onNewTake(item)}
                      >
                        New take
                      </button>
                    ) : null}
                    <button
                      type="button"
                      className="h-10 cursor-pointer rounded-full border border-border px-3.5 text-sm font-semibold"
                      onClick={() => void onToggleFavourite(item)}
                    >
                      {item.favourite ? "Unfavourite" : "Favourite"}
                    </button>
                    <button
                      type="button"
                      className="h-10 cursor-pointer rounded-full border border-border px-3.5 text-sm font-semibold"
                      onClick={() => {
                        void onRemoveFromBoard(item);
                        setView({ kind: "board" });
                      }}
                    >
                      Remove from board
                    </button>
                  </div>
                </div>
              </VisionBoardPicture>
            );
          })()
        : null}
      {view.kind === "board" ? (
      <VisionBoardLayout
        items={items}
        imageStyle={imageStyle}
        onStyle={(next) => beginStyleSwitch(next)}
        onDropImage={(itemId, areaId, index) => {
          const store = loadIdeateVisionBoardStore();
          const item = store.items.find((entry) => entry.id === itemId);
          if (!item) return;
          const previousArea = visionAreaId(item);
          const areaIds = lifeAreas.map((area) => area.id);
          const next = moveVisionItemToArea(store, itemId, areaId, index, areaIds);
          if (next === store) {
            setError("Your board is full. Remove one to add another.");
            return;
          }
          void persistBoard(next).then(() => setItems(next.items));
          if (previousArea !== areaId) {
            const name = lifeAreas.find((area) => area.id === areaId)?.title ?? "General";
            setUndoMove({
              label: `Moved to ${name} · Undo`,
              apply: () => {
                void persistBoard(store).then(() => setItems(store.items));
              },
            });
          }
        }}
        onMoveArea={(areaId, direction) => {
          const store = loadIdeateStore();
          const index = store.dreams.findIndex((dream) => dream.id === areaId);
          const nextIndex = index + direction;
          if (index < 0 || nextIndex < 0 || nextIndex >= store.dreams.length) return;
          const dreams = store.dreams.slice();
          const [row] = dreams.splice(index, 1);
          if (!row) return;
          dreams.splice(nextIndex, 0, row);
          saveIdeateStore({ ...store, dreams });
          refreshLifeAreas();
        }}
        onCaption={(item, caption) => {
          const store = loadIdeateVisionBoardStore();
          const next = upsertVisionBoardItem(store, {
            ...item,
            ...(caption
              ? { caption, captionVoice: true, captionTidied: true }
              : {
                  caption: undefined,
                  captionVoice: undefined,
                  captionTidied: undefined,
                }),
          });
          void persistBoard(next).then(() => setItems(next.items));
        }}
        tileUrls={tileUrls}
        lifeAreas={lifeAreas}
        hydrated={hydrated}
        busy={busy}
        error={error}
        scenePrompt={scenePrompt}
        onScenePrompt={setScenePrompt}
        onGenerate={(areaId) => {
          // Was: if (guestBlocks("picture")) return;  (onGenerate opens the sheet for guests)
          void onGenerate(areaId);
        }}
        onUploadClick={() => {
          if (guestBlocks("generic")) return;
          setUploadAreaId(null);
          setPendingUploadFiles([]);
          boardFileInputRef.current?.click();
        }}
        onToggleFavourite={(item) => void onToggleFavourite(item)}
        onPlace={(itemId, slot) => void onPlaceInCompose(itemId, slot)}
        onRemoveFromBoard={(item) => void onRemoveFromBoard(item)}
        onAddToBoard={(item) => void onAddToBoard(item)}
        onFeature={(item) => void onFeature(item)}
        onApplyCrop={(item, crop, featured) => void onApplyCrop(item, crop, featured)}
        onMeasure={(item, width, height) => void onMeasure(item, width, height)}
        onNewTake={onNewTake}
        onUseVersion={(item, versionId) => void onUseVersion(item, versionId)}
        freshId={freshId}
        pendingTiles={pendingTiles}
        onRetryPending={onRetryPending}
        selfPreviewUrl={selfPreviewUrl}
        selfPreviewUrls={selfPreviewUrls}
        hasReference={hasReference}
        hasSelfPhotos={selfRefs.length > 0}
        extraRefs={extraRefs}
        extraPreviewUrls={extraPreviewUrls}
        onPickSelf={() => {
          if (guestAddPhotoSheet()) return;
          photoSlotRef.current = 0;
          fileInputRef.current?.click();
        }}
        onClearSelf={() => void clearReference()}
        onPickExtra={() => {
          if (guestAddPhotoSheet()) return;
          extraFileInputRef.current?.click();
        }}
        onClearExtra={(id) => void clearExtraReference(id)}
        onExtraDescription={(id, value) => void updateExtraDescription(id, value)}
        selfFileName={selfRef?.fileName ?? null}
        onEditPhotos={() => setView({ kind: "photos", next: "board" })}
        onOpenCreate={() => {
          // Was: if (guestBlocks("picture")) return;  (guests may open Create image)
          // Guests never have Photos of you — skip that step, Create image shows "Add photo".
          if (!hasReference && !isSharedGuestSession()) {
            setView({ kind: "photos", next: "create" });
            return;
          }
          setError(null);
          setCreateAreaId(null);
          setView({ kind: "create" });
        }}
        onOpenPicture={(item) => setView({ kind: "picture", itemId: item.id })}
      />
      ) : null}
      {styleConfirm ? (
        <StyleConfirm
          style={styleConfirm}
          count={missingStyleIds(items, styleConfirm).length}
          uploads={visionHasUploads(items)}
          onCancel={() => setStyleConfirm(null)}
          onConfirm={() => {
            const next = styleConfirm;
            setStyleConfirm(null);
            const needsPhoto =
              !hasVisionLikeness() &&
              (next === "realistic" || illustratedNeedsLikeness(items));
            if (needsPhoto) {
              setPhotoAskStyle(next);
              setPendingStyleRedraw(next);
              setPhotoAsk(items[0] ?? ({ id: "style" } as VisionBoardItem));
              return;
            }
            beginStyleSwitch(next);
          }}
        />
      ) : null}
      {photoAsk ? (
        <div className="fixed inset-0 z-[160] flex items-end justify-center bg-black/40 sm:items-center">
          <div className="w-full max-w-md rounded-t-[20px] bg-card p-6 sm:rounded-[20px]">
            <h2 className="font-display text-2xl">Add your photo</h2>
            <p className="mt-2 text-sm text-muted">
              {photoAskStyle === "illustrated"
                ? "Illustrations use your photo so they look like you."
                : "Realistic images can use a photo of you. Skip makes this one without your likeness."}
            </p>
            <div className="mt-5 flex flex-col gap-2">
              <button
                type="button"
                className="accent-fill-gradient h-11 cursor-pointer rounded-full text-sm font-semibold text-on-accent"
                onClick={() => fileInputRef.current?.click()}
              >
                Add a photo
              </button>
              {photoAskStyle === "illustrated" ? null : (
              <button
                type="button"
                className="h-11 cursor-pointer rounded-full border border-border text-sm font-semibold"
                onClick={() => {
                  setPhotoAsk(null);
                  takePendingStyleRedraw();
                  beginStyleSwitch("realistic", { skipLikeness: true });
                }}
              >
                Skip
              </button>
              )}
              <button
                type="button"
                className="h-11 cursor-pointer text-sm font-semibold text-muted"
                onClick={() => {
                  takePendingStyleRedraw();
                  setPhotoAsk(null);
                }}
              >
                Cancel
              </button>
            </div>
          </div>
        </div>
      ) : null}
    </>
  );
}
