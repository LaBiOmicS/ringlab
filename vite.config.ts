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

// base relativo ('./'): o mesmo build funciona em qualquer subcaminho do
// GitHub Pages (usuario.github.io/<repo>/) e dentro de uma extensão do Chrome.
export default defineConfig({
  base: './',
  define: {
    __APP_VERSION__: JSON.stringify(pkg.version),
  },
  plugins: [landingI18n(), react(), tailwindcss()],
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
