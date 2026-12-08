import { describe, it, expect } from "vitest";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";
import { HeartRateLogParser, type HeartRateLog } from "../protocol/commands/heartRate";

const __dirname = dirname(fileURLToPath(import.meta.url));

// The exact 288-sample expected output, extracted verbatim from tahnok
// tests/test_hr.py::test_parse_doesnt_drop_data into a JSON fixture.
// (Frozen at 2024-10-31 22:14:10Z, which is "today" for the capture, so
// future slots are truncated to 0.)
const expectedHeartRates: number[] = JSON.parse(
  readFileSync(join(__dirname, "captures", "expected_hr_1730412850.json"), "utf8"),
);

describe("HeartRateLogParser against the real .bin capture", () => {
  it("reproduces tahnok's exact 288-sample output", () => {
    const capturePath = join(__dirname, "captures", "heart_rate_log_1730412850.bin");
    const raw = readFileSync(capturePath);

    // The capture stores 17-byte records: 16-byte packet + a trailing newline.
    const now = new Date("2024-10-31T22:14:10Z");
    const parser = new HeartRateLogParser(now);

    let result: HeartRateLog | "NO_DATA" | null = null;
    for (let off = 0; off + 16 <= raw.length; off += 17) {
      const packet = new Uint8Array(raw.subarray(off, off + 16));
      result = parser.parse(packet);
    }

    expect(result).not.toBeNull();
    expect(result).not.toBe("NO_DATA");
    const log = result as HeartRateLog;
    expect(log.heartRates.length).toBe(288);
    expect(log.heartRates).toEqual(expectedHeartRates);
  });
});
