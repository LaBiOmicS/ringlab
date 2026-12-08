/**
 * Armazenamento local (IndexedDB). Nada sai do navegador.
 */

const DB_NAME = 'ringlab';
const DB_VERSION = 1;

export interface HrPoint { device: string; ts: number; bpm: number }
export interface StepsPoint { device: string; ts: number; steps: number; calories: number; distanceM: number }
export interface HrvPoint { device: string; ts: number; hrv: number }
export interface Spo2Point { device: string; ts: number; min: number; max: number }
export interface SleepRecord {
  device: string;
  /** Data (AAAA-MM-DD) do dia em que a noite terminou */
  date: string;
  startTs: number;
  endTs: number;
  stages: Array<{ stage: 'light' | 'deep' | 'rem' | 'awake'; durationMin: number }>;
}

export interface SessionMarker { tMs: number; label: string; key?: string }
export interface SessionEma { tMs: number; question: string; answer: number | string }

export interface SessionMeta {
  id: string;
  participant: string;
  protocol: string;
  notes: string;
  startedAt: number;
  endedAt: number | null;
  devices: Array<{ id: string; name: string; model: string | null; firmware: string | null }>;
  markers: SessionMarker[];
  ema: SessionEma[];
  stages: Array<{ name: string; startMs: number; endMs: number | null }>;
  sampleCount: number;
  appVersion: string;
}

/** Amostra gravada numa sessão (sinais brutos e medições ao vivo). */
export interface SessionSample {
  device: string;
  tMs: number;
  channel: 'ppg' | 'spo2raw' | 'accel' | 'hr' | 'spo2' | 'temperature';
  v: number[];
}

export interface SessionChunk { sessionId: string; chunk: number; samples: SessionSample[] }

export interface AccelCalibrationRecord {
  device: string;
  createdAt: number;
  offset: { x: number; y: number; z: number };
  countsPerG: { x: number; y: number; z: number };
  residualG: number;
  warnings: string[];
}

type StoreName =
  | 'hr' | 'steps' | 'hrv' | 'spo2' | 'sleep'
  | 'sessions' | 'sessionChunks' | 'calibrations' | 'reports' | 'settings';

let dbPromise: Promise<IDBDatabase> | null = null;

export function openDb(): Promise<IDBDatabase> {
  if (dbPromise) return dbPromise;
  dbPromise = new Promise((resolve, reject) => {
    const req = indexedDB.open(DB_NAME, DB_VERSION);
    req.onupgradeneeded = () => {
      const db = req.result;
      for (const name of ['hr', 'steps', 'hrv', 'spo2'] as const) {
        const s = db.createObjectStore(name, { keyPath: ['device', 'ts'] });
        s.createIndex('ts', 'ts');
      }
      db.createObjectStore('sleep', { keyPath: ['device', 'date'] }).createIndex('startTs', 'startTs');
      db.createObjectStore('sessions', { keyPath: 'id' }).createIndex('startedAt', 'startedAt');
      db.createObjectStore('sessionChunks', { keyPath: ['sessionId', 'chunk'] });
      db.createObjectStore('calibrations', { keyPath: 'device' });
      db.createObjectStore('reports', { keyPath: 'id' });
      db.createObjectStore('settings');
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
  return dbPromise;
}

/** Só para testes: fecha e esquece a conexão. */
export async function resetDbForTests(): Promise<void> {
  if (dbPromise) (await dbPromise).close();
  dbPromise = null;
}

function done(tx: IDBTransaction): Promise<void> {
  return new Promise((resolve, reject) => {
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
    tx.onabort = () => reject(tx.error);
  });
}

function req<T>(r: IDBRequest<T>): Promise<T> {
  return new Promise((resolve, reject) => {
    r.onsuccess = () => resolve(r.result);
    r.onerror = () => reject(r.error);
  });
}

export async function putMany<T>(store: StoreName, items: T[]): Promise<number> {
  if (items.length === 0) return 0;
  const db = await openDb();
  const tx = db.transaction(store, 'readwrite');
  const s = tx.objectStore(store);
  for (const it of items) s.put(it);
  await done(tx);
  return items.length;
}

export async function put<T>(store: StoreName, item: T, key?: IDBValidKey): Promise<void> {
  const db = await openDb();
  const tx = db.transaction(store, 'readwrite');
  tx.objectStore(store).put(item, key);
  await done(tx);
}

export async function get<T>(store: StoreName, key: IDBValidKey): Promise<T | undefined> {
  const db = await openDb();
  return req(db.transaction(store).objectStore(store).get(key)) as Promise<T | undefined>;
}

export async function getAll<T>(store: StoreName): Promise<T[]> {
  const db = await openDb();
  return req(db.transaction(store).objectStore(store).getAll()) as Promise<T[]>;
}

export async function remove(store: StoreName, key: IDBValidKey | IDBKeyRange): Promise<void> {
  const db = await openDb();
  const tx = db.transaction(store, 'readwrite');
  tx.objectStore(store).delete(key);
  await done(tx);
}

/** Séries temporais por intervalo [fromTs, toTs], opcionalmente de um aparelho. */
export async function range<T extends { ts: number; device: string }>(
  store: 'hr' | 'steps' | 'hrv' | 'spo2',
  fromTs: number,
  toTs: number,
  device?: string,
): Promise<T[]> {
  const db = await openDb();
  const idx = db.transaction(store).objectStore(store).index('ts');
  const rows = (await req(idx.getAll(IDBKeyRange.bound(fromTs, toTs)))) as T[];
  return device ? rows.filter((r) => r.device === device) : rows;
}

export async function sleepRange(fromTs: number, toTs: number): Promise<SleepRecord[]> {
  const db = await openDb();
  const idx = db.transaction('sleep').objectStore('sleep').index('startTs');
  return (await req(idx.getAll(IDBKeyRange.bound(fromTs, toTs)))) as SleepRecord[];
}

// ---------- Sessões ----------

export async function saveSessionChunk(sessionId: string, chunk: number, samples: SessionSample[]): Promise<void> {
  await put<SessionChunk>('sessionChunks', { sessionId, chunk, samples });
}

export async function loadSessionSamples(sessionId: string): Promise<SessionSample[]> {
  const db = await openDb();
  const store = db.transaction('sessionChunks').objectStore('sessionChunks');
  const chunks = (await req(
    store.getAll(IDBKeyRange.bound([sessionId, 0], [sessionId, Number.MAX_SAFE_INTEGER])),
  )) as SessionChunk[];
  chunks.sort((a, b) => a.chunk - b.chunk);
  return chunks.flatMap((c) => c.samples);
}

export async function deleteSession(sessionId: string): Promise<void> {
  const db = await openDb();
  const tx = db.transaction(['sessions', 'sessionChunks'], 'readwrite');
  tx.objectStore('sessions').delete(sessionId);
  tx.objectStore('sessionChunks').delete(IDBKeyRange.bound([sessionId, 0], [sessionId, Number.MAX_SAFE_INTEGER]));
  await done(tx);
}

// ---------- Configurações ----------

export async function getSetting<T>(key: string, fallback: T): Promise<T> {
  const v = await get<T>('settings', key);
  return v === undefined ? fallback : v;
}

export async function setSetting<T>(key: string, value: T): Promise<void> {
  await put('settings', value, key);
}

/** Exporta tudo (backup) como objeto serializável. */
export async function exportAll(): Promise<Record<string, unknown[]>> {
  const stores: StoreName[] = ['hr', 'steps', 'hrv', 'spo2', 'sleep', 'sessions', 'calibrations', 'reports'];
  const out: Record<string, unknown[]> = {};
  for (const s of stores) out[s] = await getAll(s);
  return out;
}

/** Importa um backup gerado por exportAll (mescla; mesma chave sobrescreve). */
export async function importAll(data: Record<string, unknown[]>): Promise<number> {
  let n = 0;
  const allowed: StoreName[] = ['hr', 'steps', 'hrv', 'spo2', 'sleep', 'sessions', 'calibrations', 'reports'];
  for (const s of allowed) {
    if (Array.isArray(data[s])) n += await putMany(s, data[s]);
  }
  return n;
}

export async function clearAll(): Promise<void> {
  const db = await openDb();
  const names = Array.from(db.objectStoreNames);
  const tx = db.transaction(names, 'readwrite');
  for (const n of names) tx.objectStore(n).clear();
  await done(tx);
}
