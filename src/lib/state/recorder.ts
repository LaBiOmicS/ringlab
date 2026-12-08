/**
 * Gravação de sessões de pesquisa: amostras de um ou mais anéis, marcadores de evento,
 * respostas EMA e etapas de protocolo. Grava em blocos no IndexedDB durante a coleta,
 * para não perder dados se a aba fechar.
 */

import { manager, type DeviceManager } from './devices';
import {
  put,
  saveSessionChunk,
  type SessionMeta,
  type SessionSample,
} from '../store/db';

const FLUSH_MS = 2000;

export interface ProtocolStage { key: string; durationS: number | null }
export interface ProtocolTemplate { id: string; stages: ProtocolStage[] }

/** Protocolos guiados. Os nomes são chaves de tradução (protocol.<id> / stage.<key>). */
export const PROTOCOLS: ProtocolTemplate[] = [
  { id: 'free', stages: [] },
  { id: 'rest5', stages: [{ key: 'rest', durationS: 300 }] },
  { id: 'paced', stages: [{ key: 'rest', durationS: 120 }, { key: 'paced6', durationS: 180 }, { key: 'recovery', durationS: 120 }] },
  { id: 'orthostatic', stages: [{ key: 'supine', durationS: 300 }, { key: 'standing', durationS: 300 }] },
  { id: 'exercise', stages: [{ key: 'rest', durationS: 180 }, { key: 'exercise', durationS: 300 }, { key: 'recovery', durationS: 300 }] },
];

export class SessionRecorder {
  private meta: SessionMeta | null = null;
  private pending: SessionSample[] = [];
  private chunk = 0;
  private timer: ReturnType<typeof setInterval> | null = null;
  private off: (() => void) | null = null;
  private listeners = new Set<() => void>();
  private version = 0;
  private devices = new Set<string>();

  constructor(private readonly mgr: DeviceManager) {}

  subscribe = (fn: () => void) => {
    this.listeners.add(fn);
    return () => { this.listeners.delete(fn); };
  };
  getVersion = () => this.version;
  private emit() {
    this.version++;
    for (const l of this.listeners) l();
  }

  current(): SessionMeta | null {
    return this.meta;
  }

  isRecording(): boolean {
    return this.meta !== null && this.meta.endedAt === null;
  }

  async start(opts: { participant: string; protocol: string; notes: string; deviceIds: string[] }): Promise<SessionMeta> {
    if (this.isRecording()) throw new Error('Já existe uma sessão em gravação');
    const devices = opts.deviceIds
      .map((id) => this.mgr.get(id))
      .filter((d): d is NonNullable<typeof d> => !!d);
    if (devices.length === 0) throw new Error('Nenhum anel selecionado');
    this.devices = new Set(devices.map((d) => d.id));
    this.meta = {
      id: crypto.randomUUID(),
      participant: opts.participant.trim(),
      protocol: opts.protocol,
      notes: opts.notes,
      startedAt: Date.now(),
      endedAt: null,
      devices: devices.map((d) => ({ id: d.id, name: d.info.name, model: d.info.model?.id ?? null, firmware: d.info.firmware })),
      markers: [],
      ema: [],
      stages: [],
      sampleCount: 0,
      appVersion: __APP_VERSION__,
    };
    this.pending = [];
    this.chunk = 0;
    this.off = this.mgr.onSample((s) => {
      if (!this.meta || !this.devices.has(s.device)) return;
      this.pending.push(s);
      this.meta.sampleCount++;
    });
    this.timer = setInterval(() => { void this.flush(); }, FLUSH_MS);
    await put('sessions', this.meta);
    this.emit();
    return this.meta;
  }

  private async flush(): Promise<void> {
    if (!this.meta || this.pending.length === 0) return;
    const batch = this.pending;
    this.pending = [];
    await saveSessionChunk(this.meta.id, this.chunk++, batch);
    await put('sessions', this.meta);
    this.emit();
  }

  mark(label: string, key?: string): void {
    if (!this.meta) return;
    this.meta.markers.push({ tMs: performance.timeOrigin + performance.now(), label, key });
    this.emit();
  }

  answerEma(question: string, answer: number | string): void {
    if (!this.meta) return;
    this.meta.ema.push({ tMs: performance.timeOrigin + performance.now(), question, answer });
    this.emit();
  }

  /** Inicia uma etapa do protocolo (fecha a anterior). */
  startStage(name: string): void {
    if (!this.meta) return;
    const now = performance.timeOrigin + performance.now();
    const last = this.meta.stages[this.meta.stages.length - 1];
    if (last && last.endMs === null) last.endMs = now;
    this.meta.stages.push({ name, startMs: now, endMs: null });
    this.emit();
  }

  async stop(): Promise<SessionMeta | null> {
    if (!this.meta) return null;
    if (this.timer) clearInterval(this.timer);
    this.timer = null;
    this.off?.();
    this.off = null;
    const now = performance.timeOrigin + performance.now();
    const last = this.meta.stages[this.meta.stages.length - 1];
    if (last && last.endMs === null) last.endMs = now;
    this.meta.endedAt = Date.now();
    await this.flush();
    await put('sessions', this.meta);
    const done = this.meta;
    this.meta = null;
    this.emit();
    return done;
  }
}

export const recorder = new SessionRecorder(manager);
