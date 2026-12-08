/** Reboot the ring. Ported from tahnok reboot.py. */
import { makePacket } from "../packet";
export const CMD_REBOOT = 8; // confirmed from colmi_r02_client/reboot.py
export function rebootPacket(): Uint8Array { return makePacket(CMD_REBOOT, new Uint8Array([1])); }
