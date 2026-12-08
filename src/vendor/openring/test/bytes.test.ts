import { describe, it, expect } from "vitest";
import { bcdToDecimal, byteToBcd, u16le, u32le } from "../protocol/bytes";
describe("bytes", () => {
  it("bcdToDecimal decodes BCD", () => { expect(bcdToDecimal(0x24)).toBe(24); expect(bcdToDecimal(0x06)).toBe(6); });
  it("byteToBcd round-trips and rejects out-of-range", () => {
    expect(byteToBcd(24)).toBe(0x24); expect(bcdToDecimal(byteToBcd(99))).toBe(99); expect(() => byteToBcd(100)).toThrow();
  });
  it("u16le combines low/high", () => { expect(u16le(0x34, 0x12)).toBe(0x1234); });
  it("u32le reads little-endian from a buffer", () => { expect(u32le(new Uint8Array([0x78, 0x56, 0x34, 0x12]), 0)).toBe(0x12345678); });
});
