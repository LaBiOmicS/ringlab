/** Flash the ring LED to find it. Ported from tahnok blink_twice.py. */
import { makePacket } from "../packet";
export const CMD_BLINK = 0x10; // confirmed from colmi_r02_client/blink_twice.py (CMD_BLINK_TWICE = 16)
export function blinkPacket(): Uint8Array { return makePacket(CMD_BLINK); }
