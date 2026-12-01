/**
 * Shared dictation level meter — waveform must move from level events,
 * and fall back to a listening pulse when none arrive.
 * Run: npx tsx --test frontend/webapp/src/lib/dictation-level.test.ts
 */

import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { createDictationLevelMeter } from "./dictation-level.ts";

describe("dictation-level meter", () => {
  it("updates bars when level events are pushed", () => {
    const snapshots: ReturnType<
      ReturnType<typeof createDictationLevelMeter>["getSnapshot"]
    >[] = [];
    const meter = createDictationLevelMeter({ barCount: 8 });
    const unsub = meter.subscribe((s) => snapshots.push(s));
    meter.arm();
    meter.push(0.9);
    meter.push(0.95);
    unsub();
    const last = snapshots.at(-1)!;
    assert.equal(last.mode, "live");
    assert.ok(last.level > 0.2);
    assert.equal(last.bars.length, 8);
    assert.ok(last.bars[7]! > last.bars[0]!);
  });

  it("shows listening pulse when no level events arrive", async () => {
    const warnings: string[] = [];
    let t = 1_000;
    const meter = createDictationLevelMeter({
      barCount: 8,
      pulseAfterMs: 40,
      now: () => t,
      warn: (m) => warnings.push(m),
    });
    meter.arm();
    assert.equal(meter.getSnapshot().mode, "live");
    t = 1_050;
    await new Promise((r) => setTimeout(r, 50));
    const snap = meter.getSnapshot();
    assert.equal(snap.mode, "pulse");
    assert.ok(warnings.some((w) => w.includes("listening pulse")));
    meter.disarm();
  });

  it("returns to live mode when levels resume after pulse", async () => {
    let t = 0;
    const meter = createDictationLevelMeter({
      barCount: 8,
      pulseAfterMs: 30,
      now: () => t,
      warn: () => undefined,
    });
    meter.arm();
    t = 40;
    await new Promise((r) => setTimeout(r, 40));
    assert.equal(meter.getSnapshot().mode, "pulse");
    meter.push(0.7);
    assert.equal(meter.getSnapshot().mode, "live");
    assert.ok(meter.getSnapshot().level > 0.1);
    meter.disarm();
  });
});
