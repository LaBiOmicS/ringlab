import { describe, expect, it } from 'vitest';
import { bandpass, designButterworth, designHighpass, designLowpass, detrend, filtfilt, highpass, lowpass, magnitudeResponse, removeMean } from './filters';

const sine = (f: number, fs: number, n: number, a = 1) => Float64Array.from({ length: n }, (_, i) => a * Math.sin((2 * Math.PI * f * i) / fs));
const rms = (x: ArrayLike<number>, from = 0, to = x.length) => {
  let s = 0;
  for (let i = from; i < to; i++) s += x[i] * x[i];
  return Math.sqrt(s / (to - from));
};

describe('projeto Butterworth', () => {
  it('−3 dB no corte e ganho unitário na banda passante', () => {
    for (const order of [1, 2, 3, 4]) {
      const lp = designLowpass(5, 100, order);
      expect(magnitudeResponse(lp, 5, 100)).toBeCloseTo(Math.SQRT1_2, 6);
      expect(magnitudeResponse(lp, 0, 100)).toBeCloseTo(1, 9);
      const hp = designHighpass(5, 100, order);
      expect(magnitudeResponse(hp, 5, 100)).toBeCloseTo(Math.SQRT1_2, 6);
      expect(magnitudeResponse(hp, 50, 100)).toBeCloseTo(1, 9);
    }
  });

  it('valida cortes', () => {
    expect(() => designLowpass(50, 100)).toThrow(/Nyquist/);
    expect(() => designLowpass(0, 100)).toThrow();
    expect(() => bandpass([1, 2, 3], 25, 0.5, 13)).toThrow(/Nyquist/);
    expect(() => bandpass([1, 2, 3], 25, 5, 1)).toThrow(/menor/);
    expect(() => designButterworth('lowpass', 1, 10, 9)).toThrow();
  });
});

describe('filtfilt', () => {
  it('não introduz atraso de fase', () => {
    const fs = 50;
    const x = sine(1, fs, 500);
    const y = lowpass(x, fs, 8, 4);
    for (let i = 50; i < 450; i++) expect(y[i]).toBeCloseTo(x[i], 2);
  });

  it('constante passa sem transiente de borda (passa-baixas)', () => {
    const y = filtfilt(designLowpass(2, 25), new Float64Array(100).fill(7));
    for (const v of y) expect(v).toBeCloseTo(7, 9);
  });

  it('passa-faixa separa componentes', () => {
    const fs = 25;
    const n = 1500;
    const slow = sine(0.05, fs, n, 5);
    const pulse = sine(1.2, fs, n, 1);
    const fast = sine(10, fs, n, 1);
    const x = slow.map((v, i) => v + pulse[i] + fast[i] + 100);
    const y = bandpass(x, fs, 0.5, 5);
    const err = y.map((v, i) => v - pulse[i]);
    expect(rms(err, 100, n - 100)).toBeLessThan(0.08);
    const hp = highpass(x, fs, 0.5);
    expect(Math.abs(hp.reduce((s, v) => s + v, 0) / n)).toBeLessThan(0.2);
  });

  it('sinais curtos não quebram', () => {
    expect(filtfilt(designLowpass(2, 25), [1]).length).toBe(1);
    expect(bandpass([1, 2, 3, 4], 25, 0.5, 5).length).toBe(4);
  });
});

describe('detrend / removeMean', () => {
  it('remove tendência linear', () => {
    const y = detrend(Array.from({ length: 10 }, (_, i) => 3 + 2 * i));
    for (const v of y) expect(v).toBeCloseTo(0, 10);
    const z = removeMean([1, 2, 3]);
    expect(Array.from(z)).toEqual([-1, 0, 1]);
  });
});
