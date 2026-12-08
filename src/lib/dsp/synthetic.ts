/**
 * Geradores de sinais sintéticos (determinísticos) para testes e demonstrações.
 */

/** PRNG mulberry32 com semente. */
export function seededRandom(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** Normal padrão (Box–Muller). */
export function gaussian(rand: () => number): number {
  const u = Math.max(rand(), 1e-12);
  return Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * rand());
}

export interface SyntheticPpgOptions {
  durationS?: number;
  /** Taxa nominal do sensor */
  fs?: number;
  hrBpm?: number;
  /** Frequência respiratória (rpm) que modula amplitude e IBI */
  rrRpm?: number;
  /** Profundidade da modulação de amplitude (fração) */
  amDepth?: number;
  /** Amplitude da arritmia sinusal respiratória (ms) */
  rsaMs?: number;
  /** Jitter aleatório uniforme do IBI (± ms) */
  ibiJitterMs?: number;
  /** Ruído gaussiano relativo à amplitude do pulso */
  noise?: number;
  /** Jitter de chegada (± ms, uniforme) */
  arrivalJitterMs?: number;
  /** Fração de amostras perdidas */
  dropRate?: number;
  /** true: gera intensidade (pulso para baixo), como um sensor óptico cru */
  intensity?: boolean;
  seed?: number;
  t0Ms?: number;
}

export interface SyntheticPpg {
  tMs: number[];
  values: number[];
  /** Instantes verdadeiros dos picos sistólicos (ms epoch) */
  beatTimesMs: number[];
}

export function syntheticPpg(o: SyntheticPpgOptions = {}): SyntheticPpg {
  const D = o.durationS ?? 120;
  const fs = o.fs ?? 25;
  const hr = o.hrBpm ?? 72;
  const rr = (o.rrRpm ?? 15) / 60;
  const amDepth = o.amDepth ?? 0.2;
  const rsa = o.rsaMs ?? 40;
  const jit = o.ibiJitterMs ?? 15;
  const rand = seededRandom(o.seed ?? 1);
  const t0 = o.t0Ms ?? 1_700_000_000_000;
  // inícios de batimento
  const starts: number[] = [];
  const periods: number[] = [];
  let t = -1;
  while (t < D + 2) {
    const p = 60 / hr + (rsa / 1000) * Math.sin(2 * Math.PI * rr * t) + ((rand() * 2 - 1) * jit) / 1000;
    starts.push(t);
    periods.push(p);
    t += p;
  }
  const pulse = (ts: number): number => {
    let k = 0;
    while (k < starts.length - 1 && starts[k + 1] <= ts) k++;
    let v = 0;
    for (const j of [k - 1, k]) {
      if (j < 0) continue;
      const ph = (ts - starts[j]) / periods[j];
      v += Math.exp(-0.5 * ((ph - 0.2) / 0.07) ** 2) + 0.4 * Math.exp(-0.5 * ((ph - 0.45) / 0.1) ** 2);
    }
    return v * (1 + amDepth * Math.sin(2 * Math.PI * rr * ts));
  };
  const tMs: number[] = [];
  const values: number[] = [];
  const n = Math.floor(D * fs);
  for (let i = 0; i < n; i++) {
    if (rand() < (o.dropRate ?? 0.02)) continue;
    const ts = i / fs;
    let v = pulse(ts) + (o.noise ?? 0.05) * gaussian(rand) + 0.3 * Math.sin(2 * Math.PI * 0.05 * ts);
    v = o.intensity ? 30000 - 500 * v : 1000 + 500 * v;
    tMs.push(t0 + ts * 1000 + (rand() * 2 - 1) * (o.arrivalJitterMs ?? 8));
    values.push(Math.round(v));
  }
  const beatTimesMs = starts
    .map((s, k) => s + 0.2 * periods[k])
    .filter((s) => s >= 0 && s <= D)
    .map((s) => t0 + s * 1000);
  return { tMs, values, beatTimesMs };
}
