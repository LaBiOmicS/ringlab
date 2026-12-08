import { describe, expect, it } from 'vitest';
import { dominantFrequency, fft, fftInPlace, nextPow2, periodogram } from './fft';
import { gaussian, seededRandom } from './synthetic';

describe('fft', () => {
  it('confere com DFT direta', () => {
    const x = [1, 2, 0, -1, 3, 0.5, -2, 4];
    const { re, im } = fft(x);
    for (let k = 0; k < 8; k++) {
      let r = 0;
      let i = 0;
      for (let n = 0; n < 8; n++) {
        r += x[n] * Math.cos((-2 * Math.PI * k * n) / 8);
        i += x[n] * Math.sin((-2 * Math.PI * k * n) / 8);
      }
      expect(re[k]).toBeCloseTo(r, 10);
      expect(im[k]).toBeCloseTo(i, 10);
    }
  });
  it('preenche até potência de 2 e rejeita tamanhos inválidos', () => {
    expect(nextPow2(5)).toBe(8);
    expect(fft([1, 2, 3]).re.length).toBe(4);
    expect(() => fftInPlace(new Float64Array(6), new Float64Array(6))).toThrow();
  });
});

describe('periodogram', () => {
  it('Parseval aproximado: integral da PSD ≈ variância (sem janela)', () => {
    const rand = seededRandom(3);
    const x = Array.from({ length: 1024 }, () => gaussian(rand));
    const { freqs, power } = periodogram(x, 10, { window: 'none' });
    const df = freqs[1] - freqs[0];
    const total = power.reduce((s, p) => s + p, 0) * df;
    const m = x.reduce((s, v) => s + v, 0) / x.length;
    const v = x.reduce((s, xi) => s + (xi - m) ** 2, 0) / x.length;
    expect(total).toBeCloseTo(v, 6);
  });
});

describe('dominantFrequency', () => {
  it('acha o pico com resolução sub-bin e SNR alta', () => {
    const fs = 4;
    const rand = seededRandom(9);
    const x = Array.from({ length: 240 }, (_, i) => Math.sin((2 * Math.PI * 0.27 * i) / fs) + 0.3 * gaussian(rand));
    const d = dominantFrequency(x, fs, 0.1, 0.5);
    expect(d.freqHz).toBeCloseTo(0.27, 2);
    expect(d.snr).toBeGreaterThan(20);
  });
  it('faixa vazia → NaN', () => {
    expect(Number.isNaN(dominantFrequency([1, 2, 3], 4, 5, 6).freqHz)).toBe(true);
  });
});
