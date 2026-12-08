import { describe, it, expect } from "vitest";
import { readStepsPacket, SportDetailParser, sportDetailTimestamp, NO_DATA, CMD_GET_STEP_SOMEDAY } from "../protocol/commands/steps";
describe("steps", () => {
  it("request packet carries the day offset + fixed sub-data", () => {
    const p = readStepsPacket(0); expect(p[0]).toBe(CMD_GET_STEP_SOMEDAY);
    expect([p[1], p[2], p[3], p[4], p[5]]).toEqual([0, 0x0f, 0x00, 0x5f, 0x01]);
  });
  it("returns NO_DATA when header byte[1] == 255", () => {
    const parser = new SportDetailParser(); expect(parser.parse(new Uint8Array([67, 255]))).toBe(NO_DATA);
  });
  it("parses a single-record day (header 240 then one detail)", () => {
    const parser = new SportDetailParser();
    expect(parser.parse(new Uint8Array([67, 240, 0, 0]))).toBeNull();
    const detail = new Uint8Array(16);
    detail[0] = 67; detail[1] = 0x24; detail[2] = 0x06; detail[3] = 0x01; detail[4] = 4; detail[5] = 0; detail[6] = 1;
    detail[7] = 10; detail[8] = 0; detail[9] = 100; detail[10] = 0; detail[11] = 50; detail[12] = 0;
    expect(parser.parse(detail)).toEqual([{ year: 2024, month: 6, day: 1, timeIndex: 4, calories: 10, steps: 100, distance: 50 }]);
  });
  it("derives a 15-minute-slot ISO timestamp", () => {
    expect(sportDetailTimestamp({ year: 2024, month: 6, day: 1, timeIndex: 4, calories: 0, steps: 0, distance: 0 })).toBe("2024-06-01T01:00:00Z");
  });
});
