/**
 * Detect whether a vision Create-image description puts the user in the scene
 * (consciously-vision-board-create-from-life-area).
 */

const YOU_WORD =
  /\b(me|i|i'm|i’m|i've|i’ve|i'll|i’ll|myself)\b/i;

/** Whole-word me / I / I'm / I've / I'll / myself — not "my" or "mine" alone. */
export function visionDescriptionMentionsYou(text: string): boolean {
  return YOU_WORD.test(text);
}
