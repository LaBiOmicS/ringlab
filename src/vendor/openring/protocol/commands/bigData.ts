/**
 * Big Data channel request framing (separate GATT service from the 16-byte
 * Nordic-UART command channel). A Big Data read is a 7-byte request:
 *   [0xBC, dataId, dataLen_lo, dataLen_hi, crc_lo, crc_hi, ...payload]
 * The read carries a 1-byte payload `0xFF` → dataLen = 0x0001, and the CRC field
 * is the sentinel 0x00FF (not a real CRC). The trailing `0xFF` payload byte is a
 * day selector: it asks the ring for ALL retained days, not just the latest.
 *
 * The earlier 6-byte form ([…,0x00,0x00,0xFF,0xFF], dataLen=0, no payload) made
 * the ring return only a single most-recent day/night — the bug behind "only one
 * day of sleep/SpO2 history". The response arrives fragmented on the Big Data
 * notify char — see BigDataReassembler in ../bigData.ts.
 */
export const BIG_DATA_MAGIC = 0xbc;
export const BIG_DATA_SLEEP_ID = 0x27; // 39 = sleep
export const BIG_DATA_SPO2_ID = 0x2a; // 42 = SpO2 history

export function bigDataRequestPacket(dataId: number): Uint8Array {
  // [magic, dataId, dataLen=1 (lo,hi), crc(lo,hi)=0xFF 0x00, payload=0xFF].
  // The 0xFF payload is the "all retained days" selector.
  return new Uint8Array([BIG_DATA_MAGIC, dataId, 0x01, 0x00, 0xff, 0x00, 0xff]);
}
