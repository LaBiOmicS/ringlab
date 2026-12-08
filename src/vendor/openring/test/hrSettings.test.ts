import { describe, it, expect } from "vitest";
import { readHeartRateLogSettingsPacket, parseHeartRateLogSettings, hrLogSettingsPacket, CMD_HEART_RATE_LOG_SETTINGS } from "../protocol/commands/hrSettings";
describe("hrSettings", () => {
  it("read request carries sub-byte 1", () => {
    const p = readHeartRateLogSettingsPacket(); expect(p[0]).toBe(CMD_HEART_RATE_LOG_SETTINGS); expect(p[1]).toBe(1);
  });
  it("parses enabled(1)/disabled(2) + interval", () => {
    expect(parseHeartRateLogSettings(new Uint8Array([22, 0, 1, 5]))).toEqual({ enabled: true, interval: 5 });
    expect(parseHeartRateLogSettings(new Uint8Array([22, 0, 2, 60]))).toEqual({ enabled: false, interval: 60 });
  });
  it("write payload is [2, enabled, interval]; rejects bad interval", () => {
    const p = hrLogSettingsPacket({ enabled: true, interval: 5 });
    expect([p[1], p[2], p[3]]).toEqual([2, 1, 5]);
    expect(() => hrLogSettingsPacket({ enabled: true, interval: 0 })).toThrow();
    expect(() => hrLogSettingsPacket({ enabled: true, interval: 256 })).toThrow();
  });
});
