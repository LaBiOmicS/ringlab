import { describe, it, expect } from "vitest";
import { HrvLogParser, hrvWithTimes, readHrvPacket, CMD_READ_HRV } from "../protocol/decoders/hrv";
// Bytes DERIVED from tahnok hrv.py (command 57). NOT device-verified — see REFERENCES.md.
describe("hrv (experimental, derived from tahnok hrv.py)", () => {
  it("request packet uses command 57 with an index byte", () => {
    expect(readHrvPacket(0)[0]).toBe(CMD_READ_HRV);
    expect(readHrvPacket(0)[1]).toBe(0);
  });
  it("returns NO_DATA when header reports zero packets", () => {
    const parser = new HrvLogParser(new Date(Date.UTC(2024, 5, 1)));
    const header = new Uint8Array(16); header[0] = CMD_READ_HRV; header[1] = 0; header[2] = 0;
    expect(parser.parse(header)).toBe("NO_DATA");
  });
  it("maps 0x00/0xFF buckets to null, never 0", () => {
    const parser = new HrvLogParser(new Date(Date.UTC(2099, 0, 1)));
    const header = new Uint8Array(16); header[0] = CMD_READ_HRV; header[1] = 0; header[2] = 1; header[3] = 5;
    expect(parser.parse(header)).toBeNull();
    const data = new Uint8Array(16);
    data[0] = CMD_READ_HRV; data[1] = 1; data[2] = 0;
    data[3] = 0x00; data[4] = 40; data[5] = 0xff; data[6] = 42;
    const log = parser.parse(data) as { values: (number | null)[] };
    expect(log.values[0]).toBeNull();
    expect(log.values[1]).toBe(40);
    expect(log.values[2]).toBeNull();
    expect(log.values[3]).toBe(42);
  });
  it("treats byte[2] as a slot-offset (not data) on index >= 2", () => {
    // Every data page reads bytes[3..14] (12 values) and drops byte[2] as the
    // slot offset — NOT bytes[2..14] on later pages. tahnok hrv.py reads [2:15]
    // for index>=2; a device capture shows byte[2] is the slot offset on all
    // pages, so it must never enter `values`.
    const parser = new HrvLogParser(new Date(Date.UTC(2099, 0, 1)));
    const header = new Uint8Array(16); header[0] = CMD_READ_HRV; header[1] = 0; header[2] = 2; header[3] = 5;
    expect(parser.parse(header)).toBeNull();

    // index 1: byte[2] is the startOffset (dropped); values start at byte[3].
    const p1 = new Uint8Array(16); p1[0] = CMD_READ_HRV; p1[1] = 1; p1[2] = 7;
    for (let i = 3; i < 15; i++) p1[i] = 30; // 12 values of 30
    expect(parser.parse(p1)).toBeNull();

    // index 2 (final): byte[2] is a slot offset = 99. It must NOT appear in
    // values; values are bytes[3..14] = twelve 50s.
    const p2 = new Uint8Array(16); p2[0] = CMD_READ_HRV; p2[1] = 2; p2[2] = 99;
    for (let i = 3; i < 15; i++) p2[i] = 50;
    const log = parser.parse(p2) as { values: (number | null)[] };
    expect(log.values.slice(0, 12)).toEqual(new Array(12).fill(30));
    expect(log.values.slice(12, 24)).toEqual(new Array(12).fill(50));
    expect(log.values).not.toContain(99); // slot-offset byte never leaks in
  });
  it("tracks each value's slot from the per-page byte[2] offset", () => {
    const parser = new HrvLogParser(new Date(Date.UTC(2099, 0, 1)));
    const header = new Uint8Array(16); header[0] = CMD_READ_HRV; header[1] = 0; header[2] = 2; header[3] = 5;
    expect(parser.parse(header)).toBeNull();

    // index 1: first value sits at slot 0, so slots are 0..11.
    const p1 = new Uint8Array(16); p1[0] = CMD_READ_HRV; p1[1] = 1; p1[2] = 0;
    for (let i = 3; i < 15; i++) p1[i] = 30;
    expect(parser.parse(p1)).toBeNull();

    // index 2 (final): first value sits at slot 12, so slots are 12..23.
    const p2 = new Uint8Array(16); p2[0] = CMD_READ_HRV; p2[1] = 2; p2[2] = 12;
    for (let i = 3; i < 15; i++) p2[i] = 50;
    const log = parser.parse(p2) as { values: (number | null)[]; slots: number[] };
    expect(log.slots).toHaveLength(24);
    expect(log.slots.slice(0, 12)).toEqual([0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11]);
    expect(log.slots.slice(12, 24)).toEqual([12, 13, 14, 15, 16, 17, 18, 19, 20, 21, 22, 23]);
  });

  it("hrvWithTimes anchors samples to midnight + slot*range minutes (not sync time)", () => {
    const parser = new HrvLogParser(new Date(Date.UTC(2024, 5, 1)));
    const header = new Uint8Array(16); header[0] = CMD_READ_HRV; header[1] = 0; header[2] = 1; header[3] = 5;
    parser.parse(header);
    // One data page starting at slot 6 (= 30 min after midnight at range 5).
    const data = new Uint8Array(16); data[0] = CMD_READ_HRV; data[1] = 1; data[2] = 6;
    data[3] = 0x00; data[4] = 44; // slot 6 empty, slot 7 = 44
    for (let i = 5; i < 15; i++) data[i] = 0x00;
    const log = parser.parse(data);
    if (log === "NO_DATA" || log === null) throw new Error("expected log");
    const series = hrvWithTimes(log);
    // slot 7 * 5 min = 35 min after 2024-06-01T00:00Z.
    expect(series).toEqual([{ hrvMs: 44, ts: "2024-06-01T00:35:00Z" }]);
  });

  it("throws on out-of-order packet index", () => {
    const parser = new HrvLogParser(new Date(Date.UTC(2099, 0, 1)));
    const header = new Uint8Array(16); header[0] = CMD_READ_HRV; header[1] = 0; header[2] = 2; header[3] = 5;
    parser.parse(header);
    const wrong = new Uint8Array(16); wrong[0] = CMD_READ_HRV; wrong[1] = 5;
    expect(() => parser.parse(wrong)).toThrow(/out of order/);
  });
});
