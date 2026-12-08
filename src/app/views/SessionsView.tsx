import { useCallback, useEffect, useMemo, useState } from 'react';
import { Circle, Download, Flag, Shuffle, SkipForward, Square, Trash2 } from 'lucide-react';
import { manager } from '../../lib/state/devices';
import { PROTOCOLS } from '../../lib/state/recorder';
import { deleteSession, get, getAll, loadSessionSamples, type AccelCalibrationRecord, type SessionMeta } from '../../lib/store/db';
import { buildSessionZip } from '../../lib/session/export';
import { download } from '../../lib/files/zip';
import { useDevices, useRecorder, useTick } from '../hooks';
import { useI18n, type MessageKey } from '../i18n';
import { Trace } from '../Trace';
import { Badge, Button, Callout, Empty, Field, Numeric, Panel, Table, inputClass } from '../ui';
import { fileStamp, fmtDateTime, fmtDuration } from '../format';

const MARKERS: MessageKey[] = ['marker.event', 'marker.taskStart', 'marker.taskEnd', 'marker.movement', 'marker.artifact'];

function randomId(): string {
  const a = new Uint8Array(3);
  crypto.getRandomValues(a);
  return `P-${Array.from(a, (b) => b.toString(16).padStart(2, '0')).join('').toUpperCase()}`;
}

function Recording() {
  const { t } = useI18n();
  const rec = useRecorder();
  const { manager: mgr } = useDevices();
  const now = useTick(250);
  const s = rec.current()!;
  const [custom, setCustom] = useState('');
  const proto = PROTOCOLS.find((p) => p.id === s.protocol)!;
  const stageIdx = s.stages.length - 1;
  const stage = stageIdx >= 0 ? s.stages[stageIdx] : null;
  const stageDef = proto.stages[stageIdx];
  const nowMs = performance.timeOrigin + performance.now();
  const stageElapsed = stage ? (nowMs - stage.startMs) / 1000 : 0;
  const remaining = stageDef?.durationS != null ? stageDef.durationS - stageElapsed : null;
  const finished = stageIdx >= proto.stages.length - 1 && remaining !== null && remaining <= 0;

  // Avança a etapa sozinho ao terminar o tempo (fidelidade ao protocolo)
  useEffect(() => {
    if (remaining !== null && remaining <= 0 && stageIdx < proto.stages.length - 1) {
      rec.startStage(proto.stages[stageIdx + 1].key);
    }
  }, [remaining, stageIdx, proto, rec]);

  const mark = useCallback((label: string) => rec.mark(label), [rec]);

  // Atalhos 1–5 para marcadores
  useEffect(() => {
    const on = (e: KeyboardEvent) => {
      if (e.target instanceof HTMLInputElement || e.target instanceof HTMLTextAreaElement) return;
      const i = Number(e.key) - 1;
      if (i >= 0 && i < MARKERS.length) mark(t(MARKERS[i]));
    };
    window.addEventListener('keydown', on);
    return () => window.removeEventListener('keydown', on);
  }, [mark, t]);

  const first = mgr.get(s.devices[0]?.id);
  const lastMarker = s.markers[s.markers.length - 1];

  return (
    <div className="grid gap-4 xl:grid-cols-[1fr_340px]">
      <div className="min-w-0 space-y-4">
        <Panel
          title={<span className="flex items-center gap-2"><span className="rec-dot inline-block h-2.5 w-2.5 rounded-full bg-bad" />{t('rec.recording')}</span>}
          subtitle={`${s.participant || '—'} · ${t(`protocol.${s.protocol}` as MessageKey)}`}
          actions={<Button variant="danger" icon={<Square size={14} />} onClick={() => void rec.stop()}>{t('rec.stop')}</Button>}
        >
          <div className="grid grid-cols-2 gap-4 sm:grid-cols-4">
            <Numeric size="sm" label={t('rec.elapsed')} value={fmtDuration((now - s.startedAt) / 1000)} />
            <Numeric size="sm" label={t('rec.samples')} value={s.sampleCount.toLocaleString()} />
            <Numeric size="sm" label={t('rec.markers')} value={s.markers.length} />
            <Numeric size="sm" label={t('rec.devices')} value={s.devices.length} />
          </div>
          {first && (
            <div className="mt-4">
              <Trace buffer={first.buffers.ppg} channels={[{ index: 0, color: 'var(--ch-ppg)' }]} windowS={10} height={140}
                ariaLabel={t('monitor.ppg.title')} emptyText={first.rawOn ? t('signals.waiting') : t('rec.noStream')} />
            </div>
          )}
          {s.devices.some((d) => mgr.get(d.id)?.state !== 'connected') && (
            <div className="mt-3"><Callout tone="warn">{t('rec.deviceLost')}</Callout></div>
          )}
        </Panel>

        {proto.stages.length > 0 && (
          <Panel title={t('rec.protocol')} subtitle={t(`protocol.${proto.id}` as MessageKey)}>
            <ol className="flex flex-wrap gap-2">
              {proto.stages.map((st, i) => (
                <li key={st.key + i} className={`rounded-lg border px-3 py-2 text-xs ${i === stageIdx ? 'border-accent bg-accent/10 text-fg' : i < stageIdx ? 'border-line text-faint line-through' : 'border-line text-muted'}`}>
                  <div className="font-medium">{i + 1}. {t(`stage.${st.key}` as MessageKey)}</div>
                  <div className="num">{st.durationS ? fmtDuration(st.durationS) : '—'}</div>
                </li>
              ))}
            </ol>
            <div className="mt-3 flex items-center gap-3">
              {stage && (
                <span className="num text-2xl font-semibold">{remaining !== null ? fmtDuration(Math.max(0, remaining)) : fmtDuration(stageElapsed)}</span>
              )}
              {finished ? <Badge tone="ok">{t('rec.protocolDone')}</Badge> : stageIdx < proto.stages.length - 1 && (
                <Button size="sm" icon={<SkipForward size={13} />} onClick={() => rec.startStage(proto.stages[stageIdx + 1].key)}>{t('rec.nextStage')}</Button>
              )}
            </div>
            {proto.id === 'paced' && stage?.name === 'paced6' && <PacedBreathing />}
          </Panel>
        )}
      </div>

      <div className="space-y-4">
        <Panel title={t('rec.markers')} subtitle={t('rec.markersHint')}>
          <div className="grid grid-cols-1 gap-1.5">
            {MARKERS.map((m, i) => (
              <Button key={m} className="justify-start" icon={<Flag size={13} />} onClick={() => mark(t(m))}>
                <span className="num mr-1 text-faint">{i + 1}</span>{t(m)}
              </Button>
            ))}
          </div>
          <form className="mt-2 flex gap-2" onSubmit={(e) => { e.preventDefault(); if (custom.trim()) { mark(custom.trim()); setCustom(''); } }}>
            <input className={inputClass} value={custom} onChange={(e) => setCustom(e.target.value)} placeholder={t('rec.customMarker')} aria-label={t('rec.customMarker')} />
            <Button type="submit">{t('common.add')}</Button>
          </form>
          {lastMarker && <p className="mt-2 text-xs text-muted">{t('rec.lastMarker')}: <span className="text-fg">{lastMarker.label}</span></p>}
        </Panel>
        <Panel title={t('rec.ema.title')} subtitle={t('rec.ema.question')}>
          <div className="flex gap-1.5">
            {[1, 2, 3, 4, 5].map((v) => (
              <Button key={v} className="num flex-1" onClick={() => rec.answerEma(t('rec.ema.question'), v)}>{v}</Button>
            ))}
          </div>
          <div className="mt-1 flex justify-between text-[11px] text-faint"><span>{t('rec.ema.low')}</span><span>{t('rec.ema.high')}</span></div>
          {s.ema.length > 0 && <p className="mt-2 text-xs text-muted">{t('rec.ema.count', { n: s.ema.length })}</p>}
        </Panel>
      </div>
    </div>
  );
}

/** Guia visual de respiração a 6 ciclos/min (5 s inspirar, 5 s expirar). */
function PacedBreathing() {
  const { t } = useI18n();
  const now = useTick(100);
  const phase = ((now / 1000) % 10) / 10;
  const inhale = phase < 0.5;
  const scale = inhale ? 0.55 + 0.45 * (phase / 0.5) : 1 - 0.45 * ((phase - 0.5) / 0.5);
  return (
    <div className="mt-4 flex items-center gap-4">
      <div className="flex h-24 w-24 items-center justify-center">
        <div className="rounded-full border-2 border-accent bg-accent/15" style={{ width: `${scale * 96}px`, height: `${scale * 96}px` }} />
      </div>
      <div className="text-sm font-medium">{inhale ? t('rec.inhale') : t('rec.exhale')}</div>
    </div>
  );
}

function NewSession({ onStarted }: { onStarted: () => void }) {
  const { t } = useI18n();
  const rec = useRecorder();
  const { devices } = useDevices();
  const [participant, setParticipant] = useState(randomId);
  const [protocol, setProtocol] = useState('rest5');
  const [notes, setNotes] = useState('');
  const [selected, setSelected] = useState<string[]>(() => devices.map((d) => d.id));
  const [stream, setStream] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const looksLikeName = /\s/.test(participant.trim()) && /[a-zà-ú]{3,}/i.test(participant);

  const start = async () => {
    setError(null);
    try {
      const ids = selected.filter((id) => devices.some((d) => d.id === id));
      if (stream) {
        for (const id of ids) if (!manager.get(id)?.rawOn) await manager.startRaw(id);
      }
      await rec.start({ participant, protocol, notes, deviceIds: ids });
      const first = PROTOCOLS.find((p) => p.id === protocol)!.stages[0];
      if (first) rec.startStage(first.key);
      onStarted();
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    }
  };

  return (
    <Panel title={t('sessions.new.title')} subtitle={t('sessions.new.subtitle')}>
      <div className="grid gap-4 md:grid-cols-2">
        <Field label={t('sessions.new.participant')} hint={t('sessions.new.participantHint')}>
          <div className="flex gap-2">
            <input className={inputClass + ' num'} value={participant} onChange={(e) => setParticipant(e.target.value)} />
            <Button icon={<Shuffle size={14} />} onClick={() => setParticipant(randomId())} aria-label={t('sessions.new.generate')} />
          </div>
        </Field>
        <Field label={t('sessions.new.protocol')} hint={t(`protocol.${protocol}.desc` as MessageKey)}>
          <select className={inputClass} value={protocol} onChange={(e) => setProtocol(e.target.value)}>
            {PROTOCOLS.map((p) => <option key={p.id} value={p.id}>{t(`protocol.${p.id}` as MessageKey)}</option>)}
          </select>
        </Field>
        <Field label={t('sessions.new.devices')}>
          <div className="space-y-1">
            {devices.length === 0 && <p className="text-xs text-faint">{t('sessions.new.noDevices')}</p>}
            {devices.map((d) => (
              <label key={d.id} className="flex items-center gap-2 text-[13px]">
                <input type="checkbox" checked={selected.includes(d.id)}
                  onChange={(e) => setSelected(e.target.checked ? [...selected, d.id] : selected.filter((x) => x !== d.id))} />
                {d.info.name} {d.simulated && <Badge tone="warn">{t('common.simulated')}</Badge>}
              </label>
            ))}
            <label className="mt-2 flex items-center gap-2 text-[13px] text-muted">
              <input type="checkbox" checked={stream} onChange={(e) => setStream(e.target.checked)} />
              {t('sessions.new.autoStream')}
            </label>
          </div>
        </Field>
        <Field label={t('sessions.new.notes')}>
          <textarea className={inputClass + ' h-20 py-2'} value={notes} onChange={(e) => setNotes(e.target.value)} />
        </Field>
      </div>
      {looksLikeName && <div className="mt-3"><Callout tone="warn">{t('sessions.new.nameWarning')}</Callout></div>}
      <div className="mt-3"><Callout>{t('sessions.new.ethics')}</Callout></div>
      {error && <div className="mt-3"><Callout tone="bad">{error}</Callout></div>}
      <div className="mt-4">
        <Button variant="primary" icon={<Circle size={14} />} disabled={selected.length === 0 || devices.length === 0} onClick={start}>{t('sessions.new.start')}</Button>
      </div>
    </Panel>
  );
}

export function SessionsView() {
  const { t, locale } = useI18n();
  const rec = useRecorder();
  const [list, setList] = useState<SessionMeta[]>([]);
  const [busy, setBusy] = useState<string | null>(null);
  const recording = rec.isRecording();

  const load = useCallback(() => {
    getAll<SessionMeta>('sessions').then((xs) => setList(xs.sort((a, b) => b.startedAt - a.startedAt))).catch(() => undefined);
  }, []);
  useEffect(() => { load(); }, [load, recording]);

  const exportZip = async (m: SessionMeta) => {
    setBusy(m.id);
    try {
      const samples = await loadSessionSamples(m.id);
      const cals: Record<string, AccelCalibrationRecord | null> = {};
      for (const d of m.devices) cals[d.id] = (await get<AccelCalibrationRecord>('calibrations', d.id)) ?? null;
      const bytes = buildSessionZip(m, samples, cals);
      download(`ringlab-session-${m.participant || 'anon'}-${fileStamp(new Date(m.startedAt))}.zip`, bytes, 'application/zip');
    } finally {
      setBusy(null);
    }
  };

  const rows = useMemo(() => list.filter((m) => m.endedAt !== null || m.id !== rec.current()?.id), [list, rec]);

  return (
    <div className="space-y-4">
      {recording ? <Recording /> : <NewSession onStarted={load} />}
      <Panel title={t('sessions.list.title')} subtitle={t('sessions.list.subtitle')} bodyClassName="p-2">
        {rows.length === 0 ? (
          <Empty title={t('sessions.list.empty')} />
        ) : (
          <Table
            numericFrom={3}
            head={[t('sessions.list.date'), t('sessions.list.participant'), t('sessions.list.protocol'), t('sessions.list.duration'), t('rec.samples'), t('rec.markers'), '']}
            rows={rows.map((m) => [
              fmtDateTime(m.startedAt, locale),
              <span className="num">{m.participant || '—'}</span>,
              t(`protocol.${m.protocol}` as MessageKey),
              m.endedAt ? fmtDuration((m.endedAt - m.startedAt) / 1000) : <Badge tone="warn">{t('sessions.list.incomplete')}</Badge>,
              m.sampleCount.toLocaleString(locale),
              m.markers.length,
              <span className="flex justify-end gap-1.5">
                <Button size="sm" icon={<Download size={13} />} disabled={busy === m.id} onClick={() => void exportZip(m)}>{busy === m.id ? '…' : 'ZIP'}</Button>
                <Button size="sm" variant="ghost" aria-label={t('common.delete')} icon={<Trash2 size={13} />}
                  onClick={() => { if (confirm(t('sessions.list.deleteConfirm'))) void deleteSession(m.id).then(load); }} />
              </span>,
            ])}
          />
        )}
        <p className="px-2 pt-2 text-[11px] text-faint">{t('sessions.list.formats')}</p>
      </Panel>
    </div>
  );
}
