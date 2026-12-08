/**
 * EXPERIMENTAL — daily HRV log (command 57).
 *
 * Ported from tahnok/colmi_r02_client `hrv.py`. The ring exposes a
 * firmware-computed HRV PROXY (one byte per bucket), NOT beat-to-beat R-R
 * intervals — treat values as a relative trend, not clinical RMSSD in ms.
 *
 * Split-array format:
 *   index 0: byte[2] = totalArraySize, byte[3] = range (minutes/bucket)
 *   index n: byte[2] = slot offset of this page's FIRST value,
 *            byte[3..14] = 12 HRV values for slots [offset .. offset+11]
 * Sentinels 0x00 and 0xFF mean "no reading" => null (never 0).
 *
 * NOTE: byte[2] is the slot offset on EVERY data page (not just index 1), so
 * each data page carries 12 values from bytes[3..14]. tahnok hrv.py reads
 * bytes[2..14] (13 values) for index >= 2, treating the slot-offset byte as
 * data — that is an off-by-one a device capture corrected.
 *
 * TIMING: the HRV log is SLOT-BASED, like the daily HR log. Each value sits at a
 * slot index; `slot * range` minutes from the day's MIDNIGHT gives its time.
 * There is no embedded epoch, so the parser tracks each value's slot (from the
 * per-page byte[2] offset) and `hrvWithTimes` anchors to midnight — NOT to sync
 * time. Anchoring to "now" stamped overnight HRV at whenever the sync ran, often
 * hours off and missing the sleep window entirely.
 */
import { makePacket } from "../packet";

export const CMD_READ_HRV = 57; // 0x39

export interface HrvLog {
  /** HRV values in slot order (firmware proxy; null = no sample). */
  values: (number | null)[];
  /**
   * Slot index for each entry in `values` (parallel array). `slot * range`
   * minutes from midnight = the sample's time. Derived from each page's byte[2].
   */
  slots: number[];
  /** Minutes between slots (from the header). */
  range: number;
  timestamp: string; // ISO-8601 UTC midnight of the day
}

export function readHrvPacket(index = 0): Uint8Array {
  return makePacket(CMD_READ_HRV, new Uint8Array([index]));
}

export class HrvLogParser {
  private values: (number | null)[] = [];
  private slots: number[] = [];
  private total = 0;
  private range = 5;
  private nextIndex = 0;
  private readonly day: Date;

  constructor(day: Date) {
    this.day = new Date(Date.UTC(day.getUTCFullYear(), day.getUTCMonth(), day.getUTCDate()));
  }

  private reset(): void {
    this.values = []; this.slots = []; this.total = 0; this.range = 5; this.nextIndex = 0;
  }

  parse(packet: Uint8Array): HrvLog | "NO_DATA" | null {
    if (packet[0] !== CMD_READ_HRV) throw new Error("not an HRV packet");
    const index = packet[1]!;

    if (index === 255) { this.reset(); return "NO_DATA"; }

    if (index !== this.nextIndex) {
      const expected = this.nextIndex; this.reset();
      throw new Error(`HRV packet out of order: expected index ${expected}, got ${index}`);
    }

    if (index === 0) {
      this.total = packet[2]!;
      this.range = packet[3]! || 5;
      if (this.total === 0) { this.reset(); return "NO_DATA"; }
      this.nextIndex = 1;
      return null;
    }

    // byte[2] = slot offset of this page's first value; bytes[3..14] are the 12
    // values for slots [offset .. offset+11]. Track the slot per value so the
    // caller can anchor each sample to midnight + slot*range minutes.
    const slotOffset = packet[2]!;
    for (let i = 3; i < 15; i++) {
      const b = packet[i]!;
      this.values.push(b === 0x00 || b === 0xff ? null : b);
      this.slots.push(slotOffset + (i - 3));
    }
    this.nextIndex += 1;

    if (index >= this.total) {
      const log: HrvLog = {
        values: this.values.slice(),
        slots: this.slots.slice(),
        range: this.range,
        timestamp: this.day.toISOString().replace(".000", ""),
      };
      this.reset();
      return log;
    }
    return null;
  }
}

/**
 * Pair HRV values with timestamps anchored to the day's MIDNIGHT: each sample's
 * time is `slot * range` minutes after `dayMidnight`. `dayMidnight` is the ISO
 * midnight of the day the log covers (e.g. `log.timestamp`). Empty slots (null)
 * are dropped.
 */
export function hrvWithTimes(log: HrvLog, dayMidnight: string = log.timestamp): { hrvMs: number; ts: string }[] {
  const base = new Date(dayMidnight).getTime();
  const out: { hrvMs: number; ts: string }[] = [];
  for (let i = 0; i < log.values.length; i++) {
    const v = log.values[i];
    if (v == null || v <= 0) continue; // skip empty slots
    const slot = log.slots[i] ?? i;
    const ts = new Date(base + slot * log.range * 60 * 1000).toISOString().replace(".000", "");
    out.push({ hrvMs: v, ts });
  }
  return out;
}
