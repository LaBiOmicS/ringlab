import { useEffect, useState } from 'react';
import { Check, Crosshair, Play, RotateCcw, Save, Trash2 } from 'lucide-react';
import type { DeviceEntry } from '../../lib/state/devices';
import { manager } from '../../lib/state/devices';
import {
  POSES, NOMINAL_COUNTS_PER_G, calibrateFromSamples, summarizeStatic,
  type AccelCalibration, type Pose, type Vec3,
} from '../../lib/calibration';
import { put, remove, type AccelCalibrationRecord } from '../../lib/store/db';
import { useI18n, type MessageKey } from '../i18n';
import { useTick } from '../hooks';
import { noticeText } from '../notices';
import { Badge, Button, Callout, KeyValue, Panel, Table } from '../ui';
import { fmt, fmtDateTime } from '../format';

const CAPTURE_S = 3;

function accelSince(d: DeviceEntry, sinceMs: number): Vec3[] {
  const { v } = d.buffers.accel.since(sinceMs);
  return v[0].map((x, i) => ({ x, y: v[1][i], z: v[2][i] }));
}

export function CalibrationView({ device }: { device: DeviceEntry }) {
  const { t, locale } = useI18n();
  const now = useTick(200);
  const [captures, setCaptures] = useState<Partial<Record<Pose, Vec3[]>>>({});
  const [capturing, setCapturing] = useState<{ pose: Pose; start: number } | null>(null);
  const [result, setResult] = useState<(AccelCalibration & { summaries: Record<Pose, ReturnType<typeof summarizeStatic>> }) | null>(null);
  const [error, setError] = useState<string | null>(null);
  const tNow = performance.timeOrigin + performance.now();

  // Vetor atual (último 1 s) para orientar o usuário
  const live = (() => {
    void now;
    const s = accelSince(device, tNow - 1000);
    return s.length ? summarizeStatic(s) : null;
  })();
  const dominant = live
    ? (['x', 'y', 'z'] as const).reduce((best, a) => (Math.abs(live.mean[a]) > Math.abs(live.mean[best]) ? a : best), 'x' as 'x' | 'y' | 'z')
    : null;
  const livePose = live && dominant ? (`${live.mean[dominant] >= 0 ? '+' : '-'}${dominant}` as Pose) : null;

  useEffect(() => {
    if (!capturing) return;
    if (tNow - capturing.start < CAPTURE_S * 1000) return;
    const samples = accelSince(device, capturing.start);
    setCaptures((c) => ({ ...c, [capturing.pose]: samples }));
    setCapturing(null);
  }, [now, capturing, device, tNow]);

  const complete = POSES.every((p) => (captures[p]?.length ?? 0) >= 5);

  const compute = () => {
    setError(null);
    try {
      setResult(calibrateFromSamples(captures as Record<Pose, Vec3[]>));
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    }
  };

  const save = async () => {
    if (!result) return;
    const rec: AccelCalibrationRecord = {
      device: device.id,
      createdAt: Date.now(),
      offset: result.offset,
      countsPerG: result.countsPerG,
      residualG: result.residualG,
      warnings: result.warningCodes.map((w) => noticeText(t, w)),
    };
    await put('calibrations', rec);
    manager.setCalibration(device.id, rec);
  };

  const reset = () => { setCaptures({}); setResult(null); setError(null); };

  return (
    <div className="grid gap-4 xl:grid-cols-[1.3fr_1fr]">
      <Panel
        title={t('cal.title')}
        subtitle={t('cal.subtitle')}
        actions={
          <>
            {!device.rawOn && (
              <Button size="sm" icon={<Play size={13} />} disabled={device.state !== 'connected'} onClick={() => void manager.startRaw(device.id)}>{t('signals.startStream')}</Button>
            )}
            <Button size="sm" variant="ghost" icon={<RotateCcw size={13} />} onClick={reset}>{t('cal.reset')}</Button>
          </>
        }
      >
        <ol className="mb-4 list-decimal space-y-1 pl-5 text-[13px] text-muted">
          <li>{t('cal.step1')}</li>
          <li>{t('cal.step2', { s: CAPTURE_S })}</li>
          <li>{t('cal.step3')}</li>
        </ol>
        <div className="mb-4 flex flex-wrap items-center gap-3 rounded-lg bg-panel-2 px-3 py-2 text-[13px]">
          <Crosshair size={15} className="text-accent" />
          <span className="text-muted">{t('cal.current')}</span>
          {live ? (
            <>
              <span className="num">x {fmt(live.mean.x)} · y {fmt(live.mean.y)} · z {fmt(live.mean.z)}</span>
              <Badge tone="accent">{livePose}</Badge>
              <Badge tone={live.still ? 'ok' : 'warn'}>{t(live.still ? 'cal.still' : 'cal.moving')}</Badge>
            </>
          ) : <span className="text-faint">{device.rawOn ? t('signals.waiting') : t('signals.off')}</span>}
        </div>
        <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
          {POSES.map((p) => {
            const got = captures[p];
            const sum = got && got.length ? summarizeStatic(got) : null;
            const active = capturing?.pose === p;
            const matches = livePose === p;
            return (
              <div key={p} className={`rounded-lg border p-3 ${got ? 'border-ok/40' : matches ? 'border-accent/60' : 'border-line'}`}>
                <div className="mb-1 flex items-center justify-between">
                  <span className="num text-lg font-semibold">{p}</span>
                  {got && <Check size={16} className="text-ok" />}
                </div>
                <p className="mb-2 min-h-8 text-[11px] text-muted">{t(`cal.pose.${p[1]}` as MessageKey, { dir: t(p[0] === '+' ? 'cal.up' : 'cal.down') })}</p>
                {sum && <p className="num mb-2 text-[11px] text-faint">n={sum.n} · σ≈{fmt(Math.max(sum.std.x, sum.std.y, sum.std.z), 1)}</p>}
                <Button size="sm" className="w-full" variant={matches && !got ? 'primary' : 'secondary'}
                  disabled={!device.rawOn || !!capturing}
                  onClick={() => setCapturing({ pose: p, start: performance.timeOrigin + performance.now() })}>
                  {active ? `${Math.max(0, CAPTURE_S - (tNow - capturing!.start) / 1000).toFixed(1)} s` : got ? t('cal.recapture') : t('cal.capture')}
                </Button>
              </div>
            );
          })}
        </div>
        <div className="mt-4 flex gap-2">
          <Button variant="primary" disabled={!complete} onClick={compute}>{t('cal.compute')}</Button>
        </div>
        {error && <div className="mt-3"><Callout tone="bad">{error}</Callout></div>}
      </Panel>

      <div className="space-y-4">
        <Panel title={t('cal.result')}>
          {result ? (
            <div className="space-y-3">
              <Table
                head={[t('cal.axis'), t('cal.offset'), t('cal.gain'), t('cal.vsNominal')]}
                rows={(['x', 'y', 'z'] as const).map((a) => [
                  a.toUpperCase(),
                  fmt(result.offset[a], 1),
                  fmt(result.countsPerG[a], 1),
                  `${fmt(((result.countsPerG[a] - NOMINAL_COUNTS_PER_G) / NOMINAL_COUNTS_PER_G) * 100, 1)}%`,
                ])}
              />
              <KeyValue rows={[[t('cal.residual'), <span className="num">{fmt(result.residualG * 1000, 1)} mg</span>]]} />
              {result.warningCodes.length > 0 ? (
                <Callout tone="warn" title={t('cal.warnings')}>
                  <ul className="space-y-0.5">{result.warningCodes.map((w, i) => <li key={i}>• {noticeText(t, w)}</li>)}</ul>
                </Callout>
              ) : <Callout tone="ok">{t('cal.ok')}</Callout>}
              <Button variant="primary" icon={<Save size={14} />} onClick={() => void save()}>{t('cal.save')}</Button>
            </div>
          ) : (
            <p className="text-[13px] text-muted">{t('cal.noResult')}</p>
          )}
        </Panel>
        <Panel title={t('cal.saved')}>
          {device.calibration ? (
            <div className="space-y-3">
              <KeyValue rows={[
                [t('cal.date'), fmtDateTime(device.calibration.createdAt, locale)],
                [t('cal.residual'), <span className="num">{fmt(device.calibration.residualG * 1000, 1)} mg</span>],
                [t('cal.gain'), <span className="num">{(['x', 'y', 'z'] as const).map((a) => fmt(device.calibration!.countsPerG[a], 0)).join(' / ')}</span>],
              ]} />
              <Button variant="danger" size="sm" icon={<Trash2 size={13} />}
                onClick={() => void remove('calibrations', device.id).then(() => manager.setCalibration(device.id, null))}>{t('cal.delete')}</Button>
            </div>
          ) : <p className="text-[13px] text-muted">{t('cal.none')}</p>}
        </Panel>
        <Panel title={t('cal.why.title')}>
          <p className="text-xs text-muted">{t('cal.why.body')}</p>
        </Panel>
      </div>
    </div>
  );
}
