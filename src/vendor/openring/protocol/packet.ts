/**
 * 16-byte packet framing for the Colmi R02.
 *
 * Ported from tahnok/colmi_r02_client `packet.py`.
 *
 * Every packet (request and response) is exactly 16 bytes:
 *   byte[0]      = command / tag / type
 *   bytes[1..14] = sub-data (payload)
 *   byte[15]     = checksum = sum(bytes[0..14]) & 255
 */

export const PACKET_LENGTH = 16;

/** Sum of the given bytes modulo 256 (`sum & 255`). */
export function checksum(bytes: Uint8Array): number {
  let sum = 0;
  for (const b of bytes) sum += b;
  return sum & 255;
}

/**
 * Build a well-formed 16-byte packet from a command and optional sub-data.
 *
 * @throws if command is not 0..255 or sub-data is longer than 14 bytes.
 */
export function makePacket(command: number, subData?: Uint8Array): Uint8Array {
  if (command < 0 || command > 255) {
    throw new Error(`Invalid command, must be between 0 and 255: ${command}`);
  }
  if (subData && subData.length > 14) {
    throw new Error(`Sub data must be at most 14 bytes, got ${subData.length}`);
  }

  const packet = new Uint8Array(PACKET_LENGTH);
  packet[0] = command;
  if (subData) packet.set(subData, 1);
  packet[15] = checksum(packet.subarray(0, 15));
  return packet;
}

/**
 * A response packet is an error if the high bit of the command byte is set
 * (i.e. command byte >= 127). Mirrors tahnok's `assert packet_type < 127`.
 */
export function isErrorPacket(packet: Uint8Array): boolean {
  return (packet[0] ?? 0) >= 127;
}
