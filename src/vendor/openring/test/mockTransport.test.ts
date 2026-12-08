import { describe, it, expect } from "vitest";
import { MockTransport } from "../client/mockTransport";

describe("MockTransport", () => {
  it("delivers scripted reply packets to subscribers after a write", async () => {
    const reply = new Uint8Array(16); reply[0] = 3; reply[1] = 90;
    const t = new MockTransport({ onWrite: () => [reply] });
    const got: Uint8Array[] = [];
    t.subscribe((p) => got.push(p));
    await t.write(new Uint8Array([3]));
    expect(got).toHaveLength(1);
    expect(got[0]![1]).toBe(90);
  });

  it("unsubscribe stops delivery", async () => {
    const t = new MockTransport({ onWrite: () => [new Uint8Array(16)] });
    const got: Uint8Array[] = [];
    const off = t.subscribe((p) => got.push(p));
    off();
    await t.write(new Uint8Array([1]));
    expect(got).toHaveLength(0);
  });
});
