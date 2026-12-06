// Telefon ve tablet (klavye bağlı iPad dahil) mobil sayılır. Masaüstünde ?mobil ile denenebilir.
const ua = navigator.userAgent;
export const isIPad = /iPad/.test(ua) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
export const isIOS = /iPhone|iPod/.test(ua) || isIPad;
export const isAndroid = /Android/.test(ua) || navigator.userAgentData?.platform === 'Android';
export const isMobileDevice = isIOS || isAndroid || navigator.userAgentData?.mobile === true;

const KEY = 'derinlik.mobil';
const q = new URLSearchParams(location.search).get('mobil');
try { if (q !== null) q === '0' ? sessionStorage.removeItem(KEY) : sessionStorage.setItem(KEY, '1'); } catch { /* yok */ }
let forced = false;
try { forced = sessionStorage.getItem(KEY) === '1'; } catch { /* yok */ }

export const isMobile = isMobileDevice || forced;
/** Telefon (kısa kenarı dar) — tablette panel sabitlenebilir, telefonda hep kayan çekmece. */
export const isPhone = () => isMobile && Math.min(screen.width, screen.height) < 600;

if (isMobile) document.documentElement.classList.add('is-mobile');

let wanted = null, turn = 0;
function syncView() {
  let next = 0;
  if (wanted) {
    const landscape = innerWidth > innerHeight;
    const mismatch = landscape !== (wanted === 'landscape');
    const direction = wanted === 'landscape' ? 1 : -1;
    const angle = screen.orientation?.angle ?? window.orientation ?? 0;
    const reverse = landscape ? angle === 270 || angle === -90 : angle === 180;
    next = mismatch && innerWidth !== innerHeight ? direction * (reverse ? -1 : 1) : 0;
  }
  if (turn === next) return;
  turn = next;
  const root = document.documentElement;
  root.classList.toggle('view-cw', turn === 1);
  root.classList.toggle('view-ccw', turn === -1);
  window.dispatchEvent(new Event('vieworientation'));
}
function lockView() {
  if (!wanted) {
    try { screen.orientation?.unlock?.(); } catch { /* yok */ }
    return;
  }
  try { screen.orientation?.lock?.(wanted)?.catch(() => {}); } catch { /* Uygulama görünümü yönü karşılar. */ }
}

export function setViewOrientation(orientation) {
  if (!isMobile || wanted === orientation) return;
  wanted = orientation || null;
  syncView();
  lockView();
}

/**
 * Android/iOS dikey→yatay geçişinde yarım siyah ekran ve dikeyde açılan yükleme yazısını önler:
 * ekran kilidi beklenirken görünümü kısa süreliğine koyu perdeyle örter; OS fiziksel yönü çevirirse
 * gereksiz CSS 90° taklası atmaz, reddederse hemen CSS döndürmeyi uygular.
 */
export async function ensureViewOrientation(orientation, timeoutMs = 420) {
  if (!isMobile) return;
  wanted = orientation || null;
  if (!wanted) { syncView(); lockView(); return; }
  const isTarget = () => (innerWidth > innerHeight) === (wanted === 'landscape');
  if (isTarget()) { syncView(); lockView(); return; }

  const root = document.documentElement;
  root.classList.add('view-turning');
  let settled = false;
  try {
    await new Promise((resolve) => {
      const done = () => {
        if (settled) return;
        settled = true;
        clearTimeout(tm);
        removeEventListener('resize', onChange);
        screen.orientation?.removeEventListener?.('change', onChange);
        resolve();
      };
      const onChange = () => { if (isTarget()) done(); };
      const tm = setTimeout(done, timeoutMs);
      addEventListener('resize', onChange);
      screen.orientation?.addEventListener?.('change', onChange);
      const lockP = screen.orientation?.lock?.(wanted);
      if (lockP && typeof lockP.then === 'function') {
        lockP.then(() => { if (isTarget()) done(); }).catch(() => done());
      } else {
        done();
      }
    });
    syncView();
    await new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)));
  } finally {
    root.classList.remove('view-turning');
  }
}

// CSS 90° döndürülmüş görünümde (view-cw / view-ccw) yerel kaydırma fiziksel eksenle çakıştığı için
// parmak sürüklemesini döndürülmüş eksenlere çevirip en yakın kaydırılabilir kapsayıcıyı kaydırır.
function setupRotatedScroll() {
  let sc = null, lx = 0, ly = 0, x0 = 0, y0 = 0, vx = 0, vy = 0, lt = 0, moved = false, raf = 0;
  const scrollable = (start) => {
    for (let el = start; el && el !== document.body && el !== document.documentElement; el = el.parentElement) {
      const cs = getComputedStyle(el);
      const canY = /(auto|scroll)/.test(cs.overflowY) && el.scrollHeight > el.clientHeight + 2;
      const canX = /(auto|scroll)/.test(cs.overflowX) && el.scrollWidth > el.clientWidth + 2;
      if (canY || canX) return { el, canX, canY };
    }
    return null;
  };
  const stopInertia = () => { if (raf) { cancelAnimationFrame(raf); raf = 0; } };
  document.addEventListener('touchstart', (e) => {
    stopInertia();
    sc = null; moved = false;
    if (!turn || e.touches.length !== 1) return;
    if (e.target.closest?.('canvas, input[type="range"], .ed-joy, .ed-tiltbar, #touch')) return;
    const hit = scrollable(e.target);
    if (!hit) return;
    const p = viewPoint(e.touches[0]);
    sc = hit; lx = x0 = p.x; ly = y0 = p.y; vx = vy = 0; lt = performance.now();
  }, { passive: true, capture: true });
  document.addEventListener('touchmove', (e) => {
    if (!sc || !turn || e.touches.length !== 1) return;
    const p = viewPoint(e.touches[0]);
    const dx = p.x - lx, dy = p.y - ly;
    if (!moved && Math.hypot(p.x - x0, p.y - y0) < 7) return;
    moved = true;
    e.preventDefault();
    if (sc.canY) sc.el.scrollTop -= dy;
    if (sc.canX) sc.el.scrollLeft -= dx;
    const now = performance.now(), dt = Math.max(8, now - lt);
    vx = dx / dt * 16; vy = dy / dt * 16;
    lx = p.x; ly = p.y; lt = now;
  }, { passive: false, capture: true });
  document.addEventListener('touchend', () => {
    if (!sc) return;
    const target = sc; sc = null;
    if (!moved) return;
    const glide = () => {
      vx *= 0.91; vy *= 0.91;
      if (Math.hypot(vx, vy) < 0.35) { raf = 0; return; }
      if (target.canY) target.el.scrollTop -= vy;
      if (target.canX) target.el.scrollLeft -= vx;
      raf = requestAnimationFrame(glide);
    };
    if (Math.hypot(vx, vy) > 1.2) raf = requestAnimationFrame(glide);
  }, { passive: true, capture: true });
  document.addEventListener('click', (e) => {
    if (moved) { moved = false; e.preventDefault(); e.stopImmediatePropagation(); }
  }, true);
}

if (isMobile) {
  addEventListener('resize', syncView);
  screen.orientation?.addEventListener?.('change', syncView);
  document.addEventListener('fullscreenchange', lockView);
  setupRotatedScroll();
  syncView();
}

/** Döndürülmüş uygulamada DOM koordinatını uygulama koordinatına çevirir. */
export function viewPoint({ clientX, clientY, viewPosition }) {
  if (viewPosition) return viewPosition;
  if (turn === 1) return { x: clientY, y: innerWidth - clientX };
  if (turn === -1) return { x: innerHeight - clientY, y: clientX };
  return { x: clientX, y: clientY };
}
export function viewRect(element) {
  const r = element.getBoundingClientRect();
  if (!turn) return r;
  const a = viewPoint({ clientX: r.left, clientY: r.top });
  const b = viewPoint({ clientX: r.right, clientY: r.bottom });
  return {
    left: Math.min(a.x, b.x), top: Math.min(a.y, b.y),
    right: Math.max(a.x, b.x), bottom: Math.max(a.y, b.y), width: r.height, height: r.width,
  };
}

/**
 * Android'de tam ekran: durum çubuğu (saat, bildirimler) ve gezinme çubuğu gizlenir, ekran çentiğinin yanı da
 * kullanılır. Ana ekrandan "fullscreen" olarak açılan uygulamada zaten öyledir; eski kurulumlarda (standalone)
 * Fullscreen API ile istenir (kullanıcı dokunuşu içinde çağrılmalı). iPhone'da bu API yok: orada içerik
 * durum çubuğunun altına uzanır (black-translucent) ve yatayda iOS çubuğu kendisi gizler.
 */
export function enterFullscreen() {
  if (!isAndroid || document.fullscreenElement || !document.fullscreenEnabled) return;
  if (matchMedia('(display-mode: fullscreen)').matches) return;
  document.documentElement.requestFullscreen?.({ navigationUI: 'hide' }).catch(() => {});
}
