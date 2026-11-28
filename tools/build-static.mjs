import { cpSync, existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, statSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { APP_NAME, APP_TAGLINE, GAME_NAME } from '../js/brand.js';
import { FORMAT, ID_RE } from '../js/maps/core.js';

const root = fileURLToPath(new URL('../', import.meta.url));
const output = process.argv[2] ? resolve(process.argv[2]) : mkdtempSync(join(tmpdir(), 'scuba-map-static-'));
if (existsSync(output) && readdirSync(output).length) throw new Error(`Çıktı klasörü boş olmalı: ${output}`);
mkdirSync(join(output, 'maps'), { recursive: true });

const html = readFileSync(join(root, 'index.html'), 'utf8');
writeFileSync(join(output, 'index.html'), html.replace(/<html\b/, '<html data-hosting="static"'));
for (const [directory, ext] of [['js', '.js'], ['css', '.css']]) {
  cpSync(join(root, directory), join(output, directory), {
    recursive: true,
    filter: (source) => statSync(source).isDirectory() || source.endsWith(ext),
  });
}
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
console.log(`Statik paket hazır (${catalog.length} resmî harita) · ${output}`);
