/**
 * Calibração estática do acelerômetro em seis posições, usando a gravidade
 * (1 g) como referência. Para cada eixo a, com P = leitura média com o eixo
 * apontando para cima (+a, recebe +1 g) e N = apontando para baixo (−a):
 *   offset_a     = (P + N) / 2
 *   countsPerG_a = (P − N) / 2
 * Não corrige desalinhamento entre eixos (cross-axis); o residualG indica o
 * quanto isso (e o ruído) pesa.
 *
 * Todos os tipos são objetos simples (serializáveis em JSON / IndexedDB).
 */

import type { Notice } from '../dsp/notices';

export type { Notice } from '../dsp/notices';

export interface Vec3 {
  x: number;
  y: number;
  z: number;
}

export type Axis = 'x' | 'y' | 'z';
export type Pose = '+x' | '-x' | '+y' | '-y' | '+z' | '-z';
export const POSES: readonly Pose[] = ['+x', '-x', '+y', '-y', '+z', '-z'];

/** Ganho nominal (±4 g em 12 bits ≈ 512 contagens/g) — NÃO verificado no hardware. */
export const NOMINAL_COUNTS_PER_G = 512;
/** Desvio padrão máximo por eixo para considerar o anel parado: 0,03 g (≈ 15 contagens no ganho nominal). */
export const DEFAULT_STILL_THRESHOLD_G = 0.03;

export interface StaticSummary {
  mean: Vec3;
  /** Desvio padrão amostral por eixo (contagens) */
  std: Vec3;
  n: number;
  /** true se n ≥ 2 e os três desvios < stillThresholdG × countsPerG */
  still: boolean;
}

export interface SummarizeOptions {
  /** Padrão NOMINAL_COUNTS_PER_G */
  countsPerG?: number;
  /** Padrão DEFAULT_STILL_THRESHOLD_G */
  stillThresholdG?: number;
}

export function summarizeStatic(samples: ReadonlyArray<Vec3>, opts: SummarizeOptions = {}): StaticSummary {
  const n = samples.length;
  const cpg = opts.countsPerG ?? NOMINAL_COUNTS_PER_G;
  const thr = (opts.stillThresholdG ?? DEFAULT_STILL_THRESHOLD_G) * cpg;
  if (n === 0) return { mean: { x: NaN, y: NaN, z: NaN }, std: { x: NaN, y: NaN, z: NaN }, n: 0, still: false };
  const mean = { x: 0, y: 0, z: 0 };
  for (const s of samples) {
    mean.x += s.x / n;
    mean.y += s.y / n;
    mean.z += s.z / n;
  }
  const v = { x: 0, y: 0, z: 0 };
  for (const s of samples) {
    v.x += (s.x - mean.x) ** 2;
    v.y += (s.y - mean.y) ** 2;
    v.z += (s.z - mean.z) ** 2;
  }
  const d = Math.max(1, n - 1);
  const std = { x: Math.sqrt(v.x / d), y: Math.sqrt(v.y / d), z: Math.sqrt(v.z / d) };
  const still = n >= 2 && std.x < thr && std.y < thr && std.z < thr;
  return { mean, std, n, still };
}

export interface AccelCalibration {
  /** Contagens correspondentes a 0 g */
  offset: Vec3;
  /** Contagens por g */
  countsPerG: Vec3;
  /** RMS de (|vetor calibrado| − 1) nas seis posições, em g */
  residualG: number;
  /** Avisos legíveis (português) */
  warnings: string[];
  /** Avisos como códigos estáveis (ver ACCEL_WARNING_CODES) */
  warningCodes: Notice[];
}

/**
 * Códigos de `AccelCalibration.warningCodes`:
 *  wrong-orientation {pose, axisIndex, fraction, sign}
 *      a captura da pose não tem o eixo esperado dominante (|v_a|/|v| < 0,8,
 *      ou seja, inclinação > ~37°) ou o sinal está trocado (sign = −1).
 *      pose é codificada como índice em POSES (0:'+x' 1:'-x' 2:'+y' 3:'-y' 4:'+z' 5:'-z'); axisIndex 0:x 1:y 2:z
 *  nonpositive-gain {axisIndex, countsPerG}
 *      P ≤ N num eixo (poses trocadas); calibração inválida
 *  axis-gain-mismatch {axisIndex, countsPerG, othersMean, deviation}
 *      ganho do eixo difere > 25% da média dos outros dois
 *  high-residual {residualG}
 *      residualG > 0,05 g (desalinhamento, movimento durante a captura ou pose errada)
 *  not-still {pose, stdG}   (só em validateCaptures, quando se passam resumos)
 *      captura com movimento (desvio acima do limiar)
 */
export const ACCEL_WARNING_CODES = ['wrong-orientation', 'nonpositive-gain', 'axis-gain-mismatch', 'high-residual', 'not-still'] as const;

const AXES: Axis[] = ['x', 'y', 'z'];

export function applyAccelCalibration(raw: Vec3, cal: Pick<AccelCalibration, 'offset' | 'countsPerG'>): Vec3 {
  return {
    x: (raw.x - cal.offset.x) / cal.countsPerG.x,
    y: (raw.y - cal.offset.y) / cal.countsPerG.y,
    z: (raw.z - cal.offset.z) / cal.countsPerG.z,
  };
}

/** Calibração nominal (offset 0, 512 contagens/g) para usar antes de calibrar. */
export function nominalAccelCalibration(countsPerG = NOMINAL_COUNTS_PER_G): AccelCalibration {
  return { offset: { x: 0, y: 0, z: 0 }, countsPerG: { x: countsPerG, y: countsPerG, z: countsPerG }, residualG: NaN, warnings: [], warningCodes: [] };
}

export function computeAccelCalibration(captures: Record<Pose, Vec3>): AccelCalibration {
  const warnings: string[] = [];
  const warningCodes: Notice[] = [];
  for (const pose of POSES) {
    const c = captures[pose];
    if (!c || ![c.x, c.y, c.z].every(Number.isFinite)) throw new Error(`Calibração: captura ausente ou inválida para a pose ${pose}`);
  }
  // orientação: o eixo esperado deve dominar e ter o sinal certo
  POSES.forEach((pose, pi) => {
    const c = captures[pose];
    const axis = pose[1] as Axis;
    const sign = pose[0] === '+' ? 1 : -1;
    const norm = Math.hypot(c.x, c.y, c.z);
    const frac = norm > 0 ? Math.abs(c[axis]) / norm : 0;
    const signOk = Math.sign(c[axis]) === sign;
    if (frac < 0.8 || !signOk) {
      warnings.push(`Pose ${pose}: o eixo ${axis.toUpperCase()} não está alinhado com a gravidade (${Math.round(frac * 100)}% do vetor${signOk ? '' : ', sinal invertido'}). Verifique a orientação do anel.`);
      warningCodes.push({ code: 'wrong-orientation', params: { pose: pi, axisIndex: AXES.indexOf(axis), fraction: frac, sign: signOk ? 1 : -1 } });
    }
  });
  const offset = { x: 0, y: 0, z: 0 };
  const countsPerG = { x: 0, y: 0, z: 0 };
  for (const a of AXES) {
    const P = captures[`+${a}` as Pose][a];
    const N = captures[`-${a}` as Pose][a];
    offset[a] = (P + N) / 2;
    countsPerG[a] = (P - N) / 2;
    if (!(countsPerG[a] > 0)) {
      warnings.push(`Eixo ${a.toUpperCase()}: ganho não positivo (${countsPerG[a].toFixed(1)}); as poses +${a} e −${a} parecem trocadas.`);
      warningCodes.push({ code: 'nonpositive-gain', params: { axisIndex: AXES.indexOf(a), countsPerG: countsPerG[a] } });
    }
  }
  for (const a of AXES) {
    const others = AXES.filter((b) => b !== a).map((b) => countsPerG[b]);
    const m = (others[0] + others[1]) / 2;
    const dev = m !== 0 ? (countsPerG[a] - m) / m : Infinity;
    if (Math.abs(dev) > 0.25) {
      warnings.push(`Eixo ${a.toUpperCase()}: ganho ${countsPerG[a].toFixed(1)} contagens/g difere ${Math.round(dev * 100)}% da média dos outros eixos (${m.toFixed(1)}).`);
      warningCodes.push({ code: 'axis-gain-mismatch', params: { axisIndex: AXES.indexOf(a), countsPerG: countsPerG[a], othersMean: m, deviation: dev } });
    }
  }
  let ss = 0;
  for (const pose of POSES) {
    const g = applyAccelCalibration(captures[pose], { offset, countsPerG });
    const e = Math.hypot(g.x, g.y, g.z) - 1;
    ss += e * e;
  }
  const residualG = Math.sqrt(ss / POSES.length);
  if (!(residualG <= 0.05)) {
    warnings.push(`Resíduo alto (${residualG.toFixed(3)} g): repita as capturas com o anel parado e bem alinhado.`);
    warningCodes.push({ code: 'high-residual', params: { residualG } });
  }
  return { offset, countsPerG, residualG, warnings, warningCodes };
}

/**
 * Conveniência: recebe as amostras cruas de cada pose, resume, calibra e
 * acrescenta avisos 'not-still' para capturas com movimento.
 */
export function calibrateFromSamples(
  samples: Record<Pose, ReadonlyArray<Vec3>>,
  opts: SummarizeOptions = {},
): AccelCalibration & { summaries: Record<Pose, StaticSummary> } {
  const summaries = {} as Record<Pose, StaticSummary>;
  for (const p of POSES) summaries[p] = summarizeStatic(samples[p] ?? [], opts);
  const cal = computeAccelCalibration(Object.fromEntries(POSES.map((p) => [p, summaries[p].mean])) as Record<Pose, Vec3>);
  const cpg = opts.countsPerG ?? NOMINAL_COUNTS_PER_G;
  POSES.forEach((p, pi) => {
    const s = summaries[p];
    if (!s.still) {
      const stdG = Math.max(s.std.x, s.std.y, s.std.z) / cpg;
      cal.warnings.push(`Pose ${p}: o anel se moveu durante a captura (desvio ${Number.isFinite(stdG) ? stdG.toFixed(3) : '?'} g); repita.`);
      cal.warningCodes.push({ code: 'not-still', params: { pose: pi, stdG } });
    }
  });
  return { ...cal, summaries };
}
