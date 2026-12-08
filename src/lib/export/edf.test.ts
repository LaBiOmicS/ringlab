import { describe, expect, it } from 'vitest';
import { formatEdfNumber, parseEdfHeader, readEdfSignals, toAsciiField, toEdf } from './edf';

const start = new Date(2026, 11, 8, 14, 5, 9);

function make(n = 250, fs = 25) {
  const ppg = Float64Array.from({ length: n }, (_, i) => 30000 + 500 * Math.sin(i / 3));
  const acc = Array.from({ length: Math.round((n * 10) / fs) }, (_, i) => -1.2 + (i % 7) * 0.4);
  return { ppg, acc };
}

describe('toEdf', () => {
  it('cabeçalho com tamanho exato e campos corretos', () => {
    const { ppg, acc } = make();
    const bytes = toEdf({
      patientId: 'X F 01-JAN-1990 João', recordingId: 'Startdate 08-DEC-2026 RingLab R02', start, recordDurationS: 1,
      signals: [
        { label: 'PPG', physicalDimension: 'adu', fs: 25, data: ppg, prefiltering: 'none', transducer: 'Colmi PPG' },
        { label: 'AccX', physicalDimension: 'g', fs: 10, data: acc },
      ],
    });
    const h = parseEdfHeader(bytes);
    expect(h.headerBytes).toBe(256 * 3);
    expect(h.version).toBe('0');
    expect(h.patientId).toBe('X F 01-JAN-1990 Joao');
    expect(h.recordingId).toBe('Startdate 08-DEC-2026 RingLab R02');
    expect(h.startDate).toBe('08.12.26');
    expect(h.startTime).toBe('14.05.09');
    expect(h.start.getTime()).toBe(start.getTime());
    expect(h.numSignals).toBe(2);
    expect(h.recordDurationS).toBe(1);
    expect(h.numRecords).toBe(10);
    expect(h.signals[0]).toMatchObject({ label: 'PPG', physicalDimension: 'adu', digitalMin: -32768, digitalMax: 32767, samplesPerRecord: 25, prefiltering: 'none', transducer: 'Colmi PPG' });
    expect(h.signals[1].samplesPerRecord).toBe(10);
    expect(bytes.length).toBe(256 * 3 + 10 * (25 + 10) * 2);
    // todos os bytes do cabeçalho são ASCII imprimível
    for (let i = 0; i < 768; i++) expect(bytes[i] >= 0x20 && bytes[i] <= 0x7e).toBe(true);
    // larguras: offset do campo ns = 252, rótulos começam em 256
    expect(String.fromCharCode(...bytes.slice(252, 256))).toBe('2   ');
    expect(String.fromCharCode(...bytes.slice(256, 272))).toBe('PPG             ');
  });

  it('valores voltam dentro do erro de quantização', () => {
    const { ppg, acc } = make();
    const bytes = toEdf({ patientId: 'p', recordingId: 'r', start, recordDurationS: 1, signals: [
      { label: 'PPG', physicalDimension: 'adu', fs: 25, data: ppg },
      { label: 'AccX', physicalDimension: 'g', fs: 10, data: acc },
    ] });
    const { header, data } = readEdfSignals(bytes);
    for (const [k, src] of [[0, ppg], [1, acc]] as const) {
      const s = header.signals[k];
      expect(s.physicalMin).toBeLessThanOrEqual(Math.min(...src) + 1e-9);
      expect(s.physicalMax).toBeGreaterThanOrEqual(Math.max(...src) - 1e-9);
      const q = (s.physicalMax - s.physicalMin) / 65535;
      for (let i = 0; i < src.length; i++) expect(Math.abs(data[k][i] - src[i])).toBeLessThanOrEqual(q / 2 + 1e-9);
    }
  });

  it('completa o último registro repetindo o último valor', () => {
    const data = [1, 2, 3, 4, 5, 6, 7];
    const bytes = toEdf({ patientId: 'p', recordingId: 'r', start, recordDurationS: 2, signals: [{ label: 'S', physicalDimension: 'u', fs: 2, data }] });
    const { header, data: out } = readEdfSignals(bytes);
    expect(header.numRecords).toBe(2);
    expect(header.recordDurationS).toBe(2);
    expect(out[0].length).toBe(8);
    expect(out[0][7]).toBeCloseTo(7, 3);
    expect(out[0][6]).toBeCloseTo(7, 3);
  });

  it('min = max e faixa física explícita', () => {
    const bytes = toEdf({ patientId: 'p', recordingId: 'r', start, recordDurationS: 1, signals: [
      { label: 'C', physicalDimension: 'u', fs: 4, data: [5, 5, 5, 5] },
      { label: 'D', physicalDimension: 'g', fs: 4, data: [0, 1, 2, 9], physicalMin: -4, physicalMax: 4 },
    ] });
    const { header, data } = readEdfSignals(bytes);
    expect(header.signals[0].physicalMin).toBe(4);
    expect(header.signals[0].physicalMax).toBe(6);
    for (const v of data[0]) expect(v).toBeCloseTo(5, 3);
    expect(header.signals[1].physicalMin).toBe(-4);
    expect(data[1][3]).toBeCloseTo(4, 3); // saturado no máximo físico
  });

  it('exige fs × duração inteiro', () => {
    expect(() => toEdf({ patientId: 'p', recordingId: 'r', start, recordDurationS: 1, signals: [{ label: 'S', physicalDimension: 'u', fs: 12.5, data: [1] }] })).toThrow(/não é inteiro/);
    expect(() => toEdf({ patientId: 'p', recordingId: 'r', start, recordDurationS: 2, signals: [{ label: 'S', physicalDimension: 'u', fs: 12.5, data: [1] }] })).not.toThrow();
    expect(() => toEdf({ patientId: 'p', recordingId: 'r', start, recordDurationS: 1, signals: [] })).toThrow();
  });

  it('trunca campos longos e substitui não ASCII', () => {
    expect(toAsciiField('SpO₂ ação')).toBe('SpO_ acao');
    const bytes = toEdf({ patientId: 'x'.repeat(100), recordingId: 'r', start, recordDurationS: 1, signals: [{ label: 'Canal óptico SpO₂ muito longo', physicalDimension: 'adu', fs: 1, data: [1, 2] }] });
    const h = parseEdfHeader(bytes);
    expect(h.patientId).toBe('x'.repeat(80));
    expect(h.signals[0].label).toBe('Canal optico SpO');
  });
});

describe('formatEdfNumber', () => {
  it('cabe em 8 caracteres e respeita a direção', () => {
    expect(formatEdfNumber(5, 8, 'down')).toBe('5');
    expect(formatEdfNumber(-123.456789, 8, 'down')).toBe('-123.457');
    expect(formatEdfNumber(123.456789, 8, 'up')).toBe('123.4568');
    expect(formatEdfNumber(-0.0000001, 8, 'nearest')).toBe('0');
    expect(formatEdfNumber(12345678)).toBe('12345678');
    expect(() => formatEdfNumber(123456789)).toThrow();
  });
});
