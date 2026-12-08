/**
 * Empacota o build (dist/) como extensão do Chrome (Manifest V3):
 *   dist-extension/            pasta para "Carregar sem compactação"
 *   dist/ringlab-extension.zip pacote publicado junto com o site
 * Rode depois de `vite build`.
 */
import { cpSync, existsSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const dist = join(root, 'dist');
const out = join(root, 'dist-extension');
if (!existsSync(join(dist, 'app', 'index.html'))) throw new Error('Rode `npm run build` antes.');

const pkg = JSON.parse(readFileSync(join(root, 'package.json'), 'utf8'));
const version = pkg.version.split('-')[0]; // o Chrome só aceita números

rmSync(out, { recursive: true, force: true });
cpSync(dist, out, { recursive: true, filter: (src) => !src.endsWith('.zip') && !src.endsWith('sw.js') && !src.endsWith('.webmanifest') });
cpSync(join(root, 'extension', 'background.js'), join(out, 'background.js'));

const manifest = {
  manifest_version: 3,
  name: 'RingLab',
  version,
  version_name: pkg.version,
  description: 'Open biosignal bench for Colmi smart rings (Web Bluetooth). Research tool, not a medical device.',
  homepage_url: pkg.homepage,
  icons: { 16: 'icons/icon-16.png', 32: 'icons/icon-32.png', 48: 'icons/icon-48.png', 128: 'icons/icon-128.png' },
  action: { default_title: 'Open RingLab', default_icon: { 16: 'icons/icon-16.png', 32: 'icons/icon-32.png' } },
  background: { service_worker: 'background.js' },
  minimum_chrome_version: '114',
};
writeFileSync(join(out, 'manifest.json'), JSON.stringify(manifest, null, 2));

const zipPath = join(dist, 'ringlab-extension.zip');
rmSync(zipPath, { force: true });
execFileSync('zip', ['-qr', '-X', zipPath, '.'], { cwd: out });
console.log(`Extensão: ${out}\nPacote:   ${zipPath}`);
