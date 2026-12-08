import { useEffect, useMemo, useRef, useState } from 'react';
import { Download, FlaskConical, Play, Square, Trash2, Waves } from 'lucide-react';
import type { DeviceEntry } from '../../lib/state/devices';
import { manager } from '../../lib/state/devices';
import { rateStats, type RateStats } from '../../lib/raw-signals';
import { analyzePpg, type PpgAnalysis } from '../../lib/dsp';
import { applyAccelCalibration } from '../../lib/calibration';
import { getAll, put, remove } from '../../lib/store/db';
import { download } from '../../lib/files/zip';
import { useI18n, type MessageKey, type T } from '../i18n';
import { useTick } from '../hooks';
import { noticeText } from '../notices';
import { Trace } from '../Trace';
import { Badge, Button, Callout, Empty, Numeric, Panel, Segmented, Table, type Tone } from '../ui';
import { fileStamp, fmt, fmtDateTime } from '../format';

type Invert = 'auto' | 'normal' | 'inverted';
type Channel = 'ppg' | 'accel' | 'spo2raw';
const CHANNELS: Channel[] = ['ppg', 'accel', 'spo2raw'];

function channelStats(d: DeviceEntry, sinceMs: number): Record<Channel, RateStats> {
  const out = {} as Record<Channel, RateStats>;
  for (const c of CHANNELS) out[c] = rateStats(d.buffers[c].since(sinceMs).t);
  return out;
}

/** Veredito de viabilidade pela taxa efetiva do PPG. */
function ppgVerdict(hz: number): { key: MessageKey; tone: Tone } {
  if (hz <= 0) return { key: 'feas.verdict.none', tone: 'bad' };
  if (hz >= 50) return { key: 'feas.verdict.good', tone: 'ok' };
  if (hz >= 25) return { key: 'feas.verdict.hr', tone: 'accent' };
  return { key: 'feas.verdict.low', tone: 'warn' };
}

function sqiTone(sqi: number): Tone {
  return sqi >= 0.86 ? 'ok' : sqi >= 0.6 ? 'warn' : 'bad';
}

/** Sinal filtrado com os batimentos detectados (SVG, últimos `seconds`). */
function BeatsPlot({ a, seconds = 20 }: { a: PpgAnalysis; seconds?: number }) {
  const W = 1000;
  const H = 140;
  const n = a.filtered.length;
  const start = Math.max(0, n - Math.round(seconds * a.fs));
  const seg = a.filtered.subarray(start);
  let lo = Infinity, hi = -Infinity;
  for (const v of seg) { if (v < lo) lo = v; if (v > hi) hi = v; }
  if (!(hi > lo)) return null;
  const x = (i: number) => ((i - start) / Math.max(1, n - start - 1)) * W;
  const y = (v: number) => H - 6 - ((v - lo) / (hi - lo)) * (H - 12);
  let d = '';
  for (let i = start; i < n; i++) d += `${i === start ? 'M' : 'L'}${x(i).toFixed(1)},${y(a.filtered[i]).toFixed(1)}`;
  return (
    <svg viewBox={`0 0 ${W} ${H}`} preserveAspectRatio="none" className="h-36 w-full rounded-lg bg-panel-2" role="img" aria-label="PPG">
      <path d={d} fill="none" stroke="var(--ch-ppgf)" strokeWidth={1.6} vectorEffect="non-scaling-stroke" />
      {a.peaks.filter((p) => p >= start).map((p) => (
        <circle key={p} cx={x(p)} cy={y(a.filtered[p])} r={3.5} fill="var(--ch-hr)" stroke="var(--panel-2)" strokeWidth={1.5} vectorEffect="non-scaling-stroke" />
      ))}
    </svg>
  );
}

function Analysis({ device, invert }: { device: DeviceEntry; invert: Invert }) {
  const { t } = useI18n();
  const [winS, setWinS] = useState<30 | 60 | 120>(60);
  const tick = useTick(3000);
  const [a, setA] = useState<PpgAnalysis | null>(null);

  useEffect(() => {
    const last = device.buffers.ppg.lastT();
    if (last === null) { setA(null); return; }
    const { t: ts, v } = device.buffers.ppg.since(last - winS * 1000);
    if (ts.length < 50) { setA(null); return; }
    try {
      setA(analyzePpg(ts, v[0], { invert: invert === 'auto' ? 'auto' : invert === 'inverted', adcMin: 0, adcMax: 65535 }));
    } catch {
      setA(null);
    }
  }, [tick, device, winS, invert]);

  const m = a?.metrics;
  const q = a?.quality;
  const r = a?.respiration;
  const hrvExperimental = (a?.sourceFsEstimate ?? 0) < 50;

  return (
    <Panel
      title={t('signals.analysis.title')}
      subtitle={t('signals.analysis.subtitle')}
      actions={
        <Segmented<30 | 60 | 120> ariaLabel={t('signals.analysis.window')} value={winS} onChange={setWinS}
          options={[{ value: 30, label: '30 s' }, { value: 60, label: '60 s' }, { value: 120, label: '120 s' }]} />
      }
    >
      {!a ? (
        <Empty icon={<Waves size={22} />} title={t('signals.analysis.waiting')}>{t('signals.analysis.waitingBody')}</Empty>
      ) : (
        <div className="space-y-4">
          <div className="grid grid-cols-2 gap-4 md:grid-cols-3 2xl:grid-cols-6">
            <Numeric size="sm" label={t('signals.analysis.hr')} unit="bpm" color="var(--ch-hr)" value={fmt(m?.hrBpm)} sub={t('signals.analysis.beats', { n: a.peaks.length })} />
            <Numeric size="sm" label="SQI" value={fmt(q?.sqi, 2)}
              sub={q && <Badge tone={sqiTone(q.sqi)}>{t(q.sqi >= 0.86 ? 'signals.sqi.good' : q.sqi >= 0.6 ? 'signals.sqi.doubtful' : 'signals.sqi.bad')}</Badge>} />
            <Numeric size="sm" label={t('signals.analysis.rr')} unit="rpm" value={fmt(r?.rpm, 1)}
              sub={r?.rpm != null && <Badge tone={r.agree ? 'ok' : 'warn'}>{t(r.agree ? 'signals.rr.agree' : 'signals.rr.low')}</Badge>} />
            <Numeric size="sm" label="SDNN" unit="ms" value={fmt(m?.sdnnMs)} sub={hrvExperimental && <Badge tone="warn">{t('common.experimental')}</Badge>} />
            <Numeric size="sm" label="RMSSD" unit="ms" value={fmt(m?.rmssdMs)} sub={hrvExperimental && <Badge tone="warn">{t('common.experimental')}</Badge>} />
            <Numeric size="sm" label={t('signals.analysis.fs')} unit="Hz" value={fmt(a.sourceFsEstimate, 1)}
              sub={t(a.inverted ? 'signals.polarity.inverted' : 'signals.polarity.normal')} />
          </div>
          <BeatsPlot a={a} />
          {a.warningCodes.length > 0 && (
            <ul className="space-y-1 text-xs text-muted">
              {[...a.warningCodes, ...(q?.reasonCodes ?? [])].map((w, i) => <li key={i}>• {noticeText(t, w)}</li>)}
            </ul>
          )}
          <p className="text-[11px] text-faint">{t('signals.analysis.method')}</p>
        </div>
      )}
    </Panel>
  );
}

// ---------- Teste de viabilidade ----------

interface FeasibilityReport {
  id: string;
  createdAt: number;
  device: { name: string; model: string | null; firmware: string | null; simulated: boolean };
  appVersion: string;
  durationS: number;
  channels: Record<Channel, RateStats>;
  ppg: { hrBpm: number | null; sqi: number | null; rrRpm: number | null; rrAgree: boolean; inverted: boolean } | null;
  unknownPackets: number;
}

function Feasibility({ device }: { device: DeviceEntry }) {
  const { t, locale } = useI18n();
  const [dur, setDur] = useState<30 | 60 | 120 | 300>(120);
  const [run, setRun] = useState<{ start: number; dur: number } | null>(null);
  const [reports, setReports] = useState<FeasibilityReport[]>([]);
  const now = useTick(500);
  const done = useRef(false);

  const load = () => getAll<FeasibilityReport>('reports').then((r) => setReports(r.sort((a, b) => b.createdAt - a.createdAt))).catch(() => undefined);
  useEffect(() => { void load(); }, []);

  const start = async () => {
    if (!device.rawOn) await manager.startRaw(device.id);
    done.current = false;
    setRun({ start: performance.timeOrigin + performance.now(), dur });
  };

  const elapsed = run ? (performance.timeOrigin + performance.now() - run.start) / 1000 : 0;

  useEffect(() => {
    if (!run || done.current || elapsed < run.dur) return;
    done.current = true;
    const channels = channelStats(device, run.start);
    const { t: ts, v } = device.buffers.ppg.since(run.start);
    let ppg: FeasibilityReport['ppg'] = null;
    if (ts.length >= 50) {
      try {
        const a = analyzePpg(ts, v[0], { adcMin: 0, adcMax: 65535 });
        ppg = { hrBpm: a.metrics.hrBpm, sqi: a.quality.sqi, rrRpm: a.respiration.rpm, rrAgree: a.respiration.agree, inverted: a.inverted };
      } catch { /* sem análise */ }
    }
    const rep: FeasibilityReport = {
      id: crypto.randomUUID(),
      createdAt: Date.now(),
      device: { name: device.info.name, model: device.info.model?.id ?? null, firmware: device.info.firmware, simulated: device.simulated },
      appVersion: __APP_VERSION__,
      durationS: run.dur,
      channels,
      ppg,
      unknownPackets: device.unknownRaw.length,
    };
    void put('reports', rep).then(load);
    setRun(null);
  }, [now, run, elapsed, device]);

  return (
    <Panel
      title={t('feas.title')}
      subtitle={t('feas.subtitle')}
      actions={
        run ? (
          <Button variant="danger" size="sm" icon={<Square size={13} />} onClick={() => setRun(null)}>{t('common.cancel')}</Button>
        ) : (
          <>
            <Segmented<30 | 60 | 120 | 300> ariaLabel={t('feas.duration')} value={dur} onChange={setDur}
              options={[30, 60, 120, 300].map((s) => ({ value: s as 30 | 60 | 120 | 300, label: `${s} s` }))} />
            <Button size="sm" variant="primary" icon={<FlaskConical size={13} />} disabled={device.state !== 'connected'} onClick={() => void start()}>{t('feas.run')}</Button>
          </>
        )
      }
    >
      {run && (
        <div className="mb-4">
          <div className="mb-1 flex justify-between text-xs text-muted"><span>{t('feas.running')}</span><span className="num">{Math.floor(elapsed)} / {run.dur} s</span></div>
          <div className="h-1.5 overflow-hidden rounded-full bg-panel-2"><div className="h-full bg-accent transition-[width]" style={{ width: `${Math.min(100, (elapsed / run.dur) * 100)}%` }} /></div>
        </div>
      )}
      {reports.length === 0 ? (
        <p className="text-[13px] text-muted">{t('feas.none')}</p>
      ) : (
        <Table
          numericFrom={2}
          head={[t('feas.col.date'), t('feas.col.device'), t('feas.col.ppgHz'), t('feas.col.lost'), t('feas.col.accHz'), 'FC', 'SQI', t('feas.col.verdict'), '']}
          rows={reports.map((r) => {
            const v = ppgVerdict(r.channels.ppg.meanHz);
            return [
              fmtDateTime(r.createdAt, locale),
              <span>{r.device.name} <span className="num text-faint">{r.device.firmware ?? ''}</span>{r.device.simulated && <> <Badge tone="warn">{t('common.simulated')}</Badge></>}</span>,
              fmt(r.channels.ppg.meanHz, 1),
              `${fmt(r.channels.ppg.lostPercent, 1)}%`,
              fmt(r.channels.accel.meanHz, 1),
              fmt(r.ppg?.hrBpm),
              fmt(r.ppg?.sqi, 2),
              <Badge tone={v.tone}>{t(v.key)}</Badge>,
              <span className="flex justify-end gap-1">
                <Button size="sm" variant="ghost" aria-label="JSON" icon={<Download size={13} />}
                  onClick={() => download(`ringlab-feasibility-${r.device.name}-${fileStamp(new Date(r.createdAt))}.json`, JSON.stringify(r, null, 2), 'application/json')} />
                <Button size="sm" variant="ghost" aria-label={t('common.delete')} icon={<Trash2 size={13} />} onClick={() => void remove('reports', r.id).then(load)} />
              </span>,
            ];
          })}
        />
      )}
      <p className="mt-3 text-[11px] text-faint">{t('feas.legend')}</p>
    </Panel>
  );
}

function StatsTable({ device, t }: { device: DeviceEntry; t: T }) {
  const tick = useTick(1000);
  const s = useMemo(() => channelStats(device, performance.timeOrigin + performance.now() - 30000), [device, tick]);
  return (
    <Table
      head={[t('signals.stats.channel'), t('signals.stats.n'), 'Hz', t('signals.stats.median'), 'p95', t('signals.stats.jitter'), t('signals.stats.lost')]}
      rows={CHANNELS.map((c) => [
        t(`signals.ch.${c}` as MessageKey),
        s[c].count,
        fmt(s[c].meanHz, 1),
        `${fmt(s[c].medianIntervalMs, 0)} ms`,
        `${fmt(s[c].p95IntervalMs, 0)} ms`,
        `${fmt(s[c].jitterMs, 1)} ms`,
        `${fmt(s[c].lostPercent, 1)}%`,
      ])}
    />
  );
}

export function SignalsView({ device }: { device: DeviceEntry }) {
  const { t } = useI18n();
  const [windowS, setWindowS] = useState<5 | 10 | 30>(10);
  const [invert, setInvert] = useState<Invert>('auto');
  const [error, setError] = useState<string | null>(null);
  const cal = device.calibration;
  const accelTransform = useMemo(
    () => (cal ? (v: number[]) => { const g = applyAccelCalibration({ x: v[0], y: v[1], z: v[2] }, cal); return [g.x, g.y, g.z]; } : undefined),
    [cal],
  );
  const toggle = async () => {
    setError(null);
    try {
      if (device.rawOn) await manager.stopRaw(device.id);
      else await manager.startRaw(device.id);
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    }
  };

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center gap-2">
        {device.rawOn ? (
          <Button variant="danger" icon={<Square size={14} />} onClick={() => void toggle()}>{t('signals.stopStream')}</Button>
        ) : (
          <Button variant="primary" icon={<Play size={14} />} disabled={device.state !== 'connected'} onClick={() => void toggle()}>{t('signals.startStream')}</Button>
        )}
        <Segmented<5 | 10 | 30> ariaLabel={t('signals.window')} value={windowS} onChange={setWindowS}
          options={[{ value: 5, label: '5 s' }, { value: 10, label: '10 s' }, { value: 30, label: '30 s' }]} />
        <Segmented<Invert> ariaLabel={t('signals.polarity')} value={invert} onChange={setInvert}
          options={[{ value: 'auto', label: t('signals.polarity.auto') }, { value: 'normal', label: t('signals.polarity.normal') }, { value: 'inverted', label: t('signals.polarity.inverted') }]} />
        {device.simulated && <Badge tone="warn">{t('common.simulatedData')}</Badge>}
      </div>
      {error && <Callout tone="bad">{error}</Callout>}

      <div className="grid gap-4 2xl:grid-cols-2">
        <Panel title={t('signals.ch.ppg')} subtitle={t('signals.ppgSub')}>
          <Trace buffer={device.buffers.ppg} channels={[{ index: 0, color: 'var(--ch-ppg)' }]} windowS={windowS} height={180}
            ariaLabel={t('signals.ch.ppg')} emptyText={device.rawOn ? t('signals.waiting') : t('signals.off')} />
        </Panel>
        <Panel
          title={t('signals.ch.accel')}
          subtitle={cal ? t('signals.accelCalibrated') : t('signals.accelRaw')}
          actions={
            <div className="flex gap-2 text-[11px]">
              {(['x', 'y', 'z'] as const).map((a) => <span key={a} className="flex items-center gap-1 text-muted"><span className="inline-block h-0.5 w-3" style={{ background: `var(--ch-${a})` }} />{a.toUpperCase()}</span>)}
            </div>
          }
        >
          <Trace buffer={device.buffers.accel} channels={[{ index: 0, color: 'var(--ch-x)' }, { index: 1, color: 'var(--ch-y)' }, { index: 2, color: 'var(--ch-z)' }]}
            windowS={windowS} height={180} transform={accelTransform} unit={cal ? 'g' : undefined}
            ariaLabel={t('signals.ch.accel')} emptyText={device.rawOn ? t('signals.waiting') : t('signals.off')} />
        </Panel>
      </div>

      <Analysis device={device} invert={invert} />

      <div className="grid gap-4 2xl:grid-cols-[1fr_1.4fr]">
        <Panel title={t('signals.stats.title')} subtitle={t('signals.stats.subtitle')} bodyClassName="p-2">
          <StatsTable device={device} t={t} />
          <div className="px-2 pt-3">
            <div className="mb-1 text-[11px] uppercase tracking-wider text-faint">{t('signals.ch.spo2raw')}</div>
            <Trace buffer={device.buffers.spo2raw} channels={[{ index: 0, color: 'var(--ch-spo2)' }]} windowS={30} height={70}
              ariaLabel={t('signals.ch.spo2raw')} emptyText={t('signals.noData')} />
          </div>
        </Panel>
        <Feasibility device={device} />
      </div>
    </div>
  );
}
