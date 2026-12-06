// Tarayıcı kalıcı depolaması (IndexedDB + otomatik localStorage migrasyonu + fallback).
// Büyük veriler (kişisel haritalar, oto-taslak, referans görselleri, kart önizlemeleri)
// ~5 MB'lık localStorage sınırına takılmamak için IndexedDB'de saklanır.
// Küçük tercihler (derinlik.v2, derinlik.editor, derinlik.layers vb.) senkron okuma için
// localStorage'da kalır.

export const DB_NAME = 'derinlik-db';
export const DB_VERSION = 1;
export const LEGACY_KEYS = {
  maps: 'derinlik.maps',
  draft: 'derinlik.draft',
  refPrefix: 'derinlik.ref.',
};
const STORES = ['maps', 'drafts', 'refs', 'thumbs'];

function quotaError(err) {
  if (err && (err.name === 'QuotaExceededError' || err.code === 22 || err.code === 1014)) {
    return new Error('Tarayıcı depolama alanı dolu. Kullanmadığın haritaları silip ya da bilgisayara indirip tekrar dene.');
  }
  return err;
}

function mapMetaFromEncoded(id, j, extra = null) {
  return {
    id,
    name: j?.name || id,
    kind: j?.kind || 'Özel',
    size: j?.size || 200,
    updated: j?.updated || null,
    region: j?.region || null,
    official: !!j?.official,
    local: true,
    ...(extra || {}),
  };
}

function openIdb(idb) {
  return new Promise((resolve, reject) => {
    try {
      const req = idb.open(DB_NAME, DB_VERSION);
      req.onupgradeneeded = () => {
        const db = req.result;
        for (const name of STORES) {
          if (!db.objectStoreNames.contains(name)) db.createObjectStore(name, { keyPath: 'id' });
        }
      };
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => reject(req.error || new Error('IndexedDB açılamadı'));
      req.onblocked = () => reject(new Error('IndexedDB engellendi'));
    } catch (err) {
      reject(err);
    }
  });
}

function reqPromise(req) {
  return new Promise((resolve, reject) => {
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(quotaError(req.error || new Error('IndexedDB işlemi başarısız')));
  });
}

function txDone(tx) {
  return new Promise((resolve, reject) => {
    tx.oncomplete = () => resolve();
    tx.onabort = () => reject(quotaError(tx.error || new Error('IndexedDB işlemi iptal edildi')));
    tx.onerror = () => reject(quotaError(tx.error || new Error('IndexedDB hatası')));
  });
}

function readLsJson(ls, key, fallback = null) {
  if (!ls) return fallback;
  try {
    const raw = ls.getItem(key);
    return raw ? JSON.parse(raw) : fallback;
  } catch {
    return fallback;
  }
}

function lsKeys(ls) {
  if (!ls) return [];
  try {
    const out = [];
    for (let i = 0; i < ls.length; i++) {
      const k = ls.key(i);
      if (typeof k === 'string') out.push(k);
    }
    return out;
  } catch {
    return [];
  }
}

function defaultStorage(prop) {
  try {
    if (typeof window === 'undefined') return null;
    return window[prop] || null;
  } catch {
    return null;
  }
}

export function createStorage({
  idb = defaultStorage('indexedDB'),
  ls = defaultStorage('localStorage'),
} = {}) {
  let db = null;
  let fallback = !idb;
  let readyPromise = null;
  // Fallback için bellek içi önizleme önbelleği (localStorage kotasını doldurmasın)
  const memThumbs = new Map();

  async function init() {
    if (fallback) return null;
    try {
      db = await openIdb(idb);
      db.onversionchange = () => { db?.close(); db = null; readyPromise = null; };
      await migrateFromLocalStorage(db);
      return db;
    } catch {
      fallback = true;
      db = null;
      return null;
    }
  }

  function ready() {
    if (!readyPromise) readyPromise = init();
    return readyPromise;
  }

  async function idbExistingIds(database, storeName) {
    const tx = database.transaction(storeName, 'readonly');
    const rows = await reqPromise(tx.objectStore(storeName).getAll());
    return new Set((rows || []).map((r) => r.id));
  }

  async function migrateFromLocalStorage(database) {
    if (!ls) return;
    // 1. Kişisel haritalar (Safari/WebKit IDB kuralı: transaction içinde await yapılmaz)
    const rawMaps = readLsJson(ls, LEGACY_KEYS.maps, null);
    if (rawMaps && typeof rawMaps === 'object' && !Array.isArray(rawMaps)) {
      const entries = Object.entries(rawMaps).filter(([id, j]) => id && j && typeof j === 'object');
      if (entries.length) {
        const existing = await idbExistingIds(database, 'maps');
        const toAdd = entries.filter(([id]) => !existing.has(id));
        if (toAdd.length) {
          const tx = database.transaction('maps', 'readwrite');
          const store = tx.objectStore('maps');
          for (const [id, data] of toAdd) store.put({ id, meta: mapMetaFromEncoded(id, data), data });
          await txDone(tx);
        }
      }
      try { ls.removeItem(LEGACY_KEYS.maps); } catch { /* yok say */ }
    }
    // 2. Oto-taslak
    const rawDraft = readLsJson(ls, LEGACY_KEYS.draft, null);
    if (rawDraft && rawDraft.data) {
      const existing = await idbExistingIds(database, 'drafts');
      if (!existing.has('current')) {
        const tx = database.transaction('drafts', 'readwrite');
        tx.objectStore('drafts').put({ id: 'current', at: rawDraft.at || Date.now(), onDisk: !!rawDraft.onDisk, data: rawDraft.data });
        await txDone(tx);
      }
      try { ls.removeItem(LEGACY_KEYS.draft); } catch { /* yok say */ }
    }
    // 3. Referans görselleri
    const refKeys = lsKeys(ls).filter((k) => k.startsWith(LEGACY_KEYS.refPrefix));
    if (refKeys.length) {
      const existing = await idbExistingIds(database, 'refs');
      const toAdd = [];
      for (const k of refKeys) {
        const id = k.slice(LEGACY_KEYS.refPrefix.length);
        const rec = readLsJson(ls, k, null);
        if (id && rec && rec.data && !existing.has(id)) toAdd.push({ ...rec, id });
      }
      if (toAdd.length) {
        const tx = database.transaction('refs', 'readwrite');
        const store = tx.objectStore('refs');
        for (const rec of toAdd) store.put(rec);
        await txDone(tx);
      }
      for (const k of refKeys) { try { ls.removeItem(k); } catch { /* yok say */ } }
    }
  }

  async function idbGet(storeName, key) {
    const database = await ready();
    if (!database) return undefined;
    const tx = database.transaction(storeName, 'readonly');
    return reqPromise(tx.objectStore(storeName).get(key));
  }

  async function idbGetAll(storeName) {
    const database = await ready();
    if (!database) return undefined;
    const tx = database.transaction(storeName, 'readonly');
    return reqPromise(tx.objectStore(storeName).getAll());
  }

  async function idbPut(storeName, value) {
    const database = await ready();
    if (!database) return false;
    const tx = database.transaction(storeName, 'readwrite');
    tx.objectStore(storeName).put(value);
    await txDone(tx);
    return true;
  }

  async function idbDelete(storeName, key) {
    const database = await ready();
    if (!database) return false;
    const tx = database.transaction(storeName, 'readwrite');
    tx.objectStore(storeName).delete(key);
    await txDone(tx);
    return true;
  }

  // Fallback localStorage yardımcıları
  function lsAllMaps() {
    const o = readLsJson(ls, LEGACY_KEYS.maps, {});
    return o && typeof o === 'object' && !Array.isArray(o) ? o : {};
  }

  return {
    get isFallback() { return fallback; },
    ready,

    // ---- Kişisel haritalar ----
    async listLocalMaps() {
      const rows = await idbGetAll('maps');
      if (rows !== undefined) {
        return rows.map((r) => ({ ...mapMetaFromEncoded(r.id, r.data), ...(r.meta || {}), id: r.id, local: true }));
      }
      return Object.entries(lsAllMaps()).map(([id, j]) => mapMetaFromEncoded(id, j));
    },

    async getLocalMap(id) {
      const row = await idbGet('maps', id);
      if (row !== undefined) return row?.data || null;
      if (!fallback) return null;
      return lsAllMaps()[id] || null;
    },

    async putLocalMap(id, data, meta = null) {
      const fullMeta = mapMetaFromEncoded(id, data, meta);
      const ok = await idbPut('maps', { id, meta: fullMeta, data });
      if (ok) return;
      if (!ls) throw new Error('Tarayıcı depolaması kullanılamıyor.');
      const all = lsAllMaps();
      all[id] = data;
      try { ls.setItem(LEGACY_KEYS.maps, JSON.stringify(all)); } catch (err) { throw quotaError(err); }
    },

    async deleteLocalMap(id) {
      const ok = await idbDelete('maps', id);
      if (ok) {
        await idbDelete('thumbs', id).catch(() => {});
        await idbDelete('refs', id).catch(() => {});
        return;
      }
      memThumbs.delete(id);
      if (!ls) return;
      const all = lsAllMaps();
      delete all[id];
      try { ls.setItem(LEGACY_KEYS.maps, JSON.stringify(all)); } catch { /* yok say */ }
      try { ls.removeItem(LEGACY_KEYS.refPrefix + id); } catch { /* yok say */ }
    },

    // ---- Oto-taslak ----
    async getDraft() {
      const row = await idbGet('drafts', 'current');
      if (row !== undefined) return row ? { at: row.at, onDisk: !!row.onDisk, data: row.data } : null;
      if (!fallback) return null;
      return readLsJson(ls, LEGACY_KEYS.draft, null);
    },

    async putDraft(draft) {
      const rec = { id: 'current', at: draft.at || Date.now(), onDisk: !!draft.onDisk, data: draft.data };
      const ok = await idbPut('drafts', rec);
      if (ok) return;
      if (!ls) return;
      try { ls.setItem(LEGACY_KEYS.draft, JSON.stringify({ at: rec.at, onDisk: rec.onDisk, data: rec.data })); } catch { /* kota dolu */ }
    },

    async clearDraft() {
      const ok = await idbDelete('drafts', 'current');
      if (ok) return;
      try { ls?.removeItem(LEGACY_KEYS.draft); } catch { /* yok say */ }
    },

    // ---- Referans görüntü ----
    async getRef(mapId) {
      const row = await idbGet('refs', mapId);
      if (row !== undefined) return row || null;
      if (!fallback) return null;
      return readLsJson(ls, LEGACY_KEYS.refPrefix + mapId, null);
    },

    async putRef(mapId, rec) {
      const ok = await idbPut('refs', { ...rec, id: mapId });
      if (ok) return;
      if (!ls) throw new Error('Tarayıcı depolaması kullanılamıyor.');
      try { ls.setItem(LEGACY_KEYS.refPrefix + mapId, JSON.stringify(rec)); } catch (err) { throw quotaError(err); }
    },

    async deleteRef(mapId) {
      const ok = await idbDelete('refs', mapId);
      if (ok) return;
      try { ls?.removeItem(LEGACY_KEYS.refPrefix + mapId); } catch { /* yok say */ }
    },

    // ---- Harita önizlemeleri ----
    async getThumb(mapId) {
      const row = await idbGet('thumbs', mapId);
      if (row !== undefined) return row || null;
      if (!fallback) return null;
      return memThumbs.get(mapId) || null;
    },

    async putThumb(mapId, data, updated = null, size) {
      const rec = { id: mapId, updated, data, size };
      const ok = await idbPut('thumbs', rec);
      if (ok) return;
      memThumbs.set(mapId, rec);
    },

    async deleteThumb(mapId) {
      const ok = await idbDelete('thumbs', mapId);
      if (ok) return;
      memThumbs.delete(mapId);
    },
  };
}

export const storage = createStorage();
