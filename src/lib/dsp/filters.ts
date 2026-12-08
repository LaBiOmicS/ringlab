/**
 * Filtros IIR Butterworth (seções biquad, forma direta II transposta) e
 * filtragem de fase zero (filtfilt).
 *
 * Projeto pela transformação bilinear com pré-distorção (equivalente às
 * fórmulas do "Audio EQ Cookbook" de R. Bristow-Johnson). Ordem N par vira
 * N/2 biquads com os Q dos pares de polos de Butterworth; ordem ímpar acrescenta
 * uma seção de 1ª ordem.
 */

/** Seção de 2ª ordem normalizada (a0 = 1). Seções de 1ª ordem têm b2 = a2 = 0. */
export interface Biquad {
  b0: number;
  b1: number;
  b2: number;
  a1: number;
  a2: number;
}

export type FilterKind = 'lowpass' | 'highpass';

function validateCutoff(fc: number, fs: number, what = 'corte'): void {
  if (!Number.isFinite(fs) || fs <= 0) throw new Error(`Filtro: taxa de amostragem inválida (${fs} Hz)`);
  if (!Number.isFinite(fc) || fc <= 0) throw new Error(`Filtro: frequência de ${what} deve ser > 0 (recebido ${fc} Hz)`);
  if (fc >= fs / 2) {
    throw new Error(`Filtro: frequência de ${what} (${fc} Hz) deve ser menor que Nyquist (${fs / 2} Hz para fs=${fs} Hz)`);
  }
}

/** Biquad de 2ª ordem com fator de qualidade Q (Q = 1/√2 → Butterworth de 2ª ordem). */
export function designBiquad(kind: FilterKind, fc: number, fs: number, q = Math.SQRT1_2): Biquad {
  validateCutoff(fc, fs);
  const w0 = (2 * Math.PI * fc) / fs;
  const cw = Math.cos(w0);
  const alpha = Math.sin(w0) / (2 * q);
  const a0 = 1 + alpha;
  let b0: number, b1: number, b2: number;
  if (kind === 'lowpass') {
    b0 = (1 - cw) / 2;
    b1 = 1 - cw;
    b2 = (1 - cw) / 2;
  } else {
    b0 = (1 + cw) / 2;
    b1 = -(1 + cw);
    b2 = (1 + cw) / 2;
  }
  return { b0: b0 / a0, b1: b1 / a0, b2: b2 / a0, a1: (-2 * cw) / a0, a2: (1 - alpha) / a0 };
}

function designFirstOrder(kind: FilterKind, fc: number, fs: number): Biquad {
  validateCutoff(fc, fs);
  const k = Math.tan((Math.PI * fc) / fs);
  const a1 = (k - 1) / (k + 1);
  if (kind === 'lowpass') return { b0: k / (1 + k), b1: k / (1 + k), b2: 0, a1, a2: 0 };
  return { b0: 1 / (1 + k), b1: -1 / (1 + k), b2: 0, a1, a2: 0 };
}

/** Butterworth de ordem `order` (1..8) como cascata de seções. */
export function designButterworth(kind: FilterKind, fc: number, fs: number, order = 2): Biquad[] {
  if (!Number.isInteger(order) || order < 1 || order > 8) {
    throw new Error(`Filtro: ordem deve ser inteira entre 1 e 8 (recebido ${order})`);
  }
  validateCutoff(fc, fs);
  const sections: Biquad[] = [];
  const pairs = Math.floor(order / 2);
  for (let k = 1; k <= pairs; k++) {
    const q = 1 / (2 * Math.sin(((2 * k - 1) * Math.PI) / (2 * order)));
    sections.push(designBiquad(kind, fc, fs, q));
  }
  if (order % 2 === 1) sections.push(designFirstOrder(kind, fc, fs));
  return sections;
}

export const designLowpass = (fc: number, fs: number, order = 2): Biquad[] => designButterworth('lowpass', fc, fs, order);
export const designHighpass = (fc: number, fs: number, order = 2): Biquad[] => designButterworth('highpass', fc, fs, order);

/** Ganho DC de uma seção (H(z=1)). */
function dcGain(s: Biquad): number {
  return (s.b0 + s.b1 + s.b2) / (1 + s.a1 + s.a2);
}

/**
 * Filtra `x` pela cascata (causal). `x0` opcional: inicia cada seção no regime
 * permanente correspondente a uma entrada constante igual a x0 (como lfilter_zi).
 */
export function sosfilt(sos: Biquad[], x: ArrayLike<number>, x0?: number): Float64Array {
  let y = Float64Array.from(x);
  let level = x0;
  for (const s of sos) {
    const out = new Float64Array(y.length);
    let z1 = 0;
    let z2 = 0;
    if (level !== undefined) {
      const yss = dcGain(s) * level;
      z1 = yss - s.b0 * level;
      z2 = s.b2 * level - s.a2 * yss;
      level = yss;
    }
    for (let i = 0; i < y.length; i++) {
      const xi = y[i];
      const yi = s.b0 * xi + z1;
      z1 = s.b1 * xi - s.a1 * yi + z2;
      z2 = s.b2 * xi - s.a2 * yi;
      out[i] = yi;
    }
    y = out;
  }
  return y;
}

/**
 * Filtragem de fase zero (ida e volta), com extensão por reflexão ímpar nas
 * bordas (2·x[0] − x[k]) e estado inicial em regime permanente, como
 * scipy.signal.sosfiltfilt. `padlen` padrão = 3·(2·nSeções + 1), limitado a n−1.
 */
export function filtfilt(sos: Biquad[], x: ArrayLike<number>, padlen?: number): Float64Array {
  const n = x.length;
  if (n === 0) return new Float64Array(0);
  if (n === 1) return Float64Array.of(x[0] * sos.reduce((g, s) => g * dcGain(s), 1));
  const p = Math.max(0, Math.min(n - 1, Math.round(padlen ?? 3 * (2 * sos.length + 1))));
  const ext = new Float64Array(n + 2 * p);
  for (let i = 0; i < p; i++) ext[i] = 2 * x[0] - x[p - i];
  for (let i = 0; i < n; i++) ext[p + i] = x[i];
  for (let i = 0; i < p; i++) ext[p + n + i] = 2 * x[n - 1] - x[n - 2 - i];
  const fwd = sosfilt(sos, ext, ext[0]);
  fwd.reverse();
  const bwd = sosfilt(sos, fwd, fwd[0]);
  bwd.reverse();
  return bwd.slice(p, p + n);
}

/** Padding padrão para filtros que incluem um passa-altas: ~3 períodos do corte inferior. */
function defaultPad(fs: number, lowHz: number, n: number): number {
  return Math.min(n - 1, Math.ceil((3 * fs) / lowHz));
}

export function lowpass(x: ArrayLike<number>, fs: number, fc: number, order = 2): Float64Array {
  return filtfilt(designLowpass(fc, fs, order), x);
}

export function highpass(x: ArrayLike<number>, fs: number, fc: number, order = 2): Float64Array {
  return filtfilt(designHighpass(fc, fs, order), x, defaultPad(fs, fc, x.length));
}

/**
 * Passa-faixa de fase zero: cascata passa-altas(lowHz) + passa-baixas(highHz),
 * cada um Butterworth de ordem `order` (a ordem efetiva dobra com o filtfilt).
 */
export function bandpass(x: ArrayLike<number>, fs: number, lowHz: number, highHz: number, order = 2): Float64Array {
  validateCutoff(lowHz, fs, 'corte inferior');
  validateCutoff(highHz, fs, 'corte superior');
  if (lowHz >= highHz) throw new Error(`Filtro: corte inferior (${lowHz} Hz) deve ser menor que o superior (${highHz} Hz)`);
  const sos = [...designHighpass(lowHz, fs, order), ...designLowpass(highHz, fs, order)];
  return filtfilt(sos, x, defaultPad(fs, lowHz, x.length));
}

/** Remove a média. */
export function removeMean(x: ArrayLike<number>): Float64Array {
  const n = x.length;
  let m = 0;
  for (let i = 0; i < n; i++) m += x[i];
  m = n ? m / n : 0;
  const y = new Float64Array(n);
  for (let i = 0; i < n; i++) y[i] = x[i] - m;
  return y;
}

/** Remove a tendência linear (mínimos quadrados). */
export function detrend(x: ArrayLike<number>): Float64Array {
  const n = x.length;
  if (n < 2) return removeMean(x);
  const tm = (n - 1) / 2;
  let ym = 0;
  for (let i = 0; i < n; i++) ym += x[i];
  ym /= n;
  let sxy = 0;
  let sxx = 0;
  for (let i = 0; i < n; i++) {
    sxy += (i - tm) * (x[i] - ym);
    sxx += (i - tm) * (i - tm);
  }
  const slope = sxy / sxx;
  const y = new Float64Array(n);
  for (let i = 0; i < n; i++) y[i] = x[i] - ym - slope * (i - tm);
  return y;
}

/** Resposta em magnitude |H(f)| da cascata (útil para testes e para a UI). */
export function magnitudeResponse(sos: Biquad[], f: number, fs: number): number {
  const w = (2 * Math.PI * f) / fs;
  let mag = 1;
  for (const s of sos) {
    // H(e^{jw}) = (b0 + b1 e^{-jw} + b2 e^{-2jw}) / (1 + a1 e^{-jw} + a2 e^{-2jw})
    const nr = s.b0 + s.b1 * Math.cos(w) + s.b2 * Math.cos(2 * w);
    const ni = -s.b1 * Math.sin(w) - s.b2 * Math.sin(2 * w);
    const dr = 1 + s.a1 * Math.cos(w) + s.a2 * Math.cos(2 * w);
    const di = -s.a1 * Math.sin(w) - s.a2 * Math.sin(2 * w);
    mag *= Math.hypot(nr, ni) / Math.hypot(dr, di);
  }
  return mag;
}
