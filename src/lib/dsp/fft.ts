/**
 * FFT radix-2 (Cooley–Tukey iterativa, in-place), periodograma com janela de
 * Hann e busca de frequência dominante numa faixa.
 */

export function nextPow2(n: number): number {
  let p = 1;
  while (p < n) p *= 2;
  return p;
}

/** FFT in-place. `re` e `im` devem ter o mesmo comprimento, potência de 2. */
export function fftInPlace(re: Float64Array, im: Float64Array): void {
  const n = re.length;
  if (im.length !== n) throw new Error('fft: re e im com tamanhos diferentes');
  if (n <= 1) return;
  if ((n & (n - 1)) !== 0) throw new Error(`fft: comprimento ${n} não é potência de 2`);
  // reordenação por bit reverso
  for (let i = 1, j = 0; i < n; i++) {
    let bit = n >> 1;
    for (; j & bit; bit >>= 1) j ^= bit;
    j ^= bit;
    if (i < j) {
      let t = re[i]; re[i] = re[j]; re[j] = t;
      t = im[i]; im[i] = im[j]; im[j] = t;
    }
  }
  for (let len = 2; len <= n; len <<= 1) {
    const ang = (-2 * Math.PI) / len;
    const wr = Math.cos(ang);
    const wi = Math.sin(ang);
    const half = len >> 1;
    for (let i = 0; i < n; i += len) {
      let cr = 1;
      let ci = 0;
      for (let k = 0; k < half; k++) {
        const ar = re[i + k + half];
        const ai = im[i + k + half];
        const tr = ar * cr - ai * ci;
        const ti = ar * ci + ai * cr;
        re[i + k + half] = re[i + k] - tr;
        im[i + k + half] = im[i + k] - ti;
        re[i + k] += tr;
        im[i + k] += ti;
        const ncr = cr * wr - ci * wi;
        ci = cr * wi + ci * wr;
        cr = ncr;
      }
    }
  }
}

/** FFT de sinal real com zero-padding até potência de 2 (ou `nfft`). */
export function fft(x: ArrayLike<number>, nfft?: number): { re: Float64Array; im: Float64Array } {
  const n = nextPow2(Math.max(nfft ?? 0, x.length, 1));
  const re = new Float64Array(n);
  const im = new Float64Array(n);
  for (let i = 0; i < x.length; i++) re[i] = x[i];
  fftInPlace(re, im);
  return { re, im };
}

export interface PeriodogramOptions {
  /** 'hann' (padrão) ou 'none' */
  window?: 'hann' | 'none';
  /** Tamanho mínimo da FFT (zero-padding); arredondado para potência de 2 */
  nfft?: number;
  /** Remove a média antes (padrão true) */
  removeMean?: boolean;
}

export interface Periodogram {
  freqs: Float64Array;
  /** Densidade espectral de potência unilateral (unidades²/Hz) */
  power: Float64Array;
}

/** Periodograma unilateral (PSD) com janela de Hann. */
export function periodogram(x: ArrayLike<number>, fs: number, opts: PeriodogramOptions = {}): Periodogram {
  const n = x.length;
  if (n === 0) return { freqs: new Float64Array(0), power: new Float64Array(0) };
  let mean = 0;
  if (opts.removeMean ?? true) {
    for (let i = 0; i < n; i++) mean += x[i];
    mean /= n;
  }
  const w = new Float64Array(n);
  let wss = 0;
  for (let i = 0; i < n; i++) {
    w[i] = opts.window === 'none' || n === 1 ? 1 : 0.5 - 0.5 * Math.cos((2 * Math.PI * i) / (n - 1));
    wss += w[i] * w[i];
  }
  const xw = new Float64Array(n);
  for (let i = 0; i < n; i++) xw[i] = (x[i] - mean) * w[i];
  const { re, im } = fft(xw, opts.nfft);
  const N = re.length;
  const nb = N / 2 + 1;
  const freqs = new Float64Array(nb);
  const power = new Float64Array(nb);
  const scale = 1 / (fs * wss);
  for (let k = 0; k < nb; k++) {
    freqs[k] = (k * fs) / N;
    let p = (re[k] * re[k] + im[k] * im[k]) * scale;
    if (k !== 0 && !(N % 2 === 0 && k === N / 2)) p *= 2;
    power[k] = p;
  }
  return { freqs, power };
}

export interface DominantFrequency {
  /** Frequência do pico (Hz), com interpolação parabólica; NaN se a faixa estiver vazia */
  freqHz: number;
  /** PSD no pico */
  power: number;
  /** Potência do pico / mediana da potência na faixa */
  snr: number;
  /**
   * Fração da potência da faixa concentrada no lóbulo principal do pico
   * (±2/T Hz, T = duração do sinal). 0..1; ruído branco dá ≈ (4/T)/(fMax−fMin).
   */
  peakFraction: number;
}

function median(a: number[]): number {
  if (a.length === 0) return NaN;
  const s = [...a].sort((p, q) => p - q);
  const m = s.length;
  return m % 2 ? s[(m - 1) / 2] : (s[m / 2 - 1] + s[m / 2]) / 2;
}

/**
 * Frequência dominante em [fMin, fMax]. Usa zero-padding (≥ 4× o comprimento,
 * mínimo 1024 pontos) para resolução fina e interpolação parabólica do pico.
 */
export function dominantFrequency(x: ArrayLike<number>, fs: number, fMin: number, fMax: number): DominantFrequency {
  const nfft = Math.max(1024, nextPow2(x.length) * 4);
  const { freqs, power } = periodogram(x, fs, { nfft });
  let best = -1;
  const band: number[] = [];
  for (let k = 0; k < freqs.length; k++) {
    if (freqs[k] < fMin || freqs[k] > fMax) continue;
    band.push(power[k]);
    if (best < 0 || power[k] > power[best]) best = k;
  }
  if (best < 0) return { freqHz: NaN, power: 0, snr: 0, peakFraction: 0 };
  let f = freqs[best];
  if (best > 0 && best < power.length - 1) {
    const a = power[best - 1];
    const b = power[best];
    const c = power[best + 1];
    const den = a - 2 * b + c;
    if (den < 0) {
      const d = Math.max(-0.5, Math.min(0.5, (0.5 * (a - c)) / den));
      f = freqs[best] + (d * fs) / ((freqs.length - 1) * 2);
    }
  }
  const med = median(band);
  const snr = med > 0 ? power[best] / med : power[best] > 0 ? Infinity : 0;
  const halfLobe = (2 * fs) / Math.max(1, x.length);
  let inLobe = 0;
  let total = 0;
  for (let k = 0; k < freqs.length; k++) {
    if (freqs[k] < fMin || freqs[k] > fMax) continue;
    total += power[k];
    if (Math.abs(freqs[k] - f) <= halfLobe) inLobe += power[k];
  }
  return { freqHz: f, power: power[best], snr, peakFraction: total > 0 ? inLobe / total : 0 };
}
