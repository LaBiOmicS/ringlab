import type { Transport } from "./transport";
import { batteryPacket, parseBattery } from "../protocol/commands/battery";
import { setTimePacket } from "../protocol/commands/setTime";
import { rebootPacket } from "../protocol/commands/reboot";
import { blinkPacket } from "../protocol/commands/blink";
import { readHeartRateLogSettingsPacket, parseHeartRateLogSettings, hrLogSettingsPacket, type HeartRateLogSettings, CMD_HEART_RATE_LOG_SETTINGS } from "../protocol/commands/hrSettings";
import { readHeartRatePacket, HeartRateLogParser, heartRatesWithTimes, CMD_READ_HEART_RATE, NO_DATA as HR_NO_DATA, type HeartRateLog } from "../protocol/commands/heartRate";
import { readStepsPacket, SportDetailParser, sportDetailTimestamp, CMD_GET_STEP_SOMEDAY, NO_DATA as STEPS_NO_DATA, type SportDetail } from "../protocol/commands/steps";
import { getStartPacket, getStopPacket, parseRealTimeReading, RealTimeReading, CMD_START_REAL_TIME } from "../protocol/commands/realTime";
import { realtimeHrPacket, parseRealtimeHr, CMD_REAL_TIME_HR } from "../protocol/commands/realTimeHr";

const RESPONSE_TIMEOUT_MS = 5000;

export class RingClient {
  private unsubscribe: (() => void) | null = null;
  /** Parsers waiting for inbound packets, keyed by the command byte they expect. */
  private pending = new Map<
    number,
    {
      handler: (packet: Uint8Array) => void;
      timer: ReturnType<typeof setTimeout>;
      reject: (error: Error) => void;
    }
  >();
  private realtimeOff: (() => void) | null = null;
  private activeRealtimeKind: RealTimeReading | null = null;

  constructor(private readonly transport: Transport) {}

  async connect(): Promise<void> {
    this.unsubscribe = this.transport.subscribe((packet) => {
      const entry = this.pending.get(packet[0] ?? -1);
      if (entry) entry.handler(packet);
    });
  }

  async disconnect(): Promise<void> {
    this.unsubscribe?.();
    this.unsubscribe = null;

    // Reject every in-flight request and cancel its timeout — the transport is
    // going away, so these promises would otherwise hang until they time out.
    for (const entry of this.pending.values()) {
      clearTimeout(entry.timer);
      entry.reject(new Error("disconnected"));
    }
    this.pending.clear();

    // Tear down realtime state locally. Do NOT write a stop packet: the
    // transport is being disconnected and is no longer writable.
    this.realtimeOff?.();
    this.realtimeOff = null;
    this.activeRealtimeKind = null;

    await this.transport.disconnect();
  }

  /**
   * Write a packet and resolve with the first inbound packet (matching
   * `responseCommand`) for which `parse` returns a non-null value. Stateful
   * multi-packet parsers return null until their final packet.
   */
  private request<T>(
    packet: Uint8Array,
    responseCommand: number,
    parse: (packet: Uint8Array) => T | null,
  ): Promise<T> {
    return new Promise<T>((resolve, reject) => {
      const timer = setTimeout(() => {
        this.pending.delete(responseCommand);
        reject(new Error(`Timed out waiting for response to command ${packet[0]}`));
      }, RESPONSE_TIMEOUT_MS);

      this.pending.set(responseCommand, {
        timer,
        reject,
        handler: (incoming) => {
          const result = parse(incoming);
          if (result === null) return;
          clearTimeout(timer);
          this.pending.delete(responseCommand);
          resolve(result);
        },
      });

      void this.transport.write(packet);
    });
  }

  /** Fire-and-forget write (commands with no meaningful response). */
  private async send(packet: Uint8Array): Promise<void> {
    await this.transport.write(packet);
  }

  async getBattery(): Promise<{ level: number; charging: boolean }> {
    return this.request(batteryPacket(), batteryPacket()[0]!, (p) => {
      const b = parseBattery(p);
      return { level: b.batteryLevel, charging: b.charging };
    });
  }

  async setTime(now: Date): Promise<void> { await this.send(setTimePacket(now)); }
  async reboot(): Promise<void> { await this.send(rebootPacket()); }
  async blink(): Promise<void> { await this.send(blinkPacket()); }

  async getHeartRateLogSettings(): Promise<HeartRateLogSettings> {
    return this.request(readHeartRateLogSettingsPacket(), CMD_HEART_RATE_LOG_SETTINGS, (p) =>
      parseHeartRateLogSettings(p),
    );
  }

  async setHeartRateLogSettings(settings: HeartRateLogSettings): Promise<void> {
    await this.send(hrLogSettingsPacket(settings));
  }

  /** Daily HR log → {ts, bpm}[] with zero readings dropped. */
  async getHeartRateLog(day: Date, now: Date = new Date()): Promise<{ ts: string; bpm: number }[]> {
    const parser = new HeartRateLogParser(now);
    const log = await this.request<HeartRateLog | typeof HR_NO_DATA>(
      readHeartRatePacket(day),
      CMD_READ_HEART_RATE,
      (p) => parser.parse(p),
    );
    if (log === HR_NO_DATA) return [];
    return heartRatesWithTimes(log.heartRates, log.timestamp).filter((s) => s.bpm > 0);
  }

  /** Daily activity detail → {ts, steps, calories?, distanceM?}[]. */
  async getSteps(dayOffset = 0): Promise<{ ts: string; steps: number; calories?: number; distanceM?: number }[]> {
    const parser = new SportDetailParser();
    const details = await this.request<SportDetail[] | typeof STEPS_NO_DATA>(
      readStepsPacket(dayOffset),
      CMD_GET_STEP_SOMEDAY,
      (p) => parser.parse(p),
    );
    if (details === STEPS_NO_DATA) return [];
    return details.map((d) => ({
      ts: sportDetailTimestamp(d), steps: d.steps, calories: d.calories, distanceM: d.distance,
    }));
  }

  /**
   * Poll the ring's COMPUTED real-time heart rate (cmd 30) once and return the
   * BPM. Prefer this over `startRealtime("hr")` for a live BPM: cmd 105's
   * streamed byte[3] is raw PPG (always 0 for HR on observed firmware), whereas
   * cmd 30 returns the ring's own computed BPM. Returns 0 if the ring hasn't
   * computed a value yet — poll again.
   */
  async getRealtimeHeartRate(): Promise<number> {
    return this.request(realtimeHrPacket(), CMD_REAL_TIME_HR, (p) => parseRealtimeHr(p).bpm);
  }

  async startRealtime(kind: "hr" | "spo2", onReading: (value: number) => void): Promise<void> {
    // Transparently re-subscribe: drop any prior realtime listener first so a
    // second startRealtime call doesn't leak the previous subscription.
    if (this.realtimeOff) {
      this.realtimeOff();
      this.realtimeOff = null;
      this.activeRealtimeKind = null;
    }
    const reading = kind === "hr" ? RealTimeReading.HEART_RATE : RealTimeReading.SPO2;
    this.realtimeOff = this.transport.subscribe((packet) => {
      if (packet[0] !== CMD_START_REAL_TIME) return;
      const r = parseRealTimeReading(packet);
      if (r.ok && r.kind === reading) onReading(r.value);
    });
    await this.transport.write(getStartPacket(reading));
    this.activeRealtimeKind = reading;
  }

  async stopRealtime(): Promise<void> {
    if (this.activeRealtimeKind !== null) {
      await this.transport.write(getStopPacket(this.activeRealtimeKind));
      this.activeRealtimeKind = null;
    }
    this.realtimeOff?.();
    this.realtimeOff = null;
  }
}
