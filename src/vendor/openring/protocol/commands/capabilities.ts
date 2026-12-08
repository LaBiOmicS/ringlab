/**
 * Device capability flags, parsed from the cmd 1 (SetTime) response.
 *
 * The ring returns feature gates in its SetTime reply. Layout (observed +
 * Puxtril reference): byte[4]=supportFlags1, byte[9]=useNewSleepProtocol,
 * byte[12]=supportFlags3, byte[14]=supportFlags4.
 *
 * ⚠️ `supportsHrv` is ADVISORY ONLY. On tested firmware the HRV flag (flags4
 * bit 5) was 0, yet cmd 57 returned valid HRV data. Callers should ATTEMPT HRV
 * regardless of this flag. SpO2 gating (flags1 bit 1) is reliable.
 */

const SF1_BLOOD_OXYGEN = 1 << 1;
const SF1_BLOOD_PRESSURE = 1 << 2;
const SF4_STRESS = 1 << 4;
const SF4_HRV = 1 << 5;

export interface Capabilities {
  supportsSpo2: boolean;
  supportsBloodPressure: boolean;
  /** Advisory only — attempt HRV (cmd 57) regardless; see module note. */
  supportsHrv: boolean;
  supportsStress: boolean;
  useNewSleepProtocol: boolean;
}

export function parseCapabilities(response: Uint8Array): Capabilities {
  const sf1 = response[4] ?? 0;
  const sf4 = response[14] ?? 0;
  return {
    supportsSpo2: (sf1 & SF1_BLOOD_OXYGEN) !== 0,
    supportsBloodPressure: (sf1 & SF1_BLOOD_PRESSURE) !== 0,
    supportsHrv: (sf4 & SF4_HRV) !== 0,
    supportsStress: (sf4 & SF4_STRESS) !== 0,
    useNewSleepProtocol: (response[9] ?? 0) !== 0,
  };
}
