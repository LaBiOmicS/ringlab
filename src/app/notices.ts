import { POSES } from '../lib/calibration';
import type { Notice } from '../lib/dsp/notices';
import type { MessageKey, T } from './i18n';

/** Traduz um código de aviso dos módulos de DSP/calibração. */
export function noticeText(t: T, n: Notice): string {
  const vars: Record<string, string | number> = {};
  for (const [k, v] of Object.entries(n.params ?? {})) {
    if (k === 'pose') vars.pose = POSES[v] ?? String(v);
    else if (k === 'axisIndex') vars.axis = 'xyz'[v] ?? String(v);
    else if (k === 'fraction' || k === 'deviation') vars[k] = `${Math.round(v * 100)}%`;
    else vars[k] = Number.isFinite(v) ? (Math.abs(v) >= 10 ? Math.round(v) : Math.round(v * 100) / 100) : '—';
  }
  return t(`warn.${n.code}` as MessageKey, vars);
}
