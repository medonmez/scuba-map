// Harita editörü: 3D (yörünge kamera) + üstten görünüm; zemin fırçaları, eğim, katman boyama (kaya / kum / Posidonia),
// nesne yerleştirme ve dağıtma, tekne konumu, su ve harita ayarları, ölçüm ve kesit, referans görüntü,
// geri al/yinele, kaydet/aç/dosyaya indir-yükle.
import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import * as M from '../maps/core.js';
import * as SP from '../render/species.js';
import { APP_NAME, APP_TAGLINE, GAME_NAME } from '../brand.js';
import { isMobile, isPhone, enterFullscreen, setViewOrientation, ensureViewOrientation, viewPoint, viewRect } from '../device.js';
import {
  $, esc, clamp, MOD, LOGO, ICON, ico, TOOLS, ALL_TOOLS, toolDef,
  SCULPT, PAINT, BRUSH_TOOLS, ANCHOR_TOOLS, LINE_TOOLS, PANEL_ONLY,
  CONTOUR_PRESETS, LAYERS, compass, depthMaterial, makeLine, setLine,
  PREF_KEY, LAYER_KEY,
} from './constants.js';
import { createRefImage } from './ref-image.js';
import { createTouchController } from './touch.js';
import { createPanels } from './panels.js';
import { createWelcome } from './welcome.js';
import { createBriefingTour } from './briefing.js';
import { openBriefingCardModal } from './briefing-card.js';

export function createEditor(engine) {
  const { camera, canvas } = engine;
  let root = null, controls = null, map = null, world = null;
  let tool = 'raise', view = 'depth', active = false, dirty = false, onDisk = false;
  // Ana şifre bu oturumda bir kez doğru girildiyse hatırlanır (yalnız bellekte); camSave: Menü'ye geçerken kamera
  let unlockPw = null, camSave = null;
  // Katman görünürlüğü (yalnız editörde; oyunu etkilemez), sunucu durumu, son kayıt saati, taslak zamanlayıcısı
  const layers = { objects: true, grass: true, life: true, surface: true, route: true, contours: true };
  try { Object.assign(layers, JSON.parse(localStorage.getItem(LAYER_KEY) || '{}')); } catch { /* yok say */ }
  let appliedInstanceVersion = -1;
  let srvOk = null, lastSaved = null, draftT = 0, mapList = [];
  const brush = {
    radius: 8, strength: 0.5, falloff: 0.6, flatMode: 'pick', target: 10, sandType: 1,
    rampMode: 'terrain', rampFrom: 5, rampTo: 20, rampStrength: 1,
    objType: 'branching', density: 3, scaleMul: 1, eraseAll: true, on: 'any',
    lineSpacing: 2.5, lineJitter: 0.3, lineAlign: true,
    mini: true, north: true, contourStep: 3, multiSel: false,
    bendRadius: 25, pinDepth: 10, carveMode: 'channel', carveWidth: 8, carveHeight: 3, carveProfile: 'u',
    dropEdit: 'drop',
  };
  try {
    const p = JSON.parse(localStorage.getItem(PREF_KEY) || 'null');
    if (p?.brush) for (const k of Object.keys(brush)) if (typeof p.brush[k] === typeof brush[k]) brush[k] = p.brush[k];
    if (p?.tool && ALL_TOOLS.some((t) => t.id === p.tool)) tool = p.tool;
  } catch { /* tarayıcı belleği kapalı */ }
  brush.contourStep = clamp(Math.round((Number(brush.contourStep) || 3) * 2) / 2, 0.5, 25);
  const savePrefs = () => { try { localStorage.setItem(PREF_KEY, JSON.stringify({ tool, brush })); } catch { /* yok say */ } };

  const undo = [], redo = [];
  const held = new Set();
  const fwd = new THREE.Vector3(), right = new THREE.Vector3();
  let hit = null, painting = false, strokeTick = 0, strokeSeed = 0, boatDrag = null;
  let flatTarget = 0, rampDrag = null, measure = null, measuring = false;
  // Bekleyen derinlik işaretleri (iğne = tek nokta, eş derinlik çizgisi = çok nokta) ve çizilmekte olan çizgi
  let anchors = [], draft = null, escArm = 0;
  // Nesne seçimi (harita nesnelerine doğrudan başvuru), pano, sürükleme ve kutu seçimi
  // Gezinme: uçuş kamerası, dalgıç gözü, mini harita
  let wpSel = -1, wpDrag = null;
  let fly = false, flyYaw = 0, flyPitch = 0, look = null, diverPrev = null, miniTimer = 0, miniDrag = false;
  let spacePan = false;
  const cropCfg = { size: 200, ox: 0, oz: 0 };
  let cropDrag = null;
  const resetCrop = () => { if (!map) return; cropCfg.size = map.size; cropCfg.ox = 0; cropCfg.oz = 0; cropDrag = null; };
  function syncOrbitButtons() {
    if (!controls) return;
    const isPan = (tool === 'pan' || spacePan) && !fly;
    controls.mouseButtons.LEFT = isPan ? THREE.MOUSE.PAN : -1;
    canvas.classList.toggle('ed-pan', isPan);
    if (!isPan) canvas.classList.remove('ed-panning');
  }
  let sel = new Set(), clip = null, selDrag = null, boxSel = null, selRefreshT = 0, snapKey = null, snapTarget, snapT = 0;
  const ring = makeLine(0xffffff, 0.9, 97, true);
  const planeRing = makeLine(0xffd34d, 0.95, 97, true);
  const guide = makeLine(0xffd34d, 0.95, 200);
  const guide2 = makeLine(0x9ef3c6, 0.95, 4);
  const edgeA = makeLine(0xffffff, 0.45, 120), edgeB = makeLine(0xffffff, 0.45, 120);
  const HELPERS = [ring, planeRing, guide, guide2, edgeA, edgeB];
  // Seçim halkaları ve dizi işaretleri: tek LineSegments
  const segs = (() => {
    const g = new THREE.BufferGeometry(), MAX = 48000;
    g.setAttribute('position', new THREE.Float32BufferAttribute(new Float32Array(MAX * 3), 3));
    g.setDrawRange(0, 0);
    const l = new THREE.LineSegments(g, new THREE.LineBasicMaterial({ color: 0xffd34d, depthTest: false, transparent: true, opacity: 0.95 }));
    l.renderOrder = 999; l.frustumCulled = false; l.visible = false; l.userData.n = 0; l.userData.max = MAX;
    return l;
  })();
  HELPERS.push(segs);
  function segRing(x, z, r, yFn, n = 20) {
    const p = segs.geometry.attributes.position;
    if (segs.userData.n + n * 2 > segs.userData.max) return;
    for (let k = 0; k < n; k++) {
      const a0 = (k / n) * Math.PI * 2, a1 = ((k + 1) / n) * Math.PI * 2;
      const x0 = x + Math.cos(a0) * r, z0 = z + Math.sin(a0) * r, x1 = x + Math.cos(a1) * r, z1 = z + Math.sin(a1) * r;
      p.setXYZ(segs.userData.n++, x0, yFn(x0, z0), z0); p.setXYZ(segs.userData.n++, x1, yFn(x1, z1), z1);
    }
  }
  // İşaret ve taslak çizgileri için büyüyen havuz (her kare baştan kullanılır)
  const pool = [];
  let poolUsed = 0;
  function poolLine(color, opacity = 0.95) {
    let l = pool[poolUsed];
    if (!l) { l = makeLine(color, opacity, 4096); pool.push(l); HELPERS.push(l); engine.scene?.add(l); }
    poolUsed++;
    l.material.color.set(color); l.material.opacity = opacity;
    return l;
  }
  const marker = new THREE.Mesh(new THREE.ConeGeometry(0.6, 1.6, 12), new THREE.MeshBasicMaterial({ color: 0xffd34d, depthTest: false }));
  marker.rotation.x = Math.PI; marker.renderOrder = 999;
  // Kıyı girişi işareti: sarı direk + baktığı yöne (yerel -z) ok
  const entryMark = new THREE.Group();
  {
    const mat = new THREE.MeshBasicMaterial({ color: 0xffd34d });
    const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.1, 0.1, 3, 8), mat); pole.position.y = 1.5;
    const arrow = new THREE.Mesh(new THREE.ConeGeometry(0.45, 1.4, 12), mat); arrow.rotation.x = -Math.PI / 2; arrow.position.set(0, 3, -0.9);
    const ringM = new THREE.Mesh(new THREE.TorusGeometry(1, 0.08, 6, 32), mat); ringM.rotation.x = Math.PI / 2; ringM.position.y = 0.05;
    entryMark.add(pole, arrow, ringM);
  }
  // Drop-off bırakma noktası işareti: turuncu direk + teknenin baş yönüne ok
  const dropMark = new THREE.Group();
  {
    const mat = new THREE.MeshBasicMaterial({ color: 0xff9d3d });
    const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.12, 0.12, 4, 8), mat); pole.position.y = 2;
    const arrow = new THREE.Mesh(new THREE.ConeGeometry(0.55, 1.6, 12), mat); arrow.rotation.x = -Math.PI / 2; arrow.position.set(0, 4, -1);
    const ringM = new THREE.Mesh(new THREE.TorusGeometry(2.2, 0.1, 6, 40), mat); ringM.rotation.x = Math.PI / 2; ringM.position.y = 0.05;
    dropMark.add(pole, arrow, ringM);
  }
  function updateStart() {
    const e = map?.entry, d = map && !e ? map.drop : null;
    entryMark.visible = !!e;
    if (e) { entryMark.position.set(e.x, Math.max(0, world.heightAt(e.x, e.z)), e.z); entryMark.rotation.y = -e.heading * Math.PI / 180; }
    dropMark.visible = !!d;
    if (d) { dropMark.position.set(d.x, 0, d.z); dropMark.rotation.y = -d.heading * Math.PI / 180; }
    if (world?.edit?.setBoatVisible) world.edit.setBoatVisible(!e);
    else if (world?.boat) world.boat.visible = !e;
    if (!e && world?.edit) world.edit.setBoat(map.boat.x, map.boat.z, map.boat.yaw);
  }
  let depthMat = null, naturalMat = null;
  const raycaster = new THREE.Raycaster();
  const mouse = new THREE.Vector2();
  const mouseClient = { x: 0, y: 0 };
  let mouseIn = false;

  // Alt modüller: referans görüntü, mobil/dokunma, paneller/palet, başlangıç/taslak
  const refImg = createRefImage({
    getMap: () => map, getWorld: () => world, getTool: () => tool,
    setToolOnly: (t) => { tool = t; }, savePrefs, renderPanel: () => panels.renderPanel(), toast,
  });
  const ref = refImg.ref;
  const attachRef = refImg.attach, detachRef = refImg.detach, updateRef = refImg.update;
  const loadRefFile = refImg.loadFile, persistRef = refImg.persist, clearRef = refImg.clear, restoreRef = refImg.restore;

  const touch = createTouchController({
    camera, canvas, raycaster, held, fwd, brush,
    getRoot: () => root, getControls: () => controls, getMap: () => map, getWorld: () => world,
    getTool: () => tool, isActive: () => active, isFly: () => fly, isDiverPrev: () => diverPrev,
    getDraft: () => draft, setDraft: (v) => { draft = v; }, getAnchors: () => anchors, clearAnchors: () => { anchors = []; },
    hasAskCb: () => !!askCb, finishAsk: (ok) => finishAsk(ok),
    closeMenu: () => closeMenu(), renderPanel: () => panels.renderPanel(),
    onPointerDown: (e) => onPointerDown(e), onPointerMove: (e) => onPointerMove(e), onPointerUp: (e) => onPointerUp(e),
    addFlyLook: (dy, dp) => { flyYaw += dy; flyPitch = clamp(flyPitch + dp, -1.52, 1.52); },
    flyClamp: () => flyClamp(), finishDraft: () => finishDraft(), applyAnchors: () => applyAnchors(),
    cancelDrag: () => cancelDrag(), toast,
  });
  const joy = touch.joy;
  const { setupMobile, setBarHidden, closeDrawers, toggleDrawer, togglePanelPin, setupTouch, pendingEdit, mobileEdit } = touch;

  const welcome = createWelcome({
    engine,
    getRoot: () => root, getMap: () => map, getMapList: () => mapList, setMapList: (l) => { mapList = l; },
    isDirty: () => dirty, setDirty: (v) => { dirty = v; }, isOnDisk: () => onDisk, setOnDisk: (v) => { onDisk = v; },
    getUnlockPw: () => unlockPw, setUnlockPw: (v) => { unlockPw = v; },
    load: (m, s) => load(m, s), setMeta: () => setMeta(), toast, modal: (h, b, c) => modal(h, b, c),
    passwordModal: (o, cb) => passwordModal(o, cb), checkServer: () => checkServer(), groupMaps: (l) => groupMaps(l),
    closeMenu: () => closeMenu(), openById: (id, opts) => openById(id, opts), downloadMap: (m) => downloadMap(m),
    uniqueId: (n) => uniqueId(n), shortcutsDialog: () => panels.shortcutsDialog(),
    openBriefingCard: (m) => openBriefingCardModal(m, { modal, toast }),
  });
  const { pushRecent, writeDraft, clearDraft, restoreDraft, cardMenu, ctxAction, deleteFlow, renderWelcome, showOnboarding } = welcome;

  const briefing = createBriefingTour({
    camera, canvas, brush, layers,
    getRoot: () => root, getControls: () => controls, getMap: () => map, getWorld: () => world,
    getView: () => view, setView: (v) => { view = v; }, applyView: () => applyView(),
    applyLayers: () => applyLayers(), updateNavUi: () => updateNavUi(), miniDirty: (f) => miniDirty(f),
    setControlsEnabled: (on) => { if (controls) controls.enabled = on; },
    exitModesBeforeBriefing: () => { if (diverPrev) exitDiver(); if (fly) exitFly(); closeDrawers(); closeMenu(); },
    openBriefingCard: () => openBriefingCardModal(map, { modal, toast }),
    toast,
  });

  const panels = createPanels({
    engine, brush, layers, cropCfg, undo, redo, refImg, touch, welcome,
    get sel() { return sel; },
    getRoot: () => root, getMap: () => map, getTool: () => tool, getView: () => view, setView: (v) => { view = v; },
    getAnchors: () => anchors, getDraft: () => draft, getClip: () => clip, getWpSel: () => wpSel,
    getMeasure: () => measure, getMapList: () => mapList, setMapList: (l) => { mapList = l; },
    isDiverPrev: () => diverPrev,
    applyValue: (k, v) => applyValue(k, v), closeMenu: () => closeMenu(), modal: (h, b, c) => modal(h, b, c),
    save: () => save(), saveAsDialog: () => saveAsDialog(), publishDialog: () => publishDialog(),
    exportMap: () => exportMap(), confirmLeave: (n) => confirmLeave(n), closeMap: () => closeMap(),
    doAct: (a) => doAct(a), setTool: (t) => setTool(t), applyView: () => applyView(),
    setContourStep: (s) => setContourStep(s), topView: () => topView(), frameCamera: () => frameCamera(),
    toggleFly: () => toggleFly(), exitDiver: () => exitDiver(), enterDiver: () => enterDiver(),
    doUndo: (r) => doUndo(r), toggleLayer: (k) => toggleLayer(k),
    newDialog: () => newDialog(), openDialog: () => openDialog(), openById: (id) => openById(id),
  });
  const { renderPanel, renderMeasure, paintMeasure, renderLayers, renderHistory, openPalette, closePalette, bindPalette, shortcutsDialog } = panels;

  // ------------------------------------------------------------------ DOM
  function buildDom() {
    root = document.createElement('div');
    root.id = 'editor';
    root.innerHTML = `
      <header class="ed-top">
        <button class="ed-ico ed-back ed-mapbar ed-monly" data-act="closeMap" title="Haritayı kapat" aria-label="Haritayı kapat">${ico(ICON.back)}</button>
        <div class="ed-brand ed-mapbar">${LOGO}<b>${APP_NAME}</b></div>
        <div class="ed-title ed-mapbar">
          <input id="edName" class="ed-name" maxlength="48" spellcheck="false" aria-label="Harita adı" title="Harita adı — değiştirmek için tıkla">
          <span class="ed-metarow"><button id="edLock" class="ed-lock" data-act="lockInfo"></button><span id="edMeta" class="ed-meta"></span></span>
        </div>
        <div class="ed-seg ed-mapbar" id="edView" role="group" aria-label="Görünüm">
          <button data-view="depth" title="Renk bantları, eş derinlik çizgileri ve 10 m ızgara (Tab)">Derinlik</button>
          <button data-view="clear" title="Sissiz, net görünüm (Tab)">Net</button>
          <button data-view="natural" title="Oyundaki görünüm: su rengi, sis, ışık (Tab)">Doğal</button>
        </div>
        <div class="ed-dd ed-mapbar" id="edContourWrap">
          <button class="ed-cstep" id="edContourBtn" data-pop="edContourPop" aria-haspopup="menu" aria-expanded="false" title="Eş derinlik (kontur) çizgisi aralığı ve derinlik rakamları">3 m ${ico(ICON.caret)}</button>
          <div class="ed-pop ed-menu ed-cpop hidden" id="edContourPop" role="menu"></div>
        </div>
        <span class="ed-mapbar ed-icos">
        <button class="ed-ico" data-act="top" title="Üstten bak (T)">${ico(ICON.top)}</button>
        <button class="ed-ico" data-act="frame" title="Haritayı ortala (F)">${ico(ICON.frame)}</button>
        <button class="ed-ico" data-act="fly" id="edFlyBtn" title="Uçuş modu (G): sağ tık basılı bak, WASD ilerle, Q/E alçal/yüksel, Shift hızlı, tekerlek ileri/geri">${ico(ICON.fly)}</button>
        <button class="ed-ico" data-act="diver" id="edDiverBtn" title="Su altı bakışı (H): imlecin altındaki noktaya dalgıç gözüyle in, oyundaki ışık ve renklerle etrafa bak">${ico(ICON.diver)}</button>
        <button class="ed-ico" data-act="briefTour" id="edBriefBtn" title="Brifing turu: rota boyunca otomatik su altı ve üstten tur">${ico(ICON.briefTour)}</button>
        <button class="ed-ico" data-act="briefCard" id="edCardBtn" title="Brifing kartı: çok sayfalı PNG indir / paylaş / PDF yazdır">${ico(ICON.briefCard)}</button>
        <button class="ed-ico" data-act="mini" id="edMiniBtn" title="Mini harita (N)">${ico(ICON.mini)}</button>
        <div class="ed-dd"><button class="ed-ico" data-pop="edLayers" title="Katmanlar: nesneleri, Posidonia'yı, balıkları, su yüzeyini, rotayı geçici gizle">${ico(ICON.layers)}</button><div class="ed-pop ed-menu hidden" id="edLayers" role="menu"></div></div>
        </span>
        <button class="ed-go ed-mapbar" data-act="test" title="Haritayı başlangıç noktasından (tekne ya da kıyı girişi) dene">${ico(ICON.play)}Dalışı dene</button>
        <div class="ed-spacer"></div>
        <button class="ed-cmd" data-act="palette" title="Komut paleti: araç, eylem ya da harita ara (Ctrl+K)">${ico(ICON.search)}<span>Ara</span><kbd>${MOD}K</kbd></button>
        <span class="ed-mapbar ed-icos">
        <button class="ed-ico" data-act="undo" id="edUndo" title="Geri al (Ctrl+Z)">${ico(ICON.undo)}</button>
        <button class="ed-ico" data-act="redo" id="edRedo" title="Yinele (Ctrl+Shift+Z)">${ico(ICON.redo)}</button>
        <div class="ed-dd"><button class="ed-ico" data-pop="edHist" id="edHistBtn" title="Geçmiş: adımlar listesi, birine tıklayınca oraya dön">${ico(ICON.history)}</button><div class="ed-pop ed-menu ed-hist hidden" id="edHist" role="menu"></div></div>
        </span>
        <div class="ed-dd ed-mapbar">
          <button class="ed-btn" data-pop="edMenu" aria-haspopup="menu" aria-expanded="false">Dosya ${ico(ICON.caret)}</button>
          <div class="ed-pop ed-menu hidden" id="edMenu" role="menu">
            <button role="menuitem" data-act="new"><b>Yeni harita…</b><small>Boş ya da hazır şablondan başla</small></button>
            <button role="menuitem" data-act="open"><b>Haritalar…</b><small>Resmî haritaları ve Çalışmalarım'ı aç ya da sil</small></button>
            <button role="menuitem" data-act="saveas"><b>Kopyasını kaydet…</b><small>Yeni adla Çalışmalarım'a ayrı bir harita olarak sakla</small></button>
            <button role="menuitem" data-act="publish"><b>Resmî haritalara ekle…</b><small>Bu çalışmayı bölgenin resmî haritası yap (ana şifre)</small></button>
            <div class="ed-msep">Dalış brifingi</div>
            <button role="menuitem" data-act="briefTour"><b>Brifing turu</b><small>Rota boyunca su altı ve üstten otomatik tur</small></button>
            <button role="menuitem" data-act="briefCard"><b>Brifing kartı (PDF / PNG)</b><small>Harita, rota ve canlılar (yatay A4 PDF / PNG)</small></button>
            <div class="ed-msep">Dosya olarak taşı</div>
            <button role="menuitem" data-act="export"><b>Bilgisayara indir (.json)</b><small>Yedek almak ya da başkasıyla paylaşmak için</small></button>
            <button role="menuitem" data-act="import"><b>Bilgisayardan yükle (.json)</b><small>İndirilmiş bir harita dosyasını editörde aç</small></button>
          </div>
        </div>
        <button class="ed-save ed-mapbar" data-act="save" id="edSave"></button>
        <div class="ed-dd ed-mapbar ed-monly" id="edMoreWrap">
          <button class="ed-ico ed-morebtn" data-pop="edMore" aria-haspopup="menu" aria-expanded="false" title="Diğer" aria-label="Diğer">${ico(ICON.more)}</button>
          <div class="ed-pop ed-menu ed-morepop hidden" id="edMore" role="menu">
            <button role="menuitem" data-pop="edMenu"><b>Dosya</b><small>Yeni, haritalar, kopyasını kaydet, indir, yükle</small></button>
            <button role="menuitem" data-pop="edLayers"><b>Katmanlar</b><small>Nesneleri, Posidonia'yı, balıkları geçici gizle</small></button>
            <button role="menuitem" data-pop="edContourPop"><b>Eş derinlik çizgileri</b><small>Kontur aralığı ve derinlik rakamları</small></button>
            <button role="menuitem" data-pop="edHist"><b>Geçmiş</b><small>Adımlar listesi, birine dokununca oraya dön</small></button>
            <div class="ed-msep">Brifing</div>
            <button role="menuitem" data-act="briefTour"><b>Brifing turu</b><small>Rota boyunca su altı / üstten tur</small></button>
            <button role="menuitem" data-act="briefCard"><b>Brifing kartı</b><small>PNG indir, paylaş ya da PDF yazdır</small></button>
            <div class="ed-msep">Kamera</div>
            <button role="menuitem" data-act="frame"><b>Haritayı ortala</b></button>
            <button role="menuitem" data-act="fly"><b>Uçuş modu</b></button>
            <button role="menuitem" data-act="mini"><b>Mini harita</b></button>
            <button role="menuitem" data-act="north"><b>Pusula</b></button>
            <div class="ed-msep">Diğer</div>
            <button role="menuitem" data-act="palette"><b>Ara</b><small>Araç, eylem ya da harita</small></button>
            <button role="menuitem" data-pop="edQualPop"><b>Görüntü kalitesi</b><small id="edQualNow"></small></button>
            <button role="menuitem" data-act="guide"><b>Gezinme rehberi</b><small>Parmak hareketleri</small></button>
          </div>
          <div class="ed-pop ed-menu hidden" id="edQualPop" role="menu">
            <div class="ed-msep first">Görüntü kalitesi <small>kare hızı düşerse kendiliğinden azalır</small></div>
            <button role="menuitem" data-quality="high"><b>Yüksek</b><small>Tam çözünürlük, gölgeler, sık Posidonia</small></button>
            <button role="menuitem" data-quality="med"><b>Orta</b><small>Önerilen: akıcı ve net</small></button>
            <button role="menuitem" data-quality="low"><b>Düşük</b><small>Eski cihazlar ve pil tasarrufu: gölge yok</small></button>
            <div class="ed-msep">Ölçüm</div>
            <button role="menuitem" data-perf="1"><b>Performans sayacı</b><small>Kare hızı, üçgen ve çizim sayısı · aç/kapat</small></button>
          </div>
        </div>
        <button class="ed-ico ed-barhide ed-mapbar ed-monly" data-act="barHide" title="Çubuğu gizle: harita tam ekran" aria-label="Üst çubuğu gizle">${ico(ICON.chevUp)}</button>
        <button class="ed-btn ed-close ed-mapbar" data-act="closeMap" title="Haritayı kapat ve başlangıç ekranına dön">${ico(ICON.close)}Haritayı kapat</button>
      </header>
      <nav class="ed-tools" id="edTools" aria-label="Araçlar">${TOOLS.map((g) => `<div class="ed-group"><span>${g.group}</span>${g.items.map((t) => `
        <button data-tool="${t.id}" title="${esc(t.desc)}">${ico(t.icon)}<em>${t.label}</em>${t.key ? `<kbd>${t.key}</kbd>` : ''}</button>`).join('')}</div>`).join('')}
      </nav>
      <aside class="ed-panel" id="edPanel"></aside>
      <button class="ed-drawer-tab ed-tab-tools ed-monly" data-act="drawerTools" id="edToolTab" title="Araçlar" aria-label="Araçlar"></button>
      <button class="ed-drawer-tab ed-tab-panel ed-monly" data-act="drawerPanel" title="Araç ayarları" aria-label="Araç ayarları">${ico(ICON.sliders)}</button>
      <div class="ed-joy ed-monly hidden" id="edJoy">
        <div class="ed-joy-pad" id="edJoyPad"><i></i></div>
        <div class="ed-joy-side"><button class="ed-joy-x" data-act="flyExit">Çık</button><button class="ed-joy-fast" data-hold="ShiftLeft" aria-label="Hızlı yüz (basılı tut)">${ico('M4 7l6 5-6 5M12 7l6 5-6 5')}</button><button data-hold="KeyE" aria-label="Yüksel">${ico('M6 15l6-6 6 6')}</button><button data-hold="KeyQ" aria-label="Alçal">${ico('M6 9l6 6 6-6')}</button></div>
      </div>
      <button class="ed-barshow ed-monly" data-act="barShow" title="Üst çubuğu göster" aria-label="Üst çubuğu göster">${ico(ICON.chevDown)}</button>
      <div class="ed-tiltbar ed-monly" id="edTilt" title="Eğim: yukarı/aşağı sürükle" aria-label="Kamera eğimi"><i></i><span>Eğim</span></div>
      <div class="ed-applybar ed-monly hidden" id="edApply"><button class="ed-btn" data-act="mUndoPt">Sonuncuyu sil</button><button class="ed-btn" data-act="mCancel">İptal</button><button class="ed-go" data-act="mApply">Uygula</button></div>
      <footer class="ed-status"><span id="edCamD" class="ed-camd" title="Kameranın bulunduğu noktanın derinliği"></span><span id="edCursor">—</span><span class="ed-hints"><b id="edHint"></b></span><span id="edInfo" class="ed-info"></span><button class="ed-keys" data-act="keys" title="Klavye kısayolları (?)"><kbd>?</kbd>Kısayollar</button></footer>
      <div class="ed-scale" id="edScale"><i></i><span></span></div>
      <div class="ed-pal hidden" id="edPal"><div class="ed-palbox" role="dialog" aria-label="Komut paleti">${ico(ICON.search)}<input id="edPalIn" placeholder="Araç, eylem ya da harita ara…" spellcheck="false" autocomplete="off"><ul id="edPalList" role="listbox"></ul></div></div>
      <div class="ed-ctx hidden" id="edCtx" role="menu"></div>
      <div class="ed-north" id="edNorth" title="Pusula">
        <div class="ed-north-dial">${ico(ICON.north)}<span>K</span></div>
        <small id="edNorthDeg"></small>
        <button class="ed-northclose" data-act="north" title="Pusulayı gizle" aria-label="Pusulayı gizle">${ico(ICON.close)}</button>
      </div>
      <button class="ed-northshow" data-act="north" title="Pusulayı göster" aria-label="Pusulayı göster">${ico(ICON.north)}</button>
      <div class="ed-tip hidden" id="edTip"></div>
      <div class="ed-toast" id="edToast"></div>
      <div class="ed-lbls" id="edLbls"></div>
      <div class="ed-handles hidden" id="edCropHandles">
        <button class="ed-ch" data-edge="N" title="Kuzey kenarını sürükle"><i></i><span>Kuzey</span></button>
        <button class="ed-ch" data-edge="S" title="Güney kenarını sürükle"><i></i><span>Güney</span></button>
        <button class="ed-ch" data-edge="W" title="Batı (sol) kenarını sürükle"><i></i><span>Batı</span></button>
        <button class="ed-ch" data-edge="E" title="Doğu (sağ) kenarını sürükle"><i></i><span>Doğu</span></button>
      </div>
      <div class="ed-box hidden" id="edBox"></div>
      <div class="ed-mini" id="edMini" title="Tıkla ya da sürükle: kamerayı oraya götür"><canvas id="edMiniBase" width="256" height="256"></canvas><canvas id="edMiniOv"></canvas><button class="ed-miniclose ed-monly" data-act="mini" aria-label="Mini haritayı gizle">${ico(ICON.close)}</button></div>
      <button class="ed-minishow ed-monly" data-act="mini" title="Mini haritayı göster" aria-label="Mini haritayı göster">${ico(ICON.mini)}</button>
      <div class="ed-depthchip ed-monly" id="edDepthChip" aria-live="off"><b></b><small></small></div>
      <div class="ed-flyhud hidden" id="edFlyHud"></div>
      <div class="ed-brief hidden" id="edBrief" role="region" aria-label="Dalış brifingi turu"></div>
      <div class="ed-ask hidden" id="edAsk"><label for="edAskIn">Derinlik</label><input id="edAskIn" type="number" step="0.5" min="-5" max="400"><span>m</span><small>Enter: tamam · Esc: vazgeç</small></div>
      <section class="ed-welcome hidden" id="edWelcome" aria-label="Başlangıç"></section>
      <div class="ed-load hidden" id="edLoad" role="status" aria-live="polite"><div class="ed-load-box"><span class="ed-spin" aria-hidden="true"></span><b id="edLoadTitle">Harita yükleniyor…</b><small id="edLoadSub"></small></div></div>
      <div class="ed-modal hidden" id="edModal"></div>
      <input type="file" id="edFile" accept=".json,application/json" hidden>
      <input type="file" id="edImg" accept="image/*" hidden>`;
    document.body.appendChild(root);
    root.addEventListener('click', onClick);
    if (isMobile) setupMobile();
    setupTouch();
    $('#edName', root).addEventListener('input', (e) => { map.name = e.target.value; dirty = true; setMeta(); });
    $('#edName', root).addEventListener('keydown', (e) => { if (e.key === 'Enter') e.target.blur(); });
    $('#edFile', root).addEventListener('change', onImport);
    const mini = $('#edMiniOv', root);
    miniOverlay = mini;
    new ResizeObserver(([{ contentRect }]) => {
      miniWidth = Math.round(contentRect.width);
      miniHeight = Math.round(contentRect.height);
    }).observe(mini);
    // Mobilde mini harita yalnız gösterir (dokununca gitmez; üstünden parmakla bakılır)
    mini.addEventListener('pointerdown', (e) => { if (isMobile || e.button !== 0 || e.target.closest('.ed-miniclose')) return; e.preventDefault(); e.stopPropagation(); miniDrag = true; try { mini.setPointerCapture(e.pointerId); } catch { /* yapay olay */ } miniGo(e); });
    mini.addEventListener('pointermove', (e) => { if (miniDrag) miniGo(e); });
    const miniEnd = () => { miniDrag = false; };
    mini.addEventListener('pointerup', miniEnd); mini.addEventListener('pointercancel', miniEnd);
    const askIn = $('#edAskIn', root);
    askIn.addEventListener('keydown', (e) => {
      e.stopPropagation();
      if (e.key === 'Enter') { e.preventDefault(); finishAsk(true); } else if (e.key === 'Escape') { e.preventDefault(); finishAsk(false); }
    });
    askIn.addEventListener('blur', () => { if (askCb) finishAsk(true); });
    bindPalette();
    $('#edCropHandles', root).addEventListener('pointerdown', (e) => {
      const btn = e.target.closest('[data-edge]');
      if (!btn || e.button !== 0 || !active || tool !== 'crop') return;
      e.preventDefault(); e.stopPropagation();
      onPointerMove(e);
      const p = pickPlaneY0();
      if (!p) return;
      cropDrag = { mode: btn.dataset.edge, sx: p.x, sz: p.z, ox: cropCfg.ox, oz: cropCfg.oz, size: cropCfg.size };
    });
    $('#edImg', root).addEventListener('change', (e) => { const f = e.target.files[0]; e.target.value = ''; if (f) loadRefFile(f); });
  }

  function toast(msg, kind = '') {
    const t = $('#edToast', root);
    t.textContent = msg; t.className = 'ed-toast on ' + kind;
    clearTimeout(toast.tm); toast.tm = setTimeout(() => (t.className = 'ed-toast'), 2800);
  }

  function setMeta() {
    if (!map) return;
    const nm = $('#edName', root);
    if (document.activeElement !== nm) nm.value = map.name;
    const off = !!map.official, lk = $('#edLock', root);
    lk.className = 'ed-lock' + (off ? (unlockPw ? ' open' : ' shut') : ' work');
    lk.innerHTML = off ? `${ico(unlockPw ? ICON.unlock : ICON.lock)}Resmî${unlockPw ? ' · kilit açık' : ''}` : 'Çalışmalarım';
    if (engine.staticHosting) lk.title = off ? 'Resmî harita — bir kopyasını tarayıcına kaydedebilirsin.' : 'Çalışman bu tarayıcıda saklanır.';
    else lk.title = off ? (unlockPw ? 'Resmî harita — bu oturumda ana şifre girildi, Kaydet doğrudan üzerine yazar' : 'Resmî harita — üzerine kaydetmek ana şifre ister; değişiklikleri Kopyasını kaydet ile Çalışmalarım\'a alabilirsin')
      : 'Senin çalışman — serbestçe kaydedilir. Dosya → Resmî haritalara ekle ile bölgenin resmî haritası yapılabilir.';
    $('#edMeta', root).textContent = `${M.regionLabel(map.region)} · ${map.size} × ${map.size} m · ${map.objects.length} nesne`;
    const sb = $('#edSave', root);
    sb.classList.toggle('dirty', dirty);
    sb.innerHTML = (off && !unlockPw ? ico(ICON.lock) : '') + (dirty ? '<i></i>Kaydet' : onDisk ? `${ico(ICON.check)}Kaydedildi` : 'Kaydet');
    sb.title = engine.staticHosting ? lk.title : off && !unlockPw ? `Resmî harita: maps/${map.id}.json üzerine kaydetmek ana şifre ister (Ctrl+S)` : `maps/${map.id}.json dosyasına kaydeder (Ctrl+S)`;
    root.querySelector('[data-act="publish"]')?.classList.toggle('hidden', off || engine.staticHosting);
    setInfo();
    miniDirty();
  }
  function updateUndoUi() {
    if (!root) return;
    $('#edUndo', root).disabled = !undo.length;
    $('#edRedo', root).disabled = !redo.length;
    $('#edHistBtn', root).disabled = !undo.length && !redo.length;
    if (!$('#edHist', root).classList.contains('hidden')) renderHistory();
  }

  // ------------------------------------------------------------------ paneller
  // ------------------------------------------------------------------ panel değer uygulaması
  let waterTimer = 0;
  const REPANEL = new Set(['eraseAll', 'flatMode', 'rampMode', 'carveMode', 'dropEdit']);
  function applyValue(k, v) {
    if (k === 'routeVisible') {
      layers.route = !!v;
      try { localStorage.setItem(LAYER_KEY, JSON.stringify(layers)); } catch { /* yok say */ }
      applyLayers();
      const hidden = LAYERS.filter(([key]) => !layers[key]).length;
      $('[data-pop="edLayers"]', root)?.classList.toggle('on', hidden > 0);
      return;
    }
    if (k === 'routeLoop' || k === 'wpNote') {
      const R = map.route, p = R?.pts[wpSel];
      if (!R || (k === 'wpNote' && !p)) return;
      snapCoalesce(k, k === 'wpNote' ? p : R);
      if (k === 'routeLoop') R.loop = !!v;
      else {
        const value = String(v).trim().slice(0, 60);
        if (value) p.n = value; else delete p.n;
        const label = $(`[data-act="wpPick"][data-i="${wpSel}"] span`, root);
        if (label) label.textContent = value || (wpSel === 0 ? 'Başlangıç' : 'Nokta');
      }
      dirty = true; setMeta();
      if (k === 'routeLoop') renderPanel();
      return;
    }
    if (k === 'selLift') {
      const o = [...sel][0];
      if (!o) return;
      snapCoalesce(k, o);
      M.setObjectLift(o, v);
      objectsChanged(true);
      return;
    }
    if (k === 'selRot' || k === 'selScale' || k === 'selPitch' || k === 'selRoll') {
      const o = [...sel][0];
      if (!o) return;
      snapCoalesce(k, o);
      const radians = Math.PI / 180;
      if (k === 'selRot') o.r = Math.round(((M.OBJECTS[o.t].tilt ? 90 : 0) - v) * radians * 1000) / 1000;
      else if (k === 'selScale') o.s = v;
      else if (k === 'selPitch') M.setObjectTilt(o, v * radians, o.roll);
      else M.setObjectTilt(o, o.pitch, v * radians);
      objectsChanged(true);
      return;
    }
    if (k === 'cropSize' || k === 'cropX' || k === 'cropZ') {
      if (k === 'cropSize') cropCfg.size = clamp(Math.round(v), M.MIN_SIZE, M.MAX_SIZE);
      else if (k === 'cropX') cropCfg.ox = clamp(Math.round(v), -250, 250);
      else if (k === 'cropZ') cropCfg.oz = clamp(Math.round(v), -250, 250);
      renderPanel();
      return;
    }
    if (k in brush) { brush[k] = v; savePrefs(); if (REPANEL.has(k)) renderPanel(); return; }
    if (k.startsWith('ref')) {
      const f = { refOn: 'on', refOpacity: 'opacity', refSize: 'size', refX: 'x', refZ: 'z', refRot: 'rot' }[k];
      ref[f] = v; updateRef(); persistRef(false);
      return;
    }
    dirty = true;
    const w = map.water;
    let sunChanged = false;
    const syncSun = () => {
      const sol = M.solarPositionTurkey(w.sunDate || '2026-07-15', w.sunTime || '11:30', map.region);
      w.sunElev = sol.elev; w.sunAz = sol.az;
      sunChanged = true;
    };
    if (k === 'boatHeading') { map.boat.yaw = (90 - v) * Math.PI / 180; world.edit.setBoat(map.boat.x, map.boat.z, map.boat.yaw); }
    else if (k === 'entryHeading' && map.entry) { map.entry.heading = v; updateStart(); }
    else if (k === 'dropHeading' && map.drop) { map.drop.heading = v; updateStart(); }
    else if (k === 'startMode') {
      snapshot();
      if (v === 'shore' && !map.entry) {
        map.entry = M.cleanEntry({ x: map.boat.x, z: map.boat.z, heading: M.yawToHeading(map.boat.yaw) });
        map.drop = null;
        toast('Kıyı girişi tekne yerine kondu; tıklayarak plajın önüne taşı');
      } else if (v === 'drop' && (map.entry || !map.drop)) {
        map.entry = null;
        const h = M.yawToHeading(map.boat.yaw), y = M.headingToYaw(h), lim = map.size / 2 - 2;
        map.drop = M.cleanEntry({ x: Math.max(-lim, Math.min(lim, map.boat.x + Math.cos(y) * 40)), z: Math.max(-lim, Math.min(lim, map.boat.z - Math.sin(y) * 40)), heading: h });
        brush.dropEdit = 'drop';
        toast('Bırakma noktası teknenin 40 m önüne kondu; tıklayarak dalışın başladığı yere (şamandıra) taşı');
      } else if (v === 'boat') { map.entry = null; map.drop = null; }
      updateStart(); setMeta(); renderPanel();
    }
    else if (k === 'sunDate' || k === 'sunTime') {
      w[k] = String(v || '');
      if (!w.sunDate) w.sunDate = '2026-07-15';
      if (!w.sunTime) w.sunTime = '11:30';
      syncSun();
      if (tool === 'water') renderPanel();
    }
    else if (k === 'speed' || k === 'heading') w.current[k] = v;
    else if (k in w) w[k] = v;
    else if (k === 'detail') { map.terrain.detail = v; clearTimeout(waterTimer); waterTimer = setTimeout(() => world.edit.refreshTerrain([0, 0, map.res - 1, map.res - 1]), 250); }
    else if (k === 'rockTone') { map.terrain.rockTone = v; rebuild(); }
    else if (k === 'rocksFollowSlope') { snapshot(); map.terrain.rocksFollowSlope = !!v; world.edit.refreshObjects(true); setMeta(); }
    else if (k === 'sandTone') { map.terrain.sandTone = v; world.edit.refreshTerrain([0, 0, map.res - 1, map.res - 1]); }
    else if (k === 'fish') { map.life.fish = v; clearTimeout(waterTimer); waterTimer = setTimeout(rebuild, 400); }
    else if (k === 'ecosystem') { map.life.ecosystem = v; lifeChanged(); }
    else if (k.startsWith('sptg:') || k.startsWith('splv:')) {
      const id = k.slice(5), sp = lifeSel();
      if (k.startsWith('splv:')) sp[id] = +v;
      else sp[id] = v ? Math.max(1, SP.suggestSpecies(map)[id] || (SP.RESIDENTS[id] ? 1 : 2)) : 0;
      lifeChanged();
    }
    else if (k === 'biolum') map.life.biolum = v;
    else if (k === 'farBoat') { map.farBoat = !!v; clearTimeout(waterTimer); waterTimer = setTimeout(rebuild, 400); }
    else if (k === 'kind' || k === 'description') map[k] = v;
    else if (k === 'region') { map.region = v || null; if (w.sunDate || w.sunTime) syncSun(); }
    if (k in w || k === 'speed' || k === 'heading' || sunChanged) {
      engine.registerMap(map);
      engine.applyOptics(view);
      if (sunChanged || ['sunElev', 'sunAz', 'waves', 'particles'].includes(k)) { clearTimeout(waterTimer); waterTimer = setTimeout(rebuild, 450); }
    }
    setMeta();
  }

  // ------------------------------------------------------------------ canlılar
  // İlk elle değişiklikte öneri listesi haritaya kopyalanır; eski turtle/invasives bayrakları listeye geçmiş olur.
  function lifeSel() {
    if (!map.life.species) {
      map.life.species = SP.suggestSpecies(map);
      delete map.life.turtle; delete map.life.invasives;
    }
    return map.life.species;
  }
  function lifeChanged() {
    dirty = true; setMeta();
    if (tool === 'life') renderPanel();
    clearTimeout(waterTimer); waterTimer = setTimeout(rebuild, 250);
  }

  // ------------------------------------------------------------------ sahne
  function rebuild() {
    engine.registerMap(map);
    for (const l of HELPERS) l.removeFromParent();
    marker.removeFromParent(); entryMark.removeFromParent(); dropMark.removeFromParent();
    detachRef();
    world = engine.buildScene('map:' + map.id);
    engine.scene.add(...HELPERS, marker, entryMark, dropMark);
    updateStart();
    naturalMat = world.edit.terrainMat;
    if (!depthMat) depthMat = depthMaterial();
    attachRef();
    applyView();
    applyLayers();
  }

  function applyView() {
    if (!world) return;
    world.edit.terrain.material = view === 'depth' ? depthMat : naturalMat;
    depthMat.uniforms.uStep.value = brush.contourStep;
    depthMat.uniforms.uHalf.value = map.size / 2;
    engine.applyOptics(view);
    root?.querySelectorAll('[data-view]').forEach((b) => b.classList.toggle('on', b.dataset.view === view));
    updateContourUi();
  }

  function frameCamera(top = false) {
    if (diverPrev) exitDiver();
    if (fly) exitFly();
    const st = M.stats(map);
    const ty = -Math.max(0, st.meanDepth);
    controls.target.set(0, ty, 0);
    const d = map.size * 0.75;
    if (top) camera.position.set(0, ty + d * 1.1, 0.01);
    else camera.position.set(0, ty + d * 0.55, d * 0.75);
    camera.lookAt(controls.target);
    controls.update();
  }

  function topView() {
    if (diverPrev) exitDiver();
    if (fly) exitFly();
    const t = controls.target, dist = camera.position.distanceTo(t);
    camera.position.set(t.x, t.y + dist, t.z + 0.01);
    controls.update();
  }

  function focusOn(x, z, dist = 40) {
    if (diverPrev) exitDiver();
    if (fly) exitFly();
    const y = M.baseHeight(map, x, z);
    const off = camera.position.clone().sub(controls.target).setLength(dist);
    controls.target.set(x, y, z);
    camera.position.copy(controls.target).add(off);
    controls.update();
  }

  // ------------------------------------------------------------------ gezinme: uçuş, dalgıç gözü, mini harita
  function enterFly() {
    if (fly) return;
    fly = true;
    controls.enabled = false;
    camera.getWorldDirection(fwd);
    flyYaw = Math.atan2(-fwd.x, -fwd.z); flyPitch = Math.asin(clamp(fwd.y, -1, 1));
    camera.rotation.order = 'YXZ';
    syncOrbitButtons();
    updateNavUi();
  }
  function exitFly() {
    if (!fly) return;
    fly = false; look = null;
    camera.getWorldDirection(fwd);
    if (controls) {
      // Yörünge merkezi: bakılan zemin noktası (yoksa 25 m ileri)
      const save = mouse.clone(); mouse.set(0, 0);
      const p = pick(); mouse.copy(save);
      const d = p ? Math.min(camera.position.distanceTo(p), 400) : 25;
      controls.target.copy(camera.position).addScaledVector(fwd, Math.max(3, d));
      controls.enabled = true;
    }
    camera.rotation.order = 'XYZ';
    syncOrbitButtons();
    controls?.update();
    updateNavUi();
  }
  function toggleFly() { if (diverPrev) return exitDiver(); if (fly) exitFly(); else { enterFly(); toast(isMobile ? 'Uçuş: parmakla bak · joystick ile ilerle · iki parmakla ileri/geri' : 'Uçuş: sağ tık basılı bak · WASD ilerle · Q/E alçal/yüksel · Shift hızlı · G çık'); } }
  function enterDiver() {
    if (diverPrev) return exitDiver();
    const p = hit && mouseIn ? hit : (() => { const t = controls.target; return new THREE.Vector3(t.x, world.surfaceAt(t.x, t.z), t.z); })();
    if (world.surfaceAt(p.x, p.z) > -1.2) return toast('Burası su altı bakışı için fazla sığ', 'bad');
    camera.getWorldDirection(fwd);
    diverPrev = { pos: camera.position.clone(), target: controls.target.clone(), view, fly };
    if (!fly) enterFly();
    const g = world.surfaceAt(p.x, p.z);
    camera.position.set(p.x - Math.sin(flyYaw) * -2.5, Math.min(-0.6, g + 1.7), p.z - Math.cos(flyYaw) * -2.5);
    flyPitch = -0.15;
    view = 'natural'; applyView();
    updateNavUi();
    toast(`Su altı bakışı · ${(-camera.position.y).toFixed(1)} m · ${isMobile ? 'joystick ile yüz · parmakla bak' : 'WASD yüz · sağ tık bak · H çık'}`);
  }
  function exitDiver() {
    if (!diverPrev) return;
    const d = diverPrev; diverPrev = null;
    fly = true; exitFly();
    camera.position.copy(d.pos); controls.target.copy(d.target); controls.update();
    view = d.view; applyView();
    if (d.fly) enterFly();
    updateStart();
    updateNavUi();
  }
  function updateNavUi() {
    if (!root) return;
    $('#edFlyBtn', root).classList.toggle('on', fly && !diverPrev);
    $('#edDiverBtn', root).classList.toggle('on', !!diverPrev);
    $('#edBriefBtn', root)?.classList.toggle('on', briefing.active);
    $('#edMiniBtn', root).classList.toggle('on', brush.mini);
    $('#edMini', root).classList.toggle('hidden', !brush.mini);
    $('#edNorth', root).classList.toggle('hidden', !brush.north);
    const hud = $('#edFlyHud', root);
    hud.classList.toggle('hidden', !fly || isMobile || briefing.active);
    root.classList.toggle('ed-flying', fly);
    root.classList.toggle('ed-mini-off', !brush.mini);
    root.classList.toggle('ed-north-off', !brush.north);
    if (!fly) {
      held.delete('ShiftLeft');
      root.querySelectorAll('[data-hold].on').forEach((b) => b.classList.remove('on'));
    }
    $('#edJoy', root).classList.toggle('hidden', !fly || briefing.active);
    hud.innerHTML = diverPrev ? '<b>Su altı bakışı</b> WASD yüz · Q/E alçal/yüksel · sağ tık bak · Shift hızlı · <kbd>H</kbd> çık'
      : '<b>Uçuş</b> WASD ilerle · Q/E alçal/yüksel · sağ tık bak · tekerlek ileri/geri · Shift hızlı · <kbd>G</kbd> çık';
  }
  function flyStep(dt) {
    const c = camera.position, H = world.surfaceAt;
    const ground = H(c.x, c.z), alt = c.y - ground;
    let sp = diverPrev ? 2.2 : clamp(Math.max(alt, 2) * 0.9, 4, 90);
    if (held.has('ShiftLeft') || held.has('ShiftRight')) sp *= 3;
    camera.rotation.set(flyPitch, flyYaw, 0);
    camera.getWorldDirection(fwd);
    right.set(Math.cos(flyYaw), 0, -Math.sin(flyYaw));
    const f = clamp((held.has('KeyW') ? 1 : 0) - (held.has('KeyS') ? 1 : 0) - joy.y, -1, 1), r = clamp((held.has('KeyD') ? 1 : 0) - (held.has('KeyA') ? 1 : 0) + joy.x, -1, 1), u = (held.has('KeyE') ? 1 : 0) - (held.has('KeyQ') ? 1 : 0);
    c.addScaledVector(fwd, f * sp * dt).addScaledVector(right, r * sp * dt);
    c.y += u * sp * dt;
    flyClamp();
  }
  function flyClamp() {
    const c = camera.position, lim = map.size / 2 + 150;
    c.x = clamp(c.x, -lim, lim); c.z = clamp(c.z, -lim, lim);
    let g = world.surfaceAt(c.x, c.z);
    for (let k = 0; k < 6; k++) { const a = (k / 6) * Math.PI * 2; g = Math.max(g, world.surfaceAt(c.x + Math.cos(a) * 0.8, c.z + Math.sin(a) * 0.8)); }
    c.y = clamp(c.y, g + (diverPrev ? 0.5 : 0.8), diverPrev ? -0.4 : 900);
  }

  // Mini harita & kontur ayarları
  let contourPts = [];
  function fmtStep(v) { return Number.isInteger(v) ? `${v}` : `${v.toFixed(1)}`; }
  function updateContourUi() {
    if (!root) return;
    const wrap = $('#edContourWrap', root), btn = $('#edContourBtn', root);
    if (!wrap || !btn) return;
    wrap.classList.toggle('hidden', view !== 'depth');
    btn.innerHTML = `${fmtStep(brush.contourStep)} m ${ico(ICON.caret)}`;
    btn.classList.toggle('muted', !layers.contours);
  }
  function setContourStep(v) {
    const step = clamp(Math.round((Number(v) || 3) * 2) / 2, 0.5, 25);
    if (step === brush.contourStep && depthMat?.uniforms.uStep.value === step) return;
    brush.contourStep = step;
    savePrefs();
    if (depthMat) depthMat.uniforms.uStep.value = step;
    rebuildContourLabels();
    if (brush.mini) drawMiniBase();
    updateContourUi();
    if (!$('#edContourPop', root)?.classList.contains('hidden')) renderContourPop();
  }
  function renderContourPop() {
    const pop = $('#edContourPop', root);
    if (!pop) return;
    const cur = brush.contourStep;
    pop.innerHTML = `<div class="ed-msep first">Kontur aralığı <small>${fmtStep(cur)} m</small></div>
      <div class="ed-cpresets">${CONTOUR_PRESETS.map((v) => `<button data-cstep="${v}" class="${cur === v ? 'on' : ''}">${v} m</button>`).join('')}</div>
      <label class="ed-ccustom"><span>Özel aralık</span><input id="edContourIn" type="number" min="0.5" max="25" step="0.5" value="${cur}"><em>m</em></label>
      <div class="ed-msep"></div>
      <button class="ed-lyr${layers.contours ? '' : ' off'}" data-layer="contours" role="menuitemcheckbox" aria-checked="${layers.contours}">${ico(layers.contours ? ICON.eye : ICON.eyeOff)}<span><b>Derinlik rakamları</b><small>Çizgiler üstünde metre etiketi</small></span></button>`;
    const inp = $('#edContourIn', pop);
    const commit = () => { if (inp.value !== '' && Number.isFinite(+inp.value)) setContourStep(+inp.value); };
    inp.addEventListener('change', commit);
    inp.addEventListener('keydown', (e) => { e.stopPropagation(); if (e.key === 'Enter') { commit(); closeMenu(); } else if (e.key === 'Escape') closeMenu(); });
  }
  function rebuildContourLabels() {
    contourPts = [];
    if (!map) return;
    const st = M.stats(map);
    const step = clamp(Number(brush.contourStep) || 3, 0.5, 25);
    const n = map.res, half = map.size / 2, c = map.size / (n - 1);
    // 2 geçişli yumuşatma (gölgelendiricideki aContourD ile eşleşir)
    let cur = new Float32Array(n * n), tmp = new Float32Array(n * n);
    for (let k = 0; k < n * n; k++) cur[k] = -map.heights[k];
    for (let pass = 0; pass < 2; pass++) {
      for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) {
        const l = Math.max(0, i - 1), r = Math.min(n - 1, i + 1), u = Math.max(0, j - 1), d = Math.min(n - 1, j + 1);
        tmp[j * n + i] = (cur[j * n + i] * 4 + cur[j * n + l] + cur[j * n + r] + cur[u * n + i] + cur[d * n + i]) * 0.125;
      }
      const sw = cur; cur = tmp; tmp = sw;
    }
    const kMin = Math.max(1, Math.ceil(Math.max(0.5, st.minDepth) / step));
    const kMax = Math.floor(st.maxDepth / step);
    const sameDist = Math.max(72, map.size * 0.38), anyDist = Math.max(22, map.size * 0.095);
    const maxPerLevel = 2;
    const levels = [];
    for (let k = kMin; k <= kMax; k++) levels.push({ k, d: +(k * step).toFixed(1) });
    // Önce ana (5. kat) çizgiler, sonra 2. katlar, sonra ara çizgiler — yakınlaşınca ara değerler eklenir
    const prioOf = (k) => (k % 5 === 0 ? 3 : k % 2 === 0 ? 2 : 1);
    levels.sort((a, b) => (prioOf(b.k) - prioOf(a.k)) || (a.k - b.k));
    const stride = Math.max(1, Math.round(n / 110));
    const margin = Math.max(3, Math.round(n * 0.05));
    for (const { k, d } of levels) {
      const same = [];
      const maj = k % 5 === 0;
      for (let j = margin; j < n - margin - stride; j += stride) {
        for (let i = margin; i < n - margin - stride; i += stride) {
          const v0 = cur[j * n + i], vx = cur[j * n + i + stride], vz = cur[(j + stride) * n + i];
          let x = null, z = null;
          if ((v0 - d) * (vx - d) <= 0 && Math.abs(vx - v0) > 0.04) {
            const t = (d - v0) / (vx - v0);
            x = -half + (i + t * stride) * c; z = -half + j * c;
          } else if ((v0 - d) * (vz - d) <= 0 && Math.abs(vz - v0) > 0.04) {
            const t = (d - v0) / (vz - v0);
            x = -half + i * c; z = -half + (j + t * stride) * c;
          }
          if (x === null) continue;
          if (same.some((p) => Math.hypot(p.x - x, p.z - z) < sameDist)) continue;
          if (contourPts.some((p) => Math.hypot(p.x - x, p.z - z) < anyDist)) continue;
          const pt = { x, y: -d + 0.2, z, text: `${fmtStep(d)}m`, cls: maj ? 'ct maj' : 'ct' };
          same.push(pt); contourPts.push(pt);
          if (same.length >= maxPerLevel || contourPts.length >= 56) break;
        }
        if (same.length >= maxPerLevel || contourPts.length >= 56) break;
      }
      if (contourPts.length >= 56) break;
    }
  }
  function miniDirty(now = false) {
    clearTimeout(miniTimer);
    if (!brush.mini && !layers.contours) return;
    miniTimer = setTimeout(() => { if (brush.mini) drawMiniBase(); rebuildContourLabels(); }, now ? 0 : 400);
  }
  function drawMiniBase() {
    if (!map || !root) return;
    const cv = $('#edMiniBase', root), img = M.previewRGBA(map, { size: cv.width, mode: 'depth', contourStep: brush.contourStep, grid: 50, objects: true });
    cv.getContext('2d').putImageData(new ImageData(img.data, img.width, img.height), 0, 0);
  }
  let miniOverlay, miniWidth = 0, miniHeight = 0;
  const miniDrawn = { rotation: new THREE.Quaternion() };
  function drawMiniOverlay() {
    const cv = miniOverlay, W = miniWidth, Hh = miniHeight;
    if (!brush.mini || !W || !Hh) return;
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    const c = camera.position, target = fly ? null : controls.target, diving = !!diverPrev;
    const angle = (camera.fov * camera.aspect * Math.PI) / 360;
    if (miniDrawn.W === W && miniDrawn.Hh === Hh && miniDrawn.dpr === dpr && miniDrawn.size === map.size
      && miniDrawn.x === c.x && miniDrawn.z === c.z && miniDrawn.angle === angle && miniDrawn.rotation.equals(camera.quaternion)
      && miniDrawn.tx === target?.x && miniDrawn.tz === target?.z && miniDrawn.diving === diving) return;
    Object.assign(miniDrawn, { W, Hh, dpr, size: map.size, x: c.x, z: c.z, angle, tx: target?.x, tz: target?.z, diving });
    miniDrawn.rotation.copy(camera.quaternion);
    const width = Math.round(W * dpr), height = Math.round(Hh * dpr);
    if (cv.width !== width || cv.height !== height) { cv.width = width; cv.height = height; }
    const g = cv.getContext('2d');
    g.setTransform(dpr, 0, 0, dpr, 0, 0); g.clearRect(0, 0, W, Hh);
    const S = map.size, X = (x) => (x / S + 0.5) * W, Z = (z) => (z / S + 0.5) * Hh;
    camera.getWorldDirection(fwd);
    const yaw = Math.atan2(fwd.x, -fwd.z), L = 26;
    // görüş kamaası
    g.beginPath(); g.moveTo(X(c.x), Z(c.z));
    g.arc(X(c.x), Z(c.z), L, yaw - angle - Math.PI / 2, yaw + angle - Math.PI / 2); g.closePath();
    g.fillStyle = 'rgba(255,255,255,.18)'; g.fill(); g.strokeStyle = 'rgba(255,255,255,.55)'; g.lineWidth = 1; g.stroke();
    if (target) { g.strokeStyle = '#ffd34d'; g.beginPath(); g.arc(X(target.x), Z(target.z), 4, 0, Math.PI * 2); g.stroke(); }
    g.fillStyle = diving ? '#7fe3ff' : '#fff'; g.beginPath(); g.arc(X(c.x), Z(c.z), 3.5, 0, Math.PI * 2); g.fill();
    g.strokeStyle = 'rgba(0,0,0,.6)'; g.stroke();
  }
  function miniGo(e) {
    const r = viewRect($('#edMiniOv', root)), p = viewPoint(e);
    const x = ((p.x - r.left) / r.width - 0.5) * map.size, z = ((p.y - r.top) / r.height - 0.5) * map.size;
    if (fly) {
      const c = camera.position, alt = c.y - world.surfaceAt(c.x, c.z);
      c.x = x; c.z = z; c.y = world.surfaceAt(x, z) + alt; flyClamp();
    } else {
      const t = controls.target, dx = x - t.x, dz = z - t.z;
      t.x += dx; t.z += dz; camera.position.x += dx; camera.position.z += dz;
      const ny = world.surfaceAt(t.x, t.z), dy = ny - t.y; t.y += dy; camera.position.y += dy;
      controls.update();
    }
  }

  // ------------------------------------------------------------------ fare
  function pick() {
    if (!world || !map) return null;
    raycaster.setFromCamera(mouse, camera);
    const o = raycaster.ray.origin, d = raycaster.ray.direction;
    const H = world.surfaceAt, lim = map.size / 2 + 60;
    let t = 0.2, prev = 0;
    const above = (tt) => { const x = o.x + d.x * tt, z = o.z + d.z * tt; return o.y + d.y * tt - H(x, z); };
    if (above(t) < 0) return null;
    while (t < 2000) {
      const step = Math.max(0.25, t * 0.008);
      prev = t; t += step;
      const x = o.x + d.x * t, z = o.z + d.z * t;
      if (Math.abs(x) > lim * 3 || Math.abs(z) > lim * 3) return null;
      if (above(t) < 0) {
        let a = prev, b = t;
        for (let k = 0; k < 12; k++) { const mdl = (a + b) / 2; if (above(mdl) < 0) b = mdl; else a = mdl; }
        const p = new THREE.Vector3(o.x + d.x * b, 0, o.z + d.z * b);
        p.y = H(p.x, p.z);
        return p;
      }
    }
    return null;
  }

  const drape = (ax, az, bx, bz, n, off = 0.25) => {
    const pts = [];
    for (let k = 0; k <= n; k++) { const x = ax + (bx - ax) * k / n, z = az + (bz - az) * k / n; pts.push([x, world.surfaceAt(x, z) + off, z]); }
    return pts;
  };
  const circle = (cx, cz, r, yFn) => {
    const pts = [];
    for (let k = 0; k < 96; k++) { const a = (k / 96) * Math.PI * 2, x = cx + Math.cos(a) * r, z = cz + Math.sin(a) * r; pts.push([x, yFn(x, z), z]); }
    return pts;
  };
  function rampHeights(a, b) {
    return brush.rampMode === 'manual' ? [-brush.rampFrom, -brush.rampTo] : [a.h, M.baseHeight(map, b.x, b.z)];
  }

  const drapePts = (pts, off = 0.25) => pts.map(([x, z]) => [x, world.surfaceAt(x, z) + off, z]);
  const offsetPts = (pts, d) => pts.map(([x, z], k) => {
    const a = pts[Math.max(0, k - 1)], b = pts[Math.min(pts.length - 1, k + 1)];
    const dx = b[0] - a[0], dz = b[1] - a[1], L = Math.hypot(dx, dz) || 1;
    return [x - dz / L * d, z + dx / L * d];
  });
  // Yatay düzlem (y=0) ışın kesişimi: kırpma tutamaçlarını harita dışına sürüklerken de çalışır
  function pickPlaneY0() {
    raycaster.setFromCamera(mouse, camera);
    const o = raycaster.ray.origin, d = raycaster.ray.direction;
    if (Math.abs(d.y) < 1e-4) return null;
    const t = -o.y / d.y;
    if (t <= 0 || t > 4000) return null;
    return { x: o.x + d.x * t, z: o.z + d.z * t };
  }
  function updateCropHandles(show) {
    const box = $('#edCropHandles', root);
    if (!box) return;
    box.classList.toggle('hidden', !show);
    if (!show || !map) return;
    const cr = viewRect(canvas), br = viewRect(box), v = new THREE.Vector3();
    const h = cropCfg.size / 2, ox = cropCfg.ox, oz = cropCfg.oz;
    const pts = { N: [ox, oz - h], S: [ox, oz + h], W: [ox - h, oz], E: [ox + h, oz] };
    for (const [edge, [x, z]] of Object.entries(pts)) {
      const el = box.querySelector(`[data-edge="${edge}"]`);
      if (!el) continue;
      v.set(x, Math.max(world.heightAt(x, z), 0) + 0.6, z).project(camera);
      if (v.z > 1 || Math.abs(v.x) > 1.2 || Math.abs(v.y) > 1.2) { el.style.display = 'none'; continue; }
      el.style.display = '';
      el.classList.toggle('drag', cropDrag?.mode === edge);
      const sx = cr.left + (v.x + 1) / 2 * cr.width - br.left;
      const sy = cr.top + (1 - v.y) / 2 * cr.height - br.top;
      el.style.transform = `translate(${sx}px, ${sy}px) translate(-50%, -50%)`;
    }
  }
  // Derinlik etiketleri: harita penceresi içine kırpılmış HTML yazılar
  function setLabels(list, contourList = []) {
    const box = $('#edLbls', root);
    const cr = viewRect(canvas), br = viewRect(box), v = new THREE.Vector3();
    const placed = [];
    const out = [];
    for (const L of list) {
      v.set(L.x, L.y, L.z).project(camera);
      if (v.z > 1 || Math.abs(v.x) > 1.2 || Math.abs(v.y) > 1.2) continue;
      const sx = cr.left + (v.x + 1) / 2 * cr.width - br.left;
      const sy = cr.top + (1 - v.y) / 2 * cr.height - br.top;
      if (sx < -40 || sy < -24 || sx > br.width + 40 || sy > br.height + 24) continue;
      out.push({ sx, sy, text: L.text, cls: L.cls || '', center: false });
      placed.push([sx, sy]);
    }
    if (contourList.length) {
      let ctCount = 0;
      for (const L of contourList) {
        v.set(L.x, L.y, L.z).project(camera);
        if (v.z > 1 || Math.abs(v.x) > 1.05 || Math.abs(v.y) > 1.05) continue;
        const sx = cr.left + (v.x + 1) / 2 * cr.width - br.left;
        const sy = cr.top + (1 - v.y) / 2 * cr.height - br.top;
        if (sx < 28 || sy < 20 || sx > br.width - 28 || sy > br.height - 20) continue;
        if (placed.some(([px, py]) => Math.abs(px - sx) < 88 && Math.abs(py - sy) < 42)) continue;
        out.push({ sx, sy, text: L.text, cls: L.cls, center: true });
        placed.push([sx, sy]);
        if (++ctCount >= 24) break;
      }
    }
    while (box.children.length < out.length) box.appendChild(document.createElement('span'));
    [...box.children].forEach((el, k) => {
      const L = out[k];
      if (!L) { el.style.display = 'none'; return; }
      el.style.display = '';
      if (el.textContent !== L.text) el.textContent = L.text;
      el.className = L.cls;
      el.style.transform = L.center ? `translate(${L.sx}px, ${L.sy}px) translate(-50%, -50%)` : `translate(${L.sx}px, ${L.sy}px) translate(-50%, -130%)`;
    });
  }
  function drawSegs() {
    segs.userData.n = 0;
    const yF = (x, z) => world.surfaceAt(x, z) + 0.3;
    if (tool === 'select') { let k = 0; for (const o of sel) { if (k++ > 800) break; segRing(o.x, o.z, objRadius(o) * 0.75 + 0.15, yF, M.OBJECTS[o.t]?.fp ? 36 : 14); } }
    if (tool === 'line' && draft && draft.pts.length) {
      const pts = hit && mouseIn ? [...draft.pts, [hit.x, hit.z]] : draft.pts;
      if (pts.length > 1) for (const [x, z] of M.smoothPolyline(pts, false, Math.max(0.3, brush.lineSpacing))) segRing(x, z, 0.35, yF, 8);
    }
    const n = segs.userData.n;
    if (n) {
      const p = segs.geometry.attributes.position;
      p.clearUpdateRanges();
      p.addUpdateRange(0, n * 3);
      p.needsUpdate = true;
    }
    segs.geometry.setDrawRange(0, n);
    segs.visible = n > 0;
  }
  function drawAnchors() {
    const labels = [];
    for (const a of anchors) {
      const ty = -a.depth;
      if (a.points.length === 1) {
        const [x, z] = a.points[0], gy = world.heightAt(x, z);
        setLine(poolLine(0xffd34d), [[x, gy + 0.1, z], [x, ty, z]]);
        setLine(poolLine(0xffd34d), circle(x, z, 1.1, () => ty));
        setLine(poolLine(0xffffff, 0.35), circle(x, z, 0.6, (xx, zz) => world.heightAt(xx, zz) + 0.15));
        labels.push({ x, y: Math.max(ty, gy) + 0.4, z, text: `${a.depth} m`, cls: 'pin' });
      } else {
        const sp = M.smoothPolyline(a.points, a.closed, 1.5);
        setLine(poolLine(0x7fe3ff), sp.map(([x, z]) => [x, ty, z]));
        setLine(poolLine(0xffffff, 0.3), drapePts(sp, 0.2));
        const mid = sp[Math.floor(sp.length / 2)];
        labels.push({ x: mid[0], y: ty + 0.4, z: mid[1], text: `${a.depth} m`, cls: 'ln' });
      }
    }
    if (draft && draft.pts.length) {
      const pts = hit && mouseIn ? [...draft.pts, [hit.x, hit.z]] : draft.pts;
      const sp = pts.length > 1 ? M.smoothPolyline(pts, false, 1) : pts;
      if (tool === 'carve') {
        const hw = brush.carveWidth / 2;
        setLine(poolLine(0xffd34d), drapePts(sp, 0.3));
        setLine(poolLine(0xffffff, 0.5), drapePts(offsetPts(sp, hw), 0.25));
        setLine(poolLine(0xffffff, 0.5), drapePts(offsetPts(sp, -hw), 0.25));
      } else setLine(poolLine(0x7fe3ff), drapePts(sp, 0.3));
      for (const [x, z] of draft.pts) setLine(poolLine(0xffffff, 0.9), circle(x, z, 0.5, (xx, zz) => world.heightAt(xx, zz) + 0.25));
      if (tool === 'contour' && draft.pts.length >= 3) { const [x, z] = draft.pts[0]; setLine(poolLine(0x9ef3c6), circle(x, z, pickTol(), (xx, zz) => world.heightAt(xx, zz) + 0.3)); }
    }
    return labels;
  }

  function updateGuides() {
    for (const l of HELPERS) l.visible = false;
    marker.visible = false;
    poolUsed = 0;
    if (depthMat && map) {
      const h = cropCfg.size / 2;
      depthMat.uniforms.uHalf.value = map.size / 2;
      depthMat.uniforms.uCropOn.value = tool === 'crop' && !diverPrev ? 1 : 0;
      depthMat.uniforms.uCrop.value.set(cropCfg.ox - h, cropCfg.oz - h, cropCfg.ox + h, cropCfg.oz + h);
    }
    if (diverPrev) {
      entryMark.visible = false; dropMark.visible = false;
      setLabels([]);
      updateCropHandles(false);
      $('#edTip', root).classList.add('hidden');
      return;
    }
    setLabels([...drawAnchors(), ...drawRoute()], view === 'depth' && layers.contours ? contourPts : []);
    drawSegs();
    const tip = $('#edTip', root);
    let tipText = '';
    if (tool === 'measure' && measure) {
      setLine(guide, drape(measure.a.x, measure.a.z, measure.b.x, measure.b.z, 120));
      guide.material.color.set(0xffd34d);
      if (measuring) { const I = measureInfo(); tipText = `${I.dist.toFixed(1)} m · ${I.brg.toFixed(0)}° ${compass(I.brg)} · ${I.d0.toFixed(1)} → ${I.d1.toFixed(1)} m`; }
    }
    const cropOn = tool === 'crop' && !!map;
    updateCropHandles(cropOn);
    if (cropOn) {
      const h = cropCfg.size / 2, x0 = cropCfg.ox - h, x1 = cropCfg.ox + h, z0 = cropCfg.oz - h, z1 = cropCfg.oz + h;
      const frame = (ax, az, bx, bz, yOff) => {
        const seg = 24, out = [];
        const edge = (px0, pz0, px1, pz1) => {
          for (let k = 0; k < seg; k++) {
            const t = k / seg, x = px0 + (px1 - px0) * t, z = pz0 + (pz1 - pz0) * t;
            out.push([x, Math.max(world.heightAt(x, z), 0) + yOff, z]);
          }
        };
        edge(ax, az, bx, az); edge(bx, az, bx, bz); edge(bx, bz, ax, bz); edge(ax, bz, ax, az);
        out.push(out[0]);
        return out;
      };
      setLine(poolLine(0xffffff, 0.3), frame(-map.size / 2, -map.size / 2, map.size / 2, map.size / 2, 0.2));
      setLine(poolLine(0xffffff, 0.92), frame(x0, z0, x1, z1, 0.55));
      // 4 köşe L işareti (resim kırpma çerçevesi)
      const cL = Math.min(18, cropCfg.size * 0.12);
      const yAt = (x, z) => Math.max(world.heightAt(x, z), 0) + 0.7;
      for (const [cx, cz, dx, dz] of [[x0, z0, cL, cL], [x1, z0, -cL, cL], [x1, z1, -cL, -cL], [x0, z1, cL, -cL]]) {
        setLine(poolLine(0x5fe0f0, 1), [[cx + dx, yAt(cx + dx, cz), cz], [cx, yAt(cx, cz), cz], [cx, yAt(cx, cz + dz), cz + dz]]);
      }
      if (cropDrag) tipText = `${cropCfg.size} × ${cropCfg.size} m`;
    }
    if (rampDrag) {
      const { a, b } = rampDrag, [h0, h1] = rampHeights(a, b);
      const dx = b.x - a.x, dz = b.z - a.z, L = Math.hypot(dx, dz) || 1, nx = -dz / L * brush.radius, nz = dx / L * brush.radius;
      setLine(guide, drape(a.x, a.z, b.x, b.z, 100));
      guide.material.color.set(0xffd34d);
      setLine(guide2, [[a.x, h0 + 0.15, a.z], [b.x, h1 + 0.15, b.z]]);
      setLine(edgeA, drape(a.x + nx, a.z + nz, b.x + nx, b.z + nz, 60));
      setLine(edgeB, drape(a.x - nx, a.z - nz, b.x - nx, b.z - nz, 60));
      tipText = `${L.toFixed(1)} m · ${(-h0).toFixed(1)} → ${(-h1).toFixed(1)} m · ${(Math.atan(Math.abs(h1 - h0) / L) * 180 / Math.PI).toFixed(0)}°`;
    }
    if (tipText) { tip.textContent = tipText; tip.style.transform = `translate(${mouseClient.x + 18}px, ${mouseClient.y + 18}px)`; tip.classList.remove('hidden'); } else tip.classList.add('hidden');

    if (!hit || !mouseIn || rampDrag) return;
    const pointTool = tool === 'place' || tool === 'boat' || tool === 'measure' || tool === 'contour' || tool === 'line';
    if (!BRUSH_TOOLS.includes(tool) && !pointTool && tool !== 'pin' && tool !== 'carve') return;
    const r = tool === 'pin' ? (anchors.length ? 1.2 : brush.bendRadius) : tool === 'carve' ? brush.carveWidth / 2 : pointTool ? 1.2 : brush.radius;
    setLine(ring, circle(hit.x, hit.z, r, (x, z) => world.heightAt(x, z) + 0.2));
    ring.material.color.set(tool === 'lower' || tool === 'erase' || tool === 'p-nograss' ? 0xff7b6b : tool.startsWith('p-') ? 0x9ef3c6 : tool === 'scatter' || tool === 'place' || tool === 'pin' ? 0xffd34d : tool === 'contour' ? 0x7fe3ff : 0xffffff);
    if (tool === 'place' || tool === 'boat') { marker.visible = true; marker.position.set(hit.x, hit.y + 1.6, hit.z); }
    if (tool === 'flatten') {
      const ty = painting ? flatTarget : brush.flatMode === 'fixed' ? -brush.target : M.baseHeight(map, hit.x, hit.z);
      setLine(planeRing, circle(hit.x, hit.z, brush.radius, () => ty + 0.05));
    }
  }

  function updateNorth() {
    if (!brush.north) return;
    const el = $('#edNorth', root);
    let ang, degText = '';
    if (fly) {
      camera.getWorldDirection(fwd);
      const hdg = Math.atan2(fwd.x, -fwd.z);
      ang = -hdg;
      const deg = Math.round(((hdg * 180 / Math.PI) % 360 + 360) % 360) % 360;
      degText = `${String(deg).padStart(3, '0')}° ${compass(deg)}`;
    } else {
      const t = controls.target;
      const a = t.clone().project(camera), b = t.clone().add(new THREE.Vector3(0, 0, -10)).project(camera);
      const dx = b.x - a.x, dy = -(b.y - a.y) * (canvas.clientHeight / canvas.clientWidth);
      if (Math.hypot(dx, dy) < 1e-5) return;
      ang = Math.atan2(dx, -dy);
    }
    if (Math.abs(ang - (updateNorth.last ?? 99)) > 0.002) { el.style.setProperty('--rot', `${ang}rad`); updateNorth.last = ang; }
    const degEl = $('#edNorthDeg', root);
    if (degEl && degEl.textContent !== degText) degEl.textContent = degText;
  }

  const snapState = () => ({ size: map.size, res: map.res, nox: map.terrain?.noiseOx || 0, noz: map.terrain?.noiseOz || 0, h: map.heights.slice(), r: map.rock.slice(), g: map.seagrass.slice(), sd: map.sand ? map.sand.slice() : null, o: map.objects.map((o) => ({ ...o })), b: { ...map.boat }, e: map.entry ? { ...map.entry } : null, dr: map.drop ? { ...map.drop } : null, rt: map.route ? structuredClone(map.route) : null, refX: ref.x, refZ: ref.z });
  function snapshot(label) {
    const st = snapState(); st.label = label || toolDef(tool).label;
    undo.push(st);
    if (undo.length > 40) undo.shift();
    redo.length = 0;
    updateUndoUi();
  }
  function restore(s) {
    const resized = s.size && (s.size !== map.size || s.res !== map.res);
    if (resized) {
      map.size = s.size; map.res = s.res;
      map.heights = s.h.slice(); map.rock = s.r.slice(); map.seagrass = s.g.slice(); map.sand = s.sd ? s.sd.slice() : new Uint8Array(s.h.length);
      map.terrain.noiseOx = s.nox || 0; map.terrain.noiseOz = s.noz || 0;
      if (ref.data && Number.isFinite(s.refX)) { ref.x = s.refX; ref.z = s.refZ; persistRef(false); }
    } else {
      map.heights.set(s.h); map.rock.set(s.r); map.seagrass.set(s.g); if (s.sd) { if (!map.sand || map.sand.length !== s.sd.length) map.sand = s.sd.slice(); else map.sand.set(s.sd); }
    }
    map.objects = s.o.map((o) => ({ ...o })); map.boat = { ...s.b }; map.entry = s.e ? { ...s.e } : null; map.drop = s.dr ? { ...s.dr } : null;
    sel.clear(); selDrag = null; snapKey = null; snapTarget = undefined;
    map.route = s.rt ? structuredClone(s.rt) : null; wpSel = -1; wpDrag = null;
    if (resized) { resetCrop(); rebuild(); }
    else {
      world.edit.refreshTerrain([0, 0, map.res - 1, map.res - 1]);
      world.edit.refreshObjects();
      world.edit.setBoat(map.boat.x, map.boat.z, map.boat.yaw);
      updateStart();
    }
    dirty = true; setMeta();
    if (tool === 'route' || tool === 'boat' || tool === 'info' || tool === 'crop' || tool === 'select' || resized) renderPanel();
    if (tool === 'measure') paintMeasure();
  }
  function doUndo(r = false) {
    const from = r ? redo : undo, to = r ? undo : redo;
    if (!from.length) return toast(r ? 'Yinelenecek adım yok' : 'Geri alınacak adım yok');
    const s = from.pop(), cur = snapState(); cur.label = s.label;
    to.push(cur);
    restore(s);
    updateUndoUi();
  }

  function pickFromMix(t) {
    const mix = M.MIXES[t];
    if (!mix) return t in M.OBJECTS ? t : 'branching';
    let tot = 0; for (const [, w] of mix) tot += w;
    let r = Math.random() * tot; for (const [k, w] of mix) { r -= w; if (r <= 0) return k; }
    return mix[0][0];
  }

  function onPointerDown(e) {
    if (active && fly && e.button === 2) { look = true; e.preventDefault(); return; }
    if (!active || e.button !== 0) return;
    closeMenu();
    if (askCb) finishAsk(true);
    if ((tool === 'pan' || spacePan) && !fly) { canvas.classList.add('ed-panning'); return; }
    onPointerMove(e); hit = pick();   // tıklanan noktayı kesinleştir (son karedeki imleç konumu eski olabilir)
    if (!hit || PANEL_ONLY.includes(tool)) return;
    e.preventDefault();
    if (tool === 'crop') {
      const p = pickPlaneY0() || hit;
      if (p) cropDrag = { mode: 'move', sx: p.x, sz: p.z, ox: cropCfg.ox, oz: cropCfg.oz, size: cropCfg.size };
      return;
    }
    if (tool === 'measure') {
      measure = { a: { x: hit.x, z: hit.z }, b: { x: hit.x, z: hit.z } }; measuring = true;
      renderMeasure();
      return;
    }
    if (tool === 'select') return selectDown(e);
    if (tool === 'route') return routeDown(e);
    if (tool === 'pin') return pinClick(e);
    if (LINE_TOOLS.includes(tool)) return lineClick();
    if (tool === 'flatten' && e.altKey) {
      brush.target = +(-M.baseHeight(map, hit.x, hit.z)).toFixed(1); brush.flatMode = 'fixed';
      savePrefs(); renderPanel(); toast(`Hedef derinlik ${brush.target} m`);
      return;
    }
    snapshot();
    if (tool === 'ramp') { const a = { x: hit.x, z: hit.z, h: M.baseHeight(map, hit.x, hit.z) }; rampDrag = { a, b: { x: hit.x, z: hit.z } }; return; }
    dirty = true;
    if (tool === 'place') {
      const t = pickFromMix(brush.objType);
      const [s0, s1] = M.OBJECTS[t].scale;
      M.addObject(map, t, hit.x, hit.z, Math.random() * Math.PI * 2, (s0 + Math.random() * (s1 - s0)) * brush.scaleMul);
      world.edit.refreshObjects(); setMeta();
      return;
    }
    if (tool === 'boat' && map.drop && !map.entry && brush.dropEdit === 'drop') {
      if (-M.baseHeight(map, hit.x, hit.z) < 2.5) { toast('Bırakma noktası için en az 2.5 m su gerekli', 'bad'); undo.pop(); updateUndoUi(); return; }
      map.drop.x = +hit.x.toFixed(1); map.drop.z = +hit.z.toFixed(1);
      updateStart(); setMeta(); renderPanel();
      boatDrag = hit.clone();
      return;
    }
    if (tool === 'boat' && map.entry) {
      if (-M.baseHeight(map, hit.x, hit.z) < 1) { toast('Kıyı girişi için en az 1 m su gerekli; biraz açığa tıkla', 'bad'); undo.pop(); updateUndoUi(); return; }
      map.entry.x = +hit.x.toFixed(1); map.entry.z = +hit.z.toFixed(1);
      updateStart(); setMeta(); renderPanel();
      boatDrag = hit.clone();
      return;
    }
    if (tool === 'boat') {
      if (-M.baseHeight(map, hit.x, hit.z) < 2.5) { toast('Burası tekne için fazla sığ (en az 2.5 m)', 'bad'); undo.pop(); updateUndoUi(); return; }
      map.boat.x = +hit.x.toFixed(1); map.boat.z = +hit.z.toFixed(1);
      world.edit.setBoat(map.boat.x, map.boat.z, map.boat.yaw);
      setMeta(); renderPanel();
      boatDrag = hit.clone();
      return;
    }
    if (tool === 'flatten') flatTarget = brush.flatMode === 'fixed' ? -brush.target : M.baseHeight(map, hit.x, hit.z);
    if (tool === 'noise') strokeSeed = (strokeSeed + 7919) % 1000003;
    painting = true; strokeTick = 0;
  }
  function finishRamp() {
    const { a, b } = rampDrag; rampDrag = null;
    if (Math.hypot(b.x - a.x, b.z - a.z) < 1) { undo.pop(); updateUndoUi(); toast('Eğim için başlangıç noktasından bitişe sürükle'); return; }
    const [h0, h1] = rampHeights(a, b);
    const bb = M.ramp(map, { x0: a.x, z0: a.z, h0, x1: b.x, z1: b.z, h1, width: brush.radius, falloff: brush.falloff, strength: brush.rampStrength });
    if (bb) world.edit.refreshTerrain(bb);
    world.edit.refreshObjects();
    dirty = true; setMeta();
    toast(`Eğim: ${(-h0).toFixed(1)} → ${(-h1).toFixed(1)} m`, 'good');
  }
  function cancelDrag() {
    if (draft) { draft = null; hideAsk(); toast('Çizim iptal edildi'); if (LINE_TOOLS.includes(tool)) renderPanel(); return true; }
    if (rampDrag) { rampDrag = null; undo.pop(); updateUndoUi(); toast('Eğim iptal edildi'); return true; }
    if (measuring) { measuring = false; measure = null; renderMeasure(); return true; }
    return false;
  }
  // ------------------------------------------------------------------ derinlik iğneleri, eş derinlik çizgileri, sırt/kanal
  const roundDepth = (d) => Math.round(d * 2) / 2;
  const pickTol = () => Math.max(1.5, camera.position.distanceTo(controls.target) * 0.025);
  let askCb = null;
  function askDepth(def, cb, at = mouseClient) {
    const box = $('#edAsk', root), inp = $('#edAskIn', root);
    askCb = cb;
    inp.value = def;
    const W = canvas.clientWidth, H = canvas.clientHeight;
    box.style.left = `${clamp(at.x + 14, 8, W - 230)}px`; box.style.top = `${clamp(at.y - 16, 60, H - 90)}px`;
    box.classList.remove('hidden');
    inp.focus(); inp.select();
    requestAnimationFrame(() => { if (document.activeElement !== inp && askCb === cb) { inp.focus(); inp.select(); } });
  }
  function hideAsk() { askCb = null; $('#edAsk', root)?.classList.add('hidden'); }
  function finishAsk(ok) {
    const cb = askCb, v = +$('#edAskIn', root).value;
    hideAsk();
    if (cb) cb(ok && Number.isFinite(v) && $('#edAskIn', root).value !== '' ? clamp(Math.round(v * 10) / 10, -5, 400) : null);
  }
  function pinClick(e) {
    const tol = pickTol();
    const idx = anchors.findIndex((a) => a.points.length === 1 && Math.hypot(a.points[0][0] - hit.x, a.points[0][1] - hit.z) < tol);
    if (idx >= 0 && e.altKey) { anchors.splice(idx, 1); renderPanel(); return; }
    if (idx >= 0) return editAnchor(idx);
    if (e.altKey) return;
    const a = { points: [[+hit.x.toFixed(2), +hit.z.toFixed(2)]], depth: roundDepth(-M.baseHeight(map, hit.x, hit.z)) };
    anchors.push(a); renderPanel();
    askDepth(a.depth, (v) => {
      if (v === null) { anchors.splice(anchors.indexOf(a), 1); renderPanel(); return; }
      a.depth = v; brush.pinDepth = v; savePrefs(); renderPanel();
    });
  }
  function editAnchor(i, at) {
    const a = anchors[i];
    if (!a) return;
    askDepth(a.depth, (v) => { if (v !== null) { a.depth = v; brush.pinDepth = v; savePrefs(); renderPanel(); } }, at);
  }
  function lineClick() {
    if (!draft) draft = { pts: [] };
    const p = draft.pts, tol = pickTol();
    if (tool === 'contour' && p.length >= 3 && Math.hypot(p[0][0] - hit.x, p[0][1] - hit.z) < tol) return finishDraft(true);
    if (p.length && Math.hypot(p[p.length - 1][0] - hit.x, p[p.length - 1][1] - hit.z) < 0.3) return;
    p.push([+hit.x.toFixed(2), +hit.z.toFixed(2)]);
    renderPanel();
  }
  function finishDraft(closed = false) {
    if (!draft) return;
    if (draft.pts.length < 2) { toast('En az iki nokta tıkla'); return; }
    const pts = draft.pts;
    if (tool === 'line') {
      draft = null;
      snapshot();
      const t = brush.objType, base = M.MIXES[t] ? null : M.OBJECTS[t]?.scale;
      const n = M.placeAlongLine(map, { points: pts, type: M.MIXES[t] || M.OBJECTS[t] ? t : 'rock', spacing: brush.lineSpacing, jitter: brush.lineJitter, align: brush.lineAlign, scale: base ? [base[0] * brush.scaleMul, base[1] * brush.scaleMul] : undefined });
      objectsChanged(); renderPanel();
      return toast(`${n} nesne dizildi · Ctrl+Z geri alır`, 'good');
    }
    if (tool === 'carve') {
      draft = null;
      snapshot();
      const bb = M.carveLine(map, { points: pts, width: brush.carveWidth, height: brush.carveHeight, mode: brush.carveMode, profile: brush.carveProfile });
      if (bb) world.edit.refreshTerrain(bb);
      world.edit.refreshObjects();
      dirty = true; setMeta(); renderPanel();
      return toast(`${brush.carveMode === 'channel' ? 'Kanal' : 'Sırt'} uygulandı · Ctrl+Z geri alır`, 'good');
    }
    draft = null;
    const a = { points: pts, depth: brush.pinDepth, closed };
    anchors.push(a); renderPanel();
    const mid = pts[Math.floor(pts.length / 2)], sp = new THREE.Vector3(mid[0], -a.depth, mid[1]).project(camera);
    const r = viewRect(canvas);
    const at = sp.z < 1 ? { x: r.left + (sp.x + 1) / 2 * r.width, y: r.top + (1 - sp.y) / 2 * r.height } : mouseClient;
    askDepth(a.depth, (v) => {
      if (v === null) { anchors.splice(anchors.indexOf(a), 1); renderPanel(); return; }
      a.depth = v; brush.pinDepth = v; savePrefs(); renderPanel();
      if (anchors.length === 1) toast('Başka çizgi ya da iğne ekleyebilirsin · Enter: zemine uygula');
    }, at);
  }
  function applyAnchors() {
    if (!anchors.length) return toast('Önce iğne ya da eş derinlik çizgisi ekle');
    snapshot();
    const n = anchors.length;
    const bb = M.bendTerrain(map, { anchors, radius: brush.bendRadius, falloff: brush.falloff });
    if (bb) world.edit.refreshTerrain(bb);
    world.edit.refreshObjects();
    anchors = [];
    dirty = true; setMeta(); renderPanel();
    if (tool === 'measure') paintMeasure();
    toast(`${n} işaret zemine uygulandı · Ctrl+Z geri alır`, 'good');
  }

  // ------------------------------------------------------------------ dalış rotası
  const routeLine = ({ a, b, dist }) => drape(a.x, a.z, b.x, b.z, Math.max(4, Math.ceil(dist / 1.5)), 0.35);
  function routeHit() {
    const R = map.route;
    if (!R || !layers.route) return {};
    const w = canvas.clientWidth / 2, h = canvas.clientHeight / 2, v = new THREE.Vector3();
    const project = (x, y, z) => {
      v.set(x, y, z).project(camera);
      return v.z >= -1 && v.z <= 1 ? [(v.x - mouse.x) * w, (v.y - mouse.y) * h] : null;
    };
    let point, distance = 10;
    for (const [i, p] of R.pts.entries()) {
      const screen = project(p.x, world.heightAt(p.x, p.z) + 0.35, p.z);
      if (!screen) continue;
      const d = Math.hypot(...screen);
      if (d < distance) { point = i; distance = d; }
    }
    if (point !== undefined) return { point };

    let segment;
    distance = 9;
    for (const leg of M.routeLegs(map)) {
      if (!leg.dist) continue;
      let previous;
      for (const position of routeLine(leg)) {
        const screen = project(...position);
        if (screen && previous) {
          const [ax, ay] = previous.screen;
          const dx = screen[0] - ax, dy = screen[1] - ay;
          const t = clamp(-(ax * dx + ay * dy) / (dx * dx + dy * dy || 1), 0, 1);
          const d = Math.hypot(ax + dx * t, ay + dy * t);
          if (d < distance) {
            const [x, , z] = previous.position;
            segment = { index: leg.i, x: x + (position[0] - x) * t, z: z + (position[2] - z) * t };
            distance = d;
          }
        }
        previous = screen ? { screen, position } : null;
      }
    }
    return { segment };
  }
  /** Rotanın başlangıç noktası: kıyı girişi, drop-off bırakma noktası ya da tekne */
  function routeStart() {
    const d = M.dropOf(map);
    return map.entry ? { x: map.entry.x, z: map.entry.z, n: 'Giriş' } : d ? { x: d.x, z: d.z, n: 'Bırakma' } : { x: map.boat.x, z: map.boat.z, n: 'Tekne' };
  }
  function insertWaypoint({ x, z }, index) {
    if (map.route?.pts.length >= M.MAX_ROUTE_POINTS) return toast(`Rota en fazla ${M.MAX_ROUTE_POINTS} nokta alır.`);
    snapshot();
    if (!map.route) map.route = { pts: [routeStart()], loop: false };
    wpSel = index ?? map.route.pts.length;
    map.route.pts.splice(wpSel, 0, { x: +x.toFixed(1), z: +z.toFixed(1) });
    dirty = true; setMeta(); renderPanel();
  }
  function routeDown(e) {
    const { point: i, segment } = routeHit();
    if (i !== undefined && e.altKey) { snapshot(); map.route.pts.splice(i, 1); if (!map.route.pts.length) map.route = null; wpSel = -1; dirty = true; setMeta(); return renderPanel(); }
    if (i !== undefined) { wpSel = i; wpDrag = { i, moved: false }; return renderPanel(); }
    if (e.altKey) return;
    insertWaypoint(segment ?? hit, segment?.index);
  }
  function routeAction(act) {
    const R = map.route;
    if (!R) return;
    snapshot();
    if (act === 'wpDel' && R.pts[wpSel]) { R.pts.splice(wpSel, 1); wpSel = Math.min(wpSel, R.pts.length - 1); }
    else if (act === 'wpUp' && wpSel > 0) { [R.pts[wpSel - 1], R.pts[wpSel]] = [R.pts[wpSel], R.pts[wpSel - 1]]; wpSel--; }
    else if (act === 'wpDown' && wpSel < R.pts.length - 1) { [R.pts[wpSel + 1], R.pts[wpSel]] = [R.pts[wpSel], R.pts[wpSel + 1]]; wpSel++; }
    else if (act === 'routeRev') { R.pts.reverse(); wpSel = -1; }
    else if (act === 'routeBoat') { const b = routeStart(); R.pts[0] = { ...R.pts[0], x: b.x, z: b.z, n: R.pts[0].n || b.n }; }
    else if (act === 'routeClear') { map.route = null; wpSel = -1; toast('Rota silindi · Ctrl+Z geri alır'); }
    if (map.route && !map.route.pts.length) map.route = null;
    dirty = true; setMeta(); renderPanel();
  }
  function drawRoute() {
    const R = map?.route, labels = [];
    if (!R?.pts?.length || !layers.route) return labels;
    const on = tool === 'route', legs = M.routeLegs(map);
    const line = [];
    for (const leg of legs) line.push(...routeLine(leg));
    for (let offset = 0; offset + 1 < line.length; offset += 4095) setLine(poolLine(0xff9d3d, on ? 0.95 : 0.55), line.slice(offset, offset + 4096));
    R.pts.forEach((p, i) => {
      const gy = world.heightAt(p.x, p.z);
      setLine(poolLine(i === wpSel && on ? 0xffffff : 0xff9d3d, on ? 0.95 : 0.5), circle(p.x, p.z, i === 0 ? 1.6 : 1.1, (x, z) => world.heightAt(x, z) + 0.35));
      if (on) labels.push({ x: p.x, y: gy + 0.6, z: p.z, text: `${i + 1}${p.n ? ' · ' + p.n : ''} · ${M.routeDepth(map, p).toFixed(1)} m`, cls: 'rt' });
    });
    if (on) for (const l of legs) {
      const mx = (l.a.x + l.b.x) / 2, mz = (l.a.z + l.b.z) / 2;
      labels.push({ x: mx, y: world.heightAt(mx, mz) + 0.5, z: mz, text: `${Math.round(l.brg).toString().padStart(3, '0')}° · ${l.dist.toFixed(0)} m`, cls: 'leg' });
    }
    return labels;
  }

  // ------------------------------------------------------------------ nesne seçimi ve düzenleme
  const objRadius = (o) => { const d = M.OBJECTS[o.t] || {}; return (d.fp || Math.max(0.5, (d.r || 0.3) * 1.2)) * o.s; };
  function pickObject() {
    raycaster.setFromCamera(mouse, camera);
    const ground = hit ? camera.position.distanceTo(hit) : Infinity;
    for (const h of raycaster.intersectObjects(world.edit.objectMeshes(), false)) {
      if (h.distance > ground + 0.6) break;
      const oi = h.object.userData.oi?.[h.instanceId];
      if (oi >= 0 && map.objects[oi]) return map.objects[oi];
    }
    if (!hit) return null;
    let best = null, bd = Infinity;
    for (const o of map.objects) { const d = Math.hypot(o.x - hit.x, o.z - hit.z); if (d < objRadius(o) * 0.8 && d < bd) { bd = d; best = o; } }
    return best;
  }
  function snapCoalesce(key, target) {
    const t = performance.now();
    if (key !== snapKey || target !== snapTarget || t - snapT > 1500) snapshot();
    snapKey = key; snapTarget = target; snapT = t;
  }
  function objectsChanged(light = false) { world.edit.refreshObjects(light); dirty = true; setMeta(); }
  function selectDown(e) {
    const o = pickObject();
    if (o) {
      if (e.shiftKey) { if (sel.has(o)) sel.delete(o); else sel.add(o); renderPanel(); return; }
      if (!sel.has(o)) sel = new Set([o]);
      // Alt (Option) basılıyken sürükleme nesneyi dikeyde taşır: fare yukarı = nesne yukarı
      selDrag = { sx: hit ? hit.x : o.x, sz: hit ? hit.z : o.z, orig: new Map([...sel].map((q) => [q, [q.x, q.z, q.lift || 0]])), moved: false, vert: e.altKey || held.has('AltLeft') || held.has('AltRight'), cy: e.clientY, ref: o };
      renderPanel();
      return;
    }
    if (!e.shiftKey) sel.clear();
    const { x, y } = viewPoint(e);
    boxSel = { x0: x, y0: y, x1: x, y1: y };
    renderPanel();
  }
  function dragSelection() {
    if (selDrag.vert) {
      const dyPx = selDrag.cy - mouseClient.y;
      if (!selDrag.moved) { if (Math.abs(dyPx) < 3) return; snapshot(); selDrag.moved = true; }
      const o = selDrag.ref, d = camera.position.distanceTo(new THREE.Vector3(o.x, world.heightAt(o.x, o.z) + (o.lift || 0), o.z));
      const mpp = (2 * d * Math.tan(camera.fov * Math.PI / 360)) / Math.max(1, canvas.clientHeight);
      for (const [q, [, , l0]] of selDrag.orig) M.setObjectLift(q, l0 + dyPx * mpp);
      const t = performance.now();
      if (t - selRefreshT > 70) { selRefreshT = t; world.edit.refreshObjects(true); renderPanel(); }
      return;
    }
    const dx = hit.x - selDrag.sx, dz = hit.z - selDrag.sz;
    if (!selDrag.moved) { if (Math.hypot(dx, dz) < 0.2) return; snapshot(); selDrag.moved = true; }
    const lim = map.size / 2 - 1;
    for (const [q, [ox, oz]] of selDrag.orig) { q.x = Math.round(clamp(ox + dx, -lim, lim) * 100) / 100; q.z = Math.round(clamp(oz + dz, -lim, lim) * 100) / 100; }
    const t = performance.now();
    if (t - selRefreshT > 70) { selRefreshT = t; world.edit.refreshObjects(true); }
  }
  function finishBox() {
    const b = boxSel; boxSel = null;
    $('#edBox', root).classList.add('hidden');
    const x0 = Math.min(b.x0, b.x1), x1 = Math.max(b.x0, b.x1), y0 = Math.min(b.y0, b.y1), y1 = Math.max(b.y0, b.y1);
    if (x1 - x0 < 4 && y1 - y0 < 4) return renderPanel();
    const r = viewRect(canvas), v = new THREE.Vector3();
    for (const o of map.objects) {
      v.set(o.x, world.heightAt(o.x, o.z) + 0.3, o.z).project(camera);
      if (v.z > 1) continue;
      const sx = r.left + (v.x + 1) / 2 * r.width, sy = r.top + (1 - v.y) / 2 * r.height;
      if (sx >= x0 && sx <= x1 && sy >= y0 && sy <= y1) sel.add(o);
    }
    renderPanel();
    if (sel.size) toast(`${sel.size} nesne seçildi`);
  }
  /** Seçimi ağırlık merkezi etrafında döndür (pusula derecesi, saat yönü +) ve ölçekle */
  function selTransform(deg = 0, mul = 1) {
    if (!sel.size) return;
    snapCoalesce('selT');
    const L = [...sel], cx = L.reduce((a, o) => a + o.x, 0) / L.length, cz = L.reduce((a, o) => a + o.z, 0) / L.length;
    const a = (deg * Math.PI) / 180, c = Math.cos(a), sn = Math.sin(a), lim = map.size / 2 - 1;
    for (const o of L) {
      const lx = (o.x - cx) * mul, lz = (o.z - cz) * mul;
      o.x = Math.round(clamp(cx + lx * c - lz * sn, -lim, lim) * 100) / 100; o.z = Math.round(clamp(cz + lx * sn + lz * c, -lim, lim) * 100) / 100;
      o.r = Math.round((o.r - a) * 1000) / 1000; o.s = Math.round(clamp(o.s * mul, 0.1, 10) * 100) / 100;
    }
    objectsChanged(true); renderPanel();
  }
  /** Seçili nesneleri dikeyde kaydır (dy m) ya da zemine indir (ground) */
  function selLift(dy, ground = false) {
    if (!sel.size) return;
    snapCoalesce('selLift');
    for (const o of sel) M.setObjectLift(o, ground ? 0 : (o.lift || 0) + dy);
    objectsChanged(true); renderPanel();
  }
  function deleteSel() {
    if (!sel.size) return;
    snapshot();
    const n = sel.size;
    map.objects = map.objects.filter((o) => !sel.has(o));
    sel.clear(); objectsChanged(); renderPanel();
    toast(`${n} nesne silindi · Ctrl+Z geri alır`);
  }
  function copySel() {
    if (!sel.size) return toast('Önce nesne seç');
    const L = [...sel], cx = L.reduce((a, o) => a + o.x, 0) / L.length, cz = L.reduce((a, o) => a + o.z, 0) / L.length;
    clip = L.map((o) => ({ ...o, dx: o.x - cx, dz: o.z - cz }));
    renderPanel(); toast(`${clip.length} nesne kopyalandı · Ctrl+V imlecin olduğu yere yapıştırır`);
  }
  function pasteClip(at) {
    if (!clip) return toast('Pano boş: önce Ctrl+C');
    const p = at || (hit && mouseIn ? { x: hit.x, z: hit.z } : { x: controls.target.x, z: controls.target.z });
    snapshot();
    const start = map.objects.length;
    for (const c of clip) M.addObject(map, c.t, p.x + c.dx, p.z + c.dz, c.r, c.s, c);
    sel = new Set(map.objects.slice(start));
    objectsChanged(); renderPanel();
    toast(`${sel.size} nesne yapıştırıldı`);
  }
  function dupSel() {
    if (!sel.size) return toast('Önce nesne seç');
    const L = [...sel], cx = L.reduce((a, o) => a + o.x, 0) / L.length, cz = L.reduce((a, o) => a + o.z, 0) / L.length;
    const span = Math.max(2, ...L.map((o) => objRadius(o) * 1.2));
    const keep = clip; copySel(); pasteClip({ x: cx + span, z: cz + span * 0.3 }); clip = keep; renderPanel();
  }
  function setSelType(t) {
    if (!sel.size || !M.OBJECTS[t]) return;
    snapshot();
    for (const o of sel) {
      o.t = t;
      M.setObjectTilt(o, o.pitch, o.roll);
    }
    objectsChanged(); renderPanel();
  }

  function onLookMove(e) {
    if (!look || !fly) return;
    flyYaw -= e.movementX * 0.0035;
    flyPitch = clamp(flyPitch - e.movementY * 0.0035, -1.52, 1.52);
  }
  function onPointerUp(e) {
    canvas.classList.remove('ed-panning');
    if (e && e.button === 2) { look = null; return; }
    if (cropDrag) { cropDrag = null; if (tool === 'crop') renderPanel(); }
    if (selDrag) {
      if (selDrag.moved) { objectsChanged(); }
      selDrag = null; renderPanel();
    }
    if (boxSel) finishBox();
    if (wpDrag) { if (wpDrag.moved) { dirty = true; setMeta(); } wpDrag = null; if (tool === 'route') renderPanel(); }
    if (measuring) { measuring = false; paintMeasure(); }
    if (rampDrag) finishRamp();
    if (painting) {
      painting = false;
      world.edit.refreshObjects();     // nesneler ve çayır yeni zemine oturur
      setMeta();
    }
    if (boatDrag) { boatDrag = null; if (tool === 'boat') renderPanel(); }
  }
  function onPointerMove(e) {
    const r = viewRect(canvas), { x, y } = viewPoint(e);
    mouse.set(((x - r.left) / r.width) * 2 - 1, -((y - r.top) / r.height) * 2 + 1);
    mouseClient.x = x; mouseClient.y = y;
    mouseIn = true;
    if (boxSel) {
      boxSel.x1 = x; boxSel.y1 = y;
      const bx = $('#edBox', root), x0 = Math.min(boxSel.x0, boxSel.x1), y0 = Math.min(boxSel.y0, boxSel.y1);
      Object.assign(bx.style, { left: `${x0}px`, top: `${y0}px`, width: `${Math.abs(boxSel.x1 - boxSel.x0)}px`, height: `${Math.abs(boxSel.y1 - boxSel.y0)}px` });
      bx.classList.toggle('hidden', Math.abs(boxSel.x1 - boxSel.x0) + Math.abs(boxSel.y1 - boxSel.y0) < 6);
    }
  }
  const onPointerLeave = () => { mouseIn = false; };
  function onWheel(e) {
    if (active && fly && !e.shiftKey) {
      e.preventDefault(); e.stopImmediatePropagation();
      const c = camera.position, alt = Math.max(1, c.y - world.heightAt(c.x, c.z));
      camera.getWorldDirection(fwd);
      c.addScaledVector(fwd, -Math.sign(e.deltaY) * (diverPrev ? 1.2 : clamp(alt * 0.2, 0.8, 40)));
      flyClamp();
      return;
    }
    if (!active || !e.shiftKey) return;
    e.preventDefault(); e.stopImmediatePropagation();
    const d = e.deltaY || e.deltaX;
    brush.radius = Math.round(clamp(brush.radius * (d > 0 ? 0.9 : 1.1), 1, 40));
    savePrefs(); renderPanel();
  }

  let sandTick = 0;
  function applyStroke(dt) {
    const x = hit.x, z = hit.z, R = brush.radius, S = brush.strength, F = brush.falloff;
    const ops = {
      raise: () => M.brush(map, { op: 'raise', x, z, radius: R, strength: S * 5 * dt, falloff: F }),
      lower: () => M.brush(map, { op: 'lower', x, z, radius: R, strength: S * 5 * dt, falloff: F }),
      smooth: () => M.brush(map, { op: 'smooth', x, z, radius: R, strength: Math.min(1, S * 8 * dt), falloff: F }),
      flatten: () => M.brush(map, { op: 'flatten', x, z, radius: R, strength: Math.min(1, S * 6 * dt), target: flatTarget, falloff: F }),
      noise: () => M.brush(map, { op: 'noise', x, z, radius: R, strength: S * 2.5 * dt, falloff: F, seed: strokeSeed }),
      'p-rock': () => M.brush(map, { op: 'paint', layer: 'rock', value: 1, x, z, radius: R, strength: Math.min(1, S * 6 * dt), falloff: F }),
      'p-sand': () => M.brush(map, { op: 'paint', layer: 'rock', value: 0, x, z, radius: R, strength: Math.min(1, S * 6 * dt), falloff: F }),
      'p-sandtype': () => M.brush(map, { op: 'sand', value: brush.sandType, x, z, radius: R, strength: Math.min(1, S * 30 * dt), falloff: F, seed: strokeSeed + (++sandTick) }),
      'p-grass': () => M.brush(map, { op: 'paint', layer: 'seagrass', value: 1, x, z, radius: R, strength: Math.min(1, S * 5 * dt), falloff: F }),
      'p-nograss': () => M.brush(map, { op: 'paint', layer: 'seagrass', value: 0, x, z, radius: R, strength: Math.min(1, S * 6 * dt), falloff: F }),
    };
    if (ops[tool]) {
      const bb = ops[tool]();
      if (bb) world.edit.refreshTerrain(bb);
      return;
    }
    strokeTick -= dt;
    if (strokeTick > 0) return;
    strokeTick = 0.12;
    if (tool === 'scatter') {
      const n = Math.max(1, Math.round(brush.density * Math.PI * R * R / 100 * 0.12));
      const t = brush.objType;
      const base = M.MIXES[t] ? null : M.OBJECTS[t]?.scale;
      M.scatter(map, { type: M.MIXES[t] || M.OBJECTS[t] ? t : 'branching', count: n, region: { circle: { x, z, r: R } }, on: brush.on, clump: 0, spacing: 0.6, scale: base ? [base[0] * brush.scaleMul, base[1] * brush.scaleMul] : undefined });
      world.edit.refreshObjects(); setMeta();
    } else if (tool === 'erase') {
      const n = M.clearObjects(map, { region: { circle: { x, z, r: R } }, types: brush.eraseAll ? undefined : [brush.objType] });
      if (n) { world.edit.refreshObjects(); setMeta(); }
    }
  }

  // ------------------------------------------------------------------ eylemler
  // Açılır pencereler (Dosya, Katmanlar, Geçmiş) ve bağlam menüsü
  const anyPopOpen = () => !!root?.querySelector('.ed-pop:not(.hidden)') || !$('#edCtx', root)?.classList.contains('hidden');
  function closeMenu() {
    if (!root) return;
    root.querySelectorAll('.ed-pop').forEach((p) => p.classList.add('hidden'));
    root.querySelectorAll('[data-pop]').forEach((b) => b.setAttribute('aria-expanded', 'false'));
    $('#edCtx', root)?.classList.add('hidden');
  }
  function togglePop(b) {
    const el = $('#' + b.dataset.pop, root), open = el.classList.contains('hidden');
    closeMenu();
    if (!open) return;
    if (b.dataset.pop === 'edLayers') renderLayers();
    if (b.dataset.pop === 'edHist') renderHistory();
    if (b.dataset.pop === 'edContourPop') renderContourPop();
    if (b.dataset.pop === 'edMore' || b.dataset.pop === 'edQualPop') {
      const q = engine.quality?.();
      root.querySelectorAll('[data-quality]').forEach((x) => x.classList.toggle('on', x.dataset.quality === q));
      const now = $('#edQualNow', root); if (now) now.textContent = { low: 'Düşük', med: 'Orta', high: 'Yüksek' }[q] || '';
    }
    el.classList.remove('hidden'); b.setAttribute('aria-expanded', 'true');
  }
  function setTool(id) {
    if (id === tool) return;
    cancelDrag(); painting = false; cropDrag = null;
    tool = id; savePrefs(); syncOrbitButtons(); renderPanel();
    if (isMobile) root.classList.remove('ed-tools-open');
  }
  function adjustCropEdge(edge, delta) {
    // delta < 0: kenarı içeri çek (kırp); delta > 0: kenarı dışa genişlet
    const nextSize = clamp(cropCfg.size + delta, M.MIN_SIZE, M.MAX_SIZE);
    const actual = nextSize - cropCfg.size;
    if (!actual) return;
    cropCfg.size = nextSize;
    if (edge === 'N') cropCfg.oz = clamp(Math.round(cropCfg.oz - actual / 2), -250, 250);
    else if (edge === 'S') cropCfg.oz = clamp(Math.round(cropCfg.oz + actual / 2), -250, 250);
    else if (edge === 'W') cropCfg.ox = clamp(Math.round(cropCfg.ox - actual / 2), -250, 250);
    else if (edge === 'E') cropCfg.ox = clamp(Math.round(cropCfg.ox + actual / 2), -250, 250);
    renderPanel();
  }
  function applyCrop() {
    if (!map) return;
    if (cropCfg.size === map.size && cropCfg.ox === 0 && cropCfg.oz === 0) return toast('Önce boyutu ya da çerçeve konumunu değiştir');
    snapshot('Kırp / Genişlet');
    const r = M.resizeMap(map, { size: cropCfg.size, offsetX: cropCfg.ox, offsetZ: cropCfg.oz });
    if (ref.data) { ref.x = +(ref.x - r.offsetX).toFixed(1); ref.z = +(ref.z - r.offsetZ).toFixed(1); persistRef(false); }
    sel.clear(); selDrag = null; wpSel = -1;
    resetCrop();
    rebuild();
    frameCamera();
    dirty = true; setMeta(); miniDirty(true); renderPanel();
    toast(`Harita ${r.newSize} × ${r.newSize} m oldu${r.removedObjects ? ` (${r.removedObjects} dış nesne kırpıldı)` : ''} · Ctrl+Z geri alır`, 'good');
  }

  async function onClick(e) {
    if (!e.target.closest('.ed-dd, .ed-ctx')) closeMenu();
    const b = e.target.closest('button, [data-act], [data-openmap]');
    if (!b || b.disabled) return;
    if (b.dataset.pop) return togglePop(b);
    if (b.dataset.cardmenu) { e.stopPropagation(); return cardMenu(b.dataset.cardmenu, viewRect(b)); }
    if (b.dataset.ctx) return ctxAction(b.dataset.ctx, b.dataset.id);
    if (b.dataset.layer) return toggleLayer(b.dataset.layer);
    if (b.dataset.cstep !== undefined) return setContourStep(+b.dataset.cstep);
    if (b.dataset.perf) { closeMenu(); return toast(engine.togglePerf() ? 'Performans sayacı açık' : 'Performans sayacı kapalı'); }
    if (b.dataset.quality) { closeMenu(); engine.setQuality(b.dataset.quality); return toast(`Görüntü kalitesi: ${b.querySelector('b').textContent}`); }
    if (b.dataset.hist !== undefined) return jumpHistory(+b.dataset.hist);
    if (b.dataset.openmap) return openById(b.dataset.openmap);
    if (b.dataset.tool) return setTool(b.dataset.tool);
    if (b.dataset.view) { view = b.dataset.view; applyView(); return; }
    if (b.dataset.settype) return setSelType(b.dataset.settype);
    if (b.dataset.obj) { brush.objType = b.dataset.obj; savePrefs(); renderPanel(); return; }
    if (b.dataset.tg) { const k = b.dataset.tg, on = !b.classList.contains('on'); b.classList.toggle('on', on); b.setAttribute('aria-checked', on); applyValue(k, on); return; }
    const chip = b.closest('.ed-chips');
    if (chip && b.dataset.v !== undefined) {
      chip.querySelectorAll('button').forEach((x) => x.classList.toggle('on', x === b));
      applyValue(chip.dataset.k, b.dataset.v);
      return;
    }
    const act = b.dataset.act;
    if (!act) return;
    closeMenu();
    if (!map && b.closest('.ed-mapbar')) return;
    return doAct(act, b);
  }

  // Eylemler: düğmeler, komut paleti ve kısayollar aynı yerden çalışır
  function doAct(act, b = null) {
    const MAP_ACTS = new Set(['closeMap', 'publish', 'lockInfo', 'top', 'fly', 'diver', 'briefTour', 'briefCard', 'mini', 'north', 'frame', 'undo', 'redo', 'save', 'saveas', 'export', 'test', 'focusBoat']);
    if (!map && MAP_ACTS.has(act)) return;
    if (isMobile && act === 'test') return;   // mobilde simülasyona yalnız ana ekrandan girilir
    switch (act) {
      case 'menu': if (isMobile) enterFullscreen(); return engine.exitToMenu();
      case 'drawerTools': return toggleDrawer('tools');
      case 'drawerPanel': return toggleDrawer('panel');
      case 'panelPin': return togglePanelPin();
      case 'guide': return showOnboarding(true);
      case 'barHide': case 'barShow': return setBarHidden(act === 'barHide');
      case 'flyExit': return diverPrev ? exitDiver() : exitFly();
      case 'mApply': case 'mUndoPt': case 'mCancel': return mobileEdit(act);
      case 'palette': return openPalette();
      case 'lifeReset': delete map.life.species; delete map.life.turtle; delete map.life.invasives; toast('Canlı listesi bölge ve mevsim önerisine döndü'); return lifeChanged();
      case 'lifeStep': { const id = b.dataset.id, s = lifeSel(); s[id] = clamp((s[id] || 0) + +b.dataset.d, 0, SP.RESIDENT_MAX); return lifeChanged(); }
      case 'lifePlace': brush.objType = b.dataset.id; savePrefs(); setTool('place'); return toast(`${M.OBJECTS[b.dataset.id]?.label || 'Canlı'}: haritaya tıklayarak yerleştir`);
      case 'lifeFocus': {
        const o = map.objects[+b.dataset.oi];
        if (!o) return;
        setTool('select'); sel = new Set([o]); focusOn(o.x, o.z, 14); renderPanel();
        return;
      }
      case 'draftRestore': return restoreDraft();
      case 'draftDrop': return clearDraft().then(renderWelcome);
      case 'keys': return shortcutsDialog();
      case 'closeMap': return confirmLeave(closeMap);
      case 'publish': return publishDialog();
      case 'lockInfo': return lockInfo();
      case 'top': return topView();
      case 'fly': return toggleFly();
      case 'diver': return diverPrev ? exitDiver() : enterDiver();
      case 'briefTour': return briefing.active ? briefing.stop() : briefing.start();
      case 'briefCard': return openBriefingCardModal(map, { modal, toast });
      case 'mini': brush.mini = !brush.mini; savePrefs(); updateNavUi(); return miniDirty(true);
      case 'north': brush.north = !brush.north; savePrefs(); updateNavUi(); return;
      case 'frame': return frameCamera();
      case 'undo': return doUndo(false);
      case 'redo': return doUndo(true);
      case 'save': return save();
      case 'new': return confirmLeave(newDialog);
      case 'open': return confirmLeave(openDialog);
      case 'saveas': return saveAsDialog();
      case 'export': return exportMap();
      case 'import': return $('#edFile', root).click();
      case 'focusBoat': return map.entry ? focusOn(map.entry.x, map.entry.z, 35) : M.dropOf(map) && brush.dropEdit === 'drop' ? focusOn(map.drop.x, map.drop.z, 45) : focusOn(map.boat.x, map.boat.z, 45);
      case 'measureClear': measure = null; return renderMeasure();
      case 'anEdit': { const r = viewRect(b); return editAnchor(+b.dataset.i, { x: r.left - 250, y: r.top + 10 }); }
      case 'anDel': anchors.splice(+b.dataset.i, 1); return renderPanel();
      case 'anApply': return applyAnchors();
      case 'wpPick': wpSel = +b.dataset.i; return renderPanel();
      case 'wpInsert': {
        const leg = M.routeLegs(map)[+b.dataset.i - 1];
        if (leg?.dist) insertWaypoint({ x: (leg.a.x + leg.b.x) / 2, z: (leg.a.z + leg.b.z) / 2 }, leg.i);
        return;
      }
      case 'wpFocus': { const p = map.route?.pts[wpSel]; return p && focusOn(p.x, p.z, 30); }
      case 'wpDel': case 'wpUp': case 'wpDown': case 'routeRev': case 'routeBoat': case 'routeClear': return routeAction(act);
      case 'selRotL': return selTransform(-15);
      case 'selRotR': return selTransform(15);
      case 'selSmaller': return selTransform(0, 0.9);
      case 'selBigger': return selTransform(0, 1.1);
      case 'selUp': return selLift(0.5);
      case 'selDown': return selLift(-0.5);
      case 'selGround': return selLift(0, true);
      case 'selDup': return dupSel();
      case 'selCopy': return copySel();
      case 'selPaste': return pasteClip();
      case 'selDel': return deleteSel();
      case 'anClear': anchors = []; return renderPanel();
      case 'refLoad': return $('#edImg', root).click();
      case 'refClear': clearRef(); persistRef(false); return renderPanel();
      case 'refFit': Object.assign(ref, { size: map.size, x: 0, z: 0, rot: 0 }); updateRef(); persistRef(false); return renderPanel();
      case 'openCrop': resetCrop(); return setTool('crop');
      case 'cropApply': return applyCrop();
      case 'cropReset': resetCrop(); return renderPanel();
      case 'cropTrimN': return adjustCropEdge('N', -20);
      case 'cropTrimS': return adjustCropEdge('S', -20);
      case 'cropTrimW': return adjustCropEdge('W', -20);
      case 'cropTrimE': return adjustCropEdge('E', -20);
      case 'cropExpN': return adjustCropEdge('N', 20);
      case 'cropExpS': return adjustCropEdge('S', 20);
      case 'cropExpW': return adjustCropEdge('W', 20);
      case 'cropExpE': return adjustCropEdge('E', 20);
      case 'sunPreset': return applyValue('sunTime', b?.dataset.t || '13:00');
      case 'test': {
        const v = M.validate(map);
        const boatBad = v.issues.find((i) => i.startsWith('Tekne') || (i.startsWith('Kıyı girişi') && !i.includes('hazırlık suda')));
        if (boatBad) { setTool('boat'); return toast(boatBad, 'bad'); }
        engine.registerMap(map);
        return engine.testDive(map);
      }
    }
  }

  // Resmî haritanın üzerine yalnız ana şifreyle yazılır; şifre yoksa seçenekler sorulur (şifre / kopya / vazgeç)
  async function save({ password } = {}) {
    if (!map) return;
    const pw = password || unlockPw;
    if (map.official && !pw) return lockedDialog();
    try {
      const where = await engine.saveMap(map, { password: pw });
      if (password) unlockPw = password;
      srvOk = where === 'server'; lastSaved = new Date();
      dirty = false; onDisk = true; clearDraft(); setMeta(); pushRecent(map.id);
      toast(where === 'server' ? `Kaydedildi: maps/${map.id}.json` : 'Tarayıcıya kaydedildi', 'good');
    } catch (err) {
      if (err.locked) { unlockPw = null; setMeta(); return lockedDialog(true); }
      toast('Kaydedilemedi: ' + err.message, 'bad');
    }
  }

  // Ana şifre penceresi: doğrulanınca onOk(pw); extra = ek düğmeler [[etiket, fn], ...]
  function passwordModal({ title, body, okLabel, wrong = false, extra = [] }, onOk) {
    modal(`<h3>${title}</h3>${body}
      <label class="ed-field"><span>Ana şifre</span><input name="pw" type="password" autocomplete="off" spellcheck="false"></label>
      <p class="ed-note bad ed-pwerr${wrong ? '' : ' hidden'}">Şifre yanlış.</p>
      <div class="ed-actions"><button class="ed-go" data-a="ok">${ico(ICON.unlock)}${okLabel}</button>${extra.map(([l], i) => `<button class="ed-btn" data-x="${i}">${l}</button>`).join('')}<button class="ed-btn" data-close>Vazgeç</button></div>`, (md, close) => {
      const inp = md.querySelector('[name="pw"]'), err = md.querySelector('.ed-pwerr');
      const go = async () => {
        if (!(await engine.verifyPassword(inp.value))) { err.classList.remove('hidden'); inp.select(); return; }
        close(); onOk(inp.value.replace(/\s+/g, ''));
      };
      md.querySelector('[data-a="ok"]').onclick = go;
      inp.addEventListener('keydown', (e) => { e.stopPropagation(); if (e.key === 'Enter') { e.preventDefault(); go(); } else if (e.key === 'Escape') close(); });
      extra.forEach(([, fn], i) => { md.querySelector(`[data-x="${i}"]`).onclick = () => { close(); fn(); }; });
      setTimeout(() => inp.focus(), 0);
    });
  }

  function lockedDialog(wrong = false) {
    if (engine.staticHosting) {
      return modal(`<h3>Resmî harita</h3><p><b>${esc(map.name)}</b> yayımlanmış bir harita. Değişikliklerini kendi kopyanda saklayabilirsin.</p>
        <div class="ed-actions"><button class="ed-go" data-a="copy">Kopyasını kaydet…</button><button class="ed-btn" data-close>Vazgeç</button></div>`, (md, close) => {
        md.querySelector('[data-a="copy"]').onclick = () => { close(); saveAsDialog(); };
      });
    }
    passwordModal({
      title: 'Resmî harita', okLabel: 'Şifreyle üzerine kaydet', wrong,
      body: `<p><b>${esc(map.name)}</b>, ${esc(M.regionLabel(map.region))} bölgesinin resmî haritası; dosyası kilitli. Değişikliklerini ayrı bir harita olarak <b>Çalışmalarım</b>'a kaydedebilir ya da ana şifreyle resmî haritanın üzerine yazabilirsin.</p>`,
      extra: [['Kopyasını kaydet…', saveAsDialog]],
    }, (pw) => save({ password: pw }));
  }

  function lockInfo() {
    if (!map) return;
    if (engine.staticHosting) {
      if (map.official) return lockedDialog();
      return modal('<h3>Çalışmalarım</h3><p>Harita bu tarayıcıda saklanır. Yedek almak ya da paylaşmak için Dosya → Bilgisayara indir (.json) seçeneğini kullanabilirsin.</p><div class="ed-actions"><button class="ed-btn" data-close>Tamam</button></div>', () => {});
    }
    if (!map.official) {
      return modal(`<h3>Çalışmalarım</h3><p><b>${esc(map.name)}</b> senin çalışman: <b>Kaydet</b> doğrudan <code>maps/${esc(map.id)}.json</code> dosyasına yazar.</p>
        <p>Bölgenin sabit haritaları arasına almak için <b>Dosya → Resmî haritalara ekle</b> (ana şifre).</p>
        <div class="ed-actions"><button class="ed-go" data-a="pub">Resmî haritalara ekle…</button><button class="ed-btn" data-close>Tamam</button></div>`, (md, close) => {
        md.querySelector('[data-a="pub"]').onclick = () => { close(); publishDialog(); };
      });
    }
    if (unlockPw) {
      return modal(`<h3>Kilit açık</h3><p>Bu oturumda ana şifre girildi; resmî haritalarda <b>Kaydet</b> doğrudan üzerine yazar.</p>
        <div class="ed-actions"><button class="ed-go" data-a="lock">${ico(ICON.lock)}Yeniden kilitle</button><button class="ed-btn" data-close>Tamam</button></div>`, (md, close) => {
        md.querySelector('[data-a="lock"]').onclick = () => { unlockPw = null; close(); setMeta(); toast('Resmî haritalar yeniden kilitlendi'); };
      });
    }
    passwordModal({
      title: 'Resmî harita', okLabel: 'Kilidi aç',
      body: `<p><b>${esc(map.name)}</b> kilitli. Ana şifreyi girersen bu oturum boyunca resmî haritalara doğrudan kaydedebilirsin.</p>`,
    }, (pw) => { unlockPw = pw; setMeta(); toast('Kilit açıldı — Kaydet resmî haritanın üzerine yazar', 'good'); });
  }

  function publishDialog() {
    if (!map || map.official || engine.staticHosting) return;
    const regs = Object.entries(M.REGIONS);
    passwordModal({
      title: 'Resmî haritalara ekle', okLabel: 'Resmî yap ve kaydet',
      body: `<p><b>${esc(map.name)}</b> seçtiğin bölgenin resmî haritaları arasına girer ve kilitlenir.</p>
        <label class="ed-field"><span>Bölge</span><select name="preg">${regs.map(([k, l]) => `<option value="${k}" ${k === (map.region || regs[0][0]) ? 'selected' : ''}>${l}</option>`).join('')}</select></label>`,
    }, async (pw) => {
      const reg = $('#edModal', root).querySelector('[name="preg"]')?.value;
      if (reg) map.region = reg;
      if (!map.region) map.region = regs[0][0];
      map.official = true; dirty = true;
      await save({ password: pw });
      if (dirty) { map.official = false; setMeta(); } else { renderPanel(); toast(`${map.name} artık ${M.regionLabel(map.region)} bölgesinin resmî haritası`, 'good'); }
    });
  }

  function exportMap() { if (map) downloadMap(map); }
  function downloadMap(m) {
    const blob = new Blob([JSON.stringify(M.encode(m))], { type: 'application/json' });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob); a.download = `${m.id}.json`; a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 2000);
    toast(`${m.id}.json indirildi`);
  }

  async function importFile(f) {
    try {
      const m = M.decode(JSON.parse(await f.text()));
      m.official = false;   // dışarıdan gelen dosya Çalışmalarım'a girer; resmî yapmak ana şifre ister
      load(m, false); dirty = true; setMeta();
      toast(`${m.name} yüklendi — Çalışmalarım'a saklamak için Kaydet`);
    } catch (err) { toast('Dosya okunamadı: ' + err.message, 'bad'); }
  }
  function onImport(e) {
    const f = e.target.files[0];
    e.target.value = '';
    if (f) confirmLeave(() => importFile(f));
  }
  function onDragOver(e) { if (active && e.dataTransfer?.types?.includes('Files')) { e.preventDefault(); root.classList.add('dropping'); } }
  function onDragLeave(e) { if (!e.relatedTarget) root.classList.remove('dropping'); }
  function onDrop(e) {
    root.classList.remove('dropping');
    if (!active) return;
    const f = e.dataTransfer?.files?.[0];
    if (!f) return;
    e.preventDefault();
    if (f.type.startsWith('image/')) loadRefFile(f);
    else if (f.name.endsWith('.json') || f.type.includes('json')) confirmLeave(() => importFile(f));
    else toast('Görüntü ya da .json harita dosyası bırak', 'bad');
  }

  function modal(html, bind, cls = '') {
    closePalette(); closeMenu();
    const md = $('#edModal', root);
    md.innerHTML = `<div class="ed-dialog ${cls}" role="dialog" aria-modal="true">${html}</div>`;
    md.classList.remove('hidden');
    const close = () => md.classList.add('hidden');
    md.onclick = (e) => { if (e.target === md || e.target.closest('[data-close]')) close(); };
    bind(md, close);
    md.querySelector('input,button.ed-go')?.focus();
  }

  function confirmLeave(next) {
    if (!dirty) return next();
    modal(`<h3>Kaydedilmemiş değişiklikler</h3><p><b>${esc(map.name)}</b> haritasında kaydedilmemiş değişiklikler var.</p>
      <div class="ed-actions"><button class="ed-go" data-a="save">Kaydet ve devam et</button><button class="ed-btn" data-a="discard">Kaydetmeden devam et</button><button class="ed-btn" data-close>Vazgeç</button></div>`, (md, close) => {
      md.querySelector('[data-a="save"]').onclick = async () => { close(); await save(); if (!dirty) next(); };
      md.querySelector('[data-a="discard"]').onclick = () => { close(); dirty = false; clearDraft(); next(); };
    });
  }

  async function uniqueId(name) {
    const ids = new Set((await engine.listMaps()).map((x) => x.id));
    const base = M.slugify(name);
    let id = base, k = 2;
    while (ids.has(id)) id = `${base}-${k++}`;
    return id;
  }

  function newDialog() {
    const TDESC = { flat: 'Tek derinlikte kumluk; gerçek bir bölgeyi sıfırdan kurmak için en iyisi.', slope: 'Kuzeyde sığ, güneye doğru derinleşen kıyı.', reef: 'Sığ kayalık resif platformu ve derin kumluk.', island: 'Ortada kara, çevresinde sığlık ve derinleşen deniz.' };
    modal(`<h3>Yeni harita</h3>
      <label class="ed-field"><span>Ad</span><input name="name" value="Yeni koy" maxlength="48"></label>
      <label class="ed-field"><span>Bölge</span><select name="region">${[...Object.entries(M.REGIONS), ['', 'Yok']].map(([k, l]) => `<option value="${k}" ${k === (map?.region || 'kas') ? 'selected' : ''}>${l}</option>`).join('')}</select></label>
      <label class="ed-field"><span>Boyut</span><select name="size">${[200, 250, 300, 350, 400].map((s) => `<option value="${s}" ${s === 200 ? 'selected' : ''}>${s} × ${s} m</option>`).join('')}</select></label>
      <label class="ed-field"><span>Başlangıç</span><select name="template">${Object.entries(M.TEMPLATES).map(([k, v]) => `<option value="${k}">${v}</option>`).join('')}</select></label>
      <p class="ed-note" id="edTdesc">${TDESC.flat}</p>
      <p class="ed-note">Yeni harita <b>Çalışmalarım</b>'a kaydedilir. Bölgenin resmî haritası yapmak için sonra Dosya → Resmî haritalara ekle.</p>
      <label class="ed-field"><span>Temel derinlik (m)</span><input name="depth" type="number" min="3" max="40" value="14"></label>
      <div class="ed-actions"><button class="ed-go" data-a="create">Oluştur</button><button class="ed-btn" data-close>Vazgeç</button></div>`, (md, close) => {
      const v = (n) => md.querySelector(`[name="${n}"]`).value;
      md.querySelector('[name="template"]').onchange = (e) => { md.querySelector('#edTdesc').textContent = TDESC[e.target.value] || ''; };
      md.querySelector('[data-a="create"]').onclick = async () => {
        const id = await uniqueId(v('name'));
        const m = M.createMap({ id, name: v('name').trim() || 'Yeni koy', size: +v('size'), template: v('template'), depth: clamp(+v('depth') || 14, 3, 40), region: v('region') || null });
        close(); load(m, false); dirty = true; setMeta(); frameCamera();
      };
    });
  }

  function saveAsDialog() {
    if (!map) return;
    modal(`<h3>Kopyasını kaydet</h3><p>Harita yeni adla <b>Çalışmalarım</b>'a ayrı bir dosya olarak kaydedilir; <b>${esc(map.name)}</b> olduğu gibi kalır. Bundan sonra kopya üzerinde çalışırsın.</p>
      <label class="ed-field"><span>Yeni ad</span><input name="name" value="${esc(map.name)} kopya" maxlength="48"></label>
      <div class="ed-actions"><button class="ed-go" data-a="ok">Kaydet</button><button class="ed-btn" data-close>Vazgeç</button></div>`, (md, close) => {
      md.querySelector('[data-a="ok"]').onclick = async () => {
        const name = md.querySelector('[name="name"]').value.trim() || `${map.name} kopya`;
        map.id = await uniqueId(name); map.name = name; map.official = false;
        close(); persistRef(true); await save();
      };
    });
  }

  // Haritalar ikiye ayrılır: resmî haritalar (bölgelere göre, kilitli) ve Çalışmalarım (kopyalar, yeni haritalar)
  const byName = (a, b) => String(a.name).localeCompare(String(b.name), 'tr');
  function groupMaps(list) {
    const regs = Object.keys(M.REGIONS);
    const official = list.filter((m) => m.official);
    return {
      regions: [...regs, ''].map((r) => [r, official.filter((m) => (regs.includes(m.region) ? m.region : '') === r).sort(byName)]).filter(([r, ms]) => r || ms.length),
      work: list.filter((m) => !m.official).sort((a, b) => String(b.updated).localeCompare(String(a.updated))),
    };
  }

  let loadHideTimer = 0;
  function showLoading(title = 'Harita yükleniyor…', sub = '') {
    if (!root) return;
    clearTimeout(loadHideTimer);
    const el = $('#edLoad', root);
    $('#edLoadTitle', root).textContent = title;
    $('#edLoadSub', root).textContent = sub;
    el.classList.remove('hidden', 'out');
  }
  function hideLoading() {
    if (!root) return;
    const el = $('#edLoad', root);
    if (el.classList.contains('hidden')) return;
    requestAnimationFrame(() => requestAnimationFrame(() => {
      el.classList.add('out');
      clearTimeout(loadHideTimer);
      loadHideTimer = setTimeout(() => { el.classList.add('hidden'); el.classList.remove('out'); }, 220);
    }));
  }

  async function openById(id, { startBriefing = false } = {}) {
    const go = async () => {
      const meta = mapList.find((x) => x.id === id);
      // Harita JSON'u arka planda yüklenirken önce yön yataya otursun; yükleniyor yazısı dikeyde belirip dönmesin
      const mapP = engine.loadMap(id);
      await ensureViewOrientation('landscape');
      showLoading(meta?.name || 'Harita yükleniyor…', startBriefing ? 'Brifing hazırlanıyor' : 'Harita hazırlanıyor');
      await new Promise((r) => requestAnimationFrame(r));
      try {
        const m = await mapP;
        $('#edModal', root).classList.add('hidden');
        load(m, true, { skipOnboarding: startBriefing });
        if (startBriefing) briefing.start();
      } catch (err) { toast(err.message, 'bad'); }
      finally { hideLoading(); }
    };
    return map && map.id !== id ? confirmLeave(go) : map ? (startBriefing ? briefing.start() : undefined) : go();
  }

  async function openDialog() {
    const { regions, work } = groupMaps(await engine.listMaps());
    const where = (m) => (m.local ? 'tarayıcıda' : `maps/${esc(m.id)}.json`);
    const item = (m) => `<li class="${m.id === map?.id ? 'cur' : ''}"><b>${m.official ? `<i class="ed-lk">${ico(ICON.lock)}</i>` : ''}${esc(m.name)}</b><small>${esc(m.kind || '')} · ${m.size} m${m.official ? '' : ` · ${esc(M.regionLabel(m.region))}`} · ${where(m)}${m.updated ? ' · ' + new Date(m.updated).toLocaleString('tr') : ''}</small>
      <span><button class="ed-btn" data-open="${esc(m.id)}">Aç</button>${engine.staticHosting && m.official ? '' : `<button class="ed-btn danger" data-del="${esc(m.id)}" data-off="${m.official ? 1 : 0}">Sil</button>`}</span></li>`;
    const body = `<h4 class="ed-sup">Resmî haritalar<small>${engine.staticHosting ? 'kilitli' : 'kilitli · ana şifreyle değişir'}</small></h4>`
      + regions.map(([r, ms]) => `<h4 class="ed-group">${esc(M.regionLabel(r || null))}<small>${ms.length} harita</small></h4>`
        + (ms.length ? `<ul class="ed-list">${ms.map(item).join('')}</ul>` : '<p class="ed-empty">Bu bölgede henüz resmî harita yok.</p>')).join('')
      + `<h4 class="ed-sup">Çalışmalarım<small>${work.length} harita · serbestçe kaydedilir</small></h4>`
      + (work.length ? `<ul class="ed-list">${work.map(item).join('')}</ul>` : '<p class="ed-empty">Kopyaladığın ya da yeni oluşturduğun haritalar burada durur.</p>');
    modal(`<h3>Haritalar</h3><div class="ed-groups">${body}</div>
      <div class="ed-actions"><button class="ed-btn" data-close>Kapat</button></div>`, (md, close) => {
      md.querySelectorAll('[data-open]').forEach((b) => (b.onclick = () => {
        const id = b.dataset.open;
        if (map?.id === id) return close();
        close(); openById(id);
      }));
      md.querySelectorAll('[data-del]').forEach((b) => (b.onclick = () => {
        if (b.dataset.sure !== '1') { b.dataset.sure = '1'; b.textContent = 'Emin misin?'; return; }
        if (b.dataset.off === '1' && !unlockPw) close();
        deleteFlow(b.dataset.del, b.dataset.off === '1', () => { openDialog(); if (!map) renderWelcome(); });
      }));
    });
  }


  // ------------------------------------------------------------------ durum çubuğu
  const hhmm = (d) => d.toLocaleTimeString('tr', { hour: '2-digit', minute: '2-digit' });
  function setInfo() {
    const el = root && $('#edInfo', root);
    if (!el) return;
    const srv = srvOk === null ? '' : `<span class="ed-dot ${srvOk ? 'ok' : 'off'}"></span>${srvOk ? 'Sunucu' : 'Sunucu yok · tarayıcıya kaydedilir'}`;
    const st = !map ? '' : dirty ? '<span class="ed-dot warn"></span>Kaydedilmemiş değişiklik' : lastSaved ? `Kaydedildi ${hhmm(lastSaved)}` : onDisk ? 'Kaydedildi' : 'Henüz kaydedilmedi';
    el.innerHTML = [srv, map ? `<code>maps/${esc(map.id)}.json</code>` : '', st].filter(Boolean).join('<i>·</i>');
  }
  async function checkServer() { srvOk = await engine.serverOk(); setInfo(); }

  // ------------------------------------------------------------------ katmanlar
  function toggleLayer(k) {
    if (k === 'ref') { ref.on = !ref.on; updateRef(); persistRef(false); if (tool === 'ref') renderPanel(); }
    else { layers[k] = !layers[k]; try { localStorage.setItem(LAYER_KEY, JSON.stringify(layers)); } catch { /* yok say */ } }
    applyLayers(); renderLayers();
    if (k === 'contours') {
      if (layers.contours && !contourPts.length) rebuildContourLabels();
      updateContourUi();
      if (!$('#edContourPop', root)?.classList.contains('hidden')) renderContourPop();
    }
    if (k === 'route' && tool === 'route') renderPanel();
    const hidden = LAYERS.filter(([key]) => !layers[key]).length;
    $('[data-pop="edLayers"]', root).classList.toggle('on', hidden > 0);
  }
  function applyLayers(all = false) {
    engine.scene?.traverse((o) => { const l = o.userData.layer; if (l && l in layers) o.visible = all || layers[l]; });
    appliedInstanceVersion = world?.edit.instanceVersion ?? -1;
  }

  // ------------------------------------------------------------------ geçmiş
  // Geçmişte n. adımın sonrasına git (0 = ilk hâl); ara hâller kurulmadan tek seferde
  function jumpHistory(n) {
    if (!map || n === undo.length || n < 0 || n > undo.length + redo.length) return;
    let cur = snapState();
    while (undo.length > n) { const st = undo.pop(); cur.label = st.label; redo.push(cur); cur = st; }
    while (undo.length < n && redo.length) { const st = redo.pop(); cur.label = st.label; undo.push(cur); cur = st; }
    restore(cur); updateUndoUi(); renderHistory();
  }

  // ------------------------------------------------------------------ ölçek çubuğu
  const NICE = [0.5, 1, 2, 5, 10, 20, 25, 50, 100, 200, 250, 500, 1000];
  let scaleKey = '';
  function updateScale() {
    const el = $('#edScale', root), H = canvas.clientHeight;
    if (diverPrev || !H) { if (scaleKey !== 'off') { el.classList.add('hidden'); scaleKey = 'off'; } return; }
    const d = fly ? Math.max(5, camera.position.y - world.heightAt(camera.position.x, camera.position.z)) : camera.position.distanceTo(controls.target);
    const mpp = (2 * d * Math.tan(camera.fov * Math.PI / 360)) / H;
    const len = NICE.filter((v) => v / mpp <= 140).pop() || NICE[0], px = Math.round(len / mpp);
    const key = `${len}|${px}`;
    if (key === scaleKey) return;
    scaleKey = key; el.classList.remove('hidden');
    el.querySelector('i').style.width = px + 'px';
    el.querySelector('span').textContent = len >= 1000 ? `${len / 1000} km` : `${len} m`;
  }

  function showWelcome() {
    setViewOrientation(isPhone() ? 'portrait' : null);
    if (briefing.active) briefing.stop();
    if (diverPrev) exitDiver();
    if (fly) exitFly();
    map = null; world = null;
    for (const l of HELPERS) l.removeFromParent();
    marker.removeFromParent(); entryMark.removeFromParent(); dropMark.removeFromParent();
    detachRef();
    contourPts = [];
    if (root) {
      setLabels([]);
      updateCropHandles(false);
      $('#edTip', root)?.classList.add('hidden');
    }
    undo.length = 0; redo.length = 0; dirty = false; onDisk = false;
    root.classList.add('ed-nomap');
    $('#edWelcome', root).classList.remove('hidden');
    $('#edCursor', root).textContent = 'Açık harita yok';
    $('#edCamD', root).textContent = '';
    renderWelcome();
  }
  function closeMap() { showWelcome(); }

  function load(m, saved = true, { skipOnboarding = false } = {}) {
    setViewOrientation('landscape');
    if (briefing.active) briefing.stop();
    map = m; onDisk = saved; dirty = false;
    view = 'depth';   // harita her açılışta Derinlik görünümünde başlar
    root.classList.remove('ed-nomap');
    $('#edWelcome', root).classList.add('hidden');
    if (saved) pushRecent(m.id);
    lastSaved = saved && m.updated ? new Date(m.updated) : null;
    $('#edCursor', root).textContent = '—';
    undo.length = 0; redo.length = 0;
    measure = null; measuring = false; rampDrag = null; painting = false; anchors = []; draft = null; hideAsk();
    if (isMobile) { enterFullscreen(); tool = 'pan'; syncOrbitButtons(); root.classList.remove('ed-tools-open'); if (!root.classList.contains('ed-panel-pin')) root.classList.remove('ed-panel-open'); }
    sel.clear(); selDrag = null; boxSel = null; wpSel = -1; wpDrag = null;
    resetCrop();
    rebuild();
    if (diverPrev) exitDiver();
    if (fly) exitFly();
    frameCamera();
    setMeta();
    miniDirty(true);
    updateUndoUi();
    renderPanel();
    restoreRef();
    if (!skipOnboarding) setTimeout(() => { if (active && map && !briefing.active) showOnboarding(false); }, 180);
  }

  // ------------------------------------------------------------------ yaşam döngüsü
  const preventCtx = (e) => e.preventDefault();
  const onBeforeUnload = (e) => { if (active && dirty) { writeDraft(); e.preventDefault(); e.returnValue = ''; } };
  function open(m) {
    if (!root) buildDom();
    root.classList.remove('hidden');
    active = true;
    controls = new OrbitControls(camera, canvas);
    controls.mouseButtons = { LEFT: -1, MIDDLE: THREE.MOUSE.PAN, RIGHT: THREE.MOUSE.ROTATE };
    controls.enableDamping = true; controls.dampingFactor = 0.12;
    controls.maxPolarAngle = Math.PI / 2 - 0.02; controls.minDistance = 3; controls.maxDistance = 900;   // hedefin altından bakılmaz
    controls.screenSpacePanning = false;
    syncOrbitButtons();
    canvas.addEventListener('pointerdown', onPointerDown);
    window.addEventListener('pointerup', onPointerUp);
    canvas.addEventListener('pointermove', onPointerMove);
    canvas.addEventListener('pointerleave', onPointerLeave);
    canvas.addEventListener('wheel', onWheel, { capture: true, passive: false });
    canvas.addEventListener('contextmenu', preventCtx);
    window.addEventListener('dragover', onDragOver);
    window.addEventListener('dragleave', onDragLeave);
    window.addEventListener('drop', onDrop);
    window.addEventListener('beforeunload', onBeforeUnload);
    window.addEventListener('pointermove', onLookMove);
    window.addEventListener('blur', clearHeld);
    if (m) load(m, true);
    else if (map) resume();
    else showWelcome();
    updateNavUi();
  }

  // Menü'den / denemeden dönüş: harita (kaydedilmemiş değişiklikler, geri al geçmişi) olduğu gibi; sahne yeniden kurulur
  function resume() {
    setViewOrientation('landscape');
    root.classList.remove('ed-nomap');
    $('#edWelcome', root).classList.add('hidden');
    rebuild();
    if (camSave) { camera.position.copy(camSave.pos); controls.target.copy(camSave.target); camera.lookAt(controls.target); controls.update(); }
    else frameCamera();
    setMeta(); miniDirty(true); updateUndoUi(); renderPanel();
  }

  function close() {
    if (!active) return;
    if (briefing.active) briefing.stop();
    active = false;
    camSave = map && !diverPrev && !fly && controls ? { pos: camera.position.clone(), target: controls.target.clone() } : null;
    cancelDrag(); painting = false; boatDrag = null; cropDrag = null; spacePan = false; held.clear();
    canvas.classList.remove('ed-pan', 'ed-panning');
    if (diverPrev) exitDiver();
    if (fly) exitFly();
    camera.rotation.order = 'YXZ';   // oyun kamerası (bakış: önce yaw, sonra pitch); XYZ'de çapraz fare hareketi başı yana çevirir
    window.removeEventListener('pointermove', onLookMove);
    window.removeEventListener('blur', clearHeld);
    root?.classList.add('hidden');
    hideAsk(); draft = null;
    controls?.dispose(); controls = null;
    canvas.removeEventListener('pointerdown', onPointerDown);
    window.removeEventListener('pointerup', onPointerUp);
    canvas.removeEventListener('pointermove', onPointerMove);
    canvas.removeEventListener('pointerleave', onPointerLeave);
    canvas.removeEventListener('wheel', onWheel, { capture: true });
    canvas.removeEventListener('contextmenu', preventCtx);
    window.removeEventListener('dragover', onDragOver);
    window.removeEventListener('dragleave', onDragLeave);
    window.removeEventListener('drop', onDrop);
    window.removeEventListener('beforeunload', onBeforeUnload);
    applyLayers(true);   // oyun sahnesi tam görünsün
    for (const l of HELPERS) l.removeFromParent();
    marker.removeFromParent(); entryMark.removeFromParent(); dropMark.removeFromParent();
  }

  const clearHeld = () => { held.clear(); look = null; if (spacePan) { spacePan = false; syncOrbitButtons(); } };
  function key(e) {
    if (!active) return false;
    const tag = e.target.tagName;
    if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') { if (e.code === 'Escape') e.target.blur(); return true; }
    if (e.type === 'keyup') {
      held.delete(e.code);
      if (e.code === 'Space' && spacePan) { spacePan = false; syncOrbitButtons(); }
      return true;
    }
    const mod = e.ctrlKey || e.metaKey;
    const md = $('#edModal', root), modalOpen = !md.classList.contains('hidden');
    if (e.code === 'Space' && !mod && !modalOpen && map && !fly && !briefing.active) {
      e.preventDefault();
      if (!spacePan) { spacePan = true; syncOrbitButtons(); }
      return true;
    }
    if (mod && e.code === 'KeyK') { e.preventDefault(); if (!modalOpen) openPalette(); return true; }
    if (mod && e.code === 'KeyO') { e.preventDefault(); if (!modalOpen) confirmLeave(openDialog); return true; }
    if ((e.key === '?' || (e.code === 'Slash' && e.shiftKey)) && !modalOpen) { e.preventDefault(); shortcutsDialog(); return true; }
    if (e.code === 'Escape' && anyPopOpen()) { closeMenu(); return true; }
    if (!map) {   // başlangıç ekranı
      if (e.code === 'Escape' && modalOpen) md.classList.add('hidden');
      return true;
    }
    if (mod && e.code === 'KeyZ') { e.preventDefault(); doUndo(e.shiftKey); return true; }
    if (mod && e.code === 'KeyY') { e.preventDefault(); doUndo(true); return true; }
    if (mod && e.code === 'KeyS') { e.preventDefault(); save(); return true; }
    if (mod && tool === 'select') {
      if (e.code === 'KeyC') { e.preventDefault(); copySel(); return true; }
      if (e.code === 'KeyV') { e.preventDefault(); pasteClip(); return true; }
      if (e.code === 'KeyD') { e.preventDefault(); dupSel(); return true; }
      if (e.code === 'KeyA') { e.preventDefault(); sel = new Set(map.objects); renderPanel(); toast(`${sel.size} nesne seçildi`); return true; }
    }
    if (mod) return true;
    if (modalOpen) { if (e.code === 'Escape') md.classList.add('hidden'); return true; }
    if (e.code === 'Escape') {
      if (briefing.active) briefing.stop();
      else if (diverPrev) exitDiver();
      else if (fly) exitFly();
      else if (tool === 'select' && sel.size) { sel.clear(); renderPanel(); }
      else if (!cancelDrag()) {
        if (anchors.length && ANCHOR_TOOLS.includes(tool)) {
          if (performance.now() - escArm < 1800) { anchors = []; renderPanel(); toast('Bekleyen işaretler kaldırıldı'); }
          else { escArm = performance.now(); toast('Bekleyen işaretleri kaldırmak için tekrar Esc'); }
          return true;
        }
        if (tool === 'measure' && measure) { measure = null; renderMeasure(); }
      }
      return true;
    }
    if (e.target.classList?.contains('ed-sl') && /^Arrow|Home|End/.test(e.key)) return true;
    if (e.code === 'Enter' || e.code === 'NumpadEnter') {
      if (e.target.tagName === 'BUTTON') return true;
      if (tool === 'crop') applyCrop();
      else if (draft && LINE_TOOLS.includes(tool)) finishDraft();
      else if (anchors.length && ANCHOR_TOOLS.includes(tool)) applyAnchors();
      return true;
    }
    if (e.code === 'Backspace' || e.code === 'Delete') {
      if (tool === 'select') deleteSel();
      else if (tool === 'route' && map.route) { if (wpSel < 0) wpSel = map.route.pts.length - 1; routeAction('wpDel'); }
      else if (draft) { draft.pts.pop(); if (!draft.pts.length) draft = null; renderPanel(); }
      else if (anchors.length && ANCHOR_TOOLS.includes(tool)) { anchors.pop(); renderPanel(); }
      return true;
    }
    if (tool === 'select' && sel.size) {
      const st = e.shiftKey ? 5 : 15;
      if (e.key === ',' || e.key === '<') { selTransform(-st); return true; }
      if (e.key === '.' || e.key === '>') { selTransform(st); return true; }
      if (e.key === '-' || e.key === '_') { selTransform(0, 0.9); return true; }
      if (e.key === '=' || e.key === '+') { selTransform(0, 1.1); return true; }
      if (e.code === 'PageUp') { selLift(e.shiftKey ? 0.1 : 0.5); return true; }
      if (e.code === 'PageDown') { selLift(e.shiftKey ? -0.1 : -0.5); return true; }
    }
    if (briefing.active && briefing.handleKey(e)) return true;
    held.add(e.code);
    if (fly && (e.code === 'KeyQ' || e.code === 'KeyE')) return true;   // uçuşta alçal/yüksel
    if (e.code === 'KeyG' && !e.repeat) { toggleFly(); return true; }
    if (e.code === 'KeyH' && !e.repeat) { if (diverPrev) exitDiver(); else enterDiver(); return true; }
    if (e.code === 'KeyN' && !e.repeat) { brush.mini = !brush.mini; savePrefs(); updateNavUi(); miniDirty(true); return true; }
    if (e.code === 'BracketLeft') { brush.radius = Math.max(1, brush.radius - 1); savePrefs(); renderPanel(); }
    else if (e.code === 'BracketRight') { brush.radius = Math.min(40, brush.radius + 1); savePrefs(); renderPanel(); }
    else if (e.code === 'KeyT') topView();
    else if (e.code === 'KeyF') frameCamera();
    else if (e.code === 'Tab') { e.preventDefault(); view = { natural: 'clear', clear: 'depth', depth: 'natural' }[view]; applyView(); }
    else if (!e.repeat && e.key?.length === 1) {
      const t = ALL_TOOLS.find((x) => x.key === e.key.toUpperCase());
      if (t) setTool(t.id);
    }
    return true;
  }

  // Kamera zeminin altına inmez: hedef zeminde ya da üstünde, kamera çevresindeki en yüksek noktanın en az 1.5 m üstünde
  function keepAboveGround() {
    const t = controls.target, c = camera.position, H = world.surfaceAt;
    const gt = H(t.x, t.z);
    if (t.y < gt) { const d = gt - t.y; t.y += d; c.y += d; }
    let g = H(c.x, c.z);
    for (let k = 0; k < 6; k++) { const a = (k / 6) * Math.PI * 2; g = Math.max(g, H(c.x + Math.cos(a) * 1.2, c.z + Math.sin(a) * 1.2)); }
    if (c.y < g + 1.5) { c.y = g + 1.5; camera.lookAt(t); }
  }

  // Her kare: kamera, imleç, fırça
  let lastPending = false;
  function update(dt) {
    if (!active || !world) return;
    if (briefing.active) {
      briefing.update(dt);
      drawMiniOverlay();
      updateGuides();
      updateNorth();
      updateScale();
      if (appliedInstanceVersion !== world.edit.instanceVersion) applyLayers();
      return;
    }
    if (fly) flyStep(dt);
    // WASD: hedef + kamera zemin düzleminde kayar
    const mv = fly ? new THREE.Vector3() : new THREE.Vector3((held.has('KeyD') ? 1 : 0) - (held.has('KeyA') ? 1 : 0), 0, (held.has('KeyS') ? 1 : 0) - (held.has('KeyW') ? 1 : 0));
    if (mv.lengthSq()) {
      const yaw = Math.atan2(camera.position.x - controls.target.x, camera.position.z - controls.target.z);
      mv.applyAxisAngle(new THREE.Vector3(0, 1, 0), yaw).multiplyScalar(dt * Math.max(10, camera.position.distanceTo(controls.target) * 0.8));
      controls.target.add(mv); camera.position.add(mv);
    }
    if (!fly) { controls.update(); keepAboveGround(); }
    if (isMobile) { const pe = pendingEdit(); if (pe !== lastPending) { lastPending = pe; $('#edApply', root).classList.toggle('hidden', !pe); } }
    hit = mouseIn ? pick() : null;
    const camD = -camera.position.y, cg = -world.heightAt(camera.position.x, camera.position.z);
    const cd = $('#edCamD', root), cdt = camD > 0 ? `kamera ${camD.toFixed(1)} m · dibe ${(cg - camD).toFixed(1)} m` : `kamera yüzeyin ${(-camD).toFixed(0)} m üstünde`;
    if (cd.textContent !== cdt) cd.textContent = cdt;
    if (isMobile && fly) {
      // Su altı bakışı / uçuş: kameranın anlık derinliği ve dibe uzaklığı
      const chip = $('#edDepthChip', root), main = camD > 0 ? `${camD.toFixed(1)} m` : `+${(-camD).toFixed(0)} m`, sub = camD > 0 ? `dibe ${Math.max(0, cg - camD).toFixed(1)} m` : 'yüzeyin üstünde';
      if (chip.firstChild.textContent !== main) chip.firstChild.textContent = main;
      if (chip.lastChild.textContent !== sub) chip.lastChild.textContent = sub;
    }
    drawMiniOverlay();
    if (hit) {
      // Kaya üstündeyse kayanın tepesi; altındaki zemin ayrıca gösterilir
      const top = world.solidTopAt(hit.x, hit.z), onRock = top > world.heightAt(hit.x, hit.z) + 0.15;
      const dz = -M.baseHeight(map, hit.x, hit.z), d = onRock ? -top : dz;
      $('#edCursor', root).textContent = `x ${hit.x.toFixed(1)}  z ${hit.z.toFixed(1)}  ·  derinlik ${d.toFixed(1)} m${onRock ? ` (kaya tepesi; zemin ${dz.toFixed(1)} m)` : ''}  ·  eğim ${M.slopeDeg(map, hit.x, hit.z).toFixed(0)}°  ·  kum ${M.SAND_TONES[M.sandAt(map, hit.x, hit.z)].replace(/ \(.*\)/, '')}  ·  kaya %${Math.round(M.layerAt(map, 'rock', hit.x, hit.z) * 100)}  ·  çayır %${Math.round(M.layerAt(map, 'seagrass', hit.x, hit.z) * 100)}`;
    }
    if (painting && hit) applyStroke(Math.min(dt, 0.05));
    if (boatDrag && hit && map.drop && !map.entry && brush.dropEdit === 'drop' && hit.distanceTo(boatDrag) > 1.5) {
      map.drop.heading = Math.round(M.bearing(map.drop.x, map.drop.z, hit.x, hit.z));
      updateStart();
    } else if (boatDrag && hit && map.entry && hit.distanceTo(boatDrag) > 1.5) {
      map.entry.heading = Math.round(M.bearing(map.entry.x, map.entry.z, hit.x, hit.z));
      updateStart();
    } else if (boatDrag && hit && hit.distanceTo(boatDrag) > 1.5) {
      map.boat.yaw = Math.atan2(-(hit.z - map.boat.z), hit.x - map.boat.x);
      world.edit.setBoat(map.boat.x, map.boat.z, map.boat.yaw);
    }
    if (rampDrag && hit) { rampDrag.b.x = hit.x; rampDrag.b.z = hit.z; }
    if (cropDrag) {
      const p = pickPlaneY0() || hit;
      if (p) {
        const snap5 = (v) => Math.round(v / 5) * 5;
        if (cropDrag.mode === 'move') {
          cropCfg.ox = clamp(snap5(cropDrag.ox + p.x - cropDrag.sx), -250, 250);
          cropCfg.oz = clamp(snap5(cropDrag.oz + p.z - cropDrag.sz), -250, 250);
        } else if (cropDrag.mode === 'E') {
          const west = cropDrag.ox - cropDrag.size / 2;
          const sz = clamp(snap5(p.x - west), M.MIN_SIZE, M.MAX_SIZE);
          cropCfg.size = sz; cropCfg.ox = clamp(Math.round((west + sz / 2) * 2) / 2, -250, 250);
        } else if (cropDrag.mode === 'W') {
          const east = cropDrag.ox + cropDrag.size / 2;
          const sz = clamp(snap5(east - p.x), M.MIN_SIZE, M.MAX_SIZE);
          cropCfg.size = sz; cropCfg.ox = clamp(Math.round((east - sz / 2) * 2) / 2, -250, 250);
        } else if (cropDrag.mode === 'S') {
          const north = cropDrag.oz - cropDrag.size / 2;
          const sz = clamp(snap5(p.z - north), M.MIN_SIZE, M.MAX_SIZE);
          cropCfg.size = sz; cropCfg.oz = clamp(Math.round((north + sz / 2) * 2) / 2, -250, 250);
        } else if (cropDrag.mode === 'N') {
          const south = cropDrag.oz + cropDrag.size / 2;
          const sz = clamp(snap5(south - p.z), M.MIN_SIZE, M.MAX_SIZE);
          cropCfg.size = sz; cropCfg.oz = clamp(Math.round((south - sz / 2) * 2) / 2, -250, 250);
        }
      }
    }
    if (selDrag && hit) dragSelection();
    if (wpDrag && hit && map.route?.pts[wpDrag.i]) {
      const p = map.route.pts[wpDrag.i];
      if (!wpDrag.moved && Math.hypot(hit.x - p.x, hit.z - p.z) > 0.3) { snapshot(); wpDrag.moved = true; }
      if (wpDrag.moved) { p.x = +hit.x.toFixed(1); p.z = +hit.z.toFixed(1); }
    }
    if (measuring && hit) { measure.b.x = hit.x; measure.b.z = hit.z; paintMeasure(); }
    updateGuides();
    updateNorth();
    updateScale();
    if (appliedInstanceVersion !== world.edit.instanceVersion) applyLayers();
    if (dirty && (draftT += dt) > 5) { draftT = 0; writeDraft(); setInfo(); }
  }

  return {
    open, close, update, key, toast,
    rebuildScene() { if (map && world) rebuild(); },
    get active() { return active; },
    get view() { return view; },
    get diverEye() { return !!diverPrev || briefing.isUnderwater; },
    get showSurface() { return layers.surface; },
    get focus() { return briefing.active ? briefing.focus : controls ? controls.target : camera.position; },
    get map() { return map; },
  };
}
