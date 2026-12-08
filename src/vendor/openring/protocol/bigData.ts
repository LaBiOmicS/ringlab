/**
 * Big Data channel — a second GATT service used for variable-length reads
 * (sleep, SpO2 history). Distinct from the 16-byte Nordic-UART command channel.
 *
 * ✅ VERIFIED on-device (Colmi R02 GATT probe). The peripheral exposes a distinct
 * Big Data service `DE5BF728-D711-4E47-AF26-65E3012A5DC7` — NOT the Nordic-UART
 * service, and NOT the `…E0A9-E50E24DCCA9E` family an earlier (puxtril-sourced)
 * guess used. That guess had two defects: the wrong 128-bit suffix, and the WRITE
 * characteristic set equal to the SERVICE UUID (which is not writable) — so every
 * Big Data request silently failed ("NO RESPONSE"), timed out, and sleep/SpO2
 * landed as empty results.
 *
 * Confirmed characteristics under the service (probe flags in brackets):
 *   - DE5BF72A-… [write-without-response + write] → request channel (0xBC framing)
 *   - DE5BF729-… [notify]                          → fragmented response channel
 */
export const BIG_DATA_SERVICE_UUID = "DE5BF728-D711-4E47-AF26-65E3012A5DC7"; // VERIFIED (on-device GATT probe)
export const BIG_DATA_WRITE_UUID = "DE5BF72A-D711-4E47-AF26-65E3012A5DC7"; // VERIFIED ([write-without-response + write])
export const BIG_DATA_NOTIFY_UUID = "DE5BF729-D711-4E47-AF26-65E3012A5DC7"; // VERIFIED ([notify])

const HEADER_LEN = 6;
/** The read-request CRC sentinel; a response echoing it is treated as "no CRC". */
const CRC_SENTINEL = 0xffff;

export interface BigDataMessage {
  dataId: number;
  payload: Uint8Array;
  /** Whether the response CRC matched the sentinel. v1 does not gate on a real CRC. */
  crcOk: boolean;
}

/**
 * Accumulates BLE notification chunks and emits a BigDataMessage once
 * `6 + dataLen` bytes (header + payload) have arrived. Returns null while still
 * waiting. Length-only in v1 (CRC variant confirmed on-device later).
 */
export class BigDataReassembler {
  private buf = new Uint8Array(0);

  reset(): void {
    this.buf = new Uint8Array(0);
  }

  push(chunk: Uint8Array): BigDataMessage | null {
    const next = new Uint8Array(this.buf.length + chunk.length);
    next.set(this.buf);
    next.set(chunk, this.buf.length);
    this.buf = next;

    if (this.buf.length < HEADER_LEN) return null;
    const dataLen = this.buf[2]! | (this.buf[3]! << 8);
    const total = HEADER_LEN + dataLen;
    if (this.buf.length < total) return null;

    const dataId = this.buf[1]!;
    const crc = this.buf[4]! | (this.buf[5]! << 8);
    const payload = this.buf.slice(HEADER_LEN, total);
    this.reset();
    return { dataId, payload, crcOk: crc === CRC_SENTINEL };
  }
}
