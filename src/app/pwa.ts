/**
 * Registra o service worker (uso offline e instalação como PWA).
 * Não registra dentro da extensão do Chrome (lá os arquivos já são locais) nem em desenvolvimento.
 */
export function registerServiceWorker(): void {
  if (import.meta.env.DEV) return;
  if (!('serviceWorker' in navigator) || location.protocol !== 'https:') return;
  const url = new URL('../sw.js', location.href);
  navigator.serviceWorker.register(url, { scope: new URL('../', location.href).pathname }).catch(() => undefined);
}
