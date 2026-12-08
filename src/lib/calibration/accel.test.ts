import { describe, expect, it } from 'vitest';
import { applyAccelCalibration, calibrateFromSamples, computeAccelCalibration, nominalAccelCalibration, POSES, summarizeStatic, type Pose, type Vec3 } from './accel';
import { gaussian, seededRandom } from '../dsp/synthetic';

const trueOffset = { x: 23, y: -17, z: 31 };
const trueGain = { x: 498, y: 523, z: 507 };
const gravity: Record<Pose, Vec3> = {
  '+x': { x: 1, y: 0, z: 0 }, '-x': { x: -1, y: 0, z: 0 },
  '+y': { x: 0, y: 1, z: 0 }, '-y': { x: 0, y: -1, z: 0 },
  '+z': { x: 0, y: 0, z: 1 }, '-z': { x: 0, y: 0, z: -1 },
};

function simulate(pose: Pose, n: number, rand: () => number, noise = 3, motion = 0): Vec3[] {
  const g = gravity[pose];
  return Array.from({ length: n }, (_, i) => ({
    x: Math.round(trueOffset.x + trueGain.x * g.x + noise * gaussian(rand) + motion * Math.sin(i)),
    y: Math.round(trueOffset.y + trueGain.y * g.y + noise * gaussian(rand)),
    z: Math.round(trueOffset.z + trueGain.z * g.z + noise * gaussian(rand)),
  }));
}

describe('summarizeStatic', () => {
  it('média, desvio e parado', () => {
    const s = summarizeStatic([{ x: 1, y: 2, z: 3 }, { x: 3, y: 2, z: 5 }]);
    expect(s.mean).toEqual({ x: 2, y: 2, z: 4 });
    expect(s.std.x).toBeCloseTo(Math.SQRT2, 9);
    expect(s.n).toBe(2);
    expect(s.still).toBe(true);
    const rand = seededRandom(1);
    expect(summarizeStatic(simulate('+z', 100, rand, 3, 60)).still).toBe(false);
    expect(summarizeStatic([]).still).toBe(false);
  });
});

describe('computeAccelCalibration', () => {
  it('recupera offset e ganho com erro < 1%', () => {
    const rand = seededRandom(7);
    const caps = Object.fromEntries(POSES.map((p) => [p, summarizeStatic(simulate(p, 200, rand)).mean])) as Record<Pose, Vec3>;
    const cal = computeAccelCalibration(caps);
    for (const a of ['x', 'y', 'z'] as const) {
      expect(Math.abs(cal.countsPerG[a] - trueGain[a]) / trueGain[a]).toBeLessThan(0.01);
      expect(Math.abs(cal.offset[a] - trueOffset[a]) / trueGain[a]).toBeLessThan(0.01);
    }
    expect(cal.residualG).toBeLessThan(0.01);
    expect(cal.warnings).toEqual([]);
    expect(cal.warningCodes).toEqual([]);
    const g = applyAccelCalibration({ x: trueOffset.x, y: trueOffset.y + trueGain.y * 0.5, z: trueOffset.z - trueGain.z }, cal);
    expect(g.x).toBeCloseTo(0, 2);
    expect(g.y).toBeCloseTo(0.5, 2);
    expect(g.z).toBeCloseTo(-1, 2);
    // serializável
    expect(JSON.parse(JSON.stringify(cal))).toEqual(cal);
  });

  it('avisa orientação errada', () => {
    const rand = seededRandom(3);
    const caps = Object.fromEntries(POSES.map((p) => [p, summarizeStatic(simulate(p, 50, rand)).mean])) as Record<Pose, Vec3>;
    caps['+y'] = summarizeStatic(simulate('+z', 50, rand)).mean; // usuário deixou o anel na pose errada
    const cal = computeAccelCalibration(caps);
    expect(cal.warningCodes.some((w) => w.code === 'wrong-orientation' && w.params?.pose === 2)).toBe(true);
    expect(cal.warnings.length).toBe(cal.warningCodes.length);
    expect(cal.residualG).toBeGreaterThan(0.05);
  });

  it('avisa ganho discrepante e poses trocadas', () => {
    const caps: Record<Pose, Vec3> = {
      '+x': { x: 700, y: 0, z: 0 }, '-x': { x: -700, y: 0, z: 0 },
      '+y': { x: 0, y: 500, z: 0 }, '-y': { x: 0, y: -500, z: 0 },
      '+z': { x: 0, y: 0, z: -500 }, '-z': { x: 0, y: 0, z: 500 },
    };
    const cal = computeAccelCalibration(caps);
    const codes = cal.warningCodes.map((w) => w.code);
    expect(codes).toContain('axis-gain-mismatch');
    expect(codes).toContain('nonpositive-gain');
    expect(codes).toContain('wrong-orientation');
  });

  it('rejeita capturas ausentes', () => {
    expect(() => computeAccelCalibration({ '+x': { x: 1, y: 0, z: 0 } } as unknown as Record<Pose, Vec3>)).toThrow();
  });

  it('calibrateFromSamples marca captura com movimento', () => {
    const rand = seededRandom(11);
    const samples = Object.fromEntries(POSES.map((p) => [p, simulate(p, 100, rand, 3, p === '-x' ? 80 : 0)])) as Record<Pose, Vec3[]>;
    const cal = calibrateFromSamples(samples);
    expect(cal.warningCodes.filter((w) => w.code === 'not-still').map((w) => w.params?.pose)).toEqual([1]);
    expect(cal.summaries['+x'].still).toBe(true);
  });

  it('calibração nominal', () => {
    const c = nominalAccelCalibration();
    expect(applyAccelCalibration({ x: 512, y: -256, z: 0 }, c)).toEqual({ x: 1, y: -0.5, z: 0 });
  });
});
