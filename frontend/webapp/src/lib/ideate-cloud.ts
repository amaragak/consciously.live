/**
 * Cloud Ideate (Manifest) sync for signed-in users. Cloud is the source of truth.
 *
 * - Working copy: module memory (sync reads for the UI).
 * - Durable copy: IndexedDB snapshot (paint on open, offline fallback).
 * - Reads: paint snapshot → GET cloud → replace (merge if unsent edits).
 * - Writes: memory + snapshot now; queue row in the IDB outbox; flush
 *   debounced (typing) or immediately (discrete). Sender re-fetches and
 *   merges before PUT so a stale device never silently overwrites the cloud.
 * - Conflicts: three-way latest-change-wins per item (sync-merge).
 */

import {
  readAccountLocalStorage,
  removeAccountLocalStorage,
} from "@/lib/account-scoped-storage";
import {
  outboxClearDomain,
  outboxList,
  outboxPut,
  syncCacheDelete,
  syncCacheGet,
  syncCachePut,
  type SyncOutboxRow,
} from "@/lib/sync/sync-db";
import {
  mergeById3,
  mergeScalar3,
  nowIso,
  stableJson,
} from "@/lib/sync/sync-merge";
import {
  flushSyncOutbox,
  registerSyncDomain,
  scheduleSyncFlush,
} from "@/lib/sync/sync-outbox";
import { isAppOffline } from "@/lib/app-online";
import { isSharedGuestSession } from "@/lib/shared-guest";

/** Was: localStorage SWR bundle — migrated into IndexedDB once, then removed. */
const LEGACY_IDEATE_DEVICE_CACHE_KEY = "mm_ideate_swr_cache_v1";
const IDEATE_SNAPSHOT_KEY = "ideate.snapshot";
const IDEATE_BASE_KEY = "ideate.base";
const IDEATE_DOMAIN = "ideate";
/** Typing / rapid edits. */
export const IDEATE_DEBOUNCE_MS = 2_500;
import {
  getMedimadeSessionJwt,
  isMedimadeAccessJwtUsable,
  isMedimadeSessionActive,
} from "@/lib/auth-session";
import type { IdeateStoreV2 } from "@/lib/plan-ideate-store";
import { withoutDemoIdeateStore } from "@/lib/ideate-demo-seed";
import {
  clearIdeateManifestoDeviceData,
  clearIdeateManifestoMemoryOnly,
  loadIdeateManifestoStore,
  saveIdeateManifestoStoreLocal,
  type IdeateManifestoStoreV1,
} from "@/lib/ideate-manifesto";
import {
  clearManifestoStoryDeviceData,
  clearManifestoStoryMemoryOnly,
  emptyManifestoStoryStore,
  loadManifestoStoryStore,
  normalizeManifestoStoryStore,
  saveManifestoStoryStoreLocal,
  stripStoryForCloud,
  type ManifestoStoryStoreV1,
} from "@/lib/manifesto-story";
import {
  clearIdeateStoreDeviceData,
  clearIdeateStoreMemoryOnly,
  loadIdeateStoreRaw,
  saveIdeateStoreLocal,
} from "@/lib/plan-ideate-store";
import {
  clearIdeateValuesDeviceData,
  clearIdeateValuesMemoryOnly,
  loadIdeateValuesStore,
  saveIdeateValuesStoreLocal,
  type IdeateValuesStoreV1,
} from "@/lib/ideate-values";
import {
  clearIdeateRegretsDeviceData,
  clearIdeateRegretsMemoryOnly,
  loadIdeateRegretsStore,
  saveIdeateRegretsStoreLocal,
  type IdeateRegretsStoreV1,
} from "@/lib/ideate-regrets";
import {
  clearIdeateQuotesDeviceData,
  clearIdeateQuotesMemoryOnly,
  loadIdeateQuotesStore,
  saveIdeateQuotesStoreLocal,
  type IdeateQuotesStoreV1,
} from "@/lib/ideate-quotes";
import {
  clearIdeateVisionBoardDeviceData,
  clearIdeateVisionBoardMemoryOnly,
  loadIdeateVisionBoardStore,
  saveIdeateVisionBoardStoreLocal,
  type IdeateVisionBoardStoreV1,
  type VisionBoardItem,
  type VisionExtraReference,
  type VisionSelfReference,
} from "@/lib/ideate-vision-board";
import {
  clearIdeateReflectionQuestionsDeviceData,
  clearIdeateReflectionQuestionsMemoryOnly,
  loadIdeateReflectionQuestionsStore,
  saveIdeateReflectionQuestionsStoreLocal,
  type IdeateReflectionQuestionsStoreV1,
} from "@/lib/ideate-reflection-questions";
import {
  fetchIdeateStoreRemote,
  getMedimadeApiBase,
  putIdeateStoreRemote,
  type IdeateCloudBundle,
} from "@/lib/medimade-api";
import {
  applyHomePinsStore,
  homePinsSnapshot,
} from "@/lib/home-pins";
import {
  applyManifestPinsStore,
  manifestPinsSnapshot,
} from "@/lib/manifest-pins";

export type { IdeateCloudBundle };

let pulledThisSession = false;
/** True once memory holds the device snapshot (or a cloud copy) for this session. */
let memoryReady = false;
let suppressCloudPushDepth = 0;
/** Single-flight GET — overlapping callers share one request; never discard a good apply. */
let pullInFlight: Promise<{ applied: boolean; empty: boolean }> | null = null;
const listeners = new Set<() => void>();

export function wasIdeateStorePulledThisSession(): boolean {
  return pulledThisSession;
}

export function markIdeateStorePulledThisSession(): void {
  pulledThisSession = true;
}

export function clearIdeateCloudSessionCache(): void {
  pulledThisSession = false;
  // Do not null pullInFlight mid-request — callers await the shared promise.
}

/** Clear in-memory signed-in copy only (unused by pull — kept for rare callers). */
export function clearIdeateSignedInWorkingCopy(): void {
  clearIdeateCloudSessionCache();
  memoryReady = false;
  clearIdeateStoreMemoryOnly();
  clearIdeateVisionBoardMemoryOnly();
  clearIdeateReflectionQuestionsMemoryOnly();
  clearIdeateValuesMemoryOnly();
  clearIdeateRegretsMemoryOnly();
  clearIdeateQuotesMemoryOnly();
  clearIdeateManifestoMemoryOnly();
  clearManifestoStoryMemoryOnly();
}

/** Explicit logout — clears device copies. Never reseeds demos. */
export function wipeIdeateDeviceData(_opts?: { clearBackup?: boolean }): void {
  clearIdeateCloudSessionCache();
  memoryReady = false;
  clearIdeateStoreDeviceData();
  clearIdeateVisionBoardDeviceData();
  clearIdeateReflectionQuestionsDeviceData();
  clearIdeateValuesDeviceData();
  clearIdeateRegretsDeviceData();
  clearIdeateQuotesDeviceData();
  clearIdeateManifestoDeviceData();
  clearManifestoStoryDeviceData();
  if (typeof window !== "undefined") {
    try {
      removeAccountLocalStorage("mm_ideate_demo_seed_v1");
      removeAccountLocalStorage("mm_ideate_demo_seed_v2");
      removeAccountLocalStorage("mm_ideate_demo_seed_v3");
      removeAccountLocalStorage("mm_ideate_demo_seed_v4");
      removeAccountLocalStorage("mm_ideate_demo_seed_v5");
      removeAccountLocalStorage("mm_ideate_demo_seed_v6");
      removeAccountLocalStorage("mm_ideate_demo_seed_v7");
      removeAccountLocalStorage("mm_ideate_account_backup_v1");
      removeAccountLocalStorage("mm_plan_dreams_v1");
      removeAccountLocalStorage("mm_ideate_vision_board_v1");
      removeAccountLocalStorage("mm_ideate_reflection_questions_v1");
      removeAccountLocalStorage("mm_ideate_values_v1");
      removeAccountLocalStorage("mm_ideate_regrets_v1");
      removeAccountLocalStorage("mm_ideate_quotes_v1");
      removeAccountLocalStorage("mm_ideate_manifesto_v1");
      removeAccountLocalStorage("mm_manifesto_story_v1");
      removeAccountLocalStorage(LEGACY_IDEATE_DEVICE_CACHE_KEY);
    } catch {
      /* */
    }
  }
  void syncCacheDelete(IDEATE_SNAPSHOT_KEY);
  void syncCacheDelete(IDEATE_BASE_KEY);
  void outboxClearDomain(IDEATE_DOMAIN);
  notifyIdeateCloud();
}

/** Write the current working copy to IndexedDB (survives app close). */
function persistIdeateSnapshot(): void {
  if (!isSignedIn()) return;
  void syncCachePut(IDEATE_SNAPSHOT_KEY, buildIdeateLocalSnapshot());
}

function readLegacyLsBundle(): IdeateCloudBundle | null {
  try {
    const raw = readAccountLocalStorage(LEGACY_IDEATE_DEVICE_CACHE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as { bundle?: IdeateCloudBundle };
    return parsed?.bundle && typeof parsed.bundle === "object" ? parsed.bundle : null;
  } catch {
    return null;
  }
}

let hydrateInFlight: Promise<boolean> | null = null;

/**
 * Paint signed-in memory from the IndexedDB snapshot when memory is empty
 * (cold start / offline). Returns true if memory now has content.
 */
export function hydrateIdeateFromDeviceCache(): Promise<boolean> {
  if (!isSignedIn()) return Promise.resolve(false);
  if (memoryReady) return Promise.resolve(signedInIdeateMemoryHasContent());
  if (hydrateInFlight) return hydrateInFlight;
  hydrateInFlight = (async () => {
    let bundle = await syncCacheGet<IdeateCloudBundle>(IDEATE_SNAPSHOT_KEY);
    if (!bundle) {
      bundle = readLegacyLsBundle();
      if (bundle) {
        await syncCachePut(IDEATE_SNAPSHOT_KEY, bundle);
        if (!(await syncCacheGet(IDEATE_BASE_KEY))) {
          await syncCachePut(IDEATE_BASE_KEY, bundle);
        }
      }
    }
    try {
      removeAccountLocalStorage(LEGACY_IDEATE_DEVICE_CACHE_KEY);
    } catch {
      /* */
    }
    if (memoryReady) return signedInIdeateMemoryHasContent();
    if (bundle && ideateBundleHasContent(bundle)) {
      if (signedInIdeateMemoryHasContent()) {
        // Edited before the snapshot loaded — keep both (no base → union).
        applyIdeateCloudBundle(
          mergeIdeateBundles(undefined, buildIdeateLocalSnapshot(), bundle),
        );
      } else {
        applyIdeateCloudBundle(bundle, { persist: false });
      }
    }
    memoryReady = true;
    return signedInIdeateMemoryHasContent();
  })().finally(() => {
    hydrateInFlight = null;
  });
  return hydrateInFlight;
}

export function subscribeIdeateCloud(listener: () => void): () => void {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

/** Notify same-tab listeners after a local Ideate edit (chat actions, Focus sync, etc.). */
export function notifyIdeateStoreChanged(): void {
  notifyIdeateCloud();
}

function notifyIdeateCloud(): void {
  for (const l of listeners) l();
}

function isSignedIn(): boolean {
  return isMedimadeSessionActive();
}

function withCloudPushSuppressed(fn: () => void): void {
  suppressCloudPushDepth += 1;
  try {
    fn();
  } finally {
    suppressCloudPushDepth -= 1;
  }
}

function emptyIdeate(): IdeateStoreV2 {
  return { v: 2, dreams: [], subtasks: [], todos: [], resistanceEntries: [] };
}

function emptyVision(): IdeateVisionBoardStoreV1 {
  return {
    v: 2,
    items: [],
    selfReference: null,
    selfReferences: [],
    extraReferences: [],
  };
}

/** Cloud never stores device IndexedDB ids — only CloudFront url/key. */
function cloudSelfReference(
  ref: VisionSelfReference | null | undefined,
): VisionSelfReference | null {
  if (!ref?.url || !ref.key) return null;
  if (String(ref.mediaId || "").startsWith("demo-")) return null;
  return {
    url: ref.url,
    key: ref.key,
    mimeType: ref.mimeType,
    fileName: ref.fileName,
    width: ref.width,
    height: ref.height,
    byteLength: ref.byteLength,
    updatedAt: ref.updatedAt,
  };
}

function cloudExtraReference(
  ref: VisionExtraReference,
): VisionExtraReference | null {
  const base = cloudSelfReference(ref);
  if (!base) return null;
  return {
    ...base,
    id: ref.id,
    description: String(ref.description || "").slice(0, 280),
  };
}

function cloudVisionItem(item: VisionBoardItem): VisionBoardItem | null {
  if (item.id.startsWith("demo-vb-") || item.id.startsWith("demo-")) return null;
  const { mediaId: _drop, ...rest } = item;
  void _drop;
  // Signed-in tiles need a CloudFront URL to show on other devices.
  if (rest.kind === "image" && !rest.imageUrl) return null;
  return rest;
}

function stripVisionForCloud(
  board: IdeateVisionBoardStoreV1,
): IdeateVisionBoardStoreV1 {
  const selfReferences = (board.selfReferences?.length
    ? board.selfReferences
    : board.selfReference
      ? [board.selfReference]
      : []
  )
    .map(cloudSelfReference)
    .filter((r): r is VisionSelfReference => Boolean(r))
    .slice(0, 3);
  return {
    v: 2,
    items: board.items
      .map(cloudVisionItem)
      .filter((i): i is VisionBoardItem => Boolean(i))
      .slice(0, 48),
    selfReference: selfReferences[0] ?? null,
    selfReferences,
    ...(board.imageStyle === "illustrated" || board.imageStyle === "realistic"
      ? { imageStyle: board.imageStyle }
      : {}),
    ...(board.boardGrouped ? { boardGrouped: true } : {}),
    ...(board.defaultHeroSeeded ? { defaultHeroSeeded: true } : {}),
    ...(typeof board.howYouLook === "string" && board.howYouLook.trim()
      ? { howYouLook: board.howYouLook.trim().slice(0, 300) }
      : {}),
    extraReferences: (board.extraReferences ?? [])
      .map(cloudExtraReference)
      .filter((r): r is VisionExtraReference => Boolean(r))
      .slice(0, 3),
  };
}

function stripQuestionsForCloud(
  qs: IdeateReflectionQuestionsStoreV1,
): IdeateReflectionQuestionsStoreV1 {
  return {
    v: 1,
    questions: qs.questions.filter((q) => !q.id.startsWith("demo-rq-")),
  };
}

function stripValuesForCloud(store: IdeateValuesStoreV1): IdeateValuesStoreV1 {
  return {
    v: 1,
    values: store.values
      .filter((v) => !v.id.startsWith("demo-val-"))
      .slice(0, 40),
  };
}

function stripRegretsForCloud(store: IdeateRegretsStoreV1): IdeateRegretsStoreV1 {
  return {
    v: 1,
    regrets: store.regrets
      .filter((r) => !r.id.startsWith("demo-regret-"))
      .slice(0, 40),
  };
}

function stripQuotesForCloud(store: IdeateQuotesStoreV1): IdeateQuotesStoreV1 {
  return {
    v: 1,
    quotes: store.quotes
      .filter((q) => !q.id.startsWith("demo-quote-"))
      .slice(0, 40),
  };
}

function stripManifestoForCloud(
  store: IdeateManifestoStoreV1,
): IdeateManifestoStoreV1 {
  const text = typeof store.text === "string" ? store.text.trim() : "";
  return {
    v: 1,
    text,
    updatedAt:
      typeof store.updatedAt === "string" && store.updatedAt.trim()
        ? store.updatedAt
        : new Date().toISOString(),
  };
}

/** When this device last edited Manifest data (or adopted a cloud copy). */
let localEditedAt = "1970-01-01T00:00:00.000Z";

/** Unstripped working copy — what IndexedDB keeps and what merges operate on. */
export function buildIdeateLocalSnapshot(): IdeateCloudBundle {
  return {
    version: 1,
    updatedAt: localEditedAt,
    ideate: withoutDemoIdeateStore(loadIdeateStoreRaw()),
    visionBoard: loadIdeateVisionBoardStore(),
    reflectionQuestions: loadIdeateReflectionQuestionsStore(),
    values: loadIdeateValuesStore(),
    regrets: loadIdeateRegretsStore(),
    quotes: loadIdeateQuotesStore(),
    manifesto: loadIdeateManifestoStore(),
    story: loadManifestoStoryStore(),
    homePins: homePinsSnapshot(),
    manifestPins: manifestPinsSnapshot(),
  };
}

/** Cloud shape: drops demo rows, device-only media ids, uploads in flight. */
function stripBundleForCloud(bundle: IdeateCloudBundle): IdeateCloudBundle {
  return {
    version: 1,
    updatedAt: bundle.updatedAt,
    ideate: withoutDemoIdeateStore(
      (bundle.ideate as IdeateStoreV2) ?? emptyIdeate(),
    ),
    visionBoard: stripVisionForCloud(
      (bundle.visionBoard as IdeateVisionBoardStoreV1) ?? emptyVision(),
    ),
    reflectionQuestions: stripQuestionsForCloud(
      (bundle.reflectionQuestions as IdeateReflectionQuestionsStoreV1) ?? {
        v: 1,
        questions: [],
      },
    ),
    values: stripValuesForCloud(
      (bundle.values as IdeateValuesStoreV1) ?? { v: 1, values: [] },
    ),
    regrets: stripRegretsForCloud(
      (bundle.regrets as IdeateRegretsStoreV1) ?? { v: 1, regrets: [] },
    ),
    quotes: stripQuotesForCloud(
      (bundle.quotes as IdeateQuotesStoreV1) ?? { v: 1, quotes: [] },
    ),
    manifesto: stripManifestoForCloud(
      (bundle.manifesto as IdeateManifestoStoreV1) ?? {
        v: 1,
        text: "",
        updatedAt: bundle.updatedAt,
      },
    ),
    story: stripStoryForCloud(
      normalizeManifestoStoryStore(bundle.story) ?? emptyManifestoStoryStore(),
    ),
    homePins: bundle.homePins ?? { v: 1, pins: [] },
    manifestPins: bundle.manifestPins ?? { v: 1, pins: [] },
  };
}

export function buildIdeateCloudBundle(): IdeateCloudBundle {
  return stripBundleForCloud(buildIdeateLocalSnapshot());
}

type Rec = Record<string, unknown>;

function isRec(v: unknown): v is Rec {
  return Boolean(v) && typeof v === "object" && !Array.isArray(v);
}

function isIdArray(v: unknown): v is { id: string }[] {
  return (
    Array.isArray(v) &&
    v.every((x) => isRec(x) && typeof x.id === "string")
  );
}

/** Per section: id arrays merge per item; everything else latest-wins as a whole. */
function mergeSection3(
  base: unknown,
  local: unknown,
  remote: unknown,
  clock: { localAt: string; remoteAt: string },
): unknown {
  if (!isRec(local) || !isRec(remote)) {
    return mergeScalar3(base, local, remote, clock);
  }
  const b = isRec(base) ? base : undefined;
  const out: Rec = {};
  const keys = new Set([...Object.keys(local), ...Object.keys(remote)]);
  for (const k of keys) {
    const lv = local[k];
    const rv = remote[k];
    const bv = b?.[k];
    if (
      (lv === undefined || isIdArray(lv)) &&
      (rv === undefined || isIdArray(rv)) &&
      (lv !== undefined || rv !== undefined)
    ) {
      out[k] = mergeById3(
        isIdArray(bv) ? bv : undefined,
        (lv as { id: string }[] | undefined) ?? [],
        (rv as { id: string }[] | undefined) ?? [],
        clock,
        (item) => (item as Rec).updatedAt,
      );
    } else {
      const v = mergeScalar3(bv, lv, rv, clock);
      if (v !== undefined) out[k] = v;
    }
  }
  return out;
}

const BUNDLE_SECTIONS = [
  "ideate",
  "visionBoard",
  "reflectionQuestions",
  "values",
  "regrets",
  "quotes",
  "manifesto",
  "story",
  "homePins",
  "manifestPins",
] as const;

/** Three-way latest-change-wins merge of whole Manifest bundles. */
export function mergeIdeateBundles(
  base: IdeateCloudBundle | null | undefined,
  local: IdeateCloudBundle,
  remote: IdeateCloudBundle,
): IdeateCloudBundle {
  const clock = { localAt: local.updatedAt, remoteAt: remote.updatedAt };
  const out: IdeateCloudBundle = {
    version: 1,
    updatedAt:
      Date.parse(local.updatedAt) > Date.parse(remote.updatedAt)
        ? local.updatedAt
        : remote.updatedAt,
    ideate: null,
    visionBoard: null,
    reflectionQuestions: null,
  };
  for (const key of BUNDLE_SECTIONS) {
    out[key] = mergeSection3(base?.[key], local[key], remote[key], clock);
  }
  return out;
}

/** Same Manifest content, ignoring the bundle timestamp. */
function sameCloudContent(a: IdeateCloudBundle, b: IdeateCloudBundle): boolean {
  const strip = (x: IdeateCloudBundle) => {
    const s = stripBundleForCloud(x) as Rec;
    const { updatedAt: _u, ...rest } = s;
    void _u;
    return stableJson(rest);
  };
  return strip(a) === strip(b);
}

function ideateBundleHasContent(bundle: IdeateCloudBundle): boolean {
  const ideate = bundle.ideate as IdeateStoreV2 | null | undefined;
  const vision = bundle.visionBoard as IdeateVisionBoardStoreV1 | null | undefined;
  const qs = bundle.reflectionQuestions as
    | IdeateReflectionQuestionsStoreV1
    | null
    | undefined;
  const values = bundle.values as IdeateValuesStoreV1 | null | undefined;
  const regrets = bundle.regrets as IdeateRegretsStoreV1 | null | undefined;
  const quotes = bundle.quotes as IdeateQuotesStoreV1 | null | undefined;
  const manifesto = bundle.manifesto as IdeateManifestoStoreV1 | null | undefined;
  const story = bundle.story as ManifestoStoryStoreV1 | null | undefined;
  if ((ideate?.dreams?.length ?? 0) > 0) return true;
  if ((vision?.items?.length ?? 0) > 0) return true;
  if (vision?.selfReference?.url || vision?.selfReference?.key) return true;
  if ((qs?.questions?.length ?? 0) > 0) return true;
  if ((values?.values?.length ?? 0) > 0) return true;
  if ((regrets?.regrets?.length ?? 0) > 0) return true;
  if ((quotes?.quotes?.length ?? 0) > 0) return true;
  if ((manifesto?.text?.trim().length ?? 0) > 0) return true;
  if ((story?.draft?.trim().length ?? 0) > 0) return true;
  if ((story?.versions?.length ?? 0) > 0) return true;
  if ((story?.chatIntake?.messages?.length ?? 0) > 0) return true;
  const pins = bundle.homePins as { pins?: unknown[] } | null | undefined;
  if ((pins?.pins?.length ?? 0) > 0) return true;
  return false;
}

export function ideateCloudBundleHasContent(bundle: IdeateCloudBundle): boolean {
  return ideateBundleHasContent(bundle);
}

export function signedInIdeateMemoryHasContent(): boolean {
  try {
    if (!isSignedIn()) return false;
    return ideateBundleHasContent(buildIdeateCloudBundle());
  } catch {
    return false;
  }
}

/**
 * Replace signed-in memory with a bundle (cloud copy, merge result, or the
 * IndexedDB snapshot). Never queues a push.
 */
export function applyIdeateCloudBundle(
  bundle: IdeateCloudBundle,
  opts?: { persist?: boolean },
): void {
  withCloudPushSuppressed(() => {
    const ideate = withoutDemoIdeateStore(
      (bundle.ideate as IdeateStoreV2) ?? emptyIdeate(),
    );
    saveIdeateStoreLocal(ideate);

    // Apply vision as stored in cloud — do not re-strip (that is PUT-only).
    const rawVision =
      (bundle.visionBoard as IdeateVisionBoardStoreV1) ?? emptyVision();
    const cloudSelfRefs = Array.isArray(rawVision.selfReferences)
      ? rawVision.selfReferences.slice(0, 3)
      : rawVision.selfReference
        ? [rawVision.selfReference]
        : [];
    saveIdeateVisionBoardStoreLocal({
      v: 2,
      items: Array.isArray(rawVision.items) ? rawVision.items.slice(0, 48) : [],
      selfReference: cloudSelfRefs[0] ?? rawVision.selfReference ?? null,
      selfReferences: cloudSelfRefs,
      extraReferences: Array.isArray(rawVision.extraReferences)
        ? rawVision.extraReferences.slice(0, 3)
        : [],
      ...(rawVision.imageStyle === "illustrated" || rawVision.imageStyle === "realistic"
        ? { imageStyle: rawVision.imageStyle }
        : {}),
      ...(rawVision.boardGrouped ? { boardGrouped: true } : {}),
    });

    saveIdeateReflectionQuestionsStoreLocal(
      (bundle.reflectionQuestions as IdeateReflectionQuestionsStoreV1) ?? {
        v: 1,
        questions: [],
      },
    );
    saveIdeateValuesStoreLocal(
      (bundle.values as IdeateValuesStoreV1) ?? { v: 1, values: [] },
    );
    saveIdeateRegretsStoreLocal(
      (bundle.regrets as IdeateRegretsStoreV1) ?? { v: 1, regrets: [] },
    );
    saveIdeateQuotesStoreLocal(
      (bundle.quotes as IdeateQuotesStoreV1) ?? { v: 1, quotes: [] },
    );
    saveIdeateManifestoStoreLocal(
      (bundle.manifesto as IdeateManifestoStoreV1) ?? {
        v: 1,
        text: "",
        updatedAt: new Date().toISOString(),
      },
    );
    // Was: preferManifestoStoryStore(local, remote) — kept a "richer" local
    // draft over the cloud. Conflicts are now resolved by the merge first.
    saveManifestoStoryStoreLocal(
      normalizeManifestoStoryStore(bundle.story) ?? emptyManifestoStoryStore(),
    );
    if (bundle.homePins != null) {
      applyHomePinsStore(bundle.homePins);
    }
    if (bundle.manifestPins != null) {
      applyManifestPinsStore(bundle.manifestPins);
    }
  });
  if (typeof bundle.updatedAt === "string") localEditedAt = bundle.updatedAt;
  memoryReady = true;
  if (opts?.persist !== false) persistIdeateSnapshot();
  notifyIdeateCloud();
}

function hasIdeateSession(): boolean {
  return (
    isSignedIn() &&
    Boolean(getMedimadeApiBase()) &&
    isMedimadeAccessJwtUsable(getMedimadeSessionJwt())
  );
}

function emptyBundle(updatedAt: string): IdeateCloudBundle {
  return {
    version: 1,
    updatedAt,
    ideate: emptyIdeate(),
    visionBoard: emptyVision(),
    reflectionQuestions: { v: 1, questions: [] },
    values: { v: 1, values: [] },
    regrets: { v: 1, regrets: [] },
    quotes: { v: 1, quotes: [] },
    manifesto: { v: 1, text: "", updatedAt },
    story: emptyManifestoStoryStore(),
    homePins: { v: 1, pins: [] },
    manifestPins: { v: 1, pins: [] },
  };
}

function sameSnapshot(a: IdeateCloudBundle, b: IdeateCloudBundle): boolean {
  const { updatedAt: _a, ...ra } = a as Rec;
  const { updatedAt: _b, ...rb } = b as Rec;
  void _a;
  void _b;
  return stableJson(ra) === stableJson(rb);
}

let enqueueChain: Promise<void> = Promise.resolve();

/** Snapshot → IndexedDB + replace the queued Manifest write (one row, latest wins). */
function enqueueIdeateSnapshot(snap: IdeateCloudBundle): Promise<void> {
  enqueueChain = enqueueChain
    .then(async () => {
      await syncCachePut(IDEATE_SNAPSHOT_KEY, snap);
      await outboxPut(IDEATE_DOMAIN, "store", snap, snap.updatedAt);
    })
    .catch((e) => console.warn("[ideate] queue write failed", e));
  return enqueueChain;
}

/**
 * Adopt a cloud copy. Unsent local edits are folded in (three-way, latest
 * change wins); if the result differs from the cloud it is queued back.
 *
 * Never treat "no base yet" as "remote wins" — that dropped finished vision
 * tiles (they already have CloudFront urls) whenever a pull raced a generate.
 * Only advance the agreed base when this device has nothing left to push.
 */
async function reconcileWithRemote(
  remote: IdeateCloudBundle,
): Promise<IdeateCloudBundle> {
  const base = await syncCacheGet<IdeateCloudBundle>(IDEATE_BASE_KEY);
  const pending = (await outboxList()).some((r) => r.domain === IDEATE_DOMAIN);
  const local = buildIdeateLocalSnapshot();
  let next = mergeIdeateBundles(base, local, remote);
  // Edits made while the GET was in flight sit on top.
  const current = buildIdeateLocalSnapshot();
  if (!sameSnapshot(current, local)) {
    next = mergeIdeateBundles(local, current, next);
  }
  applyIdeateCloudBundle(next);
  if (sameCloudContent(next, remote)) {
    await syncCachePut(IDEATE_BASE_KEY, remote);
    if (pending && sameSnapshot(buildIdeateLocalSnapshot(), next)) {
      await outboxClearDomain(IDEATE_DOMAIN);
    }
  } else {
    await enqueueIdeateSnapshot(buildIdeateLocalSnapshot());
    void flushSyncOutbox();
  }
  return next;
}

/**
 * Fetch the cloud copy and replace memory + the IndexedDB snapshot.
 * Runs on app open and every Manifest screen load. Offline / failure keeps
 * the device copy. Concurrent callers share one request.
 */
export async function pullIdeateStoreFromCloud(_opts?: {
  force?: boolean;
}): Promise<{
  applied: boolean;
  empty: boolean;
}> {
  if (!hasIdeateSession()) {
    if (isSignedIn()) await hydrateIdeateFromDeviceCache();
    return { applied: false, empty: !signedInIdeateMemoryHasContent() };
  }
  if (pullInFlight) return pullInFlight;

  pullInFlight = (async () => {
    try {
      await hydrateIdeateFromDeviceCache();
      if (isAppOffline()) {
        return { applied: false, empty: !signedInIdeateMemoryHasContent() };
      }
      const { store: remote, authenticated } = await fetchIdeateStoreRemote();
      if (!authenticated) {
        return { applied: false, empty: false };
      }
      if (remote && typeof remote === "object") {
        const next = await reconcileWithRemote(remote);
        markIdeateStorePulledThisSession();
        return { applied: true, empty: !ideateBundleHasContent(next) };
      }
      markIdeateStorePulledThisSession();
      const base = await syncCacheGet<IdeateCloudBundle>(IDEATE_BASE_KEY);
      if (base) {
        // Cloud emptied since we last agreed (e.g. Reset) — deletions win
        // over untouched local rows.
        const next = await reconcileWithRemote(
          emptyBundle("1970-01-01T00:00:00.000Z"),
        );
        return { applied: true, empty: !ideateBundleHasContent(next) };
      }
      if (signedInIdeateMemoryHasContent()) {
        // Created on this device before it ever synced — upload it.
        await enqueueIdeateSnapshot(buildIdeateLocalSnapshot());
        void flushSyncOutbox();
        return { applied: false, empty: false };
      }
      applyIdeateCloudBundle(emptyBundle(nowIso()));
      return { applied: true, empty: true };
    } catch (err) {
      console.warn("[ideate] cloud GET failed — showing device copy", err);
      return { applied: false, empty: !signedInIdeateMemoryHasContent() };
    } finally {
      pullInFlight = null;
    }
  })();

  return pullInFlight;
}

/** Outbox sender: re-fetch, merge, PUT, then fold any cloud changes into memory. */
async function sendIdeateRow(row: SyncOutboxRow): Promise<void> {
  // Shared guest: edits stay on this device — never PUT (server would 403).
  if (isSharedGuestSession()) return;
  if (!hasIdeateSession()) throw new Error("No usable session");
  await hydrateIdeateFromDeviceCache();
  const payload = row.payload as IdeateCloudBundle;
  const local =
    signedInIdeateMemoryHasContent() || !ideateBundleHasContent(payload)
      ? buildIdeateLocalSnapshot()
      : payload;
  const { store: remote, authenticated } = await fetchIdeateStoreRemote();
  if (!authenticated) throw new Error("Session not accepted");
  const base = await syncCacheGet<IdeateCloudBundle>(IDEATE_BASE_KEY);
  const merged = remote ? mergeIdeateBundles(base, local, remote) : local;
  const outgoing = stripBundleForCloud({ ...merged, updatedAt: nowIso() });

  let saved: IdeateCloudBundle | null = remote;
  if (!remote || !sameCloudContent(outgoing, remote)) {
    if (!ideateBundleHasContent(outgoing)) {
      // Server refuses empty-over-content; nothing more this row can do.
      if (remote) await syncCachePut(IDEATE_BASE_KEY, remote);
    } else {
      saved = (await putIdeateStoreRemote(outgoing)) ?? outgoing;
    }
  }
  if (saved) await syncCachePut(IDEATE_BASE_KEY, saved);
  markIdeateStorePulledThisSession();

  const current = buildIdeateLocalSnapshot();
  const next = sameSnapshot(current, local)
    ? merged
    : mergeIdeateBundles(local, current, merged);
  if (!sameSnapshot(next, current)) applyIdeateCloudBundle(next);
}

registerSyncDomain(IDEATE_DOMAIN, sendIdeateRow);

function queueIdeateEdit(): Promise<void> {
  localEditedAt = nowIso();
  return enqueueIdeateSnapshot(buildIdeateLocalSnapshot());
}

/**
 * After a user edit: save to IndexedDB + queue now; send after `delayMs`
 * (rapid edits). Use `flushIdeateCloudNow` for discrete changes.
 */
export function scheduleIdeateCloudPush(delayMs = IDEATE_DEBOUNCE_MS): void {
  if (isSharedGuestSession()) return; // guest: local-only
  if (!isSignedIn()) return;
  if (suppressCloudPushDepth > 0) return;
  if (!memoryReady) {
    void hydrateIdeateFromDeviceCache().then(() =>
      scheduleIdeateCloudPush(delayMs),
    );
    return;
  }
  void queueIdeateEdit().then(() => scheduleSyncFlush(delayMs));
}

/** Discrete change (delete, Tracker tick, vision move/upload): send now. */
export async function flushIdeateCloudNow(): Promise<void> {
  if (isSharedGuestSession()) return; // guest: local-only
  if (!isSignedIn()) return;
  if (suppressCloudPushDepth > 0) return;
  if (!memoryReady) await hydrateIdeateFromDeviceCache();
  await queueIdeateEdit();
  await flushSyncOutbox();
}

/** Leaving a Manifest screen: send anything still waiting on the debounce. */
export function flushIdeatePendingNow(): Promise<void> {
  if (isSharedGuestSession()) return Promise.resolve(); // guest: local-only
  if (!isSignedIn()) return Promise.resolve();
  return enqueueChain.then(() => flushSyncOutbox());
}

/** @deprecated No-op — localStorage backup sync removed. */
export function persistIdeateAccountBackupIfNeeded(): void {
  /* intentionally empty */
}
