import { describe, it, expect } from "vitest";
import { parseCapabilities } from "../protocol/commands/capabilities";

// Capability flags from the cmd 1 (SetTime) response flag bits.
describe("cmd 1 — capability flags from SetTime response", () => {
  // Real capture: byte[4]=2 (SUPPORT_BLOOD_OXYGEN), byte[9]=1 (useNewSleepProtocol),
  // byte[14]=0 (no HRV/stress flags).
  const REAL = new Uint8Array([1, 0, 0, 0, 2, 0, 0, 0, 0, 1, 0, 32, 0, 0, 0, 0]);

  it("parses the observed firmware capabilities", () => {
    const c = parseCapabilities(REAL);
    expect(c.supportsSpo2).toBe(true); // byte[4] bit 1
    expect(c.useNewSleepProtocol).toBe(true); // byte[9]
    expect(c.supportsHrv).toBe(false); // byte[14] bit 5 — note: advisory only
    expect(c.supportsStress).toBe(false); // byte[14] bit 4
    expect(c.supportsBloodPressure).toBe(false); // byte[4] bit 2
  });

  it("flags SpO2 + HRV when those bits are set", () => {
    const c = parseCapabilities(new Uint8Array([1, 0, 0, 0, 0b110, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0b110000, 0]));
    expect(c.supportsSpo2).toBe(true); // bit 1
    expect(c.supportsBloodPressure).toBe(true); // bit 2
    expect(c.supportsHrv).toBe(true); // byte[14] bit 5
    expect(c.supportsStress).toBe(true); // byte[14] bit 4
  });

  it("returns all-false on a too-short/malformed response (fail safe)", () => {
    const c = parseCapabilities(new Uint8Array([1, 0]));
    expect(c.supportsSpo2).toBe(false);
    expect(c.supportsHrv).toBe(false);
    expect(c.useNewSleepProtocol).toBe(false);
  });
});
