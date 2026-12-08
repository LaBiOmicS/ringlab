import { describe, expect, it } from 'vitest';
import { parseWfdbHeader, readWfdbFormat16, sanitizeRecordName, toWfdb, WFDB_INVALID_SAMPLE } from './wfdb';

describe('toWfdb', () => {
  const n = 500;
  const ppg = Float64Array.from({ length: n }, (_, i) => 30000 + 500 * Math.sin(i / 5));
  const ax = Array.from({ length: n }, (_, i) => 0.98 + 0.05 * Math.cos(i / 7));

  it('cabeçalho conforme a especificação e round-trip', () => {
    const start = new Date(2026, 11, 8, 9, 3, 7);
    const out = toWfdb({ recordName: 'ring-rec 01', fs: 25, start, signals: [
      { name: 'PPG raw', units: 'adu', data: ppg },
      { name: 'Acc X', units: 'g', data: ax },
    ] });
    expect(out.recordName).toBe('ring_rec_01');
    const lines = out.hea.trim().split('\n');
    expect(lines[0]).toBe(`ring_rec_01 2 25 ${n} 09:03:07 08/12/2026`);
    expect(lines[1]).toMatch(/^ring_rec_01\.dat 16 [0-9.]+\(-?\d+\)\/adu 16 0 -?\d+ -?\d+ 0 PPG raw$/);
    const h = parseWfdbHeader(out.hea);
    expect(h.numSignals).toBe(2);
    expect(h.fs).toBe(25);
    expect(h.numSamples).toBe(n);
    expect(out.dat.length).toBe(n * 2 * 2);
    const dig = readWfdbFormat16(out.dat, 2);
    [ppg, ax].forEach((src, j) => {
      const s = h.signals[j];
      expect(s.format).toBe(16);
      expect(s.initialValue).toBe(dig[j][0]);
      let sum = 0;
      for (const d of dig[j]) sum += d;
      expect(((sum % 65536) + 65536) % 65536).toBe(((s.checksum % 65536) + 65536) % 65536);
      expect(s.checksum).toBeGreaterThanOrEqual(-32768);
      expect(s.checksum).toBeLessThanOrEqual(32767);
      let maxAbs = 0;
      for (const d of dig[j]) maxAbs = Math.max(maxAbs, Math.abs(d));
      expect(maxAbs).toBeLessThanOrEqual(32001);
      expect(maxAbs).toBeGreaterThan(31000);
      for (let i = 0; i < n; i++) {
        const phys = (dig[j][i] - s.baseline) / s.gain;
        expect(Math.abs(phys - src[i])).toBeLessThanOrEqual(0.5 / s.gain + 1e-9);
      }
    });
    // intercalado: bytes 0-1 = sinal 0 amostra 0, bytes 2-3 = sinal 1 amostra 0
    const dv = new DataView(out.dat.buffer);
    expect(dv.getInt16(2, true)).toBe(dig[1][0]);
  });

  it('ganho e baseline explícitos; NaN vira amostra inválida', () => {
    const out = toWfdb({ recordName: 'r', fs: 10, signals: [{ name: 'x', units: 'mV', data: [0, 1, NaN, -1], gain: 200, baseline: 10 }] });
    const h = parseWfdbHeader(out.hea);
    expect(h.signals[0].gain).toBe(200);
    expect(h.signals[0].baseline).toBe(10);
    expect(out.hea.split('\n')[0]).toBe('r 1 10 4');
    expect(Array.from(readWfdbFormat16(out.dat, 1)[0])).toEqual([10, 210, WFDB_INVALID_SAMPLE, -190]);
  });

  it('valida comprimentos e sanitiza nomes', () => {
    expect(() => toWfdb({ recordName: 'r', fs: 10, signals: [{ name: 'a', units: 'u', data: [1, 2] }, { name: 'b', units: 'u', data: [1] }] })).toThrow(/mesmo comprimento/);
    expect(() => toWfdb({ recordName: 'r', fs: 0, signals: [{ name: 'a', units: 'u', data: [1] }] })).toThrow();
    expect(sanitizeRecordName('ação/teste 1')).toBe('acao_teste_1');
    expect(sanitizeRecordName('')).toBe('record');
    const out = toWfdb({ recordName: 'r', fs: 10, signals: [{ name: 'SpO₂ óptico', units: 'a u', data: [3, 3, 3] }] });
    expect(out.hea.split('\n')[1]).toMatch(/\/a_u 16 0 /);
    expect(out.hea.split('\n')[1].endsWith('SpO_ optico')).toBe(true);
    const h = parseWfdbHeader(out.hea);
    const d = readWfdbFormat16(out.dat, 1)[0];
    expect((d[0] - h.signals[0].baseline) / h.signals[0].gain).toBeCloseTo(3, 6);
  });
});
