import { describe, it, expect } from "vitest";
import { getStartPacket, getContinuePacket, getStopPacket, parseRealTimeReading, RealTimeReading, Action, CMD_START_REAL_TIME, CMD_STOP_REAL_TIME } from "../protocol/commands/realTime";
describe("realTime", () => {
  it("start/continue/stop packets carry kind + action", () => {
    expect(Array.from(getStartPacket(RealTimeReading.HEART_RATE).subarray(0, 3))).toEqual([CMD_START_REAL_TIME, RealTimeReading.HEART_RATE, Action.START]);
    expect(Array.from(getContinuePacket(RealTimeReading.HEART_RATE).subarray(0, 3))).toEqual([CMD_START_REAL_TIME, RealTimeReading.HEART_RATE, Action.CONTINUE]);
    expect(getStopPacket(RealTimeReading.HEART_RATE)[0]).toBe(CMD_STOP_REAL_TIME);
  });
  it("parses an OK reading from byte[3]", () => {
    expect(parseRealTimeReading(new Uint8Array([CMD_START_REAL_TIME, RealTimeReading.HEART_RATE, 0, 72]))).toEqual({ ok: true, kind: RealTimeReading.HEART_RATE, value: 72 });
  });
  it("parses an error reading when byte[2] != 0", () => {
    expect(parseRealTimeReading(new Uint8Array([CMD_START_REAL_TIME, RealTimeReading.HEART_RATE, 5, 0]))).toEqual({ ok: false, kind: RealTimeReading.HEART_RATE, code: 5 });
  });
});
