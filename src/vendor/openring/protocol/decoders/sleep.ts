/**
 * Sleep history parser (Big Data dataId 39 / 0x27).
 *
 * Pure + clock-agnostic: returns raw `daysAgo` + SIGNED minutes-after-midnight
 * offsets; the caller converts to real instants. The ring classifies stages
 * internally; we just decode them. Read the payload off the Big Data channel
 * (see ../bigData.ts BigDataReassembler), then pass the reassembled payload here.
 *
 * This replaces the earlier cmd-68 (0x44) guess: sleep is read over the Big
 * Data channel (0xBC request, dataId 0x27), not a 16-byte UART command. Stage
 * codes: 2=light 3=deep 4=rem 5=awake; 0/other dropped.
 *
 * ⚠️ The Big Data GATT addressing itself is still unverified (see ../bigData.ts).
 */

export const SLEEP_DATA_ID = 0x27; // Big Data dataId 39 (sleep)

export const NO_SLEEP_DATA = "NO_SLEEP_DATA" as const;
export type NoSleepData = typeof NO_SLEEP_DATA;

export type SleepStageKind = "light" | "deep" | "rem" | "awake";

export interface SleepNight {
  daysAgo: number;
  /** Signed minutes after midnight (negative = before midnight). */
  sleepStartMin: number;
  sleepEndMin: number;
  stages: { stage: SleepStageKind; durationMin: number }[];
}

export interface SleepLog {
  nights: SleepNight[];
}

const STAGE: Record<number, SleepStageKind> = { 2: "light", 3: "deep", 4: "rem", 5: "awake" };

function int16le(b: Uint8Array, o: number): number {
  const v = b[o]! | (b[o + 1]! << 8);
  return v >= 0x8000 ? v - 0x10000 : v;
}

export function parseSleepPayload(payload: Uint8Array): SleepLog | NoSleepData {
  const sleepDays = payload[0] ?? 0;
  if (sleepDays === 0) return NO_SLEEP_DATA;

  const nights: SleepNight[] = [];
  let p = 1;
  for (let n = 0; n < sleepDays && p + 6 <= payload.length; n++) {
    const daysAgo = payload[p]!;
    // curDayBytes is the length of this night's record AFTER the 2-byte
    // [daysAgo, curDayBytes] prefix — i.e. start(2) + end(2) + stage pairs. The
    // next record begins at p + 2 + curDayBytes.
    const curDayBytes = payload[p + 1]!;
    const recordEnd = p + 2 + curDayBytes; // exclusive end of this night's bytes
    const sleepStartMin = int16le(payload, p + 2);
    const sleepEndMin = int16le(payload, p + 4);
    const stages: SleepNight["stages"] = [];
    // Stage pairs occupy bytes [p+6 .. recordEnd).
    for (let q = p + 6; q + 1 < recordEnd && q + 1 < payload.length; q += 2) {
      const stage = STAGE[payload[q]!];
      if (stage) stages.push({ stage, durationMin: payload[q + 1]! });
    }
    // Only keep real nights. A multi-day response can include empty/padding
    // records (curDayBytes ≈ 0) which decode to a phantom night with no stages
    // and garbage start/end/daysAgo (e.g. a future date, end before start). A
    // genuine sleep night always has at least one stage, so drop the rest.
    if (stages.length > 0) {
      nights.push({ daysAgo, sleepStartMin, sleepEndMin, stages });
    }
    // Advance to the next record. Guard against a malformed curDayBytes that
    // wouldn't make progress (would stall the loop / duplicate nights).
    p = recordEnd > p ? recordEnd : p + 6;
  }
  return { nights };
}
