// Mobil kabuk (çekmeceler, sabit panel, üst çubuk) ve dokunma kontrolleri (jestler + sanal joystick).
import * as THREE from 'three';
import { isPhone, viewPoint, viewRect } from '../device.js';
import { classifyPair, pairDelta, pairFrame } from './gestures.js';
import { $, clamp, ICON, ico, LINE_TOOLS, ANCHOR_TOOLS, PIN_KEY, BAR_KEY } from './constants.js';

export function createTouchController(ctx) {
  const { camera, canvas, raycaster, held, fwd } = ctx;
  const ALT_TOOLS = ['flatten', 'pin', 'route'];
  const tp = new Map();
  let tg = null;
  const joy = { x: 0, y: 0 };
  const grabPlane = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0);
  const tv = new THREE.Vector3(), tOff = new THREE.Vector3(), tNdc = new THREE.Vector2(), tSph = new THREE.Spherical(), UP = new THREE.Vector3(0, 1, 0);

  // ------------------------------------------------------------------ mobil kabuk
  function setupMobile() {
    const root = ctx.getRoot();
    root.classList.add('ed-mobile');
    setupTouchUi();
    // Dosya, Katmanlar, Kontur ve Geçmiş açılır pencereleri ⋯ menüsünün altına taşınır
    const more = $('#edMoreWrap', root);
    for (const id of ['edMenu', 'edLayers', 'edContourPop', 'edHist']) more.appendChild($('#' + id, root));
    let pinned = false;
    try { pinned = !isPhone() && localStorage.getItem(PIN_KEY) === '1'; } catch { /* yok */ }
    root.classList.toggle('ed-panel-pin', pinned);
    try { root.classList.toggle('ed-bar-hidden', localStorage.getItem(BAR_KEY) === '1'); } catch { /* yok */ }
    // Haritaya ilk dokunuş açık çekmeceyi kapatır; araç o dokunuşla çalışmaz
    canvas.addEventListener('pointerdown', (e) => {
      if (!root.classList.contains('ed-tools-open') && !(root.classList.contains('ed-panel-open') && !root.classList.contains('ed-panel-pin'))) return;
      closeDrawers();
      e.stopImmediatePropagation();
      e.preventDefault();
    }, true);
  }

  function setBarHidden(on) {
    const root = ctx.getRoot();
    ctx.closeMenu();
    root.classList.toggle('ed-bar-hidden', on);
    try { localStorage.setItem(BAR_KEY, on ? '1' : '0'); } catch { /* yok */ }
  }

  function closeDrawers() { ctx.getRoot()?.classList.remove('ed-tools-open', 'ed-panel-open'); }

  function toggleDrawer(which) {
    const root = ctx.getRoot();
    if (which === 'panel' && root.classList.contains('ed-panel-pin')) return togglePanelPin();
    const cls = which === 'tools' ? 'ed-tools-open' : 'ed-panel-open';
    const open = !root.classList.contains(cls);
    ctx.closeMenu();
    if (isPhone() || which === 'tools') root.classList.remove('ed-tools-open', ...(root.classList.contains('ed-panel-pin') ? [] : ['ed-panel-open']));
    root.classList.toggle(cls, open);
  }

  function togglePanelPin() {
    const root = ctx.getRoot();
    const on = !root.classList.contains('ed-panel-pin');
    root.classList.toggle('ed-panel-pin', on);
    root.classList.toggle('ed-panel-open', on);
    try { localStorage.setItem(PIN_KEY, on ? '1' : '0'); } catch { /* yok */ }
    ctx.renderPanel();
  }

  function mobilePanelHead() {
    const root = ctx.getRoot();
    return '<div class="ed-pbtns">'
      + (isPhone() ? '' : `<button class="ed-ico${root.classList.contains('ed-panel-pin') ? ' on' : ''}" data-act="panelPin" title="Paneli sabitle: harita yanında açık kalsın" aria-label="Paneli sabitle">${ico(ICON.pinPanel)}</button>`)
      + `<button class="ed-ico" data-act="drawerPanel" title="Paneli kapat" aria-label="Paneli kapat">${ico(ICON.close)}</button></div>`;
  }

  // ------------------------------------------------------------------ dokunma
  function syncCam() {
    if (!ctx.isFly()) camera.lookAt(ctx.getControls().target);
    camera.updateMatrixWorld();
  }

  function groundAt(x, y, planeY) {
    syncCam();
    const controls = ctx.getControls();
    const r = viewRect(canvas);
    tNdc.set(((x - r.left) / r.width) * 2 - 1, -((y - r.top) / r.height) * 2 + 1);
    raycaster.setFromCamera(tNdc, camera);
    grabPlane.constant = -planeY;
    const p = raycaster.ray.intersectPlane(grabPlane, new THREE.Vector3());
    const far = Math.max(300, camera.position.distanceTo(controls.target) * 6);
    return p && p.distanceTo(camera.position) < far ? p : null;
  }

  function grabTo(g, x, y) {
    const p = groundAt(x, y, g.y);
    if (!p) return;
    tv.subVectors(g, p);
    tv.y = 0;
    const lim = ctx.getMap().size / 2 + 150, t = ctx.getControls().target;
    tv.x = clamp(t.x + tv.x, -lim, lim) - t.x;
    tv.z = clamp(t.z + tv.z, -lim, lim) - t.z;
    camera.position.add(tv);
    t.add(tv);
    syncCam();
  }

  function tiltBy(dphi) {
    const controls = ctx.getControls();
    tOff.subVectors(camera.position, controls.target);
    tSph.setFromVector3(tOff);
    tSph.phi = clamp(tSph.phi + dphi, 0.02, controls.maxPolarAngle);
    tOff.setFromSpherical(tSph);
    camera.position.copy(controls.target).add(tOff);
    syncCam();
  }

  function mapGesture(prev, cur, d) {
    const controls = ctx.getControls();
    const g = groundAt(prev.cx, prev.cy, controls.target.y);
    if (!g) return;
    tOff.subVectors(camera.position, controls.target);
    const dist = tOff.length(), s = clamp(dist / d.scale, controls.minDistance, controls.maxDistance) / dist;
    controls.target.sub(g).multiplyScalar(s).add(g);
    tOff.multiplyScalar(s);
    if (d.rot) { controls.target.sub(g).applyAxisAngle(UP, d.rot).add(g); tOff.applyAxisAngle(UP, d.rot); }
    camera.position.copy(controls.target).add(tOff);
    grabTo(g, cur.cx, cur.cy);
  }

  function fakeEvt(t, extra = {}) {
    return {
      viewPosition: { x: t.x, y: t.y }, button: 0, pointerId: t.id, pointerType: 'touch',
      altKey: false, ctrlKey: false, metaKey: false,
      shiftKey: ctx.getTool() === 'select' && ctx.brush.multiSel,
      target: canvas, preventDefault() {}, stopPropagation() {}, ...extra,
    };
  }

  function startTool(t, alt = false) {
    clearTimeout(tg?.timer);
    tg = { kind: 'tool', id: t.id };
    ctx.onPointerDown(fakeEvt(t, { altKey: alt }));
    if (alt) navigator.vibrate?.(12);
  }

  function onTouchDown(e) {
    if (e.pointerType !== 'touch' || !ctx.isActive() || !ctx.getMap()) return;
    e.stopImmediatePropagation();
    e.preventDefault();
    try { canvas.setPointerCapture(e.pointerId); } catch { /* yapay olay */ }
    const { x, y } = viewPoint(e);
    const t = { id: e.pointerId, x, y, x0: x, y0: y };
    tp.set(e.pointerId, t);
    ctx.closeMenu();
    if (ctx.hasAskCb()) ctx.finishAsk(true);
    const tool = ctx.getTool();
    if (tp.size === 1) {
      if (ctx.isFly()) { tg = { kind: 'look' }; return; }
      if (tool === 'pan') { tg = { kind: 'pan', g: groundAt(t.x, t.y, ctx.getControls().target.y) }; return; }
      ctx.onPointerMove(fakeEvt(t));
      const alt = ALT_TOOLS.includes(tool);
      tg = { kind: 'pend', timer: setTimeout(() => { if (tg?.kind === 'pend') startTool({ ...t, x: t.x0, y: t.y0 }, alt); }, alt ? 450 : 110) };
      return;
    }
    if (tp.size === 2) {
      if (tg?.kind === 'pend') clearTimeout(tg.timer);
      if (tg?.kind === 'tool') ctx.onPointerUp({ button: 0 });
      const [a, b] = [...tp.values()];
      tg = { kind: 'two', a0: { ...a }, b0: { ...b }, prev: pairFrame(a, b), mode: null };
    }
  }

  function onTouchMove(e) {
    if (e.pointerType !== 'touch') return;
    const t = tp.get(e.pointerId);
    if (!t || !tg) return;
    const { x, y } = viewPoint(e), dx = x - t.x, dy = y - t.y;
    t.x = x; t.y = y;
    if (tg.kind === 'tool') return;
    e.stopImmediatePropagation();
    if (tg.kind === 'pend') {
      if (Math.hypot(t.x - t.x0, t.y - t.y0) > 8) { startTool({ ...t, x: t.x0, y: t.y0 }); ctx.onPointerMove(fakeEvt(t)); }
      return;
    }
    if (tg.kind === 'look') { ctx.addFlyLook(-dx * 0.005, -dy * 0.005); return; }
    if (tg.kind === 'pan') { if (tg.g) grabTo(tg.g, t.x, t.y); else tg.g = groundAt(t.x, t.y, ctx.getControls().target.y); return; }
    if (tg.kind !== 'two' || tp.size < 2) return;
    const [a, b] = [...tp.values()];
    const fly = ctx.isFly();
    if (!fly && !tg.mode && !(tg.mode = classifyPair(tg.a0, tg.b0, a, b))) return;
    const cur = pairFrame(a, b), prev = tg.prev, d = pairDelta(prev, cur);
    tg.prev = cur;
    if (fly) {
      const c = camera.position, alt = Math.max(1, c.y - ctx.getWorld().heightAt(c.x, c.z));
      camera.getWorldDirection(fwd);
      c.addScaledVector(fwd, (d.scale - 1) * (ctx.isDiverPrev() ? 8 : clamp(alt, 2, 200) * 2));
      ctx.flyClamp();
      return;
    }
    if (tg.mode === 'tilt') tiltBy(-d.dy * 0.006);
    else mapGesture(prev, cur, d);
  }

  function onTouchUp(e) {
    if (e.pointerType !== 'touch') return;
    const t = tp.get(e.pointerId);
    if (!t) return;
    tp.delete(e.pointerId);
    if (tg?.kind === 'pend') {
      clearTimeout(tg.timer);
      if (e.type === 'pointerup') startTool({ ...t, x: t.x0, y: t.y0 });
    } else if (tg?.kind === 'tool' && e.type === 'pointercancel') ctx.onPointerUp({ button: 0 });
    if (!tp.size) { tg = null; return; }
    if (tg?.kind === 'two') {
      const r = [...tp.values()][0];
      tg = ctx.isFly() ? { kind: 'look' } : ctx.getTool() === 'pan' ? { kind: 'pan', g: groundAt(r.x, r.y, ctx.getControls().target.y) } : { kind: 'idle' };
    }
  }

  function setupTouch() {
    canvas.addEventListener('pointerdown', onTouchDown, true);
    canvas.addEventListener('pointermove', onTouchMove, true);
    canvas.addEventListener('pointerup', onTouchUp, true);
    canvas.addEventListener('pointercancel', onTouchUp, true);
  }

  function setupTouchUi() {
    const root = ctx.getRoot();
    const cap = (el, e) => { try { el.setPointerCapture(e.pointerId); } catch { /* yapay olay */ } };
    const pad = $('#edJoyPad', root), knob = pad.firstElementChild;
    let jid = null;
    const setJoy = (e) => {
      const r = viewRect(pad), p = viewPoint(e), R = r.width / 2;
      let x = (p.x - r.left - R) / R, y = (p.y - r.top - R) / R;
      const m = Math.hypot(x, y); if (m > 1) { x /= m; y /= m; }
      joy.x = x; joy.y = y;
      knob.style.transform = `translate(${x * R * 0.55}px, ${y * R * 0.55}px)`;
    };
    const endJoy = () => { jid = null; joy.x = joy.y = 0; knob.style.transform = ''; };
    pad.addEventListener('pointerdown', (e) => { e.preventDefault(); jid = e.pointerId; cap(pad, e); setJoy(e); });
    pad.addEventListener('pointermove', (e) => { if (e.pointerId === jid) setJoy(e); });
    for (const ev of ['pointerup', 'pointercancel']) pad.addEventListener(ev, (e) => { if (e.pointerId === jid) endJoy(); });
    root.querySelectorAll('[data-hold]').forEach((b) => {
      const k = b.dataset.hold;
      let pid = null;
      const off = (e) => {
        if (e && pid !== null && e.pointerId !== pid) return;
        pid = null;
        held.delete(k);
        b.classList.remove('on');
      };
      b.addEventListener('pointerdown', (e) => {
        e.preventDefault();
        e.stopPropagation();
        pid = e.pointerId;
        held.add(k);
        b.classList.add('on');
        cap(b, e);
      });
      for (const ev of ['pointerup', 'pointercancel', 'lostpointercapture']) b.addEventListener(ev, off);
    });
    const tilt = $('#edTilt', root);
    let ty = null;
    tilt.addEventListener('pointerdown', (e) => { e.preventDefault(); ty = viewPoint(e).y; cap(tilt, e); tilt.classList.add('on'); });
    tilt.addEventListener('pointermove', (e) => { if (ty === null || ctx.isFly() || !ctx.getControls()) return; const { y } = viewPoint(e); tiltBy((ty - y) * 0.008); ty = y; });
    for (const ev of ['pointerup', 'pointercancel']) tilt.addEventListener(ev, () => { ty = null; tilt.classList.remove('on'); });
  }

  function pendingEdit() {
    const tool = ctx.getTool();
    return !!ctx.getMap() && ((ctx.getDraft() && LINE_TOOLS.includes(tool)) || (ctx.getAnchors().length > 0 && ANCHOR_TOOLS.includes(tool)));
  }

  function mobileEdit(act) {
    const tool = ctx.getTool(), draft = ctx.getDraft(), anchors = ctx.getAnchors();
    if (act === 'mApply') {
      if (draft && LINE_TOOLS.includes(tool)) ctx.finishDraft();
      else if (anchors.length && ANCHOR_TOOLS.includes(tool)) ctx.applyAnchors();
    } else if (act === 'mUndoPt') {
      if (draft) { draft.pts.pop(); if (!draft.pts.length) ctx.setDraft(null); }
      else anchors.pop();
    } else if (act === 'mCancel') {
      if (!ctx.cancelDrag()) { ctx.clearAnchors(); ctx.toast('Bekleyen işaretler kaldırıldı'); }
    }
    ctx.renderPanel();
  }

  return { joy, setupMobile, setBarHidden, closeDrawers, toggleDrawer, togglePanelPin, mobilePanelHead, setupTouch, pendingEdit, mobileEdit };
}
