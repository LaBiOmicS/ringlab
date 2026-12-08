/**
 * Exportação no formato WFDB (PhysioNet), formato de sinal 16: amostras de
 * 16 bits little-endian, intercaladas (amostra 0 de todos os sinais, depois
 * amostra 1, ...). Valor −32768 é reservado para "amostra inválida" (NaN).
 *
 * Cabeçalho (.hea):
 *   linha de registro: nome nsig fs nsamp [hh:mm:ss dd/mm/yyyy]
 *   linhas de sinal:   nome.dat 16 ganho(baseline)/unidade adcres adczero valorinicial checksum blocksize descrição
 * físico = (adu − baseline) / ganho.
 */

export interface WfdbSignalInput {
  name: string;
  units: string;
  data: Float64Array | number[];
  /** adu por unidade física. Padrão: mapeia a faixa dos dados para ±32000 adu */
  gain?: number;
  /** adu correspondente a 0 físico (inteiro). Padrão: 0 se gain foi dado, senão centraliza a faixa */
  baseline?: number;
}

export interface WfdbParams {
  recordName: string;
  fs: number;
  start?: Date;
  signals: WfdbSignalInput[];
}

export interface WfdbOutput {
  hea: string;
  dat: Uint8Array;
  /** Nome de registro efetivamente usado (sanitizado) */
  recordName: string;
  /** Nome do arquivo de sinais referenciado no cabeçalho */
  datFileName: string;
}

export const WFDB_INVALID_SAMPLE = -32768;

/** Nomes de registro WFDB: só [A-Za-z0-9_]. */
export function sanitizeRecordName(name: string): string {
  const s = name
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .replace(/[^A-Za-z0-9_]/g, '_');
  return s.length ? s : 'record';
}

/** Unidades não podem conter espaços nem caracteres de controle. */
function sanitizeToken(s: string, fallback: string): string {
  const t = s
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .replace(/[^\x21-\x7e]/g, '_');
  return t.length ? t : fallback;
}

function sanitizeDescription(s: string): string {
  return s
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .replace(/[\r\n\t]/g, ' ')
    .replace(/[^\x20-\x7e]/g, '_')
    .trim();
}

function fmtNum(v: number): string {
  // 12 algarismos significativos, sem notação exponencial desnecessária
  const s = Number(v.toPrecision(12)).toString();
  return s;
}

const pad2 = (n: number) => String(n).padStart(2, '0');

export function toWfdb(params: WfdbParams): WfdbOutput {
  const { fs, signals } = params;
  if (!(fs > 0) || !Number.isFinite(fs)) throw new Error(`WFDB: fs inválida (${fs})`);
  if (signals.length === 0) throw new Error('WFDB: é preciso ao menos um sinal');
  const nsamp = signals[0].data.length;
  signals.forEach((s, i) => {
    if (s.data.length !== nsamp) {
      throw new Error(`WFDB: todos os sinais devem ter o mesmo comprimento (sinal #${i} "${s.name}" tem ${s.data.length}, esperado ${nsamp}); reamostre para uma grade comum`);
    }
  });
  const recordName = sanitizeRecordName(params.recordName);
  const datFileName = `${recordName}.dat`;
  const nsig = signals.length;

  const conv = signals.map((s) => {
    let gain = s.gain;
    let baseline = s.baseline;
    if (gain === undefined) {
      let lo = Infinity;
      let hi = -Infinity;
      for (const v of s.data) {
        if (!Number.isFinite(v)) continue;
        if (v < lo) lo = v;
        if (v > hi) hi = v;
      }
      if (lo === Infinity) {
        lo = 0;
        hi = 0;
      }
      const half = (hi - lo) / 2;
      const mid = (hi + lo) / 2;
      gain = Number((half > 0 ? 32000 / half : Math.abs(mid) > 0 ? 32000 / Math.abs(mid) / 2 : 1).toPrecision(12));
      if (baseline === undefined) baseline = Math.round(-mid * gain);
    }
    if (!(gain > 0) || !Number.isFinite(gain)) throw new Error(`WFDB: ganho inválido para "${s.name}" (${gain})`);
    gain = Number(fmtNum(gain));
    baseline = Math.round(baseline ?? 0);
    return { gain, baseline };
  });

  const dat = new Uint8Array(nsamp * nsig * 2);
  const dv = new DataView(dat.buffer);
  const sums = new Array<number>(nsig).fill(0);
  const init = new Array<number>(nsig).fill(0);
  for (let i = 0; i < nsamp; i++) {
    for (let j = 0; j < nsig; j++) {
      const v = signals[j].data[i];
      let d: number;
      if (!Number.isFinite(v)) d = WFDB_INVALID_SAMPLE;
      else {
        d = Math.round(v * conv[j].gain + conv[j].baseline);
        if (d < -32767) d = -32767;
        if (d > 32767) d = 32767;
      }
      if (i === 0) init[j] = d;
      sums[j] = (sums[j] + d) | 0;
      dv.setInt16((i * nsig + j) * 2, d, true);
    }
  }

  let rec = `${recordName} ${nsig} ${fmtNum(fs)} ${nsamp}`;
  if (params.start) {
    const st = params.start;
    rec += ` ${pad2(st.getHours())}:${pad2(st.getMinutes())}:${pad2(st.getSeconds())} ${pad2(st.getDate())}/${pad2(st.getMonth() + 1)}/${st.getFullYear()}`;
  }
  const lines = [rec];
  signals.forEach((s, j) => {
    // checksum: soma das amostras módulo 2^16, escrita como inteiro de 16 bits com sinal
    const cks = ((sums[j] & 0xffff) << 16) >> 16;
    const units = sanitizeToken(s.units, 'NU');
    const desc = sanitizeDescription(s.name);
    lines.push(`${datFileName} 16 ${fmtNum(conv[j].gain)}(${conv[j].baseline})/${units} 16 0 ${init[j]} ${cks} 0${desc ? ' ' + desc : ''}`);
  });
  return { hea: lines.join('\n') + '\n', dat, recordName, datFileName };
}

// ---------------------------------------------------------------- leitura (para testes / verificação)

export interface WfdbSignalHeader {
  fileName: string;
  format: number;
  gain: number;
  baseline: number;
  units: string;
  adcResolution: number;
  adcZero: number;
  initialValue: number;
  checksum: number;
  blockSize: number;
  description: string;
}

export interface WfdbHeader {
  recordName: string;
  numSignals: number;
  fs: number;
  numSamples: number;
  baseTime?: string;
  baseDate?: string;
  signals: WfdbSignalHeader[];
}

export function parseWfdbHeader(hea: string): WfdbHeader {
  const lines = hea.split(/\r?\n/).filter((l) => l.trim() && !l.startsWith('#'));
  const rec = lines[0].trim().split(/\s+/);
  const numSignals = Number(rec[1]);
  const header: WfdbHeader = {
    recordName: rec[0], numSignals, fs: parseFloat(rec[2]), numSamples: Number(rec[3]), baseTime: rec[4], baseDate: rec[5], signals: [],
  };
  for (let i = 0; i < numSignals; i++) {
    const parts = lines[1 + i].trim().split(/\s+/);
    const m = /^([0-9.eE+-]+)(?:\((-?\d+)\))?(?:\/(.*))?$/.exec(parts[2]);
    if (!m) throw new Error(`WFDB: campo de ganho inválido: ${parts[2]}`);
    header.signals.push({
      fileName: parts[0], format: Number(parts[1]), gain: Number(m[1]), baseline: m[2] !== undefined ? Number(m[2]) : Number(parts[5] ?? 0),
      units: m[3] ?? 'mV', adcResolution: Number(parts[3]), adcZero: Number(parts[4]), initialValue: Number(parts[5]),
      checksum: Number(parts[6]), blockSize: Number(parts[7]), description: parts.slice(8).join(' '),
    });
  }
  return header;
}

/** Lê um .dat formato 16 intercalado; devolve amostras digitais (adu) por sinal. */
export function readWfdbFormat16(dat: Uint8Array, nsig: number): Int16Array[] {
  const n = Math.floor(dat.length / 2 / nsig);
  const dv = new DataView(dat.buffer, dat.byteOffset, dat.byteLength);
  const out = Array.from({ length: nsig }, () => new Int16Array(n));
  for (let i = 0; i < n; i++) for (let j = 0; j < nsig; j++) out[j][i] = dv.getInt16((i * nsig + j) * 2, true);
  return out;
}
