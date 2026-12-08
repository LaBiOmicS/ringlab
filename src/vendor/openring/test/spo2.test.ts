import { describe, it, expect } from "vitest";
import {
  parseSpo2History, parseSpo2Payload, NO_SPO2_DATA, CMD_READ_SPO2, SPO2_SLOT_MINUTES,
} from "../protocol/decoders/spo2";

// SpO2 history is read over the Big Data channel (dataId 0x2A) and decoded from
// the reassembled payload. Each day record is 49 bytes: 1 daysAgo byte + 24
// hourly (max, min) pairs. Helper builds one day record.
function dayRecord(daysAgo: number, pairs: Array<[number, number]>) {
  const rec = new Array(49).fill(0);
  rec[0] = daysAgo;
  for (let slot = 0; slot < pairs.length && slot < 24; slot++) {
    rec[1 + slot * 2] = pairs[slot]![0]; // max
    rec[1 + slot * 2 + 1] = pairs[slot]![1]; // min
  }
  return rec;
}

describe("spo2 history (experimental)", () => {
  it("exposes a command byte constant and a 60-minute hourly slot", () => {
    expect(typeof CMD_READ_SPO2).toBe("number");
    expect(SPO2_SLOT_MINUTES).toBe(60);
  });

  it("returns [] for a no-data response (back-compat helper)", () => {
    const noData = new Uint8Array(16); noData[0] = CMD_READ_SPO2; noData[1] = 255;
    expect(parseSpo2History([noData])).toEqual([]);
  });

  it("returns NO_SPO2_DATA for an empty/short payload", () => {
    expect(parseSpo2Payload(new Uint8Array(0))).toBe(NO_SPO2_DATA);
    expect(parseSpo2Payload(new Uint8Array(10))).toBe(NO_SPO2_DATA);
  });

  it("decodes 24 hourly (max,min) PAIRS, skipping empty 0/0 hours", () => {
    // hour 0 = 98/97, hour 1 = empty, hour 2 = 99/96; rest empty.
    const payload = Uint8Array.from(dayRecord(0, [[98, 97], [0, 0], [99, 96]]));
    const log = parseSpo2Payload(payload);
    if (log === NO_SPO2_DATA) throw new Error("expected data");
    // 2 non-empty hours → exactly 2 samples (not 4 — pairs, not individual bytes).
    expect(log.samples).toEqual([
      { daysAgo: 0, slot: 0, spo2Min: 97, spo2Max: 98 },
      { daysAgo: 0, slot: 2, spo2Min: 96, spo2Max: 99 },
    ]);
  });

  it("decodes EVERY 49-byte day record with its own daysAgo", () => {
    const payload = Uint8Array.from([
      ...dayRecord(0, [[98, 98]]),
      ...dayRecord(1, [[0, 0], [95, 94]]),
    ]);
    const log = parseSpo2Payload(payload);
    if (log === NO_SPO2_DATA) throw new Error("expected data");
    expect(log.samples).toEqual([
      { daysAgo: 0, slot: 0, spo2Min: 98, spo2Max: 98 },
      { daysAgo: 1, slot: 1, spo2Min: 94, spo2Max: 95 },
    ]);
  });
});
