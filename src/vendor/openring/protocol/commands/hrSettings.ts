/**
 * Heart-rate log settings: whether the ring records HR periodically and how
 * often (interval in minutes).
 *
 * Ported from tahnok/colmi_r02_client `hr_settings.py`.
 * Read response: byte[2] enabled (1 = on, 2 = off), byte[3] interval minutes.
 * Write payload: [2, enabled(1/2), interval].
 */

import { makePacket } from "../packet";

export const CMD_HEART_RATE_LOG_SETTINGS = 22; // 0x16

export interface HeartRateLogSettings {
  enabled: boolean;
  /** Interval in minutes. */
  interval: number;
}

export function readHeartRateLogSettingsPacket(): Uint8Array {
  return makePacket(CMD_HEART_RATE_LOG_SETTINGS, new Uint8Array([1]));
}

export function parseHeartRateLogSettings(packet: Uint8Array): HeartRateLogSettings {
  const rawEnabled = packet[2];
  // 1 = enabled, 2 = disabled, anything else defaults to disabled.
  const enabled = rawEnabled === 1;
  return { enabled, interval: packet[3] ?? 0 };
}

export function hrLogSettingsPacket(settings: HeartRateLogSettings): Uint8Array {
  if (!(settings.interval > 0 && settings.interval < 256)) {
    throw new Error("Interval must be between 1 and 255");
  }
  const enabled = settings.enabled ? 1 : 2;
  return makePacket(CMD_HEART_RATE_LOG_SETTINGS, new Uint8Array([2, enabled, settings.interval]));
}
