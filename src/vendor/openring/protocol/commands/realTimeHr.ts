/**
 * Real-time COMPUTED heart rate (cmd 30 / 0x1E).
 *
 * Unlike cmd 105 (which streams raw PPG; its byte[3] BPM is always 0 on the
 * observed firmware), cmd 30 returns the ring's own computed BPM in byte[1].
 * Verified on-device against a reference monitor (~65 bpm). Poll this while a
 * cmd-105 HeartRate session is running; bpm 0 = not yet computed, keep polling.
 */

import { makePacket } from "../packet";

export const CMD_REAL_TIME_HR = 30; // 0x1E

/** Poll packet: [0x1E, 0x03]. 0x03 is the only `type` observed in the QRing app. */
export function realtimeHrPacket(): Uint8Array {
  return makePacket(CMD_REAL_TIME_HR, new Uint8Array([3]));
}

export interface RealtimeHr {
  /** Ring-computed BPM; 0 means "not ready yet, keep polling". */
  bpm: number;
}

export function parseRealtimeHr(packet: Uint8Array): RealtimeHr {
  return { bpm: packet[1] ?? 0 };
}
