import { describe, it, expect } from "vitest";
import { BigDataReassembler } from "../protocol/bigData";
import { bigDataRequestPacket, BIG_DATA_SLEEP_ID } from "../protocol/commands/bigData";

describe("bigDataRequestPacket", () => {
  it("builds the all-history sleep request [0xBC, dataId, 0x01,0x00, 0xFF,0x00, 0xFF]", () => {
    expect([...bigDataRequestPacket(BIG_DATA_SLEEP_ID)]).toEqual([0xbc, 0x27, 0x01, 0x00, 0xff, 0x00, 0xff]);
  });

  it("encodes an arbitrary dataId in byte[1]", () => {
    expect([...bigDataRequestPacket(0x2a)]).toEqual([0xbc, 0x2a, 0x01, 0x00, 0xff, 0x00, 0xff]);
  });
});

// header: magic, dataId=0x27, dataLen=3 (LE), crc sentinel; payload = [10,20,30]
const header = [0xbc, 0x27, 0x03, 0x00, 0xff, 0xff];
const payload = [10, 20, 30];
const full = Uint8Array.from([...header, ...payload]);

describe("BigDataReassembler", () => {
  it("emits a complete message delivered in one fragment", () => {
    const r = new BigDataReassembler();
    const out = r.push(full);
    expect(out).not.toBeNull();
    expect(out!.dataId).toBe(0x27);
    expect([...out!.payload]).toEqual(payload);
  });

  it("returns null until 6 + dataLen bytes have arrived (split fragments)", () => {
    const r = new BigDataReassembler();
    expect(r.push(full.slice(0, 4))).toBeNull(); // partial header
    expect(r.push(full.slice(4, 7))).toBeNull(); // rest of header + 1 payload byte
    const out = r.push(full.slice(7)); // remaining payload
    expect(out).not.toBeNull();
    expect([...out!.payload]).toEqual(payload);
  });

  it("handles an exact-boundary split", () => {
    const r = new BigDataReassembler();
    expect(r.push(full.slice(0, 6))).toBeNull(); // exactly the header
    const out = r.push(full.slice(6));
    expect([...out!.payload]).toEqual(payload);
  });

  it("reset() drops a partial buffer so a new read can't inherit it", () => {
    const r = new BigDataReassembler();
    r.push(full.slice(0, 4));
    r.reset();
    const out = r.push(full);
    expect([...out!.payload]).toEqual(payload);
  });

  it("emits with crcOk=false but does not discard on a non-sentinel CRC (v1 lenient)", () => {
    const r = new BigDataReassembler();
    const bad = Uint8Array.from([0xbc, 0x27, 0x01, 0x00, 0x12, 0x34, 99]);
    const out = r.push(bad);
    expect(out).not.toBeNull();
    expect(out!.crcOk).toBe(false);
    expect([...out!.payload]).toEqual([99]);
  });
});
