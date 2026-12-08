import { defineConfig, type Plugin } from 'vite';
import { fileURLToPath } from 'node:url';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';
import pkg from './package.json' with { type: 'json' };
import { MESSAGES } from './src/site/i18n';

/**
 * Insere os textos em inglês na página de apresentação durante o build, para que
 * buscadores e quem navega sem JavaScript vejam o conteúdo. O navegador troca o idioma depois.
 */
function landingI18n(): Plugin {
  const en = MESSAGES.en;
  const escapeAttr = (s: string) => s.replace(/&/g, '&amp;').replace(/"/g, '&quot;');
  return {
    name: 'ringlab-landing-i18n',
    transformIndexHtml: {
      order: 'pre',
      handler(html, ctx) {
        if (!ctx.filename.endsWith('/index.html') || ctx.filename.includes('/app/')) return html;
        const missing: string[] = [];
        let out = html.replace(
          /(<([a-zA-Z0-9]+)\b[^>]*\bdata-i18n="([^"]+)"[^>]*>)(<\/\2>)/g,
          (_m, open: string, _tag: string, key: string, close: string) => {
            if (!(key in en)) missing.push(key);
            return `${open}${en[key] ?? ''}${close}`;
          },
        );
        out = out.replace(/(<[^>]*\bdata-i18n-attr="([^":]+):([^"]+)"[^>]*?)(\s*\/?>)/g,
          (_m, start: string, attr: string, key: string, end: string) => {
            if (!(key in en)) missing.push(key);
            return `${start} ${attr}="${escapeAttr(en[key] ?? '')}"${end}`;
          },
        );
        if (missing.length) throw new Error(`Chaves de tradução ausentes: ${missing.join(', ')}`);
        return out;
      },
    },
  };
}

/**
 * Gera o service worker com a lista exata de arquivos do build (pré-cache) e uma versão
 * derivada do conteúdo: cada deploy invalida o cache anterior.
 */
function serviceWorker(): Plugin {
  return {
    name: 'ringlab-sw',
    apply: 'build',
    generateBundle(_opts, bundle) {
      const files = Object.keys(bundle).filter((f) => !f.endsWith('.map'));
      const extra = ['manifest.webmanifest', 'ringlab.svg', 'favicon.ico', 'icons/icon-192.png', 'icons/icon-512.png'];
      const list = [...new Set(['./', 'app/', ...files, ...extra])];
      let h = 0;
      for (const c of list.join('|')) h = (h * 31 + c.charCodeAt(0)) >>> 0;
      const version = `${pkg.version}-${h.toString(36)}`;
      this.emitFile({
        type: 'asset',
        fileName: 'sw.js',
        source: `/* RingLab service worker ${version} (gerado no build) */
const CACHE = 'ringlab-${version}';
const PRECACHE = ${JSON.stringify(list)};
self.addEventListener('install', (e) => {
  e.waitUntil(caches.open(CACHE).then((c) => c.addAll(PRECACHE.map((f) => new URL(f, self.registration.scope)))).then(() => self.skipWaiting()));
});
self.addEventListener('activate', (e) => {
  e.waitUntil(caches.keys().then((keys) => Promise.all(keys.filter((k) => k.startsWith('ringlab-') && k !== CACHE).map((k) => caches.delete(k)))).then(() => self.clients.claim()));
});
self.addEventListener('fetch', (e) => {
  const req = e.request;
  if (req.method !== 'GET' || new URL(req.url).origin !== location.origin) return;
  if (req.mode === 'navigate') {
    // Páginas: rede primeiro (pega atualizações), cache se offline
    e.respondWith(fetch(req).then((r) => { const copy = r.clone(); caches.open(CACHE).then((c) => c.put(req, copy)); return r; }).catch(() => caches.match(req, { ignoreSearch: true })));
    return;
  }
  // Arquivos com hash: cache primeiro
  e.respondWith(caches.match(req).then((hit) => hit || fetch(req)));
});
`,
        });
    },
  };
}

// base relativo ('./'): o mesmo build funciona em qualquer subcaminho do
// GitHub Pages (usuario.github.io/<repo>/) e dentro de uma extensão do Chrome.
export default defineConfig({
  base: './',
  define: {
    __APP_VERSION__: JSON.stringify(pkg.version),
  },
  plugins: [landingI18n(), react(), tailwindcss(), serviceWorker()],
  build: {
    outDir: 'dist',
    // Sem scripts inline: exigência da CSP das extensões Manifest V3.
    modulePreload: { polyfill: false },
    rollupOptions: {
      input: {
        site: fileURLToPath(new URL('./index.html', import.meta.url)),
        app: fileURLToPath(new URL('./app/index.html', import.meta.url)),
      },
    },
  },
});
