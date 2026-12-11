/**
 * Fixed example content for guests inside the create flows
 * (consciously-guest-create-flows). A guest walks every step, but no model is
 * ever called for them — any step that would call AI before the final
 * Generate / Create shows these lines instead, or skips the AI part.
 */

import type { CreateFlowChatTurn } from "@/lib/create-one-flow-state";
import type { StoryChatQuestion } from "@/lib/manifesto-story-chat-questions";

/* ----------------------------- Create meditation ----------------------------- */

const SHAPE_OPENING =
  "Hi, I’m your guide. With your own account I’d ask a few short questions here to shape this meditation around you. For now, tell me in a line or two what you’d like it to help with.";

const SHAPE_REPLY =
  "Thank you, that’s a good place to start. With your own account I’d keep asking until the meditation fits you. For now, that’s enough: choose your voice and sound next, then create it. [[READY]]";

/** Raw coach text (markers included) — same shape the model would stream. */
export function guestShapeExampleReply(
  chat: readonly CreateFlowChatTurn[],
): string {
  const spoke = chat.some((m) => m.role === "user" && !m.kind);
  return spoke ? SHAPE_REPLY : SHAPE_OPENING;
}

/** Everything the guest said in a meditation draft, as one plain line of text. */
export function guestMeditationIntentionText(
  prompt: string,
  chat: readonly CreateFlowChatTurn[],
): string {
  const parts: string[] = [];
  if (prompt.trim()) parts.push(prompt.trim());
  for (const m of chat) {
    if (m.role === "user" && !m.kind && !m.example && m.text.trim()) {
      parts.push(m.text.trim());
    }
  }
  return parts.join("\n\n");
}

/* ----------------------------------- Story ----------------------------------- */

/**
 * Next question for a guest's story intake: fixed order, no model. Returns the
 * question's own wording so the thread keeps moving.
 */
export function guestStoryNextQuestion(
  questions: readonly StoryChatQuestion[],
  userAnswerCount: number,
): string | null {
  const core = questions.filter((q) => q.core);
  const pool = core.length > 0 ? core : questions;
  const q = pool[userAnswerCount];
  return q?.wording?.trim() || null;
}
