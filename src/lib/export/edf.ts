/**
 * Exportação em EDF (European Data Format, Kemp et al. 1992) — EDF "puro",
 * não EDF+. Amostras inteiras de 16 bits, little-endian, complemento de dois.
 *
 * Cabeçalho: 256 bytes fixos + 256 bytes por sinal, campos ASCII
 * completados com espaços. Datas usam o horário LOCAL do navegador
 * (dd.mm.yy / hh.mm.ss), como manda o formato.
 */

export interface EdfSignalInput {
  label: string;
  physicalDimension: string;
  /** Taxa de amostragem (Hz); fs·recordDurationS deve ser inteiro */
  fs: number;
  data: Float64Array | number[];
  /** Padrão: mínimo dos dados (arredondado para baixo para caber em 8 caracteres) */
  physicalMin?: number;
  /** Padrão: máximo dos dados (arredondado para cima) */
  physicalMax?: number;
  prefiltering?: string;
  transducer?: string;
}

export interface EdfParams {
  patientId: string;
  recordingId: string;
  start: Date;
  /** Duração de cada registro de dados (s). Ex.: 1 */
  recordDurationS: number;
  signals: EdfSignalInput[];
}

export const EDF_DIGITAL_MIN = -32768;
export const EDF_DIGITAL_MAX = 32767;

/** Substitui caracteres fora do ASCII imprimível: remove acentos e troca o resto por '_'. */
export function toAsciiField(s: string): string {
  return s
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .replace(/[^\x20-\x7e]/g, '_');
}

function field(s: string, width: number): string {
  const a = toAsciiField(s);
  return a.length >= width ? a.slice(0, width) : a + ' '.repeat(width - a.length);
}

/**
 * Formata número em até `width` caracteres, arredondando na direção pedida
 * ('down' para mínimos, 'up' para máximos) para não estreitar a faixa.
 */
export function formatEdfNumber(v: number, width = 8, dir: 'down' | 'up' | 'nearest' = 'nearest'): string {
  if (!Number.isFinite(v)) throw new Error(`EDF: número não finito (${v})`);
  for (let d = Math.max(0, width - 2); d >= 0; d--) {
    const f = 10 ** d;
    const r = dir === 'down' ? Math.floor(v * f + 1e-7) / f : dir === 'up' ? Math.ceil(v * f - 1e-7) / f : Math.round(v * f) / f;
    // evita imprecisão binária na volta (ex.: 0.1+0.2)
    let s = r.toFixed(d);
    if (s.includes('.')) s = s.replace(/0+$/, '').replace(/\.$/, '');
    if (s === '-0') s = '0';
    if (s.length <= width) {
      // garante a direção mesmo após toFixed
      const back = Number(s);
      const tol = 1e-9 * Math.max(1, Math.abs(v));
      if ((dir === 'down' && back > v + tol) || (dir === 'up' && back < v - tol)) continue;
      return s;
    }
  }
  throw new Error(`EDF: o número ${v} não cabe em ${width} caracteres`);
}

function pad2(n: number): string {
  return String(n).padStart(2, '0');
}

export function toEdf(params: EdfParams): Uint8Array {
  const { signals, recordDurationS } = params;
  const ns = signals.length;
  if (ns === 0) throw new Error('EDF: é preciso ao menos um sinal');
  if (ns > 9999) throw new Error('EDF: número de sinais excede 9999');
  if (!(recordDurationS > 0)) throw new Error(`EDF: recordDurationS deve ser > 0 (recebido ${recordDurationS})`);
  const durStr = formatEdfNumber(recordDurationS, 8);
  if (Math.abs(Number(durStr) - recordDurationS) > 1e-9) {
    throw new Error(`EDF: recordDurationS ${recordDurationS} não pode ser representado exatamente em 8 caracteres`);
  }

  const prepared = signals.map((s, idx) => {
    const sprF = s.fs * recordDurationS;
    const spr = Math.round(sprF);
    if (!(s.fs > 0) || Math.abs(sprF - spr) > 1e-6 || spr < 1) {
      throw new Error(
        `EDF: sinal "${s.label}" (#${idx}): fs × recordDurationS = ${s.fs} × ${recordDurationS} = ${sprF} não é inteiro positivo; ` +
          'ajuste recordDurationS (ex.: 1 s para fs inteira) ou reamostre o sinal',
      );
    }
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
    let pmin = s.physicalMin ?? lo;
    let pmax = s.physicalMax ?? hi;
    if (pmin === pmax) {
      pmin -= 1;
      pmax += 1;
    }
    if (pmin > pmax) [pmin, pmax] = [pmax, pmin];
    const pminStr = formatEdfNumber(pmin, 8, s.physicalMin === undefined ? 'down' : 'nearest');
    const pmaxStr = formatEdfNumber(pmax, 8, s.physicalMax === undefined ? 'up' : 'nearest');
    let pminN = Number(pminStr);
    let pmaxN = Number(pmaxStr);
    if (pminN === pmaxN) throw new Error(`EDF: sinal "${s.label}": mínimo e máximo físicos ficaram iguais após formatação`);
    if (pminN > pmaxN) [pminN, pmaxN] = [pmaxN, pminN];
    return { s, spr, pminStr, pmaxStr, pminN, pmaxN };
  });

  const nRecords = Math.max(1, ...prepared.map((p) => Math.ceil(p.s.data.length / p.spr)));
  if (nRecords > 99999999) throw new Error('EDF: número de registros excede o campo de 8 caracteres');

  const headerBytes = 256 * (ns + 1);
  const st = params.start;
  let h = '';
  h += field('0', 8);
  h += field(params.patientId, 80);
  h += field(params.recordingId, 80);
  h += field(`${pad2(st.getDate())}.${pad2(st.getMonth() + 1)}.${pad2(st.getFullYear() % 100)}`, 8);
  h += field(`${pad2(st.getHours())}.${pad2(st.getMinutes())}.${pad2(st.getSeconds())}`, 8);
  h += field(String(headerBytes), 8);
  h += field('', 44);
  h += field(String(nRecords), 8);
  h += field(durStr, 8);
  h += field(String(ns), 4);
  const per = (f: (p: (typeof prepared)[number]) => string, w: number) => {
    for (const p of prepared) h += field(f(p), w);
  };
  per((p) => p.s.label, 16);
  per((p) => p.s.transducer ?? '', 80);
  per((p) => p.s.physicalDimension, 8);
  per((p) => p.pminStr, 8);
  per((p) => p.pmaxStr, 8);
  per(() => String(EDF_DIGITAL_MIN), 8);
  per(() => String(EDF_DIGITAL_MAX), 8);
  per((p) => p.s.prefiltering ?? '', 80);
  per((p) => String(p.spr), 8);
  per(() => '', 32);
  if (h.length !== headerBytes) throw new Error(`EDF: erro interno, cabeçalho com ${h.length} bytes`);

  const samplesPerRecord = prepared.reduce((s, p) => s + p.spr, 0);
  const out = new Uint8Array(headerBytes + nRecords * samplesPerRecord * 2);
  for (let i = 0; i < headerBytes; i++) out[i] = h.charCodeAt(i);
  const dv = new DataView(out.buffer);
  let off = headerBytes;
  const dRange = EDF_DIGITAL_MAX - EDF_DIGITAL_MIN;
  // último valor finito de cada sinal (para NaN e para completar o último registro)
  const last = prepared.map(() => NaN);
  for (let r = 0; r < nRecords; r++) {
    prepared.forEach((p, si) => {
      const data = p.s.data;
      const gain = dRange / (p.pmaxN - p.pminN);
      for (let k = 0; k < p.spr; k++) {
        const i = r * p.spr + k;
        let v = i < data.length ? data[i] : NaN;
        if (!Number.isFinite(v)) v = Number.isFinite(last[si]) ? last[si] : data.length ? lastFinite(data) : p.pminN;
        last[si] = v;
        let d = Math.round((v - p.pminN) * gain + EDF_DIGITAL_MIN);
        if (d < EDF_DIGITAL_MIN) d = EDF_DIGITAL_MIN;
        if (d > EDF_DIGITAL_MAX) d = EDF_DIGITAL_MAX;
        dv.setInt16(off, d, true);
        off += 2;
      }
    });
  }
  return out;
}

function lastFinite(data: ArrayLike<number>): number {
  for (let i = 0; i < data.length; i++) if (Number.isFinite(data[i])) return data[i];
  return 0;
}

// ---------------------------------------------------------------- leitura

export interface EdfSignalHeader {
  label: string;
  transducer: string;
  physicalDimension: string;
  physicalMin: number;
  physicalMax: number;
  digitalMin: number;
  digitalMax: number;
  prefiltering: string;
  samplesPerRecord: number;
}

export interface EdfHeader {
  version: string;
  patientId: string;
  recordingId: string;
  /** "dd.mm.yy" */
  startDate: string;
  /** "hh.mm.ss" */
  startTime: string;
  /** Data/hora local reconstruída (anos 85–99 → 19xx, 00–84 → 20xx) */
  start: Date;
  headerBytes: number;
  reserved: string;
  numRecords: number;
  recordDurationS: number;
  numSignals: number;
  signals: EdfSignalHeader[];
}

export function parseEdfHeader(bytes: Uint8Array): EdfHeader {
  if (bytes.length < 256) throw new Error('EDF: arquivo menor que 256 bytes');
  let pos = 0;
  const take = (w: number) => {
    let s = '';
    for (let i = 0; i < w; i++) s += String.fromCharCode(bytes[pos + i]);
    pos += w;
    return s.trimEnd();
  };
  const version = take(8);
  const patientId = take(80);
  const recordingId = take(80);
  const startDate = take(8);
  const startTime = take(8);
  const headerBytes = Number(take(8));
  const reserved = take(44);
  const numRecords = Number(take(8));
  const recordDurationS = Number(take(8));
  const numSignals = Number(take(4));
  if (!Number.isInteger(numSignals) || bytes.length < 256 * (numSignals + 1)) throw new Error('EDF: cabeçalho truncado');
  const cols = (w: number) => Array.from({ length: numSignals }, () => take(w));
  const label = cols(16);
  const transducer = cols(80);
  const dim = cols(8);
  const pmin = cols(8).map(Number);
  const pmax = cols(8).map(Number);
  const dmin = cols(8).map(Number);
  const dmax = cols(8).map(Number);
  const pre = cols(80);
  const spr = cols(8).map(Number);
  const signals = label.map((l, i) => ({
    label: l, transducer: transducer[i], physicalDimension: dim[i], physicalMin: pmin[i], physicalMax: pmax[i],
    digitalMin: dmin[i], digitalMax: dmax[i], prefiltering: pre[i], samplesPerRecord: spr[i],
  }));
  const [dd, mm, yy] = startDate.split('.').map(Number);
  const [hh, mi, ss] = startTime.split('.').map(Number);
  const start = new Date(yy >= 85 ? 1900 + yy : 2000 + yy, mm - 1, dd, hh, mi, ss);
  return { version, patientId, recordingId, startDate, startTime, start, headerBytes, reserved, numRecords, recordDurationS, numSignals, signals };
}

/** Lê as amostras em unidades físicas (um array por sinal, incluindo o preenchimento do último registro). */
export function readEdfSignals(bytes: Uint8Array): { header: EdfHeader; data: Float64Array[] } {
  const header = parseEdfHeader(bytes);
  const data = header.signals.map((s) => new Float64Array(s.samplesPerRecord * header.numRecords));
  const dv = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  let off = header.headerBytes;
  for (let r = 0; r < header.numRecords; r++) {
    header.signals.forEach((s, si) => {
      const g = (s.physicalMax - s.physicalMin) / (s.digitalMax - s.digitalMin);
      for (let k = 0; k < s.samplesPerRecord; k++) {
        const d = dv.getInt16(off, true);
        off += 2;
        data[si][r * s.samplesPerRecord + k] = (d - s.digitalMin) * g + s.physicalMin;
      }
    });
  }
  return { header, data };
}
