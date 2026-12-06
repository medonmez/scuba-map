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
  if (!wanted) return;
  const landscape = innerWidth > innerHeight;
  const mismatch = landscape !== (wanted === 'landscape');
  const direction = wanted === 'landscape' ? 1 : -1;
  const angle = screen.orientation?.angle ?? window.orientation ?? 0;
  const reverse = landscape ? angle === 270 || angle === -90 : angle === 180;
  const next = mismatch && innerWidth !== innerHeight ? direction * (reverse ? -1 : 1) : 0;
  if (turn === next) return;
  turn = next;
  const root = document.documentElement;
  root.classList.toggle('view-cw', turn === 1);
  root.classList.toggle('view-ccw', turn === -1);
  window.dispatchEvent(new Event('vieworientation'));
}
function lockView() {
  if (!wanted) return;
  try { screen.orientation?.lock?.(wanted)?.catch(() => {}); } catch { /* Uygulama görünümü yönü karşılar. */ }
}

export function setViewOrientation(orientation) {
  if (!isMobile || wanted === orientation) return;
  wanted = orientation;
  syncView();
  lockView();
}

if (isMobile) {
  addEventListener('resize', syncView);
  screen.orientation?.addEventListener?.('change', syncView);
  document.addEventListener('fullscreenchange', lockView);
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
