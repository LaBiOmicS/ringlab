/**
 * Gerenciador de anéis conectados (um ou vários) e do estado ao vivo.
 * Fora do React; a interface assina com useSyncExternalStore (ver hooks.ts).
 */

import {
  ConnectionError,
  RingConnection,
  requestRingDevice,
  type ConnectionState,
  type DeviceInfo,
} from '../ble/connection';
import { RingApi, type LiveKind } from '../ring/ring-api';
import { parseRawPacket } from '../raw-signals';
import { TimeSeriesBuffer } from './buffer';
import { getSimulatedRing, isSimulated } from '../ble/simulator';
import { get, type AccelCalibrationRecord, type SessionSample } from '../store/db';

/** Capacidade dos buffers: 5 min a até 100 Hz. */
const RAW_CAPACITY = 30000;
/** Medições ao vivo: 1 h a 1 Hz. */
const LIVE_CAPACITY = 3600;

export interface LiveValue { value: number; tMs: number }

export interface DeviceEntry {
  id: string;
  conn: RingConnection;
  api: RingApi;
  info: DeviceInfo;
  state: ConnectionState;
  battery: { level: number; charging: boolean; tMs: number } | null;
  live: Partial<Record<LiveKind, LiveValue>>;
  liveKind: LiveKind | null;
  rawOn: boolean;
  calibration: AccelCalibrationRecord | null;
  buffers: {
    ppg: TimeSeriesBuffer;
    spo2raw: TimeSeriesBuffer;
    accel: TimeSeriesBuffer;
    hr: TimeSeriesBuffer;
    spo2: TimeSeriesBuffer;
    temperature: TimeSeriesBuffer;
  };
  /** Pacotes do modo bruto com formato desconhecido (amostra para diagnóstico). */
  unknownRaw: string[];
  /** Anel simulado: dados sintéticos */
  simulated: boolean;
}

type SampleListener = (s: SessionSample) => void;

export class DeviceManager {
  private devices = new Map<string, DeviceEntry>();
  private activeId: string | null = null;
  private listeners = new Set<() => void>();
  private sampleListeners = new Set<SampleListener>();
  private version = 0;

  // ---- assinatura (useSyncExternalStore) ----
  subscribe = (fn: () => void): (() => void) => {
    this.listeners.add(fn);
    return () => { this.listeners.delete(fn); };
  };
  getVersion = (): number => this.version;
  private emit(): void {
    this.version++;
    for (const l of this.listeners) l();
  }

  /** Amostras de todos os aparelhos, para gravação de sessões. */
  onSample(fn: SampleListener): () => void {
    this.sampleListeners.add(fn);
    return () => { this.sampleListeners.delete(fn); };
  }
  private sample(s: SessionSample): void {
    for (const l of this.sampleListeners) l(s);
  }

  list(): DeviceEntry[] {
    return Array.from(this.devices.values());
  }
  active(): DeviceEntry | null {
    return (this.activeId && this.devices.get(this.activeId)) || this.list()[0] || null;
  }
  get(id: string): DeviceEntry | undefined {
    return this.devices.get(id);
  }
  setActive(id: string): void {
    this.activeId = id;
    this.emit();
  }

  /** Abre o seletor e conecta mais um anel. Precisa de clique do usuário. */
  async connect(opts: { showAllDevices?: boolean } = {}): Promise<DeviceEntry> {
    return this.connectDevice(await requestRingDevice(opts));
  }

  /** Conecta o anel simulado (dados sintéticos, para demonstração). */
  async connectSimulator(): Promise<DeviceEntry> {
    return this.connectDevice(getSimulatedRing() as unknown as BluetoothDevice);
  }

  async connectDevice(device: BluetoothDevice): Promise<DeviceEntry> {
    const existing = this.devices.get(device.id);
    if (existing) {
      if (!existing.conn.isConnected()) await existing.conn.reconnect();
      this.activeId = existing.id;
      this.emit();
      return existing;
    }
    const conn = new RingConnection(device);
    const info = await conn.open();
    const api = new RingApi(conn);
    const entry: DeviceEntry = {
      id: device.id,
      conn,
      api,
      info,
      state: conn.getState(),
      battery: null,
      live: {},
      liveKind: null,
      rawOn: false,
      calibration: null,
      buffers: {
        ppg: new TimeSeriesBuffer(RAW_CAPACITY, 1),
        spo2raw: new TimeSeriesBuffer(RAW_CAPACITY, 1),
        accel: new TimeSeriesBuffer(RAW_CAPACITY, 3),
        hr: new TimeSeriesBuffer(LIVE_CAPACITY, 1),
        spo2: new TimeSeriesBuffer(LIVE_CAPACITY, 1),
        temperature: new TimeSeriesBuffer(LIVE_CAPACITY, 1),
      },
      unknownRaw: [],
      simulated: isSimulated(device.id),
    };
    this.wire(entry);
    this.devices.set(entry.id, entry);
    this.activeId = entry.id;
    this.emit();

    // Ao conectar: acerta o relógio, lê bateria e calibração salva. Falhas não impedem o uso.
    void api.setTime().catch(() => undefined);
    void this.refreshBattery(entry.id);
    void get<AccelCalibrationRecord>('calibrations', entry.id).then((c) => {
      entry.calibration = c ?? null;
      this.emit();
    }).catch(() => undefined);
    return entry;
  }

  private wire(entry: DeviceEntry): void {
    entry.conn.onStateChange((s) => {
      const wasConnected = entry.state === 'connected';
      entry.state = s;
      if (s === 'connected') {
        entry.info = entry.conn.getInfo() ?? entry.info;
        if (!wasConnected) {
          entry.api.resetAfterReconnect();
          entry.liveKind = null;
          entry.rawOn = false;
          void entry.api.setTime().catch(() => undefined);
        }
      }
      this.emit();
    });

    entry.conn.onPacket((p, t) => {
      if (p[0] !== 0xa1) return;
      const s = parseRawPacket(p, t);
      if (!s) {
        if (entry.unknownRaw.length < 20) entry.unknownRaw.push(Array.from(p, (b) => b.toString(16).padStart(2, '0')).join(''));
        return;
      }
      if (s.channel === 'ppg') {
        entry.buffers.ppg.push(t, [s.values.value]);
        this.sample({ device: entry.id, tMs: t, channel: 'ppg', v: [s.values.value] });
      } else if (s.channel === 'spo2') {
        entry.buffers.spo2raw.push(t, [s.values.value]);
        this.sample({ device: entry.id, tMs: t, channel: 'spo2raw', v: [s.values.value] });
      } else {
        const xyz = [s.values.x, s.values.y, s.values.z];
        entry.buffers.accel.push(t, xyz);
        this.sample({ device: entry.id, tMs: t, channel: 'accel', v: xyz });
      }
    });
  }

  async disconnect(id: string): Promise<void> {
    const e = this.devices.get(id);
    if (!e) return;
    await e.api.stopLive().catch(() => undefined);
    await e.api.stopRaw().catch(() => undefined);
    await e.conn.disconnect();
    this.devices.delete(id);
    if (this.activeId === id) this.activeId = this.list()[0]?.id ?? null;
    this.emit();
  }

  async reconnect(id: string): Promise<boolean> {
    const e = this.devices.get(id);
    return e ? e.conn.reconnect() : false;
  }

  async refreshBattery(id: string): Promise<void> {
    const e = this.devices.get(id);
    if (!e) return;
    try {
      const b = await e.api.battery();
      e.battery = { ...b, tMs: Date.now() };
      this.emit();
    } catch {
      // ignora: a interface mostra o último valor conhecido
    }
  }

  async startLive(id: string, kind: LiveKind): Promise<void> {
    const e = this.devices.get(id);
    if (!e) return;
    await e.api.startLive(kind, (value, t) => {
      e.live[kind] = { value, tMs: t };
      e.buffers[kind].push(t, [value]);
      this.sample({ device: e.id, tMs: t, channel: kind, v: [value] });
      this.emit();
    });
    e.liveKind = kind;
    this.emit();
  }

  async stopLive(id: string): Promise<void> {
    const e = this.devices.get(id);
    if (!e) return;
    await e.api.stopLive();
    e.liveKind = null;
    this.emit();
  }

  async startRaw(id: string): Promise<void> {
    const e = this.devices.get(id);
    if (!e) return;
    await e.api.startRaw();
    e.rawOn = true;
    this.emit();
  }

  async stopRaw(id: string): Promise<void> {
    const e = this.devices.get(id);
    if (!e) return;
    await e.api.stopRaw();
    e.rawOn = false;
    this.emit();
  }

  setCalibration(id: string, cal: AccelCalibrationRecord | null): void {
    const e = this.devices.get(id);
    if (!e) return;
    e.calibration = cal;
    this.emit();
  }

  /** Força re-renderização (ex.: após sincronizar). */
  touch(): void {
    this.emit();
  }
}

export const manager = new DeviceManager();
export { ConnectionError };
