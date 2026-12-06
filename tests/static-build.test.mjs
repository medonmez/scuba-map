import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { existsSync, mkdtempSync, readFileSync, readdirSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';
import { runInNewContext } from 'node:vm';
import { MAP_CARD_SIZE } from '../js/maps/core.js';
import { COLLECTION_IDS } from '../js/render/species.js';
import { SPECIES_PHOTOS } from '../js/ui/species-photos.js';

test('yeni servis çalışanı devralırken eksik çevrimdışı dosyaları tamamlar', async () => {
  const scope = 'https://harita.example/';
  const stores = new Map(), handlers = new Map();
  const cacheName = 'scuba-map-app-test';
  const mapKey = scope + 'maps/harita.json?v=yeni';
  let claim = false;
  const caches = {
    async open(name) {
      if (!stores.has(name)) stores.set(name, new Set());
      const store = stores.get(name);
      return {
        keys: async () => [...store].map((url) => new Request(url)),
        match: async (url) => store.has(url),
        addAll: async (requests) => { for (const request of requests) store.add(request.url); },
        put: async (url) => { store.add(url); },
        delete: async (url) => { store.delete(url); },
      };
    },
    keys: async () => [...stores.keys()],
    delete: async (name) => { stores.delete(name); },
  };
  const source = readFileSync(new URL('../sw.js', import.meta.url), 'utf8')
    .replace("const VERSION = 'dev';", "const VERSION = 'test';")
    .replace('const ASSETS = [];', "const ASSETS = ['./', 'images/species/sim/caretta.webp'];")
    .replace('const MAP_ASSETS = [];', "const MAP_ASSETS = [{ path: 'maps/harita.json', hash: 'yeni' }];");
  runInNewContext(source, {
    caches, Request, URL, fetch: async () => ({ ok: true }),
    self: {
      registration: { scope },
      addEventListener: (kind, handler) => handlers.set(kind, handler),
      clients: { claim: async () => {
        assert.ok(stores.get(cacheName).has(scope));
        assert.ok(stores.get(cacheName).has(scope + 'images/species/sim/caretta.webp'));
        assert.ok(stores.get('scuba-map-maps-v1').has(mapKey));
        claim = true;
      } },
    },
  });

  const run = (kind) => new Promise((resolve) => handlers.get(kind)({ waitUntil: resolve }));
  await run('install');
  stores.delete(cacheName);
  stores.get('scuba-map-maps-v1').delete(mapKey);
  await run('activate');
  assert.equal(claim, true);
});

test('statik paket resmî haritaları ve uygulamayı içerir', () => {
  const output = mkdtempSync(join(tmpdir(), 'scuba-static-test-'));
  try {
    const script = fileURLToPath(new URL('../tools/build-static.mjs', import.meta.url));
    execFileSync(process.execPath, [script, output], { stdio: 'pipe' });
    assert.match(readFileSync(join(output, 'index.html'), 'utf8'), /data-hosting="static"/);
    assert.doesNotMatch(readFileSync(join(output, 'js', 'brand.js'), 'utf8'), /[a-f0-9]{64}/);
    assert.ok(existsSync(join(output, 'js', 'render', 'dakota.js')));
    const catalog = JSON.parse(readFileSync(join(output, 'maps', 'index.json'), 'utf8'));
    assert.ok(catalog.some((map) => map.id === 'bodrum-pacoz' && map.region === 'bodrum'));
    for (const entry of catalog) {
      const map = JSON.parse(readFileSync(join(output, 'maps', `${entry.id}.json`), 'utf8'));
      assert.ok(entry.official && map.official && entry.id === map.id);
      assert.match(entry.hash, /^[0-9a-f]{12}$/);
      assert.equal(entry.thumb, `maps/thumbs/${entry.id}.png`);
      assert.ok(entry.site && entry.site.depthRange && Number.isFinite(entry.site.visibility));
      const thumbBuf = readFileSync(join(output, entry.thumb));
      assert.equal(thumbBuf.readUInt32BE(0), 0x89504e47, `${entry.thumb} geçerli PNG olmalı`);
      assert.equal(thumbBuf.readUInt32BE(16), MAP_CARD_SIZE);
      assert.equal(thumbBuf.readUInt32BE(20), MAP_CARD_SIZE);
    }
    assert.deepEqual(readdirSync(join(output, 'maps')).sort(), ['index.json', 'thumbs', ...catalog.map((m) => `${m.id}.json`)].sort());
    assert.deepEqual(readdirSync(join(output, 'maps', 'thumbs')).sort(), catalog.map((m) => `${m.id}.png`).sort());
    for (const file of ['tools', 'tests', '.codex', '.mcp.json', '.git']) assert.equal(existsSync(join(output, file)), false);
    const html = readFileSync(join(output, 'index.html'), 'utf8');
    assert.doesNotMatch(html, /(?:src|href)="https?:|"https?:\/\/(?!www\.w3\.org)/, 'çevrimdışı için dış kaynak olmamalı');
    assert.ok(existsSync(join(output, 'manifest.webmanifest')));
    const sw = readFileSync(join(output, 'sw.js'), 'utf8');
    const version = sw.match(/^const VERSION = "([0-9a-f]{12})";$/m);
    assert.ok(version, 'service worker sürümü içerik özetinden yazılmalı');
    const assets = JSON.parse(sw.match(/^const ASSETS = (.*);$/m)[1]);
    const mapAssets = JSON.parse(sw.match(/^const MAP_ASSETS = (.*);$/m)[1]);
    for (const a of ['./', 'js/boot.js', 'js/storage.js', 'vendor/three/three.module.js', 'vendor/fonts/fonts.css', 'maps/index.json', 'maps/thumbs/bodrum-pacoz.png', 'icons/icon-192.png']) assert.ok(assets.includes(a), a);
    for (const id of COLLECTION_IDS) {
      const simPath = `images/species/sim/${id}.webp`;
      const simMedia = readFileSync(join(output, simPath));
      assert.equal(simMedia.toString('ascii', 8, 12), 'WEBP', simPath);
      assert.ok(assets.includes(simPath), simPath);
      const photos = SPECIES_PHOTOS[id];
      assert.ok(Array.isArray(photos) && photos.length >= 1, id);
      for (const p of photos) {
        const wildMedia = readFileSync(join(output, p.file));
        assert.equal(wildMedia.toString('ascii', 8, 12), 'WEBP', p.file);
        assert.ok(assets.includes(p.file), p.file);
        assert.ok(p.source && p.license && p.licenseUrl, p.file);
        assert.ok(p.author || p.license === 'CC0 1.0', p.file);
        assert.notEqual(String(p.author || '').toLowerCase(), 'no rights reserved', p.file);
      }
    }
    for (const a of assets) assert.ok(existsSync(join(output, a === './' ? 'index.html' : a)), a);
    assert.ok(!assets.includes('sw.js') && !assets.includes('index.html') && !assets.includes('_headers'));
    for (const entry of catalog) {
      assert.ok(!assets.includes(`maps/${entry.id}.json`), 'harita JSON kabuk ASSETS içinde olmamalı (delta MAP_ASSETS kullanmalı)');
      assert.ok(mapAssets.some((m) => m.path === `maps/${entry.id}.json` && m.hash === entry.hash), entry.id);
    }
    const headers = readFileSync(join(output, '_headers'), 'utf8');
    const importMap = html.match(/<script\s+type="importmap">([\s\S]*?)<\/script>/i);
    assert.ok(importMap);
    const expectedHash = createHash('sha256').update(importMap[1], 'utf8').digest('base64');
    assert.ok(headers.includes(`'sha256-${expectedHash}'`), 'CSP importmap özeti eşleşmeli');
    assert.ok(headers.includes('X-Content-Type-Options: nosniff'));
    assert.ok(headers.includes("frame-ancestors 'none'"));
  } finally {
    rmSync(output, { recursive: true, force: true });
  }
});

test('serve.py gizli dizinleri ve maps/kaynak klasörünü engeller', () => {
  const script = [
    'import sys; sys.path.insert(0, "tools"); import serve',
    'blocked = ["/.git/HEAD", "/maps/.trash/x.json", "/.mcp.json", "/maps/kaynak/a.jpg", "/%2egit/config", "/.claude/x"]',
    'allowed = ["/", "/index.html", "/maps/oasis-banko.json", "/js/main.js", "/api/maps"]',
    'assert all(serve.is_blocked_path(p) for p in blocked), [p for p in blocked if not serve.is_blocked_path(p)]',
    'assert all(not serve.is_blocked_path(p) for p in allowed), [p for p in allowed if serve.is_blocked_path(p)]',
  ].join('\n');
  execFileSync('python3', ['-c', script], { cwd: fileURLToPath(new URL('../', import.meta.url)), stdio: 'pipe' });
});
