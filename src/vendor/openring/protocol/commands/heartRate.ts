/**
 * Heart-rate log (periodic measurement) history for a single day.
 *
 * Ported from tahnok/colmi_r02_client `hr.py` (HeartRateLogParser) and the
 * `date_utils` helpers it depends on (minutes_so_far / is_today).
 *
 * A request (cmd 0x15) for a day's midnight yields a sequence of packets keyed
 * by a sub-type in byte[1]:
 *   - sub-type 0:   header. byte[2] = number of packets (size), byte[3] = range.
 *   - sub-type 1:   first data packet. bytes[2..5] = u32 LE start timestamp,
 *                   bytes[6..14] = first 9 heart-rate samples.
 *   - sub-type N>1: 13 more samples each, until sub-type == size-1.
 * The result is normalized to exactly 288 samples (one per 5-minute slot).
 *
 * A `now` Date is injected (rather than reading the system clock) so the
 * "is today -> truncate future slots" behaviour is deterministic in tests.
 */

import { makePacket } from "../packet";
import { u32le } from "../bytes";

export const CMD_READ_HEART_RATE = 21; // 0x15

export const NO_DATA = "NO_DATA" as const;
export type NoData = typeof NO_DATA;

export interface HeartRateLog {
  /** Exactly 288 samples, one per 5-minute slot (0 = no reading). */
  heartRates: number[];
  /** ISO-8601 UTC midnight of the log's day. */
  timestamp: string;
  size: number;
  index: number;
  range: number;
}

/** Build the request packet for a given target day (should be at midnight). */
export function readHeartRatePacket(target: Date): Uint8Array {
  const epoch = Math.floor(target.getTime() / 1000);
  const data = new Uint8Array(4);
  data[0] = epoch & 0xff;
  data[1] = (epoch >>> 8) & 0xff;
  data[2] = (epoch >>> 16) & 0xff;
  data[3] = (epoch >>> 24) & 0xff;
  return makePacket(CMD_READ_HEART_RATE, data);
}

/** Pair 288 heart-rate samples with 5-minute-spaced ISO timestamps for the day. */
export function heartRatesWithTimes(
  heartRates: number[],
  dayTimestamp: string,
): { bpm: number; ts: string }[] {
  const day = new Date(dayTimestamp);
  const midnight = Date.UTC(day.getUTCFullYear(), day.getUTCMonth(), day.getUTCDate());
  const out: { bpm: number; ts: string }[] = [];
  for (let i = 0; i < heartRates.length; i++) {
    const ts = new Date(midnight + i * 5 * 60 * 1000).toISOString().replace(".000", "");
    out.push({ bpm: heartRates[i]!, ts });
  }
  return out;
}

function sameUtcDay(a: Date, b: Date): boolean {
  return (
    a.getUTCFullYear() === b.getUTCFullYear() &&
    a.getUTCMonth() === b.getUTCMonth() &&
    a.getUTCDate() === b.getUTCDate()
  );
}

/** tahnok date_utils.minutes_so_far: round(seconds-since-midnight / 60) + 1. */
function minutesSoFar(dt: Date): number {
  const midnight = Date.UTC(dt.getUTCFullYear(), dt.getUTCMonth(), dt.getUTCDate());
  const deltaSec = (dt.getTime() - midnight) / 1000;
  return Math.round(deltaSec / 60) + 1;
}

export class HeartRateLogParser {
  private raw: number[] = [];
  private timestampDate: Date | null = null;
  private size = 0;
  private index = 0;
  private range = 5;

  constructor(private readonly now: Date = new Date()) {}

  reset(): void {
    this.raw = [];
    this.timestampDate = null;
    this.size = 0;
    this.index = 0;
    this.range = 5;
  }

  private isToday(): boolean {
    return this.timestampDate !== null && sameUtcDay(this.timestampDate, this.now);
  }

  parse(packet: Uint8Array): HeartRateLog | NoData | null {
    const subType = packet[1]!;

    if (subType === 255) {
      this.reset();
      return NO_DATA;
    }

    // End-of-stream marker when reading "today" (sub-type 23).
    if (this.isToday() && subType === 23) {
      return this.finish();
    }

    if (subType === 0) {
      this.size = packet[2]!; // number of expected packets
      this.range = packet[3]!;
      this.raw = new Array(this.size * 13).fill(-1);
      return null;
    }

    if (subType === 1) {
      const epoch = u32le(packet, 2);
      this.timestampDate = new Date(epoch * 1000);
      // remaining 9 bytes (packet[6..14]) are the first samples
      for (let i = 0; i < 9; i++) this.raw[i] = packet[6 + i]!;
      this.index += 9;
      return null;
    }

    // sub-type >= 2: 13 samples from packet[2..14]
    for (let i = 0; i < 13; i++) this.raw[this.index + i] = packet[2 + i]!;
    this.index += 13;

    if (subType === this.size - 1) {
      return this.finish();
    }
    return null;
  }

  private finish(): HeartRateLog {
    const log: HeartRateLog = {
      heartRates: this.normalizedHeartRates(),
      timestamp: this.timestampDate
        ? new Date(
            Date.UTC(
              this.timestampDate.getUTCFullYear(),
              this.timestampDate.getUTCMonth(),
              this.timestampDate.getUTCDate(),
            ),
          )
            .toISOString()
            .replace(".000", "")
        : "",
      size: this.size,
      index: this.index,
      range: this.range,
    };
    this.reset();
    return log;
  }

  /** Clean + pad/truncate raw samples to exactly 288 (mirrors hr.py heart_rates). */
  private normalizedHeartRates(): number[] {
    let hr = this.raw.slice();
    if (hr.length > 288) {
      hr = hr.slice(0, 288);
    } else if (hr.length < 288) {
      hr = hr.concat(new Array(288 - hr.length).fill(0));
    }
    // Replace the sentinel -1 (unfilled slots) with 0.
    hr = hr.map((v) => (v === -1 ? 0 : v));

    if (this.isToday()) {
      const m = Math.floor(minutesSoFar(this.now) / 5);
      for (let i = m; i < hr.length; i++) hr[i] = 0;
    }
    return hr;
  }
}
