/**
 * Guest story create / edit → sign-up hand-off (consciously-guest-create-flows).
 *
 * A guest's story edits live on screen only (see `beginGuestStoryEditSession`).
 * At the final Create / Prepare tap we keep just what the guest wrote or
 * changed (not the demo story they started from) and carry it into the new
 * account's story as Input.
 */

import {
  emptyStoryChatIntake,
  guestStoryBaselineStore,
  storyInputBlocks,
  type ManifestoStoryStoreV1,
  type StoryChatMessageV1,
} from "@/lib/manifesto-story";
import { guestCreateFinal } from "@/lib/shared-guest";

export const GUEST_STORY_RESUME_PATH = "/manifest/story";

export type GuestStoryDraftInput = {
  id: string;
  text: string;
  createdAt: string;
  /** Came from the free-text draft, not a chat answer. */
  fromDraft?: boolean;
};

/** Input blocks the guest added or changed relative to the story they opened. */
export function guestStoryDraftInputs(
  store: ManifestoStoryStoreV1,
): GuestStoryDraftInput[] {
  const baseline = guestStoryBaselineStore();
  const before = new Map(
    (baseline ? storyInputBlocks(baseline) : []).map((b) => [
      b.id,
      b.text.trim(),
    ]),
  );
  return storyInputBlocks(store)
    .filter((b) => b.text.trim() && before.get(b.id) !== b.text.trim())
    .map((b) => ({
      id: b.id,
      text: b.text.trim(),
      createdAt: b.createdAt,
      ...(b.fromDraft ? { fromDraft: true } : {}),
    }));
}

/**
 * Story final tap (Prepare / Create / Regenerate / Narrate / Raise): open the
 * sign-up sheet for a shared guest. Returns true when it did (caller stops).
 */
export function guestStoryFinal(store: ManifestoStoryStoreV1): boolean {
  return guestCreateFinal("create_story", {
    flow: "story",
    resumePath: GUEST_STORY_RESUME_PATH,
    payload: { inputs: guestStoryDraftInputs(store) },
  });
}

/** Fold a guest's inputs into the new account's story (never replaces its own). */
export function applyGuestStoryDraftInputs(
  store: ManifestoStoryStoreV1,
  inputs: readonly GuestStoryDraftInput[],
): ManifestoStoryStoreV1 {
  const have = new Set(storyInputBlocks(store).map((b) => b.text.trim()));
  const add = inputs.filter((i) => i.text.trim() && !have.has(i.text.trim()));
  if (add.length === 0) return store;
  const intake = store.chatIntake ?? emptyStoryChatIntake();
  const now = new Date().toISOString();
  const taken = new Set(intake.messages.map((m) => m.id));
  const messages: StoryChatMessageV1[] = add.map((i, n) => ({
    id: taken.has(i.id) ? `${i.id}-g${n}` : i.id,
    role: "user" as const,
    text: i.text,
    createdAt: i.createdAt || now,
  }));
  return {
    ...store,
    chatIntake: {
      ...intake,
      messages: [...intake.messages, ...messages],
      updatedAt: now,
    },
  };
}
