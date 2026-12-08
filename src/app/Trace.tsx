import { useEffect, useRef } from 'react';
import type { TimeSeriesBuffer } from '../lib/state/buffer';
import { useFrame } from './hooks';

export interface TraceChannel {
  /** Índice da coluna no buffer */
  index: number;
  /** Variável CSS ou cor, ex.: 'var(--ch-ppg)' */
  color: string;
  label?: string;
}

/** Converte "var(--x)" no valor calculado (canvas não entende variáveis CSS). */
function resolveColor(el: Element, color: string): string {
  const m = /^var\((--[^)]+)\)$/.exec(color.trim());
  return m ? getComputedStyle(el).getPropertyValue(m[1]).trim() || '#888' : color;
}

/**
 * Traçado de forma de onda em canvas: grade de 1 s (maior) e 0,2 s (menor) em janelas curtas, como papel
 * de ECG; escala vertical automática pelos dados visíveis, com 8% de margem.
 * Redesenha só quando o buffer muda.
 */
export function Trace(props: {
  buffer: TimeSeriesBuffer;
  channels: TraceChannel[];
  windowS?: number;
  height?: number;
  /** Transforma os valores antes de desenhar (ex.: calibração) */
  transform?: (values: number[]) => number[];
  /** Faixa fixa; se ausente, automática */
  range?: [number, number];
  unit?: string;
  ariaLabel: string;
  emptyText?: string;
}) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const lastVersion = useRef(-1);
  const lastSize = useRef('');
  const windowS = props.windowS ?? 10;
  const height = props.height ?? 160;
  const propsRef = useRef(props);
  propsRef.current = props;

  useEffect(() => {
    lastVersion.current = -1; // força redesenho ao trocar de buffer/canais
  }, [props.buffer, props.channels, props.transform, props.range, windowS]);

  useFrame(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const p = propsRef.current;
    const rect = canvas.getBoundingClientRect();
    const dpr = window.devicePixelRatio || 1;
    const sizeKey = `${rect.width}x${rect.height}x${dpr}x${document.documentElement.className}`;
    if (p.buffer.version === lastVersion.current && sizeKey === lastSize.current) return;
    lastVersion.current = p.buffer.version;
    lastSize.current = sizeKey;

    const W = Math.max(1, Math.round(rect.width * dpr));
    const H = Math.max(1, Math.round(rect.height * dpr));
    if (canvas.width !== W) canvas.width = W;
    if (canvas.height !== H) canvas.height = H;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.clearRect(0, 0, W, H);

    const gridMinor = resolveColor(canvas, 'var(--grid-minor)');
    const gridMajor = resolveColor(canvas, 'var(--grid-major)');
    const textColor = resolveColor(canvas, 'var(--faint)');

    const last = p.buffer.lastT();
    const tEnd = last ?? performance.timeOrigin + performance.now();
    const tStart = tEnd - windowS * 1000;
    const xOf = (t: number) => ((t - tStart) / (windowS * 1000)) * W;

    // Grade vertical alinhada ao relógio; passo proporcional à janela
    // (≤ 10 s: 0,2 s/1 s como papel de ECG; ≤ 60 s: 1 s/5 s; acima: 10 s/60 s)
    const [minorMs, majorMs] = windowS <= 10 ? [200, 1000] : windowS <= 60 ? [1000, 5000] : [10000, 60000];
    const firstMinor = Math.ceil(tStart / minorMs) * minorMs;
    for (let t = firstMinor; t <= tEnd; t += minorMs) {
      const major = Math.round(t) % majorMs === 0;
      ctx.strokeStyle = major ? gridMajor : gridMinor;
      ctx.lineWidth = 1;
      const x = Math.round(xOf(t)) + 0.5;
      ctx.beginPath();
      ctx.moveTo(x, 0);
      ctx.lineTo(x, H);
      ctx.stroke();
    }
    const rows = 8;
    for (let i = 1; i < rows; i++) {
      ctx.strokeStyle = i % 4 === 0 ? gridMajor : gridMinor;
      const y = Math.round((i / rows) * H) + 0.5;
      ctx.beginPath();
      ctx.moveTo(0, y);
      ctx.lineTo(W, y);
      ctx.stroke();
    }

    const { t, v } = p.buffer.since(tStart);
    if (t.length < 2) {
      if (p.emptyText) {
        ctx.fillStyle = textColor;
        ctx.font = `${12 * dpr}px ui-sans-serif, system-ui`;
        ctx.textAlign = 'center';
        ctx.fillText(p.emptyText, W / 2, H / 2);
      }
      return;
    }

    // Valores (com transformação opcional, ex.: contagens → g)
    let cols = v;
    if (p.transform) {
      cols = v.map(() => new Array<number>(t.length));
      for (let i = 0; i < t.length; i++) {
        const row = p.transform(v.map((c) => c[i]));
        for (let c = 0; c < row.length; c++) cols[c][i] = row[c];
      }
    }

    let lo = Infinity;
    let hi = -Infinity;
    if (p.range) {
      [lo, hi] = p.range;
    } else {
      for (const ch of p.channels) {
        for (const x of cols[ch.index]) {
          if (!Number.isFinite(x)) continue;
          if (x < lo) lo = x;
          if (x > hi) hi = x;
        }
      }
      if (!Number.isFinite(lo)) return;
      if (hi - lo < 1e-9) { hi += 1; lo -= 1; }
      const pad = (hi - lo) * 0.08;
      lo -= pad;
      hi += pad;
    }
    const yOf = (x: number) => H - ((x - lo) / (hi - lo)) * H;

    // Intervalo esperado entre amostras, para não ligar pontos através de lacunas
    const gaps: number[] = [];
    for (let i = 1; i < Math.min(t.length, 200); i++) gaps.push(t[i] - t[i - 1]);
    gaps.sort((a, b) => a - b);
    const median = gaps[Math.floor(gaps.length / 2)] || 40;
    const breakAfter = Math.max(median * 4, 250);

    ctx.lineJoin = 'round';
    ctx.lineWidth = 1.6 * dpr;
    for (const ch of p.channels) {
      ctx.strokeStyle = resolveColor(canvas, ch.color);
      ctx.beginPath();
      const col = cols[ch.index];
      let pen = false;
      for (let i = 0; i < t.length; i++) {
        const x = xOf(t[i]);
        const y = yOf(col[i]);
        if (!Number.isFinite(y)) { pen = false; continue; }
        if (!pen || (i > 0 && t[i] - t[i - 1] > breakAfter)) ctx.moveTo(x, y);
        else ctx.lineTo(x, y);
        pen = true;
      }
      ctx.stroke();
    }

    // Escala
    ctx.fillStyle = textColor;
    ctx.font = `${10 * dpr}px "Geist Mono Variable", ui-monospace, monospace`;
    ctx.textAlign = 'left';
    const fmtv = (x: number) => (Math.abs(hi - lo) < 10 ? x.toFixed(2) : Math.round(x).toString());
    const unit = p.unit ? ` ${p.unit}` : '';
    ctx.fillText(fmtv(hi) + unit, 4 * dpr, 12 * dpr);
    ctx.fillText(fmtv(lo) + unit, 4 * dpr, H - 4 * dpr);
    ctx.textAlign = 'right';
    ctx.fillText(`${windowS} s`, W - 4 * dpr, H - 4 * dpr);
  });

  return (
    <canvas
      ref={canvasRef}
      role="img"
      aria-label={props.ariaLabel}
      className="block w-full rounded-lg bg-panel-2"
      style={{ height }}
    />
  );
}
