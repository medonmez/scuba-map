import { createHash } from 'node:crypto';
import { copyFileSync, cpSync, existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, statSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, relative, resolve, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
import { APP_NAME, APP_TAGLINE, GAME_NAME } from '../js/brand.js';
import { FORMAT, ID_RE } from '../js/maps/core.js';

const root = fileURLToPath(new URL('../', import.meta.url));
const output = process.argv[2] ? resolve(process.argv[2]) : mkdtempSync(join(tmpdir(), 'scuba-map-static-'));
if (existsSync(output) && readdirSync(output).length) throw new Error(`Çıktı klasörü boş olmalı: ${output}`);
mkdirSync(join(output, 'maps'), { recursive: true });

const html = readFileSync(join(root, 'index.html'), 'utf8');
writeFileSync(join(output, 'index.html'), html.replace(/<html\b/, '<html data-hosting="static"'));
for (const [directory, exts] of [['js', ['.js']], ['css', ['.css']], ['vendor', ['.js', '.css', '.woff2']], ['icons', ['.png', '.svg']]]) {
  cpSync(join(root, directory), join(output, directory), {
    recursive: true,
    filter: (source) => statSync(source).isDirectory() || exts.some((ext) => source.endsWith(ext)),
  });
}
copyFileSync(join(root, 'manifest.webmanifest'), join(output, 'manifest.webmanifest'));
writeFileSync(join(output, 'js', 'brand.js'), [
  `export const APP_NAME = ${JSON.stringify(APP_NAME)};`,
  `export const APP_TAGLINE = ${JSON.stringify(APP_TAGLINE)};`,
  `export const GAME_NAME = ${JSON.stringify(GAME_NAME)};`,
  'export const MASTER_SHA256 = null;',
  '',
].join('\n'));

const catalog = [];
for (const file of readdirSync(join(root, 'maps')).sort()) {
  if (!file.endsWith('.json') || file.endsWith('.refs.json')) continue;
  const source = readFileSync(join(root, 'maps', file), 'utf8');
  const { format, id, name, kind, size, updated, region, official } = JSON.parse(source);
  if (format !== FORMAT || !official) continue;
  if (!ID_RE.test(id) || file !== `${id}.json` || file === 'index.json') throw new Error(`Geçersiz harita dosya adı: ${file}`);
  catalog.push({ id, name, kind, size, updated, region, official: true });
  writeFileSync(join(output, 'maps', file), source);
}
writeFileSync(join(output, 'maps', 'index.json'), `${JSON.stringify(catalog, null, 2)}\n`);

// Service worker: paketteki tüm dosyalar önbelleğe; sürüm içerik özetinden (içerik değişince güncelleme bildirimi).
// index.html yerine kök ('./') önbelleğe alınır: Cloudflare Pages /index.html isteğini köke yönlendirir.
const files = [];
const walk = (dir) => { for (const f of readdirSync(dir).sort()) { const p = join(dir, f); if (statSync(p).isDirectory()) walk(p); else files.push(p); } };
walk(output);
const hash = createHash('sha256');
const assets = [];
for (const file of files) {
  const rel = relative(output, file).split(sep).join('/');
  hash.update(rel).update(readFileSync(file));
  assets.push(rel === 'index.html' ? './' : rel);
}
const sw = readFileSync(join(root, 'sw.js'), 'utf8')
  .replace(/^const VERSION = .*;$/m, `const VERSION = ${JSON.stringify(hash.digest('hex').slice(0, 12))};`)
  .replace(/^const ASSETS = .*;$/m, `const ASSETS = ${JSON.stringify(assets)};`);
writeFileSync(join(output, 'sw.js'), sw);
console.log(`Statik paket hazır (${catalog.length} resmî harita) · ${output}`);
