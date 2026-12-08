/**
 * Decodificação dos pacotes do modo de dados brutos (comando 0xA1) e
 * estatísticas de amostragem.
 *
 * Layout segundo edgeimpulse/example-data-collection-colmi-r02 (ring.py) e o
 * código de @atc1441 usado no app original. Subtipos:
 *   0x01: canal óptico usado para SpO₂  — valor (bytes 2-3), máx (5), mín (7), dif (9)
 *   0x02: PPG                           — valor (2-3), máx (4-5), mín (6-7), dif (8-9), 16 bits big-endian
 *   0x03: acelerômetro                  — Y (2-3), Z (4-5), X (6-7), 12 bits com sinal
 * Não validado no R10: é justamente o que o teste de viabilidade verifica.
 */

export type RawChannel = 'ppg' | 'spo2' | 'accel';

export interface RawSample {
  channel: RawChannel;
  /** Momento de chegada no navegador, em ms (epoch, com fração). Não é o instante da amostra no anel. */
  t: number;
  /** Valores decodificados; nomes dependem do canal */
  values: Record<string, number>;
  /** Pacote original em hexadecimal, para auditoria */
  hex: string;
}

const u16 = (hi: number, lo: number) => (hi << 8) | lo;
const int12 = (hi: number, lo: number) => {
  const v = ((hi << 4) | (lo & 0x0f)) & 0xfff;
  return v > 2047 ? v - 4096 : v;
};

export function toHex(packet: Uint8Array): string {
  return Array.from(packet, (b) => b.toString(16).padStart(2, '0')).join('');
}

/**
 * Decodifica um pacote 0xA1. Retorna null para outros comandos ou subtipos desconhecidos.
 */
export function parseRawPacket(packet: Uint8Array, t: number): RawSample | null {
  if (packet.length < 10 || packet[0] !== 0xa1) return null;
  const hex = toHex(packet);
  switch (packet[1]) {
    case 0x01:
      return {
        channel: 'spo2', t, hex,
        values: { value: u16(packet[2], packet[3]), max: packet[5], min: packet[7], diff: packet[9] },
      };
    case 0x02:
      return {
        channel: 'ppg', t, hex,
        values: {
          value: u16(packet[2], packet[3]),
          max: u16(packet[4], packet[5]),
          min: u16(packet[6], packet[7]),
          diff: u16(packet[8], packet[9]),
        },
      };
    case 0x03:
      return {
        channel: 'accel', t, hex,
        values: { x: int12(packet[6], packet[7]), y: int12(packet[2], packet[3]), z: int12(packet[4], packet[5]) },
      };
    default:
      return null;
  }
}

export interface RateStats {
  count: number;
  /** Duração entre a primeira e a última amostra, em s */
  durationS: number;
  /** Taxa média de chegada, em Hz */
  meanHz: number;
  /** Intervalo entre chegadas, em ms */
  medianIntervalMs: number;
  p95IntervalMs: number;
  maxIntervalMs: number;
  /** Desvio-padrão do intervalo, em ms (jitter) */
  jitterMs: number;
  /**
   * Amostras perdidas (estimativa): para cada intervalo acima de 1,5× a mediana,
   * conta round(intervalo / mediana) − 1 amostras faltando.
   */
  lostEstimate: number;
  /** Perdas estimadas sobre o total esperado, em % */
  lostPercent: number;
}

function percentile(sorted: number[], p: number): number {
  if (sorted.length === 0) return NaN;
  const idx = Math.min(sorted.length - 1, Math.max(0, Math.ceil((p / 100) * sorted.length) - 1));
  return sorted[idx];
}

/** Estatísticas de amostragem a partir dos instantes de chegada (ms). */
export function rateStats(times: number[]): RateStats {
  const count = times.length;
  if (count < 2) {
    return { count, durationS: 0, meanHz: 0, medianIntervalMs: NaN, p95IntervalMs: NaN, maxIntervalMs: NaN, jitterMs: NaN, lostEstimate: 0, lostPercent: 0 };
  }
  const intervals: number[] = [];
  for (let i = 1; i < count; i++) intervals.push(times[i] - times[i - 1]);
  const sorted = [...intervals].sort((a, b) => a - b);
  const durationMs = times[count - 1] - times[0];
  const mean = durationMs / intervals.length;
  const variance = intervals.reduce((acc, x) => acc + (x - mean) ** 2, 0) / intervals.length;
  const median = percentile(sorted, 50);
  const lostEstimate = median > 0
    ? intervals.filter((x) => x > 1.5 * median).reduce((acc, x) => acc + Math.round(x / median) - 1, 0)
    : 0;
  return {
    count,
    durationS: durationMs / 1000,
    meanHz: durationMs > 0 ? (intervals.length * 1000) / durationMs : 0,
    medianIntervalMs: median,
    p95IntervalMs: percentile(sorted, 95),
    maxIntervalMs: sorted[sorted.length - 1],
    jitterMs: Math.sqrt(variance),
    lostEstimate,
    lostPercent: (100 * lostEstimate) / (count + lostEstimate),
  };
}

/** CSV "tidy": uma linha por pacote, com o pacote bruto para auditoria. */
export function samplesToCsv(samples: RawSample[]): string {
  const header = 't_ms,iso_time,channel,value,max,min,diff,x,y,z,packet_hex';
  const lines = samples.map((s) => {
    const v = s.values;
    const f = (k: string) => (k in v ? String(v[k]) : '');
    return [
      s.t.toFixed(3), new Date(s.t).toISOString(), s.channel,
      f('value'), f('max'), f('min'), f('diff'), f('x'), f('y'), f('z'), s.hex,
    ].join(',');
  });
  return [header, ...lines].join('\n') + '\n';
}
