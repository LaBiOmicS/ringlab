/**
 * Set the ring's internal clock. Always set in UTC.
 *
 * Ported from tahnok/colmi_r02_client `set_time.py`.
 * Payload: BCD year%2000, month, day, hour, minute, second, then language byte
 * (1 = english, 0 = chinese).
 */

import { makePacket } from "../packet";
import { byteToBcd } from "../bytes";

export const CMD_SET_TIME = 1;

export function setTimePacket(target: Date): Uint8Array {
  const data = new Uint8Array(7);
  data[0] = byteToBcd(target.getUTCFullYear() % 2000);
  data[1] = byteToBcd(target.getUTCMonth() + 1);
  data[2] = byteToBcd(target.getUTCDate());
  data[3] = byteToBcd(target.getUTCHours());
  data[4] = byteToBcd(target.getUTCMinutes());
  data[5] = byteToBcd(target.getUTCSeconds());
  data[6] = 1; // english
  return makePacket(CMD_SET_TIME, data);
}
