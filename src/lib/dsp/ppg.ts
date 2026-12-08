/**
 * Análise de PPG: detecção de batimentos, métricas de intervalo entre batimentos
 * (IBI/HRV), índice de qualidade de sinal (SQI) e frequência respiratória.
 *
 * Convenções:
 *  - Índices de pico são índices de amostra no sinal uniforme (taxa fs).
 *  - `peaks` são inteiros (podem indexar arrays); `peakPositions` são posições
 *    fracionárias refinadas por interpolação parabólica (use para IBI/HRV).
 *  - "Polaridade correta" = pulso sistólico para CIMA (absorbância). O canal
 *    bruto do anel provavelmente é intensidade (pulso para baixo), por isso
 *    existe a opção `invert` e a detecção automática.
 */

import { bandpass } from './filters';
import { dominantFrequency } from './fft';
import { estimateSampleRate, resampleUniform, type Gap } from './resample';
import type { Notice } from './notices';

export type { Notice } from './notices';

// ---------------------------------------------------------------- utilitários

function median(a: ArrayLike<number>): number {
  const s = Array.from(a).sort((p, q) => p - q);
  const m = s.length;
  if (m === 0) return NaN;
  return m % 2 ? s[(m - 1) / 2] : (s[m / 2 - 1] + s[m / 2]) / 2;
}

function mean(a: ArrayLike<number>): number {
  let s = 0;
  for (let i = 0; i < a.length; i++) s += a[i];
  return a.length ? s / a.length : NaN;
}

function pearson(a: ArrayLike<number>, b: ArrayLike<number>): number {
  const n = Math.min(a.length, b.length);
  const ma = mean(a);
  const mb = mean(b);
  let sab = 0;
  let saa = 0;
  let sbb = 0;
  for (let i = 0; i < n; i++) {
    const da = a[i] - ma;
    const db = b[i] - mb;
    sab += da * db;
    saa += da * da;
    sbb += db * db;
  }
  return saa > 0 && sbb > 0 ? sab / Math.sqrt(saa * sbb) : 0;
}

/** Média móvel centrada de janela w (truncada nas bordas). */
function movingAverage(x: Float64Array, w: number): Float64Array {
  const n = x.length;
  const cs = new Float64Array(n + 1);
  for (let i = 0; i < n; i++) cs[i + 1] = cs[i] + x[i];
  const out = new Float64Array(n);
  const h = Math.floor(w / 2);
  for (let i = 0; i < n; i++) {
    const a = Math.max(0, i - h);
    const b = Math.min(n, i - h + w);
    out[i] = (cs[b] - cs[a]) / (b - a);
  }
  return out;
}

function skewness(x: ArrayLike<number>): number {
  const m = mean(x);
  let m2 = 0;
  let m3 = 0;
  for (let i = 0; i < x.length; i++) {
    const d = x[i] - m;
    m2 += d * d;
    m3 += d * d * d;
  }
  m2 /= x.length;
  m3 /= x.length;
  return m2 > 0 ? m3 / Math.pow(m2, 1.5) : 0;
}

/** Limita o corte superior a 0,45·fs para respeitar Nyquist com folga. */
export function effectiveHighCut(highHz: number, fs: number): number {
  return Math.min(highHz, 0.45 * fs);
}

// ---------------------------------------------------------------- detecção

export interface DetectBeatsOptions {
  /** true: inverte o sinal; false: usa como está; 'auto' (padrão): escolhe pela heurística de polaridade */
  invert?: boolean | 'auto';
  /** Período refratário / menor IBI aceito na detecção (s). Padrão 0,33 s (≈ 180 bpm) */
  minIbiS?: number;
  /** Maior IBI plausível (s), usado na avaliação de regularidade. Padrão 2,0 s (30 bpm) */
  maxIbiS?: number;
  /** true se `x` já está filtrado em passa-faixa; senão filtra 0,5–5 Hz aqui. Padrão false */
  prefiltered?: boolean;
  lowHz?: number;
  highHz?: number;
}

export interface PolarityCandidate {
  peaks: number;
  /** Média de (pico − vale anterior)/(IBI): PPG correto tem subida rápida → valor baixo (< 0,5) */
  riseFraction: number;
  /** Coeficiente de variação robusto dos IBIs (MAD/mediana) */
  ibiCv: number;
  skewness: number;
}

export interface BeatDetection {
  /** Índices (inteiros) dos picos sistólicos no sinal uniforme */
  peaks: number[];
  /** Posições fracionárias refinadas (interpolação parabólica), mesmas unidades de `peaks` */
  peakPositions: number[];
  /** true se o sinal foi invertido para a detecção */
  inverted: boolean;
  /** Como a polaridade foi decidida */
  polarityReason: 'forced' | 'rise-time' | 'regularity' | 'skewness' | 'peak-count';
  /** Diagnóstico das duas polaridades (só no modo 'auto') */
  candidates?: { normal: PolarityCandidate; inverted: PolarityCandidate };
}

/**
 * Detector de Elgendi et al. (2013, PLoS ONE 8:e76585): duas médias móveis
 * sobre o sinal retificado ao quadrado (W1 ≈ 111 ms para o pico sistólico,
 * W2 ≈ 667 ms para o batimento), limiar = MA_beat + β·média(z), β = 0,02.
 * Blocos de interesse com largura ≥ W1 contêm um pico (máximo do bloco).
 * Depois aplica o período refratário mantendo o pico mais alto.
 */
function elgendiPeaks(y: Float64Array, fs: number, minIbiS: number): number[] {
  const n = y.length;
  if (n < 3) return [];
  const z = new Float64Array(n);
  for (let i = 0; i < n; i++) z[i] = y[i] > 0 ? y[i] * y[i] : 0;
  const w1 = Math.max(1, Math.round(0.111 * fs));
  const w2 = Math.max(w1 + 1, Math.round(0.667 * fs));
  const maPeak = movingAverage(z, w1);
  const maBeat = movingAverage(z, w2);
  const offset = 0.02 * mean(z);
  const cand: number[] = [];
  let i = 0;
  while (i < n) {
    if (maPeak[i] > maBeat[i] + offset) {
      const start = i;
      while (i < n && maPeak[i] > maBeat[i] + offset) i++;
      const end = i; // exclusivo
      if (end - start >= w1) {
        let best = start;
        for (let k = start + 1; k < end; k++) if (y[k] > y[best]) best = k;
        cand.push(best);
      }
    } else i++;
  }
  const minDist = minIbiS * fs;
  const out: number[] = [];
  for (const p of cand) {
    const last = out[out.length - 1];
    if (last !== undefined && p - last < minDist) {
      if (y[p] > y[last]) out[out.length - 1] = p;
    } else out.push(p);
  }
  return out;
}

function refinePeaks(y: Float64Array, peaks: number[]): number[] {
  return peaks.map((p) => {
    if (p <= 0 || p >= y.length - 1) return p;
    const a = y[p - 1];
    const b = y[p];
    const c = y[p + 1];
    const den = a - 2 * b + c;
    if (den >= 0) return p;
    const d = (0.5 * (a - c)) / den;
    return p + Math.max(-0.5, Math.min(0.5, d));
  });
}

function evaluatePolarity(y: Float64Array, peaks: number[], fs: number, maxIbiS: number): PolarityCandidate {
  const fr: number[] = [];
  const ibis: number[] = [];
  for (let k = 1; k < peaks.length; k++) {
    const p1 = peaks[k - 1];
    const p2 = peaks[k];
    if ((p2 - p1) / fs > maxIbiS) continue;
    ibis.push(p2 - p1);
    let tr = p1;
    for (let j = p1 + 1; j < p2; j++) if (y[j] < y[tr]) tr = j;
    fr.push((p2 - tr) / (p2 - p1));
  }
  const med = median(ibis);
  const mad = median(ibis.map((v) => Math.abs(v - med)));
  return {
    peaks: peaks.length,
    riseFraction: fr.length ? median(fr) : NaN,
    ibiCv: ibis.length >= 2 && med > 0 ? mad / med : NaN,
    skewness: skewness(y),
  };
}

/**
 * Detecta batimentos (picos sistólicos).
 *
 * Heurística de polaridade ('auto'), em ordem:
 *  1. Tempo de subida: num PPG em absorbância a subida sistólica é rápida e a
 *     descida (diastólica) lenta; a fração (pico − vale anterior)/IBI fica
 *     tipicamente em 0,15–0,35. Invertido, fica em 0,65–0,85. Se as duas
 *     polaridades diferem em ≥ 0,1, escolhe a de menor fração.
 *  2. Regularidade: menor CV robusto dos IBIs (diferença > 0,05).
 *  3. Assimetria (skewness) positiva do sinal filtrado.
 * Se uma polaridade tiver < 3 picos, escolhe a que tiver mais picos.
 */
export function detectBeats(x: ArrayLike<number>, fs: number, opts: DetectBeatsOptions = {}): BeatDetection {
  const minIbiS = opts.minIbiS ?? 0.33;
  const maxIbiS = opts.maxIbiS ?? 2.0;
  const invert = opts.invert ?? 'auto';
  let y: Float64Array;
  if (opts.prefiltered || x.length < 8) y = Float64Array.from(x);
  else y = bandpass(x, fs, opts.lowHz ?? 0.5, effectiveHighCut(opts.highHz ?? 5, fs));
  const neg = y.map((v) => -v);

  if (invert !== 'auto') {
    const s = invert ? neg : y;
    const peaks = elgendiPeaks(s, fs, minIbiS);
    return { peaks, peakPositions: refinePeaks(s, peaks), inverted: invert, polarityReason: 'forced' };
  }

  const pA = elgendiPeaks(y, fs, minIbiS);
  const pB = elgendiPeaks(neg, fs, minIbiS);
  const a = evaluatePolarity(y, pA, fs, maxIbiS);
  const b = evaluatePolarity(neg, pB, fs, maxIbiS);
  let inverted: boolean;
  let reason: BeatDetection['polarityReason'];
  if (pA.length < 3 || pB.length < 3) {
    inverted = pB.length > pA.length;
    reason = 'peak-count';
  } else if (Number.isFinite(a.riseFraction) && Number.isFinite(b.riseFraction) && Math.abs(a.riseFraction - b.riseFraction) >= 0.1) {
    inverted = b.riseFraction < a.riseFraction;
    reason = 'rise-time';
  } else if (Number.isFinite(a.ibiCv) && Number.isFinite(b.ibiCv) && Math.abs(a.ibiCv - b.ibiCv) > 0.05) {
    inverted = b.ibiCv < a.ibiCv;
    reason = 'regularity';
  } else {
    inverted = a.skewness < 0;
    reason = 'skewness';
  }
  const s = inverted ? neg : y;
  const peaks = inverted ? pB : pA;
  return { peaks, peakPositions: refinePeaks(s, peaks), inverted, polarityReason: reason, candidates: { normal: a, inverted: b } };
}

// ---------------------------------------------------------------- métricas

export interface BeatMetricsOptions {
  /** Padrão 300 ms */
  minIbiMs?: number;
  /** Padrão 2000 ms */
  maxIbiMs?: number;
  /** Desvio relativo máximo em relação à mediana móvel. Padrão 0,3 */
  maxDeviation?: number;
  /** Intervalos (s desde o início do sinal) em que os IBIs que os cruzam são rejeitados, ex.: lacunas da reamostragem */
  excludeS?: Gap[];
}

export interface BeatMetrics {
  /** Todos os IBIs (ms), na ordem; ibiMs[i] = intervalo entre os picos i e i+1 */
  ibiMs: number[];
  /** IBIs aceitos (ms) */
  validIbiMs: number[];
  /** validMask[i] diz se ibiMs[i] foi aceito */
  validMask: boolean[];
  /** 60000 / média dos IBIs válidos; null se < 2 válidos */
  hrBpm: number | null;
  /** Desvio padrão amostral dos IBIs válidos; null se < 3 válidos */
  sdnnMs: number | null;
  /** RMS das diferenças entre IBIs válidos consecutivos (ambos válidos); null se < 2 pares */
  rmssdMs: number | null;
  /** Quantidade de IBIs rejeitados */
  rejected: number;
}

/**
 * IBIs e HRV de domínio do tempo. Rejeita IBI fora de [300, 2000] ms, que
 * cruze um intervalo excluído, ou que desvie > 30% da mediana móvel (janela
 * centrada de até 7 IBIs dentro da faixa fisiológica).
 */
export function beatMetrics(peaks: ArrayLike<number>, fs: number, opts: BeatMetricsOptions = {}): BeatMetrics {
  const minIbi = opts.minIbiMs ?? 300;
  const maxIbi = opts.maxIbiMs ?? 2000;
  const maxDev = opts.maxDeviation ?? 0.3;
  const ibiMs: number[] = [];
  for (let i = 1; i < peaks.length; i++) ibiMs.push(((peaks[i] - peaks[i - 1]) / fs) * 1000);
  const inRange = ibiMs.map((v, i) => {
    if (!(v >= minIbi && v <= maxIbi)) return false;
    if (opts.excludeS) {
      const a = peaks[i] / fs;
      const b = peaks[i + 1] / fs;
      for (const g of opts.excludeS) if (a < g.endS && b > g.startS) return false;
    }
    return true;
  });
  const validMask = ibiMs.map((v, i) => {
    if (!inRange[i]) return false;
    const win: number[] = [];
    for (let k = Math.max(0, i - 3); k <= Math.min(ibiMs.length - 1, i + 3); k++) if (inRange[k]) win.push(ibiMs[k]);
    const med = median(win);
    return Math.abs(v - med) <= maxDev * med;
  });
  const validIbiMs = ibiMs.filter((_, i) => validMask[i]);
  const m = mean(validIbiMs);
  const hrBpm = validIbiMs.length >= 2 ? 60000 / m : null;
  let sdnnMs: number | null = null;
  if (validIbiMs.length >= 3) {
    let s = 0;
    for (const v of validIbiMs) s += (v - m) * (v - m);
    sdnnMs = Math.sqrt(s / (validIbiMs.length - 1));
  }
  let ss = 0;
  let np = 0;
  for (let i = 1; i < ibiMs.length; i++) {
    if (validMask[i] && validMask[i - 1]) {
      const d = ibiMs[i] - ibiMs[i - 1];
      ss += d * d;
      np++;
    }
  }
  const rmssdMs = np >= 2 ? Math.sqrt(ss / np) : null;
  return { ibiMs, validIbiMs, validMask, hrBpm, sdnnMs, rmssdMs, rejected: ibiMs.length - validIbiMs.length };
}

// ---------------------------------------------------------------- qualidade

export interface SignalQualityOptions {
  /** Sinal bruto na MESMA grade de `x` (usado para planos/saturação). Sem ele usa `x`. */
  raw?: ArrayLike<number>;
  /** Faixa do conversor (ex.: 0 e 65535). Se dada, saturação = amostras a ≤ 0,1% da faixa dos extremos */
  adcMin?: number;
  adcMax?: number;
}

export interface SignalQuality {
  /** 0..1. ≥ 0,86 aceitável (limiar de Orphanidou et al.); 0,6–0,86 duvidoso; < 0,6 ruim */
  sqi: number;
  /** Correlação média (Pearson) de cada batimento com o batimento médio */
  templateCorrelation: number;
  flatline: boolean;
  clipped: boolean;
  /** Regras de plausibilidade de Orphanidou: FC 40–180 bpm, maior IBI ≤ 3 s, maior/menor IBI < 2,2 */
  feasible: boolean;
  acceptable: boolean;
  /** Motivos legíveis (em português) para qualidade reduzida */
  reasons: string[];
  /** Mesmos motivos como códigos estáveis: flatline, clipped, few-beats, implausible, low-correlation */
  reasonCodes: Notice[];
}

/**
 * SQI por correspondência de template (Orphanidou et al., IEEE JBHI 2015):
 * janelas de largura = IBI mediano centradas em cada pico; template = média;
 * templateCorrelation = média das correlações de cada janela com o template.
 *
 * sqi = clamp(templateCorrelation, 0, 1)
 *        × 0,5 se as regras de plausibilidade falham
 *        × 0,5 se há saturação
 *        × 0   se é linha reta (flatline)
 *
 * Flatline: faixa ~0, ou um trecho constante (|Δ| ≤ 1e−9·escala) ≥ 2 s.
 * Saturação: com adcMin/adcMax, > 1% das amostras a ≤ 0,1% da faixa de um
 * extremo; sem eles, > 5% das amostras a ≤ 0,1% da faixa (max−min) do máximo
 * ou do mínimo global (platôs).
 */
export function signalQuality(x: ArrayLike<number>, fs: number, peaks: ArrayLike<number>, opts: SignalQualityOptions = {}): SignalQuality {
  const reasons: string[] = [];
  const reasonCodes: Notice[] = [];
  const src = opts.raw ?? x;
  const n = src.length;
  let lo = Infinity;
  let hi = -Infinity;
  for (let i = 0; i < n; i++) {
    if (src[i] < lo) lo = src[i];
    if (src[i] > hi) hi = src[i];
  }
  const range = n ? hi - lo : 0;
  const scale = Math.max(Math.abs(lo), Math.abs(hi), 1e-300);
  let flatline = n < 2 || range <= 1e-9 * scale;
  if (!flatline) {
    const eps = 1e-9 * scale;
    let run = 0;
    let longest = 0;
    for (let i = 1; i < n; i++) {
      run = Math.abs(src[i] - src[i - 1]) <= eps ? run + 1 : 0;
      if (run > longest) longest = run;
    }
    if (longest / fs >= 2) flatline = true;
  }
  if (flatline) {
    reasons.push('sinal plano (sem variação) — sensor sem contato ou desligado');
    reasonCodes.push({ code: 'flatline' });
  }

  let clipped = false;
  let clipFraction = 0;
  if (!flatline && n > 0) {
    let count = 0;
    if (opts.adcMin !== undefined && opts.adcMax !== undefined) {
      const tol = 0.001 * (opts.adcMax - opts.adcMin);
      for (let i = 0; i < n; i++) if (src[i] >= opts.adcMax - tol || src[i] <= opts.adcMin + tol) count++;
      clipFraction = count / n;
      clipped = clipFraction > 0.01;
    } else {
      const tol = 0.001 * range;
      let cHi = 0;
      let cLo = 0;
      for (let i = 0; i < n; i++) {
        if (src[i] >= hi - tol) cHi++;
        if (src[i] <= lo + tol) cLo++;
      }
      clipFraction = Math.max(cHi, cLo) / n;
      clipped = clipFraction > 0.05;
    }
    if (clipped) {
      reasons.push('saturação do sensor (valores presos no limite)');
      reasonCodes.push({ code: 'clipped', params: { fraction: clipFraction } });
    }
  }

  // template
  const pk = Array.from(peaks, (p) => Math.round(p));
  let templateCorrelation = 0;
  let feasible = false;
  if (pk.length >= 3) {
    const ibis: number[] = [];
    for (let i = 1; i < pk.length; i++) ibis.push(pk[i] - pk[i - 1]);
    const medIbi = median(ibis);
    const hr = (60 * fs) / medIbi;
    const maxIbiS = Math.max(...ibis) / fs;
    const ratio = Math.max(...ibis) / Math.max(1, Math.min(...ibis));
    feasible = hr >= 40 && hr <= 180 && maxIbiS <= 3 && ratio < 2.2;
    if (!feasible) {
      reasons.push('ritmo implausível (FC fora de 40–180 bpm, pausas > 3 s ou IBIs muito irregulares)');
      reasonCodes.push({ code: 'implausible', params: { hrBpm: hr, maxIbiS, ibiRatio: ratio } });
    }
    const half = Math.floor(medIbi / 2);
    const beats: Float64Array[] = [];
    for (const p of pk) {
      if (p - half < 0 || p + half >= x.length) continue;
      beats.push(Float64Array.from({ length: 2 * half + 1 }, (_, k) => x[p - half + k]));
    }
    if (beats.length >= 2 && half >= 1) {
      const tpl = new Float64Array(2 * half + 1);
      for (const b of beats) for (let k = 0; k < tpl.length; k++) tpl[k] += b[k] / beats.length;
      templateCorrelation = mean(beats.map((b) => pearson(b, tpl)));
    }
  } else {
    reasons.push('poucos batimentos detectados (< 3)');
    reasonCodes.push({ code: 'few-beats', params: { count: pk.length, min: 3 } });
  }
  let sqi = Math.max(0, Math.min(1, templateCorrelation));
  if (!feasible) sqi *= 0.5;
  if (clipped) sqi *= 0.5;
  if (flatline) sqi = 0;
  if (templateCorrelation < 0.86 && pk.length >= 3) {
    reasons.push(`morfologia inconsistente entre batimentos (correlação ${templateCorrelation.toFixed(2)} < 0,86)`);
    reasonCodes.push({ code: 'low-correlation', params: { correlation: templateCorrelation, threshold: 0.86 } });
  }
  return { sqi, templateCorrelation, flatline, clipped, feasible, acceptable: sqi >= 0.86, reasons, reasonCodes };
}

// ---------------------------------------------------------------- respiração

export interface RespiratoryOptions {
  /** Mínimo de batimentos válidos por série. Padrão 15 */
  minBeats?: number;
  /** SNR mínima (pico/mediana na faixa) para aceitar uma estimativa. Padrão 4 */
  minSnr?: number;
  /**
   * Fração mínima da potência da faixa no lóbulo do pico (ver
   * DominantFrequency.peakFraction). Padrão: max(0,35; min(0,6; 3·e)), com
   * e = (4/T)/(fMax − fMin) a fração esperada para ruído branco (T = duração em s).
   * Calibração em simulação: com 120 s, 0/40 séries de ruído aceitas e 40/40
   * séries moduladas corretas; com 60 s, ~20% do ruído ainda passa numa das
   * séries (mas quase nunca com agree=true).
   */
  minPeakFraction?: number;
  /** Faixa de busca (Hz). Padrão 0,1–0,5 Hz (6–30 rpm) */
  fMinHz?: number;
  fMaxHz?: number;
  /** Concordância máxima entre RIAV e RIFV (rpm). Padrão 3 */
  agreeRpm?: number;
  /** Repassado a beatMetrics */
  excludeS?: Gap[];
}

export interface RespiratoryRate {
  /** Estimativa final (rpm) ou null */
  rpm: number | null;
  /** Pela variação de amplitude (RIAV), rpm */
  riav: number | null;
  /** Pela variação de frequência/IBI (RIFV), rpm */
  rifv: number | null;
  /** true quando as duas existem e diferem ≤ 3 rpm (rpm = média) */
  agree: boolean;
  /** SNR (pico/mediana) de cada série; 0 se não calculada */
  riavSnr: number;
  rifvSnr: number;
  /** Concentração espectral de cada série (0..1) */
  riavPeakFraction: number;
  rifvPeakFraction: number;
}

/** Fator sobre a concentração espectral esperada para ruído branco. */
export const PF_NOISE_FACTOR = 3;

function respSeries(tS: number[], v: number[], fMin: number, fMax: number, minBeats: number, minSnr: number, minPf: number | undefined): { rpm: number | null; snr: number; peakFraction: number } {
  if (v.length < minBeats) return { rpm: null, snr: 0, peakFraction: 0 };
  const r = resampleUniform(tS.map((t) => t * 1000), v, 4, { maxGapS: Infinity });
  if (r.values.length < 8) return { rpm: null, snr: 0, peakFraction: 0 };
  const d = dominantFrequency(r.values, 4, fMin, fMax);
  const T = r.values.length / 4;
  minPf = minPf ?? Math.max(0.35, Math.min(0.6, (PF_NOISE_FACTOR * (4 / T)) / (fMax - fMin)));
  if (!Number.isFinite(d.freqHz) || d.snr < minSnr || d.peakFraction < minPf) return { rpm: null, snr: d.snr, peakFraction: d.peakFraction };
  return { rpm: d.freqHz * 60, snr: d.snr, peakFraction: d.peakFraction };
}

/**
 * Frequência respiratória a partir de RIAV (amplitude pico − vale anterior de
 * cada batimento) e RIFV (série de IBIs), só com batimentos cujo IBI é válido.
 * Cada série é interpolada a 4 Hz e o pico espectral é buscado em
 * [0,1; min(0,5, 0,45·FC em Hz)] Hz (a série é amostrada a cada batimento,
 * então o limite superior respeita esse "Nyquist").
 * Uma série só é aceita com SNR ≥ 4 E peakFraction acima do limiar (o critério de
 * SNR sozinho deixa passar ruído: em ruído branco a razão pico/mediana fica
 * tipicamente em 4–15). Fusão: média se |RIAV − RIFV| ≤ 3 rpm (agree=true);
 * senão a de maior SNR (agree=false = baixa confiança); se só uma existe,
 * usa-a (agree=false).
 * `x` deve estar filtrado e com polaridade correta (pulso para cima).
 */
export function respiratoryRate(x: ArrayLike<number>, fs: number, peaks: ArrayLike<number>, opts: RespiratoryOptions = {}): RespiratoryRate {
  const minBeats = opts.minBeats ?? 15;
  const minSnr = opts.minSnr ?? 4;
  const fMin = opts.fMinHz ?? 0.1;
  const agreeRpm = opts.agreeRpm ?? 3;
  const none: RespiratoryRate = { rpm: null, riav: null, rifv: null, agree: false, riavSnr: 0, rifvSnr: 0, riavPeakFraction: 0, rifvPeakFraction: 0 };
  if (peaks.length < minBeats) return none;
  const m = beatMetrics(peaks, fs, { excludeS: opts.excludeS });
  if (m.validIbiMs.length < minBeats - 1) return none;
  const beatHz = 1000 / median(m.validIbiMs);
  const fMax = Math.min(opts.fMaxHz ?? 0.5, 0.45 * beatHz);
  if (fMax <= fMin) return none;

  const tA: number[] = [];
  const vA: number[] = [];
  const tF: number[] = [];
  const vF: number[] = [];
  for (let i = 0; i < m.ibiMs.length; i++) {
    if (!m.validMask[i]) continue;
    const p1 = Math.round(peaks[i]);
    const p2 = Math.round(peaks[i + 1]);
    let tr = Infinity;
    for (let j = Math.max(0, p1); j <= Math.min(x.length - 1, p2); j++) if (x[j] < tr) tr = x[j];
    const tS = peaks[i + 1] / fs;
    tA.push(tS);
    vA.push(x[Math.min(x.length - 1, p2)] - tr);
    tF.push(tS);
    vF.push(m.ibiMs[i]);
  }
  const a = respSeries(tA, vA, fMin, fMax, minBeats - 1, minSnr, opts.minPeakFraction);
  const f = respSeries(tF, vF, fMin, fMax, minBeats - 1, minSnr, opts.minPeakFraction);
  let rpm: number | null = null;
  let agree = false;
  if (a.rpm !== null && f.rpm !== null) {
    if (Math.abs(a.rpm - f.rpm) <= agreeRpm) {
      rpm = (a.rpm + f.rpm) / 2;
      agree = true;
    } else rpm = a.snr >= f.snr ? a.rpm : f.rpm;
  } else rpm = a.rpm ?? f.rpm;
  return { rpm, riav: a.rpm, rifv: f.rpm, agree, riavSnr: a.snr, rifvSnr: f.snr, riavPeakFraction: a.peakFraction, rifvPeakFraction: f.peakFraction };
}

// ---------------------------------------------------------------- pipeline

export interface AnalyzePpgOptions {
  /** Taxa da grade uniforme: número (Hz) ou 'auto' (mediana dos intervalos, arredondada). Padrão 25 Hz */
  fs?: number | 'auto';
  /** Padrão 1 s */
  maxGapS?: number;
  /** Passa-faixa (Hz). Padrão 0,5–5; o corte superior é limitado a 0,45·fs */
  lowHz?: number;
  highHz?: number;
  /** Ordem de cada metade do passa-faixa. Padrão 2 */
  order?: number;
  invert?: boolean | 'auto';
  minIbiS?: number;
  maxIbiS?: number;
  /** Faixa do conversor, para detectar saturação (ex.: 0 e 65535) */
  adcMin?: number;
  adcMax?: number;
}

export interface PpgAnalysis {
  /** Taxa da grade uniforme usada (Hz) */
  fs: number;
  /** Taxa estimada dos timestamps de chegada (Hz), ou null */
  sourceFsEstimate: number | null;
  /** Instante (ms epoch) da amostra 0 */
  t0Ms: number;
  durationS: number;
  /** Sinal bruto reamostrado (grade uniforme) */
  resampled: Float64Array;
  /** Sinal filtrado (passa-faixa), JÁ com a polaridade escolhida (pulso para cima) */
  filtered: Float64Array;
  gaps: Gap[];
  peaks: number[];
  peakPositions: number[];
  /** Instantes dos picos (ms epoch), refinados */
  peakTimesMs: number[];
  inverted: boolean;
  polarityReason: BeatDetection['polarityReason'];
  metrics: BeatMetrics;
  quality: SignalQuality;
  respiration: RespiratoryRate;
  /** Avisos legíveis (em português) para a interface */
  warnings: string[];
  /** Os mesmos avisos como códigos estáveis (ver PPG_WARNING_CODES) */
  warningCodes: Notice[];
}

/**
 * Códigos de `PpgAnalysis.warningCodes` e seus parâmetros:
 *  too-short {durationS, minS}            registro < 5 s; nada foi analisado
 *  low-fs {fsHz}                          taxa de origem < 10 Hz (HRV imprecisa)
 *  hrv-fs-limited {fsHz}                  taxa de origem 10–45 Hz (RMSSD com erro de quantização; esperado no anel)
 *  highcut-reduced {highHz, fs}           corte superior limitado por Nyquist
 *  polarity-inverted {auto}               sinal invertido (auto=1 detectado, 0 forçado)
 *  gap {count, totalS}                    lacunas interpoladas
 *  rr-short-recording {durationS, recommendedS}  < 60 s para FR
 *  rr-unavailable                         FR não estimada (poucos batimentos ou espectro sem pico claro)
 *  rr-disagree {riavRpm, rifvRpm}         RIAV e RIFV discordam (> 3 rpm) ou só um existe (o outro = NaN)
 *  low-quality {sqi}                      SQI < 0,86; ver quality.reasonCodes
 *  ibi-rejected {rejected, total}         > 20% dos IBIs rejeitados
 */
export const PPG_WARNING_CODES = [
  'too-short', 'low-fs', 'hrv-fs-limited', 'highcut-reduced', 'polarity-inverted', 'gap',
  'rr-short-recording', 'rr-unavailable', 'rr-disagree', 'low-quality', 'ibi-rejected',
] as const;

/** Pipeline completo: reamostra → filtra → detecta → métricas, SQI e respiração. */
export function analyzePpg(tMs: ArrayLike<number>, values: ArrayLike<number>, opts: AnalyzePpgOptions = {}): PpgAnalysis {
  const warnings: string[] = [];
  const warningCodes: Notice[] = [];
  const warn = (text: string, code: string, params?: Record<string, number>) => {
    warnings.push(text);
    warningCodes.push(params ? { code, params } : { code });
  };
  const sourceFsEstimate = estimateSampleRate(tMs);
  let fs: number;
  if (opts.fs === 'auto') fs = sourceFsEstimate ? Math.max(1, Math.round(sourceFsEstimate)) : 25;
  else fs = opts.fs ?? 25;
  const r = resampleUniform(tMs, values, fs, { maxGapS: opts.maxGapS ?? 1 });
  const n = r.values.length;
  const durationS = n > 0 ? (n - 1) / fs : 0;
  const emptyMetrics = beatMetrics([], fs);
  const empty: PpgAnalysis = {
    fs, sourceFsEstimate, t0Ms: r.t0Ms, durationS, resampled: r.values, filtered: new Float64Array(n), gaps: r.gaps,
    peaks: [], peakPositions: [], peakTimesMs: [], inverted: false, polarityReason: 'forced', metrics: emptyMetrics,
    quality: signalQuality(r.values, fs, []), respiration: { rpm: null, riav: null, rifv: null, agree: false, riavSnr: 0, rifvSnr: 0, riavPeakFraction: 0, rifvPeakFraction: 0 },
    warnings, warningCodes,
  };
  if (durationS < 5 || n < 16) {
    warn('Registro muito curto (< 5 s) para análise de PPG.', 'too-short', { durationS, minS: 5 });
    return empty;
  }
  if (sourceFsEstimate !== null && sourceFsEstimate < 10) {
    warn(`Taxa de amostragem baixa (~${sourceFsEstimate.toFixed(1)} Hz): FC ainda é estimável, mas a HRV (RMSSD/SDNN) fica imprecisa; recomenda-se ≥ 25 Hz (idealmente ≥ 50 Hz) para HRV.`, 'low-fs', { fsHz: sourceFsEstimate });
  } else if (sourceFsEstimate !== null && sourceFsEstimate < 45) {
    warn(`Taxa de amostragem ~${sourceFsEstimate.toFixed(1)} Hz: HRV de curto prazo (RMSSD) tem erro de quantização relevante abaixo de ~50 Hz.`, 'hrv-fs-limited', { fsHz: sourceFsEstimate });
  }
  const lowHz = opts.lowHz ?? 0.5;
  const highReq = opts.highHz ?? 5;
  const highHz = effectiveHighCut(highReq, fs);
  if (highHz < highReq) warn(`Corte superior reduzido para ${highHz.toFixed(2)} Hz (Nyquist de fs=${fs} Hz).`, 'highcut-reduced', { highHz, fs });
  const filt = bandpass(r.values, fs, lowHz, highHz, opts.order ?? 2);
  const det = detectBeats(filt, fs, { prefiltered: true, invert: opts.invert ?? 'auto', minIbiS: opts.minIbiS, maxIbiS: opts.maxIbiS });
  const oriented = det.inverted ? filt.map((v) => -v) : filt;
  const metrics = beatMetrics(det.peakPositions, fs, { excludeS: r.gaps, maxIbiMs: (opts.maxIbiS ?? 2) * 1000, minIbiMs: Math.min(300, (opts.minIbiS ?? 0.33) * 1000) });
  const quality = signalQuality(oriented, fs, det.peaks, { raw: r.values, adcMin: opts.adcMin, adcMax: opts.adcMax });
  const respiration = respiratoryRate(oriented, fs, det.peakPositions, { excludeS: r.gaps });
  if (r.gaps.length) {
    const tot = r.gaps.reduce((s, g) => s + g.endS - g.startS, 0);
    warn(`${r.gaps.length} lacuna(s) sem dados (total ${tot.toFixed(1)} s) foram interpoladas; IBIs que as cruzam foram descartados.`, 'gap', { count: r.gaps.length, totalS: tot });
  }
  if (det.inverted) {
    warn(det.polarityReason === 'forced' ? 'Sinal invertido (opção do usuário).' : 'Polaridade invertida detectada automaticamente (sinal de intensidade); o pulso foi invertido para a análise.', 'polarity-inverted', { auto: det.polarityReason === 'forced' ? 0 : 1 });
  }
  if (durationS < 60) warn('Para frequência respiratória recomenda-se ≥ 60 s de registro (mínimo ~15 batimentos válidos).', 'rr-short-recording', { durationS, recommendedS: 60 });
  if (respiration.rpm === null) warn('Frequência respiratória não estimada (poucos batimentos válidos ou sem pico respiratório claro no espectro).', 'rr-unavailable');
  else if (!respiration.agree) {
    warn('Frequência respiratória de baixa confiança: as estimativas por amplitude (RIAV) e por intervalo (RIFV) não concordam ou só uma está disponível.', 'rr-disagree', { riavRpm: respiration.riav ?? NaN, rifvRpm: respiration.rifv ?? NaN });
  }
  if (!quality.acceptable) warn(`Qualidade de sinal baixa (SQI ${quality.sqi.toFixed(2)}): ${quality.reasons.join('; ')}.`, 'low-quality', { sqi: quality.sqi });
  if (metrics.validIbiMs.length > 0 && metrics.rejected / metrics.ibiMs.length > 0.2) {
    warn(`${metrics.rejected} de ${metrics.ibiMs.length} IBIs rejeitados como artefato.`, 'ibi-rejected', { rejected: metrics.rejected, total: metrics.ibiMs.length });
  }
  return {
    fs, sourceFsEstimate, t0Ms: r.t0Ms, durationS, resampled: r.values, filtered: oriented, gaps: r.gaps,
    peaks: det.peaks, peakPositions: det.peakPositions, peakTimesMs: det.peakPositions.map((p) => r.t0Ms + (p / fs) * 1000),
    inverted: det.inverted, polarityReason: det.polarityReason, metrics, quality, respiration, warnings, warningCodes,
  };
}
