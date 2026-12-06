// Mobil simülasyon dokunmatik kontrolleri (yalnız yatay ekran):
// sol altta yüzme joystick'i (ileri/geri + yana), sağ altta basılı tutulan güçlü vuruş düğmesi, ekranın geri kalanında
// sürükleyerek bakış, sağ altta BC şişir/boşalt (basılı tut), Eşitle ve Bilgisayar, sağ üstte küçük düğmeler
// (duraklat, fener, tablet, mini harita, zaman hızlandırma). Bilek kalkıkken ▲▼‹› düğmeleri çıkar.
// Klavye karşılıkları main.js'in `keys` kümesi üzerinden çalışır (hold), anlık eylemler onAction ile.

import { viewPoint, viewRect } from '../device.js';

const svg = (d, extra = '') => `<svg viewBox="0 0 24 24" aria-hidden="true" ${extra}><path d="${d}"/></svg>`;
const I = {
  pause: 'M8 5v14M16 5v14',
  torch: 'M9 2h6l-1 7h-4zM10 9h4v13h-4zM12 13v3',
  slate: 'M6 3h12v18H6zM9 8h6M9 12h6M9 16h4',
  map: 'M9 4 3 6v14l6-2 6 2 6-2V4l-6 2zM9 4v14M15 6v14',
  warp: 'M5 6l7 6-7 6zM12 6l7 6-7 6z',
  up: 'm6 15 6-6 6 6',
  down: 'm6 9 6 6 6-6',
  left: 'm15 6-6 6 6 6',
  right: 'm9 6 6 6-6 6',
  strong: 'M6 12l6-6 6 6M6 18l6-6 6 6',
  ear: 'M8 9a4 4 0 1 1 8 0c0 3-3 4-3 7a2.5 2.5 0 0 1-5 0M10 9a2 2 0 1 1 4 0',
  watch: 'M8 3h8l1 4H7zM8 21h8l1-4H7zM6 7h12v10H6zM10 12h3',
};

/**
 * opts: { hold(code, on), action(name), lookScale: () => number }
 * Dönen nesne: { el, swim: {fwd, strafe}, takeLook() → {dx, dy}, update(s) }
 */
export function createTouchControls(opts) {
  const el = document.createElement('div');
  el.id = 'touch';
  el.className = 'hidden';
  el.innerHTML = `
    <div class="t-top">
      <button data-a="warp" data-hold="KeyT" class="t-ico" aria-label="Zamanı hızlandır (basılı tut)">${svg(I.warp)}</button>
      <button data-a="mini" class="t-ico" aria-label="Mini harita">${svg(I.map)}</button>
      <button data-a="slate" class="t-ico" aria-label="Dalış tableti">${svg(I.slate)}</button>
      <button data-a="torch" class="t-ico" aria-label="Fener">${svg(I.torch)}</button>
      <button data-a="pause" class="t-ico" aria-label="Duraklat">${svg(I.pause)}</button>
    </div>
    <div class="t-joy" id="tJoy" aria-label="Yüz"><i></i></div>
    <div class="t-wnav" id="tWnav">
      <button data-a="wLeft" aria-label="Azalt">${svg(I.left)}</button><button data-a="wUp" aria-label="Önceki">${svg(I.up)}</button><button data-a="wDown" aria-label="Sonraki">${svg(I.down)}</button><button data-a="wRight" aria-label="Artır">${svg(I.right)}</button>
    </div>
    <button class="t-act" id="tAct" data-a="main"></button>
    <div class="t-pad">
      <button data-hold="ShiftLeft" class="t-strong" aria-label="Güçlü vuruş (basılı tut)">${svg(I.strong)}<small>Güçlü</small></button>
      <button data-hold="KeyQ" class="t-bc in" aria-label="BC şişir (basılı tut)">${svg(I.up)}<b>BC</b><small>Şişir</small></button>
      <button data-a="equalize" class="t-btn t-eq" aria-label="Kulak eşitle">${svg(I.ear)}<small>Eşitle</small></button>
      <button data-hold="KeyE" class="t-bc out" aria-label="BC boşalt (basılı tut)">${svg(I.down)}<b>BC</b><small>Boşalt</small></button>
      <button data-a="wrist" class="t-btn t-wr" aria-label="Dalış bilgisayarı">${svg(I.watch)}<small>Bilgisayar</small></button>
    </div>`;
  document.body.appendChild(el);

  const swim = { fwd: 0, strafe: 0 };
  const look = { dx: 0, dy: 0 };
  const cap = (t, e) => { try { t.setPointerCapture(e.pointerId); } catch { /* yapay olay */ } };

  // Joystick: pad sabit; ölü bölge %15, ara değerler hafif vuruş
  const pad = el.querySelector('#tJoy'), knob = pad.firstElementChild;
  let jid = null;
  const setJoy = (e) => {
    const r = viewRect(pad), p = viewPoint(e), R = r.width / 2;
    let x = (p.x - r.left - R) / R, y = (p.y - r.top - R) / R;
    const m = Math.hypot(x, y);
    if (m > 1) { x /= m; y /= m; }
    knob.style.transform = `translate(${x * R * 0.6}px, ${y * R * 0.6}px)`;
    const dz = (v) => Math.sign(v) * Math.max(0, Math.min(1, (Math.abs(v) - 0.15) / 0.7));
    swim.fwd = dz(-y); swim.strafe = dz(x);
  };
  const endJoy = () => { jid = null; swim.fwd = swim.strafe = 0; knob.style.transform = ''; pad.classList.remove('on'); };
  pad.addEventListener('pointerdown', (e) => { e.preventDefault(); jid = e.pointerId; cap(pad, e); pad.classList.add('on'); setJoy(e); });
  pad.addEventListener('pointermove', (e) => { if (e.pointerId === jid) setJoy(e); });
  for (const ev of ['pointerup', 'pointercancel', 'lostpointercapture']) pad.addEventListener(ev, (e) => { if (e.pointerId === jid) endJoy(); });

  // Basılı tutulan düğmeler (BC, zaman) ve dokunuşla çalışan eylemler
  el.querySelectorAll('[data-hold]').forEach((b) => {
    const k = b.dataset.hold;
    let on = false;
    const off = () => { if (!on) return; on = false; b.classList.remove('on'); opts.hold(k, false); };
    b.addEventListener('pointerdown', (e) => { e.preventDefault(); cap(b, e); on = true; b.classList.add('on'); opts.hold(k, true); navigator.vibrate?.(8); });
    for (const ev of ['pointerup', 'pointercancel', 'lostpointercapture']) b.addEventListener(ev, off);
  });
  el.querySelectorAll('[data-a]').forEach((b) => {
    if (b.dataset.hold) return;
    // Tarayıcı, başka bir parmak (joystick, bakış) ekrandayken 'click' üretmez: eylem parmak kalkınca
    // pointerup ile çalışır, böylece yüzerken de Eşitle, fener, harita kullanılabilir.
    let pid = null;
    b.addEventListener('pointerdown', (e) => { e.preventDefault(); pid = e.pointerId; cap(b, e); b.classList.add('on'); });
    b.addEventListener('pointerup', (e) => {
      if (e.pointerId !== pid) return;
      pid = null; b.classList.remove('on');
      const r = b.getBoundingClientRect(), m = 12;   // parmak düğmeden kaydırılarak çekildiyse sayılmaz
      if (e.clientX >= r.left - m && e.clientX <= r.right + m && e.clientY >= r.top - m && e.clientY <= r.bottom + m) opts.action(b.dataset.a);
    });
    b.addEventListener('pointercancel', () => { pid = null; b.classList.remove('on'); });
    b.addEventListener('click', (e) => { e.preventDefault(); if (e.detail === 0) opts.action(b.dataset.a); });   // klavye / erişilebilirlik
  });

  // Bakış: kontrol olmayan her yerde (tuval) sürükle. Birden çok parmak olabilir; ilki bakar.
  let lid = null, lx = 0, ly = 0;
  const canvas = document.getElementById('c');
  canvas.addEventListener('pointerdown', (e) => {
    if (el.classList.contains('hidden') || lid !== null) return;
    const { x, y } = viewPoint(e);
    lid = e.pointerId; lx = x; ly = y; cap(canvas, e);
  });
  canvas.addEventListener('pointermove', (e) => {
    if (e.pointerId !== lid) return;
    const k = opts.lookScale();
    const { x, y } = viewPoint(e);
    look.dx += (x - lx) * k; look.dy += (y - ly) * k;
    lx = x; ly = y;
  });
  for (const ev of ['pointerup', 'pointercancel']) canvas.addEventListener(ev, (e) => { if (e.pointerId === lid) lid = null; });

  const act = el.querySelector('#tAct');
  let actKey = '';
  const cls = {};
  const setCls = (name, on) => { if (cls[name] === on) return; cls[name] = on; el.classList.toggle(name, on); };

  return {
    el, swim,
    takeLook() { const r = { dx: look.dx, dy: look.dy }; look.dx = look.dy = 0; return r; },
    reset() { endJoy(); lid = null; look.dx = look.dy = 0; el.querySelectorAll('.on').forEach((b) => b.classList.remove('on')); },
    /** s: { show, mode: 'boat'|'dive', wrist, eq: ''|'warn'|'bad', action: {text, level}|null, torch, slate, mini, hasRoute } */
    update(s) {
      setCls('hidden', !s.show);
      if (!s.show) { if (jid !== null) endJoy(); return; }
      setCls('t-boat', s.mode === 'boat');
      setCls('t-wrist', !!s.wrist);
      setCls('t-pchint', !!s.pcHint);
      setCls('t-noroute', !s.hasRoute);
      setCls('t-eqwarn', s.eq === 'warn');
      setCls('t-eqbad', s.eq === 'bad');
      setCls('t-torch', !!s.torch);
      setCls('t-slate', !!s.slate);
      setCls('t-mini', !!s.mini);
      const k = s.action ? s.action.text + s.action.level : '';
      if (k !== actKey) {
        actKey = k;
        act.classList.toggle('show', !!s.action);
        if (s.action) { act.textContent = s.action.text; act.dataset.level = s.action.level || ''; }
      }
    },
  };
}
