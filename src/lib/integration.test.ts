/**
 * Integração: simulador QRing → conexão → API → sincronização (IndexedDB) → análise → exportação.
 */
import 'fake-indexeddb/auto';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { RingConnection } from './ble/connection';
import { SimulatedRing } from './ble/simulator';
import { RingApi } from './ring/ring-api';
import { syncRing } from './ring/sync';
import { DeviceManager } from './state/devices';
import { SessionRecorder } from './state/recorder';
import { getAll, loadSessionSamples, range, resetDbForTests, type HrPoint, type SessionMeta } from './store/db';
import { analyzePpg } from './dsp';
import { buildDeviceSignals, buildSessionZip } from './session/export';
import { parseEdfHeader, parseWfdbHeader } from './export';

const FAKE = { toFake: ['setTimeout', 'clearTimeout', 'setInterval', 'clearInterval', 'Date', 'performance'] as const };

async function openSim() {
  const conn = new RingConnection(new SimulatedRing() as unknown as BluetoothDevice);
  const info = await conn.open();
  return { conn, info, api: new RingApi(conn) };
}

describe('simulador + RingApi', () => {
  beforeEach(async () => {
    await resetDbForTests();
    indexedDB.deleteDatabase('ringlab');
  });

  it('identifica o anel e responde aos comandos do openring', async () => {
    const { info, api } = await openSim();
    expect(info.model?.id).toBe('R10');
    expect(info.firmware).toBe('SIM_1.0.0');
    expect(info.hasBigData).toBe(false);
    expect(await api.battery()).toEqual({ level: 78, charging: false });
    const settings = await api.getHrLogSettings();
    expect(settings.enabled).toBe(true);
    await api.setHrLogSettings({ enabled: true, interval: 10 });
    expect((await api.getHrLogSettings()).interval).toBe(10);
    expect((await api.heartRateLog(new Date(Date.now() - 86400000))).length).toBe(29); // 288 slots / 10 min
    await api.setHrLogSettings({ enabled: true, interval: 5 });
    const yesterday = new Date(Date.now() - 86400000);
    const hr = await api.heartRateLog(yesterday);
    expect(hr.length).toBeGreaterThan(200);
    expect(hr.every((p) => p.bpm >= 40 && p.bpm <= 120)).toBe(true);
    const steps = await api.steps(1);
    expect(steps.length).toBe(61);
    expect(await api.hrvLog(new Date())).toEqual([]);
  });

  it('sincroniza o histórico no IndexedDB e marca Big Data como indisponível', async () => {
    const { api } = await openSim();
    const r = await syncRing(api, 'sim', { days: 2 });
    const byItem = Object.fromEntries(r.items.map((i) => [i.item, i]));
    expect(byItem.hr.ok).toBe(true);
    expect(byItem.hr.count).toBeGreaterThan(200);
    expect(byItem.steps.ok).toBe(true);
    expect(byItem.sleep.ok).toBe(false);
    expect(r.battery?.level).toBe(78);
    const stored = await range<HrPoint>('hr', 0, Date.now(), 'sim');
    expect(stored.length).toBe(byItem.hr.count);
  });
});

describe('fluxo bruto, análise e sessão', () => {
  beforeEach(async () => {
    vi.useFakeTimers(FAKE as never);
    await resetDbForTests();
  });
  afterEach(() => vi.useRealTimers());

  it('grava uma sessão, estima a FC do PPG simulado e exporta EDF/WFDB', async () => {
    const mgr = new DeviceManager();
    const rec = new SessionRecorder(mgr);
    const p = mgr.connectSimulator();
    await vi.advanceTimersByTimeAsync(500);
    const d = await p;
    await mgr.startRaw(d.id);
    const meta = await rec.start({ participant: 'P-TEST', protocol: 'rest5', notes: '', deviceIds: [d.id] });
    rec.startStage('rest');
    await vi.advanceTimersByTimeAsync(40000);
    rec.mark('Evento');
    rec.answerEma('stress', 2);
    const done = await rec.stop();
    expect(done?.endedAt).not.toBeNull();

    // Fluxo: ~25 Hz com ~2% de perdas
    const { t, v } = d.buffers.ppg.since(0);
    const hz = (t.length - 1) / ((t[t.length - 1] - t[0]) / 1000);
    expect(hz).toBeGreaterThan(22);
    expect(hz).toBeLessThan(26);

    const a = analyzePpg(t, v[0]);
    expect(a.metrics.hrBpm).not.toBeNull();
    expect(Math.abs(a.metrics.hrBpm! - 66)).toBeLessThan(5);
    expect(a.inverted).toBe(true); // o simulador gera absorbância (pulso para baixo)

    const samples = await loadSessionSamples(meta.id);
    expect(samples.length).toBe(done!.sampleCount);
    const sessions = await getAll<SessionMeta>('sessions');
    expect(sessions[0].markers).toHaveLength(1);

    const sig = buildDeviceSignals(done!, samples, d.id, null)!;
    expect(sig.records).toBeGreaterThanOrEqual(38);
    const edf = parseEdfHeader(sig.edf!);
    expect(edf.numRecords).toBe(sig.records);
    expect(edf.signals.map((s) => s.label)).toEqual(['PPG', 'ACC_X', 'ACC_Y', 'ACC_Z', 'SPO2_OPT']);
    expect(edf.signals[0].samplesPerRecord).toBe(25);
    const hea = parseWfdbHeader(sig.wfdb!.hea);
    expect(hea.numSignals).toBe(4);
    expect(hea.fs).toBe(25);

    const zip = buildSessionZip(done!, samples, { [d.id]: null });
    expect(zip[0]).toBe(0x50); // "PK"
    const text = new TextDecoder().decode(zip);
    for (const name of ['session.json', 'samples.csv', 'events.csv', '.edf', '.hea', '.dat']) expect(text).toContain(name);
    await mgr.disconnect(d.id);
  });
});
