import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { MESSAGES } from './messages';
import { PROTOCOLS } from '../lib/state/recorder';
import { PPG_WARNING_CODES } from '../lib/dsp';
import { ACCEL_WARNING_CODES } from '../lib/calibration';

const dir = join(__dirname);
function files(d: string): string[] {
  return readdirSync(d).flatMap((f) => {
    const p = join(d, f);
    return statSync(p).isDirectory() ? files(p) : /\.tsx?$/.test(f) && !f.endsWith('.test.ts') ? [p] : [];
  });
}
const source = files(dir).map((f) => readFileSync(f, 'utf8')).join('\n');
const keys = new Set(Object.keys(MESSAGES['pt-BR']));

describe('i18n do app', () => {
  it('os três idiomas têm as mesmas chaves e nenhum texto vazio', () => {
    for (const lang of ['en', 'es'] as const) {
      expect(Object.keys(MESSAGES[lang]).sort()).toEqual([...keys].sort());
    }
    for (const dict of Object.values(MESSAGES)) for (const v of Object.values(dict)) expect(v.trim()).not.toBe('');
  });

  it('toda chave literal usada no código existe', () => {
    const used = new Set<string>();
    for (const m of source.matchAll(/\bt\(\s*'([a-z][\w.-]+)'/g)) used.add(m[1]);
    for (const m of source.matchAll(/(?:label|group|key): '([a-z]+\.[\w.]+)'/g)) used.add(m[1]);
    for (const m of source.matchAll(/'(marker\.\w+|ai\.preset\.\w+)'/g)) used.add(m[1]);
    const missing = [...used].filter((k) => !keys.has(k));
    expect(missing).toEqual([]);
  });

  it('chaves montadas dinamicamente existem', () => {
    const dynamic = [
      ...['connected', 'reconnecting', 'disconnected'].map((s) => `conn.${s}`),
      ...['unsupported-browser', 'cancelled', 'not-qring', 'gatt-failed'].map((c) => `connect.error.${c}`),
      ...['unsupported', 'unavailable', 'downloadable', 'downloading', 'available'].map((s) => `ai.status.${s}`),
      ...['x', 'y', 'z'].map((a) => `cal.pose.${a}`),
      ...['time', 'battery', 'hr', 'steps', 'hrv', 'sleep', 'spo2'].map((i) => `history.item.${i}`),
      ...['deep', 'light', 'rem', 'awake'].map((s) => `sleep.${s}`),
      ...['ppg', 'accel', 'spo2raw'].map((c) => `signals.ch.${c}`),
      ...PROTOCOLS.flatMap((p) => [`protocol.${p.id}`, `protocol.${p.id}.desc`, ...p.stages.map((s) => `stage.${s.key}`)]),
      ...[...PPG_WARNING_CODES, ...ACCEL_WARNING_CODES].map((c) => `warn.${c}`),
      ...['flatline', 'clipped', 'few-beats', 'implausible', 'low-correlation'].map((c) => `warn.${c}`),
    ];
    expect(dynamic.filter((k) => !keys.has(k))).toEqual([]);
  });
});
