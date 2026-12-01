/**
 * Poll pending meditation audio jobs app-wide (not only on Library).
 */

import {
  getMeditationAudioJobStatus,
  listLibraryMeditations,
} from "@/lib/medimade-api";
import { notifyMeditationGenerationComplete, notifyMeditationGenerationFailed } from "@/lib/meditation-generation-notifications";
import {
  dispatchMeditationGenerationFailed,
  routeMeditationGenerationReady,
} from "@/lib/library-generation-surface";
import {
  libraryItemSatisfiesPending,
  loadPendingGenerations,
  savePendingGenerations,
  type PendingLibraryGeneration,
} from "@/lib/pending-library-generations";
import {
  patchFocusPreflightLinkByJobId,
  upsertFocusPreflightLink,
} from "@/lib/focus-preflight-link";

const STALE_PENDING_MS = 1000 * 60 * 60 * 12; // 12h
const POLL_MS = 5000;

let pollTimer: number | null = null;
let pollInFlight = false;

async function tickPendingJobs(): Promise<void> {
  if (pollInFlight) return;
  const current = loadPendingGenerations();
  if (current.length === 0) {
    stopPendingMeditationJobPoller();
    return;
  }
  pollInFlight = true;
  try {
    let changed = false;
    const next: PendingLibraryGeneration[] = [];
    for (const p of current) {
      try {
        const st = await getMeditationAudioJobStatus(p.jobId);
        const nextTitle = (st.title ?? "").trim();
        const nextDesc = (st.description ?? "").trim();
        const nextP: PendingLibraryGeneration =
          nextTitle || nextDesc ? { ...p } : { ...p };
        if (nextTitle && nextTitle !== p.title) {
          changed = true;
          nextP.title = nextTitle;
        }
        if (nextDesc && nextDesc !== (p.description ?? "")) {
          changed = true;
          nextP.description = nextDesc;
        }

        if (st.status === "completed") {
          const audioKey = (st.audioKey ?? "").trim();
          const withKey = audioKey ? { ...nextP, audioKey } : nextP;
          if (!audioKey) {
            next.push({ ...withKey, status: "running" });
            changed = true;
            patchFocusPreflightLinkByJobId(p.jobId, {
              status: "running",
              title: nextP.title,
            });
            continue;
          }
          // Keep the generating card until the catalogued library row exists.
          try {
            const list = await listLibraryMeditations();
            const found = list.some((it) =>
              libraryItemSatisfiesPending(it, withKey),
            );
            if (!found) {
              next.push({ ...withKey, status: "running" });
              changed = true;
              patchFocusPreflightLinkByJobId(p.jobId, {
                status: "running",
                title: nextP.title,
              });
              continue;
            }
          } catch {
            next.push({ ...withKey, status: "running" });
            changed = true;
            continue;
          }
          changed = true;
          const audioUrl =
            typeof st.audioUrl === "string" && st.audioUrl.trim()
              ? st.audioUrl.trim()
              : null;
          patchFocusPreflightLinkByJobId(p.jobId, {
            status: "ready",
            title: nextP.title,
            audioKey,
            audioUrl,
          });
          if (p.focusSubtaskId?.trim()) {
            upsertFocusPreflightLink({
              subtaskId: p.focusSubtaskId.trim(),
              jobId: p.jobId,
              title: nextP.title,
              status: "ready",
              audioKey,
              audioUrl,
              createdAt: p.createdAt,
            });
          }
          const routed = routeMeditationGenerationReady({
            jobId: p.jobId,
            audioKey,
            title: nextP.title || "Your meditation",
          });
          if (routed === "notify") {
            // Warm the voice stem so the first play click starts without a cold-CDN hitch.
            if (audioUrl && typeof Audio !== "undefined") {
              try {
                const warm = new Audio();
                warm.preload = "auto";
                warm.src = audioUrl;
              } catch {
                /* ignore */
              }
            }
            notifyMeditationGenerationComplete({
              jobId: p.jobId,
              title: nextP.title || "Your meditation",
              href: `/meditate/library/creations?focus=${encodeURIComponent(audioKey)}&play=1`,
            });
          }
          continue;
        }

        if (st.status === "failed") {
          changed = true;
          const err = st.error ?? "Generation failed";
          notifyMeditationGenerationFailed({
            jobId: p.jobId,
            title: nextP.title,
            error: err,
          });
          dispatchMeditationGenerationFailed({
            jobId: p.jobId,
            title: nextP.title || "Your meditation",
            error: err,
          });
          patchFocusPreflightLinkByJobId(p.jobId, {
            status: "failed",
            title: nextP.title,
            error: err,
          });
          if (p.focusSubtaskId?.trim()) {
            upsertFocusPreflightLink({
              subtaskId: p.focusSubtaskId.trim(),
              jobId: p.jobId,
              title: nextP.title,
              status: "failed",
              error: err,
              createdAt: p.createdAt,
            });
          }
          next.push({
            ...nextP,
            status: "failed",
            error: err,
          });
          continue;
        }

        const createdMs = Date.parse(p.createdAt ?? "");
        const stale =
          Number.isFinite(createdMs) &&
          Date.now() - createdMs > STALE_PENDING_MS;
        if (stale) {
          changed = true;
          const err =
            "This has been generating for a long time. Please try again from Create.";
          patchFocusPreflightLinkByJobId(p.jobId, {
            status: "failed",
            error: err,
          });
          next.push({
            ...nextP,
            status: "failed",
            error: err,
          });
          continue;
        }

        const runStatus = st.status === "running" ? "running" : "pending";
        patchFocusPreflightLinkByJobId(p.jobId, {
          status: runStatus,
          title: nextP.title,
        });
        next.push({
          ...nextP,
          status: runStatus,
        });
      } catch {
        next.push(p);
      }
    }
    if (changed) savePendingGenerations(next);
    else if (next.length !== current.length) savePendingGenerations(next);
  } finally {
    pollInFlight = false;
  }
}

export function startPendingMeditationJobPoller(): void {
  if (typeof window === "undefined") return;
  if (pollTimer != null) return;
  void tickPendingJobs();
  pollTimer = window.setInterval(() => {
    void tickPendingJobs();
  }, POLL_MS);
}

export function stopPendingMeditationJobPoller(): void {
  if (typeof window === "undefined") return;
  if (pollTimer != null) {
    window.clearInterval(pollTimer);
    pollTimer = null;
  }
}

/** Ensure the poller is running whenever there are pending jobs. */
export function ensurePendingMeditationJobPoller(): void {
  if (typeof window === "undefined") return;
  if (loadPendingGenerations().some((p) => p.status !== "failed")) {
    startPendingMeditationJobPoller();
  }
}
