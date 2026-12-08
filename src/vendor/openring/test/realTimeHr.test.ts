import { describe, it, expect } from "vitest";
import { CMD_REAL_TIME_HR, realtimeHrPacket, parseRealtimeHr } from "../protocol/commands/realTimeHr";

// cmd 30 / 0x1E. Unlike the cmd-105 real-time stream — whose byte[3] BPM is
// always 0 on observed firmware — cmd 30 returns the ring's computed BPM in
// byte[1].
describe("cmd 30 — realtime computed HR", () => {
  it("builds the poll packet [0x1E, 0x03]", () => {
    const p = realtimeHrPacket();
    expect(p[0]).toBe(CMD_REAL_TIME_HR);
    expect(p[0]).toBe(30);
    expect(p[1]).toBe(3);
    expect(p.length).toBe(16);
  });

  it("parses the ring-computed BPM from byte[1]", () => {
    expect(parseRealtimeHr(new Uint8Array([30, 65, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0]))).toEqual({ bpm: 65 });
  });

  it("returns bpm 0 when the ring has no reading yet", () => {
    expect(parseRealtimeHr(new Uint8Array([30, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0]))).toEqual({ bpm: 0 });
  });
});
