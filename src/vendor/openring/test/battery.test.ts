import { describe, it, expect } from "vitest";
import { batteryPacket, parseBattery, CMD_BATTERY } from "../protocol/commands/battery";
describe("battery", () => {
  it("request is a bare command-3 packet", () => { expect(batteryPacket()[0]).toBe(CMD_BATTERY); });
  it("parses level and charging flag", () => {
    expect(parseBattery(new Uint8Array([3, 87, 1]))).toEqual({ batteryLevel: 87, charging: true });
    expect(parseBattery(new Uint8Array([3, 50, 0]))).toEqual({ batteryLevel: 50, charging: false });
  });
});
