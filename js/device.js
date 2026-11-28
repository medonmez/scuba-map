// Cihaz türü. Telefon ve tablet (klavye bağlı iPad dahil) mobil sayılır: simülasyon yok, dokunmaya
// uyarlanmış editör. Masaüstünde denemek için adrese ?mobil ekle (oturum boyunca kalır, ?mobil=0 kapatır).
const ua = navigator.userAgent;
export const isIPad = /iPad/.test(ua) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
export const isIOS = /iPhone|iPod/.test(ua) || isIPad;
export const isAndroid = /Android/.test(ua);

const KEY = 'derinlik.mobil';
const q = new URLSearchParams(location.search).get('mobil');
try { if (q !== null) q === '0' ? sessionStorage.removeItem(KEY) : sessionStorage.setItem(KEY, '1'); } catch { /* yok */ }
let forced = false;
try { forced = sessionStorage.getItem(KEY) === '1'; } catch { /* yok */ }

export const isMobile = isIOS || isAndroid || forced;
/** Telefon (kısa kenarı dar) — tablette panel sabitlenebilir, telefonda hep kayan çekmece. */
export const isPhone = () => isMobile && Math.min(screen.width, screen.height) < 600;

if (isMobile) document.documentElement.classList.add('is-mobile');
