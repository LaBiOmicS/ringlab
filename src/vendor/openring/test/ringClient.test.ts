import { describe, it, expect } from "vitest";
import { RingClient } from "../client/ringClient";
import { MockTransport } from "../client/mockTransport";
import { CMD_BATTERY } from "../protocol/commands/battery";
import { CMD_SET_TIME } from "../protocol/commands/setTime";
import { CMD_HEART_RATE_LOG_SETTINGS } from "../protocol/commands/hrSettings";
import { CMD_START_REAL_TIME, RealTimeReading } from "../protocol/commands/realTime";
import { CMD_REAL_TIME_HR } from "../protocol/commands/realTimeHr";
import { CMD_GET_STEP_SOMEDAY } from "../protocol/commands/steps";

function batteryReply(level: number, charging: number): Uint8Array {
  const p = new Uint8Array(16); p[0] = CMD_BATTERY; p[1] = level; p[2] = charging; return p;
}

describe("RingClient lifecycle", () => {
  it("getBattery writes a battery request and parses the reply", async () => {
    const writes: number[] = [];
    const t = new MockTransport({ onWrite: (p) => { writes.push(p[0]!); return p[0] === CMD_BATTERY ? [batteryReply(87, 1)] : []; } });
    const ring = new RingClient(t);
    await ring.connect();
    expect(await ring.getBattery()).toEqual({ level: 87, charging: true });
    expect(writes).toContain(CMD_BATTERY);
  });

  it("setTime writes a set-time packet (fire-and-forget)", async () => {
    const writes: number[] = [];
    const t = new MockTransport({ onWrite: (p) => { writes.push(p[0]!); return []; } });
    const ring = new RingClient(t);
    await ring.connect();
    await ring.setTime(new Date(Date.UTC(2024, 5, 1)));
    expect(writes).toContain(CMD_SET_TIME);
  });

  it("disconnect rejects a pending request immediately", async () => {
    // onWrite returns no reply, so the request would otherwise hang to timeout.
    const t = new MockTransport({ onWrite: () => [] });
    const ring = new RingClient(t);
    await ring.connect();
    const pending = ring.getBattery();
    await ring.disconnect();
    await expect(pending).rejects.toThrow(/disconnect/i);
  });
});

describe("RingClient history", () => {
  it("getHeartRateLogSettings parses enabled + interval", async () => {
    const reply = new Uint8Array(16); reply[0] = CMD_HEART_RATE_LOG_SETTINGS; reply[2] = 1; reply[3] = 5;
    const t = new MockTransport({ onWrite: (p) => (p[0] === CMD_HEART_RATE_LOG_SETTINGS ? [reply] : []) });
    const ring = new RingClient(t);
    await ring.connect();
    expect(await ring.getHeartRateLogSettings()).toEqual({ enabled: true, interval: 5 });
  });

  it("getSteps assembles a multi-packet (header + detail) day", async () => {
    // Header packet (byte[1]=240) then one final detail (record 0 of 1).
    // Detail byte layout proven in test/steps.test.ts.
    const header = new Uint8Array(16); header[0] = CMD_GET_STEP_SOMEDAY; header[1] = 240;
    const detail = new Uint8Array(16);
    detail[0] = CMD_GET_STEP_SOMEDAY;
    detail[1] = 0x24; detail[2] = 0x06; detail[3] = 0x01; detail[4] = 4; detail[5] = 0; detail[6] = 1;
    detail[7] = 10; detail[8] = 0; detail[9] = 100; detail[10] = 0; detail[11] = 50; detail[12] = 0;
    const t = new MockTransport({ onWrite: (p) => (p[0] === CMD_GET_STEP_SOMEDAY ? [header, detail] : []) });
    const ring = new RingClient(t);
    await ring.connect();
    expect(await ring.getSteps(0)).toEqual([
      { ts: "2024-06-01T01:00:00Z", steps: 100, calories: 10, distanceM: 50 },
    ]);
  });
});

describe("RingClient realtime", () => {
  it("startRealtime emits parsed values until stopped", async () => {
    function hrReply(v: number) { const p = new Uint8Array(16); p[0] = CMD_START_REAL_TIME; p[1] = RealTimeReading.HEART_RATE; p[2] = 0; p[3] = v; return p; }
    const t = new MockTransport({ onWrite: (p) => (p[0] === CMD_START_REAL_TIME ? [hrReply(72)] : []) });
    const ring = new RingClient(t);
    await ring.connect();
    const seen: number[] = [];
    await ring.startRealtime("hr", (v) => seen.push(v));
    expect(seen).toContain(72);
    await ring.stopRealtime();
  });

  it("getRealtimeHeartRate polls cmd 30 and returns the ring-computed bpm", async () => {
    // cmd 105's byte[3] BPM is always 0 on real firmware; cmd 30 carries the
    // computed BPM in byte[1].
    function hr30Reply(bpm: number) { const p = new Uint8Array(16); p[0] = CMD_REAL_TIME_HR; p[1] = bpm; return p; }
    const t = new MockTransport({ onWrite: (p) => (p[0] === CMD_REAL_TIME_HR ? [hr30Reply(65)] : []) });
    const ring = new RingClient(t);
    await ring.connect();
    expect(await ring.getRealtimeHeartRate()).toBe(65);
  });

  it("stopRealtime stops delivery", async () => {
    function hrReply(v: number) { const p = new Uint8Array(16); p[0] = CMD_START_REAL_TIME; p[1] = RealTimeReading.HEART_RATE; p[2] = 0; p[3] = v; return p; }
    let value = 72;
    // Any write echoes a realtime packet so we can probe delivery after stop.
    const t = new MockTransport({ onWrite: () => [hrReply(value)] });
    const ring = new RingClient(t);
    await ring.connect();
    const seen: number[] = [];
    await ring.startRealtime("hr", (v) => seen.push(v));
    const countWhileActive = seen.length;
    expect(countWhileActive).toBeGreaterThan(0);
    await ring.stopRealtime();
    const countAfterStop = seen.length;
    // Deliver another realtime packet via a fresh write; it must not be seen.
    value = 99;
    await t.write(new Uint8Array([0]));
    expect(seen.length).toBe(countAfterStop);
    expect(seen).not.toContain(99);
  });
});
