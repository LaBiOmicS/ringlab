/**
 * SpO2 (blood-oxygen) history parser — Big Data dataId 0x2A (42).
 *
 * Pure + clock-agnostic: returns raw `daysAgo` + hour-of-day `slot` samples; the
 * caller converts (daysAgo, slot) to real instants. Read the payload off the Big
 * Data channel (see ../bigData.ts BigDataReassembler), then pass the reassembled
 * payload to `parseSpo2Payload`.
 *
 * Layout VERIFIED on-device + cross-checked vs RingCLI's oxygen.go: the payload
 * is one or more 49-byte DAY RECORDS concatenated, each =
 *   byte[0]      — daysAgo (0 = today, 1 = yesterday, …)
 *   bytes[1..48] — 24 HOURLY readings, each a (max, min) BYTE PAIR:
 *                  slot s → bytes[1 + s*2] = max, bytes[1 + s*2 + 1] = min.
 *                  slot s is hour s of the day (s*60 min from local midnight).
 *                  A 0/0 pair = no reading that hour.
 * The ring returns SEVERAL days in one pull, so every 49-byte record is decoded,
 * each with its own daysAgo. NB the 48 value bytes are 24 max/min PAIRS, not 48
 * individual samples (RingCLI oxygen.go: `for j range 24`) — reading them as 48
 * samples double-counts.
 */
import { makePacket } from "../packet";

export const CMD_READ_SPO2 = 0x2a;

export const SPO2_DATA_ID = 0x2a; // Big Data dataId 42 (SpO2 history)

export const NO_SPO2_DATA = "NO_SPO2_DATA" as const;
export type NoSpo2Data = typeof NO_SPO2_DATA;

/** Hourly readings in a day record: 24 (max,min) pairs across bytes[1..48]. */
export const SPO2_SLOTS_PER_DAY = 24;
/** Minutes per slot (one reading per hour). */
export const SPO2_SLOT_MINUTES = 60;
const DAY_RECORD_LEN = 1 + SPO2_SLOTS_PER_DAY * 2; // header byte + 24 (max,min) pairs = 49

export interface Spo2Sample {
  /** Which day this sample is for (0 = today, 1 = yesterday, …). */
  daysAgo: number;
  /** Hour-of-day slot index within the day (0..23). */
  slot: number;
  /** Min SpO2 % for the hour. */
  spo2Min: number;
  /** Max SpO2 % for the hour. */
  spo2Max: number;
}

export interface Spo2Log {
  /** Flat list of non-empty samples across ALL day-records in the payload. */
  samples: Spo2Sample[];
}

/** Legacy per-day shape (kept for the back-compat `parseSpo2History` helper). */
export interface Spo2Day {
  date: string;
  spo2Min?: number;
  spo2Max?: number;
}

export function readSpo2Packet(dayOffset = 0): Uint8Array {
  return makePacket(CMD_READ_SPO2, new Uint8Array([dayOffset]));
}

/**
 * Parse a Big Data 0x2A payload into SpO2 samples across every 49-byte day
 * record it contains. Returns NO_SPO2_DATA when there's nothing usable.
 */
export function parseSpo2Payload(payload: Uint8Array): Spo2Log | NoSpo2Data {
  if (payload.length < DAY_RECORD_LEN) return NO_SPO2_DATA;

  const samples: Spo2Sample[] = [];
  // Walk every complete 49-byte day record in the payload.
  for (let base = 0; base + DAY_RECORD_LEN <= payload.length; base += DAY_RECORD_LEN) {
    const daysAgo = payload[base]!;
    for (let slot = 0; slot < SPO2_SLOTS_PER_DAY; slot++) {
      const max = payload[base + 1 + slot * 2]!;
      const min = payload[base + 1 + slot * 2 + 1]!;
      // A real reading has a nonzero value; a 0/0 pair means "no reading".
      if (max > 0 || min > 0) {
        samples.push({ daysAgo, slot, spo2Min: min || max, spo2Max: max || min });
      }
    }
  }
  if (samples.length === 0) return NO_SPO2_DATA;
  return { samples };
}

/**
 * Back-compat helper: accepts the raw notification packets, handles the no-data
 * sentinel, and otherwise delegates to {@link parseSpo2Payload}. Prefer calling
 * `parseSpo2Payload` with the reassembled Big Data payload directly.
 */
export function parseSpo2History(packets: Uint8Array[]): Spo2Sample[] {
  if (packets.length === 0) return [];
  if (packets[0]![1] === 255) return []; // no-data response
  const merged = mergePackets(packets);
  const log = parseSpo2Payload(merged);
  return log === NO_SPO2_DATA ? [] : log.samples;
}

function mergePackets(packets: Uint8Array[]): Uint8Array {
  const total = packets.reduce((n, p) => n + p.length, 0);
  const out = new Uint8Array(total);
  let o = 0;
  for (const p of packets) { out.set(p, o); o += p.length; }
  return out;
}
