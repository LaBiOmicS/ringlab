import { describe, it, expect } from "vitest";
import { parseSleepPayload, NO_SLEEP_DATA } from "../protocol/decoders/sleep";

// Sleep is read over the Big Data channel (dataId 0x27) and decoded from the
// reassembled payload — not a 16-byte UART command. One night helper:
// curDayBytes counts the bytes AFTER the 2-byte [daysAgo, curDayBytes] prefix —
// i.e. start(2) + end(2) + 2*stages.
function night(daysAgo: number, start: number, end: number, stages: [number, number][]) {
  const head = [daysAgo, 4 + stages.length * 2, start & 0xff, (start >> 8) & 0xff, end & 0xff, (end >> 8) & 0xff];
  return [...head, ...stages.flat()];
}

describe("parseSleepPayload (experimental)", () => {
  it("returns NO_SLEEP_DATA when sleepDays is 0", () => {
    expect(parseSleepPayload(Uint8Array.from([0]))).toBe(NO_SLEEP_DATA);
  });

  it("parses a single night with signed (negative) sleepStart", () => {
    const payload = Uint8Array.from([1, ...night(0, -30, 420, [[2, 45], [3, 90]])]);
    const log = parseSleepPayload(payload);
    expect(log).not.toBe(NO_SLEEP_DATA);
    if (log === NO_SLEEP_DATA) return;
    expect(log.nights).toHaveLength(1);
    expect(log.nights[0]).toMatchObject({ daysAgo: 0, sleepStartMin: -30, sleepEndMin: 420 });
    expect(log.nights[0]!.stages).toEqual([
      { stage: "light", durationMin: 45 },
      { stage: "deep", durationMin: 90 },
    ]);
  });

  it("walks multiple nights using curDayBytes", () => {
    const payload = Uint8Array.from([
      2,
      ...night(0, 0, 400, [[2, 60], [4, 30]]),
      ...night(1, 10, 410, [[3, 120]]),
    ]);
    const log = parseSleepPayload(payload);
    if (log === NO_SLEEP_DATA) throw new Error("expected data");
    expect(log.nights.map((n) => n.daysAgo)).toEqual([0, 1]);
    expect(log.nights[0]!.stages.map((s) => s.stage)).toEqual(["light", "rem"]);
    expect(log.nights[1]!.stages).toEqual([{ stage: "deep", durationMin: 120 }]);
  });

  it("drops NODATA (0) and unknown stage bytes without throwing", () => {
    const payload = Uint8Array.from([1, ...night(0, 0, 100, [[2, 10], [0, 5], [9, 7], [5, 20]])]);
    const log = parseSleepPayload(payload);
    if (log === NO_SLEEP_DATA) throw new Error("expected data");
    expect(log.nights[0]!.stages.map((s) => s.stage)).toEqual(["light", "awake"]);
  });

  it("parses REM-absent older-firmware nights (stages 2/3/5 only)", () => {
    const payload = Uint8Array.from([1, ...night(0, 0, 300, [[2, 60], [3, 90], [5, 10]])]);
    const log = parseSleepPayload(payload);
    if (log === NO_SLEEP_DATA) throw new Error("expected data");
    expect(log.nights[0]!.stages.map((s) => s.stage)).toEqual(["light", "deep", "awake"]);
  });

  it("drops phantom/padding nights that decode to zero stages", () => {
    // A real night, then a 0-stage padding record (curDayBytes=4: just start+end,
    // garbage future-dated). Only the real night should survive.
    const payload = Uint8Array.from([
      2,
      ...night(0, 0, 400, [[2, 60], [3, 90]]),
      ...night(1, 9000, 8000, []), // phantom: end < start, no stages
    ]);
    const log = parseSleepPayload(payload);
    if (log === NO_SLEEP_DATA) throw new Error("expected data");
    expect(log.nights).toHaveLength(1);
    expect(log.nights[0]!.daysAgo).toBe(0);
    expect(log.nights[0]!.stages.map((s) => s.stage)).toEqual(["light", "deep"]);
  });

  it("does not run off the end when curDayBytes overruns the buffer", () => {
    // curDayBytes claims 200 bytes but only a few follow — must not throw/loop.
    const payload = Uint8Array.from([1, 0, 200, 0, 0, 0x90, 0x01, 2, 30]);
    const log = parseSleepPayload(payload);
    if (log === NO_SLEEP_DATA) throw new Error("expected data");
    expect(log.nights).toHaveLength(1);
    expect(log.nights[0]!.stages).toEqual([{ stage: "light", durationMin: 30 }]);
  });
});
