import { useEffect, useRef, useState } from 'react';
import { BatteryMedium, Clock, Download, Lightbulb, Power, RotateCcw, Trash2, Unplug, Upload } from 'lucide-react';
import type { DeviceEntry } from '../../lib/state/devices';
import { manager } from '../../lib/state/devices';
import { clearAll, exportAll, importAll } from '../../lib/store/db';
import { download } from '../../lib/files/zip';
import type { HeartRateLogSettings } from '../../lib/ring/ring-api';
import { useI18n } from '../i18n';
import { Badge, Button, Callout, Field, KeyValue, Panel, inputClass } from '../ui';
import { fileStamp, fmtDateTime } from '../format';

export function DeviceView({ device }: { device: DeviceEntry | null }) {
  const { t, locale } = useI18n();
  const [msg, setMsg] = useState<{ tone: 'ok' | 'bad'; text: string } | null>(null);
  const [busy, setBusy] = useState(false);
  const [hrs, setHrs] = useState<HeartRateLogSettings | null>(null);
  const fileRef = useRef<HTMLInputElement>(null);
  const connected = device?.state === 'connected';

  const run = async (fn: () => Promise<unknown>, okText?: string) => {
    setBusy(true);
    setMsg(null);
    try {
      await fn();
      if (okText) setMsg({ tone: 'ok', text: okText });
    } catch (e) {
      setMsg({ tone: 'bad', text: e instanceof Error ? e.message : String(e) });
    } finally {
      setBusy(false);
    }
  };

  useEffect(() => {
    setHrs(null);
    if (device && connected) device.api.getHrLogSettings().then(setHrs).catch(() => setHrs(null));
  }, [device, connected]);

  const yn = (v: boolean | 'yes' | 'no' | 'unknown' | undefined) =>
    v === true || v === 'yes' ? t('common.yes') : v === false || v === 'no' ? t('common.no') : t('common.unknown');

  return (
    <div className="grid gap-4 xl:grid-cols-2">
      {msg && <div className="xl:col-span-2"><Callout tone={msg.tone}>{msg.text}</Callout></div>}

      {device ? (
        <>
          <Panel title={t('device.info.title')} actions={device.simulated ? <Badge tone="warn">{t('common.simulated')}</Badge> : undefined}>
            <KeyValue rows={[
              [t('device.info.name'), <span className="num">{device.info.name || '—'}</span>],
              [t('device.info.model'), device.info.model?.label ?? t('device.info.unknownModel')],
              [t('device.info.firmware'), <span className="num">{device.info.firmware ?? '—'}</span>],
              [t('device.info.hardware'), <span className="num">{device.info.hardware ?? '—'}</span>],
              [t('device.info.state'), <Badge tone={connected ? 'ok' : device.state === 'reconnecting' ? 'warn' : 'bad'}>{t(`conn.${device.state}`)}</Badge>],
              [t('device.info.battery'), device.battery ? `${device.battery.level}%${device.battery.charging ? ` · ${t('device.charging')}` : ''} · ${fmtDateTime(device.battery.tMs, locale)}` : '—'],
              [t('device.info.bigData'), yn(device.info.hasBigData)],
              [t('device.info.temp'), yn(device.info.model?.temperature)],
              [t('device.info.accelHz'), device.info.model?.accelerometerHz ? `~${device.info.model.accelerometerHz} Hz` : '—'],
              [t('device.info.calibration'), device.calibration ? fmtDateTime(device.calibration.createdAt, locale) : t('device.info.notCalibrated')],
            ]} />
            {device.info.model?.notes && <p className="mt-3 text-xs text-muted">{device.info.model.notes}</p>}
          </Panel>

          <Panel title={t('device.actions.title')}>
            <div className="flex flex-wrap gap-2">
              <Button icon={<BatteryMedium size={14} />} disabled={!connected || busy} onClick={() => run(() => manager.refreshBattery(device.id))}>{t('device.actions.battery')}</Button>
              <Button icon={<Lightbulb size={14} />} disabled={!connected || busy} onClick={() => run(() => device.api.blink(), t('device.actions.blinkOk'))}>{t('device.actions.blink')}</Button>
              <Button icon={<Clock size={14} />} disabled={!connected || busy} onClick={() => run(() => device.api.setTime(), t('device.actions.timeOk'))}>{t('device.actions.time')}</Button>
              {device.state === 'disconnected' && (
                <Button icon={<RotateCcw size={14} />} disabled={busy} onClick={() => run(() => manager.reconnect(device.id))}>{t('device.actions.reconnect')}</Button>
              )}
              <Button icon={<Unplug size={14} />} disabled={busy} onClick={() => run(() => manager.disconnect(device.id))}>{t('device.actions.disconnect')}</Button>
              <Button variant="danger" icon={<Power size={14} />} disabled={!connected || busy}
                onClick={() => { if (confirm(t('device.actions.rebootConfirm'))) void run(() => device.api.reboot()); }}>
                {t('device.actions.reboot')}
              </Button>
            </div>

            <div className="mt-5 border-t border-line pt-4">
              <h3 className="mb-1 text-[13px] font-semibold">{t('device.hrlog.title')}</h3>
              <p className="mb-3 text-xs text-muted">{t('device.hrlog.body')}</p>
              {hrs ? (
                <div className="flex flex-wrap items-end gap-3">
                  <label className="flex h-9 items-center gap-2 text-[13px]">
                    <input type="checkbox" checked={hrs.enabled} onChange={(e) => setHrs({ ...hrs, enabled: e.target.checked })} />
                    {t('device.hrlog.enabled')}
                  </label>
                  <Field label={t('device.hrlog.interval')}>
                    <select className={inputClass + ' w-32'} value={hrs.interval} onChange={(e) => setHrs({ ...hrs, interval: Number(e.target.value) })}>
                      {[5, 10, 15, 30, 60].map((m) => <option key={m} value={m}>{m} min</option>)}
                    </select>
                  </Field>
                  <Button variant="primary" disabled={!connected || busy} onClick={() => run(() => device.api.setHrLogSettings(hrs), t('device.hrlog.saved'))}>{t('common.save')}</Button>
                </div>
              ) : (
                <p className="text-xs text-faint">{connected ? t('common.loading') : t('device.needConnection')}</p>
              )}
            </div>

            {device.unknownRaw.length > 0 && (
              <details className="mt-5 border-t border-line pt-4 text-xs">
                <summary className="cursor-pointer text-muted">{t('device.unknownRaw', { n: device.unknownRaw.length })}</summary>
                <pre className="num mt-2 overflow-x-auto rounded bg-panel-2 p-2 text-[11px]">{device.unknownRaw.join('\n')}</pre>
              </details>
            )}
          </Panel>
        </>
      ) : (
        <div className="xl:col-span-2"><Callout tone="accent">{t('device.noDevice')}</Callout></div>
      )}

      <Panel title={t('device.data.title')} subtitle={t('device.data.subtitle')} className="xl:col-span-2">
        <div className="flex flex-wrap gap-2">
          <Button icon={<Download size={14} />} disabled={busy}
            onClick={() => run(async () => {
              const all = await exportAll();
              download(`ringlab-backup-${fileStamp()}.json`, JSON.stringify({ format: 'ringlab-backup', version: 1, app: __APP_VERSION__, exportedAt: new Date().toISOString(), data: all }), 'application/json');
            })}>
            {t('device.data.backup')}
          </Button>
          <Button icon={<Upload size={14} />} disabled={busy} onClick={() => fileRef.current?.click()}>{t('device.data.import')}</Button>
          <input ref={fileRef} type="file" accept="application/json,.json" className="hidden"
            onChange={(e) => {
              const f = e.target.files?.[0];
              e.target.value = '';
              if (!f) return;
              void run(async () => {
                const parsed = JSON.parse(await f.text());
                if (parsed?.format !== 'ringlab-backup' || typeof parsed.data !== 'object') throw new Error(t('device.data.invalid'));
                const n = await importAll(parsed.data);
                setMsg({ tone: 'ok', text: t('device.data.imported', { n }) });
              });
            }} />
          <Button variant="danger" icon={<Trash2 size={14} />} disabled={busy}
            onClick={() => { if (confirm(t('device.data.clearConfirm'))) void run(() => clearAll(), t('device.data.cleared')); }}>
            {t('device.data.clear')}
          </Button>
        </div>
      </Panel>
    </div>
  );
}
