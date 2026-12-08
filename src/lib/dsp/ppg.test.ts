import { describe, expect, it } from 'vitest';
import { analyzePpg, beatMetrics, detectBeats, respiratoryRate, signalQuality } from './ppg';
import { bandpass } from './filters';
import { gaussian, seededRandom, syntheticPpg } from './synthetic';

describe('analyzePpg em PPG sintético (72 bpm, 15 rpm, jitter ±8 ms, 2% perdas)', () => {
  const sig = syntheticPpg({ durationS: 120, hrBpm: 72, rrRpm: 15, seed: 11 });
  const a = analyzePpg(sig.tMs, sig.values);

  it('FC dentro de ±3 bpm e contagem de batimentos próxima', () => {
    expect(a.fs).toBe(25);
    expect(a.inverted).toBe(false);
    expect(a.metrics.hrBpm).not.toBeNull();
    expect(Math.abs(a.metrics.hrBpm! - 72)).toBeLessThan(3);
    expect(Math.abs(a.peaks.length - sig.beatTimesMs.length)).toBeLessThanOrEqual(3);
    expect(a.metrics.rejected).toBeLessThanOrEqual(4);
  });

  it('picos coincidem com os instantes verdadeiros (< 60 ms)', () => {
    let matched = 0;
    for (const bt of sig.beatTimesMs) {
      const d = Math.min(...a.peakTimesMs.map((p) => Math.abs(p - bt)));
      if (d < 60) matched++;
    }
    expect(matched / sig.beatTimesMs.length).toBeGreaterThan(0.95);
  });

  it('HRV plausível (RSA ±40 ms + jitter ±15 ms)', () => {
    expect(a.metrics.sdnnMs!).toBeGreaterThan(15);
    expect(a.metrics.sdnnMs!).toBeLessThan(60);
    expect(a.metrics.rmssdMs!).toBeGreaterThan(5);
  });

  it('FR dentro de ±2 rpm', () => {
    expect(a.respiration.rpm).not.toBeNull();
    expect(Math.abs(a.respiration.rpm! - 15)).toBeLessThan(2);
    expect(a.respiration.agree).toBe(true);
  });

  it('SQI alta para sinal limpo', () => {
    expect(a.quality.templateCorrelation).toBeGreaterThan(0.9);
    expect(a.quality.sqi).toBeGreaterThan(0.86);
    expect(a.quality.flatline).toBe(false);
    expect(a.quality.clipped).toBe(false);
    expect(a.quality.acceptable).toBe(true);
    expect(a.quality.reasonCodes).toEqual([]);
    expect(a.warningCodes.map((w) => w.code)).toEqual(['hrv-fs-limited']);
  });

  it('fs auto pela mediana dos intervalos', () => {
    const b = analyzePpg(sig.tMs, sig.values, { fs: 'auto' });
    expect(b.fs).toBe(25);
  });
});

describe('polaridade', () => {
  it('detecta automaticamente sinal de intensidade (invertido)', () => {
    for (const seed of [1, 2, 3, 4]) {
      const sig = syntheticPpg({ durationS: 60, hrBpm: 65 + seed * 5, intensity: true, seed });
      const a = analyzePpg(sig.tMs, sig.values);
      expect(a.inverted).toBe(true);
      expect(a.polarityReason).toBe('rise-time');
      expect(a.warningCodes.find((w) => w.code === 'polarity-inverted')?.params).toEqual({ auto: 1 });
      expect(Math.abs(a.metrics.hrBpm! - (65 + seed * 5))).toBeLessThan(3);
    }
  });
  it('detectBeats com invert forçado', () => {
    const sig = syntheticPpg({ durationS: 30, intensity: true, dropRate: 0, arrivalJitterMs: 0 });
    const x = Float64Array.from(sig.values);
    const d = detectBeats(x, 25, { invert: true });
    expect(d.inverted).toBe(true);
    expect(d.polarityReason).toBe('forced');
    expect(Math.abs(d.peaks.length - sig.beatTimesMs.length)).toBeLessThanOrEqual(2);
  });
});

describe('outras frequências', () => {
  it.each([
    [50, 12],
    [100, 20],
    [140, 10],
  ])('FC %i bpm, FR %i rpm', (hr, rr) => {
    const sig = syntheticPpg({ durationS: 120, hrBpm: hr, rrRpm: rr, rsaMs: hr > 120 ? 15 : 40, ibiJitterMs: 8, seed: hr });
    const a = analyzePpg(sig.tMs, sig.values);
    expect(Math.abs(a.metrics.hrBpm! - hr)).toBeLessThan(3);
    expect(a.respiration.rpm).not.toBeNull();
    expect(Math.abs(a.respiration.rpm! - rr)).toBeLessThan(2);
  });
});

describe('taxa de origem baixa', () => {
  it('sensor a 10 Hz: FC ok e aviso low-fs/hrv-fs-limited', () => {
    const sig = syntheticPpg({ durationS: 90, fs: 10, hrBpm: 66, seed: 21 });
    const a = analyzePpg(sig.tMs, sig.values);
    expect(Math.abs(a.metrics.hrBpm! - 66)).toBeLessThan(3);
    expect(a.warningCodes.some((w) => w.code === 'low-fs' || w.code === 'hrv-fs-limited')).toBe(true);
  });
});

describe('ruído e casos degenerados', () => {
  it('SQI baixa para ruído puro', () => {
    const rand = seededRandom(42);
    const t = Array.from({ length: 1500 }, (_, i) => 1e12 + i * 40);
    const v = t.map(() => 1000 + 50 * gaussian(rand));
    const a = analyzePpg(t, v);
    expect(a.quality.sqi).toBeLessThan(0.5);
    expect(a.quality.acceptable).toBe(false);
    expect(a.warnings.some((w) => w.includes('Qualidade'))).toBe(true);
    expect(a.warningCodes.some((w) => w.code === 'low-quality')).toBe(true);
    expect(a.warnings.length).toBe(a.warningCodes.length);
  });

  it('flatline', () => {
    const t = Array.from({ length: 500 }, (_, i) => i * 40);
    const a = analyzePpg(t, t.map(() => 1234));
    expect(a.quality.flatline).toBe(true);
    expect(a.quality.sqi).toBe(0);
    expect(a.quality.reasonCodes.map((r) => r.code)).toContain('flatline');
    expect(a.metrics.hrBpm).toBeNull();
  });

  it('saturação (adcMax)', () => {
    const sig = syntheticPpg({ durationS: 30, seed: 5 });
    const v = sig.values.map((x) => Math.min(x, 1150));
    const a = analyzePpg(sig.tMs, v, { adcMin: 0, adcMax: 1150 });
    expect(a.quality.clipped).toBe(true);
    expect(a.quality.reasonCodes.some((r) => r.code === 'clipped')).toBe(true);
    const b = analyzePpg(sig.tMs, v);
    expect(b.quality.clipped).toBe(true);
  });

  it('registro curto devolve resultado vazio com aviso', () => {
    const a = analyzePpg([0, 40, 80], [1, 2, 3]);
    expect(a.peaks).toEqual([]);
    expect(a.warningCodes[0].code).toBe('too-short');
    expect(a.warnings.length).toBeGreaterThan(0);
    expect(a.respiration.rpm).toBeNull();
  });

  it('respiração nula com poucos batimentos', () => {
    const sig = syntheticPpg({ durationS: 10, seed: 8 });
    const a = analyzePpg(sig.tMs, sig.values);
    expect(a.respiration.rpm).toBeNull();
  });

  it('respiração nula em série sem modulação respiratória', () => {
    const rand = seededRandom(77);
    const fs = 25;
    // pulsos de amplitude e período aleatórios (sem periodicidade respiratória)
    const peaks: number[] = [];
    let p = 10;
    while (p < fs * 120) {
      peaks.push(p);
      p += Math.round(fs * (0.8 + 0.06 * gaussian(rand)));
    }
    const x = new Float64Array(fs * 121);
    for (const q of peaks) {
      const amp = 1 + 0.2 * gaussian(rand);
      for (let k = -5; k <= 5; k++) if (q + k >= 0 && q + k < x.length) x[q + k] += amp * Math.exp(-0.5 * (k / 2) ** 2);
    }
    const r = respiratoryRate(x, fs, peaks);
    expect(r.rpm).toBeNull();
    expect(r.agree).toBe(false);
  });
});

describe('beatMetrics', () => {
  it('rejeita IBIs fora da faixa e desvios > 30%', () => {
    const fs = 100;
    const peaks = [0, 100, 200, 300, 350, 450, 550, 650, 1000, 1100, 1200];
    const m = beatMetrics(peaks, fs);
    expect(m.ibiMs).toHaveLength(10);
    // 500 ms (desvio 50%), 1000 ms OK? mediana local ~1000 → 500 rejeitado; 3500 ms fora da faixa
    expect(m.validMask[3]).toBe(false);
    expect(m.validMask[7]).toBe(false);
    expect(m.rejected).toBe(2);
    expect(m.hrBpm).toBeCloseTo(60, 6);
    expect(m.sdnnMs).toBeCloseTo(0, 6);
  });
  it('RMSSD e SDNN conhecidos', () => {
    const ibis = [800, 820, 800, 820, 800, 820];
    const peaks = [0];
    for (const i of ibis) peaks.push(peaks[peaks.length - 1] + i);
    const m = beatMetrics(peaks, 1000);
    expect(m.rmssdMs).toBeCloseTo(20, 9);
    expect(m.sdnnMs).toBeCloseTo(Math.sqrt((6 * 100) / 5), 9);
  });
  it('vazio', () => {
    const m = beatMetrics([], 25);
    expect(m.hrBpm).toBeNull();
    expect(m.rmssdMs).toBeNull();
  });
  it('exclui IBIs que cruzam lacunas', () => {
    const peaks = [0, 25, 50, 75, 100, 125];
    const m = beatMetrics(peaks, 25, { excludeS: [{ startS: 2.2, endS: 2.6 }] });
    expect(m.validMask).toEqual([true, true, false, true, true]);
  });
});

describe('signalQuality', () => {
  it('poucos picos → sqi 0', () => {
    const q = signalQuality(new Float64Array(100).map((_, i) => Math.sin(i)), 25, [10]);
    expect(q.sqi).toBe(0);
    expect(q.reasons.length).toBeGreaterThan(0);
  });
  // Centrar janelas em máximos locais de ruído filtrado já induz alguma
  // correlação (~0,7); continua abaixo do limiar de aceitação 0,86.
  it('template de sinal filtrado ruidoso tem correlação abaixo do limiar', () => {
    const rand = seededRandom(1);
    const x = bandpass(Array.from({ length: 2000 }, () => gaussian(rand)), 25, 0.5, 5);
    const d = detectBeats(x, 25, { prefiltered: true, invert: false });
    const q = signalQuality(x, 25, d.peaks);
    expect(q.templateCorrelation).toBeLessThan(0.8);
    expect(q.acceptable).toBe(false);
  });
});
