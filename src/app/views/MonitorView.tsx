import { useEffect, useState } from 'react';
import { Play, Square, Waves } from 'lucide-react';
import type { DeviceEntry } from '../../lib/state/devices';
import { manager } from '../../lib/state/devices';
import type { LiveKind } from '../../lib/ring/ring-api';
import { range, getSetting, type HrPoint, type StepsPoint } from '../../lib/store/db';
import type { SyncResult } from '../../lib/ring/sync';
import { useI18n } from '../i18n';
import { useTick } from '../hooks';
import { Trace } from '../Trace';
import { Badge, Button, Callout, Numeric, Panel, Segmented } from '../ui';
import { fmt, fmtDateTime } from '../format';

const STALE_MS = 10000;

function useTodaySummary(deviceId: string) {
  const [s, setS] = useState<{ steps: number; hrMin: number | null; hrMax: number | null; lastSync: number | null } | null>(null);
  useEffect(() => {
    let alive = true;
    const from = new Date();
    from.setHours(0, 0, 0, 0);
    Promise.all([
      range<StepsPoint>('steps', from.getTime(), Date.now(), deviceId),
      range<HrPoint>('hr', from.getTime(), Date.now(), deviceId),
      getSetting<SyncResult | null>(`lastSync:${deviceId}`, null),
    ]).then(([steps, hr, sync]) => {
      if (!alive) return;
      const bpm = hr.map((h) => h.bpm);
      setS({
        steps: steps.reduce((a, b) => a + b.steps, 0),
        hrMin: bpm.length ? Math.min(...bpm) : null,
        hrMax: bpm.length ? Math.max(...bpm) : null,
        lastSync: sync?.finishedAt ?? null,
      });
    }).catch(() => undefined);
    return () => { alive = false; };
  }, [deviceId]);
  return s;
}

export function MonitorView({ device }: { device: DeviceEntry }) {
  const { t, locale } = useI18n();
  const now = useTick(1000);
  const [kind, setKind] = useState<LiveKind>(device.liveKind ?? 'hr');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const today = useTodaySummary(device.id);
  const connected = device.state === 'connected';
  const tempExperimental = device.info.model?.temperature !== 'yes';

  const run = async (fn: () => Promise<void>) => {
    setBusy(true);
    setError(null);
    try { await fn(); } catch (e) { setError(e instanceof Error ? e.message : String(e)); } finally { setBusy(false); }
  };

  const live = (k: LiveKind) => {
    const v = device.live[k];
    const stale = !v || now - v.tMs > STALE_MS || device.liveKind !== k;
    return { v, stale };
  };
  const hr = live('hr');
  const spo2 = live('spo2');
  const temp = live('temperature');
  const age = (tMs?: number) => (tMs ? t('monitor.ago', { s: Math.max(0, Math.round((Date.now() - tMs) / 1000)) }) : t('monitor.noValue'));

  return (
    <div className="grid gap-4 xl:grid-cols-[1fr_320px]">
      <div className="min-w-0 space-y-4">
        <Panel
          title={t('monitor.measure.title')}
          subtitle={t('monitor.measure.subtitle')}
          actions={
            <>
              <Segmented<LiveKind>
                ariaLabel={t('monitor.measure.title')}
                value={kind}
                onChange={setKind}
                options={[
                  { value: 'hr', label: t('vital.hr') },
                  { value: 'spo2', label: t('vital.spo2') },
                  { value: 'temperature', label: t('vital.temp') },
                ]}
              />
              {device.liveKind ? (
                <Button variant="danger" icon={<Square size={14} />} disabled={busy} onClick={() => run(() => manager.stopLive(device.id))}>
                  {t('common.stop')}
                </Button>
              ) : (
                <Button variant="primary" icon={<Play size={14} />} disabled={busy || !connected} onClick={() => run(() => manager.startLive(device.id, kind))}>
                  {t('common.start')}
                </Button>
              )}
            </>
          }
        >
          {kind === 'temperature' && tempExperimental && (
            <div className="mb-3"><Callout tone="warn">{t('monitor.tempExperimental')}</Callout></div>
          )}
          {error && <div className="mb-3"><Callout tone="bad">{error}</Callout></div>}
          <div className="mb-1.5 flex items-center justify-between text-[11px] uppercase tracking-wider text-faint">
            <span style={{ color: 'var(--ch-hr)' }}>{t('monitor.hrTrend')}</span>
            <span>{t('monitor.window', { s: 300 })}</span>
          </div>
          <Trace
            buffer={device.buffers.hr}
            channels={[{ index: 0, color: 'var(--ch-hr)' }]}
            windowS={300}
            height={150}
            unit="bpm"
            ariaLabel={t('monitor.hrTrend')}
            emptyText={t('monitor.hrEmpty')}
          />
        </Panel>

        <Panel
          title={t('monitor.ppg.title')}
          subtitle={t('monitor.ppg.subtitle')}
          actions={
            device.rawOn ? (
              <Button size="sm" variant="danger" icon={<Square size={13} />} onClick={() => run(() => manager.stopRaw(device.id))}>{t('signals.stopStream')}</Button>
            ) : (
              <Button size="sm" icon={<Waves size={13} />} disabled={!connected || busy} onClick={() => run(() => manager.startRaw(device.id))}>{t('signals.startStream')}</Button>
            )
          }
        >
          <Trace
            buffer={device.buffers.ppg}
            channels={[{ index: 0, color: 'var(--ch-ppg)' }]}
            windowS={8}
            height={170}
            ariaLabel={t('monitor.ppg.title')}
            emptyText={device.rawOn ? t('signals.waiting') : t('monitor.ppg.off')}
          />
        </Panel>
      </div>

      <div className="space-y-4">
        <Panel bodyClassName="divide-y divide-line p-0">
          <div className="p-4">
            <Numeric label={t('vital.hr')} unit="bpm" size="lg" color="var(--ch-hr)" stale={hr.stale}
              value={fmt(hr.v?.value)} sub={age(hr.v?.tMs)} />
          </div>
          <div className="grid grid-cols-2 divide-x divide-line">
            <div className="p-4">
              <Numeric label={t('vital.spo2')} unit="%" color="var(--ch-spo2)" stale={spo2.stale}
                value={fmt(spo2.v?.value)} sub={age(spo2.v?.tMs)} />
            </div>
            <div className="p-4">
              <Numeric label={t('vital.temp')} unit="°C" color="var(--ch-temp)" stale={temp.stale}
                value={fmt(temp.v?.value, 1)} sub={age(temp.v?.tMs)} />
            </div>
          </div>
          <div className="grid grid-cols-2 divide-x divide-line">
            <div className="p-4">
              <Numeric size="sm" label={t('vital.battery')} unit="%"
                value={fmt(device.battery?.level)}
                sub={device.battery?.charging ? t('device.charging') : undefined} />
            </div>
            <div className="p-4">
              <Numeric size="sm" label={t('monitor.today.steps')} value={today ? today.steps.toLocaleString(locale) : '—'} />
            </div>
          </div>
        </Panel>

        <Panel title={t('monitor.today.title')}>
          <div className="space-y-2 text-[13px]">
            <div className="flex justify-between"><span className="text-muted">{t('monitor.today.hrRange')}</span>
              <span className="num">{today?.hrMin != null ? `${today.hrMin}–${today.hrMax} bpm` : '—'}</span></div>
            <div className="flex justify-between"><span className="text-muted">{t('monitor.today.lastSync')}</span>
              <span className="num">{today?.lastSync ? fmtDateTime(today.lastSync, locale) : t('monitor.today.never')}</span></div>
          </div>
          <div className="mt-3"><a href="#/history" className="text-xs text-accent hover:underline">{t('monitor.today.goHistory')} →</a></div>
        </Panel>

        <Panel title={t('monitor.notes.title')}>
          <ul className="space-y-1.5 text-xs text-muted">
            <li>{t('monitor.notes.one')}</li>
            <li>{t('monitor.notes.hr')}</li>
            <li>{t('monitor.notes.spo2')}</li>
          </ul>
          {device.simulated && <div className="mt-3"><Badge tone="warn">{t('common.simulatedData')}</Badge></div>}
        </Panel>
      </div>
    </div>
  );
}
