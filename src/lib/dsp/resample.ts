/**
 * Reamostragem para grade uniforme.
 *
 * Os timestamps vindos do anel são de CHEGADA no navegador (ms epoch, com
 * fração), com jitter e perdas ocasionais. Aqui ordenamos, fundimos timestamps
 * duplicados (média dos valores) e interpolamos linearmente numa grade
 * uniforme que começa em tMs[0] (após ordenação).
 */

export interface Gap {
  /** Início da lacuna, em segundos desde t0Ms */
  startS: number;
  /** Fim da lacuna, em segundos desde t0Ms */
  endS: number;
}

export interface ResampleOptions {
  /** Intervalos sem amostras maiores que isto (s) são interpolados mas reportados em `gaps`. Padrão 1 s. */
  maxGapS?: number;
}

export interface ResampleResult {
  /** Instante (ms epoch) da primeira amostra da grade */
  t0Ms: number;
  fs: number;
  values: Float64Array;
  gaps: Gap[];
}

/** Ordena pares (t, v), descarta não finitos e funde timestamps idênticos pela média. */
export function sortAndMerge(tMs: ArrayLike<number>, values: ArrayLike<number>): { t: number[]; v: number[] } {
  if (tMs.length !== values.length) {
    throw new Error(`resample: tMs (${tMs.length}) e values (${values.length}) têm tamanhos diferentes`);
  }
  const idx: number[] = [];
  for (let i = 0; i < tMs.length; i++) {
    if (Number.isFinite(tMs[i]) && Number.isFinite(values[i])) idx.push(i);
  }
  idx.sort((a, b) => tMs[a] - tMs[b] || a - b);
  const t: number[] = [];
  const v: number[] = [];
  let i = 0;
  while (i < idx.length) {
    const ti = tMs[idx[i]];
    let sum = 0;
    let n = 0;
    while (i < idx.length && tMs[idx[i]] === ti) {
      sum += values[idx[i]];
      n++;
      i++;
    }
    t.push(ti);
    v.push(sum / n);
  }
  return { t, v };
}

/**
 * Estima a taxa de amostragem (Hz) a partir dos timestamps de chegada.
 * Usa a mediana dos intervalos positivos; se muitos intervalos forem zero
 * (notificações BLE em rajada), usa n/duração. Retorna null se impossível.
 */
export function estimateSampleRate(tMs: ArrayLike<number>): number | null {
  const t = Array.from(tMs).filter(Number.isFinite).sort((a, b) => a - b);
  if (t.length < 3) return null;
  const diffs: number[] = [];
  let zeros = 0;
  for (let i = 1; i < t.length; i++) {
    const d = t[i] - t[i - 1];
    if (d > 0) diffs.push(d);
    else zeros++;
  }
  const span = t[t.length - 1] - t[0];
  if (span <= 0) return null;
  if (zeros > 0.2 * (t.length - 1) || diffs.length === 0) {
    return ((t.length - 1) / span) * 1000;
  }
  diffs.sort((a, b) => a - b);
  const m = diffs.length;
  const med = m % 2 ? diffs[(m - 1) / 2] : (diffs[m / 2 - 1] + diffs[m / 2]) / 2;
  return 1000 / med;
}

/**
 * Interpola linearmente (tMs, values) numa grade uniforme de taxa `fs` a
 * partir do primeiro timestamp. Lacunas > maxGapS são preenchidas por
 * interpolação linear e listadas em `gaps`.
 */
export function resampleUniform(
  tMs: ArrayLike<number>,
  values: ArrayLike<number>,
  fs: number,
  opts: ResampleOptions = {},
): ResampleResult {
  if (!(fs > 0) || !Number.isFinite(fs)) throw new Error(`resample: fs inválida (${fs})`);
  const maxGapS = opts.maxGapS ?? 1;
  const { t, v } = sortAndMerge(tMs, values);
  if (t.length === 0) return { t0Ms: NaN, fs, values: new Float64Array(0), gaps: [] };
  const t0 = t[0];
  if (t.length === 1) return { t0Ms: t0, fs, values: Float64Array.of(v[0]), gaps: [] };

  const gaps: Gap[] = [];
  for (let i = 1; i < t.length; i++) {
    const dS = (t[i] - t[i - 1]) / 1000;
    if (dS > maxGapS) gaps.push({ startS: (t[i - 1] - t0) / 1000, endS: (t[i] - t0) / 1000 });
  }

  const durS = (t[t.length - 1] - t0) / 1000;
  const n = Math.floor(durS * fs + 1e-9) + 1;
  const out = new Float64Array(n);
  let j = 0;
  for (let k = 0; k < n; k++) {
    const tk = t0 + (k / fs) * 1000;
    while (j < t.length - 2 && t[j + 1] < tk) j++;
    const ta = t[j];
    const tb = t[j + 1];
    const a = tb > ta ? (tk - ta) / (tb - ta) : 0;
    const aa = a < 0 ? 0 : a > 1 ? 1 : a;
    out[k] = v[j] + aa * (v[j + 1] - v[j]);
  }
  return { t0Ms: t0, fs, values: out, gaps };
}
