import { useCallback, useEffect, useRef, useState } from 'react';
import { Activity, Download, Play, Square, Trash2 } from 'lucide-react';
import type { ColmiRingService, RingInfo } from '../lib/colmi-ring-service';
import {
  parseRawPacket,
  rateStats,
  samplesToCsv,
  toHex,
  type RateStats,
  type RawChannel,
  type RawSample,
} from '../lib/raw-signals';

interface RawSignalLabProps {
  ringService: ColmiRingService;
  isConnected: boolean;
  ringInfo: RingInfo | null;
  onStartRawData: () => Promise<void>;
  onStopRawData: () => Promise<void>;
}

const CHANNELS: Array<{ id: RawChannel; label: string }> = [
  { id: 'ppg', label: 'PPG' },
  { id: 'spo2', label: 'Canal SpO₂' },
  { id: 'accel', label: 'Acelerômetro' },
];

const DURATIONS = [30, 60, 120, 300];
const REPORTS_KEY = 'colmi-raw-feasibility-reports';
const WAVE_WINDOW_MS = 10000;

/** Relatório de viabilidade de um teste, para comparar modelos e firmwares. */
interface FeasibilityReport {
  id: string;
  date: string;
  appVersion: string;
  ring: { name: string; model: string | null; firmware: string | null; hardware: string | null };
  requestedDurationS: number;
  completed: boolean;
  channels: Record<RawChannel, RateStats>;
  unknownPackets: number;
  unknownExamples: string[];
  userAgent: string;
}

/** Leitura qualitativa da taxa do PPG. Limiares usuais em análise de PPG. */
function ppgVerdict(hz: number): { text: string; tone: string } {
  if (hz === 0) return { text: 'O anel não enviou PPG bruto', tone: 'text-red-700 dark:text-red-300' };
  if (hz >= 50) return { text: 'Boa para forma de onda e HRV', tone: 'text-green-700 dark:text-green-300' };
  if (hz >= 25) return { text: 'Serve para FC e respiração; HRV limitada', tone: 'text-yellow-700 dark:text-yellow-300' };
  return { text: 'Baixa: só tendências lentas', tone: 'text-red-700 dark:text-red-300' };
}

const fmt = (x: number, digits = 1) => (Number.isFinite(x) ? x.toFixed(digits) : '—');

function download(filename: string, content: string, type: string) {
  const url = URL.createObjectURL(new Blob([content], { type }));
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  a.click();
  URL.revokeObjectURL(url);
}

function loadReports(): FeasibilityReport[] {
  try {
    return JSON.parse(localStorage.getItem(REPORTS_KEY) ?? '[]');
  } catch {
    return [];
  }
}

const slug = (s: string | null | undefined) => (s ?? 'desconhecido').replace(/[^A-Za-z0-9._-]+/g, '_');

/**
 * Teste de viabilidade do modo bruto: mede taxa real, jitter e perdas de cada canal.
 * Funciona com qualquer anel Colmi QRing; cada resultado sai identificado com modelo e firmware.
 */
export function RawSignalLab({ ringService, isConnected, ringInfo, onStartRawData, onStopRawData }: RawSignalLabProps) {
  const [running, setRunning] = useState(false);
  const [duration, setDuration] = useState(60);
  const [elapsed, setElapsed] = useState(0);
  const [live, setLive] = useState<Record<RawChannel, RateStats> | null>(null);
  const [unknown, setUnknown] = useState(0);
  const [wave, setWave] = useState<Array<[number, number]>>([]);
  const [lastRun, setLastRun] = useState<{ report: FeasibilityReport; samples: RawSample[] } | null>(null);
  const [reports, setReports] = useState<FeasibilityReport[]>(loadReports);
  const [error, setError] = useState<string | null>(null);

  const samplesRef = useRef<RawSample[]>([]);
  const unknownRef = useRef<string[]>([]);
  const startRef = useRef(0);
  const stopTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const runningRef = useRef(false);

  const computeStats = useCallback((): Record<RawChannel, RateStats> => {
    const by: Record<RawChannel, number[]> = { ppg: [], spo2: [], accel: [] };
    for (const s of samplesRef.current) by[s.channel].push(s.t);
    return { ppg: rateStats(by.ppg), spo2: rateStats(by.spo2), accel: rateStats(by.accel) };
  }, []);

  const finish = useCallback(async (completed: boolean) => {
    if (!runningRef.current) return;
    runningRef.current = false;
    if (stopTimer.current) clearTimeout(stopTimer.current);
    stopTimer.current = null;
    setRunning(false);
    try {
      await onStopRawData();
    } catch {
      // anel pode já ter caído
    }
    const report: FeasibilityReport = {
      id: crypto.randomUUID(),
      date: new Date().toISOString(),
      appVersion: __APP_VERSION__,
      ring: {
        name: ringInfo?.name ?? '',
        model: ringInfo?.model?.id ?? null,
        firmware: ringInfo?.firmware ?? null,
        hardware: ringInfo?.hardware ?? null,
      },
      requestedDurationS: duration,
      completed,
      channels: computeStats(),
      unknownPackets: unknownRef.current.length,
      unknownExamples: unknownRef.current.slice(0, 10),
      userAgent: navigator.userAgent,
    };
    const samples = samplesRef.current;
    setLastRun({ report, samples });
    setReports((prev) => {
      const next = [report, ...prev].slice(0, 50);
      localStorage.setItem(REPORTS_KEY, JSON.stringify(next));
      return next;
    });
  }, [computeStats, duration, onStopRawData, ringInfo]);

  // Referência estável: os efeitos abaixo não devem re-executar quando o pai re-renderiza.
  const finishRef = useRef(finish);
  finishRef.current = finish;

  // Recebe os pacotes brutos enquanto o teste roda.
  useEffect(() => {
    return ringService.onRawPacket((packet, t) => {
      if (!runningRef.current) return;
      const sample = parseRawPacket(packet, t);
      if (sample) samplesRef.current.push(sample);
      else unknownRef.current.push(toHex(packet));
    });
  }, [ringService]);

  // Atualiza a tela 4x por segundo (os dados ficam em refs para não re-renderizar a cada pacote).
  useEffect(() => {
    if (!running) return;
    const id = setInterval(() => {
      const now = performance.timeOrigin + performance.now();
      setElapsed((now - startRef.current) / 1000);
      setLive(computeStats());
      setUnknown(unknownRef.current.length);
      const recent: Array<[number, number]> = [];
      for (let i = samplesRef.current.length - 1; i >= 0; i--) {
        const s = samplesRef.current[i];
        if (now - s.t > WAVE_WINDOW_MS) break;
        if (s.channel === 'ppg') recent.push([s.t, s.values.value]);
      }
      setWave(recent.reverse());
    }, 250);
    return () => clearInterval(id);
  }, [running, computeStats]);

  // Queda de conexão interrompe o teste.
  useEffect(() => {
    if (!isConnected && runningRef.current) void finishRef.current(false);
  }, [isConnected]);

  // Sai da aba: encerra o teste.
  useEffect(() => () => { if (runningRef.current) void finishRef.current(false); }, []);

  const start = async () => {
    setError(null);
    samplesRef.current = [];
    unknownRef.current = [];
    setLive(null);
    setUnknown(0);
    setWave([]);
    setLastRun(null);
    try {
      runningRef.current = true;
      startRef.current = performance.timeOrigin + performance.now();
      setElapsed(0);
      setRunning(true);
      await onStartRawData();
      stopTimer.current = setTimeout(() => void finishRef.current(true), duration * 1000);
    } catch (e) {
      runningRef.current = false;
      setRunning(false);
      setError(e instanceof Error ? e.message : String(e));
    }
  };

  const stats = running ? live : lastRun?.report.channels ?? null;
  const unknownCount = running ? unknown : lastRun?.report.unknownPackets ?? 0;
  const baseName = lastRun
    ? `colmi_${slug(lastRun.report.ring.model)}_${slug(lastRun.report.ring.firmware)}_${lastRun.report.date.replace(/[:.]/g, '-')}`
    : '';

  return (
    <div className="space-y-6">
      <div className="bg-white dark:bg-gray-800 rounded-xl shadow-md border border-gray-200 dark:border-gray-700 p-6">
        <div className="flex items-center gap-2 mb-2">
          <Activity className="h-5 w-5 text-blue-600 dark:text-blue-400" />
          <h3 className="text-lg font-semibold text-gray-900 dark:text-white">Teste de viabilidade dos sinais brutos</h3>
        </div>
        <p className="text-sm text-gray-600 dark:text-gray-300 mb-4">
          Liga o modo bruto do anel e mede quantas amostras de PPG, do canal de SpO₂ e do acelerômetro chegam por
          segundo, a regularidade (jitter) e as perdas. Use o anel no dedo, parado, durante o teste. Os tempos são de
          chegada no navegador, não do instante em que o anel mediu.
        </p>

        <div className="flex flex-wrap items-center gap-3">
          <label className="text-sm text-gray-700 dark:text-gray-200">
            Duração:{' '}
            <select
              value={duration}
              disabled={running}
              onChange={(e) => setDuration(Number(e.target.value))}
              className="ml-1 rounded border border-gray-300 dark:border-gray-600 bg-white dark:bg-gray-700 px-2 py-1"
            >
              {DURATIONS.map((d) => (
                <option key={d} value={d}>{d} s</option>
              ))}
            </select>
          </label>
          {!running ? (
            <button
              onClick={start}
              disabled={!isConnected}
              className="inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-blue-600 hover:bg-blue-700 text-white text-sm font-medium disabled:opacity-50"
            >
              <Play className="h-4 w-4" /> Iniciar teste
            </button>
          ) : (
            <button
              onClick={() => void finish(false)}
              className="inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-red-600 hover:bg-red-700 text-white text-sm font-medium"
            >
              <Square className="h-4 w-4" /> Parar ({fmt(elapsed, 0)} / {duration} s)
            </button>
          )}
          {ringInfo && (
            <span className="text-xs text-gray-500 dark:text-gray-400">
              {ringInfo.model?.label ?? 'Modelo não identificado'} · firmware {ringInfo.firmware ?? 'não informado'}
            </span>
          )}
        </div>
        {error && <p className="mt-3 text-sm text-red-600">{error}</p>}
      </div>

      {(running || wave.length > 0) && (
        <div className="bg-white dark:bg-gray-800 rounded-xl shadow-md border border-gray-200 dark:border-gray-700 p-6">
          <h4 className="text-sm font-medium text-gray-800 dark:text-gray-200 mb-2">PPG bruto — últimos 10 s</h4>
          <Waveform points={wave} />
        </div>
      )}

      {stats && (
        <div className="bg-white dark:bg-gray-800 rounded-xl shadow-md border border-gray-200 dark:border-gray-700 p-6 overflow-x-auto">
          <h4 className="text-sm font-medium text-gray-800 dark:text-gray-200 mb-3">
            {running ? 'Medição em andamento' : lastRun?.report.completed ? 'Resultado' : 'Resultado (teste interrompido)'}
          </h4>
          <table className="w-full text-sm">
            <thead>
              <tr className="text-left text-gray-600 dark:text-gray-300">
                <th className="py-1 pr-4">Canal</th>
                <th className="py-1 pr-4">Amostras</th>
                <th className="py-1 pr-4">Taxa (Hz)</th>
                <th className="py-1 pr-4">Intervalo mediano (ms)</th>
                <th className="py-1 pr-4">p95 (ms)</th>
                <th className="py-1 pr-4">Máx (ms)</th>
                <th className="py-1 pr-4">Jitter (ms)</th>
                <th className="py-1 pr-4">Perdidas (est.)</th>
              </tr>
            </thead>
            <tbody className="text-gray-900 dark:text-white">
              {CHANNELS.map(({ id, label }) => {
                const s = stats[id];
                return (
                  <tr key={id} className="border-t border-gray-100 dark:border-gray-700">
                    <td className="py-1 pr-4 font-medium">{label}</td>
                    <td className="py-1 pr-4">{s.count}</td>
                    <td className="py-1 pr-4">{fmt(s.meanHz)}</td>
                    <td className="py-1 pr-4">{fmt(s.medianIntervalMs)}</td>
                    <td className="py-1 pr-4">{fmt(s.p95IntervalMs)}</td>
                    <td className="py-1 pr-4">{fmt(s.maxIntervalMs)}</td>
                    <td className="py-1 pr-4">{fmt(s.jitterMs)}</td>
                    <td className="py-1 pr-4">{s.lostEstimate} ({fmt(s.lostPercent)}%)</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
          {!running && (
            <p className={`mt-3 text-sm font-medium ${ppgVerdict(stats.ppg.meanHz).tone}`}>
              PPG: {ppgVerdict(stats.ppg.meanHz).text}
            </p>
          )}
          {unknownCount > 0 && (
            <p className="mt-2 text-xs text-yellow-700 dark:text-yellow-300">
              {unknownCount} pacote(s) do modo bruto com formato desconhecido. Isso pode indicar um layout diferente
              neste modelo; os exemplos vão no relatório JSON.
            </p>
          )}
          {lastRun && !running && (
            <div className="mt-4 flex flex-wrap gap-2">
              <button
                onClick={() => download(`${baseName}.csv`, samplesToCsv(lastRun.samples), 'text/csv')}
                className="inline-flex items-center gap-2 px-3 py-1.5 rounded-lg border border-gray-300 dark:border-gray-600 text-sm text-gray-800 dark:text-gray-100"
              >
                <Download className="h-4 w-4" /> Amostras (CSV)
              </button>
              <button
                onClick={() => download(`${baseName}_relatorio.json`, JSON.stringify(lastRun.report, null, 2), 'application/json')}
                className="inline-flex items-center gap-2 px-3 py-1.5 rounded-lg border border-gray-300 dark:border-gray-600 text-sm text-gray-800 dark:text-gray-100"
              >
                <Download className="h-4 w-4" /> Relatório (JSON)
              </button>
            </div>
          )}
        </div>
      )}

      {reports.length > 0 && (
        <div className="bg-white dark:bg-gray-800 rounded-xl shadow-md border border-gray-200 dark:border-gray-700 p-6 overflow-x-auto">
          <div className="flex items-center justify-between mb-3">
            <h4 className="text-sm font-medium text-gray-800 dark:text-gray-200">Comparação entre modelos e firmwares</h4>
            <div className="flex gap-2">
              <button
                onClick={() => download('colmi_relatorios_viabilidade.json', JSON.stringify(reports, null, 2), 'application/json')}
                className="inline-flex items-center gap-1 text-xs text-blue-700 dark:text-blue-300 hover:underline"
              >
                <Download className="h-3 w-3" /> Exportar todos
              </button>
              <button
                onClick={() => {
                  if (!window.confirm('Apagar todos os relatórios salvos neste navegador?')) return;
                  localStorage.removeItem(REPORTS_KEY);
                  setReports([]);
                }}
                className="inline-flex items-center gap-1 text-xs text-red-700 dark:text-red-300 hover:underline"
              >
                <Trash2 className="h-3 w-3" /> Apagar
              </button>
            </div>
          </div>
          <table className="w-full text-sm">
            <thead>
              <tr className="text-left text-gray-600 dark:text-gray-300">
                <th className="py-1 pr-4">Data</th>
                <th className="py-1 pr-4">Modelo</th>
                <th className="py-1 pr-4">Firmware</th>
                <th className="py-1 pr-4">PPG (Hz)</th>
                <th className="py-1 pr-4">SpO₂ (Hz)</th>
                <th className="py-1 pr-4">Acel. (Hz)</th>
                <th className="py-1 pr-4">Desconhecidos</th>
              </tr>
            </thead>
            <tbody className="text-gray-900 dark:text-white">
              {reports.map((r) => (
                <tr key={r.id} className="border-t border-gray-100 dark:border-gray-700">
                  <td className="py-1 pr-4">{new Date(r.date).toLocaleString('pt-BR')}{r.completed ? '' : ' *'}</td>
                  <td className="py-1 pr-4">{r.ring.model ?? r.ring.name}</td>
                  <td className="py-1 pr-4">{r.ring.firmware ?? '—'}</td>
                  <td className="py-1 pr-4">{fmt(r.channels.ppg.meanHz)}</td>
                  <td className="py-1 pr-4">{fmt(r.channels.spo2.meanHz)}</td>
                  <td className="py-1 pr-4">{fmt(r.channels.accel.meanHz)}</td>
                  <td className="py-1 pr-4">{r.unknownPackets}</td>
                </tr>
              ))}
            </tbody>
          </table>
          <p className="mt-2 text-xs text-gray-500 dark:text-gray-400">* teste interrompido antes do fim. Salvos só neste navegador.</p>
        </div>
      )}
    </div>
  );
}

/** Traçado simples em SVG (sem biblioteca) para o PPG recente. */
function Waveform({ points }: { points: Array<[number, number]> }) {
  const width = 800;
  const height = 160;
  if (points.length < 2) {
    return <p className="text-sm text-gray-500 dark:text-gray-400">Aguardando amostras de PPG…</p>;
  }
  const t1 = points[points.length - 1][0];
  const t0 = t1 - WAVE_WINDOW_MS;
  let lo = Infinity;
  let hi = -Infinity;
  for (const [, v] of points) { lo = Math.min(lo, v); hi = Math.max(hi, v); }
  const span = hi - lo || 1;
  const d = points
    .map(([t, v], i) => `${i ? 'L' : 'M'}${(((t - t0) / WAVE_WINDOW_MS) * width).toFixed(1)},${(height - ((v - lo) / span) * (height - 8) - 4).toFixed(1)}`)
    .join(' ');
  return (
    <svg viewBox={`0 0 ${width} ${height}`} className="w-full h-40" role="img" aria-label="Forma de onda do PPG bruto">
      <path d={d} fill="none" stroke="currentColor" strokeWidth={1.5} className="text-blue-600 dark:text-blue-400" />
    </svg>
  );
}
