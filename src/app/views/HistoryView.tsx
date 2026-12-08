import { useCallback, useEffect, useMemo, useState } from 'react';
import { Download, RefreshCw } from 'lucide-react';
import {
  Bar, BarChart, CartesianGrid, ComposedChart, Area, Line, LineChart, ResponsiveContainer, Tooltip, XAxis, YAxis, Scatter,
} from 'recharts';
import type { DeviceEntry } from '../../lib/state/devices';
import { manager } from '../../lib/state/devices';
import { syncRing, type SyncResult } from '../../lib/ring/sync';
import { range, sleepRange, type HrPoint, type HrvPoint, type SleepRecord, type Spo2Point, type StepsPoint } from '../../lib/store/db';
import { download } from '../../lib/files/zip';
import { useI18n, type MessageKey } from '../i18n';
import { Badge, Button, Callout, Empty, Numeric, Panel, Segmented, Table } from '../ui';
import { fileStamp, fmt, fmtDate, fmtDateTime, fmtMinutes, fmtTime } from '../format';

type RangeDays = 1 | 7 | 30;
const DAY = 86400000;

interface Data { hr: HrPoint[]; steps: StepsPoint[]; hrv: HrvPoint[]; spo2: Spo2Point[]; sleep: SleepRecord[] }

const STAGES = ['deep', 'light', 'rem', 'awake'] as const;
const STAGE_COLOR: Record<(typeof STAGES)[number], string> = {
  deep: 'var(--st-deep)', light: 'var(--st-light)', rem: 'var(--st-rem)', awake: 'var(--st-awake)',
};

function percentile(xs: number[], p: number): number | null {
  if (xs.length === 0) return null;
  const s = [...xs].sort((a, b) => a - b);
  return s[Math.min(s.length - 1, Math.max(0, Math.round((p / 100) * (s.length - 1))))];
}

const axis = { stroke: 'var(--faint)', fontSize: 11, tickLine: false, axisLine: { stroke: 'var(--line)' } } as const;
const grid = <CartesianGrid stroke="var(--line)" strokeDasharray="2 4" vertical={false} />;

function ChartTooltip({ active, payload, label, fmtLabel, unit }: {
  active?: boolean; payload?: Array<{ name: string; value: number; color?: string; dataKey?: string }>;
  label?: number; fmtLabel: (v: number) => string; unit?: string;
}) {
  if (!active || !payload?.length) return null;
  return (
    <div className="rounded-md border border-line-strong bg-panel px-2.5 py-1.5 text-xs shadow-lg">
      <div className="mb-0.5 text-muted">{label !== undefined ? fmtLabel(label) : ''}</div>
      {payload.map((p, i) => (
        <div key={i} className="flex items-center gap-2">
          <span className="inline-block h-2 w-2 rounded-sm" style={{ background: p.color }} />
          <span className="text-muted">{p.name}</span>
          <span className="num ml-auto text-fg">{Array.isArray(p.value) ? p.value.join('–') : p.value}{unit ? ` ${unit}` : ''}</span>
        </div>
      ))}
    </div>
  );
}

function StepsTooltip({ active, payload }: { active?: boolean; payload?: Array<{ value: number; payload: { label: string } }> }) {
  if (!active || !payload?.length) return null;
  return (
    <div className="rounded-md border border-line-strong bg-panel px-2.5 py-1.5 text-xs shadow-lg">
      <div className="text-muted">{payload[0].payload.label}</div>
      <div className="num text-fg">{payload[0].value.toLocaleString()}</div>
    </div>
  );
}

export function HistoryView({ device }: { device: DeviceEntry | null }) {
  const { t, locale } = useI18n();
  const [days, setDays] = useState<RangeDays>(7);
  const [data, setData] = useState<Data | null>(null);
  const [syncing, setSyncing] = useState<{ done: number; total: number; label: string } | null>(null);
  const [result, setResult] = useState<SyncResult | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [onlyDevice, setOnlyDevice] = useState(true);

  const devId = onlyDevice ? device?.id : undefined;
  const load = useCallback(async () => {
    const to = Date.now();
    const from = to - days * DAY;
    const [hr, steps, hrv, spo2, sleep] = await Promise.all([
      range<HrPoint>('hr', from, to, devId),
      range<StepsPoint>('steps', from, to, devId),
      range<HrvPoint>('hrv', from, to, devId),
      range<Spo2Point>('spo2', from, to, devId),
      sleepRange(from - DAY, to),
    ]);
    setData({ hr, steps, hrv, spo2, sleep: devId ? sleep.filter((s) => s.device === devId) : sleep });
  }, [days, devId]);

  useEffect(() => { void load(); }, [load]);

  const sync = async () => {
    if (!device) return;
    setError(null);
    setResult(null);
    setSyncing({ done: 0, total: 1, label: '' });
    try {
      const r = await syncRing(device.api, device.id, {
        days: 7,
        onProgress: (label, done, total) => setSyncing({ label, done, total }),
      });
      setResult(r);
      if (r.battery) device.battery = { ...r.battery, tMs: Date.now() };
      manager.touch();
      await load();
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    } finally {
      setSyncing(null);
    }
  };

  const summary = useMemo(() => {
    if (!data) return null;
    const bpm = data.hr.map((h) => h.bpm);
    const nights = data.sleep.map((s) => s.stages.filter((x) => x.stage !== 'awake').reduce((a, b) => a + b.durationMin, 0));
    const stepsByDay = new Map<string, number>();
    for (const s of data.steps) {
      const k = new Date(s.ts).toISOString().slice(0, 10);
      stepsByDay.set(k, (stepsByDay.get(k) ?? 0) + s.steps);
    }
    const dayTotals = [...stepsByDay.values()];
    return {
      hrRest: percentile(bpm, 5),
      hrMean: bpm.length ? bpm.reduce((a, b) => a + b, 0) / bpm.length : null,
      hrN: bpm.length,
      stepsPerDay: dayTotals.length ? dayTotals.reduce((a, b) => a + b, 0) / dayTotals.length : null,
      sleepMean: nights.length ? nights.reduce((a, b) => a + b, 0) / nights.length : null,
      spo2Min: data.spo2.length ? Math.min(...data.spo2.map((s) => s.min)) : null,
      hrvMedian: percentile(data.hrv.map((h) => h.hrv), 50),
    };
  }, [data]);

  // Passos: por hora (1 dia) ou por dia (7/30 dias)
  const stepsSeries = useMemo(() => {
    if (!data) return [];
    const bucket = days === 1 ? 3600000 : DAY;
    const m = new Map<number, number>();
    for (const s of data.steps) {
      const k = Math.floor(s.ts / bucket) * bucket;
      m.set(k, (m.get(k) ?? 0) + s.steps);
    }
    return [...m.entries()].sort((a, b) => a[0] - b[0]).map(([ts, steps]) => ({
      ts, steps, label: days === 1 ? fmtTime(ts, locale) : fmtDate(ts, locale),
    }));
  }, [data, days, locale]);

  const sleepSeries = useMemo(() =>
    (data?.sleep ?? []).slice().sort((a, b) => a.startTs - b.startTs).map((n) => {
      const row: Record<string, number | string> = { ts: n.endTs, date: n.date };
      for (const st of STAGES) row[st] = n.stages.filter((x) => x.stage === st).reduce((a, b) => a + b.durationMin, 0);
      return row;
    }), [data]);

  const spo2Series = useMemo(() => (data?.spo2 ?? []).slice().sort((a, b) => a.ts - b.ts).map((s) => ({ ts: s.ts, range: [s.min, s.max] })), [data]);

  const tickTs = (v: number) => (days === 1 ? fmtTime(v, locale) : fmtDate(v, locale));
  const tooltipTs = (v: number) => fmtDateTime(v, locale);
  const domain: [number, number] = [Date.now() - days * DAY, Date.now()];

  const exportCsv = () => {
    if (!data) return;
    const lines = ['type,device,ts_ms,iso_time,value,value2'];
    for (const h of data.hr) lines.push(`hr_bpm,${h.device},${h.ts},${new Date(h.ts).toISOString()},${h.bpm},`);
    for (const s of data.steps) lines.push(`steps,${s.device},${s.ts},${new Date(s.ts).toISOString()},${s.steps},${s.distanceM}`);
    for (const h of data.hrv) lines.push(`hrv_index,${h.device},${h.ts},${new Date(h.ts).toISOString()},${h.hrv},`);
    for (const s of data.spo2) lines.push(`spo2_min_max,${s.device},${s.ts},${new Date(s.ts).toISOString()},${s.min},${s.max}`);
    for (const n of data.sleep) for (const st of n.stages) lines.push(`sleep_stage_min,${n.device},${n.startTs},${new Date(n.startTs).toISOString()},${st.durationMin},${st.stage}`);
    download(`ringlab-history-${fileStamp()}.csv`, lines.join('\n') + '\n', 'text/csv');
  };

  const empty = data && data.hr.length + data.steps.length + data.sleep.length + data.spo2.length + data.hrv.length === 0;

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center gap-2">
        <Segmented<RangeDays> ariaLabel={t('history.range')} value={days} onChange={setDays}
          options={[{ value: 1, label: t('history.range.1') }, { value: 7, label: t('history.range.7') }, { value: 30, label: t('history.range.30') }]} />
        {device && (
          <label className="flex items-center gap-1.5 text-xs text-muted">
            <input type="checkbox" checked={onlyDevice} onChange={(e) => setOnlyDevice(e.target.checked)} />
            {t('history.onlyThis', { name: device.info.name })}
          </label>
        )}
        <div className="ml-auto flex gap-2">
          <Button icon={<Download size={14} />} disabled={!data || !!empty} onClick={exportCsv}>CSV</Button>
          <Button variant="primary" icon={<RefreshCw size={14} className={syncing ? 'animate-spin' : ''} />}
            disabled={!device || device.state !== 'connected' || !!syncing} onClick={sync}>
            {syncing ? t('history.syncing', { p: Math.round((syncing.done / syncing.total) * 100) }) : t('history.sync')}
          </Button>
        </div>
      </div>

      {!device && <Callout tone="accent">{t('history.noDevice')}</Callout>}
      {error && <Callout tone="bad">{error}</Callout>}
      {result && (
        <Panel title={t('history.syncResult')} bodyClassName="flex flex-wrap gap-2 p-3">
          {result.items.map((i) => (
            <Badge key={i.item} tone={i.ok ? 'ok' : 'warn'}>
              {t(`history.item.${i.item}` as MessageKey)}: {i.ok ? i.count : i.errorCode === 'no-big-data' ? t('history.noBigData') : `${t('common.error')}${i.error ? ` (${i.error})` : ''}`}
            </Badge>
          ))}
        </Panel>
      )}

      {empty ? (
        <Panel><Empty title={t('history.empty.title')}>{t('history.empty.body')}</Empty></Panel>
      ) : (
        <>
          <Panel bodyClassName="grid grid-cols-2 gap-4 sm:grid-cols-3 xl:grid-cols-6">
            <Numeric size="sm" label={t('history.kpi.hrRest')} unit="bpm" color="var(--ch-hr)" value={fmt(summary?.hrRest)} sub={t('history.kpi.hrRestSub')} />
            <Numeric size="sm" label={t('history.kpi.hrMean')} unit="bpm" value={fmt(summary?.hrMean)} sub={t('history.kpi.n', { n: summary?.hrN ?? 0 })} />
            <Numeric size="sm" label={t('history.kpi.steps')} value={summary?.stepsPerDay != null ? Math.round(summary.stepsPerDay).toLocaleString(locale) : '—'} sub={t('history.kpi.perDay')} />
            <Numeric size="sm" label={t('history.kpi.sleep')} value={summary?.sleepMean != null ? fmtMinutes(summary.sleepMean) : '—'} sub={t('history.kpi.perNight')} />
            <Numeric size="sm" label={t('history.kpi.spo2Min')} unit="%" color="var(--ch-spo2)" value={fmt(summary?.spo2Min)} />
            <Numeric size="sm" label={t('history.kpi.hrv')} value={fmt(summary?.hrvMedian)} sub={t('history.kpi.hrvSub')} />
          </Panel>

          <div className="grid gap-4 xl:grid-cols-2">
            <Panel title={t('history.chart.hr')} subtitle={t('history.chart.hrSub')}>
              {data?.hr.length ? (
                <ResponsiveContainer width="100%" height={220}>
                  <ComposedChart data={data.hr.slice().sort((a, b) => a.ts - b.ts)} margin={{ top: 6, right: 8, left: -18, bottom: 0 }}>
                    {grid}
                    <XAxis dataKey="ts" type="number" domain={domain} tickFormatter={tickTs} {...axis} />
                    <YAxis domain={['dataMin - 5', 'dataMax + 5']} allowDecimals={false} {...axis} />
                    <Tooltip content={<ChartTooltip fmtLabel={tooltipTs} unit="bpm" />} cursor={{ stroke: 'var(--line-strong)' }} />
                    <Scatter dataKey="bpm" name={t('vital.hr')} fill="var(--ch-hr)" shape={(p: { cx?: number; cy?: number }) => <circle cx={p.cx} cy={p.cy} r={2.2} fill="var(--ch-hr)" />} isAnimationActive={false} />
                  </ComposedChart>
                </ResponsiveContainer>
              ) : <Empty title={t('history.noSeries')} />}
            </Panel>

            <Panel title={t('history.chart.steps')} subtitle={days === 1 ? t('history.chart.perHour') : t('history.chart.perDay')}>
              {stepsSeries.length ? (
                <ResponsiveContainer width="100%" height={220}>
                  <BarChart data={stepsSeries} margin={{ top: 6, right: 8, left: 4, bottom: 0 }}>
                    {grid}
                    <XAxis dataKey="label" type="category" {...axis} />
                    <YAxis allowDecimals={false} {...axis} />
                    <Tooltip content={<StepsTooltip />} cursor={{ fill: 'var(--panel-2)' }} />
                    <Bar dataKey="steps" name={t('history.chart.steps')} fill="var(--accent)" radius={[4, 4, 0, 0]} maxBarSize={days === 30 ? 12 : 28} isAnimationActive={false} />
                  </BarChart>
                </ResponsiveContainer>
              ) : <Empty title={t('history.noSeries')} />}
            </Panel>

            <Panel title={t('history.chart.sleep')} subtitle={t('history.chart.sleepSub')}>
              {sleepSeries.length ? (
                <>
                  <div className="mb-2 flex flex-wrap gap-3 text-xs text-muted">
                    {STAGES.map((s) => (
                      <span key={s} className="flex items-center gap-1.5"><span className="inline-block h-2.5 w-2.5 rounded-sm" style={{ background: STAGE_COLOR[s] }} />{t(`sleep.${s}` as MessageKey)}</span>
                    ))}
                  </div>
                  <ResponsiveContainer width="100%" height={200}>
                    <BarChart data={sleepSeries} margin={{ top: 6, right: 8, left: -14, bottom: 0 }}>
                      {grid}
                      <XAxis dataKey="ts" type="number" scale="time" domain={domain} tickFormatter={(v) => fmtDate(v, locale)} {...axis} />
                      <YAxis tickFormatter={(v) => `${Math.round(v / 60)}h`} {...axis} />
                      <Tooltip content={<ChartTooltip fmtLabel={(v) => fmtDate(v, locale)} unit="min" />} cursor={{ fill: 'var(--panel-2)' }} />
                      {STAGES.map((s, i) => (
                        <Bar key={s} dataKey={s} name={t(`sleep.${s}` as MessageKey)} stackId="s" fill={STAGE_COLOR[s]}
                          stroke="var(--panel)" strokeWidth={2}
                          radius={i === STAGES.length - 1 ? [4, 4, 0, 0] : [0, 0, 0, 0]} maxBarSize={28} isAnimationActive={false} />
                      ))}
                    </BarChart>
                  </ResponsiveContainer>
                  <details className="mt-2 text-xs">
                    <summary className="cursor-pointer text-muted">{t('common.table')}</summary>
                    <Table
                      head={[t('history.night'), ...STAGES.map((s) => t(`sleep.${s}` as MessageKey)), t('history.total')]}
                      rows={(data?.sleep ?? []).map((n) => {
                        const per = STAGES.map((s) => n.stages.filter((x) => x.stage === s).reduce((a, b) => a + b.durationMin, 0));
                        return [n.date, ...per.map((m) => fmtMinutes(m)), fmtMinutes(per[0] + per[1] + per[2])];
                      })}
                    />
                  </details>
                </>
              ) : <Empty title={t('history.noSeries')}>{t('history.bigDataHint')}</Empty>}
            </Panel>

            <Panel title={t('history.chart.spo2')} subtitle={t('history.chart.spo2Sub')}>
              {spo2Series.length ? (
                <ResponsiveContainer width="100%" height={220}>
                  <ComposedChart data={spo2Series} margin={{ top: 6, right: 8, left: -18, bottom: 0 }}>
                    {grid}
                    <XAxis dataKey="ts" type="number" domain={domain} tickFormatter={tickTs} {...axis} />
                    <YAxis domain={[80, 100]} {...axis} />
                    <Tooltip content={<ChartTooltip fmtLabel={tooltipTs} unit="%" />} cursor={{ stroke: 'var(--line-strong)' }} />
                    <Area dataKey="range" name={t('history.minMax')} stroke="var(--ch-spo2)" strokeWidth={2} fill="var(--ch-spo2)" fillOpacity={0.18} isAnimationActive={false} />
                  </ComposedChart>
                </ResponsiveContainer>
              ) : <Empty title={t('history.noSeries')}>{t('history.bigDataHint')}</Empty>}
            </Panel>

            <Panel title={t('history.chart.hrv')} subtitle={t('history.chart.hrvSub')} className="xl:col-span-2">
              {data?.hrv.length ? (
                <ResponsiveContainer width="100%" height={180}>
                  <LineChart data={data.hrv.slice().sort((a, b) => a.ts - b.ts)} margin={{ top: 6, right: 8, left: -18, bottom: 0 }}>
                    {grid}
                    <XAxis dataKey="ts" type="number" domain={domain} tickFormatter={tickTs} {...axis} />
                    <YAxis {...axis} />
                    <Tooltip content={<ChartTooltip fmtLabel={tooltipTs} />} cursor={{ stroke: 'var(--line-strong)' }} />
                    <Line dataKey="hrv" name={t('history.chart.hrv')} stroke="var(--accent-2)" strokeWidth={2} dot={{ r: 2.5 }} isAnimationActive={false} />
                  </LineChart>
                </ResponsiveContainer>
              ) : <Empty title={t('history.noSeries')}>{t('history.hrvHint')}</Empty>}
            </Panel>
          </div>
        </>
      )}
    </div>
  );
}
