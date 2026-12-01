/**
 * Continuous dictation transcript accumulation.
 *
 * Correct model (same as every working voice UI):
 * - `locked` = finished segments (never shrink, never replace)
 * - `tail` = current segment hypothesis (always replace within the segment)
 * - display = locked + tail
 *
 * When the engine restarts and sends only the new segment, lock the old tail
 * and start a new tail — do NOT replace the whole string (that drops sentence 1)
 * and do NOT append growing partials onto locked (that stutters).
 */

export type DictationTranscriptState = {
  locked: string;
  tail: string;
};

export function emptyDictationTranscript(): DictationTranscriptState {
  return { locked: "", tail: "" };
}

export function displayDictationTranscript(s: DictationTranscriptState): string {
  const a = s.locked.trim();
  const b = s.tail.trim();
  if (!a) return b;
  if (!b) return a;
  return `${a} ${b}`;
}

function joinSpoken(a: string, b: string): string {
  const x = a.trim();
  const y = b.trim();
  if (!x) return y;
  if (!y) return x;
  return `${x} ${y}`;
}

/**
 * Apply a full live hypothesis from the recogniser (VoiceNote sends
 * committed+segment joined; Web Speech can send the same shape).
 */
export function applyDictationHypothesis(
  state: DictationTranscriptState,
  incoming: string,
): DictationTranscriptState {
  const b = incoming.trim();
  if (!b) return state;

  const locked = state.locked.trim();
  const tail = state.tail.trim();

  // Healthy stream: incoming still includes everything we've locked.
  if (locked && b.startsWith(locked)) {
    return { locked, tail: b.slice(locked.length).trim() };
  }

  // Brief shrink of the whole string back into locked — keep locked.
  if (locked && locked.startsWith(b)) {
    return { locked, tail: "" };
  }

  // Same segment growing/shrinking (engine dropped the locked prefix).
  if (tail && (b.startsWith(tail) || tail.startsWith(b))) {
    return {
      locked,
      tail: b.length >= tail.length ? b : tail,
    };
  }

  // Empty locked: whole utterance is the tail until a break.
  if (!locked) {
    if (!tail) return { locked: "", tail: b };
    if (b.startsWith(tail) || tail.startsWith(b)) {
      return { locked: "", tail: b.length >= tail.length ? b : tail };
    }
    // Segment break with nothing locked yet — lock prior tail.
    return { locked: tail, tail: b };
  }

  // True segment break: freeze prior tail, start new tail from incoming.
  return {
    locked: joinSpoken(locked, tail),
    tail: b,
  };
}

/** Promote current tail into locked (stop / segment end). */
export function commitDictationTail(
  state: DictationTranscriptState,
): DictationTranscriptState {
  const locked = joinSpoken(state.locked, state.tail);
  return { locked, tail: "" };
}
