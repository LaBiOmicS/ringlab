/**
 * Byte, BCD, and little-endian integer helpers.
 *
 * Ported from tahnok/colmi_r02_client (`steps.py` bcd_to_decimal,
 * `set_time.py` byte_to_bcd, and inline LE reads in `steps.py`/`hr.py`).
 */

/** Decode a binary-coded-decimal byte to its decimal value (0x24 -> 24). */
export function bcdToDecimal(b: number): number {
  return ((b >> 4) & 0x0f) * 10 + (b & 0x0f);
}

/** Encode a decimal value 0..99 to a binary-coded-decimal byte (24 -> 0x24). */
export function byteToBcd(n: number): number {
  if (n < 0 || n >= 100) {
    throw new Error(`byteToBcd expects 0..99, got ${n}`);
  }
  const tens = Math.floor(n / 10);
  const ones = n % 10;
  return (tens << 4) | ones;
}

/** Combine two bytes as an unsigned 16-bit little-endian integer. */
export function u16le(low: number, high: number): number {
  return (low | (high << 8)) >>> 0;
}

/** Read an unsigned 32-bit little-endian integer from `buf` at `offset`. */
export function u32le(buf: Uint8Array, offset: number): number {
  const b0 = buf[offset] ?? 0;
  const b1 = buf[offset + 1] ?? 0;
  const b2 = buf[offset + 2] ?? 0;
  const b3 = buf[offset + 3] ?? 0;
  return (b0 | (b1 << 8) | (b2 << 16) | (b3 << 24)) >>> 0;
}
