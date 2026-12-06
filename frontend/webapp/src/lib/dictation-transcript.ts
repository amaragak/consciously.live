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

function spokenWords(s: string): string[] {
  return s
    .toLowerCase()
    .replace(/[^\p{L}\p{N}'\s]+/gu, " ")
    .split(/\s+/)
    .filter(Boolean);
}

/** Longest common subsequence length over words — catches SFSpeech rewrites. */
function wordLcsLen(a: string[], b: string[]): number {
  const m = a.length;
  const n = b.length;
  if (!m || !n) return 0;
  let prev = new Array<number>(n + 1).fill(0);
  let cur = new Array<number>(n + 1).fill(0);
  for (let i = 1; i <= m; i++) {
    for (let j = 1; j <= n; j++) {
      cur[j] =
        a[i - 1] === b[j - 1]
          ? prev[j - 1] + 1
          : Math.max(prev[j], cur[j - 1]);
    }
    const swap = prev;
    prev = cur;
    cur = swap;
    cur.fill(0);
  }
  return prev[n];
}

function looksLikeRevision(prev: string, incoming: string): boolean {
  const pa = spokenWords(prev);
  const pb = spokenWords(incoming);
  const min = Math.min(pa.length, pb.length);
  if (min < 2) return false;
  const lcs = wordLcsLen(pa, pb);
  return lcs >= 2 && lcs >= Math.ceil(min * 0.5);
}

/**
 * Apply a full live hypothesis from the recogniser (VoiceNote sends
 * committed+segment joined; Web Speech can send the same shape).
 *
 * SFSpeech often rewrites early words ("gonna" → "going to"). That must
 * replace the running utterance — not append a second copy.
 */
export function applyDictationHypothesis(
  state: DictationTranscriptState,
  incoming: string,
): DictationTranscriptState {
  const b = incoming.trim();
  if (!b) return state;

  const locked = state.locked.trim();
  const tail = state.tail.trim();
  const prev = displayDictationTranscript(state);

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

  // Revision of the running utterance (shared words, wording changed).
  if (prev && looksLikeRevision(prev, b)) {
    return { locked: "", tail: b };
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
