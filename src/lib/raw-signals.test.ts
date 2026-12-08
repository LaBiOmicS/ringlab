import { describe, expect, it } from 'vitest';
import { parseRawPacket, rateStats, samplesToCsv } from './raw-signals';

const pkt = (bytes: number[]) => {
  const p = new Uint8Array(16);
  p.set(bytes);
  return p;
};

describe('parseRawPacket', () => {
  it('decodifica PPG (subtipo 0x02) em 16 bits big-endian', () => {
    const s = parseRawPacket(pkt([0xa1, 0x02, 0x12, 0x34, 0x00, 0xff, 0x01, 0x00, 0x00, 0x10]), 1000);
    expect(s?.channel).toBe('ppg');
    expect(s?.values).toEqual({ value: 0x1234, max: 0xff, min: 0x100, diff: 0x10 });
    expect(s?.t).toBe(1000);
  });

  it('decodifica o canal de SpO₂ (subtipo 0x01)', () => {
    const s = parseRawPacket(pkt([0xa1, 0x01, 0x01, 0x02, 0, 99, 0, 95, 0, 4]), 0);
    expect(s?.channel).toBe('spo2');
    expect(s?.values).toEqual({ value: 0x0102, max: 99, min: 95, diff: 4 });
  });

  it('decodifica o acelerômetro (subtipo 0x03) com sinal de 12 bits', () => {
    // Y = 0x7FF (2047), Z = 0x800 (-2048), X = 0xFFF (-1)
    const s = parseRawPacket(pkt([0xa1, 0x03, 0x7f, 0x0f, 0x80, 0x00, 0xff, 0x0f]), 0);
    expect(s?.channel).toBe('accel');
    expect(s?.values).toEqual({ x: -1, y: 2047, z: -2048 });
  });

  it('ignora outros comandos e subtipos', () => {
    expect(parseRawPacket(pkt([0x03, 0x02]), 0)).toBeNull();
    expect(parseRawPacket(pkt([0xa1, 0x09]), 0)).toBeNull();
  });
});

describe('rateStats', () => {
  it('calcula taxa, mediana e perdas', () => {
    // 10 Hz regular com um buraco de 500 ms
    const times = [0, 100, 200, 300, 800, 900, 1000];
    const s = rateStats(times);
    expect(s.count).toBe(7);
    expect(s.durationS).toBe(1);
    expect(s.meanHz).toBeCloseTo(6, 5);
    expect(s.medianIntervalMs).toBe(100);
    expect(s.maxIntervalMs).toBe(500);
    // buraco de 500 ms com mediana de 100 ms = 4 amostras faltando
    expect(s.lostEstimate).toBe(4);
    expect(s.lostPercent).toBeCloseTo((100 * 4) / 11, 5);
  });

  it('conta a perda de uma única amostra', () => {
    const s = rateStats([0, 40, 80, 160, 200, 240]);
    expect(s.lostEstimate).toBe(1);
  });

  it('não quebra com poucas amostras', () => {
    expect(rateStats([]).meanHz).toBe(0);
    expect(rateStats([5]).count).toBe(1);
  });
});

describe('samplesToCsv', () => {
  it('gera cabeçalho e uma linha por amostra', () => {
    const s = parseRawPacket(pkt([0xa1, 0x02, 0x00, 0x05]), 1700000000000)!;
    const csv = samplesToCsv([s]).trim().split('\n');
    expect(csv[0]).toBe('t_ms,iso_time,channel,value,max,min,diff,x,y,z,packet_hex');
    expect(csv[1]).toMatch(/^1700000000000\.000,2023-11-14T22:13:20\.000Z,ppg,5,0,0,0,,,,a10200050000/);
  });
});
