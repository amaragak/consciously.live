/**
 * Run: npx tsx --test frontend/webapp/src/lib/dictation-transcript.test.ts
 */

import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  applyDictationHypothesis,
  commitDictationTail,
  displayDictationTranscript,
  emptyDictationTranscript,
} from "./dictation-transcript.ts";

describe("dictation-transcript", () => {
  it("keeps sentence one when the engine restarts with only sentence two", () => {
    let s = emptyDictationTranscript();
    s = applyDictationHypothesis(s, "It's gonna be in a forest");
    s = applyDictationHypothesis(s, "It's gonna be in a forest with a clearing");
    // Engine restart — new segment only (the classic drop).
    s = applyDictationHypothesis(s, "But with some kind of view");
    s = applyDictationHypothesis(s, "But with some kind of view of the sea");
    const text = displayDictationTranscript(s);
    assert.match(text, /forest/i);
    assert.match(text, /sea/i);
    assert.doesNotMatch(text, /But But/i);
  });

  it("does not stutter while a new segment grows", () => {
    let s = emptyDictationTranscript();
    s = applyDictationHypothesis(s, "Hello there");
    s = applyDictationHypothesis(s, "Hello there friends");
    s = applyDictationHypothesis(s, "And then");
    s = applyDictationHypothesis(s, "And then we left");
    s = applyDictationHypothesis(s, "And then we left town");
    const text = displayDictationTranscript(s);
    assert.equal(text, "Hello there friends And then we left town");
  });

  it("follows a healthy full transcript that always includes the prefix", () => {
    let s = emptyDictationTranscript();
    s = applyDictationHypothesis(s, "One");
    s = applyDictationHypothesis(s, "One two");
    s = applyDictationHypothesis(s, "One two three");
    assert.equal(displayDictationTranscript(s), "One two three");
    assert.equal(s.locked, "");
    assert.equal(s.tail, "One two three");
  });

  it("commit moves tail into locked", () => {
    let s = applyDictationHypothesis(emptyDictationTranscript(), "Alpha");
    s = commitDictationTail(s);
    s = applyDictationHypothesis(s, "Beta");
    assert.equal(displayDictationTranscript(s), "Alpha Beta");
    assert.equal(s.locked, "Alpha");
    assert.equal(s.tail, "Beta");
  });

  it("rewrites instead of duplicating when the engine revises early words", () => {
    let s = emptyDictationTranscript();
    s = applyDictationHypothesis(s, "It's gonna be in a forest");
    s = commitDictationTail(s);
    // SFSpeech correction after lock — must not append a second copy.
    s = applyDictationHypothesis(
      s,
      "It's going to be in a forest with a clearing",
    );
    const text = displayDictationTranscript(s);
    assert.equal(text, "It's going to be in a forest with a clearing");
    assert.doesNotMatch(text, /gonna.*going|forest.*forest/i);
  });
});
