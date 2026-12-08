// Derinlik — oyun döngüsü, durum makinesi, girdi, kamera, ses, menü ve değerlendirme.
import * as THREE from 'three';
import { SITES, TANKS, GASES, DIVER, CONSERVATISM, recommendedWeight, waveHeight, ambientPressure } from './config.js';
import { Diver } from './physics/diver.js';
import { EAR } from './physics/ears.js';
import { DiveComputer, PC_DEFAULTS } from './computer.js';
import { Deco } from './physics/deco.js';
import { UW, createSky, createSurface, PostFX, setSunShadow } from './render/water.js';
import { buildWorld } from './render/world.js';
import { buildLife, Biolum, createSnow, Bubbles, Silt } from './render/life.js';
import { speciesInfo, canonicalSpecies, mergeCollection, COLLECTION_IDS, expectedSpecies } from './render/species.js';
import { AudioEngine } from './audio.js';
import { Hud } from './hud.js';
import { createMenu } from './ui/menu.js';
import { Wrist, PAGES } from './ui/wrist.js';
import * as MAP from './maps/core.js';
import { createEditor } from './editor/editor.js';
import { openBriefingCardModal } from './editor/briefing-card.js';
import { APP_NAME, MASTER_SHA256 } from './brand.js';
import { isMobile, setViewOrientation, ensureViewOrientation } from './device.js';
import { createTouchControls } from './ui/touch.js';
import { Q, setQuality, qualityPixelRatio, QUALITY_TIERS, QUALITY_LABELS } from './quality.js';
import { storage } from './storage.js';

const $ = (id) => document.getElementById(id);
const escHtml = (t) => String(t ?? '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);

// ---------------------------------------------------------------------------
// Kalıcı ayarlar
const STORE = 'derinlik.v2';
const defaults = {
  cfg: { site: null, suit: '3mm', tank: 'al80', gas: 'air', cons: 'med', weight: 5, night: false, freeDive: false, visibility: null },
  prefs: { sens: 5, invertY: false, volume: 8, hints: true, assist: true, quality: 'high', mquality: 'med', minimap: false },
};
let saved = {};
try { saved = JSON.parse(localStorage.getItem(STORE) || '{}'); } catch { saved = {}; }
// Görüş mesafesi her açılışta haritanın kendi varsayılanından başlar (kullanıcı girişte değiştirebilir)
const cfg = { ...defaults.cfg, ...(saved.cfg || {}), visibility: null };
const prefs = { ...defaults.prefs, ...(saved.prefs || {}) };
const wantedSite = cfg.site;   // haritalar yüklenince geri konur (yoksa ilk resmî harita)
// Dalış bilgisayarı ayarları (eski muhafazakârlık önayarından taşınır)
if (!cfg.pc) {
  const c = CONSERVATISM[cfg.cons] || CONSERVATISM.med;
  cfg.pc = { ...PC_DEFAULTS, gfLo: Math.round(c.gfLo * 100), gfHi: Math.round(c.gfHi * 100), o2: Math.round(GASES[cfg.gas].fO2 * 100) };
} else cfg.pc = { ...PC_DEFAULTS, ...cfg.pc };
const tankO2 = () => Math.round(GASES[cfg.gas].fO2 * 100);
const save = () => { try { localStorage.setItem(STORE, JSON.stringify({ cfg, prefs })); } catch { /* özel pencere */ } };
// Tür koleksiyonu: dalışlarda bakılarak tanınan türler (tarayıcıda kalıcı)
const COLL_STORE = 'derinlik.koleksiyon.v1';
const loadCollection = () => { try { return JSON.parse(localStorage.getItem(COLL_STORE) || '{}') || {}; } catch { return {}; } };
const saveCollection = (c) => { try { localStorage.setItem(COLL_STORE, JSON.stringify(c)); } catch { /* özel pencere */ } };

// ---------------------------------------------------------------------------
// Render temel kurulum
const canvas = $('c');
let renderer;
try {
  renderer = new THREE.WebGLRenderer({ canvas, antialias: false, powerPreference: 'high-performance' });
} catch (e) {
  $('fatal').classList.remove('hidden');
  $('fatal').textContent = 'WebGL2 başlatılamadı. Güncel bir tarayıcı ile (Chrome, Edge, Firefox, Safari 16+) tekrar deneyin.';
  throw e;
}
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFSoftShadowMap;
renderer.toneMapping = THREE.NoToneMapping;

const FAR = 4000;
const camera = new THREE.PerspectiveCamera(70, canvas.clientWidth / canvas.clientHeight, 0.06, FAR);
camera.rotation.order = 'YXZ';
const post = new PostFX(renderer);
const audio = new AudioEngine();
const hud = new Hud();
const wrist = new Wrist(camera);

let scene = null, world = null, life = null, biolum = null, snow = null, bubbles = null, silt = null, surface = null, sky = null, sun = null, hemi = null, torch = null, boatBeacon = null;
let diver = null, comp = null, site = null, siteKey = null;
let state = 'menu';            // menu | boat | dive | debrief | editor
const isDiveState = () => state === 'boat' || state === 'dive' || state === 'debrief';
const isNight = () => isDiveState() && !!cfg.night;
const diveVisibility = () => (isDiveState() && Number.isFinite(cfg.visibility) ? cfg.visibility : (site?.visM || site?.visibility || 15));
let paused = false;
let simTime = 0;
const sunDir = new THREE.Vector3();

// Görüntü kalitesi: masaüstünde prefs.quality, mobilde prefs.mquality (js/quality.js)
const qualityTier = () => (isMobile ? prefs.mquality : prefs.quality);
function pixelRatio() { return qualityPixelRatio(window.devicePixelRatio || 1); }
function applyShadow() {
  if (!sun) return;
  sun.castShadow = Q.shadow > 0 && !isNight();
  if (Q.shadow && sun.shadow.mapSize.x !== Q.shadow) { sun.shadow.mapSize.set(Q.shadow, Q.shadow); sun.shadow.map?.dispose(); sun.shadow.map = null; }
}
function resize() {
  renderer.setPixelRatio(pixelRatio());
  const w = canvas.clientWidth, h = canvas.clientHeight;
  renderer.setSize(w, h, false);
  camera.aspect = w / h;
  camera.updateProjectionMatrix();
  const s = renderer.getDrawingBufferSize(new THREE.Vector2());
  post.setSize(s.x, s.y);
}
window.addEventListener('resize', resize);
window.addEventListener('vieworientation', () => { resize(); requestAnimationFrame(resize); });
resize();

// Mobil kalite: elle seçilir (⋯ › Görüntü kalitesi) ya da kare hızı uzun süre düşükse bir kademe kısılır.
// Piksel oranı ve gölge anında; Posidonia katmanı ve balık sayısı sahne yeniden kurulunca değişir.
function setMobileQuality(tier, auto) {
  if (!QUALITY_TIERS.includes(tier) || tier === prefs.mquality) return;
  prefs.mquality = tier; save();
  fpsWin.t0 = 0; fpsWin.slow = 0;
  applyPrefs();
  if (state === 'editor' && editor.map) editor.rebuildScene();
  if (auto && state !== 'editor') hud.banner('qual' + tier, `Görüntü kalitesi ${({ low: 'Düşük', med: 'Orta' })[tier]} yapıldı`, 'info', 3);
  else if (auto) editor.toast(`Kare hızı düşük: görüntü kalitesi ${({ low: 'Düşük', med: 'Orta' })[tier]} yapıldı · ⋯ menüsünden değişir`);
}
const fpsWin = { t0: 0, n: 0, slow: 0, map: null };
// Mobil boşta: 1,5 sn dokunuş yoksa ve kamera duruyorsa kare hızı yarıya iner (pil ve ısı); dokununca hemen tam hız
let lastInput = 0;
const camWas = new THREE.Matrix4();
for (const ev of ['pointerdown', 'pointermove', 'wheel', 'keydown']) window.addEventListener(ev, () => { lastInput = performance.now(); }, { passive: true, capture: true });
function mobileIdle(now) {
  const moving = !camWas.equals(camera.matrixWorld);
  camWas.copy(camera.matrixWorld);
  if (moving) lastInput = now;
  return now - lastInput > 1500;
}
const shadowFocus = new THREE.Vector3(), shadowLast = new THREE.Vector3(1e9, 0, 0);
let viewFar = 40;        // su altı çizim uzaklığı (applyLighting: görüş modelinden)
let shadowFor = null;    // gölge yükseklik haritasının hesaplandığı dünya
let shadowTick = 0;
function watchFps(now) {
  // Harita açılışı ve sahne kurulumu ilk kareleri yavaşlatır: harita değişince ölçüm baştan
  const fmap = state === 'editor' ? editor.map : siteKey;
  if (document.visibilityState !== 'visible' || fmap !== fpsWin.map) { fpsWin.map = fmap; fpsWin.t0 = 0; fpsWin.slow = 0; return; }
  if (!fpsWin.t0) { fpsWin.t0 = now; fpsWin.n = 0; return; }
  fpsWin.n++;
  const span = now - fpsWin.t0;
  if (span < 4000) return;
  const fps = (fpsWin.n * 1000) / span;
  fpsWin.t0 = now; fpsWin.n = 0;
  fpsWin.slow = fps < 24 ? fpsWin.slow + 1 : 0;
  const i = QUALITY_TIERS.indexOf(prefs.mquality);
  if (fpsWin.slow >= 2 && i > 0) { fpsWin.slow = 0; setMobileQuality(QUALITY_TIERS[i - 1], true); }
}
// Performans sayacı (⋯ › Görüntü kalitesi › Performans sayacı, komut paleti ya da ?fps=1 / ?fps=0):
// kare hızı, en uzun kare, kare başına üçgen ve çizim çağrısı, çizim çözünürlüğü ve kalite kademesi.
const PERF_KEY = 'derinlik.perf';
const perf = { on: false, el: null, t0: 0, n: 0, worst: 0, last: 0, tris: 0, calls: 0 };
function setPerfMeter(on) {
  perf.on = on;
  try { localStorage.setItem(PERF_KEY, on ? '1' : '0'); } catch { /* özel pencere */ }
  renderer.info.autoReset = !on;   // kapalıyken her render() kendi sayacını sıfırlar; açıkken kare başında sıfırlanır
  if (on && !perf.el) {
    perf.el = document.createElement('div');
    perf.el.id = 'perfMeter';
    perf.el.style.cssText = 'position:fixed;left:50%;top:calc(env(safe-area-inset-top, 0px) + 58px);transform:translateX(-50%);z-index:60;'
      + 'pointer-events:none;font:600 11px/1.35 ui-monospace,SFMono-Regular,Menlo,monospace;color:#e8f4ff;background:rgba(6,14,22,.72);'
      + 'padding:5px 9px;border-radius:7px;white-space:pre;text-align:center;font-variant-numeric:tabular-nums';
    document.body.appendChild(perf.el);
  }
  if (perf.el) perf.el.hidden = !on;
  perf.t0 = 0;
  return on;
}
function perfTick(now) {
  perf.tris = renderer.info.render.triangles; perf.calls = renderer.info.render.calls;
  if (!perf.t0) { perf.t0 = now; perf.n = 0; perf.worst = 0; perf.last = now; return; }
  perf.worst = Math.max(perf.worst, now - perf.last);
  perf.last = now; perf.n++;
  const span = now - perf.t0;
  if (span < 500) return;
  const b = renderer.getDrawingBufferSize(_v2);
  const m = perf.tris >= 1e6 ? (perf.tris / 1e6).toFixed(2).replace('.', ',') + ' M' : Math.round(perf.tris / 1000) + ' b';
  perf.el.textContent = `${Math.round((perf.n * 1000) / span)} fps · en uzun ${Math.round(perf.worst)} ms\n`
    + `${m} üçgen · ${perf.calls} çizim\n${b.x}×${b.y} · ${QUALITY_LABELS[Q.tier]}${camera.far < FAR ? ` · görüş ${Math.round(camera.far)} m` : ''}`;
  perf.t0 = now; perf.n = 0; perf.worst = 0;
}
{
  const q = new URLSearchParams(location.search).get('fps');
  let on = q !== null ? q !== '0' : false;
  if (q === null) try { on = localStorage.getItem(PERF_KEY) === '1'; } catch { /* özel pencere */ }
  if (on) setPerfMeter(true);
}

function applyPrefs() {
  setQuality(qualityTier(), isMobile);
  post.uniforms.uShaftSteps.value = Q.shafts;
  post.uniforms.uFastPost.value = Q.mobile ? (Q.tier === 'low' ? 2 : 1) : 0;
  resize();
  applyShadow();
  audio.setVolume(prefs.volume / 10);
  if (diver) diver.assist = prefs.assist;
}

// ---------------------------------------------------------------------------
// Sahne kurulumu
function buildScene(key) {
  if (scene) {
    scene.remove(camera);
    const geometries = new Set(), materials = new Set();
    scene.traverse((o) => {
      if (o.isInstancedMesh) o.dispose();
      if (o.geometry) geometries.add(o.geometry);
      if (o.material) for (const m of [].concat(o.material)) materials.add(m);
    });
    for (const geometry of geometries) geometry.dispose();
    for (const material of materials) material.dispose();
    sun?.dispose();
  }
  siteKey = key;
  scene = new THREE.Scene();
  site = SITES[key];
  const el = site.sunElev * Math.PI / 180, az = site.sunAz * Math.PI / 180;
  // Pusula azimutu: 0° = kuzey (-z), 90° = doğu (+x), 180° = güney (+z), 270° = batı (-x)
  sunDir.set(Math.cos(el) * Math.sin(az), Math.sin(el), -Math.cos(el) * Math.cos(az)).normalize();
  const sinT = Math.cos(el) / 1.333, cosT = Math.sqrt(1 - sinT * sinT);
  const hd = new THREE.Vector2(-sunDir.x, -sunDir.z).normalize();
  const refr = new THREE.Vector3(hd.x * sinT, -cosT, hd.y * sinT);
  UW.uwSunRefr.value.copy(refr);
  post.uniforms.uSunRefr.value.copy(refr);
  post.setWaves(site.waves);

  sky = createSky(sunDir);
  scene.add(sky);
  sun = new THREE.DirectionalLight(0xfff3e2, 3.1);
  sun.castShadow = Q.shadow > 0;
  const n = Q.shadow || 1024;
  sun.shadow.mapSize.set(n, n);
  const sc = sun.shadow.camera; sc.left = -32; sc.right = 32; sc.top = 32; sc.bottom = -32; sc.near = 1; sc.far = 260;
  sun.shadow.bias = -0.0006; sun.shadow.normalBias = 0.04;
  scene.add(sun, sun.target);
  renderer.shadowMap.needsUpdate = true;
  hemi = new THREE.HemisphereLight(0xb8d4f0, 0x50483a, 1.25);
  scene.add(hemi);
  if (torch) { camera.remove(torch, torch.target); torch.dispose(); }
  torch = new THREE.SpotLight(0xfff4e0, 0, 34, 0.36, 0.58, 1.25);
  torch.position.set(0.15, -0.1, 0);
  torch.target.position.set(0, 0, -5);
  camera.add(torch, torch.target);
  scene.add(camera);

  world = buildWorld(key, scene, MAPS.get(key) || null);
  life = buildLife(key, scene, world);
  surface = createSurface(sunDir, site.waves, isMobile ? 160 : 260);
  surface.mesh.userData.layer = 'surface';
  scene.add(surface.mesh);

  // Gece dalışı tekne / kıyı işaret feneri (güverte ışığı + su altı dönüş lambası)
  boatBeacon = new THREE.Group();
  const sm = MAPS.get(key);
  if (sm?.entry) {
    const e = sm.entry, st = MAP.entryStand(sm);
    const bx = st ? st.x : e.x, bz = st ? st.z : e.z, by = st ? st.h + 1.4 : 1.2;
    const lamp = new THREE.PointLight(0xffcb7a, 16, 26, 1.45);
    lamp.position.set(bx, by, bz);
    const orb = new THREE.Mesh(new THREE.SphereGeometry(0.16, 12, 8), new THREE.MeshBasicMaterial({ color: 0xffe4a8 }));
    orb.position.set(bx, by, bz);
    boatBeacon.add(lamp, orb);
    scene.add(boatBeacon);
  } else if (world?.boat) {
    // Tekneye bağlı: drop-off dalışında tekne alma noktasına giderken fener de birlikte gider
    const deckLamp = new THREE.PointLight(0xffcf82, 18, 22, 1.4);
    deckLamp.position.set(-7.6, 1.85, 0);
    const deckOrb = new THREE.Mesh(new THREE.SphereGeometry(0.14, 12, 8), new THREE.MeshBasicMaterial({ color: 0xffe6b0 }));
    deckOrb.position.set(-7.6, 1.85, 0);
    // Su altı dönüş işaret feneri (tekne kıçının altında asılı)
    const uwLamp = new THREE.PointLight(0x88ffb8, 14, 24, 1.35);
    uwLamp.position.set(-7.6, -1.6, 0);
    const uwOrb = new THREE.Mesh(new THREE.SphereGeometry(0.15, 12, 8), new THREE.MeshBasicMaterial({ color: 0xaaffcc }));
    uwOrb.position.set(-7.6, -1.6, 0);
    boatBeacon.add(deckLamp, deckOrb, uwLamp, uwOrb);
    world.boat.add(boatBeacon);
  }
  boatBeacon.visible = false;

  snow = createSnow(scene);
  bubbles = new Bubbles(scene);
  silt = new Silt(scene);
  biolum = new Biolum(scene);
  silt.uniforms.uColor.value.setRGB(0.42, 0.4, 0.33);
  resetMenuCamera();
  applyLighting();
  return world;
}

// ---------------------------------------------------------------------------
// Özel haritalar: maps/ klasörü (sunucu API'si) + tarayıcı yedeği (IndexedDB)
const MAPS = new Map();
const staticHosting = document.documentElement.dataset.hosting === 'static';
const publishedMaps = new Set();
function registerMap(m) {
  MAPS.set('map:' + m.id, m);
  SITES['map:' + m.id] = MAP.mapToSite(m);
}
async function readMapCatalog(path) {
  try {
    const r = await fetch(path);
    const catalog = r.ok ? await r.json() : null;
    return Array.isArray(catalog) ? catalog : null;
  } catch { return null; }
}
const apiOk = () => staticHosting ? null : readMapCatalog('/api/maps');
async function listMaps() {
  const out = new Map();
  for (const m of await storage.listLocalMaps()) out.set(m.id, { ...m, local: true });
  const catalog = staticHosting ? await readMapCatalog('maps/index.json') : await apiOk();
  for (const m of catalog || []) {
    if (staticHosting) publishedMaps.add(m.id);
    out.set(m.id, m);
  }
  return [...out.values()].sort((a, b) => String(b.updated).localeCompare(String(a.updated)));
}
async function loadMap(id) {
  let j = staticHosting && !publishedMaps.has(id) ? await storage.getLocalMap(id) : null;
  if (!j) try { const r = await fetch(`maps/${encodeURIComponent(id)}.json`); if (r.ok) j = await r.json(); } catch { /* yok */ }
  if (!j) j = await storage.getLocalMap(id);
  if (!j) throw new Error('Harita bulunamadı: ' + id);
  const m = MAP.decode(j);
  registerMap(m);
  return m;
}
// Resmî haritalar ana şifre ister: sunucu X-Map-Password başlığını doğrular (403 → kilitli).
// Sunucu API'si yoksa (statik barındırma) şifre tarayıcıda SHA-256 özetiyle denetlenir.
const lockedError = () => Object.assign(new Error('Resmî harita: ana şifre gerekli'), { locked: true });
const cleanPw = (pw) => String(pw || '').replace(/\s+/g, '');
async function localPasswordOk(pw) {
  if (!crypto?.subtle || !cleanPw(pw)) return false;
  const h = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(cleanPw(pw)));
  return [...new Uint8Array(h)].map((b) => b.toString(16).padStart(2, '0')).join('') === MASTER_SHA256;
}
async function verifyPassword(pw) {
  if (staticHosting) return false;
  try {
    const r = await fetch('/api/auth', { method: 'POST', headers: { 'X-Map-Password': cleanPw(pw) } });
    if (r.status === 200) return true;
    if (r.status === 403) return false;
  } catch { /* sunucu yok */ }
  return localPasswordOk(pw);
}
async function saveMap(m, { password } = {}) {
  if (staticHosting && (m.official || publishedMaps.has(m.id))) throw lockedError();
  const encoded = MAP.encode(m);
  m.updated = encoded.updated;
  const body = JSON.stringify(encoded);
  let r = null;
  if (!staticHosting) try {
    r = await fetch(`/api/maps/${encodeURIComponent(m.id)}`, { method: 'PUT', headers: { 'Content-Type': 'application/json', 'X-Map-Password': cleanPw(password) }, body });
  } catch { /* sunucu API'si yok */ }
  if (r?.ok) { registerMap(m); cacheThumb(m); return 'server'; }
  if (r?.status === 403) throw lockedError();
  if (r && r.status >= 400 && r.status !== 404 && r.status !== 405 && r.status !== 501) {
    throw new Error((await r.json().catch(() => null))?.error || `sunucu hatası ${r.status}`);
  }
  // Tarayıcı yedeği (IndexedDB, yoksa localStorage)
  const existing = await storage.getLocalMap(m.id);
  if ((m.official || existing?.official) && !(await localPasswordOk(password))) throw lockedError();
  await storage.putLocalMap(m.id, encoded, { site: MAP.mapSummary(m) });
  registerMap(m);
  cacheThumb(m);
  return 'local';
}
function renderThumbDataUrl(m) {
  const img = MAP.mapCardRGBA(m);
  const cv = document.createElement('canvas');
  cv.width = img.width; cv.height = img.height;
  cv.getContext('2d').putImageData(new ImageData(img.data, img.width, img.height), 0, 0);
  return cv.toDataURL('image/png');
}
function cacheThumb(m) {
  try { storage.putThumb(m.id, renderThumbDataUrl(m), m.updated || null, MAP.MAP_CARD_SIZE).catch(() => {}); } catch { /* yok say */ }
}
async function deleteMap(id, { password } = {}) {
  if (staticHosting && publishedMaps.has(id)) throw lockedError();
  let r = null;
  if (!staticHosting) try { r = await fetch(`/api/maps/${encodeURIComponent(id)}`, { method: 'DELETE', headers: { 'X-Map-Password': cleanPw(password) } }); } catch { /* yok */ }
  if (r?.status === 403) throw lockedError();
  const existing = await storage.getLocalMap(id);
  if (existing?.official && !(r?.ok) && !(await localPasswordOk(password))) throw lockedError();
  await storage.deleteLocalMap(id);
  MAPS.delete('map:' + id); delete SITES['map:' + id];
  if (cfg.site === 'map:' + id) cfg.site = firstSite();
}
async function getMap(id) { return MAPS.get('map:' + id) || loadMap(id); }
async function ensureMap(key) {
  if (!key) return null;
  const id = key.startsWith('map:') ? key.slice(4) : key;
  return MAPS.get('map:' + id) || loadMap(id);
}
// Varsayılan dalış noktası: önce resmî haritalar, sonra diğerleri
function firstSite() {
  const keys = Object.keys(SITES);
  return keys.find((k) => SITES[k]?.official) || keys[0] || null;
}
// Açılışta yalnız hafif katalog okunur; tam harita JSON'ları ve 3D sahne gerektiğinde (lazy) yüklenir
async function loadCatalog() {
  for (const m of await listMaps()) {
    const key = 'map:' + m.id;
    if (!MAPS.has(key)) SITES[key] = MAP.catalogEntryToSite(m);
  }
  if (!Object.keys(SITES).length) registerMap(MAP.createMap({ id: 'bos-kumluk', name: 'Boş Kumluk', template: 'flat' }));
  cfg.site = SITES[wantedSite] ? wantedSite : SITES[cfg.site] ? cfg.site : firstSite();
}

// Menü önizlemesi ve editör gündüz ışığını, hazırlık ve dalış seçilen ışığı kullanır.
function applyLighting(editorView = 'natural') {
  if (!scene || !site) return;
  const night = isNight();
  const preview = state === 'menu';
  // Uzak kadrajlar için menüde ışık daha az soğurulur ve su daha az saçılır.
  // Dalışta kullanıcı görüşü özel seçtiyse su rengi harita preset'inden kalır, yalnız saçılma güncellenir.
  const opt = isDiveState() && Number.isFinite(cfg.visibility)
    ? MAP.waterOptics({ preset: world?.map?.water?.preset, visibility: cfg.visibility })
    : null;
  const k = post.uniforms.uK.value.set(...(opt ? opt.kAbs : site.kAbs)).multiplyScalar(preview ? 0.60 : 1);
  post.uniforms.uB.value = (opt ? opt.scatter : site.scatter) * (preview ? 0.42 : 1);
  const visM = opt ? opt.visibility : (site.visM || site.visibility || 15);
  const sQ = (opt ? opt.scatterQ : (site.scatterQ ?? 3.4)) * (preview ? 0.42 : 1);
  post.uniforms.uScat.value.set(sQ, 1 / visM);
  // Su altında bunun ötesi çizilmez: ışığın her kanalda ~%0,4'e indiği mesafe (görüş modeliyle aynı)
  viewFar = MAP.opticsFar([k.x, k.y, k.z], sQ, visM);
  // Gölge haritası kutusu görüş mesafesini kapsar (dar görüşte daha keskin gölge)
  if (sun) {
    const sc = sun.shadow.camera, hw = Math.min(64, Math.max(24, viewFar + 4));
    if (sc.right !== hw) { sc.left = -hw; sc.right = hw; sc.top = hw; sc.bottom = -hw; sc.updateProjectionMatrix(); }
  }
  // Arazi gölgesi (ada, resif duvarı): simülasyonda harita başına bir kez; editörde arazi değiştiği için kapalı
  if (state === 'editor' || !world?.map) { if (shadowFor) { setSunShadow(null); shadowFor = null; } }
  else if (shadowFor !== world) {
    shadowFor = world;
    setSunShadow(MAP.sunShadowHeights(world.map, site.sunElev, site.sunAz));
  }
  if (state === 'editor' && editorView !== 'natural') UW.uwK.value.set(0.02, 0.004, 0.003);
  else UW.uwK.value.copy(k);
  world?.setCreatureStaticsVisible?.(state === 'editor');
  life?.setResidentsVisible?.(state !== 'editor');
  if (sky) sky.material.uniforms.uNight.value = night ? 1 : 0;
  if (surface) surface.uniforms.uNight.value = night ? 1 : 0;
  if (boatBeacon) boatBeacon.visible = night;
  if (night) {
    sun.color.setHex(0x88a8dc);
    sun.intensity = 0.08;
    sun.castShadow = false;
    hemi.color.setHex(0x10223b);
    hemi.groundColor.setHex(0x05080f);
    hemi.intensity = 0.11;
    UW.uwCausticStr.value = 0;
    post.uniforms.uSunE.value.set(0.022, 0.032, 0.052);
    post.uniforms.uHaze.value.setRGB(0.016, 0.03, 0.06);
  } else {
    sun.color.setHex(0xfff3e2);
    sun.intensity = 3.1;
    sun.castShadow = Q.shadow > 0;
    hemi.color.setHex(0xb8d4f0);
    hemi.groundColor.setHex(0x50483a);
    hemi.intensity = 1.25;
    UW.uwCausticStr.value = editorView === 'natural' || state !== 'editor' ? 1 : 0.25;
    post.uniforms.uSunE.value.set(1.0, 0.98, 0.94).multiplyScalar(1.15);
    post.uniforms.uHaze.value.setRGB(0.62, 0.76, 0.9);
  }
  if (surface) {
    const deep = inscatterColor(0.5, new THREE.Vector3(0, -0.4, 1).normalize());
    surface.uniforms.uDeep.value.setRGB(deep.x, deep.y, deep.z);
    const up = inscatterColor(3, new THREE.Vector3(0, -1, 0));
    surface.uniforms.uUpColor.value.setRGB(up.x * 0.9, up.y * 0.9, up.z * 0.9);
  }
}

// Editör görünümüne göre su optiği: Doğal = oyundaki gibi; Net/Derinlik = sissiz, gerçek renkler
function applyOptics(view = 'natural') {
  site = SITES[siteKey];
  applyLighting(view);
}

// post-shader'daki inscatter() ile aynı model
function inscatterColor(d, dir) {
  const { x, y, z } = post.uniforms.uK.value, b = post.uniforms.uB.value;
  const E = post.uniforms.uSunE.value;
  const refr = post.uniforms.uSunRefr.value;
  const mu = Math.max(0, -(dir.x * refr.x + dir.y * refr.y + dir.z * refr.z));
  const phase = 0.45 + 1.3 * mu ** 4 + 0.9 * mu ** 24;
  const upf = 0.55 + 0.45 * dir.y;
  return new THREE.Vector3(...[x, y, z].map((k, i) => 2.2 * (b / (k + b)) * [E.x, E.y, E.z][i] * Math.exp(-k * d) * phase * upf));
}

// ---------------------------------------------------------------------------
// Geçişler (siyaha kararma)
const fader = $('fader');
const fadeOut = (ms = 420) => new Promise((res) => { fader.classList.remove('clear'); setTimeout(res, ms); });
const fadeIn = () => requestAnimationFrame(() => requestAnimationFrame(() => fader.classList.add('clear')));

let previewTimer = 0;
function previewSite(k) {
  clearTimeout(previewTimer);
  previewTimer = setTimeout(async () => {
    if (k !== cfg.site || (k === siteKey && MAPS.has(k))) return;
    await fadeOut();
    try { await ensureMap(k); } catch { fadeIn(); return; }
    if (k !== cfg.site || state !== 'menu') { fadeIn(); return; }
    buildScene(k);
    fadeIn();
  }, 220);
}

// ---------------------------------------------------------------------------
// Menü
// Ana menüde tüm resmî haritaları sırayla önizle (kullanıcının seçtiği cfg.site değişmez)
const SHOWCASE_ORDER = ['oasis-banko', 'bodrum-pacoz', 'bodrum-kargi', 'ibrice-cehennem', 'ibrice-cennet'];
let showcaseBusy = false, showcaseToken = 0, showcasePrefetched = null;
// Yüklenemeyen resmî haritalar bu oturumda vitrin döngüsünden çıkarılır (her karede yeniden denenmez)
const showcaseFailed = new Set();
function officialSiteKeys() {
  const keys = SHOWCASE_ORDER.map((id) => 'map:' + id).filter((k) => SITES[k]?.official);
  for (const k of Object.keys(SITES)) if (SITES[k]?.official && !keys.includes(k)) keys.push(k);
  return keys;
}
function nextShowcaseKey() {
  const keys = officialSiteKeys().filter((k) => k === siteKey || !showcaseFailed.has(k));
  if (keys.length < 2) return null;
  return keys[(keys.indexOf(siteKey) + 1) % keys.length];
}
function prefetchNextShowcase() {
  const next = nextShowcaseKey();
  if (!next || MAPS.has(next) || showcasePrefetched === next) return;
  showcasePrefetched = next;
  ensureMap(next).catch(() => { showcaseFailed.add(next); if (showcasePrefetched === next) showcasePrefetched = null; });
}
function updateTitleShowcase() {
  const box = $('titleShowcase');
  if (!box) return;
  const s = siteKey ? SITES[siteKey] : null;
  const show = state === 'menu' && menu.screen === 'title' && !!s?.official;
  box.classList.toggle('hidden', !show);
  if (!show) return;
  $('tsName').textContent = s.name;
  $('tsRegion').textContent = MAP.regionLabel(s.region);
}
async function advanceShowcase() {
  if (showcaseBusy || state !== 'menu' || menu.screen !== 'title') return;
  const next = nextShowcaseKey();
  if (!next) return;
  showcaseBusy = true;
  const tok = ++showcaseToken;
  try {
    if (!MAPS.has(next)) await ensureMap(next);
    if (tok !== showcaseToken || state !== 'menu' || menu.screen !== 'title') return;
    buildScene(next);
    setMenuFade(0);
    updateTitleShowcase();
    // Sahne ilk kez çizilip GPU'ya yüklendikten sonra zamanlayıcı başlasın: uzun karanlık bekleme yok
    await new Promise((r) => requestAnimationFrame(r));
    if (tok !== showcaseToken || state !== 'menu' || menu.screen !== 'title') return;
    attract.start = performance.now() / 1000;
    prefetchNextShowcase();
  } catch {
    // Bozuk ya da çevrimdışı eksik harita: atla, kararan kadrajı geri getirip döngüyü baştan başlat
    showcaseFailed.add(next);
    if (tok === showcaseToken && state === 'menu') { attract.start = null; setMenuFade(1); }
  }
  finally { showcaseBusy = false; }
}

const menu = createMenu({
  cfg, prefs, save,
  sfx: (k) => audio.ui(k),
  onPreviewSite: previewSite,
  onScreen: (scr) => {
    showcaseToken++;
    updateTitleShowcase();
    if ((scr === 'sites' || scr === 'gear') && cfg.site && siteKey !== cfg.site) previewSite(cfg.site);
  },
  onPrefs: applyPrefs,
  onStart: () => startSite(),
  onResume: () => resume(),
  onEndDive: () => { menu.close(); paused = false; endDive('abort'); },
  onMainMenu: () => goMenu(),
  onEditor: () => openEditor(),
  fromEditor: () => fromEditor,
  mobile: isMobile,
  setMobileQuality: (t) => setMobileQuality(t, false),
  collection: () => {
    const c = loadCollection();
    return COLLECTION_IDS.map((id) => ({ ...speciesInfo(id), seen: !!c[id], ...(c[id] || {}) }));
  },
  siteLife: (key) => {
    const m = MAPS.get(key);
    // Harita henüz yüklenmediyse (lazy) yükleyip satırı tazele
    if (!m) { ensureMap(key).then(() => { if (cfg.site === key) menu.refreshSite(); }).catch(() => {}); return ''; }
    const ex = expectedSpecies(m);
    const list = (cfg.night ? ex.night : ex.day).slice(0, 7).map((x) => x.name);
    return list.length ? `${cfg.night ? 'Gece: ' : ''}${list.join(', ')}` : '';
  },
  onBriefingCard: (key) => {
    if (!key) return;
    const loaded = MAPS.get(key);
    if (loaded) { openBriefingCardModal(loaded); return; }
    openBriefingCardModal({
      name: SITES[key]?.name || 'Dalış Brifing Kartı',
      load: async () => {
        await ensureMap(key);
        return MAPS.get(key);
      },
    });
  },
});

// ---------------------------------------------------------------------------
// Harita editörü
let fromEditor = false;
const editor = createEditor({
  camera, canvas, post, audio, staticHosting,
  get scene() { return scene; },
  buildScene, registerMap, saveMap, listMaps, loadMap, getMap, deleteMap, verifyPassword, applyOptics, renderThumbDataUrl,
  serverOk: async () => !!(await apiOk()),
  quality: () => Q.tier,
  setQuality: (t) => setMobileQuality(t, false),
  togglePerf: () => setPerfMeter(!perf.on),
  testDive: (m) => { fromEditor = true; cfg.site = 'map:' + m.id; cfg.visibility = null; save(); startSite(); },
  exitToMenu: () => { fromEditor = false; goMenu(); },
});
// Uygulama editörde açılır; Menü dalış simülasyonuna (dalışa başla, ayarlar, kontroller) geçer.
// m verilmezse editör açık haritaya (kaydedilmemiş değişiklikleriyle) ya da başlangıç ekranına döner.
async function openEditor(m) {
  await fadeOut(220);
  finishDiveIntro();
  menu.close();
  hud.show(false); hud.reset();
  $('debrief').classList.add('hidden');
  diver = null; comp = null; paused = false;
  document.exitPointerLock?.();
  state = 'editor';
  setMenuFade(1);
  touch?.reset();
  audio.mute(true);
  applyLighting(editor.view);
  editor.open(m || null);
  fadeIn();
}
async function goMenu() {
  if (fromEditor) return openEditor();
  // Kararma, katalog ve yön dönüşü paralel yürüsün; varsayılan harita da beklemeden çekilsin
  const orientP = ensureViewOrientation('landscape');
  const dataP = catalogReady.then(async () => {
    const officialKeys = officialSiteKeys();
    const initialKey = officialKeys.length ? (officialKeys.includes(cfg.site) ? cfg.site : officialKeys[0]) : cfg.site;
    if (initialKey && !MAPS.has(initialKey)) {
      try { await ensureMap(initialKey); } catch { /* bozuk dosya */ }
    }
    return initialKey;
  });
  const [, , initialKey] = await Promise.all([fadeOut(200), orientP, dataP]);
  editor.close();
  audio.mute(false);
  paused = false;
  if (audio.ready) audio.ctx.resume();
  document.exitPointerLock?.();
  $('debrief').classList.add('hidden');
  hud.show(false);
  hud.reset();
  finishDiveIntro();
  diver = null; comp = null;
  state = 'menu';
  splash = wet = fog = 0;
  resetMenuCamera();
  if (initialKey && siteKey !== initialKey && MAPS.has(initialKey)) buildScene(initialKey);
  else { life?.rebuildResidents?.(); applyLighting(); }
  menu.title();
  updateTitleShowcase();
  setTimeout(() => { if (state === 'menu' && menu.screen === 'title') prefetchNextShowcase(); }, 1400);
  fadeIn();
}

// ---------------------------------------------------------------------------
// Durum geçişleri
let deckYaw = 0, deckPitch = -0.05, splash = 0, surfaceTimer = 0, blackout = 0, endReason = null;
let stats = null, gasCheck = 0, siltNear = 0, wet = 0, fog = 0, wasUnder = false;
let torchOn = false;
let diveIntro = null;
// Kıyı girişi (haritada entry varsa): { e: {x,z,heading}, stand: {x,z,h}|null } — hazırlık karada, tekne yok
let shore = null, entering = false;
// Drop-off: suya atlama zamanı (simTime); tekne alma noktasına kalkınca null
let dropT = null;

function finishDiveIntro() {
  if (!diveIntro) return;
  diveIntro = null;
  hud.hideTitleCard();
}

async function startSite() {
  await fadeOut();
  await catalogReady;
  menu.close();
  editor.close();
  audio.mute(false);
  $('debrief').classList.add('hidden');
  await ensureMap(cfg.site);
  buildScene(cfg.site);
  diver = new Diver({ site, suit: cfg.suit, tank: cfg.tank, gas: cfg.gas, weight: cfg.weight, pc: cfg.pc, assist: prefs.assist });
  comp = new DiveComputer(cfg.pc);
  wrist.setGear(cfg.suit !== '3mm');
  wrist.page = 0; wrist.setupRow = 0; wristLock = false; pcSeen = false; pcLook = 0;
  simTime = 0; airBand = null; netSmooth = 0; splash = 0; surfaceTimer = 0; blackout = 0; endReason = null; gasCheck = 0; wet = 0; fog = 0; torchOn = !!cfg.night;
  site.turnP = Math.round(((TANKS[cfg.tank].fill - 50) / 2 + 50) / 10) * 10;
  slateOn = !!siteRoute();
  slateKey = '';
  stats = { track: [], trackT: 0, gasIntegralP: 0, gasStart: diver.tankP, siltPuffs: 0, earPainTime: 0, earLocked: 0, maxStress: 0, fastDesc: 0, lungWarn: 0, turnSeen: false, resSeen: false, seen: new Map(), fresh: new Set() };
  spotId = null; spotT = 0;
  const sm = MAPS.get(cfg.site);
  shore = sm?.entry ? { e: sm.entry, stand: MAP.entryStand(sm) } : null;
  entering = false; dropT = null;
  if (shore) { deckYaw = -shore.e.heading * Math.PI / 180; deckPitch = -0.12; }
  else { const dp = world.deckPose(); deckYaw = dp.yaw; deckPitch = -0.08; }
  state = 'boat';
  applyLighting();
  paused = false;
  keys.clear();
  gDown = null;
  mouseDX = mouseDY = 0;
  touch?.reset();
  hud.reset();
  hud.show(true);
  const motion = !reduceMotion.matches;
  diveIntro = { motion, duration: motion ? 5.0 : 2.6, start: null, progress: 0 };
  const introSub = [cfg.night ? 'Gece dalışı' : '', cfg.freeDive ? 'Serbest dalış' : '', Number.isFinite(cfg.visibility) ? `${cfg.visibility} m görüş` : '', site.kind].filter(Boolean).join(' · ');
  hud.titleCard(introSub, site.name);
  fadeIn();
}

// Teknede bilgisayar ayarı değişti: doku modeli ve bilgisayar yeni ayarla kurulur
function applyPc() {
  diver.deco = new Deco(cfg.pc.o2 / 100, cfg.pc.gfLo / 100, cfg.pc.gfHi / 100);
  comp = new DiveComputer(cfg.pc);
  save();
}

async function enterWater() {
  if (state !== 'boat' || diveIntro || paused || entering) return;
  if (!pcSeen) {   // zorunlu: önce dalış bilgisayarı
    hud.banner('pcfirst' + performance.now(), 'Önce dalış bilgisayarını kontrol et', 'warn', 2.4);
    audio.beep('double');
    return;
  }
  wristLock = false;
  if (shore) {
    // Kıyıdan giriş: plajdan yürüyüp girilmiş sayılır; dalgıç giriş noktasında yüzeyde başlar
    entering = true;
    await fadeOut();
    const e = shore.e, h = e.heading * Math.PI / 180;
    diver.pos = { x: e.x, y: 0.15, z: e.z };
    diver.vel = { x: Math.sin(h) * 0.3, y: 0, z: -Math.cos(h) * 0.3 };
    diver.yaw = -h; diver.pitch = -0.1;
    diver.inWater = false;
    state = 'dive'; entering = false;
    slateOn = false;   // dalışta tablet kapalı başlar; köşedeki "Plan · R" sekmesi açar
    fadeIn();
    return;
  }
  const dp = world.deckPose();
  diver.pos = { x: dp.pos.x, y: dp.pos.y + 1.15, z: dp.pos.z };
  const fx = -Math.sin(deckYaw), fz = -Math.cos(deckYaw);
  diver.vel = { x: fx * 1.3, y: 0.6, z: fz * 1.3 };
  diver.yaw = deckYaw; diver.pitch = Math.max(-0.4, deckPitch);
  diver.inWater = false;
  state = 'dive';
  if (world.boatDrop) dropT = simTime;
  slateOn = false;   // dalışta tablet kapalı başlar; köşedeki "Plan · R" sekmesi açar
}

// Drop-off: tekne dalgıç inişe geçince (ya da en geç 1 dk sonra) alma noktasına kalkar
function updateDropBoat() {
  if (dropT === null || state !== 'dive' || !diver) return;
  const t = simTime - dropT, depth = -diver.pos.y, bp = world.boat.position;
  const away = Math.hypot(diver.pos.x - bp.x, diver.pos.z - bp.z);
  if ((t > 15 && depth > 3) || t > 60 || away > 30) {
    dropT = null;
    if (world.startBoatDrive()) hud.banner('dropgo' + simTime, 'Tekne alma noktasına gidiyor', 'info', 3);
  }
}

function pause() {
  if (paused || !(state === 'boat' || state === 'dive')) return;
  finishDiveIntro();
  paused = true;
  keys.clear();
  gDown = null;
  touch?.reset();
  if (audio.ready) audio.ctx.suspend();
  hud.show(false);
  menu.pause();
}
function resume() {
  menu.close();
  paused = false;
  if (audio.ready) audio.ctx.resume();
  hud.show(true);
  lockPointer();
}

// ---------------------------------------------------------------------------
// Girdi
function lockPointer() {
  if (isMobile) return;   // dokunmatik: bakış parmakla, işaretçi kilidi yok
  try { const p = canvas.requestPointerLock?.(); if (p && p.catch) p.catch(() => {}); } catch { /* kullanıcı hareketi gerekiyor */ }
}
const keys = new Set();
let mouseDX = 0, mouseDY = 0, locked = false;
// G: basılı tut = geçici, kısa dokun = kilitle/aç
let wristLock = false, gDown = null, gWasLocked = false, pcSeen = false, pcLook = 0, pcLookT = 0;
const wristUp = () => (state === 'boat' || state === 'dive') && !diveIntro && !paused && wrist.raise > 0.5;
function wristInput(code) {
  const setup = state === 'boat';
  if (code === 'ArrowUp' || code === 'ArrowDown') { wrist.nav(code === 'ArrowUp' ? -1 : 1, setup); audio.beep('tick'); return true; }
  if (code === 'ArrowLeft' || code === 'ArrowRight') {
    const d = code === 'ArrowRight' ? 1 : -1;
    if (setup) { if (wrist.adjust(d, cfg.pc)) { applyPc(); audio.beep('tick'); } return true; }
    if (PAGES[wrist.page] === 'PUSULA') {
      comp.bearing = d > 0 ? ((-diver.yaw * 180 / Math.PI) % 360 + 360) % 360 : null;
      audio.beep(d > 0 ? 'double' : 'tick');
      return true;
    }
  }
  return false;
}
window.addEventListener('keydown', (e) => {
  audio.init();
  if (document.querySelector('.ed-bc-standalone')) return;
  if (state === 'editor') { editor.key(e); return; }
  if (menu.screen === 'collection' || menu.screen === 'species') {
    if (e.code === 'Tab' || e.code === 'ArrowUp' || e.code === 'ArrowDown' || (['Space', 'Enter'].includes(e.code) && e.target.closest?.('button, a'))) return;
  }
  if (['Space', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Tab'].includes(e.code)) e.preventDefault();
  if (menu.screen) { if (!e.repeat || /Arrow/.test(e.code)) menu.key(e); return; }
  if (state === 'debrief') {
    if (e.code === 'Enter') { audio.ui('select'); startSite(); }
    else if (e.code === 'Escape') { audio.ui('back'); goMenu(); }
    return;
  }
  if (diveIntro) { if (e.code === 'Escape') pause(); return; }
  if (/^Arrow/.test(e.code) && wristUp() && wristInput(e.code)) return;
  if (e.repeat) { keys.add(e.code); return; }
  keys.add(e.code);
  if (e.code === 'KeyG') { gDown = performance.now(); gWasLocked = wristLock; wristLock = false; }
  if (e.code === 'Escape') { pause(); return; }
  if (e.code === 'Enter') {
    if (state === 'boat') enterWater();
    else if (state === 'dive' && canFinish()) endDive('surface');
  }
  if ((state === 'boat' || state === 'dive') && !paused && e.code === 'KeyM' && siteMap()) { prefs.minimap = !prefs.minimap; save(); audio.ui('move'); }
  if (state === 'boat' && !paused && e.code === 'KeyR' && siteRoute()) { slateOn = !slateOn; audio.ui('move'); return; }
  if (state !== 'dive' || paused) return;
  if (e.code === 'KeyV') equalize();
  if (e.code === 'KeyR' && siteRoute()) { slateOn = !slateOn; audio.ui('move'); }
  if (e.code === 'KeyF') { torchOn = !torchOn; audio.ui('move'); }
});
window.addEventListener('keyup', (e) => {
  keys.delete(e.code);
  if (state === 'editor') editor.key(e);
  if (e.code === 'KeyG') {
    if (gDown !== null && !gWasLocked && performance.now() - gDown < 260) wristLock = true;
    gDown = null;
  }
});
window.addEventListener('wheel', (e) => {
  if (!wristUp() || Math.abs(e.deltaY) < 4) return;
  wrist.nav(e.deltaY > 0 ? 1 : -1, state === 'boat'); audio.beep('tick');
}, { passive: true });
window.addEventListener('blur', () => { keys.clear(); gDown = null; });
window.addEventListener('pointerdown', () => audio.init());
canvas.addEventListener('click', () => {
  if ((state === 'boat' || state === 'dive') && !diveIntro && !paused) lockPointer();
});
document.addEventListener('pointerlockchange', () => {
  locked = document.pointerLockElement === canvas;
  if (!locked && (state === 'dive' || state === 'boat') && !paused) pause();
});
document.addEventListener('mousemove', (e) => { if (locked) { mouseDX += e.movementX; mouseDY += e.movementY; } });

// Mobil dokunmatik kontroller (js/ui/touch.js): basılı düğmeler `keys` kümesine yazar, eylemler buradan çalışır
const vibrate = (ms) => { if (isMobile) navigator.vibrate?.(ms); };
const touch = isMobile ? createTouchControls({
  hold: (code, on) => { if (on) keys.add(code); else keys.delete(code); },
  lookScale: () => 1.7,
  action(a) {
    audio.init();
    if (diveIntro || paused || !(state === 'boat' || state === 'dive')) return;
    const live = state === 'dive' || state === 'boat';
    switch (a) {
      case 'pause': audio.ui('back'); return pause();
      case 'main':
        if (state === 'boat') enterWater();
        else if (state === 'dive' && canFinish()) endDive('surface');
        return;
      case 'wrist': wristLock = !wristLock; audio.ui('move'); return;
      case 'wUp': case 'wDown': case 'wLeft': case 'wRight':
        if (wristUp()) wristInput({ wUp: 'ArrowUp', wDown: 'ArrowDown', wLeft: 'ArrowLeft', wRight: 'ArrowRight' }[a]);
        return;
      case 'equalize': if (state === 'dive') equalize(); return;
      case 'torch': if (state === 'dive') { torchOn = !torchOn; audio.ui('move'); } return;
      case 'slate': if (live && siteRoute()) { slateOn = !slateOn; audio.ui('move'); } return;
      case 'mini': if (live && siteMap()) { prefs.minimap = !prefs.minimap; save(); audio.ui('move'); } return;
    }
  },
}) : null;
function updateTouch() {
  if (!touch) return;
  const live = (state === 'boat' || state === 'dive') && !diveIntro && !paused && blackout === 0;
  if (!live) { touch.update({ show: false }); return; }
  let eq = '';
  if (state === 'dive' && diver.inWater && !diver.ears.ruptured) {
    const ed = diver.ears.diff(diver.Pamb);
    eq = ed > EAR.pain ? 'bad' : ed > EAR.prompt ? 'warn' : '';
  }
  const action = state === 'boat' ? (!pcSeen ? null : { text: shore ? 'Suya gir' : 'Suya atla', level: cfg.pc.o2 !== tankO2() ? 'warn' : '' })
    : canFinish() ? { text: 'Dalışı bitir', level: '' } : null;
  touch.update({
    show: true, mode: state, wrist: wristUp(), eq, action, pcHint: state === 'boat' && !pcSeen && !wristUp(),
    torch: torchOn, slate: slateOn && !!siteRoute(), mini: prefs.minimap, hasRoute: !!siteRoute(),
  });
}

function equalize() {
  hud.ping('ear', 2);
  const r = diver.ears.equalize(diver.Pamb);
  if (r === 'locked') { stats.earLocked++; audio.earSqueak(); }
}

// ---------------------------------------------------------------------------
// Ana döngü
let last = performance.now();
let exposure = 1;
let fov = 70;
const env = {
  t: 0, current: { x: 0, y: 0, z: 0 },
  waterLevel: (x, z) => waveHeight(x, z, simTime, site.waves),
  collide: (p, r) => world.collide(p, r),
};

function frame(now) {
  requestAnimationFrame(frame);
  // Mobil editör: en fazla ~60 kare/sn (120 Hz ekranlarda da), boştayken ~30; atlanan süre sonraki karenin dt'sine eklenir
  if (isMobile && now - last < (state === 'editor' && mobileIdle(now) ? 30 : 12)) return;
  const dt = Math.min(0.05, (now - last) / 1000);
  last = now;
  if (!scene) return;
  hud.update(dt);
  if (isMobile && (state === 'boat' || state === 'dive') && !paused) watchFps(now);

  if (state === 'editor') {
    if (!editor.map) return;   // başlangıç ekranı: sahne çizilmez
    simTime += dt;
    if (isMobile) watchFps(now);
    editor.update(dt);
    world.update(simTime, site.waves);
    life.update(Math.min(dt, 0.1), simTime, { pos: camera.position, speed: 0.15, kick: false }, { night: false, torchOn: false });
    if (biolum) biolum.update(dt, false, env.current);
    renderScene(dt);
    return;
  }
  if (state === 'menu') {
    simTime += dt;
    attractCamera(now / 1000, dt);
    world.update(simTime, site.waves);
    life.update(Math.min(dt, 0.1), simTime, { pos: camera.position, speed: 0.15, kick: false }, { preview: true, cam: camera, viewFar: camera.far });
    bubbles.update(dt, env.waterLevel, env.current);
    biolum?.update(dt, false, env.current);
    renderScene(dt);
    return;
  }
  if (paused || state === 'debrief') { renderScene(0); return; }

  if (diveIntro) {
    diveIntro.start ??= now;
    const elapsed = (now - diveIntro.start) / 1000;
    if (elapsed < diveIntro.duration) {
      diveIntro.progress = elapsed / diveIntro.duration;
      hud.titleCardOpacity(Math.max(0, Math.min(1, (elapsed - 0.25) / 0.65, (diveIntro.duration - elapsed) / 0.7)));
      simTime += dt;
      world.update(simTime, site.waves);
      renderScene(dt);
      return;
    }
    finishDiveIntro();
  }

  if (touch) { const l = touch.takeLook(); mouseDX += l.dx; mouseDY += l.dy; }
  const sens = 0.0022 * (prefs.sens / 5);
  const dy = (prefs.invertY ? -1 : 1) * mouseDY;
  if (state === 'boat') {
    deckYaw -= mouseDX * sens; deckPitch = Math.max(-1.3, Math.min(1.3, deckPitch - dy * sens));
  } else if (state === 'dive') {
    diver.yaw -= mouseDX * sens; diver.pitch = Math.max(-1.45, Math.min(1.45, diver.pitch - dy * sens));
  }
  mouseDX = mouseDY = 0;

  let warp = 1;
  if (state === 'dive') {
    const sp = Math.hypot(diver.vel.x, diver.vel.y, diver.vel.z);
    if (keys.has('KeyT') && sp < 0.35 && diver.inWater && blackout === 0) warp = 6;
    hud.setWarp(warp);
    simulate(dt * warp);
    updateDropBoat();
  } else {
    simTime += dt;
    // Suya girmeden dalış bilgisayarına en az ~1,5 sn bakmak zorunlu (ayarları kontrol)
    {
      const t = performance.now();   // gerçek süre (dt kare başına 50 ms ile sınırlı; yavaş cihazda uzamasın)
      if (wrist.raise > 0.9 && !paused) { pcLook += Math.min(0.25, (t - pcLookT) / 1000); if (pcLook >= 1.5) pcSeen = true; }
      pcLookT = t;
    }
    if (wrist.raise > 0.5) hud.prompt({ key: '↑↓', text: 'Seç', key2: '←→', text2: 'Ayarla', level: 'info' });
    else if (cfg.pc.o2 !== tankO2()) hud.prompt({ key: 'G', text: `Bilgisayar O₂ %${cfg.pc.o2} · tüp %${tankO2()}`, key2: 'Enter', text2: 'Suya gir', level: 'warn' });
    else if (!pcSeen) hud.prompt({ key: 'G', text: 'Suya girmeden bilgisayarı kontrol et', level: 'warn' });
    else hud.prompt({ key: 'G', text: 'Bilgisayar', key2: 'Enter', text2: 'Suya gir', level: 'info' });
    hud.status(null);
  }
  world.update(simTime, site.waves);
  renderScene(dt);
}

function simulate(simDt) {
  const steps = Math.max(1, Math.ceil(simDt / (1 / 120)));
  const h = simDt / steps;
  const input = {
    fwd: Math.max(-1, Math.min(1, (keys.has('KeyW') ? 1 : 0) - (keys.has('KeyS') ? 1 : 0) + (touch ? touch.swim.fwd : 0))),
    strafe: Math.max(-1, Math.min(1, (keys.has('KeyD') ? 1 : 0) - (keys.has('KeyA') ? 1 : 0) + (touch ? touch.swim.strafe : 0))),
    strong: keys.has('ShiftLeft') || keys.has('ShiftRight'),
    inflate: keys.has('KeyQ'), deflate: keys.has('KeyE'),
    inhale: false, exhale: false,   // nefes otomatik; yüzerlilik BC ile ayarlanır (nefes tut/ver kaldırıldı)
  };
  if (blackout > 0) Object.assign(input, { fwd: 0, strafe: 0, inflate: false, deflate: false, inhale: false });
  const s = site;
  for (let i = 0; i < steps; i++) {
    simTime += h;
    const d = Math.max(0, -diver.pos.y);
    const surge = s.surge * Math.exp(-d / 5) * Math.sin(simTime * 0.9);
    const cf = Math.min(1, d / 6);
    env.current.x = s.current[0] * cf + surge * 0.8; env.current.y = 0; env.current.z = s.current[2] * cf + surge * 0.6;
    const wasIn = diver.inWater;
    if (!diver.inWater && diver.pos.y < env.waterLevel(diver.pos.x, diver.pos.z) + 0.1) diver.inWater = true;
    if (diver.inWater && !wasIn) onSplash();
    diver.step(h, input, env);
    comp.update(h, Math.max(0, -diver.pos.y), diver.deco);
    // Navigasyon izi: suya girdikten sonra saniyede bir konum
    stats.trackT += h;
    if (diver.inWater && stats.trackT >= 1) { stats.trackT = 0; stats.track.push({ x: +diver.pos.x.toFixed(1), z: +diver.pos.z.toFixed(1), d: +Math.max(0, -diver.pos.y).toFixed(1), t: Math.round(comp.diveTime) }); }
    if (comp.state === 'diving') stats.gasIntegralP += diver.Pamb * h;
    handleEvents();
  }
  postSim(simDt, input);
}

function onSplash() {
  audio.splash();
  splash = 1; wet = 1;
  hud.ping('bc', 5); hud.ping('air', 5);
  const p = diver.pos;
  for (let k = 0; k < 160; k++) bubbles.emit(p.x + (Math.random() - 0.5) * 1.2, p.y - 0.3 - Math.random() * 1.2, p.z + (Math.random() - 0.5) * 1.2, 0.002 + Math.random() ** 2 * 0.02, (Math.random() - 0.5) * 0.5, Math.random() * 0.4, (Math.random() - 0.5) * 0.5);
}

function handleEvents() {
  for (const e of diver.events) {
    switch (e) {
      case 'inhale': audio.inhale(diver.breathing.phaseDur, diver.breathing.hardBreathing, diver.breathing.starved); break;
      case 'exhale': if (diver.inWater && diver.depth > 0.15) audio.exhale(diver.breathing.mode === 'exhale' ? 2.0 : diver.breathing.phaseDur, 1); break;
      case 'forcedBreath': hud.banner('co2', 'Nefes almalısın', 'warn'); break;
      case 'outOfAir': hud.banner('ooa', 'Hava bitti', 'bad', 4); audio.beep('crit'); vibrate([200, 100, 200]); break;
      case 'lungWarn': stats.lungWarn++; break;
      case 'lungInjury': hud.banner('lungi', 'Akciğer yaralanması', 'bad', 5); blackout = 0.01; endReason = 'lung'; break;
      case 'coral': audio.thud(true); vibrate(60); hud.banner('coral' + diver.coralContacts, 'Mercana çarptın', 'bad'); break;
      case 'contact': audio.thud(false); if (world.sandyAt(diver.pos.x, diver.pos.z)) { stats.siltPuffs += 2; for (let k = 0; k < 6; k++) silt.emit(diver.pos.x, world.surfaceAt(diver.pos.x, diver.pos.z) + 0.1, diver.pos.z, 2); } break;
      case 'bcVent': if (Math.random() < 0.15) emitDump(3); break;
      case 'ear_pop': audio.earPop(); break;
      case 'ear_vent': audio.earSqueak(); break;
      case 'ear_rupture': hud.banner('rupt', 'Kulak zarı yırtıldı', 'bad', 4); audio.beep('crit'); vibrate(300); break;
    }
  }
  diver.events.length = 0;
  for (const e of comp.events) {
    if (e === 'alarmCrit') { audio.beep('crit'); vibrate([120, 80, 120]); }
    else if (e === 'alarm') { audio.beep('double'); vibrate(80); }
    else if (e === 'stopStart') audio.beep('long');
    else if (e === 'stopDone') { audio.beep('double'); hud.banner('stopdone', 'Emniyet beklemesi tamam', 'good'); }
    else if (e === 'ascentViolation') hud.banner('asc' + comp.violations.ascent, 'Hızlı çıkış', 'bad');
  }
}

function emitDump(n) {
  const { r, u, f } = diver.axes();
  const p = diver.pos;
  for (let k = 0; k < n; k++) bubbles.emit(p.x - r.x * 0.25 + u.x * 0.15 - f.x * 0.25, p.y - r.y * 0.25 + u.y * 0.15 + 0.15, p.z - r.z * 0.25 + u.z * 0.15 - f.z * 0.25, 0.006 + Math.random() * 0.02, 0, 0.2, 0);
}

// Bağlama göre tek bir komut balonu (öncelik sırası)
function computePrompt() {
  const d = diver, H = prefs.hints;
  if (blackout > 0 || !d.inWater) return null;
  const ed = d.ears.diff(d.Pamb);
  if (d.outOfAirTime > 0.5) return { key: '', text: 'Hava yok · Yüksel', level: 'crit' };
  if (H && !d.ears.ruptured && ed > EAR.lock) return { key: '', text: 'Kulak kilitli · Biraz yüksel', level: 'crit' };
  if (H && !d.ears.ruptured && ed > EAR.prompt) return { key: 'V', text: 'Eşitle', level: ed > EAR.pain ? 'crit' : 'warn' };
  if (H && comp.rate > 10) return { key: 'E', text: 'Yavaşla', level: 'crit' };
  if (H && comp.state === 'diving' && -comp.rate > 18 && d.depth > 3) return { key: 'Q', text: 'Hava ver', level: 'warn' };
  if (canFinish()) return { key: 'Enter', text: 'Dalışı bitir', level: 'info' };
  if (H && wrist.raise < 0.5 && (comp.alarms.size || gasCheck > 0)) return { key: 'G', text: gasCheck > 0 ? 'Havanı kontrol et' : 'Bilgisayar', level: 'warn' };
  if (H && comp.safetyStop.active && !keys.has('KeyT')) return { key: 'T', text: 'Bekle', level: 'info' };
  if (H && wrist.raise > 0.5) return PAGES[wrist.page] === 'PUSULA'
    ? { key: '↑↓', text: 'Ekran', key2: '→', text2: comp.bearing === null ? 'Rota kaydet' : 'Rotayı yenile', level: 'info' }
    : { key: '↑↓', text: PAGES[(wrist.page + 1) % PAGES.length].toLocaleLowerCase('tr').replace(/^./, (m) => m.toLocaleUpperCase('tr')), level: 'info' };
  if (H && comp.state !== 'diving' && simTime > 2) return { key: 'E', text: 'BC boşalt · Dal', level: 'info' };
  if (d.breathing.holdTime > 12) return { key: '', text: 'Nefes al', level: 'warn' };
  if (H && siltNear > 0) return { key: '', text: 'Dibe çok yakınsın', level: 'info' };
  return null;
}

let bubbleAcc = 0, dumpAcc = 0, siltAcc = 0, bioAcc = 0, earPainOn = false;
function postSim(dt, input) {
  const d = diver;
  if (d.inWater && d.depth > 0.18) {
    bubbleAcc += d.breathing.exhaleFlow * dt * 28;
    // Kameranın gerçek sağ/yukarı/ileri eksenleri: kabarcıklar orta görüşü kapatmadan sağ ve sol yanlardan yukarı yükselir
    const m = camera.matrixWorld.elements;
    const rx = m[0], ry = m[1], rz = m[2];
    const ux = m[4], uy = m[5], uz = m[6];
    const fx = -m[8], fy = -m[9], fz = -m[10];
    const cx = camera.position.x, cy = camera.position.y, cz = camera.position.z;
    while (bubbleAcc > 1) {
      bubbleAcc -= 1;
      const side = Math.random() < 0.5 ? -1 : 1;
      // Abartısız, doğal egzoz dağılımı: birkaç büyük gümüş çan + orta kabarcıklar + ince mikro sis
      const roll = Math.random();
      const rad = roll < 0.14 ? 0.009 + Math.random() * 0.009
        : roll < 0.50 ? 0.0038 + Math.random() * 0.0052
        : 0.0012 + Math.random() * 0.0022;
      const fwdD = 0.36 + Math.random() * 0.14;
      const sideD = side * (0.23 + Math.random() * 0.13);
      const downD = -(0.23 + Math.random() * 0.07);
      const outV = side * (0.05 + Math.random() * 0.08);
      bubbles.emit(
        cx + fx * fwdD + rx * sideD + ux * downD,
        cy + fy * fwdD + ry * sideD + uy * downD,
        cz + fz * fwdD + rz * sideD + uz * downD,
        rad,
        d.vel.x * 0.65 + rx * outV + (Math.random() - 0.5) * 0.05,
        d.vel.y * 0.5 + 0.12 + Math.random() * 0.1,
        d.vel.z * 0.65 + rz * outV + (Math.random() - 0.5) * 0.05,
      );
    }
    if (input.deflate && d.bcVolume > 0.05) { dumpAcc += dt * 30; while (dumpAcc > 1) { dumpAcc -= 1; emitDump(1); } }
  }
  audio.setBC(input.inflate && d.tankP > d.Pamb + 3, input.deflate && d.bcVolume > 0.05);
  bubbles.update(dt, env.waterLevel, env.current);

  siltNear = Math.max(0, siltNear - dt);
  if (d.finPos && world.sandyAt(d.finPos.x, d.finPos.z)) {
    const gap = d.finPos.y - world.surfaceAt(d.finPos.x, d.finPos.z);
    if (gap < 0.8 && d.kickPower > 0.15) {
      siltAcc += dt * 12 * d.kickPower * (1 - gap / 0.8);
      while (siltAcc > 1) { siltAcc -= 1; silt.emit(d.finPos.x, world.surfaceAt(d.finPos.x, d.finPos.z) + 0.05, d.finPos.z, 1); stats.siltPuffs += 0.2; }
      siltNear = 3;
    }
  }
  // Tortu rengi altındaki kumun türüne uyar (beyaz mercan kumu açık, çamurlu kum koyu bulut kaldırır)
  if (world.sandColorAt) {
    const sc = world.sandColorAt(d.pos.x, d.pos.z), u = silt.uniforms.uColor.value, k = Math.min(1, dt * 2);
    u.r += (sc[0] * 0.49 - u.r) * k; u.g += (sc[1] * 0.49 - u.g) * k; u.b += (sc[2] * 0.49 - u.b) * k;
  }
  silt.update(dt, env.current, camera.position);
  const night = isNight();
  const spd = Math.hypot(d.vel.x, d.vel.y, d.vel.z);
  camera.getWorldDirection(_v3);
  life.update(Math.min(dt, 0.1), simTime, { pos: d.pos, speed: spd, kick: d.kickPower > 0.6 }, {
    night, torchOn: torchOn && state === 'dive', camDir: _v3, silt, dive: state === 'dive' && d.inWater,
    cam: camera.position, viewFar: camera.far,   // LOD: sis sınırı ötesindeki sürüler uyur, uzaktakiler seyrelir
  });
  for (const ev of life.drainEvents()) lifeWarning(ev);
  if (state === 'dive') spotSpecies(dt, d, night);
  if (biolum) {
    const bioLvl = world?.map?.life?.biolum ?? 1;
    const bioOn = night && d.inWater && d.depth > 0.5 && bioLvl > 0;
    if (bioOn) {
      // Palet vuruşu ve yüzme hareketi elektrik-mavi plankton parıltısı üretir
      const agit = d.kickPower * 1.4 + spd * 0.9;
      if (agit > 0.12) {
        bioAcc += dt * (4 + agit * 18) * bioLvl;
        while (bioAcc >= 1) {
          bioAcc -= 1;
          const p = d.finPos && d.kickPower > 0.18 ? d.finPos : d.pos;
          biolum.emit(p.x, p.y, p.z, 2, 1.0);
        }
      }
      // Hafif el/vücut çevresi parıltıları (özellikle fener kapalıyken fark edilir)
      if (Math.random() < dt * 3.5 * bioLvl) {
        biolum.emit(camera.position.x + _v3.x * (1.2 + Math.random() * 2.5), camera.position.y + (Math.random() - 0.5) * 1.4, camera.position.z + _v3.z * (1.2 + Math.random() * 2.5), 1, 1.2);
      }
    }
    biolum.update(dt, bioOn, env.current);
  }

  // Hava kontrolü hatırlatması (dönüş basıncı ve rezerv)
  gasCheck = Math.max(0, gasCheck - dt);
  if (!stats.turnSeen && d.tankP < site.turnP) { stats.turnSeen = true; gasCheck = 10; }
  if (!stats.resSeen && d.tankP < 50) { stats.resSeen = true; gasCheck = 10; }

  const ed = d.ears.diff(d.Pamb);
  if (ed > EAR.pain) stats.earPainTime += dt;
  if (ed > EAR.pain && !earPainOn) vibrate(40);
  earPainOn = ed > EAR.pain;
  if (comp.state === 'diving' && -comp.rate > 20 && d.depth > 4) stats.fastDesc += dt;
  hud.prompt(computePrompt());
  updateStatus(dt, input, ed);

  if (d.outOfAirTime > 45 && !d.onSurface) { blackout = Math.max(blackout, 0.01); endReason ||= 'ooa'; }
  if (blackout > 0) {
    blackout += dt * 0.25;
    if (blackout >= 1) { blackout = 1; endDive(endReason || 'ooa'); }
  }
  stats.maxStress = Math.max(stats.maxStress, d.stress);
  if (d.depth < 0.9 && comp.state === 'diving') surfaceTimer += dt; else surfaceTimer = 0;
  splash = Math.max(0, splash - dt * 0.9);
  fog = wasUnder ? Math.min(0.3, fog + dt * (0.0006 + d.exertion * 0.0012)) : Math.max(0, fog - dt * 0.02);
}

// Sol alt durum kümesi: derinlik hep; BC / hava / kulak ilgili anda
let airBand = null, netSmooth = 0;
function updateStatus(dt, input, ed) {
  const d = diver;
  if (!d.inWater || blackout > 0) { hud.status(null); return; }
  const inflating = input.inflate && d.tankP > d.Pamb + 3, dumping = input.deflate && d.bcVolume > 0.05;
  if (input.inflate || input.deflate) hud.ping('bc', 2.5);
  const band = Math.floor(d.tankP / 50);
  if (airBand !== null && band < airBand) hud.ping('air', 4);
  airBand = band;
  if (!d.ears.ruptured && ed > EAR.prompt * 0.6) hud.ping('ear', 1.2);
  // Denge: nefes döngüsünden arındırılmış net yüzerlilik (nefes tutma/verme yine görünür)
  const tidal = d.breathing.mode === 'auto' ? (d.breathing.vol - DIVER.frc - DIVER.meanTidalOffset) * 1.025 : 0;
  netSmooth += (d.netBuoyancy + d.trimKg - tidal - netSmooth) * Math.min(1, dt * 2);
  hud.status({
    dim: wrist.raise > 0.4,
    depth: d.depth,
    rate: comp.state === 'diving' ? comp.rate : d.vel.y * 60,
    info: statusInfo(),
    bc: { frac: d.bcVolume / DIVER.bcCapacity, net: netSmooth, mode: inflating ? 'in' : dumping ? 'out' : '' },
    air: { p: d.tankP, frac: d.tankP / d.tank.fill, level: d.tankP < 50 ? 'bad' : d.tankP < site.turnP ? 'warn' : '', force: d.tankP < 50 || d.breathing.hardBreathing > 0.3 },
    ear: { frac: d.ears.ruptured ? 0 : ed / EAR.lock, level: ed > EAR.pain ? 'bad' : ed > EAR.prompt ? 'warn' : '', force: !d.ears.ruptured && ed > EAR.prompt },
  });
}
function statusInfo() {
  if (comp.state !== 'diving') return null;
  const ss = comp.safetyStop;
  const mm = (x) => `${Math.floor(x / 60)}:${String(Math.floor(x % 60)).padStart(2, '0')}`;
  if (comp.ndl <= 0 && comp.ceiling > 0.3) return { text: `Deko ${Math.ceil(comp.plan?.firstStop ?? comp.ceiling)} m`, level: 'bad' };
  if (ss.active) return { text: `Emniyet ${mm(ss.remaining)}`, level: 'good' };
  if (comp.ndl < 5) return { text: `NDL ${Math.max(0, Math.floor(comp.ndl))} dk`, level: 'warn' };
  return null;
}

function canFinish() {
  if (!diver || !diver.inWater) return false;
  return comp.state === 'diving' && surfaceTimer > 2;
}

// ---------------------------------------------------------------------------
// Kamera
// Resmî haritaların menü kadrajları: kamera ve odak (x, y, z; metre).
const MENU_VIEWS = {
  'oasis-banko': [
    [[-118, -10, -66], [-76, -16, -69]],    // Açık sudan banko
    [[43, -12.6, -49], [47.5, -15.6, -55.5]], // Posidonia ve Caretta
  ],
  'bodrum-pacoz': [
    [[51, -13, 29], [70, -24, 9]],         // Kokpit, gövde ve kanatlar
    [[112, -20.5, 54], [101, -28, 35]],    // Arka gövde ve kuyruk
  ],
  'bodrum-kargi': [
    [[98, -21.5, -14], [107, -25, -24.5]],  // Doğal geçit, 27 m
    [[28, -12.5, -18], [46, -13.5, -35]],   // Resif tepesi
  ],
  'ibrice-cehennem': [[[56, -17, -12], [31, -19, -23]]],
  'ibrice-cennet': [[[38, -10, 59], [39, -13, 34]]],
};
const MENU_SHOT_SECONDS = 8;
const MENU_FADE_SECONDS = 0.55;
const reduceMotion = matchMedia('(prefers-reduced-motion: reduce)');
const attract = { y: null, look: new THREE.Vector3(), start: null, opacity: 1 };
function setMenuFade(opacity) {
  if (opacity === attract.opacity) return;
  attract.opacity = opacity;
  canvas.style.opacity = opacity < 1 ? opacity : '';
  const ts = $('titleShowcase');
  if (ts && !ts.classList.contains('hidden')) ts.style.opacity = opacity < 1 ? opacity : '';
}
function resetMenuCamera() {
  attract.y = null;
  attract.start = null;
  setMenuFade(1);
}
function attractCamera(now, dt) {
  attract.start ??= now;
  const elapsed = now - attract.start;
  const still = reduceMotion.matches;
  let t = still ? 0 : elapsed;
  const H = world.surfaceAt;
  const views = site.official && MENU_VIEWS[site.mapId];
  const cyclingTitle = menu.screen === 'title' && !still && !!nextShowcaseKey();
  if (views) {
    const totalDur = views.length * MENU_SHOT_SECONDS;
    if (cyclingTitle && elapsed >= totalDur - 3) prefetchNextShowcase();
    if (cyclingTitle && elapsed >= totalDur) {
      setMenuFade(0);
      advanceShowcase();
      return;
    }
    let index = 0, opacity = 1;
    if ((views.length > 1 || cyclingTitle) && !still) {
      const shot = Math.floor(elapsed / MENU_SHOT_SECONDS);
      index = shot % views.length;
      t = elapsed % MENU_SHOT_SECONDS;
      const fadeInEdge = (shot > 0 || cyclingTitle) ? t / MENU_FADE_SECONDS : 1;
      opacity = Math.min(1, fadeInEdge, (MENU_SHOT_SECONDS - t) / MENU_FADE_SECONDS);
    }
    setMenuFade(opacity);
    const [[px, py, pz], [lx, ly, lz]] = views[index];
    const dx = lx - px, dz = lz - pz;
    const d = Math.hypot(dx, dz);
    const drift = Math.sin(t * 0.16) * Math.min(1.5, d * 0.08);
    const x = px - (dz / d) * drift, z = pz + (dx / d) * drift;
    camera.position.set(x, Math.max(py + Math.sin(t * 0.28) * 0.25, H(x, z) + 1.4), z);
    attract.look.set(lx, ly, lz);
    // Sol taraftaki metne alan bırak, geniş ekranlarda kaymayı sınırla.
    const lead = Math.min(camera.aspect, 2.3) * 0.18;
    attract.look.x += dz * lead;
    attract.look.z -= dx * lead;
    camera.lookAt(attract.look);
    camera.updateMatrixWorld();
    return;
  }
  let x, y, z, lx, ly, lz;
  {
    const a = t * 0.025;
    x = Math.cos(a) * 15; z = 14 + Math.sin(a) * 15;
    const ahead = Math.max(H(x, z), H(x - Math.sin(a) * 4, z + Math.cos(a) * 4));
    y = Math.min(-3.2, ahead + 4.8);
    lx = x - Math.sin(a) * 6 + Math.cos(a) * -2; lz = z + Math.cos(a) * 6 + Math.sin(a) * -2; ly = y - 1.8;
  }
  attract.y = attract.y === null ? y : attract.y + (y - attract.y) * Math.min(1, dt * 0.8);
  camera.position.set(x, attract.y, z);
  camera.lookAt(lx, ly, lz);
  camera.updateMatrixWorld();
}

function renderScene(dt) {
  if (!scene) return;
  const t = simTime;
  UW.uwTime.value = t;
  surface.uniforms.uTime.value = t;
  post.uniforms.uTime.value = performance.now() / 1000;
  post.uniforms.uWaveT.value = t;

  if (state === 'boat') {
    let pitch = deckPitch, yaw = deckYaw, roll = 0;
    if (shore) {
      // Kıyıda ayakta hazırlık (kara yoksa girişte yüzeyde)
      const st = shore.stand, sway = Math.sin(t * 0.6) * 0.012;
      if (st) camera.position.set(st.x, Math.max(world.heightAt(st.x, st.z), 0) + 1.66 + sway, st.z);
      else camera.position.set(shore.e.x, 0.35 + waveHeight(shore.e.x, shore.e.z, t, site.waves), shore.e.z);
    } else {
      camera.position.copy(world.deckPose().pos);
      camera.position.y += 1.62;
      pitch += (world.boat.userData.pitch || 0) * 0.4;
      roll = (world.boat.userData.roll || 0) * 0.5;
    }
    if (diveIntro?.motion) {
      // Kamera iki yana bakıp başlangıç yönüne hızını yumuşatarak döner.
      const p = diveIntro.progress, arc = Math.sin(Math.PI * p);
      yaw += Math.sin(2 * Math.PI * p) * arc * 0.32;
      pitch += arc ** 2 * 0.07;
    }
    camera.rotation.set(pitch, yaw, roll, 'YXZ');
  } else if (diver) {
    const d = diver;
    const surfK = Math.min(1, Math.max(0, (1.1 - d.depth) / 0.8));
    let eye = 0.12 + surfK * (0.18 + Math.min(0, d.pitch) * 0.6);
    if (!d.inWater) eye = 0.5;
    const bob = Math.sin(d.kickPhase * 2) * 0.012 * d.kickPower;
    camera.position.set(d.pos.x, d.pos.y + eye + bob, d.pos.z);
    // Kalorik vertigo: yalpalama + yavaş kayıp hızlı geri sıçrayan bakış (nistagmus); dalgıcın yönü değişmez, yalnız görüntü
    const vg = d.ears.vertigo();
    const nyst = vg ? ((t * 1.3) % 1) ** 2.2 - 0.3 : 0;
    const roll = Math.sin(d.kickPhase) * 0.01 * d.kickPower + surfK * Math.sin(t * 1.1) * 0.04
      + vg * (Math.sin(t * 0.7) * 0.26 + Math.sin(t * 1.83 + 1) * 0.07);
    const vYaw = vg * (Math.sin(t * 0.43) * 0.16 + nyst * 0.09);
    const vPitch = vg * (Math.sin(t * 0.61 + 2) * 0.06 + Math.sin(t * 1.37) * 0.025);
    camera.rotation.order = 'YXZ';   // editör sırayı değiştirmiş olabilir; XYZ'de çapraz bakış başı yana çevirir
    camera.rotation.set(d.pitch + vPitch, d.yaw + vYaw, roll);
  }
  if (camOverride) { camera.position.set(...camOverride.p); camera.lookAt(...camOverride.l); }
  camera.updateMatrixWorld();

  const wl = waveHeight(camera.position.x, camera.position.z, t, site.waves);
  const edClear = state === 'editor' && editor.view !== 'natural';
  const under = camera.position.y < wl && !edClear;
  surface.mesh.visible = !edClear && (state !== 'editor' || editor.showSurface);
  const camD = Math.max(0, -camera.position.y);
  surface.mesh.userData.follow(camera, state === 'editor' && !editor.diverEye ? editor.focus : null);
  post.uniforms.uUnder.value = under ? 1 : 0;

  // Maske: su çizgisi, ıslaklık ve buğu
  const masked = !!diver && diver.inWater && (state === 'dive' || paused || state === 'debrief');
  post.uniforms.uMask.value = masked ? 1 : 0;
  post.uniforms.uSurfMode.value = masked && Math.abs(camera.position.y - wl) < 0.7 ? 1 : 0;
  if (masked && dt > 0) {
    if (under) wet = 1;
    else wet = Math.max(diver.depth < 1.2 ? 0.45 : 0, wet - dt / 20);
    if (!under && wasUnder) wet = 1;
  }
  wasUnder = under;
  post.uniforms.uWet.value = wet;
  post.uniforms.uFog.value = fog;

  // Geniş açı + balık gözü lens: merkezde ~58°/67° etkin görüş, kenarlarda geniş çevre
  post.uniforms.uFish.value = state === 'menu' ? 0.35 : state === 'editor' ? (editor.diverEye ? 0.75 : 0) : 0.75;
  const targetFov = state === 'menu' ? 62 : state === 'editor' ? (editor.diverEye ? 72 : 55) : under ? 72 : 88;
  fov += (targetFov - fov) * Math.min(1, dt * 6 + (dt === 0 ? 1 : 0));
  // Su altında görüşün ötesi çizilmez: uzak düzlem, en berrak kanalda bile ışığın ~%0,4'e indiği mesafeye çekilir
  // (en az 40 m: parlak su yüzeyi görüş sınırının ötesinde de görünür).
  // Ötesindeki geometri zaten saçılma rengine karışmış olduğundan görüntü değişmez; uzak Posidonia/kaya döşemeleri
  // ve arazi kadraj dışında kalır (mobilde kare başına üçgen sayısını birkaç kat azaltır). Su çizgisine yakınken
  // (havayı da gören kare) ve yüzeyde tam uzaklık kalır.
  const deep = under && camera.position.y < wl - 0.7;
  const k = post.uniforms.uK.value;
  const far = deep ? Math.min(state === 'menu' ? 100 : FAR, Math.max(40, viewFar)) : FAR;
  const near = state === 'editor' && !editor.diverEye ? 0.35 : 0.06;
  if (sky) sky.visible = !deep;   // su altında gökyüzü yalnız su yüzeyinin penceresinden görünür (yüzey kendisi çizer)
  if (Math.abs(camera.fov - fov) > 0.01 || camera.far !== far || camera.near !== near) {
    camera.fov = fov; camera.far = far; camera.near = near; camera.updateProjectionMatrix();
  }
  post.uniforms.uHazeStr.value = edClear ? 0 : 1;

  // Yakın editör görünümünde ve su altında kadraj dışındaki yoğun parçaları ele; geniş görünümü toplu çiz.
  const narrow = state === 'editor' && camera.position.distanceTo(editor.focus)
    * Math.tan(camera.fov * Math.PI / 360) * Math.max(1, camera.aspect) < world.map.size * 0.3;
  world.setTiledInstances(under || narrow);
  // Simülasyonda su altında kayalar örnek örnek elenir (editörde seçim için döşemeli çizim kalır)
  world.setDynamicRocks(under && state !== 'editor');
  // Piksel başına açı (radyan): halının uzak döşemelerinde katman kısmak için
  world.updateLod(camera.position, under, 2 * Math.tan(camera.fov * Math.PI / 360) / renderer.getDrawingBufferSize(_v2).y);
  world.updateDynamicRocks(camera);
  world.setTerrainChunks(under);   // su altında uzak Posidonia/kaya döşemeleri seyrek geometriyle

  const night = isNight();
  const lum = 0.2 * Math.exp(-k.x * camD) + 0.7 * Math.exp(-k.y * camD) + 0.1 * Math.exp(-k.z * camD);
  // Göz uyumu kısmi: derinlikte sahne gerçekten kararır; gecede karanlığı bozmayacak kontrollü pozlama
  const target = edClear ? 0.5 : night ? (under ? 1.35 : 0.78) : under ? Math.min(2.6, 1.15 * Math.pow(Math.max(lum, 0.02), -0.3)) : 0.62;
  exposure += (target - exposure) * Math.min(1, dt * (under ? 0.8 : 3) + (state === 'menu' && dt > 0 ? 0.02 : 0));
  post.uniforms.uExposure.value = exposure;
  if (night) {
    post.uniforms.uWB.value.set(1.04, 1.0, 0.96);
  } else {
    const E = [k.x, k.y, k.z].map((c) => Math.exp(-c * (camD + 2)));
    const L = 0.2 * E[0] + 0.7 * E[1] + 0.1 * E[2];
    // Beyaz dengesi de kısmi: kırmızı/turuncu derinlikle kaybolur, sahne maviye-yeşile kayar
    post.uniforms.uWB.value.set(...E.map((e) => Math.min(2.2, Math.max(0.75, Math.pow(L / e, 0.32)))));
  }
  post.uniforms.uSplash.value = splash;
  post.uniforms.uShafts.value = (under || post.uniforms.uSurfMode.value > 0.5) && !night ? 1 : 0;
  if (diver && state === 'dive') {
    post.uniforms.uPain.value = diver.ears.pain(diver.Pamb);
    post.uniforms.uVertigo.value = diver.ears.vertigo();
    const narc = diver.gas.fO2 < 0.25 ? Math.max(0, (camD - 28) / 25) : Math.max(0, (camD - 32) / 25);
    post.uniforms.uNarc.value = Math.min(1, narc);
    post.uniforms.uDark.value = Math.min(1, blackout * 1.2 + (diver.breathing.starved ? 0.15 : 0));
  } else if (state !== 'debrief' && !paused) {
    post.uniforms.uPain.value = 0; post.uniforms.uVertigo.value = 0; post.uniforms.uNarc.value = 0; post.uniforms.uDark.value = 0;
  }

  const focus = state === 'editor' ? editor.focus : camera.position;
  if (Q.mobile) {
    // Mobil: gölge haritası her karede değil; merkez 8 m ızgaraya oturur ve yalnız merkez değişince ya da
    // dört karede bir (balıklar, çimen) yeniden çizilir. Görüntü aynı, gölge geçişi ~4 kat seyrek.
    shadowFocus.set(Math.round(focus.x / 8) * 8, Math.round(focus.y / 8) * 8, Math.round(focus.z / 8) * 8);
    renderer.shadowMap.autoUpdate = false;
    if (!shadowFocus.equals(shadowLast) || ++shadowTick % 4 === 0) { renderer.shadowMap.needsUpdate = true; shadowLast.copy(shadowFocus); }
    sun.position.copy(shadowFocus).addScaledVector(sunDir, 120);
    sun.target.position.copy(shadowFocus);
  } else {
    renderer.shadowMap.autoUpdate = true;
    sun.position.copy(focus).addScaledVector(sunDir, 120);
    sun.target.position.copy(focus);
  }
  sun.target.updateMatrixWorld();
  const torchActive = torchOn && (state === 'dive' || state === 'boat');
  // Yakın alan çekirdeğiyle (water.js UW_LIGHT_CORE) birlikte: 0,5 m'de ~10, 3 m'de ~4,6, 6 m'de ~2,6 ışınım (eskiden 226 / 24 / 10); yakındaki canlı beyaza patlamaz, rengi ve deseni görünür
  torch.intensity = torchActive ? (night ? 30 : 20) : 0;
  post.uniforms.uTorch.value = torchActive && under ? (night ? 1.35 : 0.7) : 0;

  snow.uniforms.uCam.value.copy(camera.position);
  snow.uniforms.uOff.value.set(-env.current.x * t, 0.012 * t, -env.current.z * t);
  snow.uniforms.uTime.value = t;
  const sc = inscatterColor(camD, new THREE.Vector3(0, 0, 1));
  snow.uniforms.uColor.value.setRGB(sc.x * 1.1, sc.y * 1.1, sc.z * 1.1);
  snow.uniforms.uTorch.value = torchActive && under ? (night ? 1.35 : 1) : 0;
  camera.getWorldDirection(_v3);
  snow.uniforms.uCamDir.value.copy(_v3);
  const pxScale = renderer.getDrawingBufferSize(_v2).y / (2 * Math.tan(camera.fov * Math.PI / 360));
  snow.uniforms.uPx.value = pxScale;
  bubbles.uniforms.uPx.value = pxScale;
  bubbles.uniforms.uTime.value = t;
  silt.uniforms.uPx.value = pxScale;
  // Kalkan tortu kendi ışığını yaymaz: gece karanlıkta neredeyse görünmez, yalnız fener konisinde parlar
  silt.uniforms.uAmb.value = night ? 0.07 : 1;
  silt.uniforms.uTorch.value = torchActive && under ? (night ? 1 : 0.45) : 0;
  silt.uniforms.uCamDir.value.copy(_v3);
  if (biolum) {
    biolum.uniforms.uPx.value = pxScale;
    biolum.uniforms.uTorch.value = torchActive ? 1 : 0;
    const bioLvl = world?.map?.life?.biolum ?? 1;
    const warmK = 0.65 + (life?.ecosystem?.warmth ?? 0.5) * 0.55;
    biolum.uniforms.uStrength.value = bioLvl * warmK;
  }
  bubbles.uniforms.uColor.value.setRGB(0.55 + sc.x * 0.8, 0.72 + sc.y * 0.6, 0.8 + sc.z * 0.5);

  // Bilek: G basılıyken (teknede ve dalışta)
  if (diver && comp) {
    wrist.update(dt, {
      raised: (keys.has('KeyG') || wristLock) && (state === 'dive' || state === 'boat') && !diveIntro && !paused && blackout === 0,
      setup: state === 'boat', pc: cfg.pc, tankO2: tankO2(),
      diver, comp, exposure, light: night ? (torchActive ? 0.9 : 0.32) : (under ? Math.min(1, lum * 1.4) : 1), t: performance.now() / 1000, kick: diver.kickPhase, kickPower: diver.kickPower,
    });
  } else wrist.update(dt, { raised: false });

  if (perf.on) renderer.info.reset();
  post.render(scene, camera);
  if (perf.on) perfTick(performance.now());

  hud.lockHint(!isMobile && (state === 'boat' || state === 'dive') && !diveIntro && !locked && !paused);
  updateTouch();
  updateSlate();
  updateMini();
  if (state === 'editor') {
    post.uniforms.uPain.value = 0; post.uniforms.uVertigo.value = 0; post.uniforms.uNarc.value = 0; post.uniforms.uDark.value = 0;
  }
  const bp = world.boat.position;
  audio.update({
    under, depth: camD, earPain: diver && state === 'dive' ? diver.ears.pain(diver.Pamb) : 0,
    nearBoat: shore ? Infinity : Math.hypot(camera.position.x - bp.x, camera.position.z - bp.z), site: siteKey,
    surfaceSwim: state === 'dive' && !under, menu: state === 'menu' || state === 'debrief',
    throttle: shore || state !== 'dive' ? 0 : world.boatThrottle || 0,
  });
  if (state === 'dive' && diver) audio.heartbeat(diver.stress);
}
const _v3 = new THREE.Vector3(), _v2 = new THREE.Vector2();
let camOverride = null;

// ---------------------------------------------------------------------------
// Dalış sonu ve değerlendirme
// ---------------------------------------------------------------------------
// Tür tanıma: canlı ekranın ortasında ve yakındayken ~1,3 sn bakınca kimlik kartı açılır (tür başına bir kez)
let spotId = null, spotT = 0, spotAcc = 0;
function spotSpecies(dt, d, night) {
  spotAcc += dt;
  if (spotAcc < 0.1) return;
  const step = spotAcc; spotAcc = 0;
  if (!d.inWater || d.depth < 0.6 || blackout > 0) { spotId = null; spotT = 0; hud.spotProgress(0); return; }
  // Görüş: gündüz su berraklığı, gece fener (kapalıysa yalnız çok yakın, biyolüminesansla seçilen)
  const maxD = night ? (torchOn ? 5.5 : 1.8) : Math.min(6.5, diveVisibility() * 0.5);
  camera.getWorldDirection(_v3);
  const r = life.spot(camera.position, _v3, maxD);
  const id = r ? canonicalSpecies(r.id) : null;
  if (!id || id !== spotId) { spotId = id; spotT = 0; hud.spotProgress(0); return; }
  if (stats.seen.has(id)) { hud.spotProgress(0); return; }
  spotT += step;
  hud.spotProgress(Math.max(0, (spotT - 0.18) / (1.3 - 0.18)));
  if (spotT < 1.3) return;
  const info = speciesInfo(r.id);
  stats.seen.set(id, { t: simTime, depth: d.depth });
  // Koleksiyona hemen yazılır: dalış yarıda kalsa da tanınan tür kaybolmaz
  const { store, fresh } = mergeCollection(loadCollection(), [id], { date: new Date().toISOString().slice(0, 10), site: site.name });
  saveCollection(store);
  if (fresh.length) stats.fresh.add(id);
  hud.species(info, fresh.length > 0);
}

// Yakınlık uyarıları: yalnız kısa bant, puanı etkilemez
function lifeWarning(ev) {
  const name = speciesInfo(ev.id)?.name || 'Canlı';
  if (ev.key === 'caretta') hud.banner('life-caretta', 'Kaplumbağaya en az 3 m mesafe koru', 'warn', 3.2);
  else hud.banner('life-' + ev.key, `${name} zehirli · mesafe koru`, 'warn', 3);
}

function endDive(reason) {
  if (state !== 'dive' && state !== 'boat') return;
  finishDiveIntro();
  comp.finish();
  state = 'debrief';
  keys.clear();
  touch?.reset();
  document.exitPointerLock?.();
  hud.show(false);
  audio.setBC(false, false);
  if (audio.ready) audio.ctx.resume();
  showDebrief(reason);
}

// ---------------------------------------------------------------------------
// Dalış rotası: teknede ve dalışta tablet (R), dalış sonunda rota ile izin karşılaştırması
let slateOn = false;
const slate = document.createElement('div');
slate.id = 'slate'; slate.className = 'slate hidden';
document.body.appendChild(slate);
const siteMap = () => MAPS.get(siteKey) || null;
const siteRoute = () => (!cfg.freeDive && siteMap()?.route?.pts?.length > 1) ? siteMap().route : null;
let slateKey = '';
function updateSlate() {
  const R = siteRoute(), live = !!R && (state === 'boat' || state === 'dive') && !diveIntro && !paused, show = live && slateOn;
  // Kapalıyken rota varsa köşede küçük bir sekme kalır (tablet R ile açılır)
  slate.classList.toggle('hidden', !live);
  slate.classList.toggle('closed', live && !slateOn);
  slate.classList.toggle('boat', live && state === 'boat');
  slate.classList.toggle('wrist', show && wrist.raise > 0.3);   // bilek kalkıkken küçülüp yukarı çıkar: SPG'yi kapatmasın
  if (!live) return;
  const key = siteKey + JSON.stringify(R) + (show ? 1 : 0);
  if (key === slateKey) return;
  slateKey = key;
  const m = siteMap(), legs = MAP.routeLegs(m);
  const total = legs.reduce((a, l) => a + l.dist, 0);
  if (!show) { slate.innerHTML = `<span class="sl-tab">Dalış planı <kbd>R</kbd></span>`; return; }
  slate.innerHTML = `<h4>Dalış planı <kbd>R</kbd></h4><p class="sl-sub">${escHtml(m.name)} · ${total.toFixed(0)} m · ${legs.length} ayak</p>
    <ol>${legs.map((l) => `<li><b>${l.i}</b><span class="brg">${Math.round(l.brg).toString().padStart(3, '0')}°<small>${MAP.compassName(l.brg)}</small></span><span>${l.dist.toFixed(0)} m</span><span>${l.d1.toFixed(1)} m</span>${l.b.n ? `<em>${escHtml(l.b.n)}</em>` : ''}</li>`).join('')}</ol>
    <p class="sl-foot">Derinlik: noktanın zemini · Pusula <b>G</b></p>`;
}

// Mini harita (M): kuzey yukarı, tüm harita; dalgıç konumu ve bakış yönü. Rota çizilmez (navigasyon tabletten).
const mini = $('hudMini'), miniCv = mini.querySelector('canvas'), miniG = miniCv.getContext('2d');
let miniBase = null, miniKey = '', miniT = 0;
function updateMini() {
  const m = siteMap(), show = !!m && prefs.minimap && (state === 'boat' || state === 'dive') && !diveIntro && !paused;
  mini.classList.toggle('hidden', !show);
  if (!show) return;
  const now = performance.now();
  if (now - miniT < 90) return;
  miniT = now;
  const key = siteKey + (m.updated || '');
  if (key !== miniKey) {
    miniKey = key;
    const img = MAP.previewRGBA(m, { size: 256, mode: 'layers', grid: 50, objects: true, route: false });
    miniBase = document.createElement('canvas'); miniBase.width = miniBase.height = 256;
    miniBase.getContext('2d').putImageData(new ImageData(img.data, 256, 256), 0, 0);
  }
  const W = miniCv.width, s = W / m.size, P = (x) => (x + m.size / 2) * s;
  miniG.drawImage(miniBase, 0, 0, W, W);
  let x, z, yaw;
  if (state === 'dive' && diver) { x = diver.pos.x; z = diver.pos.z; yaw = diver.yaw; }
  else { x = camera.position.x; z = camera.position.z; yaw = deckYaw; }
  // bakış yönü: kamera -z ileri; yaw ile döner
  const fx = -Math.sin(yaw), fz = -Math.cos(yaw), cx = P(x), cz = P(z);
  miniG.save(); miniG.translate(cx, cz); miniG.rotate(Math.atan2(fx, -fz));
  miniG.fillStyle = 'rgba(95,224,240,.22)'; miniG.beginPath(); miniG.moveTo(0, 0); miniG.arc(0, 0, 26, -Math.PI / 2 - 0.5, -Math.PI / 2 + 0.5); miniG.closePath(); miniG.fill();
  miniG.fillStyle = '#fff'; miniG.strokeStyle = '#061015'; miniG.lineWidth = 2;
  miniG.beginPath(); miniG.moveTo(0, -9); miniG.lineTo(6, 6); miniG.lineTo(0, 3); miniG.lineTo(-6, 6); miniG.closePath(); miniG.stroke(); miniG.fill();
  miniG.restore();
}

function drawRouteMap(m, track, score) {
  const cv = $('dRoute'), g = cv.getContext('2d'), W = cv.width, H = cv.height;
  const R = m.route, P = R.loop && R.pts.length > 2 ? [...R.pts, R.pts[0]] : R.pts;
  // Görünüm: rota + iz kutusu (en az 60 m)
  let x0 = Infinity, x1 = -Infinity, z0 = Infinity, z1 = -Infinity;
  for (const p of [...P, ...track]) { x0 = Math.min(x0, p.x); x1 = Math.max(x1, p.x); z0 = Math.min(z0, p.z); z1 = Math.max(z1, p.z); }
  const span = Math.max(60, x1 - x0, z1 - z0) * 1.15, cx = (x0 + x1) / 2, cz = (z0 + z1) / 2;
  const bg = MAP.previewRGBA(m, { size: 512, mode: 'depth', grid: 10, objects: true });
  const off = document.createElement('canvas'); off.width = off.height = 512;
  off.getContext('2d').putImageData(new ImageData(bg.data, 512, 512), 0, 0);
  const px = (x) => ((x - (cx - span / 2)) / span) * W, pz = (z) => ((z - (cz - span / 2)) / span) * H;
  const sx = ((cx - span / 2) / m.size + 0.5) * 512, sz = ((cz - span / 2) / m.size + 0.5) * 512, ss = (span / m.size) * 512;
  g.fillStyle = '#061520'; g.fillRect(0, 0, W, H);
  g.imageSmoothingEnabled = true; g.drawImage(off, sx, sz, ss, ss, 0, 0, W, H);
  g.fillStyle = 'rgba(4,14,22,.25)'; g.fillRect(0, 0, W, H);
  // planlanan rota
  g.lineWidth = 3; g.setLineDash([9, 6]); g.strokeStyle = '#ff9d3d';
  g.beginPath(); P.forEach((p, k) => (k ? g.lineTo(px(p.x), pz(p.z)) : g.moveTo(px(p.x), pz(p.z)))); g.stroke(); g.setLineDash([]);
  // gerçek iz
  g.lineWidth = 2.5; g.strokeStyle = '#5fe0f0';
  g.beginPath(); track.forEach((p, k) => (k ? g.lineTo(px(p.x), pz(p.z)) : g.moveTo(px(p.x), pz(p.z)))); g.stroke();
  if (track.length) { const e = track[track.length - 1]; g.fillStyle = '#5fe0f0'; g.beginPath(); g.arc(px(e.x), pz(e.z), 5, 0, Math.PI * 2); g.fill(); }
  // dönüm noktaları
  g.font = '700 14px "Barlow Condensed", sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle';
  R.pts.forEach((p, i) => {
    const ok = score?.wps[i]?.ok;
    g.fillStyle = ok ? '#3ddc97' : '#ff5d5d'; g.strokeStyle = '#061015'; g.lineWidth = 2;
    g.beginPath(); g.arc(px(p.x), pz(p.z), 11, 0, Math.PI * 2); g.fill(); g.stroke();
    g.fillStyle = '#061015'; g.fillText(String(i + 1), px(p.x), pz(p.z) + 1);
  });
  // ölçek ve kuzey
  const bar = span > 200 ? 50 : span > 90 ? 20 : 10;
  g.fillStyle = 'rgba(255,255,255,.85)'; g.fillRect(14, H - 18, (bar / span) * W, 3);
  g.textAlign = 'left'; g.font = '600 12px "Barlow Condensed", sans-serif'; g.fillText(`${bar} m`, 14, H - 28);
  g.textAlign = 'center'; g.fillText('K ▲', W - 24, 18);
}

function navAssessment() {
  const m = siteMap(), R = siteRoute();
  if (!R || !stats.track.length) return null;
  const sc = MAP.routeScore(m, stats.track);
  const items = [];
  sc.wps.forEach((w, i) => {
    // Kapalı rotada son nokta başlangıca dönüştür (wps bir fazla)
    const back = i >= R.pts.length, p = R.pts[i % R.pts.length], name = back ? ' (başlangıca dönüş)' : p.n ? ` (${p.n})` : '';
    if (w.ok) items.push(['ok', `${i + 1}. nokta${name}: ${w.min.toFixed(1)} m yakınından geçtin${w.t !== null ? ` · ${Math.floor(w.t / 60)}:${String(w.t % 60).padStart(2, '0')}` : ''}.`]);
    else items.push(['bad', `${i + 1}. nokta${name}: bulunamadı, en yakın ${Number.isFinite(w.min) ? w.min.toFixed(0) : '—'} m.`]);
  });
  items.push([sc.meanDev < 5 ? 'ok' : sc.meanDev < 12 ? 'warn' : 'bad', `Rotadan ortalama sapma ${sc.meanDev.toFixed(1)} m, en fazla ${sc.maxDev.toFixed(0)} m.`]);
  // Açık uçlu rota (kapalı değil) başlangıçtan uzakta bitiyorsa çıkış oraya planlanmıştır (tekne dalgıcı orada alır)
  const end = stats.track[stats.track.length - 1], b0 = m.entry || m.boat, last = R.pts[R.pts.length - 1];
  const pickup = !R.loop && Math.hypot(last.x - b0.x, last.z - b0.z) > 15, b = pickup ? last : b0, eb = Math.hypot(end.x - b.x, end.z - b.z);
  items.push([eb < 15 ? 'ok' : eb < 40 ? 'warn' : 'bad', `Yüzeye ${pickup ? 'planlanan çıkış noktasının' : m.entry ? 'giriş noktasının' : MAP.dropOf(m) ? 'teknenin (alma noktası)' : 'teknenin'} ${eb.toFixed(0)} m uzağında çıktın.`]);
  const s = Math.max(0, sc.score - (eb > 40 ? 10 : 0));
  return { items, score: s, sc, m };
}

function showDebrief(reason) {
  const d = diver, c = comp, v = c.violations;
  const safety = [], buoy = [], gas = [];
  let sS = 100, sB = 100, sG = 100;
  const fatal = reason === 'ooa' || reason === 'lung';
  const finalCeil = d.deco.ceiling(d.deco.gfHi);

  if (reason === 'ooa') { safety.push(['bad', 'Havasız kaldın ve bilincini kaybettin. SPG\'ni düzenli kontrol et, dönüş basıncına uy.']); sS = 0; }
  if (reason === 'lung') { safety.push(['bad', 'Nefesini tutarak yükseldin: akciğer aşırı genişleme yaralanması. Su altında asla nefesini tutma.']); sS = 0; }
  if (reason === 'abort') safety.push(['warn', 'Dalış yarıda bırakıldı.']);
  if (c.diveTime < 60 && !fatal) safety.push(['warn', 'Dalış çok kısa sürdü.']);

  if (v.ascent === 0 && v.ascentSevere < 1) safety.push(['ok', 'Çıkış hızı limit içinde (≤ 10 m/dk).']);
  else { safety.push(['bad', `${v.ascent} kez hızlı çıkış${v.ascentSevere > 1 ? `, ${Math.round(v.ascentSevere)} sn kontrolsüz (>18 m/dk)` : ''}.`]); sS -= 15 * v.ascent + Math.min(30, v.ascentSevere * 2); }
  if (c.safetyStop.required) {
    if (c.safetyStop.done) safety.push(['ok', 'Emniyet beklemesi tamamlandı.']);
    else { safety.push(['bad', `Emniyet beklemesi eksik (${Math.ceil(c.safetyStop.remaining / 60 * 10) / 10} dk).`]); sS -= 15; }
  } else safety.push(['ok', '10 m\'yi geçmedin — emniyet beklemesi gerekmedi.']);
  if (v.decoEntered) {
    if (finalCeil > 0.5 || v.ceiling > 0) { safety.push(['bad', `Deko yükümlülüğü tamamlanmadan çıktın (tavan ${finalCeil.toFixed(1)} m). DCS riski yüksek.`]); sS -= 45; }
    else { safety.push(['warn', 'NDL aşıldı; deko durakları tamamlandı.']); sS -= 15; }
  } else safety.push(['ok', `NDL içinde kaldın (en düşük ${v.minNDL === Infinity ? '99+' : Math.floor(v.minNDL)} dk).`]);
  if (v.ppO2 > 2) { safety.push(['bad', `pO₂ > 1.6: ${Math.round(v.ppO2)} sn.`]); sS -= 30; }
  if (d.ears.ruptured) { safety.push(['bad', 'Kulak zarı yırtıldı.']); sS -= 30; }
  else if (stats.earPainTime > 3) { safety.push(['warn', `${Math.round(stats.earPainTime)} sn kulak ağrısıyla indin.`]); sS -= Math.min(20, stats.earPainTime); }
  else if (c.maxDepth > 3) safety.push(['ok', 'Kulak eşitleme sorunsuz.']);
  if (c.settings.o2 > tankO2()) { safety.push(['bad', `Bilgisayar %${c.settings.o2} O₂'ye ayarlıydı, tüpte %${tankO2()} vardı: NDL olduğundan uzun gösterildi.`]); sS -= 20; }
  else if (c.settings.o2 < tankO2()) safety.push(['warn', `Bilgisayar %${c.settings.o2} O₂'ye ayarlıydı (tüp %${tankO2()}): hesaplar gereğinden muhafazakâr.`]);
  if (stats.lungWarn) { safety.push(['bad', `${stats.lungWarn} kez nefes tutarak yükseldin.`]); sS -= 15 * stats.lungWarn; }

  if (d.coralContacts === 0) buoy.push(['ok', 'Mercana dokunmadın.']);
  else { buoy.push(['bad', `${d.coralContacts} kez mercana çarptın.`]); sB -= 10 * d.coralContacts; }
  if (d.bottomContacts > 0) { buoy.push(['warn', `${d.bottomContacts} kez zemine temas.`]); sB -= 4 * d.bottomContacts; }
  if (stats.siltPuffs > 4) { buoy.push(['warn', 'Dibi bulandırdın.']); sB -= Math.min(20, stats.siltPuffs); }
  const yoyo = countYoyo(c.profile);
  if (yoyo > 1) { buoy.push(['warn', `${yoyo} kez yo-yo (≥3 m).`]); sB -= 8 * yoyo; }
  else if (c.diveTime > 120) buoy.push(['ok', 'Derinlik profili istikrarlı.']);
  if (stats.fastDesc > 10) { buoy.push(['warn', 'Kontrolsüz hızlı iniş.']); sB -= 10; }

  const used = (stats.gasStart - d.tankP) * d.tank.volume;
  const sacReal = stats.gasIntegralP > 0 ? used / (stats.gasIntegralP / 60) : 0;
  if (d.tankP >= 50) gas.push(['ok', `Yüzeye ${Math.round(d.tankP)} bar ile çıktın.`]);
  else if (d.tankP >= 30) { gas.push(['warn', `${Math.round(d.tankP)} bar — rezervin altında.`]); sG -= 25; }
  else { gas.push(['bad', `${Math.round(d.tankP)} bar — tehlikeli derecede az.`]); sG -= 55; }
  if (c.diveTime > 60) {
    gas.push([sacReal < 18 ? 'ok' : sacReal < 25 ? 'warn' : 'bad', `SAC ${sacReal.toFixed(1)} L/dk${sacReal < 15 ? ' — çok verimli' : sacReal < 20 ? '' : ' — yüksek'}.`]);
    if (sacReal > 22) sG -= 15;
  }
  const rec = recommendedWeight(cfg.suit, cfg.tank);
  if (cfg.weight > rec + 1.5) { gas.push(['warn', `Fazla ağırlık (${cfg.weight} / ${rec} kg).`]); sG -= 5; }
  if (stats.maxStress > 0.6) gas.push(['warn', 'Stres seviyen yükseldi.']);

  sS = Math.max(0, sS); sB = Math.max(0, sB); sG = Math.max(0, sG);
  const nav = navAssessment();
  const total = fatal ? 0 : nav ? sS * 0.4 + sB * 0.25 + sG * 0.15 + nav.score * 0.2 : sS * 0.5 + sB * 0.3 + sG * 0.2;
  const grade = total >= 90 ? 'A' : total >= 78 ? 'B' : total >= 62 ? 'C' : total >= 45 ? 'D' : 'F';

  $('dTitle').textContent = fatal ? 'Ölümcül olay' : reason === 'abort' ? 'Dalış yarıda kaldı' : 'Dalış tamamlandı';
  $('dSub').textContent = `${site.name}${isNight() ? ' · Gece' : ''} · ${GASES[cfg.gas].label} · GF ${c.settings.gfLo}/${c.settings.gfHi}`;
  $('dGrade').textContent = grade;
  $('dGrade').className = 'grade ' + grade;
  const mm = (s) => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, '0')}`;
  const stat = (l, val) => `<div class="stat"><span>${l}</span><b>${val}</b></div>`;
  $('dStats').innerHTML = stat('Süre', mm(c.diveTime)) + stat('Maks', `${c.maxDepth.toFixed(1)} m`) + stat('Ort', `${c.avgDepth.toFixed(1)} m`)
    + stat('Basınç', `${Math.round(stats.gasStart)}→${Math.round(d.tankP)}`) + stat('Gaz', `${Math.round(used)} L`) + stat('SAC', `${sacReal.toFixed(1)}`);
  const li = (arr) => arr.map(([kind, txt]) => `<li class="${escHtml(kind)}">${escHtml(txt)}</li>`).join('');
  $('dSafety').innerHTML = li(safety); $('dBuoy').innerHTML = li(buoy); $('dGas').innerHTML = li(gas);
  drawProfile(c.profile, c.maxDepth);
  $('dNavWrap').classList.toggle('hidden', !nav);
  if (nav) {
    $('dNavScore').textContent = `${nav.score} / 100 · ${nav.sc.reached}/${nav.sc.total} nokta`;
    $('dNav').innerHTML = li(nav.items);
    drawRouteMap(nav.m, stats.track, nav.sc);
  }
  renderSeen();
  $('debrief').classList.remove('hidden');
}

// Dalış sonu: görülen türler (koleksiyona yeni girenler işaretli) ve koleksiyon ilerlemesi
function renderSeen() {
  const ids = [...stats.seen.keys()];
  const store = loadCollection(), fresh = [...stats.fresh];
  const total = COLLECTION_IDS.length, have = Object.keys(store).filter((k) => COLLECTION_IDS.includes(k)).length;
  $('dLifeCount').textContent = `${ids.length} tür · koleksiyon ${have}/${total}`;
  $('dLife').innerHTML = ids.length
    ? ids.map((id) => {
      const info = speciesInfo(id);
      return `<li class="${fresh.includes(id) ? 'new' : ''}"><button type="button" data-deb-species="${escHtml(id)}"><i style="background:${escHtml(info.color)}"></i><b>${escHtml(info.name)}</b><em>${escHtml(info.latin)}</em>${info.invasive ? '<span class="inv">istilacı</span>' : ''}${fresh.includes(id) ? '<span class="nw">yeni</span>' : ''}<span class="go-sp" aria-hidden="true">›</span></button></li>`;
    }).join('')
    : `<li class="none">Bu dalışta tür tanımadın. Bir canlıya yakından ve sakin bakınca kimlik kartı açılır.</li>`;
  $('dLife').querySelectorAll('[data-deb-species]').forEach((btn) => {
    btn.onclick = () => {
      audio.ui('select');
      $('debrief').classList.add('hidden');
      menu.openSpecies(btn.dataset.debSpecies, {
        listIds: ids,
        backLabel: '‹ RAPOR',
        onBack: () => { menu.close(); $('debrief').classList.remove('hidden'); btn.focus(); },
      });
    };
  });
}
$('btnAgain').onclick = () => { audio.ui('select'); startSite(); };
$('btnMenu').onclick = () => { audio.ui('back'); goMenu(); };

function countYoyo(profile) {
  let n = 0, dir = 0, ext = profile.length ? profile[0].d : 0;
  for (const p of profile) {
    if (dir >= 0) { if (p.d > ext) ext = p.d; else if (ext - p.d > 3) { dir = -1; ext = p.d; } }
    else { if (p.d < ext) ext = p.d; else if (p.d - ext > 3) { n++; dir = 1; ext = p.d; } }
    if (dir === 0 && p.d > 3) dir = 1;
  }
  return n;
}

function drawProfile(prof, maxD) {
  const cv = $('dProfile'), g = cv.getContext('2d');
  const W = cv.width, H = cv.height, padL = 44, padB = 26, padT = 12, padR = 12;
  g.clearRect(0, 0, W, H);
  const T = Math.max(60, prof.length ? prof[prof.length - 1].t : 60);
  const D = Math.max(10, Math.ceil((maxD + 2) / 5) * 5);
  const x = (tt) => padL + (tt / T) * (W - padL - padR);
  const y = (dd) => padT + (dd / D) * (H - padT - padB);
  g.font = '600 13px "Barlow Condensed", sans-serif';
  g.fillStyle = 'rgba(102,232,168,0.08)';
  g.fillRect(padL, y(3), W - padL - padR, y(6) - y(3));
  g.strokeStyle = 'rgba(255,255,255,0.07)'; g.fillStyle = '#8ea8b3';
  for (let dd = 0; dd <= D; dd += 5) { g.beginPath(); g.moveTo(padL, y(dd)); g.lineTo(W - padR, y(dd)); g.stroke(); g.fillText(`${dd} m`, 6, y(dd) + 4); }
  const step = T > 1800 ? 600 : T > 600 ? 300 : 60;
  for (let tt = 0; tt <= T; tt += step) g.fillText(`${Math.round(tt / 60)}'`, x(tt) - 6, H - 6);
  if (prof.length < 2) return;
  const grad = g.createLinearGradient(0, padT, 0, H - padB);
  grad.addColorStop(0, 'rgba(95,224,240,0.22)'); grad.addColorStop(1, 'rgba(20,60,120,0.3)');
  g.beginPath(); g.moveTo(x(0), y(0));
  for (const p of prof) g.lineTo(x(p.t), y(p.d));
  g.lineTo(x(prof[prof.length - 1].t), y(0)); g.closePath(); g.fillStyle = grad; g.fill();
  g.lineWidth = 2.5;
  for (let i = 1; i < prof.length; i++) {
    const a = prof[i - 1], b = prof[i];
    g.strokeStyle = b.r > 12 ? '#ff5d5d' : b.r > 10 ? '#ffbf4d' : b.ndl <= 0 ? '#c58cff' : '#5fe0f0';
    g.beginPath(); g.moveTo(x(a.t), y(a.d)); g.lineTo(x(b.t), y(b.d)); g.stroke();
  }
}

// ---------------------------------------------------------------------------
// Açılış
document.title = APP_NAME;
applyPrefs();
state = 'editor';
audio.mute(true);
editor.open(null);
// Açılışta yalnız hafif katalog okunur (0 harita JSON'ı, 0 3D sahne kurulumu).
// Harita ve 3D sahne kullanıcı bir harita açtığında ya da simülasyona girdiğinde kurulur.
const catalogReady = loadCatalog();
// Başlangıç ekranı oturunca simülasyonun ilk resmî harita JSON'unu arka planda önbelleğe al (geçiş hızlansın)
catalogReady.then(() => {
  setTimeout(() => {
    const officialKeys = officialSiteKeys();
    const initialKey = officialKeys.length ? (officialKeys.includes(cfg.site) ? cfg.site : officialKeys[0]) : cfg.site;
    if (initialKey && !MAPS.has(initialKey)) ensureMap(initialKey).catch(() => {});
  }, 900);
});
requestAnimationFrame(frame);
setTimeout(fadeIn, 150);

// Hata ayıklama ve test için
window.__sim = {
  get diver() { return diver; }, get comp() { return comp; }, get stats() { return stats; }, get state() { return state; }, get menu() { return menu; },
  startSite, enterWater, cfg, prefs, endDive, pause,
  teleport(depth, yaw = diver?.yaw ?? 0, pitch = -0.2, x, z) {
    if (state !== 'dive' || !diver) return 'önce dalışa başla';
    const d = diver;
    d.inWater = true;
    if (x !== undefined) { d.pos.x = x; d.pos.z = z; }
    d.pos.y = -depth; d.vel = { x: 0, y: 0, z: 0 };
    const P = ambientPressure(depth);
    d.ears.pMid = P; d.bcGas = 0; d.bcGas = Math.max(0, -d.buoyancyAt(depth) / 1.025 * P);
    d.yaw = yaw; d.pitch = pitch;
  },
  set torch(v) { torchOn = v; },
  set cam(v) { camOverride = v; },
  look(yaw, pitch) { if (state === 'boat') { deckYaw = yaw; deckPitch = pitch; } else if (diver) { diver.yaw = yaw; diver.pitch = pitch; } },
  get deckYaw() { return deckYaw; },
  holdKey(code, on) { if (on) keys.add(code); else keys.delete(code); },
  bench(n = 20) {
    const gl = renderer.getContext(), px = new Uint8Array(4);
    const t0 = performance.now();
    for (let i = 0; i < n; i++) { post.render(scene, camera); gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, px); }
    return { ms: (performance.now() - t0) / n };
  },
  renderer, post, wrist, editor, openEditor, MAPS, camera, get scene() { return scene; }, get world() { return world; }, get life() { return life; },
};
