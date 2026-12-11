/**
 * Async worker: applies guest-source@ → guest@ after a guest-source write.
 * Invoked only by backend writer lambdas (InvocationType Event) — never by
 * guest sessions. Idempotent; serialised via a Dynamo lease so bursts coalesce
 * and the final state always reflects the last write.
 */

import { runLiveMirrorSerialized } from "./_shared/guest-source-mirror";

export type GuestSourceMirrorEvent = {
  reason?: string | null;
  surface?: string | null;
  at?: string;
};

export async function handler(
  event: GuestSourceMirrorEvent = {},
): Promise<{ ok: boolean; status?: string; runs?: number; error?: string }> {
  const hint = {
    reason: event.reason ?? undefined,
    surface: event.surface ?? undefined,
  };
  try {
    const r = await runLiveMirrorSerialized(hint);
    console.log("[guest-source-mirror-worker] done", { ...hint, ...r });
    return { ok: true, ...r };
  } catch (e) {
    const message = e instanceof Error ? e.message : String(e);
    // Logged, then rethrown so Lambda's async retry (idempotent) re-runs it.
    console.error("[guest-source-mirror-worker] FAILED", {
      ...hint,
      message,
      stack: e instanceof Error ? e.stack : undefined,
    });
    throw e;
  }
}
