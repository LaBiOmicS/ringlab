/**
 * Anel simulado: imita um aparelho Web Bluetooth que fala o protocolo QRing.
 * Serve para demonstração sem anel e para testes de ponta a ponta.
 * TODOS os dados gerados são sintéticos; a interface marca o aparelho como "SIMULADO".
 */

import { makePacket } from '../../vendor/openring/protocol/packet';
import { UUID } from './connection';

export const SIMULATOR_NAME = 'R10_SIM';

type Listener = (e: Event) => void;

class FakeCharacteristic {
  value: DataView | null = null;
  properties = { writeWithoutResponse: false } as BluetoothCharacteristicProperties;
  private listeners = new Set<Listener>();
  constructor(readonly uuid: string, private readonly onWriteFn?: (bytes: Uint8Array) => void, private readonly readFn?: () => Uint8Array) {}
  addEventListener(_type: string, fn: Listener) { this.listeners.add(fn); }
  removeEventListener(_type: string, fn: Listener) { this.listeners.delete(fn); }
  async startNotifications() { return this; }
  async stopNotifications() { return this; }
  async writeValue(buf: BufferSource) {
    const bytes = new Uint8Array(buf instanceof ArrayBuffer ? buf : (buf as ArrayBufferView).buffer.slice(0));
    queueMicrotask(() => this.onWriteFn?.(bytes));
  }
  async writeValueWithoutResponse(buf: BufferSource) { return this.writeValue(buf); }
  async readValue() {
    const b = this.readFn?.() ?? new Uint8Array();
    return new DataView(b.buffer);
  }
  notify(bytes: Uint8Array) {
    this.value = new DataView(bytes.buffer.slice(0));
    const ev = { target: this } as unknown as Event;
    for (const l of this.listeners) l(ev);
  }
}

/** Gerador determinístico simples (para dados reprodutíveis). */
function rng(seed: number) {
  let s = seed >>> 0;
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 4294967296;
  };
}

function bcd(n: number) {
  return ((Math.floor(n / 10) << 4) | (n % 10)) & 0xff;
}

export class SimulatedRing {
  readonly id = 'simulated-ring';
  readonly name = SIMULATOR_NAME;
  private connected = false;
  private listeners = new Set<Listener>();
  private cmdNotify = new FakeCharacteristic(UUID.commandNotify);
  private cmdWrite = new FakeCharacteristic(UUID.commandWrite, (b) => this.onCommand(b));
  private timers: ReturnType<typeof setInterval>[] = [];
  private rawTimer: ReturnType<typeof setInterval> | null = null;
  private liveTimer: ReturnType<typeof setInterval> | null = null;
  private hrSettings = { enabled: true, interval: 5 };
  private battery = 78;
  private rand = rng(42);
  private phase = 0;
  private breath = 0;
  private hr = 66;
  private nextBeatS = 0;

  get gatt() {
    // Objeto no formato de BluetoothRemoteGATTServer que a conexão usa
    const self = this;
    const server = {
      get connected() { return self.connected; },
      device: this,
      async connect() {
        await new Promise((r) => setTimeout(r, 150));
        self.connected = true;
        return server;
      },
      disconnect() { self.disconnect(); },
      async getPrimaryService(uuid: string) {
        if (!self.connected) throw new DOMException('Desconectado', 'NetworkError');
        if (uuid === UUID.command) {
          return {
            uuid,
            async getCharacteristic(c: string) {
              if (c === UUID.commandWrite) return self.cmdWrite;
              if (c === UUID.commandNotify) return self.cmdNotify;
              throw new DOMException('Característica ausente', 'NotFoundError');
            },
          };
        }
        if (uuid === UUID.deviceInfo) {
          const enc = new TextEncoder();
          return {
            uuid,
            async getCharacteristic(c: string) {
              if (c === UUID.firmware) return new FakeCharacteristic(c, undefined, () => enc.encode('SIM_1.0.0'));
              if (c === UUID.hardware) return new FakeCharacteristic(c, undefined, () => enc.encode('SIMULATOR'));
              throw new DOMException('Característica ausente', 'NotFoundError');
            },
          };
        }
        throw new DOMException('Serviço ausente', 'NotFoundError');
      },
    };
    return server as unknown as BluetoothRemoteGATTServer;
  }

  addEventListener(_t: string, fn: Listener) { this.listeners.add(fn); }
  removeEventListener(_t: string, fn: Listener) { this.listeners.delete(fn); }

  /** Simula queda de link (para testar a reconexão). */
  dropLink() {
    this.disconnect();
  }

  private disconnect() {
    if (!this.connected) return;
    this.connected = false;
    this.stopRaw();
    this.stopLive();
    for (const t of this.timers) clearInterval(t);
    this.timers = [];
    for (const l of this.listeners) l({ target: this } as unknown as Event);
  }

  private send(cmd: number, data: number[] = []) {
    if (!this.connected) return;
    this.cmdNotify.notify(makePacket(cmd, new Uint8Array(data)));
  }

  private onCommand(p: Uint8Array) {
    const cmd = p[0];
    switch (cmd) {
      case 0x03: return this.send(3, [this.battery, 0]);
      case 0x01: return this.send(1);
      case 0x10: return this.send(0x10);
      case 0x08: return this.disconnect();
      case 22:
        if (p[1] === 2) this.hrSettings = { enabled: p[2] === 1, interval: p[3] || 5 };
        return this.send(22, [p[1], this.hrSettings.enabled ? 1 : 2, this.hrSettings.interval]);
      case 21: return this.sendHrLog(p);
      case 67: return this.sendSteps(p[1]);
      case 57: return this.send(57, [255]);
      case 30: return this.send(30, [Math.round(this.hr)]);
      case 105: return this.startLive(p[1]);
      case 106: return this.stopLive();
      case 0xa1:
        if (p[1] === 0x04) this.startRaw();
        else this.stopRaw();
        return;
      default:
        return;
    }
  }

  /** Log diário de FC: 288 amostras de 5 min com ciclo circadiano. */
  private sendHrLog(p: Uint8Array) {
    const epoch = (p[1] | (p[2] << 8) | (p[3] << 16) | (p[4] << 24)) >>> 0;
    const day = new Date(epoch * 1000);
    const midnight = Date.UTC(day.getUTCFullYear(), day.getUTCMonth(), day.getUTCDate());
    const r = rng(midnight / 86400000);
    const samples: number[] = [];
    const nowSlot = Math.floor((Date.now() - midnight) / 300000);
    for (let i = 0; i < 288; i++) {
      const hour = i / 12;
      const base = 58 + 14 * Math.max(0, Math.sin(((hour - 7) / 24) * 2 * Math.PI)) + (hour > 17 && hour < 18 ? 35 : 0);
      const v = i >= nowSlot ? 0 : Math.round(base + (r() - 0.5) * 8);
      samples.push(i % this.hrSettings.interval === 0 || this.hrSettings.interval <= 5 ? v : 0);
    }
    const size = 24;
    this.send(21, [0, size, 5]);
    const e = Math.floor(midnight / 1000);
    this.send(21, [1, e & 0xff, (e >>> 8) & 0xff, (e >>> 16) & 0xff, (e >>> 24) & 0xff, ...samples.slice(0, 9)]);
    for (let k = 2; k < size; k++) {
      const start = 9 + (k - 2) * 13;
      const chunk = samples.slice(start, start + 13);
      while (chunk.length < 13) chunk.push(0);
      this.send(21, [k, ...chunk]);
    }
  }

  /** Passos por intervalo de 15 min, das 7h às 22h. */
  private sendSteps(dayOffset: number) {
    const now = new Date();
    const d = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate()) - dayOffset * 86400000);
    const r = rng(d.getTime() / 86400000 + 7);
    const lastSlot = dayOffset === 0 ? Math.floor((now.getUTCHours() * 60 + now.getUTCMinutes()) / 15) : 95;
    const slots: number[] = [];
    for (let s = 28; s <= Math.min(88, lastSlot); s++) slots.push(s);
    if (slots.length === 0) return this.send(67, [255]);
    this.send(67, [240, 0, 1]);
    slots.forEach((s, i) => {
      const walk = (s >= 32 && s <= 34) || (s >= 70 && s <= 73) ? 900 : 0;
      const steps = Math.round(walk + r() * 220);
      const cal = Math.round(steps * 0.004 * 10);
      const dist = Math.round(steps * 0.72);
      this.send(67, [
        bcd(d.getUTCFullYear() % 100), bcd(d.getUTCMonth() + 1), bcd(d.getUTCDate()),
        s, i, slots.length, cal & 0xff, cal >> 8, steps & 0xff, steps >> 8, dist & 0xff, dist >> 8,
      ]);
    });
  }

  private startLive(kind: number) {
    this.stopLive();
    this.liveTimer = setInterval(() => {
      if (kind === 1) this.send(105, [1, 0, Math.round(this.hr)]);
      else if (kind === 3) this.send(105, [3, 0, Math.round(96 + this.rand() * 3)]);
      else if (kind === 0x0b) this.send(105, [0x0b, 0, Math.round((34.8 + this.rand() * 0.4 - 20) * 10)]);
    }, 1000);
  }

  private stopLive() {
    if (this.liveTimer) clearInterval(this.liveTimer);
    this.liveTimer = null;
  }

  /**
   * Fluxo bruto a 25 Hz: PPG com batimentos (IBI variável, modulação respiratória a 0,25 Hz),
   * acelerômetro em repouso com a gravidade no eixo Z (512 contagens/g) e canal SpO₂ a 1 Hz.
   * Inclui ~2% de amostras perdidas e jitter de chegada, como num link BLE real.
   */
  private startRaw() {
    this.stopRaw();
    const fs = 25;
    let n = 0;
    this.rawTimer = setInterval(() => {
      n++;
      const tS = n / fs;
      this.breath = 2 * Math.PI * 0.25 * tS;
      this.hr = 66 + 4 * Math.sin(this.breath) + Math.sin(tS / 20) * 3;
      if (tS >= this.nextBeatS) {
        this.phase = 0;
        this.nextBeatS = tS + 60 / this.hr + (this.rand() - 0.5) * 0.04;
      }
      this.phase += 1 / fs;
      const ph = this.phase;
      // Pulso: subida sistólica rápida + entalhe dicrótico
      const pulse = Math.exp(-((ph - 0.12) ** 2) / 0.003) + 0.35 * Math.exp(-((ph - 0.38) ** 2) / 0.006);
      const amp = 1 + 0.15 * Math.sin(this.breath);
      const ppg = Math.round(9000 - 1600 * pulse * amp + 300 * Math.sin(this.breath) + (this.rand() - 0.5) * 60);
      if (this.rand() < 0.02) return; // amostra perdida
      setTimeout(() => {
        this.send(0xa1, [0x02, (ppg >> 8) & 0xff, ppg & 0xff, 0x28, 0x00, 0x20, 0x00, 0x00, 0x10]);
        const g = 512;
        const ax = Math.round(20 + (this.rand() - 0.5) * 6);
        const ay = Math.round(-15 + (this.rand() - 0.5) * 6);
        const az = Math.round(g + 8 + (this.rand() - 0.5) * 6);
        const enc = (v: number) => { const u = v & 0xfff; return [(u >> 4) & 0xff, u & 0x0f]; };
        const [xh, xl] = enc(ax); const [yh, yl] = enc(ay); const [zh, zl] = enc(az);
        this.send(0xa1, [0x03, yh, yl, zh, zl, xh, xl, 0, 0]);
        if (n % fs === 0) {
          const s = 9800 + Math.round(this.rand() * 200);
          this.send(0xa1, [0x01, (s >> 8) & 0xff, s & 0xff, 0, 98, 0, 95, 0, 3]);
        }
      }, this.rand() * 8);
    }, 1000 / fs);
  }

  private stopRaw() {
    if (this.rawTimer) clearInterval(this.rawTimer);
    this.rawTimer = null;
  }
}

let instance: SimulatedRing | null = null;

export function getSimulatedRing(): SimulatedRing {
  instance ??= new SimulatedRing();
  return instance;
}

export function isSimulated(id: string): boolean {
  return id === 'simulated-ring';
}
