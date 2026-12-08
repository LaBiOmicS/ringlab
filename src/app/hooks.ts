import { useEffect, useRef, useState, useSyncExternalStore } from 'react';
import { manager } from '../lib/state/devices';
import { recorder } from '../lib/state/recorder';

/** Re-renderiza quando o estado dos aparelhos muda. */
export function useDevices() {
  useSyncExternalStore(manager.subscribe, manager.getVersion);
  return { manager, devices: manager.list(), active: manager.active() };
}

export function useRecorder() {
  useSyncExternalStore(recorder.subscribe, recorder.getVersion);
  return recorder;
}

/** Valor que se atualiza a cada `ms` milissegundos (relógios, tempo decorrido). */
export function useTick(ms = 1000): number {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const id = setInterval(() => setNow(Date.now()), ms);
    return () => clearInterval(id);
  }, [ms]);
  return now;
}

/** Executa `fn` a cada quadro de animação enquanto montado. */
export function useFrame(fn: () => void): void {
  const ref = useRef(fn);
  ref.current = fn;
  useEffect(() => {
    let id = 0;
    const loop = () => {
      ref.current();
      id = requestAnimationFrame(loop);
    };
    id = requestAnimationFrame(loop);
    return () => cancelAnimationFrame(id);
  }, []);
}

/** Estado persistido em localStorage (preferências leves de interface). */
export function useStoredState<T>(key: string, initial: T): [T, (v: T) => void] {
  const [value, setValue] = useState<T>(() => {
    try {
      const raw = localStorage.getItem(key);
      return raw === null ? initial : (JSON.parse(raw) as T);
    } catch {
      return initial;
    }
  });
  const set = (v: T) => {
    setValue(v);
    try { localStorage.setItem(key, JSON.stringify(v)); } catch { /* modo privado */ }
  };
  return [value, set];
}
