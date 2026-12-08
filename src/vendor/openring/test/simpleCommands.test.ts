import { describe, it, expect } from "vitest";
import { rebootPacket, CMD_REBOOT } from "../protocol/commands/reboot";
import { blinkPacket, CMD_BLINK } from "../protocol/commands/blink";
describe("simple commands", () => {
  it("reboot packet uses the reboot command byte", () => { expect(rebootPacket()[0]).toBe(CMD_REBOOT); });
  it("blink packet uses the blink command byte", () => { expect(blinkPacket()[0]).toBe(CMD_BLINK); });
});
