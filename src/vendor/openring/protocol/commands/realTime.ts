/**
 * Real-time streaming readings (heart rate, SpO2, etc.).
 *
 * Ported from tahnok/colmi_r02_client `real_time.py`.
 *
 * Flow: send a START packet (cmd 105) for the desired reading kind, then read
 * response packets (also cmd 105) carrying the live value in byte[3]. Send a
 * CONTINUE packet to keep the stream alive, and a STOP packet (cmd 106) to end.
 */

import { makePacket } from "../packet";

export const CMD_START_REAL_TIME = 105;
export const CMD_STOP_REAL_TIME = 106;

export enum RealTimeReading {
  HEART_RATE = 1,
  BLOOD_PRESSURE = 2,
  SPO2 = 3,
  FATIGUE = 4,
  HEALTH_CHECK = 5,
  ECG = 7,
  PRESSURE = 8,
  BLOOD_SUGAR = 9,
  HRV = 10,
}
// NOTE: only HEART_RATE and SPO2 produce trustworthy live values. Per tahnok
// real_time.py: "Currently heart rate and SPO2 seem reasonable. HRV, ECG, blood
// pressure and blood sugar seem unlikely to be something you can correct."
// The ring exposes request types for sensors it doesn't truly have; the parser
// reads them all identically (raw byte[3]) but only HR/SpO2 map to a real sensor.

export enum Action {
  START = 1,
  PAUSE = 2,
  CONTINUE = 3,
  STOP = 4,
}

export function getStartPacket(kind: RealTimeReading): Uint8Array {
  return makePacket(CMD_START_REAL_TIME, new Uint8Array([kind, Action.START]));
}

export function getContinuePacket(kind: RealTimeReading): Uint8Array {
  return makePacket(CMD_START_REAL_TIME, new Uint8Array([kind, Action.CONTINUE]));
}

export function getStopPacket(kind: RealTimeReading): Uint8Array {
  return makePacket(CMD_STOP_REAL_TIME, new Uint8Array([kind, 0, 0]));
}

export interface RealTimeOk {
  ok: true;
  kind: RealTimeReading;
  value: number;
}

export interface RealTimeErr {
  ok: false;
  kind: RealTimeReading;
  code: number;
}

export type RealTimeResult = RealTimeOk | RealTimeErr;

/**
 * Parse a real-time response packet.
 *
 * byte[0] = CMD_START_REAL_TIME, byte[1] = kind, byte[2] = error code,
 * byte[3] = value. A non-zero error code means the reading failed.
 */
export function parseRealTimeReading(packet: Uint8Array): RealTimeResult {
  const kind = packet[1] as RealTimeReading;
  const errorCode = packet[2] ?? 0;
  if (errorCode !== 0) {
    return { ok: false, kind, code: errorCode };
  }
  return { ok: true, kind, value: packet[3] ?? 0 };
}
