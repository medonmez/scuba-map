import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { existsSync, rmSync } from 'node:fs';
import { join } from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';

const ROOT = fileURLToPath(new URL('../', import.meta.url));
const MCP_SCRIPT = join(ROOT, 'tools', 'mcp', 'derinlik-maps.mjs');

function startMcp() {
  const child = spawn(process.execPath, [MCP_SCRIPT], { cwd: ROOT, stdio: ['pipe', 'pipe', 'pipe'] });
  let buf = '', nextId = 1;
  const pending = new Map();
  child.stdout.setEncoding('utf8');
  child.stdout.on('data', (chunk) => {
    buf += chunk;
    let i;
    while ((i = buf.indexOf('\n')) >= 0) {
      const line = buf.slice(0, i).trim();
      buf = buf.slice(i + 1);
      if (!line) continue;
      const msg = JSON.parse(line);
      const p = pending.get(msg.id);
      if (p) { pending.delete(msg.id); p.resolve(msg); }
    }
  });
  const call = (method, params = {}) => new Promise((resolve, reject) => {
    const id = nextId++;
    const timer = setTimeout(() => { pending.delete(id); reject(new Error(`MCP zaman aşımı: ${method}`)); }, 5000);
    pending.set(id, { resolve: (m) => { clearTimeout(timer); resolve(m); } });
    child.stdin.write(JSON.stringify({ jsonrpc: '2.0', id, method, params }) + '\n');
  });
  const close = () => { child.stdin.end(); child.kill(); };
  return { call, close };
}

test('MCP sunucusu araçları sunar, list_maps çalışır ve save_path sınırı korunur', async () => {
  const mcp = startMcp();
  const tempId = `mcp-test-${Date.now()}`;
  const tempPath = join(ROOT, 'maps', `${tempId}.json`);
  try {
    const init = await mcp.call('initialize', { protocolVersion: '2025-06-18' });
    assert.equal(init.result.serverInfo.name, 'derinlik-maps');

    const tools = await mcp.call('tools/list');
    const names = tools.result.tools.map((t) => t.name);
    for (const req of ['list_maps', 'get_map', 'create_map', 'set_info', 'set_water', 'place_objects', 'render_preview']) {
      assert.ok(names.includes(req), req);
    }

    const listed = await mcp.call('tools/call', { name: 'list_maps', arguments: {} });
    const listText = listed.result.content[0].text;
    assert.match(listText, /oasis-banko/);
    assert.doesNotMatch(listText, /\.refs/);

    // Geçici haritada bölge değişimiyle güneş senkronu ve save_path koruması
    await mcp.call('tools/call', { name: 'create_map', arguments: { id: tempId, name: 'MCP Test', template: 'flat', populate: false, region: 'kas' } });
    await mcp.call('tools/call', { name: 'set_water', arguments: { id: tempId, sun_date: '2026-07-15', sun_time: '12:00' } });
    const before = (await mcp.call('tools/call', { name: 'get_map', arguments: { id: tempId } })).result.content[0].text;
    await mcp.call('tools/call', { name: 'set_info', arguments: { id: tempId, region: 'ibrice' } });
    const after = (await mcp.call('tools/call', { name: 'get_map', arguments: { id: tempId } })).result.content[0].text;
    assert.notEqual(before, after, 'bölge değişince güneş konumu güncellenmeli');

    const badSave = await mcp.call('tools/call', { name: 'render_preview', arguments: { id: tempId, size: 128, save_path: '../disari.png' } });
    assert.equal(badSave.result.isError, true);
    assert.match(badSave.result.content[0].text, /proje klasörü içinde/i);
  } finally {
    mcp.close();
    if (existsSync(tempPath)) rmSync(tempPath, { force: true });
  }
});
