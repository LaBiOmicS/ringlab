import { describe, it, expect } from "vitest";
import { setTimePacket, CMD_SET_TIME } from "../protocol/commands/setTime";
describe("setTime", () => {
  it("encodes UTC date/time as BCD with english language byte", () => {
    const p = setTimePacket(new Date(Date.UTC(2024, 5, 1, 13, 30, 45)));
    expect(p[0]).toBe(CMD_SET_TIME);
    expect(p[1]).toBe(0x24); expect(p[2]).toBe(0x06); expect(p[3]).toBe(0x01);
    expect(p[4]).toBe(0x13); expect(p[5]).toBe(0x30); expect(p[6]).toBe(0x45); expect(p[7]).toBe(1);
  });
});
