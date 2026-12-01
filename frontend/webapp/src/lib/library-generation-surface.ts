/**
 * Library Creations surface presence + completion routing.
 * When Library is mounted, completed gens autoplay there; otherwise inbox notify.
 * Ready/failed events always fire so non-Library listeners (e.g. Story Narrate)
 * can clear pending UI even when the inbox path is used.
 *
 * Autoplay is only for the tab that started the job (session-scoped). Other open
 * tabs still refresh pending UI but must not start playback.
 */

export type MeditationGenerationReadyDetail = {
  jobId: string;
  audioKey: string;
  title: string;
  /** True only in the tab that called Create / started this job. */
  autoplay: boolean;
};

export type MeditationGenerationFailedDetail = {
  jobId: string;
  title: string;
  error: string;
};

const READY_EVENT = "mm-meditation-generation-ready";
const FAILED_EVENT = "mm-meditation-generation-failed";
const HANDLED_KEY = "mm_meditation_ready_handled_v1";
/** Job ids started in this browser tab (sessionStorage — not shared across tabs). */
const CREATED_IN_TAB_KEY = "mm_meditation_created_in_tab_v1";

let surfaceCount = 0;

export function registerLibraryGenerationSurface(): () => void {
  surfaceCount += 1;
  return () => {
    surfaceCount = Math.max(0, surfaceCount - 1);
  };
}

export function isLibraryGenerationSurfaceActive(): boolean {
  return surfaceCount > 0;
}

function readJobIdList(key: string): string[] {
  if (typeof window === "undefined") return [];
  try {
    const raw = sessionStorage.getItem(key);
    if (!raw) return [];
    const arr = JSON.parse(raw) as unknown;
    return Array.isArray(arr)
      ? arr.filter((x): x is string => typeof x === "string")
      : [];
  } catch {
    return [];
  }
}

function writeJobIdList(key: string, list: string[]): void {
  if (typeof window === "undefined") return;
  try {
    sessionStorage.setItem(key, JSON.stringify(list.slice(-40)));
  } catch {
    /* ignore */
  }
}

function alreadyHandled(jobId: string): boolean {
  return readJobIdList(HANDLED_KEY).includes(jobId);
}

function rememberHandled(jobId: string): void {
  const list = readJobIdList(HANDLED_KEY);
  if (list.includes(jobId)) return;
  writeJobIdList(HANDLED_KEY, [...list, jobId]);
}

/** Call when this tab starts a meditation audio job (Create, Story, Focus, …). */
export function rememberMeditationJobCreatedInThisTab(jobId: string): void {
  const id = jobId.trim();
  if (!id) return;
  const list = readJobIdList(CREATED_IN_TAB_KEY);
  if (list.includes(id)) return;
  writeJobIdList(CREATED_IN_TAB_KEY, [...list, id]);
}

export function wasMeditationJobCreatedInThisTab(jobId: string): boolean {
  return readJobIdList(CREATED_IN_TAB_KEY).includes(jobId.trim());
}

export function dispatchMeditationGenerationReady(
  detail: MeditationGenerationReadyDetail,
): void {
  if (typeof window === "undefined") return;
  window.dispatchEvent(new CustomEvent(READY_EVENT, { detail }));
}

export function onMeditationGenerationReady(
  handler: (detail: MeditationGenerationReadyDetail) => void,
): () => void {
  if (typeof window === "undefined") return () => {};
  const fn = (e: Event) => {
    const ce = e as CustomEvent<MeditationGenerationReadyDetail>;
    if (ce.detail?.jobId && ce.detail?.audioKey) handler(ce.detail);
  };
  window.addEventListener(READY_EVENT, fn);
  return () => window.removeEventListener(READY_EVENT, fn);
}

export function dispatchMeditationGenerationFailed(
  detail: MeditationGenerationFailedDetail,
): void {
  if (typeof window === "undefined") return;
  window.dispatchEvent(new CustomEvent(FAILED_EVENT, { detail }));
}

export function onMeditationGenerationFailed(
  handler: (detail: MeditationGenerationFailedDetail) => void,
): () => void {
  if (typeof window === "undefined") return () => {};
  const fn = (e: Event) => {
    const ce = e as CustomEvent<MeditationGenerationFailedDetail>;
    if (ce.detail?.jobId) handler(ce.detail);
  };
  window.addEventListener(FAILED_EVENT, fn);
  return () => window.removeEventListener(FAILED_EVENT, fn);
}

/**
 * Single completion side-effect: autoplay on Library (creator tab only),
 * inbox notify on the creator tab when Library isn't open. Other tabs skip
 * play/notify but still get the ready event to clear pending UI.
 * Deduped per tab so global + Library pollers can both call safely.
 */
export function routeMeditationGenerationReady(params: {
  jobId: string;
  audioKey: string;
  title: string;
}): "autoplay" | "notify" | "skipped" {
  const jobId = params.jobId.trim();
  const audioKey = params.audioKey.trim();
  if (!jobId || !audioKey) return "skipped";
  if (alreadyHandled(jobId)) return "skipped";
  rememberHandled(jobId);
  const title = params.title.trim() || "Your meditation";
  const mine = wasMeditationJobCreatedInThisTab(jobId);
  if (!mine) {
    dispatchMeditationGenerationReady({
      jobId,
      audioKey,
      title,
      autoplay: false,
    });
    return "skipped";
  }
  const libraryOpen = isLibraryGenerationSurfaceActive();
  dispatchMeditationGenerationReady({
    jobId,
    audioKey,
    title,
    // Autoplay only when Library is open on the creating tab.
    autoplay: libraryOpen,
  });
  return libraryOpen ? "autoplay" : "notify";
}
