/**
 * Battery level + charging status.
 *
 * Ported from tahnok/colmi_r02_client `battery.py`.
 * Response: byte[1] = level (0..100), byte[2] = charging (truthy = charging).
 */

import { makePacket } from "../packet";

export const CMD_BATTERY = 3;

export interface BatteryInfo {
  batteryLevel: number;
  charging: boolean;
}

export function batteryPacket(): Uint8Array {
  return makePacket(CMD_BATTERY);
}

export function parseBattery(packet: Uint8Array): BatteryInfo {
  return { batteryLevel: packet[1] ?? 0, charging: Boolean(packet[2]) };
}
