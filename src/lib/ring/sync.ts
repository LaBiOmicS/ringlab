/**
 * Sincronização do histórico guardado no anel para o IndexedDB.
 * Cada item é independente: uma falha (ex.: HRV indisponível no firmware) não interrompe o resto.
 */

import type { RingApi, SleepNight, Spo2Sample } from './ring-api';
import { putMany, put, type SleepRecord, type Spo2Point } from '../store/db';

export interface SyncItemResult {
  item: 'time' | 'battery' | 'hr' | 'steps' | 'hrv' | 'sleep' | 'spo2';
  ok: boolean;
  count: number;
  error?: string;
  /** Código estável para a interface traduzir */
  errorCode?: 'no-big-data' | 'failed';
}

export interface SyncResult {
  startedAt: number;
  finishedAt: number;
  battery: { level: number; charging: boolean } | null;
  items: SyncItemResult[];
}

const DAY_MS = 86400000;

/**
 * Meia-noite UTC de `daysAgo` dias atrás. O relógio do anel é acertado em UTC
 * (setTimePacket do openring), então os registros diários são dias UTC.
 */
function utcMidnight(daysAgo: number, now = new Date()): number {
  return Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate()) - daysAgo * DAY_MS;
}

function isoDate(ts: number): string {
  return new Date(ts).toISOString().slice(0, 10);
}

/** Converte uma noite do anel (minutos com sinal relativos à meia-noite UTC do dia; negativo = antes) em instantes absolutos. */
export function sleepNightToRecord(device: string, night: SleepNight, now = new Date()): SleepRecord {
  const midnight = utcMidnight(night.daysAgo, now);
  return {
    device,
    date: isoDate(midnight),
    startTs: midnight + night.sleepStartMin * 60000,
    endTs: midnight + night.sleepEndMin * 60000,
    stages: night.stages.map((s) => ({ stage: s.stage, durationMin: s.durationMin })),
  };
}

export function spo2SampleToPoint(device: string, s: Spo2Sample, now = new Date()): Spo2Point {
  return { device, ts: utcMidnight(s.daysAgo, now) + s.slot * 3600000, min: s.spo2Min, max: s.spo2Max };
}

export async function syncRing(
  api: RingApi,
  device: string,
  opts: { days?: number; onProgress?: (label: SyncItemResult['item'], done: number, total: number) => void } = {},
): Promise<SyncResult> {
  const days = opts.days ?? 7;
  const startedAt = Date.now();
  const items: SyncItemResult[] = [];
  let battery: SyncResult['battery'] = null;
  const total = 2 + days * 3 + 2;
  let step = 0;
  const tick = (label: SyncItemResult['item']) => opts.onProgress?.(label, ++step, total);

  const attempt = async (item: SyncItemResult['item'], fn: () => Promise<number>) => {
    try {
      const count = await fn();
      const prev = items.find((i) => i.item === item);
      if (prev) prev.count += count;
      else items.push({ item, ok: true, count });
    } catch (e) {
      const prev = items.find((i) => i.item === item);
      const msg = e instanceof Error ? e.message : String(e);
      if (prev) { prev.ok = false; prev.error = msg; prev.errorCode = 'failed'; } else items.push({ item, ok: false, count: 0, error: msg, errorCode: 'failed' });
    }
  };

  await attempt('time', async () => { await api.setTime(new Date()); return 1; });
  tick('time');
  await attempt('battery', async () => { battery = await api.battery(); return 1; });
  tick('battery');

  for (let d = 0; d < days; d++) {
    const day = new Date(utcMidnight(d));
    await attempt('hr', async () =>
      putMany('hr', (await api.heartRateLog(day)).map((p) => ({ device, ...p }))));
    tick('hr');
    await attempt('steps', async () =>
      putMany('steps', (await api.steps(d)).map((p) => ({ device, ...p }))));
    tick('steps');
    await attempt('hrv', async () =>
      putMany('hrv', (await api.hrvLog(day)).map((p) => ({ device, ...p }))));
    tick('hrv');
  }

  if (api.conn.getInfo()?.hasBigData) {
    await attempt('sleep', async () =>
      putMany('sleep', (await api.sleep()).map((n) => sleepNightToRecord(device, n))));
    tick('sleep');
    await attempt('spo2', async () =>
      putMany('spo2', (await api.spo2History()).map((s) => spo2SampleToPoint(device, s))));
    tick('spo2');
  } else {
    items.push({ item: 'sleep', ok: false, count: 0, error: 'Canal Big Data indisponível', errorCode: 'no-big-data' });
    items.push({ item: 'spo2', ok: false, count: 0, error: 'Canal Big Data indisponível', errorCode: 'no-big-data' });
  }

  const result: SyncResult = { startedAt, finishedAt: Date.now(), battery, items };
  await put('settings', result, `lastSync:${device}`);
  return result;
}

export { DAY_MS, utcMidnight, isoDate };
