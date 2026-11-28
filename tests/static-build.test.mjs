import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { existsSync, mkdtempSync, readFileSync, readdirSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';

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
    }
    assert.deepEqual(readdirSync(join(output, 'maps')).sort(), ['index.json', ...catalog.map((m) => `${m.id}.json`)].sort());
    for (const file of ['tools', 'tests', '.codex', '.mcp.json', '.git']) assert.equal(existsSync(join(output, file)), false);
  } finally {
    rmSync(output, { recursive: true, force: true });
  }
});
