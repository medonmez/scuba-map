// Harita çekirdeği — DOM ve Three.js bağımsız. Oyun, harita editörü ve MCP sunucusu (Node) ortak kullanır.
//
// Koordinatlar: metre, harita merkezi orijin. +x doğu, +z güney (kuzey = -z, oyundaki pusulayla aynı).
// Yükseklik: metre, deniz seviyesi 0; su altı negatif (derinlik 12 m → yükseklik -12). Kara için küçük + değerler.
// Izgara: res × res nokta, i x boyunca, j z boyunca; x = -size/2 + i·hücre.
import { Noise2D, mulberry32, smoothstep, lerp, clamp } from '../util/noise.js';
import { buildSolidIndex, SOLID_TYPES, stoneSlope } from './rocks.js';

export const FORMAT = 'derinlik-map';
export const VERSION = 1;
export const LAYERS = ['rock', 'seagrass'];
export const MIN_SIZE = 60, MAX_SIZE = 500;

// Yerleştirilebilir nesneler. r: çarpışma yarıçapı (ölçek 1), cy: merkez yüksekliği, scale: varsayılan ölçek aralığı
export const OBJECTS = {
  rock: { label: 'Kaya', group: 'Kaya', r: 0.85, cy: 0.1, scale: [0.6, 2.0] },
  boulder: { label: 'İri kaya', group: 'Kaya', r: 0.85, cy: 0.1, scale: [2.2, 4.5] },
  slab: { label: 'Yassı kaya', group: 'Kaya', r: 1.0, cy: 0.05, scale: [0.8, 2.6] },
  branching: { label: 'Dallı mercan', group: 'Mercan', r: 0.55, cy: 0.4, scale: [0.5, 1.6] },
  table: { label: 'Masa mercanı', group: 'Mercan', r: 0.9, cy: 0.4, scale: [0.6, 1.6] },
  brain: { label: 'Beyin mercanı', group: 'Mercan', r: 0.55, cy: 0.15, scale: [0.5, 1.7] },
  fan: { label: 'Deniz yelpazesi', group: 'Mercan', r: 0.5, cy: 0.6, scale: [0.5, 1.6] },
  soft: { label: 'Yumuşak mercan', group: 'Mercan', r: 0.35, cy: 0.25, scale: [0.5, 1.5] },
  sponge: { label: 'Fıçı sünger', group: 'Sünger', r: 0.4, cy: 0.45, scale: [0.5, 1.5] },
  algae: { label: 'Yosun öbeği', group: 'Yosun', r: 0, cy: 0, scale: [0.6, 1.4] },
  kelp: { label: 'Uzun yosun', group: 'Yosun', r: 0, cy: 0, scale: [0.7, 1.4] },
  pinna: { label: 'Pina (dev midye)', group: 'Canlı', r: 0.15, cy: 0.25, scale: [0.6, 1.2] },
  urchin: { label: 'Deniz kestanesi', group: 'Canlı', r: 0, cy: 0, scale: [0.8, 1.4] },
  starfish: { label: 'Deniz yıldızı', group: 'Canlı', r: 0, cy: 0, scale: [0.7, 1.5] },
  anemone: { label: 'Deniz şakayığı', group: 'Canlı', r: 0, cy: 0, scale: [0.8, 1.8] },
  fanworm: { label: 'Tüp kurdu', group: 'Canlı', r: 0, cy: 0, scale: [0.8, 1.4] },
  cucumber: { label: 'Deniz hıyarı', group: 'Canlı', r: 0, cy: 0, scale: [0.8, 1.4] },
  // Yerleşik / bölgeci deniz canlıları (editörde sabit seçilebilir; dalışta kendi habitatında canlanır)
  orfoz: { label: 'Orfoz', group: 'Balık & Canlı', r: 0, cy: 0.65, scale: [0.7, 1.4], fp: 0.9, creature: true },
  muren: { label: 'Müren', group: 'Balık & Canlı', r: 0, cy: 0.2, scale: [0.75, 1.35], fp: 0.9, creature: true },
  ahtapot: { label: 'Ahtapot', group: 'Balık & Canlı', r: 0, cy: 0.16, scale: [0.7, 1.35], fp: 0.75, creature: true },
  aslan: { label: 'Aslan balığı', group: 'Balık & Canlı', r: 0, cy: 0.85, scale: [0.75, 1.3], fp: 0.65, creature: true },
  iskorpit: { label: 'İskorpit', group: 'Balık & Canlı', r: 0, cy: 0.12, scale: [0.75, 1.35], fp: 0.6, creature: true },
  vatoz: { label: 'Dikenli vatoz', group: 'Balık & Canlı', r: 0, cy: 0.1, scale: [0.75, 1.4], fp: 1.0, creature: true },
  bocek: { label: 'Böcek (Istakoz)', group: 'Balık & Canlı', r: 0, cy: 0.12, scale: [0.8, 1.3], fp: 0.6, creature: true },
  caretta: { label: 'Caretta caretta', group: 'Balık & Canlı', r: 0, cy: 1.8, scale: [0.8, 1.25], fp: 1.1, creature: true },
  amphora: { label: 'Amfora', group: 'Kalıntı', r: 0.3, cy: 0.25, scale: [0.85, 1.15] },
  anchor: { label: 'Eski çapa', group: 'Kalıntı', r: 0.6, cy: 0.1, scale: [0.8, 1.6] },
  column: { label: 'Sütun parçası', group: 'Kalıntı', r: 0.5, cy: 0.22, scale: [0.8, 1.4] },
  ribs: { label: 'Ahşap batık iskeleti', group: 'Kalıntı', r: 1.0, cy: 0.3, scale: [0.8, 1.5] },
  // Büyük yapılar (fp: seçim için yaklaşık taban yarıçapı, ölçek 1)
  wallrock: { label: 'Kaya duvarı', group: 'Yapı', r: 2.2, cy: 1.2, scale: [1, 1.6], fp: 5.5 },
  arch: { label: 'Kaya kemeri', group: 'Yapı', r: 1.2, cy: 1.5, scale: [1, 1.6], fp: 4.2 },
  tunnel: { label: 'Tünel / mağara', group: 'Yapı', r: 3.5, cy: 1.5, scale: [1, 1.5], fp: 5 },
  passage: { label: 'Doğal geçit', group: 'Yapı', r: 3.2, cy: 1.6, scale: [0.8, 1.4], fp: 5.5 },
  wreck: { label: 'Tekne batığı', group: 'Yapı', r: 2.2, cy: 1, scale: [0.9, 1.3], fp: 6.5 },
  dakota_engine: { label: 'Dakota · Kopmuş motor', group: 'Yapı', r: 0.8, cy: 0.5, scale: [1, 1], fp: 2, tilt: true },
  dakota_wing: { label: 'Dakota · Kokpit ve kanatlar', group: 'Yapı', r: 1.4, cy: 1.3, scale: [1, 1], fp: 14.6, tilt: true },
  dakota_tail: { label: 'Dakota · Arka gövde ve kuyruk', group: 'Yapı', r: 1.3, cy: 1.1, scale: [1, 1], fp: 6, tilt: true },
  pier: { label: 'İskele ayakları', group: 'Yapı', r: 0.3, cy: 0, scale: [1, 1], fp: 6 },
  mooring: { label: 'Şamandıra bağlama', group: 'Yapı', r: 0.8, cy: 0.4, scale: [1, 1], fp: 1.2 },
  platform: { label: 'Eğitim platformu', group: 'Yapı', r: 1.6, cy: 0.6, scale: [1, 1], fp: 2.2 },
  statue: { label: 'Heykel (at)', group: 'Yapı', r: 0.8, cy: 1.0, scale: [1, 1.5], fp: 1.4 },
};
export const STRUCTURES = Object.keys(OBJECTS).filter((k) => OBJECTS[k].group === 'Yapı');

// Su tipleri: kırmızı soğurma tabanı, mavi/yeşil soğurma oranı, saçılma payı
// Su tipi = suyun rengi: spektral soğurma (1/m) r kırmızı, g yeşil; mavi = max(0,02, g·gB).
// Görüş mesafesi bunlardan bağımsızdır (yalnız saçılmayı belirler, bkz. waterOptics).
export const WATER_PRESETS = {
  tropical: { label: 'Tropik mavi', r: 0.32, g: 0.055, gB: 0.62 },
  mediterranean: { label: 'Akdeniz laciverti', r: 0.34, g: 0.055, gB: 0.5 },
  aegean: { label: 'Ege / Kaş mavisi', r: 0.35, g: 0.052, gB: 0.34 },
  saros: { label: 'Kuzey Ege / Saros', r: 0.36, g: 0.064, gB: 0.68 },
  coastal: { label: 'Kıyı yeşili', r: 0.38, g: 0.1, gB: 1.45 },
  murky: { label: 'Bulanık liman', r: 0.42, g: 0.13, gB: 2.2 },
};
export const WATER_DEFAULTS = {
  preset: 'mediterranean', visibility: 25, temp: 23, tempDeep: 19, thermocline: 18,
  current: { speed: 0, heading: 90 }, surge: 0.3, waves: 0.8, sunElev: 58, sunAz: 150, particles: 1,
};
// Kaya tonu: kireçtaşı (açık), varsayılan, volkanik (koyu)
export const ROCK_TONES = { light: 'Açık (kireçtaşı)', default: 'Varsayılan', algae: 'Yosunlu (yeşilimsi)', dark: 'Koyu (volkanik)' };
// Kum türleri: haritanın varsayılan kumu (terrain.sandTone) + boyanabilir kum katmanı m.sand (Uint8; 0 = varsayılan, k = SAND_IDS[k-1])
export const SAND_TONES = { white: 'Beyaz (mercan kumu)', default: 'Ege (sarımsı)', dark: 'Koyu (çamurlu)', volcanic: 'Volkanik (gri-siyah)' };
export const SAND_IDS = Object.keys(SAND_TONES);
export const SAND_COLORS = { white: [0.95, 0.93, 0.86], default: [0.86, 0.8, 0.66], dark: [0.5, 0.45, 0.36], volcanic: [0.43, 0.42, 0.41] };
// Dalış bölgeleri: haritalar menüde ve editörde bunlara göre gruplanır. Bölgesi olmayan harita "Diğer"de görünür.
export const REGIONS = { kas: 'Kaş', bodrum: 'Bodrum', ibrice: 'İbrice' };
export const REGION_COORDS = {
  kas: { lat: 36.20, lon: 29.64, label: 'Kaş' },
  bodrum: { lat: 37.03, lon: 27.43, label: 'Bodrum' },
  ibrice: { lat: 40.61, lon: 26.53, label: 'İbrice' },
};
export const TURKEY_CENTER = { lat: 38.50, lon: 28.00, label: 'Türkiye' };

/**
 * Türkiye (UTC+3) için verilen tarih ("YYYY-MM-DD") ve saat ("HH:MM") için güneş yüksekliği ve pusula azimutunu hesaplar.
 * Dönüş: { elev (simülasyon için 8–85°), rawElev (gerçek °), az (0–359°, 0=K, 90=D, 180=G), night, place }
 */
export function solarPositionTurkey(dateStr = '2026-07-15', timeStr = '11:30', region = null) {
  const loc = REGION_COORDS[region] || TURKEY_CENTER;
  const dm = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(dateStr || ''));
  const tm = /^(\d{1,2}):(\d{2})$/.exec(String(timeStr || ''));
  const yr = dm ? +dm[1] : 2026, mo = dm ? clamp(+dm[2], 1, 12) : 7, dy = dm ? clamp(+dm[3], 1, 31) : 15;
  const hh = tm ? clamp(+tm[1], 0, 23) : 11, mm = tm ? clamp(+tm[2], 0, 59) : 30;
  const doy = Math.floor((Date.UTC(yr, mo - 1, dy) - Date.UTC(yr, 0, 0)) / 86400000);
  const hr = hh + mm / 60;
  const g = (2 * Math.PI / 365) * (doy - 1 + (hr - 12) / 24);
  const eqTime = 229.18 * (0.000075 + 0.001868 * Math.cos(g) - 0.032077 * Math.sin(g) - 0.014615 * Math.cos(2 * g) - 0.040849 * Math.sin(2 * g));
  const decl = 0.006918 - 0.399912 * Math.cos(g) + 0.070257 * Math.sin(g) - 0.006758 * Math.cos(2 * g) + 0.000907 * Math.sin(2 * g) - 0.002697 * Math.cos(3 * g) + 0.00148 * Math.sin(3 * g);
  const tst = hr * 60 + eqTime + 4 * loc.lon - 180; // Türkiye sabit UTC+3 (180 dk)
  const ha = ((tst / 4) - 180) * Math.PI / 180;
  const lat = loc.lat * Math.PI / 180;
  const sinEl = clamp(Math.sin(lat) * Math.sin(decl) + Math.cos(lat) * Math.cos(decl) * Math.cos(ha), -1, 1);
  const elRad = Math.asin(sinEl);
  const rawElev = elRad * 180 / Math.PI;
  const cosEl = Math.max(1e-5, Math.cos(elRad));
  const sinAz = (-Math.cos(decl) * Math.sin(ha)) / cosEl;
  const cosAz = (Math.sin(decl) - Math.sin(lat) * sinEl) / (Math.cos(lat) * cosEl);
  const az = ((Math.atan2(sinAz, cosAz) * 180 / Math.PI) % 360 + 360) % 360;
  return {
    elev: Math.round(clamp(rawElev, 8, 85)),
    rawElev: +rawElev.toFixed(1),
    az: Math.round(az) % 360,
    night: rawElev < 3,
    place: loc.label,
  };
}

/**
 * Haritayı kare koruyarak kırpar ya da genişletir.
 * size: yeni kenar uzunluğu (MIN_SIZE..MAX_SIZE), offsetX/offsetZ: yeni merkezin eski haritadaki konumu (m).
 * Dışarı taşan kenarlar en yakın kıyı/derinlik değerinden yumuşakça uzatılır; nesneler, tekne, kıyı girişi ve rota yeni merkeze kaydırılır.
 */
export function resizeMap(m, { size, offsetX = 0, offsetZ = 0 } = {}) {
  const oldSize = m.size, oldHalf = oldSize / 2;
  const newSize = clamp(Math.round(size || oldSize), MIN_SIZE, MAX_SIZE);
  const newRes = autoRes(newSize);
  const newHalf = newSize / 2, newCell = newSize / (newRes - 1);
  const ox = Number.isFinite(offsetX) ? offsetX : 0;
  const oz = Number.isFinite(offsetZ) ? offsetZ : 0;
  const n = newRes * newRes;
  const heights = new Float32Array(n), rock = new Float32Array(n), seagrass = new Float32Array(n), sand = new Uint8Array(n);
  for (let j = 0; j < newRes; j++) for (let i = 0; i < newRes; i++) {
    const x = -newHalf + i * newCell + ox, z = -newHalf + j * newCell + oz;
    const k = j * newRes + i;
    heights[k] = sampleArr(m, m.heights, x, z);
    sand[k] = m.sand ? m.sand[nearestCell(m, x, z)] : 0;
    rock[k] = sampleArr(m, m.rock, x, z);
    const out = Math.hypot(Math.max(0, Math.abs(x) - oldHalf), Math.max(0, Math.abs(z) - oldHalf));
    seagrass[k] = out > 0 ? sampleArr(m, m.seagrass, x, z) * Math.max(0, 1 - out / 12) : sampleArr(m, m.seagrass, x, z);
  }
  const lim = newHalf - 1;
  const prevObjs = m.objects.length;
  m.objects = m.objects
    .map((o) => ({ ...o, x: Math.round((o.x - ox) * 100) / 100, z: Math.round((o.z - oz) * 100) / 100 }))
    .filter((o) => Math.abs(o.x) <= lim && Math.abs(o.z) <= lim);
  const removedObjects = prevObjs - m.objects.length;
  m.boat.x = Math.round(clamp(m.boat.x - ox, -lim, lim) * 10) / 10;
  m.boat.z = Math.round(clamp(m.boat.z - oz, -lim, lim) * 10) / 10;
  for (const e of [m.entry, m.drop]) if (e) {
    e.x = Math.round(clamp(e.x - ox, -lim, lim) * 10) / 10;
    e.z = Math.round(clamp(e.z - oz, -lim, lim) * 10) / 10;
  }
  let removedWaypoints = 0;
  if (m.route?.pts?.length) {
    const prevW = m.route.pts.length;
    const pts = m.route.pts
      .map((p) => ({ ...p, x: Math.round((p.x - ox) * 10) / 10, z: Math.round((p.z - oz) * 10) / 10 }))
      .filter((p) => Math.abs(p.x) <= newHalf && Math.abs(p.z) <= newHalf);
    removedWaypoints = prevW - pts.length;
    m.route = pts.length >= 2 ? { ...m.route, pts } : null;
  }
  m.size = newSize; m.res = newRes;
  m.heights = heights; m.rock = rock; m.seagrass = seagrass; m.sand = sand;
  // Kırpma/kaydırmada zemin detay gürültüsünün (heightFn) yerinde kalması için ofseti koru
  m.terrain = { detail: 1, rockTone: 'default', sandTone: 'default', ...(m.terrain || {}) };
  m.terrain.noiseOx = +((m.terrain.noiseOx || 0) + ox).toFixed(2);
  m.terrain.noiseOz = +((m.terrain.noiseOz || 0) + oz).toFixed(2);
  return { oldSize, newSize, offsetX: ox, offsetZ: oz, removedObjects, removedWaypoints };
}
export const regionLabel = (r) => REGIONS[r] || (r === 'calisma' ? 'Çalışmalarım' : 'Diğer');
// Resmî harita: bölge setinin sabit parçası; üzerine kaydetmek ana şifre ister. Değilse "Çalışmalarım"da durur.
export const isOfficial = (m) => !!m?.official;
const cleanRegion = (r) => (typeof r === 'string' && ID_RE.test(r) ? r : null);
export const TEMPLATES = { flat: 'Düz kumluk', slope: 'Eğimli kıyı', reef: 'Resif ve kumluk', island: 'Ada ve sığlık' };

// ------------------------------------------------------------------ yardımcılar
export const cellSize = (m) => m.size / (m.res - 1);
export const ID_RE = /^[a-z0-9][a-z0-9_-]{0,63}$/;
export function slugify(s) {
  const tr = { ç: 'c', ğ: 'g', ı: 'i', ö: 'o', ş: 's', ü: 'u', â: 'a', î: 'i', û: 'u' };
  const out = String(s).toLocaleLowerCase('tr').replace(/[çğıöşüâîû]/g, (c) => tr[c]).replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 64);
  return out || 'harita';
}

function autoRes(size) { return clamp(Math.round(size / 1.25) + 1, 65, 321); }

export function sampleArr(m, arr, x, z) {
  const half = m.size / 2, c = cellSize(m), n = m.res;
  const fx = clamp((x + half) / c, 0, n - 1.0001), fz = clamp((z + half) / c, 0, n - 1.0001);
  const i = Math.floor(fx), j = Math.floor(fz), u = fx - i, v = fz - j;
  const a = arr[j * n + i], b = arr[j * n + i + 1], d = arr[(j + 1) * n + i], e = arr[(j + 1) * n + i + 1];
  return lerp(lerp(a, b, u), lerp(d, e, u), v);
}
export const baseHeight = (m, x, z) => sampleArr(m, m.heights, x, z);
export const layerAt = (m, layer, x, z) => sampleArr(m, m[layer], x, z);
/** (x, z) noktasına en yakın ızgara hücresinin indeksi */
export function nearestCell(m, x, z) {
  const half = m.size / 2, c = cellSize(m), n = m.res;
  const i = clamp(Math.round((x + half) / c), 0, n - 1), j = clamp(Math.round((z + half) / c), 0, n - 1);
  return j * n + i;
}
/** Hücrenin kum türü kimliği (white | default | dark | volcanic); 0 değeri haritanın varsayılan kumudur */
export const sandIdOf = (m, v) => (v ? SAND_IDS[v - 1] : null) || (SAND_COLORS[m.terrain?.sandTone] ? m.terrain.sandTone : 'default');
export const sandAt = (m, x, z) => sandIdOf(m, m.sand ? m.sand[nearestCell(m, x, z)] : 0);
/** Kum rengi (0..1 RGB): dört komşu hücrenin rengi çift doğrusal karışır (türler arası yumuşak geçiş) */
export function sandColorAt(m, x, z) {
  const half = m.size / 2, c = cellSize(m), n = m.res;
  const def = SAND_COLORS[sandIdOf(m, 0)];
  if (!m.sand) return def.slice();
  const fx = clamp((x + half) / c, 0, n - 1.0001), fz = clamp((z + half) / c, 0, n - 1.0001);
  const i = Math.floor(fx), j = Math.floor(fz), u = fx - i, v = fz - j;
  const col = (k) => { const t = m.sand[k]; return t ? SAND_COLORS[SAND_IDS[t - 1]] || def : def; };
  const a = col(j * n + i), b = col(j * n + i + 1), d = col((j + 1) * n + i), e = col((j + 1) * n + i + 1);
  return [0, 1, 2].map((q) => lerp(lerp(a[q], b[q], u), lerp(d[q], e[q], u), v));
}

/** Oyunda kullanılan yükseklik: ızgara + doğal ayrıntı (kum dalgacıkları, kaya pürüzü) */
export function heightFn(m) {
  const nz = new Noise2D(m.seed || 1);
  const amp = m.terrain?.detail ?? 1;
  const nox = m.terrain?.noiseOx || 0, noz = m.terrain?.noiseOz || 0;
  return (x, z) => {
    const h = baseHeight(m, x, z);
    if (!amp) return h;
    const r = layerAt(m, 'rock', x, z);
    const sx = x + nox, sz = z + noz;
    let d = nz.fbm(sx * 0.09, sz * 0.09, 3) * 0.35;
    d += r * (nz.ridge(sx * 0.22, sz * 0.22, 3) - 0.55) * 1.2;
    d += (1 - r) * Math.sin(sx * 1.1 + sz * 0.35 + nz.noise(sx * 0.05, sz * 0.05) * 3) * 0.06;
    return h + d * amp;
  };
}

// ------------------------------------------------------------------ kaya üst yüzeyi
// Kaya, iri kaya, plaka ve kaya duvarı içi dolu sayılır (js/maps/rocks.js): "yüzey" = max(zemin, kaya tepesi).
// Zemin düzenleme araçları (düzleştir, rampa, izobat) baseHeight ile çalışmayı sürdürür; derinlik OKUYAN yerler
// (ölçüm/profil, rota derinliği, brifing, editör imleci, oyun) yüzeyi kullanır.
const SOLID_CACHE = new WeakMap();
function solidSig(m) {
  let h = m.objects.length * 7 + (m.seed || 0) + (m.terrain?.detail ?? 1) * 13 + (m.terrain?.noiseOx || 0) + (m.terrain?.noiseOz || 0) * 3;
  const followsSlope = m.terrain?.rocksFollowSlope === true;
  if (followsSlope) h += 91;
  const ground = (x, z) => baseHeight(m, x, z);
  for (const o of m.objects) {
    if (!SOLID_TYPES.has(o.t)) continue;
    h += o.x * 31.7 + o.z * 17.3 + o.s * 7.1 + o.r * 3.3 + ground(o.x, o.z) * 5.9 + (o.lift || 0) * 11.9;
    if (followsSlope) {
      const [dx, dz] = stoneSlope(o, ground);
      h += dx * (o.x + 277) + dz * (o.z + 379);
    }
  }
  return h;
}
/** Harita için önbellekli kaya dizini (nesneler ya da zemin değişince yeniden kurulur) */
export function solidIndex(m) {
  const sig = solidSig(m);
  let c = SOLID_CACHE.get(m);
  if (!c || c.sig !== sig || c.objects !== m.objects) {
    const slopeH = m.terrain?.rocksFollowSlope === true ? (x, z) => baseHeight(m, x, z) : undefined;
    c = { sig, objects: m.objects, ...buildSolidIndex(m.objects, m.seed, heightFn(m), slopeH) };
    SOLID_CACHE.set(m, c);
  }
  return c;
}
/** Yüzey yüksekliği fonksiyonu (aynı haritada çok sorgu için): (x, z) → max(oyun zemini, kaya tepesi) */
export function surfaceFn(m) {
  const H = heightFn(m), S = solidIndex(m);
  return (x, z) => Math.max(H(x, z), S.topAt(x, z));
}
/** Tek nokta yüzey yüksekliği: kaya varsa tepesi, yoksa ızgara zemini (baseHeight ile aynı ölçek) */
export function surfaceHeight(m, x, z) {
  return Math.max(baseHeight(m, x, z), solidIndex(m).topAt(x, z));
}
/** Çok noktalı okuma için: dizini bir kez çözüp (x, z) → max(baseHeight, kaya tepesi) döndürür */
export function surfaceSampler(m) {
  const S = solidIndex(m);
  return (x, z) => Math.max(baseHeight(m, x, z), S.topAt(x, z));
}
/** Noktadaki kaya tepesi (yoksa −Infinity) */
export const solidTopAt = (m, x, z) => solidIndex(m).topAt(x, z);

export function slopeDeg(m, x, z) {
  const e = cellSize(m);
  const gx = (baseHeight(m, x + e, z) - baseHeight(m, x - e, z)) / (2 * e);
  const gz = (baseHeight(m, x, z + e) - baseHeight(m, x, z - e)) / (2 * e);
  return Math.atan(Math.hypot(gx, gz)) * 180 / Math.PI;
}

/** region: undefined (tümü) | {circle:{x,z,r}} | {rect:{x0,z0,x1,z1}} | {polygon:[[x,z],...]} */
export function inRegion(region, x, z) {
  if (!region) return true;
  if (region.circle) { const c = region.circle; return (x - c.x) ** 2 + (z - c.z) ** 2 <= c.r * c.r; }
  if (region.rect) { const r = region.rect; return x >= Math.min(r.x0, r.x1) && x <= Math.max(r.x0, r.x1) && z >= Math.min(r.z0, r.z1) && z <= Math.max(r.z0, r.z1); }
  if (region.polygon) {
    const p = region.polygon; let inside = false;
    for (let a = 0, b = p.length - 1; a < p.length; b = a++) {
      const [xa, za] = p[a], [xb, zb] = p[b];
      if ((za > z) !== (zb > z) && x < ((xb - xa) * (z - za)) / (zb - za) + xa) inside = !inside;
    }
    return inside;
  }
  return true;
}
// Bölgenin dış sınırına yumuşak geçiş (0..1), feather metre
function regionWeight(region, x, z, feather) {
  if (!region || !feather) return inRegion(region, x, z) ? 1 : 0;
  if (region.circle) { const c = region.circle; const d = Math.hypot(x - c.x, z - c.z); return smoothstep(c.r, c.r - feather, d); }
  if (!inRegion(region, x, z)) return 0;
  // Çokgen / dikdörtgen: kenara olan mesafeye göre içeri doğru yumuşak geçiş
  let pts;
  if (region.rect) { const r = region.rect; pts = [[r.x0, r.z0], [r.x1, r.z0], [r.x1, r.z1], [r.x0, r.z1]]; } else pts = region.polygon;
  let dmin = Infinity;
  for (let a = 0, b = pts.length - 1; a < pts.length; b = a++) {
    const [x1, z1] = pts[b], [x2, z2] = pts[a];
    const dx = x2 - x1, dz = z2 - z1, L2 = dx * dx + dz * dz || 1;
    const t = clamp(((x - x1) * dx + (z - z1) * dz) / L2, 0, 1);
    dmin = Math.min(dmin, Math.hypot(x - (x1 + t * dx), z - (z1 + t * dz)));
  }
  return smoothstep(0, feather, dmin);
}

/** Normalize (0..1, görüntü uzayı: u sağ/doğu, v aşağı/güney) → dünya metresi */
export const fromNorm = (m, u, v) => [(u - 0.5) * m.size, (v - 0.5) * m.size];

// ------------------------------------------------------------------ oluşturma
export function createMap({ id, name, size = 200, res, depth = 14, template = 'flat', seed, description = '', kind = 'Özel', populate = true, region = null, official = false } = {}) {
  size = clamp(Math.round(size), MIN_SIZE, MAX_SIZE);
  res = res ? clamp(Math.round(res), 33, 321) : autoRes(size);
  const n = res, half = size / 2, c = size / (n - 1);
  const m = {
    format: FORMAT, version: VERSION, id: id || slugify(name || 'harita'), name: name || 'Yeni harita', kind, description, region: cleanRegion(region), official: !!official,
    size, res, seed: seed ?? Math.floor(Math.random() * 1e6), terrain: { detail: 1, rockTone: 'default', sandTone: 'default' },
    heights: new Float32Array(n * n), rock: new Float32Array(n * n), seagrass: new Float32Array(n * n), sand: new Uint8Array(n * n),
    objects: [], water: structuredClone(WATER_DEFAULTS), boat: { x: 0, z: -size * 0.12, yaw: 0.4 }, entry: null, drop: null, life: { fish: 1, ecosystem: 'auto', biolum: 1 }, route: null,
    updated: new Date().toISOString(),
  };
  const nz = new Noise2D(m.seed);
  for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) {
    const x = -half + i * c, z = -half + j * c, k = j * n + i;
    const t = (z + half) / size; // kuzey 0 → güney 1
    let h = -depth, r = 0;
    if (template === 'slope') h = lerp(-2.5, -depth * 2, smoothstep(0, 1, t)) + nz.fbm(x * 0.02, z * 0.02, 3) * 2;
    else if (template === 'reef') {
      const zz = z + nz.fbm(x * 0.02, z * 0.02, 3) * 14;
      const plateau = -Math.max(3, depth * 0.4) + nz.fbm(x * 0.08, z * 0.08, 3) * 1.4;
      const sand = -depth * 1.6 + nz.fbm(x * 0.01 + 5, z * 0.01, 3) * 1.5;
      const s = smoothstep(-size * 0.08, size * 0.12, zz);
      h = lerp(plateau, sand, s);
      r = 1 - smoothstep(size * 0.06, size * 0.16, zz);
    } else if (template === 'island') {
      const d = Math.hypot(x, z) / half + nz.fbm(x * 0.03, z * 0.03, 3) * 0.15;
      h = lerp(1.5, -depth * 1.8, smoothstep(0.12, 0.95, d));
      r = smoothstep(0.55, 0.2, d) * 0.9;
    } else h = -depth + nz.fbm(x * 0.015, z * 0.015, 3) * 1.2;
    m.heights[k] = h; m.rock[k] = r;
  }
  // Şablona göre başlangıç canlılığı (editörde silinebilir)
  if (populate) {
    const sd = m.seed;
    if (template === 'reef') { scatter(m, { type: 'coral_mix', density: 3.5, on: 'rock', seed: sd + 1 }); paintRule(m, 'seagrass', { minDepth: 4, maxDepth: 30, noise: 0.7, value: 0.9, seed: 2 }); }
    if (template === 'island') { scatter(m, { type: 'med_mix', density: 3, on: 'rock', seed: sd + 1 }); }
    if (template === 'slope' || template === 'island') paintRule(m, 'seagrass', { minDepth: 4, maxDepth: 22, noise: 0.9, value: 0.85, seed: 3 });
    // Kayalık alanda çayır olmaz
    for (let k = 0; k < m.seagrass.length; k++) m.seagrass[k] *= 1 - Math.min(1, m.rock[k] * 1.6);
    if (template !== 'flat') scatter(m, { type: 'rock', density: 0.15, on: 'sand', seed: sd + 2 });
  }
  return m;
}

// ------------------------------------------------------------------ fırçalar
/**
 * op: raise | lower | smooth | flatten | noise | paint
 * strength: raise/lower metre; smooth/flatten/paint 0..1 karışım; noise metre genlik
 * Dönüş: değişen ızgara kutusu [i0, j0, i1, j1] ya da null
 */
export function brush(m, { op, x, z, radius, strength = 0.5, target = 0, layer = 'rock', value = 1, falloff = 0.5, seed = 0 }) {
  const n = m.res, c = cellSize(m), half = m.size / 2;
  const i0 = Math.max(0, Math.floor((x - radius + half) / c)), i1 = Math.min(n - 1, Math.ceil((x + radius + half) / c));
  const j0 = Math.max(0, Math.floor((z - radius + half) / c)), j1 = Math.min(n - 1, Math.ceil((z + radius + half) / c));
  if (i0 > i1 || j0 > j1) return null;
  if (op === 'sand') return sandBrush(m, { x, z, radius, strength, value, falloff, seed });
  const arr = op === 'paint' ? m[layer] : m.heights;
  const src = op === 'smooth' ? arr.slice() : null;
  // Yumuşatma çekirdeği fırçayla büyür: büyük fırça geniş tepeleri de düzleyebilsin (3×3 … 9×9)
  const kr = op === 'smooth' ? clamp(Math.round((radius / c) * 0.18), 1, 4) : 1;
  const nz = op === 'noise' ? new Noise2D(m.seed + 17 + seed) : null;
  for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) {
    const px = -half + i * c, pz = -half + j * c;
    const d = Math.hypot(px - x, pz - z) / radius;
    if (d > 1) continue;
    const w = smoothstep(1, Math.min(0.999, 1 - falloff), d);
    const k = j * n + i;
    if (op === 'raise') arr[k] += strength * w;
    else if (op === 'lower') arr[k] -= strength * w;
    else if (op === 'flatten') arr[k] = lerp(arr[k], target, clamp(strength, 0, 1) * w);
    else if (op === 'paint') arr[k] = clamp(lerp(arr[k], value, clamp(strength, 0, 1) * w), 0, 1);
    else if (op === 'noise') arr[k] += nz.fbm(px * 0.12, pz * 0.12, 3) * strength * w;
    else if (op === 'smooth') {
      let s = 0, cnt = 0;
      for (let b = -kr; b <= kr; b++) for (let a = -kr; a <= kr; a++) {
        const ii = i + a, jj = j + b;
        if (ii < 0 || jj < 0 || ii >= n || jj >= n) continue;
        s += src[jj * n + ii]; cnt++;
      }
      arr[k] = lerp(arr[k], s / cnt, clamp(strength, 0, 1) * w);
    }
    if (op !== 'paint') arr[k] = clamp(arr[k], -400, 25);
  }
  return [i0, j0, i1, j1];
}

/**
 * Kum türü fırçası (op 'sand'): value 0 (varsayılana dön) | 1..4 (SAND_IDS). Kategorik katman, kenarlar titreşimli
 * (her vuruşta hücre w·strength olasılıkla boyanır): üst üste vuruşla dolar, renk karışımıyla yumuşak geçiş verir.
 */
function sandBrush(m, { x, z, radius, strength = 0.5, value = 0, falloff = 0.5, seed = 0 }) {
  if (!m.sand) m.sand = new Uint8Array(m.res * m.res);
  const n = m.res, c = cellSize(m), half = m.size / 2;
  const i0 = Math.max(0, Math.floor((x - radius + half) / c)), i1 = Math.min(n - 1, Math.ceil((x + radius + half) / c));
  const j0 = Math.max(0, Math.floor((z - radius + half) / c)), j1 = Math.min(n - 1, Math.ceil((z + radius + half) / c));
  if (i0 > i1 || j0 > j1) return null;
  const v = clamp(Math.round(value), 0, SAND_IDS.length), rnd = mulberry32(((m.seed || 1) * 977 + seed * 131 + Math.round(x * 7) * 31 + Math.round(z * 7)) >>> 0);
  for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) {
    const d = Math.hypot(-half + i * c - x, -half + j * c - z) / radius;
    if (d > 1) continue;
    const w = smoothstep(1, Math.min(0.999, 1 - falloff), d) * clamp(strength, 0, 1);
    if (rnd() < w) m.sand[j * n + i] = v;
  }
  return [i0, j0, i1, j1];
}

/**
 * Bölgeye kum türü boyar (MCP paint_sand). type: SAND_IDS ya da 'map' (varsayılana dön). minDepth/maxDepth: derinlik bandı.
 * noise 0..1: kenarı doğal, düzensiz yapar. Dönüş: boyanan hücre sayısı.
 */
export function paintSand(m, { type = 'default', region, minDepth = -Infinity, maxDepth = Infinity, noise = 0.3, feather = 2, seed = 5 } = {}) {
  const v = type === 'map' ? 0 : SAND_IDS.indexOf(type) + 1;
  if (type !== 'map' && v === 0) throw new Error(`Bilinmeyen kum türü: ${type} (${SAND_IDS.join(', ')}, map)`);
  if (!m.sand) m.sand = new Uint8Array(m.res * m.res);
  const n = m.res, c = cellSize(m), half = m.size / 2;
  const nz = new Noise2D((m.seed || 1) + seed * 53);
  let count = 0;
  for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) {
    const x = -half + i * c, z = -half + j * c, k = j * n + i;
    let w = regionWeight(region, x, z, feather);
    if (w <= 0) continue;
    const depth = -m.heights[k];
    if (depth < minDepth || depth > maxDepth) continue;
    if (noise > 0) w = clamp(w + nz.fbm(x * 0.09, z * 0.09, 3) * noise * 1.4, 0, 1);
    if (w < 0.5) continue;
    m.sand[k] = v; count++;
  }
  return count;
}

/**
 * İki nokta arasında düzgün eğim (şev, rampa, duvar eteği). h0/h1 yükseklik (derinlik negatif).
 * width: yarı genişlik (m), falloff: kenar yumuşaklığı 0..1, strength: karışım 0..1
 */
export function ramp(m, { x0, z0, h0, x1, z1, h1, width, falloff = 0.5, strength = 1 }) {
  const n = m.res, c = cellSize(m), half = m.size / 2;
  const i0 = Math.max(0, Math.floor((Math.min(x0, x1) - width + half) / c)), i1 = Math.min(n - 1, Math.ceil((Math.max(x0, x1) + width + half) / c));
  const j0 = Math.max(0, Math.floor((Math.min(z0, z1) - width + half) / c)), j1 = Math.min(n - 1, Math.ceil((Math.max(z0, z1) + width + half) / c));
  if (i0 > i1 || j0 > j1) return null;
  const dx = x1 - x0, dz = z1 - z0, L2 = dx * dx + dz * dz || 1;
  for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) {
    const px = -half + i * c, pz = -half + j * c;
    const t = clamp(((px - x0) * dx + (pz - z0) * dz) / L2, 0, 1);
    const d = Math.hypot(px - (x0 + dx * t), pz - (z0 + dz * t)) / width;
    if (d > 1) continue;
    const w = smoothstep(1, Math.min(0.999, 1 - falloff), d) * clamp(strength, 0, 1);
    const k = j * n + i;
    m.heights[k] = clamp(lerp(m.heights[k], lerp(h0, h1, t), w), -400, 25);
  }
  return [i0, j0, i1, j1];
}

/**
 * Kırık çizgiyi Catmull-Rom eğrisiyle yumuşatıp yaklaşık `spacing` metre aralıkla yeniden örnekler.
 * points: [[x,z],...]; closed: ilk ve son nokta birleşir. Dönüş: [[x,z],...]
 */
export function smoothPolyline(points, closed = false, spacing = 1) {
  const P = points.filter((p, k) => k === 0 || Math.hypot(p[0] - points[k - 1][0], p[1] - points[k - 1][1]) > 1e-3);
  if (P.length < 2) return P.map((p) => [p[0], p[1]]);
  const n = P.length, get = (k) => (closed ? P[((k % n) + n) % n] : P[clamp(k, 0, n - 1)]);
  const dense = [];
  const segs = closed ? n : n - 1;
  for (let s = 0; s < segs; s++) {
    const p0 = get(s - 1), p1 = get(s), p2 = get(s + 1), p3 = get(s + 2);
    const L = Math.hypot(p2[0] - p1[0], p2[1] - p1[1]), steps = Math.max(2, Math.ceil(L / Math.max(0.2, spacing * 0.5)));
    for (let k = 0; k < steps; k++) {
      const t = k / steps, t2 = t * t, t3 = t2 * t;
      const f = (a, b, c, d) => 0.5 * (2 * b + (-a + c) * t + (2 * a - 5 * b + 4 * c - d) * t2 + (-a + 3 * b - 3 * c + d) * t3);
      dense.push([f(p0[0], p1[0], p2[0], p3[0]), f(p0[1], p1[1], p2[1], p3[1])]);
    }
  }
  dense.push(closed ? [P[0][0], P[0][1]] : [P[n - 1][0], P[n - 1][1]]);
  // Yay uzunluğuna göre eşit aralıklı örnekleme
  const out = [dense[0]];
  let acc = 0;
  for (let k = 1; k < dense.length; k++) {
    const a = dense[k - 1], b = dense[k], L = Math.hypot(b[0] - a[0], b[1] - a[1]);
    let u = 0;
    while (acc + (L - u) >= spacing) { u += spacing - acc; acc = 0; const t = u / L; out.push([lerp(a[0], b[0], t), lerp(a[1], b[1], t)]); }
    acc += L - u;
  }
  const last = dense[dense.length - 1], lo = out[out.length - 1];
  if (Math.hypot(last[0] - lo[0], last[1] - lo[1]) > spacing * 0.3) out.push(last);
  return out;
}

/**
 * Zemini derinlik iğnelerinden ve eş derinlik çizgilerinden geçecek şekilde büker (tek seferlik).
 * Mevcut biçim korunur: her noktadaki derinlik farkı hesaplanır, fark alanı ters uzaklık ağırlığıyla yayılır.
 * anchors: [{ points: [[x,z],...], depth, closed? }] — tek nokta = iğne, çok nokta = eş derinlik çizgisi.
 * radius: tek başına kalan iğnenin/çizginin etki yarıçapı (m). Birden çok iğne varsa her biri en az komşusuna
 * kadar etki eder, böylece aradaki zemin iki derinlik arasında akışır. falloff: kenar yumuşaklığı 0..1.
 * Dönüş: değişen ızgara kutusu [i0,j0,i1,j1] ya da null
 */
export function bendTerrain(m, { anchors = [], radius = 25, falloff = 0.6, maxReach = 150 } = {}) {
  const n = m.res, c = cellSize(m), half = m.size / 2;
  const sp = Math.max(c, 1.5);
  const S = [];
  anchors.forEach((a, f) => {
    const pts = a.points.length > 1 ? smoothPolyline(a.points, !!a.closed, sp) : a.points;
    for (const [x, z] of pts) S.push({ x, z, f, dh: -a.depth - baseHeight(m, x, z), R: radius, p: 0 });
  });
  if (!S.length) return null;
  const multi = anchors.length > 1;
  for (const s of S) {
    let nn = Infinity;
    if (multi) for (const o of S) if (o.f !== s.f) nn = Math.min(nn, Math.hypot(o.x - s.x, o.z - s.z));
    s.R = Math.max(radius, Number.isFinite(nn) ? Math.min(nn * 1.6, maxReach) : 0);
    s.p = s.R * (multi && Number.isFinite(nn) ? Math.max(1 - falloff, 0.35) : 1 - falloff);
  }
  let x0 = Infinity, x1 = -Infinity, z0 = Infinity, z1 = -Infinity;
  for (const s of S) { x0 = Math.min(x0, s.x - s.R); x1 = Math.max(x1, s.x + s.R); z0 = Math.min(z0, s.z - s.R); z1 = Math.max(z1, s.z + s.R); }
  const i0 = Math.max(0, Math.floor((x0 + half) / c)), i1 = Math.min(n - 1, Math.ceil((x1 + half) / c));
  const j0 = Math.max(0, Math.floor((z0 + half) / c)), j1 = Math.min(n - 1, Math.ceil((z1 + half) / c));
  if (i0 > i1 || j0 > j1) return null;
  const eps = (c * 0.5) ** 2;
  for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) {
    const px = -half + i * c, pz = -half + j * c;
    let W = 0, D = 0, E = 0;
    for (const s of S) {
      const dx = px - s.x, dz = pz - s.z, d2 = dx * dx + dz * dz;
      if (d2 >= s.R * s.R) continue;
      const d = Math.sqrt(d2), e = 1 - smoothstep(s.p, s.R, d);
      if (e <= 0) continue;
      const w = e / (d2 + eps);
      W += w; D += w * s.dh; if (e > E) E = e;
    }
    if (W > 0) { const k = j * n + i; m.heights[k] = clamp(m.heights[k] + E * D / W, -400, 25); }
  }
  return [i0, j0, i1, j1];
}

/** Sırt/kanal enine kesiti: t = merkezden uzaklık / yarı genişlik (0..1) → 0..1 yükseklik payı */
export const CARVE_PROFILES = {
  u: (t) => 1 - smoothstep(0.35, 1, t),
  v: (t) => (1 - t) * (1 - t * 0.15),
  wall: (t) => 1 - smoothstep(0.78, 1, t),
};
/**
 * Bir çizgi boyunca sırt yükseltir ya da kanal oyar; mevcut eğimi korur (ekleyerek/çıkararak çalışır).
 * points: [[x,z],...], width: toplam genişlik (m), height: sırt yüksekliği / kanal derinliği (m),
 * mode: 'ridge' | 'channel', profile: 'u' | 'v' | 'wall'. Dönüş: değişen ızgara kutusu
 */
export function carveLine(m, { points, closed = false, width = 8, height = 3, mode = 'channel', profile = 'u', strength = 1 } = {}) {
  if (!points || points.length < 2) return null;
  const n = m.res, c = cellSize(m), half = m.size / 2, hw = Math.max(0.5, width / 2);
  const L = smoothPolyline(points, closed, Math.max(0.5, c * 0.6));
  const prof = CARVE_PROFILES[profile] || CARVE_PROFILES.u, sign = mode === 'ridge' ? 1 : -1;
  let x0 = Infinity, x1 = -Infinity, z0 = Infinity, z1 = -Infinity;
  for (const [x, z] of L) { x0 = Math.min(x0, x - hw); x1 = Math.max(x1, x + hw); z0 = Math.min(z0, z - hw); z1 = Math.max(z1, z + hw); }
  const i0 = Math.max(0, Math.floor((x0 + half) / c)), i1 = Math.min(n - 1, Math.ceil((x1 + half) / c));
  const j0 = Math.max(0, Math.floor((z0 + half) / c)), j1 = Math.min(n - 1, Math.ceil((z1 + half) / c));
  if (i0 > i1 || j0 > j1) return null;
  for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) {
    const px = -half + i * c, pz = -half + j * c;
    let dmin = Infinity;
    for (let k = 0; k < L.length - 1; k++) {
      const [ax, az] = L[k], [bx, bz] = L[k + 1];
      if (Math.min(ax, bx) - hw > px || Math.max(ax, bx) + hw < px || Math.min(az, bz) - hw > pz || Math.max(az, bz) + hw < pz) continue;
      const dx = bx - ax, dz = bz - az, l2 = dx * dx + dz * dz || 1;
      const t = clamp(((px - ax) * dx + (pz - az) * dz) / l2, 0, 1);
      dmin = Math.min(dmin, Math.hypot(px - ax - dx * t, pz - az - dz * t));
    }
    if (dmin >= hw) continue;
    const k = j * n + i;
    m.heights[k] = clamp(m.heights[k] + sign * height * prof(dmin / hw) * clamp(strength, 0, 1), -400, 25);
  }
  return [i0, j0, i1, j1];
}

/**
 * Bölgedeki zemini bir derinliğe getirir. mode: 'raise' yalnız yükseltir (taban; kayaları alçaltmaz),
 * 'lower' yalnız alçaltır (tavan; tümsekleri kırpar), 'set' her ikisi. feather: kenarda içeri doğru geçiş (m),
 * noise: hedef derinliğe eklenen doğal pürüz (m). Dönüş: değişen hücre sayısı.
 */
export function levelTerrain(m, { region, depth, mode = 'raise', feather = 3, noise = 0, strength = 1, seed = 5 } = {}) {
  const n = m.res, c = cellSize(m), half = m.size / 2, nz = new Noise2D((m.seed || 1) + seed * 13);
  let count = 0;
  for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) {
    const x = -half + i * c, z = -half + j * c;
    const w = regionWeight(region, x, z, feather) * clamp(strength, 0, 1);
    if (w <= 0) continue;
    const k = j * n + i, h0 = m.heights[k];
    const tgt = -depth + (noise ? nz.fbm(x * 0.09, z * 0.09, 3) * noise * 2 : 0);
    let h = lerp(h0, tgt, w);
    if (mode === 'raise') h = Math.max(h0, h); else if (mode === 'lower') h = Math.min(h0, h);
    if (h !== h0) { m.heights[k] = clamp(h, -400, 25); count++; }
  }
  return count;
}

// Nokta → polyline en yakın mesafe ve dışa doğru birim vektör
function nearestOnPolyline(pts, x, z) {
  let best = { d: Infinity, nx: 1, nz: 0 };
  for (let a = 0; a + 1 < pts.length; a++) {
    const [x1, z1] = pts[a], [x2, z2] = pts[a + 1];
    const dx = x2 - x1, dz = z2 - z1, L2 = dx * dx + dz * dz || 1;
    const t = clamp(((x - x1) * dx + (z - z1) * dz) / L2, 0, 1);
    const px = x1 + t * dx, pz = z1 + t * dz, d = Math.hypot(x - px, z - pz);
    if (d < best.d) best = d > 1e-6 ? { d, nx: (x - px) / d, nz: (z - pz) / d } : { d, nx: -dz / Math.sqrt(L2), nz: dx / Math.sqrt(L2) };
  }
  return best;
}

/** Bir iri kayanın (boulder) ölçek başına zeminden yaklaşık yüksekliği */
export const BOULDER_RISE = 0.5;

/**
 * Kaya kümesi / banko (resif): her kaya için zemin tümseği + üstünde iri kaya(lar); kümenin altı floor_depth'e
 * yükseltilir (kayalar arası sığ geçitler), keep_clear çizgisi boyunca kayalar itilerek geçit açık tutulur.
 * rocks: [{ x, z, length, width, rotation_deg (uzun eksenin pusula yönü), top_depth }]
 * Dönüş: { rocks, boulders, moved, floorCells, tops: [{x,z,top}] }
 */
export function rockCluster(m, { rocks = [], floorDepth, pad = 4, feather = 4, keepClear, paintRock = true, seed = 9 } = {}) {
  const rnd = mulberry32((m.seed || 1) + seed * 101);
  const R = rocks.map((r) => {
    const length = Math.max(1.5, r.length ?? r.size ?? 4), width = Math.max(1.2, Math.min(length, r.width ?? length * 0.7));
    return { x: r.x, z: r.z, length, width, rot: ((r.rotation_deg ?? rnd() * 180) * Math.PI) / 180, top: r.top_depth ?? r.top };
  });
  // 1) Geçidi aç: kaya kenarı çizgiye clear/2 + 0.8 m'den yakınsa dışarı it
  let moved = 0;
  if (keepClear?.points?.length >= 2) {
    const line = smoothPolyline(keepClear.points, false, 1), cw = (keepClear.width ?? 3) / 2;
    for (const r of R) for (let it = 0; it < 8; it++) {
      const q = nearestOnPolyline(line, r.x, r.z), need = cw + r.width / 2 + 0.8;
      if (q.d >= need) break;
      r.x += q.nx * (need - q.d + 0.1); r.z += q.nz * (need - q.d + 0.1);
      if (it === 0) moved++;
    }
  }
  // Kaya elipsine normalize mesafe (1 = kenar). Uzun eksen pusula yönünde: (sin, -cos) → (x, z)
  const ell = (r, x, z, grow = 0) => {
    const ux = Math.sin(r.rot), uz = -Math.cos(r.rot), dx = x - r.x, dz = z - r.z;
    const a = dx * ux + dz * uz, b = -dx * uz + dz * ux;
    return Math.hypot(a / (r.length / 2 + grow), b / (r.width / 2 + grow));
  };
  const n = m.res, c = cellSize(m), half = m.size / 2, nz = new Noise2D((m.seed || 1) + seed * 7);
  // 2) Taban: kayaların pad kadar şişirilmiş birleşimi, feather ile dışa doğru sönümlenir
  let floorCells = 0;
  if (Number.isFinite(floorDepth) && R.length) {
    for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) {
      const x = -half + i * c, z = -half + j * c;
      let dmin = Infinity;
      for (const r of R) {
        const e = ell(r, x, z), rr = Math.min(r.length, r.width) / 2;
        dmin = Math.min(dmin, (e - 1) * rr);       // ~ kenardan metre
        if (dmin <= 0) break;
      }
      const w = 1 - smoothstep(pad, pad + feather, dmin);
      if (w <= 0) continue;
      const k = j * n + i, tgt = -floorDepth + nz.fbm(x * 0.15, z * 0.15, 3) * 0.6;
      const h = lerp(m.heights[k], tgt, w);
      if (h > m.heights[k]) { m.heights[k] = h; floorCells++; }
    }
  }
  // 3) Kaya tümsekleri + iri kayalar
  let boulders = 0;
  const tops = [];
  for (const r of R) {
    const nB = Math.max(1, Math.round(r.length / Math.max(r.width, 2.5)));
    const sc = clamp(r.width / 1.35, 1.2, 6);
    const ground = sampleArr(m, m.heights, r.x, r.z);
    const top = Number.isFinite(r.top) ? -r.top : ground + sc * BOULDER_RISE + 1;
    const bumpTop = Math.min(top - sc * BOULDER_RISE, 25);
    const ext = Math.max(r.length, r.width) / 2 + 1;
    const i0 = Math.max(0, Math.floor((r.x - ext + half) / c)), i1 = Math.min(n - 1, Math.ceil((r.x + ext + half) / c));
    const j0 = Math.max(0, Math.floor((r.z - ext + half) / c)), j1 = Math.min(n - 1, Math.ceil((r.z + ext + half) / c));
    if (bumpTop > ground) for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) {
      const x = -half + i * c, z = -half + j * c, e = ell(r, x, z);
      if (e >= 1) continue;
      const k = j * n + i, w = smoothstep(1, 0.35, e);
      m.heights[k] = Math.max(m.heights[k], lerp(m.heights[k], bumpTop, w));
    }
    const ux = Math.sin(r.rot), uz = -Math.cos(r.rot);
    for (let b = 0; b < nB; b++) {
      const o = (b - (nB - 1) / 2) * (r.length / nB);
      const rotY = Math.PI / 2 - r.rot + (rnd() - 0.5) * 0.4;   // nesnenin yerel x ekseni kayanın uzun ekseni
      if (addObject(m, 'boulder', r.x + ux * o, r.z + uz * o, rotY, sc * (0.92 + rnd() * 0.16))) boulders++;
    }
    tops.push({ x: +r.x.toFixed(1), z: +r.z.toFixed(1), top: +(-top).toFixed(1) });
  }
  // 4) Kaya zemini boya
  if (paintRock && R.length) {
    const arr = m.rock;
    for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) {
      const x = -half + i * c, z = -half + j * c;
      let dmin = Infinity;
      for (const r of R) { dmin = Math.min(dmin, (ell(r, x, z) - 1) * Math.min(r.length, r.width) / 2); if (dmin <= 0) break; }
      const w = 1 - smoothstep(pad * 0.6, pad + feather * 0.6, dmin);
      if (w > 0) arr[j * n + i] = Math.max(arr[j * n + i], clamp(w * (0.75 + nz.fbm(x * 0.2, z * 0.2, 2) * 0.5), 0, 1));
    }
  }
  return { rocks: R.length, boulders, moved, floorCells, tops };
}

/** İki nokta arası zemin kesiti (kaya tepeleri dahil): [{ s (m), x, z, depth }] */
export function profile(m, x0, z0, x1, z1, samples = 96) {
  const L = Math.hypot(x1 - x0, z1 - z0), out = [], SH = surfaceSampler(m);
  for (let k = 0; k <= samples; k++) {
    const t = k / samples, x = lerp(x0, x1, t), z = lerp(z0, z1, t);
    out.push({ s: L * t, x, z, depth: -SH(x, z) });
  }
  return out;
}

/**
 * Çizim için kesiti yumuşatır: kaya tepeleri kesitte dik, tırtıklı sıçramalar yapar; mesafeye göre Gauss ortalaması
 * (sigma = radius / 2 m) bunları zemin akışına yayar. Yeni dizi döner (s, x, z korunur). Ölçülen değerler (en derin
 * nokta, uç derinlikleri) ham kesitten okunmalı; bu yalnızca eğriyi çizmek içindir.
 */
export function smoothProfile(prof, radius = 4) {
  if (!prof?.length || radius <= 0) return prof ? prof.slice() : [];
  const sig = radius / 2, inv = 1 / (2 * sig * sig);
  let lo = 0;
  return prof.map((p, k) => {
    while (prof[lo].s < p.s - radius) lo++;
    let sw = 0, sd = 0;
    for (let i = lo; i < prof.length && prof[i].s <= p.s + radius; i++) {
      const d = prof[i].s - p.s, w = Math.exp(-d * d * inv);
      sw += w; sd += prof[i].depth * w;
    }
    return { ...p, depth: sw > 0 ? sd / sw : p.depth };
  });
}

/** Tüm haritayı birkaç geçişte yumuşat (stairs/raster izlerini siler) */
export function smoothAll(m, passes = 1, arr = m.heights) {
  const n = m.res;
  for (let p = 0; p < passes; p++) {
    const src = arr.slice();
    for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) {
      let s = 0, cnt = 0;
      for (let b = -1; b <= 1; b++) for (let a = -1; a <= 1; a++) {
        const ii = i + a, jj = j + b;
        if (ii < 0 || jj < 0 || ii >= n || jj >= n) continue;
        s += src[jj * n + ii]; cnt++;
      }
      arr[j * n + i] = s / cnt;
    }
  }
}

// ------------------------------------------------------------------ izobat (eş derinlik) eğrilerinden zemin
/**
 * contours: [{ depth, points: [[x,z],...], closed? }]  (depth pozitif metre; kara için negatif)
 * spots: [[x, z, depth], ...]
 * Eğri hücreleri sabitlenir, aradaki hücreler Laplace denklemiyle (harmonik) doldurulur:
 * eğriler arasında düzgün, doğrusal benzeri bir eğim oluşur.
 */
export function applyContours(m, { contours = [], spots = [], smooth = 2, region } = {}) {
  const n = m.res, c = cellSize(m), half = m.size / 2;
  const acc = new Float64Array(n * n), cnt = new Uint16Array(n * n);
  const stamp = (x, z, h) => {
    const i = Math.round((x + half) / c), j = Math.round((z + half) / c);
    if (i < 0 || j < 0 || i >= n || j >= n) return;
    acc[j * n + i] += h; cnt[j * n + i]++;
  };
  let nFixed = 0;
  for (const ct of contours) {
    const pts = ct.points.slice();
    if (pts.length < 2) { if (pts.length === 1) stamp(pts[0][0], pts[0][1], -ct.depth); continue; }
    if (ct.closed) pts.push(pts[0]);
    for (let s = 0; s < pts.length - 1; s++) {
      const [xa, za] = pts[s], [xb, zb] = pts[s + 1];
      const L = Math.hypot(xb - xa, zb - za), steps = Math.max(1, Math.ceil(L / (c * 0.4)));
      for (let k = 0; k <= steps; k++) stamp(lerp(xa, xb, k / steps), lerp(za, zb, k / steps), -ct.depth);
    }
  }
  // Nokta derinlikleri küçük bir disk olarak işlenir (tek hücre koni izi bırakır)
  for (const [x, z, d] of spots) {
    const rr = Math.max(c * 1.5, 2.5);
    for (let a = -rr; a <= rr; a += c * 0.5) for (let b = -rr; b <= rr; b += c * 0.5) if (a * a + b * b <= rr * rr) stamp(x + a, z + b, -d);
  }
  const fixed = new Uint8Array(n * n), val = new Float32Array(n * n);
  for (let k = 0; k < n * n; k++) if (cnt[k]) { fixed[k] = 1; val[k] = acc[k] / cnt[k]; nFixed++; }
  if (!nFixed) throw new Error('En az bir eş derinlik eğrisi ya da nokta derinliği gerekli.');
  // Başlangıç: en yakın sabit hücrenin değeri (çok kaynaklı BFS)
  const q = new Int32Array(n * n); let qh = 0, qt = 0;
  const seen = new Uint8Array(n * n);
  for (let k = 0; k < n * n; k++) if (fixed[k]) { q[qt++] = k; seen[k] = 1; }
  while (qh < qt) {
    const k = q[qh++], i = k % n, j = (k / n) | 0;
    for (const [a, b] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
      const ii = i + a, jj = j + b;
      if (ii < 0 || jj < 0 || ii >= n || jj >= n) continue;
      const kk = jj * n + ii;
      if (!seen[kk]) { seen[kk] = 1; val[kk] = val[k]; q[qt++] = kk; }
    }
  }
  // SOR ile Laplace çözümü (kenarlarda Neumann)
  const iters = Math.min(1500, n * 4), w = 1.9;
  for (let it = 0; it < iters; it++) {
    let maxd = 0;
    for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) {
      const k = j * n + i;
      if (fixed[k]) continue;
      let s = 0, cc = 0;
      if (i > 0) { s += val[k - 1]; cc++; }
      if (i < n - 1) { s += val[k + 1]; cc++; }
      if (j > 0) { s += val[k - n]; cc++; }
      if (j < n - 1) { s += val[k + n]; cc++; }
      const d = s / cc - val[k];
      val[k] += w * d;
      if (Math.abs(d) > maxd) maxd = Math.abs(d);
    }
    if (maxd < 0.002) break;
  }
  if (smooth) smoothAll(m, smooth, val);
  for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) {
    const k = j * n + i;
    if (region && !inRegion(region, -half + i * c, -half + j * c)) continue;
    m.heights[k] = clamp(val[k], -400, 25);
  }
  return { fixedCells: nFixed };
}

/** Gri tonlu bir yükseklik görüntüsünden (0..1) zemin. Görüntü tüm haritaya (kuzey yukarı) yayılır. */
export function applyGrayImage(m, { gray, width, height, minDepth, maxDepth, brightIsShallow = true, smooth = 1 }) {
  const n = m.res;
  for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) {
    const fx = (i / (n - 1)) * (width - 1), fy = (j / (n - 1)) * (height - 1);
    const x0 = Math.floor(fx), y0 = Math.floor(fy), x1 = Math.min(width - 1, x0 + 1), y1 = Math.min(height - 1, y0 + 1);
    const u = fx - x0, v = fy - y0;
    const g = lerp(lerp(gray[y0 * width + x0], gray[y0 * width + x1], u), lerp(gray[y1 * width + x0], gray[y1 * width + x1], u), v);
    const t = brightIsShallow ? 1 - g : g;
    m.heights[j * n + i] = -lerp(minDepth, maxDepth, t);
  }
  if (smooth) smoothAll(m, smooth);
}

// ------------------------------------------------------------------ kurala göre boyama
/**
 * layer: rock | seagrass. value 0..1. Kurallar: region, minDepth, maxDepth, minSlope, maxSlope (derece),
 * noise (0..1 düzensiz kenar/benek), mode: 'set' | 'max' | 'min'
 */
export function paintRule(m, layer, { value = 1, region, minDepth = -Infinity, maxDepth = Infinity, minSlope = 0, maxSlope = 90, noise = 0, feather = 2, mode = 'set', seed = 3 } = {}) {
  if (!LAYERS.includes(layer)) throw new Error(`Bilinmeyen katman: ${layer}`);
  const n = m.res, c = cellSize(m), half = m.size / 2, arr = m[layer];
  const nz = new Noise2D((m.seed || 1) + seed * 31);
  let count = 0;
  for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) {
    const x = -half + i * c, z = -half + j * c, k = j * n + i;
    let w = regionWeight(region, x, z, feather);
    if (w <= 0) continue;
    const depth = -m.heights[k];
    const fd = Math.min(feather, 2);
    if (Number.isFinite(minDepth)) w *= smoothstep(minDepth - fd, minDepth + fd * 0.25, depth);
    if (Number.isFinite(maxDepth)) w *= smoothstep(maxDepth + fd, maxDepth - fd * 0.25, depth);
    if (minSlope > 0 || maxSlope < 90) {
      const s = slopeDeg(m, x, z);
      w *= smoothstep(minSlope - 3, minSlope + 1, s) * smoothstep(maxSlope + 3, maxSlope - 1, s);
    }
    if (noise > 0) w *= clamp(1 - noise + (nz.fbm(x * 0.08, z * 0.08, 3) + 0.5) * noise * 1.6, 0, 1);
    if (w <= 0.001) continue;
    const tv = lerp(arr[k], value, clamp(w, 0, 1));
    arr[k] = mode === 'max' ? Math.max(arr[k], tv) : mode === 'min' ? Math.min(arr[k], tv) : tv;
    count++;
  }
  return count;
}

// ------------------------------------------------------------------ nesneler
export function setObjectTilt(o, pitch, roll) {
  const angle = (v) => Number.isFinite(v) ? Math.round(clamp(v, -Math.PI / 2, Math.PI / 2) * 1000) / 1000 : 0;
  if (OBJECTS[o.t].tilt) {
    o.pitch = angle(pitch);
    o.roll = angle(roll);
  } else {
    delete o.pitch;
    delete o.roll;
  }
  return o;
}

/** Dikey konum (m): 0 = zemine/kayaya oturur, pozitif havaya kaldırır, negatif gömer */
export const LIFT_MIN = -5, LIFT_MAX = 30;
export function setObjectLift(o, lift) {
  const v = Number.isFinite(lift) ? Math.round(clamp(lift, LIFT_MIN, LIFT_MAX) * 100) / 100 : 0;
  if (v) o.lift = v; else delete o.lift;
  return o;
}

export function addObject(m, t, x, z, rot, s, { pitch, roll, lift } = {}) {
  if (!OBJECTS[t]) throw new Error(`Bilinmeyen nesne türü: ${t}. Geçerli: ${Object.keys(OBJECTS).join(', ')}`);
  const half = m.size / 2 - 1;
  if (Math.abs(x) > half || Math.abs(z) > half) return false;
  const o = { t, x: Math.round(x * 100) / 100, z: Math.round(z * 100) / 100, r: Math.round((rot ?? 0) * 1000) / 1000, s: Math.round((s ?? 1) * 100) / 100 };
  m.objects.push(setObjectLift(setObjectTilt(o, pitch, roll), lift));
  return true;
}

/**
 * type: OBJECTS anahtarı ya da MIXES anahtarı (karışık). count veya density (100 m² başına).
 * on: any | rock | sand | seagrass. clump 0..1 kümelenme. spacing: en yakın komşu mesafesi (m).
 */
export const MIXES = {
  coral_mix: [['branching', 4], ['table', 1.5], ['brain', 2], ['soft', 2.5], ['fan', 1.2], ['sponge', 0.6], ['rock', 0.6]],
  reef_mix: [['branching', 3], ['brain', 2], ['soft', 2], ['fan', 1], ['rock', 1.5], ['sponge', 0.5], ['algae', 1]],
  med_mix: [['rock', 3], ['algae', 4], ['soft', 1], ['fan', 1], ['sponge', 1], ['kelp', 0.6], ['urchin', 1.5], ['anemone', 0.6]],
  med_life: [['urchin', 4], ['starfish', 1.2], ['anemone', 1.5], ['fanworm', 1.2], ['cucumber', 1.5], ['pinna', 0.6]],
  kas_fauna: [['orfoz', 2.2], ['muren', 1.8], ['aslan', 2.2], ['ahtapot', 1.2], ['iskorpit', 1.2], ['vatoz', 0.7]],
  bodrum_fauna: [['orfoz', 2.0], ['muren', 1.8], ['ahtapot', 1.8], ['iskorpit', 1.6], ['aslan', 1.2], ['vatoz', 0.9]],
  saros_fauna: [['muren', 2.2], ['bocek', 2.2], ['iskorpit', 2.0], ['ahtapot', 1.6], ['orfoz', 1.0], ['vatoz', 0.8]],
  rubble: [['rock', 4], ['slab', 1.5], ['boulder', 0.4], ['urchin', 1]],
};
export function scatter(m, { type, count, density, region, minDepth = -Infinity, maxDepth = Infinity, on = 'any', minSlope = 0, maxSlope = 90, scale, clump = 0.4, spacing = 0, seed } = {}) {
  const mix = MIXES[type];
  if (!mix && !OBJECTS[type]) throw new Error(`Bilinmeyen nesne türü: ${type}`);
  const rnd = mulberry32(seed ?? Math.floor(Math.random() * 1e9));
  const nz = new Noise2D(Math.floor(rnd() * 1e6));
  const half = m.size / 2 - 2;
  // bölge sınırları
  let bx0 = -half, bx1 = half, bz0 = -half, bz1 = half;
  if (region?.circle) { const c = region.circle; bx0 = c.x - c.r; bx1 = c.x + c.r; bz0 = c.z - c.r; bz1 = c.z + c.r; }
  else if (region?.rect) { const r = region.rect; bx0 = Math.min(r.x0, r.x1); bx1 = Math.max(r.x0, r.x1); bz0 = Math.min(r.z0, r.z1); bz1 = Math.max(r.z0, r.z1); }
  else if (region?.polygon) { const xs = region.polygon.map((p) => p[0]), zs = region.polygon.map((p) => p[1]); bx0 = Math.min(...xs); bx1 = Math.max(...xs); bz0 = Math.min(...zs); bz1 = Math.max(...zs); }
  bx0 = Math.max(bx0, -half); bx1 = Math.min(bx1, half); bz0 = Math.max(bz0, -half); bz1 = Math.min(bz1, half);
  if (bx0 >= bx1 || bz0 >= bz1) return 0;
  const accept = (x, z) => {
    if (!inRegion(region, x, z)) return false;
    const depth = -baseHeight(m, x, z);
    if (depth < minDepth || depth > maxDepth) return false;
    if (!Number.isFinite(minDepth) && depth < 0.6) return false;   // varsayılan: karaya ve su çizgisine koyma
    if (on === 'rock' && layerAt(m, 'rock', x, z) < 0.45) return false;
    if (on === 'sand' && (layerAt(m, 'rock', x, z) > 0.35 || layerAt(m, 'seagrass', x, z) > 0.4)) return false;
    if (on === 'seagrass' && layerAt(m, 'seagrass', x, z) < 0.4) return false;
    if (minSlope > 0 || maxSlope < 90) { const s = slopeDeg(m, x, z); if (s < minSlope || s > maxSlope) return false; }
    return true;
  };
  if (!count) {
    // uygun alanı örnekleyerek tahmin et
    let ok = 0; const N = 400;
    for (let k = 0; k < N; k++) if (accept(lerp(bx0, bx1, rnd()), lerp(bz0, bz1, rnd()))) ok++;
    const area = (bx1 - bx0) * (bz1 - bz0) * (ok / N);
    count = Math.round(area / 100 * (density ?? 4));
  }
  count = Math.min(count, 20000);
  const grid = spacing > 0 ? new Map() : null;
  const gkey = (x, z) => `${Math.floor(x / spacing)},${Math.floor(z / spacing)}`;
  const tooClose = (x, z) => {
    if (!grid) return false;
    const gi = Math.floor(x / spacing), gj = Math.floor(z / spacing);
    for (let a = -1; a <= 1; a++) for (let b = -1; b <= 1; b++) {
      for (const [px, pz] of grid.get(`${gi + a},${gj + b}`) || []) if ((px - x) ** 2 + (pz - z) ** 2 < spacing * spacing) return true;
    }
    return false;
  };
  const pick = () => {
    if (!mix) return type;
    let t = 0; for (const [, w] of mix) t += w;
    let r = rnd() * t; for (const [k, w] of mix) { r -= w; if (r <= 0) return k; }
    return mix[0][0];
  };
  let placed = 0, tries = 0;
  while (placed < count && tries++ < count * 30 + 200) {
    const x = lerp(bx0, bx1, rnd()), z = lerp(bz0, bz1, rnd());
    if (clump > 0 && nz.fbm(x * 0.06, z * 0.06, 2) + 0.5 < rnd() * clump * 1.6) continue;
    if (!accept(x, z) || tooClose(x, z)) continue;
    const t = pick();
    const [s0, s1] = scale || OBJECTS[t].scale;
    if (addObject(m, t, x, z, rnd() * Math.PI * 2, lerp(s0, s1, rnd() ** 1.4))) {
      placed++;
      if (grid) { const k = gkey(x, z); if (!grid.has(k)) grid.set(k, []); grid.get(k).push([x, z]); }
    }
  }
  return placed;
}

/**
 * Bir çizgi boyunca nesne dizer (amfora sırası, kaya hattı, resif kenarı).
 * points: [[x,z],...]; type: OBJECTS ya da MIXES anahtarı; spacing: aralık (m); jitter: yana/ileri sapma (m);
 * align: nesneler çizgi yönüne döner; scale: [min,max] (verilmezse türün varsayılanı). Dönüş: yerleştirilen adet
 */
export function placeAlongLine(m, { points, type, spacing = 2, jitter = 0, align = true, scale, closed = false, seed } = {}) {
  const mix = MIXES[type];
  if (!mix && !OBJECTS[type]) throw new Error(`Bilinmeyen nesne türü: ${type}`);
  if (!points || points.length < 2) throw new Error('En az iki nokta gerekli.');
  const rnd = mulberry32(seed ?? Math.floor(Math.random() * 1e9));
  let tot = 0; if (mix) for (const [, w] of mix) tot += w;
  const pick = () => { if (!mix) return type; let r = rnd() * tot; for (const [k, w] of mix) { r -= w; if (r <= 0) return k; } return mix[0][0]; };
  const L = smoothPolyline(points, closed, Math.max(0.3, spacing));
  let n = 0;
  L.forEach(([x, z], k) => {
    if (closed && k === L.length - 1 && L.length > 2) return;
    const a = L[Math.max(0, k - 1)], b = L[Math.min(L.length - 1, k + 1)];
    const dx = b[0] - a[0], dz = b[1] - a[1], len = Math.hypot(dx, dz) || 1;
    const t = pick(), [s0, s1] = scale || OBJECTS[t].scale;
    const off = (rnd() - 0.5) * 2 * jitter, fwd = (rnd() - 0.5) * jitter;
    const px = x - dz / len * off + dx / len * fwd, pz = z + dx / len * off + dz / len * fwd;
    const rot = align ? Math.atan2(-dz, dx) + (rnd() - 0.5) * 0.2 : rnd() * Math.PI * 2;
    if (addObject(m, t, px, pz, rot, lerp(s0, s1, rnd()))) n++;
  });
  return n;
}

/**
 * Seçilen nesneleri taşır, döndürür ve büyütür. Döndürme/ölçek seçimin ağırlık merkezi (ya da pivot) etrafında.
 * Dönüş: etkilenen nesne sayısı
 */
export function transformObjects(m, { types, region, dx = 0, dz = 0, dy = 0, rotateDeg = 0, scaleMul = 1, pivot } = {}) {
  const list = m.objects.filter((o) => (!types || types.includes(o.t)) && inRegion(region, o.x, o.z));
  if (!list.length) return 0;
  const [px, pz] = pivot || [list.reduce((a, o) => a + o.x, 0) / list.length, list.reduce((a, o) => a + o.z, 0) / list.length];
  const a = (rotateDeg * Math.PI) / 180, c = Math.cos(a), sn = Math.sin(a), half = m.size / 2 - 1;
  for (const o of list) {
    const lx = (o.x - px) * scaleMul, lz = (o.z - pz) * scaleMul;
    // Haritada +z güney; pusulada saat yönü döndürme: (x, z) → (x cos − z sin, x sin + z cos)
    o.x = Math.round(clamp(px + lx * c - lz * sn + dx, -half, half) * 100) / 100;
    o.z = Math.round(clamp(pz + lx * sn + lz * c + dz, -half, half) * 100) / 100;
    o.r = Math.round((o.r - a) * 1000) / 1000;
    o.s = Math.round(clamp(o.s * scaleMul, 0.1, 10) * 100) / 100;
    if (dy) setObjectLift(o, (o.lift || 0) + dy);
  }
  return list.length;
}

export function clearObjects(m, { types, region } = {}) {
  const before = m.objects.length;
  m.objects = m.objects.filter((o) => !((!types || types.includes(o.t)) && inRegion(region, o.x, o.z)));
  return before - m.objects.length;
}

// ------------------------------------------------------------------ su ve site
// Görüş modeli. Bir nesnenin kameraya r metreden kalan kontrastı her kanalda
//   T(r) = exp(−k·r − s·(r/V)²)
// k: su tipinin soğurması (renk, derinlikte kararma). s·(r/V)²: saçılma. İleri saçılan ışık yakında görüntüden
// kopmaz (yalnız bulanıklaştırır), mesafe büyüdükçe görüntüden kopan pay artar; bu yüzden saçılma yakında
// zayıf, uzakta hızla büyür: yakın net kalır, nesne görüş sınırında suyun içinde erir.
// Görüş V tanımı: büyük, koyu bir nesnenin en iyi kanaldaki kontrastı V metrede VIS_CONTRAST'a iner.
export const VIS_CONTRAST = 0.02;
export const opticsTransmit = (k, s, V, r) => k.map((kk) => Math.exp(-kk * r - s * (r / V) ** 2));
export function waterOptics(w) {
  const p = WATER_PRESETS[w.preset] || WATER_PRESETS.mediterranean;
  const V = clamp(w.visibility ?? WATER_DEFAULTS.visibility, 3, 60);
  const kAbs = [p.r, p.g, Math.max(0.02, p.g * p.gB)];
  // s: en berrak kanalın V'deki kontrastını VIS_CONTRAST'a indiren saçılma (soğurma tek başına yetiyorsa 0)
  const s = Math.max(0, Math.log(1 / VIS_CONTRAST) - Math.min(...kAbs) * V);
  // scatter: suyun saçtığı ışık (1/m); saçılma (pus) rengi, ışık huzmesi ve fener konisi parlaklığı için.
  // Görüntüden kopan saçılmanın (s) yalnız bir kısmı ışığı yandan göze yollar; ¼ oranı eski modelin pus
  // parlaklığını korur (15 m'de aynı, berrak suda biraz daha koyu lacivert).
  return { kAbs, visibility: V, scatterQ: s, scatter: Math.max(0.004, 0.25 * s / V) };
}
/**
 * Güneş gölgesi yükseklik haritası (arazinin kendi gölgesi; ada, resif duvarı, sırt).
 * Güneş yönü harita boyunca sabit olduğundan yükseklik alanında gölge sütun başına tek bir eşiğe iner:
 * (x, z) sütununda y ≥ S(x, z) olan nokta güneşi görür, altı gölgededir. Işın noktadan güneşe doğru
 * suda kırılmış yönle (Snell) yüzeye çıkar, oradan havada güneşe gider; bu iki parçalı yol üzerinde arazi
 * ışının üstüne çıkarsa nokta gölgededir. Bir kez (harita yüklenirken) hesaplanır; zemin ışığı ve ışık
 * huzmeleri aynı doku ile gölgelenir, kameradan uzaklık sınırı yoktur.
 * Yalnız taban arazisi (m.heights) gölge yapar; kaya nesnelerinin küçük gölgeleri gölge haritasında kalır.
 * Dönüş: { n, size, h: Float32Array(n·n) } — h[j·n + i], x = −size/2 + i·size/(n−1) noktasının eşiği (m, y yukarı).
 */
export function sunShadowHeights(m, elevDeg, azDeg) {
  const n = m.res, size = m.size, half = size / 2, cell = size / (n - 1), H = m.heights;
  const el = (clamp(elevDeg, 2, 90) * Math.PI) / 180, az = (azDeg * Math.PI) / 180;
  const dx = Math.sin(az), dz = -Math.cos(az);   // yatayda güneşe doğru birim yön (pusula: 0 = kuzey −z)
  const sinT = Math.cos(el) / 1.333, a = sinT / Math.sqrt(1 - sinT * sinT);   // suda: birim yükselişte yatay yol
  const tanE = Math.tan(el);                                                 // havada: birim yatay yolda yükseliş
  let maxH = -Infinity;
  for (let i = 0; i < H.length; i++) if (H[i] > maxH) maxH = H[i];
  const hAt = (x, z) => {
    const fx = (x + half) / cell, fz = (z + half) / cell;
    if (fx < 0 || fz < 0 || fx > n - 1 || fz > n - 1) return -Infinity;   // harita dışı: engel yok
    const i = Math.min(n - 2, Math.floor(fx)), j = Math.min(n - 2, Math.floor(fz)), u = fx - i, v = fz - j;
    const k = j * n + i;
    return (H[k] * (1 - u) + H[k + 1] * u) * (1 - v) + (H[k + n] * (1 - u) + H[k + n + 1] * u) * v;
  };
  const ds = cell * 0.7;
  // (x, y, z) güneşi görüyor mu?
  const lit = (x, z, y) => {
    const uw = Math.max(0, -y) * a;   // yüzeye çıkana kadarki yatay yol
    for (let u = ds; ; u += ds) {
      const ry = u <= uw ? y + u / a : (u - uw) * tanE;
      if (ry > maxH) return true;
      const px = x + dx * u, pz = z + dz * u;
      if (Math.abs(px) > half || Math.abs(pz) > half) return true;
      if (hAt(px, pz) > ry) return false;
    }
  };
  const out = new Float32Array(n * n);
  for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) {
    const x = -half + i * cell, z = -half + j * cell, g = H[j * n + i];
    if (g >= 0) { out[j * n + i] = g; continue; }
    // Güneşe bakan yüzeylerin ızgara arası ara değerde kendini gölgelememesi için zemin eşiği 0,75 m aşağıda
    if (lit(x, z, g + 0.05)) { out[j * n + i] = g - 0.75; continue; }
    if (!lit(x, z, -0.02)) { out[j * n + i] = 0; continue; }
    let lo = g, hi = 0;   // lo gölgede, hi aydınlık; y'de tekdüze (daha yüksek nokta daha yüksek ışın)
    for (let it = 0; it < 12; it++) { const mid = (lo + hi) / 2; if (lit(x, z, mid)) hi = mid; else lo = mid; }
    out[j * n + i] = hi;
  }
  return { n, size, h: out };
}
/** Su altında çizilecek en uzak mesafe: her kanalda kontrast ~%0,4'ün altına indiği yer */
export function opticsFar(k, s, V) {
  let r = 1;
  while (r < 400 && Math.max(...opticsTransmit(k, s, V, r)) > 0.004) r += 0.5;
  return r;
}
export function currentVec(w) {
  const h = ((w.current?.heading ?? 0) * Math.PI) / 180, s = w.current?.speed ?? 0;
  return [Math.sin(h) * s, 0, -Math.cos(h) * s];
}

export function stats(m) {
  let min = Infinity, max = -Infinity, sum = 0, rock = 0, grass = 0, land = 0;
  const N = m.res * m.res;
  for (let k = 0; k < N; k++) {
    const d = -m.heights[k];
    min = Math.min(min, d); max = Math.max(max, d); sum += d;
    if (m.rock[k] > 0.5) rock++;
    if (m.seagrass[k] > 0.4) grass++;
    if (d < 0) land++;
  }
  const objects = {};
  for (const o of m.objects) objects[o.t] = (objects[o.t] || 0) + 1;
  return {
    minDepth: +min.toFixed(1), maxDepth: +max.toFixed(1), meanDepth: +(sum / N).toFixed(1),
    rockPct: Math.round(rock / N * 100), seagrassPct: Math.round(grass / N * 100), landPct: Math.round(land / N * 100),
    objects, objectTotal: m.objects.length,
  };
}

/** Oyunun SITES biçiminde bir dalış noktası tanımı */
export function mapToSite(m) {
  const w = { ...WATER_DEFAULTS, ...m.water };
  const st = stats(m);
  const { kAbs, scatter: sc, scatterQ, visibility: visM } = waterOptics(w);
  const suit = w.temp >= 25 ? '3mm' : w.temp >= 19 ? '5mm' : '7mm';
  return {
    name: m.name, kind: m.kind || 'Özel', blurb: m.description || 'Harita editöründe yapılmış özel dalış noktası.',
    depthRange: `${Math.max(0, Math.round(st.minDepth))} – ${Math.round(st.maxDepth)} m`, visibility: Math.round(w.visibility),
    temp: w.temp, tempDeep: w.tempDeep, thermocline: w.thermocline,
    current: currentVec(w), surge: w.surge, waves: w.waves, kAbs, scatter: sc, scatterQ, visM, sunElev: w.sunElev, sunAz: w.sunAz,
    deepTint: [0.05, 0.3, 0.5], suggestedSuit: suit, fishDensity: m.life?.fish ?? 1, particles: w.particles ?? 1,
    custom: true, mapId: m.id, region: m.official ? (m.region || 'diger') : 'calisma', official: !!m.official, shore: !!m.entry, drop: !m.entry && !!m.drop,
  };
}

/** Katalog ve simülasyon menüsü için hafif dalış noktası özeti (harita JSON'ı indirmeden listeleme) */
export function mapSummary(m) {
  const s = mapToSite(m);
  return {
    name: s.name, kind: s.kind, blurb: s.blurb, depthRange: s.depthRange,
    visibility: s.visibility, temp: s.temp, current: s.current,
    suggestedSuit: s.suggestedSuit, region: s.region, official: s.official,
    shore: s.shore, drop: s.drop, custom: true, mapId: m.id,
  };
}

/** Katalog girdisinden (tam harita yüklenmeden önce) SITES menü özeti oluşturur */
export function catalogEntryToSite(entry) {
  if (entry?.site && typeof entry.site === 'object') {
    return {
      custom: true, mapId: entry.id, current: [0, 0], suggestedSuit: '5mm',
      visibility: WATER_DEFAULTS.visibility, temp: WATER_DEFAULTS.temp, depthRange: '—',
      ...entry.site,
      name: entry.site.name || entry.name || entry.id,
      kind: entry.site.kind || entry.kind || 'Özel',
      region: entry.site.region || (entry.official ? (cleanRegion(entry.region) || 'diger') : 'calisma'),
      official: !!entry.official,
    };
  }
  return {
    name: entry?.name || entry?.id || 'Harita',
    kind: entry?.kind || 'Özel',
    blurb: 'Harita editöründe yapılmış özel dalış noktası.',
    depthRange: '—',
    visibility: WATER_DEFAULTS.visibility,
    temp: WATER_DEFAULTS.temp,
    current: [0, 0],
    suggestedSuit: '5mm',
    custom: true,
    mapId: entry?.id || null,
    region: entry?.official ? (cleanRegion(entry.region) || 'diger') : 'calisma',
    official: !!entry?.official,
    shore: false,
  };
}

// ------------------------------------------------------------------ kodlama
function b64FromBytes(bytes) {
  let s = '';
  for (let i = 0; i < bytes.length; i += 0x8000) s += String.fromCharCode.apply(null, bytes.subarray(i, i + 0x8000));
  return btoa(s);
}
function bytesFromB64(b64) {
  const s = atob(b64); const out = new Uint8Array(s.length);
  for (let i = 0; i < s.length; i++) out[i] = s.charCodeAt(i);
  return out;
}

export function encode(m) {
  const n = m.res * m.res;
  const route = cleanRoute(m.route);
  const h16 = new Int16Array(n), r8 = new Uint8Array(n), g8 = new Uint8Array(n);
  for (let k = 0; k < n; k++) {
    h16[k] = clamp(Math.round(m.heights[k] * 100), -32768, 32767);
    r8[k] = Math.round(clamp(m.rock[k], 0, 1) * 255);
    g8[k] = Math.round(clamp(m.seagrass[k], 0, 1) * 255);
  }
  return {
    format: FORMAT, version: VERSION, id: m.id, name: m.name, kind: m.kind, description: m.description, ...(m.region ? { region: m.region } : {}), ...(m.official ? { official: true } : {}),
    size: m.size, res: m.res, seed: m.seed, terrain: m.terrain, water: m.water, boat: m.boat, life: m.life,
    updated: new Date().toISOString(),
    heights: b64FromBytes(new Uint8Array(h16.buffer)), rock: b64FromBytes(r8), seagrass: b64FromBytes(g8),
    ...(m.sand && m.sand.some((v) => v) ? { sand: b64FromBytes(Uint8Array.from(m.sand)) } : {}),
    objects: m.objects.map((o) => [o.t, o.x, o.z, o.r, o.s, ...(o.lift ? [o.pitch || 0, o.roll || 0, o.lift] : o.pitch || o.roll ? [o.pitch, o.roll] : [])]),
    ...(route ? { route } : {}),
    ...(m.entry ? { entry: m.entry } : {}),
    ...(m.drop && !m.entry ? { drop: m.drop } : {}),
    ...(typeof m.farBoat === 'boolean' ? { farBoat: m.farBoat } : {}),
  };
}

// life: { fish, ecosystem, biolum, species? }. species yoksa canlılar bölge + mevsime göre otomatik seçilir;
// varsa editördeki Canlılar aracının elle listesidir (tür id → seviye/adet, 0–5 tam sayı).
// turtle / invasives eski haritalardan gelen bayraklardır: yalnız otomatik modda okunur, elle listeye geçince silinir.
export function cleanLife(l) {
  const out = { fish: 1, ecosystem: 'auto', biolum: 1, ...(l && typeof l === 'object' ? l : {}) };
  if (out.species && typeof out.species === 'object' && !Array.isArray(out.species)) {
    const sp = {};
    for (const [k, v] of Object.entries(out.species)) {
      const n = Math.round(Number(v));
      if (/^[a-z_]{2,24}$/.test(k) && Number.isFinite(n)) sp[k] = clamp(n, 0, 5);
    }
    out.species = sp;
    delete out.turtle; delete out.invasives;
  } else delete out.species;
  return out;
}

export function decode(j) {
  if (!j || j.format !== FORMAT) throw new Error('Geçersiz harita dosyası (format alanı "derinlik-map" olmalı).');
  if (j.version > VERSION) throw new Error(`Harita sürümü ${j.version} desteklenmiyor.`);
  const n = j.res * j.res;
  const hb = bytesFromB64(j.heights);
  const h16 = new Int16Array(hb.buffer, hb.byteOffset, hb.byteLength / 2);
  if (h16.length !== n) throw new Error('Yükseklik verisi boyutu res² ile uyuşmuyor.');
  const heights = new Float32Array(n);
  for (let k = 0; k < n; k++) heights[k] = h16[k] / 100;
  const toF = (b64) => { const b = b64 ? bytesFromB64(b64) : new Uint8Array(n); const f = new Float32Array(n); for (let k = 0; k < n; k++) f[k] = (b[k] || 0) / 255; return f; };
  return {
    format: FORMAT, version: VERSION, id: j.id, name: j.name || j.id, kind: j.kind || 'Özel', description: j.description || '', region: cleanRegion(j.region), official: !!j.official,
    size: j.size, res: j.res, seed: j.seed ?? 1, terrain: { detail: 1, rockTone: 'default', sandTone: 'default', ...(j.terrain || {}) },
    heights, rock: toF(j.rock), seagrass: toF(j.seagrass),
    sand: (() => { const u = new Uint8Array(n); if (j.sand) { const b = bytesFromB64(j.sand); for (let k = 0; k < n; k++) u[k] = Math.min(b[k] || 0, SAND_IDS.length); } return u; })(),
    objects: (j.objects || []).filter((o) => OBJECTS[o[0]]).map(([t, x, z, r, s, pitch, roll, lift]) => setObjectLift(setObjectTilt({ t, x, z, r, s }, pitch, roll), lift)),
    water: { ...structuredClone(WATER_DEFAULTS), ...(j.water || {}), current: { ...WATER_DEFAULTS.current, ...(j.water?.current || {}) } },
    boat: { x: 0, z: 0, yaw: 0, ...(j.boat || {}) }, life: cleanLife(j.life), updated: j.updated,
    route: cleanRoute(j.route), entry: cleanEntry(j.entry), drop: j.entry ? null : cleanEntry(j.drop), farBoat: typeof j.farBoat === 'boolean' ? j.farBoat : undefined,
  };
}

// ------------------------------------------------------------------ kıyı girişi
// entry: { x, z, heading } — dalış tekne yerine kıyıdan başlar. (x, z) suya girilen nokta (≥ 1 m su),
// heading açık denize bakan pusula yönü (derece). Hazırlık bu noktanın arkasında, karada ayakta yapılır.
export function cleanEntry(e) {
  if (!e || !Number.isFinite(e.x) || !Number.isFinite(e.z)) return null;
  const h = Number.isFinite(e.heading) ? e.heading : 90;
  return { x: Math.round(e.x * 10) / 10, z: Math.round(e.z * 10) / 10, heading: Math.round(((h % 360) + 360) % 360) };
}
// drop: { x, z, heading } — drop-off (bırakma) dalışı: tekne dalgıcı bu noktada bırakır (heading teknenin baş yönü,
// pusula derecesi), dalgıç suya atlayınca tekne motorla m.boat'a (alma noktası) gider ve orada rölantide bekler.
// Kıyı girişiyle birlikte kullanılmaz (entry varsa drop yok sayılır).
/** Pusula baş yönü (derece) → tekne yaw'ı (radyan; m.boat.yaw ile aynı kural: ileri = (cos yaw, −sin yaw)) */
export const headingToYaw = (deg) => (90 - deg) * Math.PI / 180;
export const yawToHeading = (yaw) => Math.round((((90 - yaw * 180 / Math.PI) % 360) + 360) % 360);
/** Haritada drop-off var mı (kıyı girişi yoksa) */
export const dropOf = (m) => (!m.entry && m.drop ? m.drop : null);

/**
 * Teknenin bırakma noktasından alma noktasına gideceği yol: en az minDepth suda kalan, karayı/sığlığı dolanan
 * kaba ızgara A* + görüş hattı kısaltması. Dönüş [{x,z}, ...] (ilk = a, son = b) ya da yol yoksa null.
 */
export function boatPath(m, a, b, minDepth = 2.5) {
  const half = m.size / 2, step = Math.max(2, m.size / 160), n = Math.floor(m.size / step) + 1;
  const deep = (x, z) => Math.abs(x) <= half && Math.abs(z) <= half && -baseHeight(m, x, z) >= minDepth;
  const clear = (p, q) => {
    const d = Math.hypot(q.x - p.x, q.z - p.z), k = Math.max(1, Math.ceil(d / (step * 0.5)));
    for (let i = 0; i <= k; i++) if (!deep(lerp(p.x, q.x, i / k), lerp(p.z, q.z, i / k))) return false;
    return true;
  };
  if (clear(a, b)) return [{ x: a.x, z: a.z }, { x: b.x, z: b.z }];
  const X = (i) => -half + i * step, idx = (x) => clamp(Math.round((x + half) / step), 0, n - 1);
  const ok = new Uint8Array(n * n);
  for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) ok[j * n + i] = deep(X(i), X(j)) ? 1 : 0;
  const s = idx(a.z) * n + idx(a.x), g = idx(b.z) * n + idx(b.x);
  ok[s] = ok[g] = 1;
  const G = new Float32Array(n * n).fill(Infinity), from = new Int32Array(n * n).fill(-1), done = new Uint8Array(n * n);
  const heap = [];   // ikili yığın: [f, düğüm]
  const push = (f, v) => { heap.push([f, v]); let c = heap.length - 1; while (c > 0) { const p = (c - 1) >> 1; if (heap[p][0] <= heap[c][0]) break; [heap[p], heap[c]] = [heap[c], heap[p]]; c = p; } };
  const pop = () => { const top = heap[0], last = heap.pop(); if (heap.length) { heap[0] = last; let c = 0; for (;;) { const l = 2 * c + 1, r = l + 1; let mi = c; if (l < heap.length && heap[l][0] < heap[mi][0]) mi = l; if (r < heap.length && heap[r][0] < heap[mi][0]) mi = r; if (mi === c) break; [heap[mi], heap[c]] = [heap[c], heap[mi]]; c = mi; } } return top; };
  const gi = g % n, gj = Math.floor(g / n), hEst = (v) => Math.hypot(v % n - gi, Math.floor(v / n) - gj);
  G[s] = 0; push(hEst(s), s);
  while (heap.length) {
    const [, v] = pop();
    if (done[v]) continue;
    done[v] = 1;
    if (v === g) break;
    const vi = v % n, vj = Math.floor(v / n);
    for (let dj = -1; dj <= 1; dj++) for (let di = -1; di <= 1; di++) {
      if (!di && !dj) continue;
      const i = vi + di, j = vj + dj;
      if (i < 0 || j < 0 || i >= n || j >= n) continue;
      const w = j * n + i;
      if (!ok[w] || done[w]) continue;
      const c = G[v] + (di && dj ? Math.SQRT2 : 1);
      if (c < G[w]) { G[w] = c; from[w] = v; push(c + hEst(w), w); }
    }
  }
  if (!done[g]) return null;
  const raw = [];
  for (let v = g; v !== -1; v = from[v]) raw.push({ x: X(v % n), z: X(Math.floor(v / n)) });
  raw.reverse();
  raw[0] = { x: a.x, z: a.z }; raw[raw.length - 1] = { x: b.x, z: b.z };
  // Görüş hattı kısaltması: her noktadan doğrudan görülebilen en uzak noktaya atla
  const out = [raw[0]];
  for (let k = 0; k < raw.length - 1;) {
    let far = k + 1;
    for (let q = raw.length - 1; q > k + 1; q--) if (clear(raw[k], raw[q])) { far = q; break; }
    out.push(raw[far]); k = far;
  }
  return out;
}
/** Yol uzunluğu (m) */
export const pathLength = (P) => P.reduce((s, p, k) => (k ? s + Math.hypot(p.x - P[k - 1].x, p.z - P[k - 1].z) : 0), 0);

/** Uzakta demirli süs teknesi görünür mü: açıkça ayarlanmadıysa teknesiz (kıyı girişli) haritada yok */
export const hasFarBoat = (m) => (typeof m.farBoat === 'boolean' ? m.farBoat : !m.entry);
/** Pusula yönü → birim vektör (x doğu, z güney) */
export const headingVec = (deg) => [Math.sin(deg * Math.PI / 180), -Math.cos(deg * Math.PI / 180)];
/**
 * Kıyı girişinde hazırlık (ayakta durma) noktası: girişten geriye, karaya doğru yürüyüp
 * zeminin su yüzünün en az 0.15 m üstüne çıktığı ilk yer. Bulunamazsa null (hazırlık suda yapılır).
 */
export function entryStand(m, e = m.entry) {
  if (!e) return null;
  const [fx, fz] = headingVec(e.heading);
  for (let d = 1; d <= 40; d += 0.5) {
    const x = e.x - fx * d, z = e.z - fz * d, h = baseHeight(m, x, z);
    if (h >= 0.15) { const x2 = x - fx * 1.5, z2 = z - fz * 1.5; return { x: x2, z: z2, h: Math.max(h, baseHeight(m, x2, z2)), dist: d + 1.5 }; }
  }
  return null;
}

// ------------------------------------------------------------------ dalış rotası
// route: { pts: [{ x, z, n? }], loop } — n: not ("büyük kaya", "ipe dön")
export const MAX_ROUTE_POINTS = 60;
export function cleanRoute(r) {
  if (!r || !Array.isArray(r.pts)) return null;
  const pts = r.pts.filter((p) => Number.isFinite(p?.x) && Number.isFinite(p?.z)).slice(0, MAX_ROUTE_POINTS).map((p) => {
    const o = { x: Math.round(p.x * 10) / 10, z: Math.round(p.z * 10) / 10 };
    if (p.n) o.n = String(p.n).slice(0, 60);
    return o;
  });
  return pts.length ? { pts, loop: !!r.loop } : null;
}
/** Pusula yönü (derece, kuzey 0, saat yönü) a → b */
export const bearing = (ax, az, bx, bz) => ((Math.atan2(bx - ax, -(bz - az)) * 180 / Math.PI) % 360 + 360) % 360;
const COMPASS8 = ['K', 'KD', 'D', 'GD', 'G', 'GB', 'B', 'KB'];
export const compassName = (deg) => COMPASS8[Math.round((((deg % 360) + 360) % 360) / 45) % 8];
const routePath = ({ pts, loop }) => loop && pts.length > 1 ? [...pts, pts[0]] : pts;
export const routeDepth = (m, p) => Math.max(0, -surfaceHeight(m, p.x, p.z));   // kaya üstündeki nokta kayanın tepesini okur
/** Rota ayakları: [{ i, a, b, dist, brg, d0, d1 }] — d0/d1 uçlardaki zemin derinliği */
export function routeLegs(m, route = m.route) {
  if (!route?.pts?.length) return [];
  const P = routePath(route);
  const sample = surfaceSampler(m);
  const depths = P.map(({ x, z }) => Math.max(0, -sample(x, z)));
  const out = [];
  for (let k = 1; k < P.length; k++) {
    const a = P[k - 1], b = P[k];
    out.push({ i: k, a, b, dist: Math.hypot(b.x - a.x, b.z - a.z), brg: bearing(a.x, a.z, b.x, b.z), d0: depths[k - 1], d1: depths[k] });
  }
  return out;
}
/**
 * Dalış izini (track: [{x,z,d,t}]) rotayla karşılaştırır. Noktalar sırayla ve radius içinden geçilmeli.
 * Dönüş: { wps: [{ k, ok, min, t }], reached, total, meanDev, maxDev, score (0..100) }
 */
export function routeScore(m, track, { radius = 5, route = m.route } = {}) {
  if (!route?.pts?.length || !track?.length) return null;
  const P = routePath(route);
  const wps = [];
  let cur = 0;
  P.forEach((p, k) => {
    let min = Infinity, at = -1;
    for (let i = cur; i < track.length; i++) {
      const dd = Math.hypot(track[i].x - p.x, track[i].z - p.z);
      if (dd < min) { min = dd; at = i; }
      if (dd <= radius) break;
    }
    const ok = min <= radius;
    if (ok) cur = at;
    wps.push({ k, ok, min, t: at >= 0 ? track[at].t : null });
  });
  // Sapma: su altındaki her iz noktasının rota çizgisine uzaklığı
  let sum = 0, n = 0, maxDev = 0;
  for (const q of track) {
    if (q.d < 1.5) continue;
    let best = Infinity;
    for (let k = 1; k < P.length; k++) {
      const a = P[k - 1], b = P[k], dx = b.x - a.x, dz = b.z - a.z, l2 = dx * dx + dz * dz || 1;
      const t = clamp(((q.x - a.x) * dx + (q.z - a.z) * dz) / l2, 0, 1);
      best = Math.min(best, Math.hypot(q.x - a.x - dx * t, q.z - a.z - dz * t));
    }
    if (P.length === 1) best = Math.hypot(q.x - P[0].x, q.z - P[0].z);
    sum += best; n++; maxDev = Math.max(maxDev, best);
  }
  const meanDev = n ? sum / n : 0, reached = wps.filter((w) => w.ok).length;
  const devScore = clamp(1 - (meanDev - 3) / 17, 0, 1);
  const score = Math.round(100 * (0.6 * reached / wps.length + 0.4 * (n ? devScore : 0)));
  return { wps, reached, total: wps.length, meanDev, maxDev, score };
}

export function cloneMap(m) { return decode(encode(m)); }

/** Kontroller: oynanabilirlik uyarıları */
export function validate(m) {
  const issues = [];
  const st = stats(m);
  if (m.entry) {
    const eh = baseHeight(m, m.entry.x, m.entry.z), half = m.size / 2;
    if (Math.abs(m.entry.x) > half || Math.abs(m.entry.z) > half) issues.push('Kıyı girişi harita dışında.');
    else if (eh > -1) issues.push(`Kıyı girişi ${(-eh).toFixed(1)} m suda; en az 1 m olmalı (biraz açığa al).`);
    else if (!entryStand(m)) issues.push('Kıyı girişinin arkasında (baktığı yönün tersinde, 40 m içinde) kara yok; hazırlık suda yapılacak.');
  } else {
    const bh = baseHeight(m, m.boat.x, m.boat.z);
    if (bh > -2.5) issues.push(`Tekne ${(-bh).toFixed(1)} m derinlikte; en az 2.5 m olmalı (karaya oturur).`);
    const dr = dropOf(m);
    if (dr) {
      const dh = baseHeight(m, dr.x, dr.z), half = m.size / 2;
      if (Math.abs(dr.x) > half || Math.abs(dr.z) > half) issues.push('Bırakma noktası harita dışında.');
      else if (dh > -2.5) issues.push(`Bırakma noktası ${(-dh).toFixed(1)} m suda; tekne için en az 2.5 m olmalı.`);
      else if (bh <= -2.5 && !boatPath(m, dr, m.boat)) issues.push('Tekne bırakma noktasından alma noktasına derin sudan gidemiyor (arada kara ya da sığlık var).');
    }
  }
  if (st.maxDepth < 3) issues.push('Harita çok sığ; dalış için en az 3 m derinlik gerekir.');
  if (st.maxDepth > 60) issues.push(`En derin nokta ${st.maxDepth} m; eğlence dalışı sınırı 40 m.`);
  if (st.objectTotal > 15000) issues.push(`${st.objectTotal} nesne var; performans için 15000 altı önerilir.`);
  if (!m.name) issues.push('Harita adı boş.');
  if (m.water.visibility < 4) issues.push('Görüş 4 m altında; çok karanlık olabilir.');
  return { ok: issues.length === 0, issues, stats: st };
}

// ------------------------------------------------------------------ üstten önizleme (RGBA)
const OBJ_COLORS = {
  rock: [120, 110, 100], boulder: [95, 88, 80], branching: [230, 170, 120], table: [200, 190, 120], brain: [210, 180, 90],
  fan: [235, 70, 90], soft: [245, 120, 170], sponge: [220, 120, 60], algae: [80, 170, 60], kelp: [140, 160, 40], amphora: [200, 110, 60],
  slab: [110, 102, 95], pinna: [170, 130, 90], urchin: [60, 30, 70], starfish: [230, 90, 40], anemone: [150, 200, 110], fanworm: [240, 200, 160],
  cucumber: [90, 60, 40], anchor: [120, 70, 50], column: [235, 230, 215], ribs: [100, 70, 45],
  orfoz: [158, 130, 72], muren: [178, 140, 46], ahtapot: [182, 102, 78], aslan: [225, 76, 58],
  iskorpit: [214, 82, 54], vatoz: [148, 134, 104], bocek: [200, 70, 42], caretta: [132, 118, 66],
  wallrock: [80, 74, 68], arch: [140, 120, 95], tunnel: [60, 52, 48], passage: [74, 66, 58], wreck: [170, 80, 40], pier: [230, 230, 230], mooring: [255, 120, 20], platform: [250, 210, 40], statue: [90, 200, 170],
  dakota_engine: [187, 165, 115], dakota_wing: [176, 155, 109], dakota_tail: [166, 145, 102],
};
export function depthColor(d) {
  if (d < 0) return [196, 186, 140];                       // kara
  const stops = [[0, [150, 235, 225]], [5, [70, 200, 215]], [12, [40, 150, 200]], [20, [30, 105, 175]], [30, [25, 70, 140]], [45, [18, 42, 100]], [80, [10, 22, 60]]];
  for (let k = 1; k < stops.length; k++) {
    if (d <= stops[k][0]) { const t = (d - stops[k - 1][0]) / (stops[k][0] - stops[k - 1][0]); return stops[k - 1][1].map((v, q) => lerp(v, stops[k][1][q], t)); }
  }
  return stops[stops.length - 1][1];
}

export const MAP_CARD_SIZE = 384;
export function mapCardRGBA(m) {
  return previewRGBA(m, { size: MAP_CARD_SIZE, mode: 'depth', contourStep: 2, grid: 50 });
}

export function previewRGBA(m, { size = 512, mode = 'depth', contourStep, grid = 20, objects = true, route = true, boat = true } = {}) {
  const W = size, H = size, data = new Uint8ClampedArray(W * H * 4);
  const step = contourStep || 3;
  const px = m.size / W;
  // Yumuşak eş derinlik çizgileri için 2 geçişli yumuşatılmış derinlik alanı (3B görünümle eşleşir)
  const D = new Float32Array(W * H), DT = new Float32Array(W * H);
  for (let v = 0; v < H; v++) for (let u = 0; u < W; u++) {
    D[v * W + u] = -baseHeight(m, (u + 0.5) * px - m.size / 2, (v + 0.5) * px - m.size / 2);
  }
  for (let pass = 0; pass < 2; pass++) {
    for (let v = 0; v < H; v++) for (let u = 0; u < W; u++) {
      const l = Math.max(0, u - 1), r = Math.min(W - 1, u + 1), t = Math.max(0, v - 1), b = Math.min(H - 1, v + 1);
      DT[v * W + u] = (D[v * W + u] * 4 + D[v * W + l] + D[v * W + r] + D[t * W + u] + D[b * W + u]) * 0.125;
    }
    D.set(DT);
  }
  const dAt = (u, v) => D[clamp(v, 0, H - 1) * W + clamp(u, 0, W - 1)];
  for (let v = 0; v < H; v++) for (let u = 0; u < W; u++) {
    const x = (u + 0.5) * px - m.size / 2, z = (v + 0.5) * px - m.size / 2;
    const d = dAt(u, v);
    let c = depthColor(d);
    // tepe gölgelemesi (kuzeybatı ışığı, yumuşatılmış eğimden)
    const gx = -(dAt(u + 1, v) - dAt(u - 1, v)) / (2 * px), gz = -(dAt(u, v + 1) - dAt(u, v - 1)) / (2 * px);
    const shade = clamp(0.88 + (-gx * 0.7 - gz * 0.7) * 0.8, 0.62, 1.18);
    c = c.map((q) => q * shade);
    const rk = layerAt(m, 'rock', x, z), sg = layerAt(m, 'seagrass', x, z);
    if (mode === 'layers' && d > 0) {
      // kum türü (açık zemin: kaya/çayır olmayan yerde altındaki kumun rengi)
      const sc = sandColorAt(m, x, z), w = 0.55 * (1 - clamp(rk, 0, 1)) * (1 - clamp(sg, 0, 1));
      c = c.map((q, i) => lerp(q, sc[i] * 235 * shade, w));
    }
    if (mode === 'layers' || mode === 'depth') {
      if (rk > 0.05) c = c.map((q, i) => lerp(q, [122, 102, 84][i] * shade, clamp(rk, 0, 1) * (mode === 'layers' ? 0.78 : 0.36)));
      if (sg > 0.05) c = c.map((q, i) => lerp(q, [44, 122, 62][i] * shade, clamp(sg, 0, 1) * (mode === 'layers' ? 0.82 : 0.45)));
    }
    // kenar yumuşatmalı (anti-aliased) akıcı eş derinlik çizgileri
    const f = d / step;
    const dfu = (dAt(u + 1, v) - dAt(u - 1, v)) / (2 * step);
    const dfv = (dAt(u, v + 1) - dAt(u, v - 1)) / (2 * step);
    const grad = Math.hypot(dfu, dfv);
    if (grad > 0.0008) {
      const nearest = Math.round(f);
      const distPx = Math.abs(f - nearest) / grad;
      const major = nearest % 5 === 0;
      const th = major ? 0.78 : 0.48;
      const alpha = (1 - smoothstep(th - 0.35, th + 0.55, distPx)) * smoothstep(0.0008, 0.004, grad);
      if (alpha > 0.004) {
        const deepMix = smoothstep(28, 44, d) * 0.7;
        const lc = [lerp(8, 155, deepMix), lerp(18, 210, deepMix), lerp(30, 240, deepMix)];
        const str = alpha * (major ? 0.62 : 0.34);
        c = c.map((q, i) => lerp(q, lc[i], str));
      }
    }
    // metre ızgarası (ince, sakin)
    if (grid) {
      const gxm = x / grid, gzm = z / grid;
      if (Math.abs(gxm - Math.round(gxm)) * grid < px * 0.5 || Math.abs(gzm - Math.round(gzm)) * grid < px * 0.5) {
        const axis = Math.abs(x) < px * 0.6 || Math.abs(z) < px * 0.6;
        c = c.map((q) => lerp(q, 255, axis ? 0.24 : 0.09));
      }
    }
    const o = (v * W + u) * 4;
    data[o] = c[0]; data[o + 1] = c[1]; data[o + 2] = c[2]; data[o + 3] = 255;
  }
  const dot = (x, z, r, col) => {
    const cu = (x + m.size / 2) / px, cv = (z + m.size / 2) / px;
    for (let v = Math.floor(cv - r); v <= cv + r; v++) for (let u = Math.floor(cu - r); u <= cu + r; u++) {
      if (u < 0 || v < 0 || u >= W || v >= H || (u - cu) ** 2 + (v - cv) ** 2 > r * r) continue;
      const o = (v * W + u) * 4; data[o] = col[0]; data[o + 1] = col[1]; data[o + 2] = col[2];
    }
  };
  if (objects) for (const o of m.objects) dot(o.x, o.z, Math.max(OBJECTS[o.t].fp ? 2 : 1, (OBJECTS[o.t].fp ? OBJECTS[o.t].fp * 0.6 : OBJECTS[o.t].r || 0.3) * o.s / px * 0.9), OBJ_COLORS[o.t] || [255, 255, 255]);
  // rota: turuncu çizgi ve numaralı noktalar
  if (route && m.route?.pts?.length) {
    const R = m.route, Pt = routePath(R), rw = Math.max(0.8, 0.9 / px);
    for (let k = 1; k < Pt.length; k++) {
      const a = Pt[k - 1], b = Pt[k], n = Math.max(1, Math.ceil(Math.hypot(b.x - a.x, b.z - a.z) / (px * 0.7)));
      for (let t = 0; t <= n; t++) if ((t % 6) < 4) dot(lerp(a.x, b.x, t / n), lerp(a.z, b.z, t / n), rw, [255, 157, 61]);
    }
    for (const p of R.pts) { dot(p.x, p.z, Math.max(3, 2.2 / px), [30, 20, 10]); dot(p.x, p.z, Math.max(2.2, 1.6 / px), [255, 157, 61]); }
  }
  // kıyı girişi: sarı nokta + baktığı yöne ok (tekne yerine)
  if (boat && m.entry) {
    const e = m.entry, [ex, ez] = headingVec(e.heading), st = entryStand(m);
    if (st) for (let t = 0; t <= 1; t += 0.05) dot(lerp(st.x, e.x, t), lerp(st.z, e.z, t), Math.max(0.8, 0.7 / px), [255, 230, 90]);
    for (let k = 0; k <= 8; k++) dot(e.x + ex * k, e.z + ez * k, Math.max(1.2, 1.4 / px), [255, 220, 40]);
    dot(e.x, e.z, Math.max(3.2, 2.6 / px), [30, 20, 10]); dot(e.x, e.z, Math.max(2.4, 2 / px), [255, 220, 40]);
    return { width: W, height: H, data, contourStep: step };
  }
  // drop-off: bırakma noktasında soluk tekne + alma noktasına giden kesikli tekne yolu
  const dr = dropOf(m);
  if (boat && dr) {
    const P = boatPath(m, dr, m.boat) || [dr, m.boat], rw = Math.max(0.6, 0.6 / px);
    for (let k = 1; k < P.length; k++) {
      const a = P[k - 1], c = P[k], n = Math.max(1, Math.ceil(Math.hypot(c.x - a.x, c.z - a.z) / (px * 0.7)));
      for (let t = 0; t <= n; t++) if ((t % 8) < 4) dot(lerp(a.x, c.x, t / n), lerp(a.z, c.z, t / n), rw, [235, 240, 245]);
    }
    const y = headingToYaw(dr.heading), gx = Math.cos(y), gz = -Math.sin(y);
    for (let k = -7; k <= 7; k++) dot(dr.x + gx * k, dr.z + gz * k, Math.max(1.5, 2.2 / px), [190, 200, 210]);
    dot(dr.x + gx * 7.5, dr.z + gz * 7.5, Math.max(1.5, 2.4 / px), [230, 40, 40]);
  }
  // tekne: beyaz gövde + kırmızı baş
  const b = m.boat, fx = Math.cos(b.yaw), fz = -Math.sin(b.yaw);
  if (boat) for (let k = -7; k <= 7; k++) dot(b.x + fx * k, b.z + fz * k, Math.max(1.5, 2.2 / px), [255, 255, 255]);
  if (boat) dot(b.x + fx * 7.5, b.z + fz * 7.5, Math.max(1.5, 2.4 / px), [230, 40, 40]);
  return { width: W, height: H, data, contourStep: step };
}
