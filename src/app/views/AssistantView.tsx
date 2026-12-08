import { useEffect, useRef, useState } from 'react';
import { BrainCircuit, Cpu, Send, Square } from 'lucide-react';
import { createNanoSession, nanoAvailability, type NanoAvailability } from '../../lib/ai/nano';
import { getAll, range, sleepRange, type HrPoint, type HrvPoint, type SessionMeta, type Spo2Point, type StepsPoint } from '../../lib/store/db';
import { useI18n, type MessageKey } from '../i18n';
import { Badge, Button, Callout, Panel, inputClass } from '../ui';

const DAY = 86400000;

function stats(xs: number[]) {
  if (!xs.length) return null;
  const s = [...xs].sort((a, b) => a - b);
  const q = (p: number) => s[Math.round(p * (s.length - 1))];
  return { n: s.length, min: s[0], p5: q(0.05), median: q(0.5), max: s[s.length - 1], mean: s.reduce((a, b) => a + b, 0) / s.length };
}

/** Resumo numérico dos últimos 7 dias (em inglês, idioma de entrada do modelo). */
async function buildContext(): Promise<string> {
  const to = Date.now();
  const from = to - 7 * DAY;
  const [hr, steps, hrv, spo2, sleep, sessions] = await Promise.all([
    range<HrPoint>('hr', from, to), range<StepsPoint>('steps', from, to), range<HrvPoint>('hrv', from, to),
    range<Spo2Point>('spo2', from, to), sleepRange(from - DAY, to), getAll<SessionMeta>('sessions'),
  ]);
  const lines: string[] = ['Data from the last 7 days (stored locally):'];
  const h = stats(hr.map((x) => x.bpm));
  lines.push(h ? `- Heart rate (firmware log, ${h.n} readings): p5 ${h.p5}, median ${h.median}, max ${h.max} bpm.` : '- Heart rate: no data.');
  const byDay = new Map<string, number>();
  for (const s of steps) byDay.set(new Date(s.ts).toISOString().slice(0, 10), (byDay.get(new Date(s.ts).toISOString().slice(0, 10)) ?? 0) + s.steps);
  lines.push(byDay.size ? `- Steps per day: ${[...byDay.entries()].sort().map(([d, n]) => `${d}: ${n}`).join('; ')}.` : '- Steps: no data.');
  if (sleep.length) {
    for (const n of sleep.sort((a, b) => a.startTs - b.startTs)) {
      const m = (k: string) => n.stages.filter((s) => s.stage === k).reduce((a, b) => a + b.durationMin, 0);
      lines.push(`- Sleep ending ${n.date}: deep ${m('deep')} min, light ${m('light')} min, REM ${m('rem')} min, awake ${m('awake')} min.`);
    }
  } else lines.push('- Sleep: no data.');
  const o = stats(spo2.map((x) => x.min));
  lines.push(o ? `- SpO2 hourly minimum: median ${o.median}%, lowest ${o.min}% (${o.n} hours).` : '- SpO2: no data.');
  const v = stats(hrv.map((x) => x.hrv));
  lines.push(v ? `- HRV index (firmware proxy, not clinical RMSSD): median ${v.median}, range ${v.min}–${v.max} (${v.n} values).` : '- HRV index: no data.');
  lines.push(`- Research sessions recorded: ${sessions.length}.`);
  return lines.join('\n');
}

const PRESETS: MessageKey[] = ['ai.preset.week', 'ai.preset.quality', 'ai.preset.protocol'];

export function AssistantView() {
  const { t, lang } = useI18n();
  const [avail, setAvail] = useState<NanoAvailability | null>(null);
  const [context, setContext] = useState('');
  const [question, setQuestion] = useState('');
  const [answer, setAnswer] = useState('');
  const [busy, setBusy] = useState(false);
  const [progress, setProgress] = useState<number | null>(null);
  const [error, setError] = useState<string | null>(null);
  const abortRef = useRef<AbortController | null>(null);

  useEffect(() => {
    void nanoAvailability().then(setAvail);
    void buildContext().then(setContext).catch(() => setContext(''));
  }, []);

  const languageName = lang === 'pt-BR' ? 'Brazilian Portuguese' : lang === 'es' ? 'Spanish' : 'English';

  const ask = async (q: string) => {
    if (!q.trim()) return;
    setBusy(true);
    setAnswer('');
    setError(null);
    const ctrl = new AbortController();
    abortRef.current = ctrl;
    try {
      const session = await createNanoSession((f) => setProgress(f));
      setProgress(null);
      const prompt = `${context}\n\nQuestion: ${q}\n\nAnswer in ${languageName}.`;
      let text = '';
      for await (const chunk of session.promptStreaming(prompt, { signal: ctrl.signal })) {
        // Versões antigas devolviam o texto acumulado; as atuais, só o trecho novo.
        text = chunk.startsWith(text) && text.length > 0 ? chunk : text + chunk;
        setAnswer(text);
      }
      session.destroy();
      setAvail('available');
    } catch (e) {
      if (!ctrl.signal.aborted) setError(e instanceof Error ? e.message : String(e));
    } finally {
      setBusy(false);
      abortRef.current = null;
    }
  };

  const canUse = avail === 'available' || avail === 'downloadable' || avail === 'downloading';

  return (
    <div className="grid gap-4 xl:grid-cols-[1.3fr_1fr]">
      <Panel
        title={t('ai.title')}
        subtitle={t('ai.subtitle')}
        actions={avail && <Badge tone={avail === 'available' ? 'ok' : canUse ? 'accent' : 'neutral'}>{t(`ai.status.${avail}` as MessageKey)}</Badge>}
      >
        {!canUse && avail !== null && (
          <Callout tone="neutral" title={t('ai.unavailable.title')}>{t('ai.unavailable.body')}</Callout>
        )}
        {canUse && (
          <div className="space-y-3">
            {avail !== 'available' && <Callout tone="accent">{t('ai.download')}</Callout>}
            <div className="flex flex-wrap gap-2">
              {PRESETS.map((p) => (
                <Button key={p} size="sm" disabled={busy} onClick={() => { setQuestion(t(p)); void ask(t(p)); }}>{t(p)}</Button>
              ))}
            </div>
            <form className="flex gap-2" onSubmit={(e) => { e.preventDefault(); void ask(question); }}>
              <input className={inputClass} value={question} onChange={(e) => setQuestion(e.target.value)} placeholder={t('ai.placeholder')} aria-label={t('ai.placeholder')} />
              {busy ? (
                <Button variant="danger" icon={<Square size={14} />} onClick={() => abortRef.current?.abort()}>{t('common.stop')}</Button>
              ) : (
                <Button type="submit" variant="primary" icon={<Send size={14} />}>{t('ai.ask')}</Button>
              )}
            </form>
            {progress !== null && <p className="text-xs text-muted">{t('ai.downloading', { p: Math.round(progress * 100) })}</p>}
            {error && <Callout tone="bad">{error}</Callout>}
            {(answer || busy) && (
              <div className="whitespace-pre-wrap rounded-lg border border-line bg-panel-2 p-3 text-[13px] leading-relaxed">
                {answer || <span className="text-faint">{t('ai.thinking')}</span>}
              </div>
            )}
          </div>
        )}
        <p className="mt-4 flex items-start gap-2 text-[11px] text-faint"><Cpu size={13} className="mt-px shrink-0" />{t('ai.privacy')}</p>
      </Panel>
      <Panel title={t('ai.context.title')} subtitle={t('ai.context.subtitle')}>
        <pre className="num max-h-[28rem] overflow-auto whitespace-pre-wrap text-[11.5px] leading-relaxed text-muted">{context || '…'}</pre>
        <p className="mt-3 flex items-start gap-2 text-[11px] text-faint"><BrainCircuit size={13} className="mt-px shrink-0" />{t('ai.context.note')}</p>
      </Panel>
    </div>
  );
}
