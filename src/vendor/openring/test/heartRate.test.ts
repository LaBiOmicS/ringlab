import { describe, it, expect } from "vitest";
import { readHeartRatePacket, heartRatesWithTimes, HeartRateLogParser, CMD_READ_HEART_RATE } from "../protocol/commands/heartRate";
describe("heartRate", () => {
  it("request packet encodes the target epoch little-endian", () => {
    const target = new Date(Date.UTC(2024, 9, 31)); const p = readHeartRatePacket(target);
    const epoch = Math.floor(target.getTime() / 1000);
    expect(p[0]).toBe(CMD_READ_HEART_RATE); expect(p[1]).toBe(epoch & 0xff); expect(p[2]).toBe((epoch >>> 8) & 0xff);
  });
  it("heartRatesWithTimes spaces samples 5 minutes apart from midnight", () => {
    const out = heartRatesWithTimes([60, 0, 70], "2024-06-01T00:00:00Z");
    expect(out[0]).toEqual({ bpm: 60, ts: "2024-06-01T00:00:00Z" });
    expect(out[1]!.ts).toBe("2024-06-01T00:05:00Z");
    expect(out[2]).toEqual({ bpm: 70, ts: "2024-06-01T00:10:00Z" });
  });
  it("NO_DATA when header sub-type is 255", () => {
    const parser = new HeartRateLogParser(new Date(Date.UTC(2024, 9, 31)));
    expect(parser.parse(new Uint8Array([CMD_READ_HEART_RATE, 255]))).toBe("NO_DATA");
  });
});
