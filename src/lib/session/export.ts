/**
 * Exportação de uma sessão de pesquisa num ZIP:
 *  - session.json        metadados, marcadores, EMA, etapas, calibrações usadas, notas de método
 *  - samples.csv         formato "tidy": uma linha por amostra recebida (instante de chegada)
 *  - events.csv          marcadores, respostas EMA e etapas, com tempo relativo ao início do EDF/WFDB
 *  - <anel>.edf          EDF por anel: PPG e acelerômetro a 25 Hz; FC/SpO₂/temperatura a 1 Hz
 *  - <anel>.hea/.dat     WFDB formato 16 por anel (só canais de 25 Hz, mesma grade)
 *
 * Os sinais do anel chegam com instante de chegada (não de amostragem); para EDF/WFDB
 * eles são reamostrados por interpolação linear numa grade uniforme. Isso é declarado
 * no campo "prefiltering" do EDF e em session.json.
 */

import { sortAndMerge } from '../dsp/resample';
import { toEdf, type EdfSignalInput } from '../export/edf';
import { toWfdb, sanitizeRecordName } from '../export/wfdb';
import { zip, type ZipEntry } from '../files/zip';
import type { AccelCalibrationRecord, SessionMeta, SessionSample } from '../store/db';

export const GRID_FS = 25;

function interpOnGrid(t: number[], v: number[], t0: number, fs: number, n: number): Float64Array {
  const out = new Float64Array(n);
  if (t.length === 0) return out.fill(NaN);
  let j = 0;
  for (let i = 0; i < n; i++) {
    const ti = t0 + (i * 1000) / fs;
    if (ti <= t[0]) { out[i] = v[0]; continue; }
    if (ti >= t[t.length - 1]) { out[i] = v[v.length - 1]; continue; }
    while (j < t.length - 2 && t[j + 1] < ti) j++;
    const a = (ti - t[j]) / (t[j + 1] - t[j]);
    out[i] = v[j] + a * (v[j + 1] - v[j]);
  }
  return out;
}

function fillNaN(x: Float64Array): Float64Array {
  // EDF/WFDB não têm NaN: canais sem dados viram 0 (e são omitidos quando vazios)
  for (let i = 0; i < x.length; i++) if (!Number.isFinite(x[i])) x[i] = 0;
  return x;
}

export interface DeviceSignals {
  device: string;
  name: string;
  t0Ms: number;
  records: number;
  edf: Uint8Array | null;
  wfdb: { hea: string; dat: Uint8Array; recordName: string; datFileName: string } | null;
  channels: string[];
}

export function buildDeviceSignals(
  meta: SessionMeta,
  samples: SessionSample[],
  deviceId: string,
  calibration: AccelCalibrationRecord | null,
): DeviceSignals | null {
  const dev = meta.devices.find((d) => d.id === deviceId);
  const mine = samples.filter((s) => s.device === deviceId);
  const by = (ch: SessionSample['channel']) => mine.filter((s) => s.channel === ch);
  const ppg = by('ppg');
  const acc = by('accel');
  const fast = [...ppg, ...acc];
  const all = mine;
  if (all.length < 2) return null;

  // Grade comum: interseção dos canais rápidos se houver; senão, todo o período
  // Sem spread: sessões longas têm centenas de milhares de amostras
  const span = (xs: SessionSample[]) => {
    if (!xs.length) return null;
    let lo = Infinity;
    let hi = -Infinity;
    for (const s of xs) { if (s.tMs < lo) lo = s.tMs; if (s.tMs > hi) hi = s.tMs; }
    return [lo, hi];
  };
  const spans = [span(ppg), span(acc)].filter((x): x is number[] => !!x);
  let t0: number;
  let t1: number;
  if (spans.length) {
    t0 = Math.max(...spans.map((s) => s[0]));
    t1 = Math.min(...spans.map((s) => s[1]));
  } else {
    [t0, t1] = span(all)!;
  }
  const records = Math.floor((t1 - t0) / 1000);
  if (records < 1) return null;

  const series = (xs: SessionSample[], k: number) => sortAndMerge(xs.map((s) => s.tMs), xs.map((s) => s.v[k]));
  const grid = (xs: SessionSample[], k: number, fs: number) => {
    const { t, v } = series(xs, k);
    return fillNaN(interpOnGrid(t, v, t0, fs, records * fs));
  };

  const pre = `Linear interp. of BLE arrival times to ${GRID_FS} Hz`;
  const edfSignals: EdfSignalInput[] = [];
  const wfdbSignals: Array<{ name: string; units: string; data: Float64Array }> = [];
  const channels: string[] = [];

  if (fast.length && ppg.length >= 2) {
    const d = grid(ppg, 0, GRID_FS);
    edfSignals.push({ label: 'PPG', physicalDimension: 'a.u.', fs: GRID_FS, data: d, prefiltering: pre, transducer: 'Ring optical sensor' });
    wfdbSignals.push({ name: 'PPG', units: 'a.u.', data: d });
    channels.push('PPG');
  }
  if (acc.length >= 2) {
    const axes = ['x', 'y', 'z'] as const;
    axes.forEach((ax, k) => {
      let d = grid(acc, k, GRID_FS);
      let unit = 'counts';
      if (calibration) {
        const off = calibration.offset[ax];
        const g = calibration.countsPerG[ax];
        d = d.map((x) => (x - off) / g);
        unit = 'g';
      }
      const label = `ACC_${ax.toUpperCase()}`;
      edfSignals.push({ label, physicalDimension: unit, fs: GRID_FS, data: d, prefiltering: pre, transducer: 'Ring accelerometer' });
      wfdbSignals.push({ name: label, units: unit, data: d });
      channels.push(label);
    });
  }
  const slow: Array<[SessionSample['channel'], string, string]> = [
    ['hr', 'HR', 'bpm'], ['spo2', 'SpO2', '%'], ['temperature', 'TEMP', 'degC'], ['spo2raw', 'SPO2_OPT', 'a.u.'],
  ];
  for (const [ch, label, unit] of slow) {
    const xs = by(ch);
    if (xs.length < 2) continue;
    edfSignals.push({ label, physicalDimension: unit, fs: 1, data: grid(xs, 0, 1), prefiltering: 'Linear interp. to 1 Hz', transducer: 'Ring firmware' });
    channels.push(label);
  }

  const baseName = sanitizeRecordName(`${(dev?.name || 'ring').replace(/[^A-Za-z0-9]/g, '')}_${meta.id.slice(0, 8)}`);
  const edf = edfSignals.length
    ? toEdf({
        patientId: `${meta.participant || 'X'} X X X`,
        recordingId: `Startdate ${new Date(t0).toISOString().slice(0, 10)} RingLab ${dev?.model ?? 'unknown'} ${meta.protocol}`,
        start: new Date(t0),
        recordDurationS: 1,
        signals: edfSignals,
      })
    : null;
  const wfdb = wfdbSignals.length ? toWfdb({ recordName: baseName, fs: GRID_FS, start: new Date(t0), signals: wfdbSignals }) : null;
  return { device: deviceId, name: baseName, t0Ms: t0, records, edf, wfdb, channels };
}

const csvCell = (s: string) => (/[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s);

export function samplesCsv(meta: SessionMeta, samples: SessionSample[]): string {
  const lines = ['t_ms,iso_time,rel_s,device,channel,v1,v2,v3'];
  const t0 = meta.startedAt;
  for (const s of samples) {
    lines.push([
      s.tMs.toFixed(1), new Date(s.tMs).toISOString(), ((s.tMs - t0) / 1000).toFixed(3), s.device, s.channel,
      s.v[0] ?? '', s.v[1] ?? '', s.v[2] ?? '',
    ].join(','));
  }
  return lines.join('\n') + '\n';
}

export function eventsCsv(meta: SessionMeta, signalT0: number): string {
  const lines = ['t_ms,iso_time,rel_signal_s,type,label,value,end_rel_signal_s'];
  const rel = (t: number) => ((t - signalT0) / 1000).toFixed(3);
  for (const m of meta.markers) lines.push([m.tMs.toFixed(1), new Date(m.tMs).toISOString(), rel(m.tMs), 'marker', csvCell(m.label), '', ''].join(','));
  for (const e of meta.ema) lines.push([e.tMs.toFixed(1), new Date(e.tMs).toISOString(), rel(e.tMs), 'ema', csvCell(e.question), csvCell(String(e.answer)), ''].join(','));
  for (const s of meta.stages) lines.push([s.startMs.toFixed(1), new Date(s.startMs).toISOString(), rel(s.startMs), 'stage', csvCell(s.name), '', s.endMs ? rel(s.endMs) : ''].join(','));
  return lines.join('\n') + '\n';
}

export function buildSessionZip(
  meta: SessionMeta,
  samples: SessionSample[],
  calibrations: Record<string, AccelCalibrationRecord | null>,
): Uint8Array {
  const entries: ZipEntry[] = [];
  const perDevice = meta.devices
    .map((d) => buildDeviceSignals(meta, samples, d.id, calibrations[d.id] ?? null))
    .filter((x): x is DeviceSignals => !!x);
  const signalT0 = perDevice[0]?.t0Ms ?? meta.startedAt;

  entries.push({
    name: 'session.json',
    data: JSON.stringify({
      format: 'ringlab-session',
      version: 1,
      session: meta,
      calibrations,
      signalFiles: perDevice.map((d) => ({ device: d.device, record: d.name, t0Ms: d.t0Ms, t0Iso: new Date(d.t0Ms).toISOString(), durationS: d.records, channels: d.channels })),
      methods: {
        timestamps: 'Arrival time in the browser (performance.timeOrigin + performance.now()), not sensor sampling time.',
        resampling: `EDF/WFDB: linear interpolation onto a uniform ${GRID_FS} Hz grid (1 Hz for HR/SpO2/temperature) over the overlap of the fast channels; gaps are interpolated. samples.csv keeps the raw arrivals.`,
        accelerometer: 'Counts unless a six-position calibration is listed; then g = (counts - offset) / countsPerG.',
        hr: 'HR values are computed by the ring firmware (command 30).',
        disclaimer: 'Research use only. Not a medical device.',
      },
    }, null, 2),
  });
  entries.push({ name: 'samples.csv', data: samplesCsv(meta, samples) });
  entries.push({ name: 'events.csv', data: eventsCsv(meta, signalT0) });
  for (const d of perDevice) {
    if (d.edf) entries.push({ name: `${d.name}.edf`, data: d.edf });
    if (d.wfdb) {
      entries.push({ name: `${d.wfdb.recordName}.hea`, data: d.wfdb.hea });
      entries.push({ name: d.wfdb.datFileName, data: d.wfdb.dat });
    }
  }
  return zip(entries, new Date(meta.startedAt));
}
