import { describe, expect, it } from 'vitest';
import { estimateSampleRate, resampleUniform } from './resample';
import { seededRandom } from './synthetic';

describe('resampleUniform', () => {
  it('interpola linearmente numa grade uniforme', () => {
    const r = resampleUniform([0, 1000, 2000], [0, 10, 0], 2);
    expect(r.t0Ms).toBe(0);
    expect(Array.from(r.values)).toEqual([0, 5, 10, 5, 0]);
    expect(r.gaps).toEqual([]);
  });

  it('ordena timestamps e faz média de duplicados', () => {
    const r = resampleUniform([1000, 0, 500, 500], [10, 0, 2, 4], 2);
    expect(Array.from(r.values)).toEqual([0, 3, 10]);
  });

  it('descarta não finitos', () => {
    const r = resampleUniform([0, 500, NaN, 1000], [0, NaN, 3, 10], 2);
    expect(Array.from(r.values)).toEqual([0, 5, 10]);
  });

  it('reporta lacunas maiores que maxGapS', () => {
    const r = resampleUniform([0, 100, 2600, 2700], [0, 1, 26, 27], 10, { maxGapS: 1 });
    expect(r.gaps).toHaveLength(1);
    expect(r.gaps[0].startS).toBeCloseTo(0.1);
    expect(r.gaps[0].endS).toBeCloseTo(2.6);
    expect(r.values[13]).toBeCloseTo(13); // interpolado dentro da lacuna
    expect(r.values.length).toBe(28);
  });

  it('casos degenerados', () => {
    expect(resampleUniform([], [], 10).values.length).toBe(0);
    expect(Array.from(resampleUniform([5], [7], 10).values)).toEqual([7]);
    expect(() => resampleUniform([0, 1], [0], 10)).toThrow();
    expect(() => resampleUniform([0, 1], [0, 1], 0)).toThrow();
  });
});

describe('estimateSampleRate', () => {
  it('usa a mediana dos intervalos', () => {
    const rand = seededRandom(5);
    const t = Array.from({ length: 500 }, (_, i) => i * 40 + (rand() * 2 - 1) * 8);
    expect(Math.abs(estimateSampleRate(t)! - 25)).toBeLessThan(1);
  });
  it('lida com chegadas em rajada', () => {
    const t: number[] = [];
    for (let k = 0; k < 50; k++) for (let j = 0; j < 5; j++) t.push(k * 200);
    expect(estimateSampleRate(t)).toBeCloseTo(25, 0);
  });
});
