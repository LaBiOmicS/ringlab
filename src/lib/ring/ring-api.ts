/**
 * Fachada de alto nível sobre a conexão: comandos e decodificadores do openring (MIT)
 * mais o modo bruto (0xA1) e medições ao vivo.
 *
 * Requisições são serializadas: o anel responde por número de comando, então duas
 * requisições simultâneas do mesmo tipo se confundiriam.
 */

import type { RingConnection } from '../ble/connection';
import { makePacket } from '../../vendor/openring/protocol/packet';
import { batteryPacket, parseBattery, CMD_BATTERY } from '../../vendor/openring/protocol/commands/battery';
import { setTimePacket } from '../../vendor/openring/protocol/commands/setTime';
import { rebootPacket } from '../../vendor/openring/protocol/commands/reboot';
import { blinkPacket } from '../../vendor/openring/protocol/commands/blink';
import {
  CMD_HEART_RATE_LOG_SETTINGS,
  hrLogSettingsPacket,
  parseHeartRateLogSettings,
  readHeartRateLogSettingsPacket,
  type HeartRateLogSettings,
} from '../../vendor/openring/protocol/commands/hrSettings';
import {
  CMD_READ_HEART_RATE,
  HeartRateLogParser,
  heartRatesWithTimes,
  readHeartRatePacket,
} from '../../vendor/openring/protocol/commands/heartRate';
import {
  CMD_GET_STEP_SOMEDAY,
  SportDetailParser,
  readStepsPacket,
  sportDetailTimestamp,
} from '../../vendor/openring/protocol/commands/steps';
import {
  CMD_START_REAL_TIME,
  CMD_STOP_REAL_TIME,
  RealTimeReading,
  getContinuePacket,
  getStartPacket,
  getStopPacket,
  parseRealTimeReading,
} from '../../vendor/openring/protocol/commands/realTime';
import { CMD_REAL_TIME_HR, parseRealtimeHr, realtimeHrPacket } from '../../vendor/openring/protocol/commands/realTimeHr';
import { CMD_READ_HRV, HrvLogParser, hrvWithTimes, readHrvPacket } from '../../vendor/openring/protocol/decoders/hrv';
import { BigDataReassembler } from '../../vendor/openring/protocol/bigData';
import { bigDataRequestPacket, BIG_DATA_SLEEP_ID, BIG_DATA_SPO2_ID } from '../../vendor/openring/protocol/commands/bigData';
import { parseSleepPayload, NO_SLEEP_DATA, type SleepNight } from '../../vendor/openring/protocol/decoders/sleep';
import { parseSpo2Payload, NO_SPO2_DATA, type Spo2Sample } from '../../vendor/openring/protocol/decoders/spo2';

export type { HeartRateLogSettings, SleepNight, Spo2Sample };

const RESPONSE_TIMEOUT_MS = 6000;
const BIG_DATA_TIMEOUT_MS = 12000;

/** Comando de temperatura sob demanda (QRing, documentado pelo PulseLoop para o Ring 2 Pro). */
const REALTIME_TEMPERATURE = 0x0b;

export type LiveKind = 'hr' | 'spo2' | 'temperature';

export class RingApi {
  private queue: Promise<unknown> = Promise.resolve();
  private liveOff: (() => void) | null = null;
  private liveKind: LiveKind | null = null;
  private liveTimers: ReturnType<typeof setInterval>[] = [];
  private rawOn = false;

  constructor(readonly conn: RingConnection) {}

  /** Executa uma tarefa por vez. */
  private exclusive<T>(task: () => Promise<T>): Promise<T> {
    const run = this.queue.then(task, task);
    this.queue = run.catch(() => undefined);
    return run;
  }

  /** Envia um pacote e espera a primeira resposta do comando em que `parse` devolve não-nulo. */
  private request<T>(packet: Uint8Array, responseCmd: number, parse: (p: Uint8Array) => T | null): Promise<T> {
    return this.exclusive(
      () =>
        new Promise<T>((resolve, reject) => {
          const timer = setTimeout(() => {
            off();
            reject(new Error(`Sem resposta ao comando ${packet[0]}`));
          }, RESPONSE_TIMEOUT_MS);
          const off = this.conn.onPacket((p) => {
            if (p[0] !== responseCmd) return;
            try {
              const r = parse(p);
              if (r === null) return;
              clearTimeout(timer);
              off();
              resolve(r);
            } catch (e) {
              clearTimeout(timer);
              off();
              reject(e);
            }
          });
          this.conn.write(packet).catch((e) => {
            clearTimeout(timer);
            off();
            reject(e);
          });
        }),
    );
  }

  private send(packet: Uint8Array): Promise<void> {
    return this.exclusive(() => this.conn.write(packet));
  }

  // ---------- Comandos simples ----------

  battery(): Promise<{ level: number; charging: boolean }> {
    return this.request(batteryPacket(), CMD_BATTERY, (p) => {
      const b = parseBattery(p);
      return { level: b.batteryLevel, charging: b.charging };
    });
  }

  setTime(now = new Date()): Promise<void> {
    return this.send(setTimePacket(now));
  }

  blink(): Promise<void> {
    return this.send(blinkPacket());
  }

  reboot(): Promise<void> {
    return this.send(rebootPacket());
  }

  getHrLogSettings(): Promise<HeartRateLogSettings> {
    return this.request(readHeartRateLogSettingsPacket(), CMD_HEART_RATE_LOG_SETTINGS, (p) => parseHeartRateLogSettings(p));
  }

  setHrLogSettings(settings: HeartRateLogSettings): Promise<void> {
    return this.send(hrLogSettingsPacket(settings));
  }

  // ---------- Históricos ----------

  /** Log diário de FC: {ts (ms), bpm}. */
  async heartRateLog(day: Date): Promise<Array<{ ts: number; bpm: number }>> {
    const parser = new HeartRateLogParser(new Date());
    const log = await this.request(readHeartRatePacket(day), CMD_READ_HEART_RATE, (p) => parser.parse(p));
    if (log === 'NO_DATA') return [];
    return heartRatesWithTimes(log.heartRates, log.timestamp)
      .filter((s) => s.bpm > 0)
      .map((s) => ({ ts: Date.parse(s.ts), bpm: s.bpm }));
  }

  /** Atividade por intervalo de 15 min. */
  async steps(dayOffset = 0): Promise<Array<{ ts: number; steps: number; calories: number; distanceM: number }>> {
    const parser = new SportDetailParser();
    const details = await this.request(readStepsPacket(dayOffset), CMD_GET_STEP_SOMEDAY, (p) => parser.parse(p));
    if (details === 'NO_DATA') return [];
    return details.map((d) => ({
      ts: Date.parse(sportDetailTimestamp(d)),
      steps: d.steps,
      calories: d.calories,
      distanceM: d.distance,
    }));
  }

  /** HRV do dia (indicador do firmware, tendência relativa; não é RMSSD clínico). */
  async hrvLog(day: Date): Promise<Array<{ ts: number; hrv: number }>> {
    const parser = new HrvLogParser(day);
    const log = await this.request(readHrvPacket(0), CMD_READ_HRV, (p) => parser.parse(p));
    if (log === 'NO_DATA') return [];
    return hrvWithTimes(log).map((s) => ({ ts: Date.parse(s.ts), hrv: s.hrvMs }));
  }

  private bigData(dataId: number): Promise<Uint8Array> {
    return this.exclusive(
      () =>
        new Promise<Uint8Array>((resolve, reject) => {
          const reassembler = new BigDataReassembler();
          const timer = setTimeout(() => {
            off();
            reject(new Error('Sem resposta no canal Big Data'));
          }, BIG_DATA_TIMEOUT_MS);
          const off = this.conn.onBigData((chunk) => {
            const msg = reassembler.push(chunk);
            if (!msg) return;
            if (msg.dataId !== dataId) {
              reassembler.reset();
              return;
            }
            clearTimeout(timer);
            off();
            resolve(msg.payload);
          });
          this.conn.writeBigData(bigDataRequestPacket(dataId)).catch((e) => {
            clearTimeout(timer);
            off();
            reject(e);
          });
        }),
    );
  }

  /** Noites de sono com fases (todas as noites guardadas no anel). */
  async sleep(): Promise<SleepNight[]> {
    const payload = await this.bigData(BIG_DATA_SLEEP_ID);
    const log = parseSleepPayload(payload);
    return log === NO_SLEEP_DATA ? [] : log.nights;
  }

  /** Histórico horário de SpO₂ (mín/máx por hora). */
  async spo2History(): Promise<Spo2Sample[]> {
    const payload = await this.bigData(BIG_DATA_SPO2_ID);
    const log = parseSpo2Payload(payload);
    return log === NO_SPO2_DATA ? [] : log.samples;
  }

  // ---------- Medições ao vivo ----------

  /**
   * Inicia uma medição ao vivo. Para FC, o valor vem do comando 30 (BPM calculado
   * pelo anel), consultado a cada segundo; o comando 105 liga o sensor.
   * Temperatura é experimental: valor = bruto/10 + 20 °C (PulseLoop, Ring 2 Pro).
   */
  async startLive(kind: LiveKind, onValue: (value: number, tMs: number) => void): Promise<void> {
    await this.stopLive();
    const code = kind === 'hr' ? RealTimeReading.HEART_RATE : kind === 'spo2' ? RealTimeReading.SPO2 : REALTIME_TEMPERATURE;

    this.liveOff = this.conn.onPacket((p, t) => {
      if (kind === 'hr' && p[0] === CMD_REAL_TIME_HR) {
        const bpm = parseRealtimeHr(p).bpm;
        if (bpm > 0) onValue(bpm, t);
        return;
      }
      if (p[0] !== CMD_START_REAL_TIME || p[1] !== code) return;
      if (kind === 'temperature') {
        if (p[2] === 0 && p[3] > 0) onValue(p[3] / 10 + 20, t);
        return;
      }
      const r = parseRealTimeReading(p);
      // Para FC, o byte do 105 não é BPM confiável em vários firmwares; usamos o comando 30.
      if (r.ok && kind === 'spo2' && r.value > 0) onValue(r.value, t);
    });

    if (kind === 'temperature') {
      await this.send(makePacket(CMD_START_REAL_TIME, new Uint8Array([REALTIME_TEMPERATURE, 0x25])));
    } else {
      await this.send(getStartPacket(code as RealTimeReading));
      // Mantém o fluxo ativo.
      this.liveTimers.push(setInterval(() => {
        if (this.conn.isConnected()) void this.send(getContinuePacket(code as RealTimeReading)).catch(() => undefined);
      }, 10000));
    }
    if (kind === 'hr') {
      this.liveTimers.push(setInterval(() => {
        if (this.conn.isConnected()) void this.send(realtimeHrPacket()).catch(() => undefined);
      }, 1000));
    }
    this.liveKind = kind;
  }

  async stopLive(): Promise<void> {
    for (const t of this.liveTimers) clearInterval(t);
    this.liveTimers = [];
    this.liveOff?.();
    this.liveOff = null;
    const kind = this.liveKind;
    this.liveKind = null;
    if (!kind || !this.conn.isConnected()) return;
    if (kind === 'temperature') {
      await this.send(makePacket(CMD_STOP_REAL_TIME, new Uint8Array([REALTIME_TEMPERATURE, 0, 0]))).catch(() => undefined);
    } else {
      await this.send(getStopPacket(kind === 'hr' ? RealTimeReading.HEART_RATE : RealTimeReading.SPO2)).catch(() => undefined);
    }
  }

  getLiveKind(): LiveKind | null {
    return this.liveKind;
  }

  // ---------- Modo bruto (0xA1) ----------

  /** Liga o fluxo de sinais brutos (PPG, canal SpO₂, acelerômetro). Comando do colmi_r02_client/atc1441. */
  async startRaw(): Promise<void> {
    await this.send(makePacket(0xa1, new Uint8Array([0x04, 0x04])));
    this.rawOn = true;
  }

  async stopRaw(): Promise<void> {
    this.rawOn = false;
    if (this.conn.isConnected()) await this.send(makePacket(0xa1, new Uint8Array([0x02]))).catch(() => undefined);
  }

  isRawOn(): boolean {
    return this.rawOn;
  }

  /** Após reconexão, o anel volta sem medições ativas. */
  resetAfterReconnect(): void {
    for (const t of this.liveTimers) clearInterval(t);
    this.liveTimers = [];
    this.liveOff?.();
    this.liveOff = null;
    this.liveKind = null;
    this.rawOn = false;
  }
}
