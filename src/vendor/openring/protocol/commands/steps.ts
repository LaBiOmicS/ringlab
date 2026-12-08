/**
 * Step / activity detail logs.
 *
 * Ported from tahnok/colmi_r02_client `steps.py` (SportDetailParser).
 *
 * A request (cmd 0x43) for a given day offset yields several response packets:
 * a header packet (byte[1] == 0xf0, or 0xff for "no data"), then one packet per
 * 15-minute activity bucket. Each detail packet carries a BCD date, a
 * `timeIndex` (the 15-minute slot of the day), and LE calories/steps/distance.
 */

import { makePacket } from "../packet";
import { bcdToDecimal, u16le } from "../bytes";

export const CMD_GET_STEP_SOMEDAY = 67; // 0x43

export interface SportDetail {
  year: number;
  month: number;
  day: number;
  /** 15-minute interval within the day (0..95). */
  timeIndex: number;
  calories: number;
  steps: number;
  /** Distance in meters. */
  distance: number;
}

/** Sentinel returned when the ring reports no step data for the day. */
export const NO_DATA = "NO_DATA" as const;
export type NoData = typeof NO_DATA;

/** Build the request packet for a given day offset from "today" on the ring. */
export function readStepsPacket(dayOffset = 0): Uint8Array {
  const subData = new Uint8Array([dayOffset, 0x0f, 0x00, 0x5f, 0x01]);
  return makePacket(CMD_GET_STEP_SOMEDAY, subData);
}

/** Convert a SportDetail to an ISO-8601 UTC timestamp at its 15-minute slot. */
export function sportDetailTimestamp(d: SportDetail): string {
  const hour = Math.floor(d.timeIndex / 4);
  const minute = (d.timeIndex % 4) * 15;
  const p2 = (n: number) => String(n).padStart(2, "0");
  return `${d.year}-${p2(d.month)}-${p2(d.day)}T${p2(hour)}:${p2(minute)}:00Z`;
}

/**
 * Stateful parser for the multi-packet step response.
 *
 * Feed each 16-byte packet to `parse()`. It returns:
 *   - `null`  for the header packet and intermediate data packets,
 *   - `NO_DATA` if the ring has no data for the day,
 *   - `SportDetail[]` once the final packet of the day is seen.
 */
export class SportDetailParser {
  private newCalorieProtocol = false;
  private index = 0;
  private details: SportDetail[] = [];

  reset(): void {
    this.newCalorieProtocol = false;
    this.index = 0;
    this.details = [];
  }

  parse(packet: Uint8Array): SportDetail[] | NoData | null {
    if (this.index === 0 && packet[1] === 255) {
      this.reset();
      return NO_DATA;
    }

    if (this.index === 0 && packet[1] === 240) {
      if (packet[3] === 1) this.newCalorieProtocol = true;
      this.index += 1;
      return null;
    }

    const year = bcdToDecimal(packet[1]!) + 2000;
    const month = bcdToDecimal(packet[2]!);
    const day = bcdToDecimal(packet[3]!);
    const timeIndex = packet[4]!;
    let calories = u16le(packet[7]!, packet[8]!);
    if (this.newCalorieProtocol) calories *= 10;
    const steps = u16le(packet[9]!, packet[10]!);
    const distance = u16le(packet[11]!, packet[12]!);

    this.details.push({ year, month, day, timeIndex, calories, steps, distance });

    // packet[5] = this record's index, packet[6] = total count for the day.
    if (packet[5] === packet[6]! - 1) {
      const out = this.details;
      this.reset();
      return out;
    }
    this.index += 1;
    return null;
  }
}
