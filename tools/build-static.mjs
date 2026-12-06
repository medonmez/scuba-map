import { createHash } from 'node:crypto';
import { copyFileSync, cpSync, existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, statSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, relative, resolve, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
import { APP_NAME, APP_TAGLINE, GAME_NAME } from '../js/brand.js';
import { FORMAT, ID_RE, decode, mapSummary, mapCardRGBA } from '../js/maps/core.js';
import { encodePNG } from './mcp/png.mjs';

const root = fileURLToPath(new URL('../', import.meta.url));
const output = process.argv[2] ? resolve(process.argv[2]) : mkdtempSync(join(tmpdir(), 'scuba-map-static-'));
if (existsSync(output) && readdirSync(output).length) throw new Error(`Çıktı klasörü boş olmalı: ${output}`);
mkdirSync(join(output, 'maps', 'thumbs'), { recursive: true });

const html = readFileSync(join(root, 'index.html'), 'utf8');
writeFileSync(join(output, 'index.html'), html.replace(/<html\b/, '<html data-hosting="static"'));
for (const [directory, exts] of [['js', ['.js']], ['css', ['.css']], ['vendor', ['.js', '.css', '.woff2']], ['icons', ['.png', '.svg']], ['images', ['.webp']]]) {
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
const mapAssets = [];
const mapJsonPaths = new Set();
for (const file of readdirSync(join(root, 'maps')).sort()) {
  if (!file.endsWith('.json') || file.endsWith('.refs.json')) continue;
  let source;
  try { source = readFileSync(join(root, 'maps', file), 'utf8'); } catch (e) { if (e.code === 'ENOENT') continue; throw e; }
  const parsed = JSON.parse(source);
  const { format, id, name, kind, size, updated, region, official } = parsed;
  if (format !== FORMAT || !official) continue;
  if (!ID_RE.test(id) || file !== `${id}.json` || file === 'index.json') throw new Error(`Geçersiz harita dosya adı: ${file}`);
  const mapHash = createHash('sha256').update(source, 'utf8').digest('hex').slice(0, 12);
  const decoded = decode(parsed);
  const img = mapCardRGBA(decoded);
  const thumbRel = `maps/thumbs/${id}.png`;
  writeFileSync(join(output, thumbRel), encodePNG(img.width, img.height, img.data));
  const mapRel = `maps/${file}`;
  writeFileSync(join(output, mapRel), source);
  mapJsonPaths.add(mapRel);
  mapAssets.push({ path: mapRel, hash: mapHash });
  catalog.push({ id, name, kind, size, updated, region, official: true, hash: mapHash, thumb: thumbRel, site: mapSummary(decoded) });
}
writeFileSync(join(output, 'maps', 'index.json'), `${JSON.stringify(catalog, null, 2)}\n`);

// Service worker: uygulama kabuğu + önizlemeler sürüm önbelleğine (ASSETS), resmî haritalar delta önbelleğine (MAP_ASSETS).
// index.html yerine kök ('./') önbelleğe alınır: Cloudflare Pages /index.html isteğini köke yönlendirir.
const files = [];
const walk = (dir) => { for (const f of readdirSync(dir).sort()) { const p = join(dir, f); if (statSync(p).isDirectory()) walk(p); else files.push(p); } };
walk(output);
const hash = createHash('sha256');
const assets = [];
for (const file of files) {
  const rel = relative(output, file).split(sep).join('/');
  hash.update(rel).update(readFileSync(file));
  if (mapJsonPaths.has(rel)) continue;
  assets.push(rel === 'index.html' ? './' : rel);
}
const workerSource = readFileSync(join(root, 'sw.js'), 'utf8');
hash.update('sw.js').update(workerSource);
const sw = workerSource
  .replace(/^const VERSION = .*;$/m, `const VERSION = ${JSON.stringify(hash.digest('hex').slice(0, 12))};`)
  .replace(/^const ASSETS = .*;$/m, `const ASSETS = ${JSON.stringify(assets)};`)
  .replace(/^const MAP_ASSETS = .*;$/m, `const MAP_ASSETS = ${JSON.stringify(mapAssets)};`);
writeFileSync(join(output, 'sw.js'), sw);

// Cloudflare Pages güvenlik başlıkları (_headers): importmap bloğunun SHA-256 özeti otomatik hesaplanır.
// SW ASSETS toplandıktan sonra yazılır (Cloudflare _headers'ı dosya olarak sunmaz).
const outHtml = readFileSync(join(output, 'index.html'), 'utf8');
const importMap = outHtml.match(/<script\s+type="importmap">([\s\S]*?)<\/script>/i);
if (!importMap) throw new Error('index.html içinde importmap bulunamadı.');
const importMapHash = createHash('sha256').update(importMap[1], 'utf8').digest('base64');
const csp = [
  "default-src 'self'",
  `script-src 'self' 'sha256-${importMapHash}'`,
  "style-src 'self' 'unsafe-inline'",
  "img-src 'self' data: blob:",
  "font-src 'self'",
  "connect-src 'self'",
  "worker-src 'self'",
  "manifest-src 'self'",
  "object-src 'none'",
  "base-uri 'self'",
  "frame-ancestors 'none'",
].join('; ');
writeFileSync(join(output, '_headers'), [
  '/*',
  `  Content-Security-Policy: ${csp}`,
  '  X-Content-Type-Options: nosniff',
  '  Referrer-Policy: no-referrer',
  '  Permissions-Policy: camera=(), microphone=(), geolocation=()',
  '',
].join('\n'));
console.log(`Statik paket hazır (${catalog.length} resmî harita) · ${output}`);
