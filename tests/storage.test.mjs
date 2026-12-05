import assert from 'node:assert/strict';
import test from 'node:test';
import { createStorage, LEGACY_KEYS } from '../js/storage.js';

function makeLocalStorage(initial = {}, { quotaAt = Infinity } = {}) {
  const map = new Map(Object.entries(initial));
  return {
    get length() { return map.size; },
    key(i) { return [...map.keys()][i] ?? null; },
    getItem(k) { return map.has(k) ? map.get(k) : null; },
    setItem(k, v) {
      const s = String(v);
      if (s.length > quotaAt) {
        const e = new Error('QuotaExceededError');
        e.name = 'QuotaExceededError';
        throw e;
      }
      map.set(k, s);
    },
    removeItem(k) { map.delete(k); },
    _raw: map,
  };
}

function makeFakeIDB() {
  const stores = new Map();
  const makeReq = (fn) => {
    const req = {};
    queueMicrotask(() => {
      try { req.result = fn(); req.onsuccess?.(); }
      catch (err) { req.error = err; req.onerror?.(); }
    });
    return req;
  };
  const db = {
    objectStoreNames: { contains: (n) => stores.has(n) },
    createObjectStore(n) { stores.set(n, new Map()); },
    close() {},
    transaction(name) {
      const s = stores.get(name);
      const tx = {
        objectStore() {
          return {
            get: (k) => makeReq(() => (s.has(k) ? structuredClone(s.get(k)) : undefined)),
            getAll: () => makeReq(() => [...s.values()].map((v) => structuredClone(v))),
            put: (v) => makeReq(() => { s.set(v.id, structuredClone(v)); return v.id; }),
            delete: (k) => makeReq(() => { s.delete(k); }),
          };
        },
      };
      setTimeout(() => tx.oncomplete?.(), 0);
      return tx;
    },
  };
  return {
    _stores: stores,
    open() {
      const req = { result: db };
      queueMicrotask(() => {
        if (!stores.size) req.onupgradeneeded?.();
        req.onsuccess?.();
      });
      return req;
    },
  };
}

test('IndexedDB açılınca eski localStorage harita, taslak ve referans verilerini taşır ve temizler', async () => {
  const ls = makeLocalStorage({
    [LEGACY_KEYS.maps]: JSON.stringify({
      'test-harita': { format: 'derinlik-map', id: 'test-harita', name: 'Test', size: 120, updated: '2026-01-01T00:00:00Z' },
    }),
    [LEGACY_KEYS.draft]: JSON.stringify({ at: 12345, onDisk: false, data: { format: 'derinlik-map', id: 'taslak', name: 'Taslak' } }),
    [`${LEGACY_KEYS.refPrefix}test-harita`]: JSON.stringify({ name: 'uydu.jpg', data: 'data:image/jpeg;base64,AAA', opacity: 0.5 }),
    'derinlik.editor': '{"tool":"pan"}',
  });
  const idb = makeFakeIDB();
  const st = createStorage({ idb, ls });

  const list = await st.listLocalMaps();
  assert.equal(list.length, 1);
  assert.equal(list[0].id, 'test-harita');
  assert.equal(list[0].local, true);

  const loaded = await st.getLocalMap('test-harita');
  assert.equal(loaded.name, 'Test');

  const draft = await st.getDraft();
  assert.equal(draft.at, 12345);
  assert.equal(draft.data.id, 'taslak');

  const ref = await st.getRef('test-harita');
  assert.equal(ref.name, 'uydu.jpg');

  // Eski büyük localStorage kayıtları temizlendi, küçük tercihler duruyor
  assert.equal(ls.getItem(LEGACY_KEYS.maps), null);
  assert.equal(ls.getItem(LEGACY_KEYS.draft), null);
  assert.equal(ls.getItem(`${LEGACY_KEYS.refPrefix}test-harita`), null);
  assert.equal(ls.getItem('derinlik.editor'), '{"tool":"pan"}');

  // Önizleme ve silme
  await st.putThumb('test-harita', 'data:image/png;base64,BBB', '2026-01-01');
  assert.equal((await st.getThumb('test-harita')).data, 'data:image/png;base64,BBB');
  await st.deleteLocalMap('test-harita');
  assert.equal(await st.getLocalMap('test-harita'), null);
  assert.equal(await st.getThumb('test-harita'), null);
  assert.equal(await st.getRef('test-harita'), null);
});

test('IndexedDB yoksa localStorage yedeğine düşer ve kota hatasını anlaşılır iletir', async () => {
  const ls = makeLocalStorage({}, { quotaAt: 200 });
  const st = createStorage({ idb: null, ls });

  await st.putLocalMap('kucuk', { format: 'derinlik-map', id: 'kucuk', name: 'Küçük' });
  assert.equal(st.isFallback, true);
  assert.equal((await st.getLocalMap('kucuk')).name, 'Küçük');

  await assert.rejects(
    () => st.putLocalMap('buyuk', { format: 'derinlik-map', id: 'buyuk', payload: 'x'.repeat(500) }),
    /depolama alanı dolu/i,
  );
});
