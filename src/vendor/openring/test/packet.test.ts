import { describe, it, expect } from "vitest";
import { makePacket, checksum, isErrorPacket, PACKET_LENGTH } from "../protocol/packet";

describe("packet", () => {
  it("checksum is sum of bytes mod 256", () => {
    expect(checksum(new Uint8Array([1, 2, 3]))).toBe(6);
    expect(checksum(new Uint8Array([200, 100]))).toBe(44);
  });
  it("makePacket builds a 16-byte packet with command + checksum", () => {
    const p = makePacket(3);
    expect(p.length).toBe(PACKET_LENGTH);
    expect(p[0]).toBe(3);
    expect(p[15]).toBe(3);
  });
  it("makePacket writes sub-data after the command byte", () => {
    const p = makePacket(1, new Uint8Array([0x24, 0x06]));
    expect(p[0]).toBe(1); expect(p[1]).toBe(0x24); expect(p[2]).toBe(0x06);
    expect(p[15]).toBe((1 + 0x24 + 0x06) & 255);
  });
  it("rejects out-of-range command and oversized sub-data", () => {
    expect(() => makePacket(256)).toThrow();
    expect(() => makePacket(1, new Uint8Array(15))).toThrow();
  });
  it("isErrorPacket flags command bytes >= 127", () => {
    expect(isErrorPacket(new Uint8Array([130]))).toBe(true);
    expect(isErrorPacket(new Uint8Array([21]))).toBe(false);
  });
});
