// Ana ekrana eklenen uygulama (PWA): service worker, güncelleme bildirimi ve mobil kurulum perdesi.
// Telefon ve tablette canlı sitede (HTTPS) uygulama yalnız ana ekrandan açıldığında çalışır; tarayıcıda
// açılırsa yerine kurulum talimatı gösterilir. Yerel sunucuda (http) perde yok.
// Denemek için: ?kurulum (cihaza göre), ?kurulum=ios, ?kurulum=android.

import { isIOS, isAndroid, isIPad } from './device.js';

const inAppBrowser = /FBAN|FBAV|Instagram|Line\/|Twitter|WhatsApp|TikTok|GSA\//.test(navigator.userAgent);
const isMobileDevice = isIOS || isAndroid;
export const isStandalone = matchMedia('(display-mode: standalone)').matches
  || matchMedia('(display-mode: fullscreen)').matches || navigator.standalone === true;
const staticHosting = document.documentElement.dataset.hosting === 'static';

let installEvent = null;
window.addEventListener('beforeinstallprompt', (e) => { e.preventDefault(); installEvent = e; document.dispatchEvent(new Event('pwa-installable')); });

/** Service worker'ı kurar; kurulum perdesi gerekiyorsa çizer ve true döner (uygulama başlatılmamalı). */
export function setupPwa() {
  if (staticHosting && 'serviceWorker' in navigator) registerWorker();
  if (staticHosting || isStandalone) navigator.storage?.persist?.().catch(() => {});
  const force = new URLSearchParams(location.search).get('kurulum');
  if (force === null && !(isMobileDevice && !isStandalone && location.protocol === 'https:')) return false;
  showGate(force === 'ios' || force === 'android' ? force : isIOS ? 'ios' : isAndroid ? 'android' : 'ios');
  return true;
}

// ---------------------------------------------------------------- güncelleme
function registerWorker() {
  // İlk kurulumda (clients.claim) da controllerchange gelir: yalnız sayfa zaten bir sürümle açıldıysa yenile
  const hadController = !!navigator.serviceWorker.controller;
  let reloading = false;
  navigator.serviceWorker.addEventListener('controllerchange', () => { if (hadController && !reloading) { reloading = true; location.reload(); } });
  navigator.serviceWorker.register('sw.js').then((reg) => {
    const offer = (w) => { if (w && navigator.serviceWorker.controller) updateToast(w); };
    offer(reg.waiting);
    reg.addEventListener('updatefound', () => {
      const w = reg.installing;
      w?.addEventListener('statechange', () => { if (w.state === 'installed') offer(w); });
    });
    document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') reg.update().catch(() => {}); });
  }).catch(() => { /* desteklenmiyor ya da çevrimdışı */ });
}

function updateToast(worker) {
  if (document.querySelector('.pwa-update')) return;
  const el = document.createElement('div');
  el.className = 'pwa-update';
  el.setAttribute('role', 'status');
  el.innerHTML = '<span>Yeni sürüm hazır</span><button type="button">Yenile</button><button type="button" class="pwa-x" aria-label="Sonra">×</button>';
  const [go, later] = el.querySelectorAll('button');
  go.addEventListener('click', () => { go.disabled = true; worker.postMessage('skipWaiting'); });
  later.addEventListener('click', () => el.remove());
  document.body.appendChild(el);
}

// ---------------------------------------------------------------- kurulum perdesi
const SHARE_ICON = '<svg class="pwa-ic" viewBox="0 0 24 24" aria-label="Paylaş"><path d="M12 3v12M7.5 7.5 12 3l4.5 4.5M8 10H6a1 1 0 0 0-1 1v9a1 1 0 0 0 1 1h12a1 1 0 0 0 1-1v-9a1 1 0 0 0-1-1h-2"/></svg>';
const PLUS_ICON = '<svg class="pwa-ic" viewBox="0 0 24 24"><rect x="4" y="4" width="16" height="16" rx="3"/><path d="M12 8.5v7M8.5 12h7"/></svg>';
const DOTS_ICON = '<svg class="pwa-ic" viewBox="0 0 24 24"><circle cx="12" cy="5.5" r="1.3"/><circle cx="12" cy="12" r="1.3"/><circle cx="12" cy="18.5" r="1.3"/></svg>';

function showGate(platform) {
  const steps = (items) => `<ol class="pwa-steps">${items.map((s) => `<li>${s}</li>`).join('')}</ol>`;
  let body;
  if (platform === 'ios' && inAppBrowser) {
    body = `<p class="pwa-lead">Bu sayfa bir uygulamanın içinden açıldı. Önce Safari'de aç:</p>
      ${steps([`Sağ üstteki ya da alttaki ${DOTS_ICON} menüsüne dokun.`, '<b>Safari\'de aç</b> / <b>Tarayıcıda aç</b>\'ı seç.', 'Safari\'de bu ekran yeniden çıkınca adımları izle.'])}`;
  } else if (platform === 'ios') {
    body = `<p class="pwa-lead">Telefon ve tablette Scuba Map, ana ekrana eklenmiş bir uygulama olarak çalışır.</p>
      ${steps([`<b>Paylaş</b> düğmesine dokun ${SHARE_ICON}<small>${isIPad ? 'Adres çubuğunun sağında.' : 'Alttaki çubukta; görünmüyorsa önce ⋯ düğmesine dokun.'}</small>`, `Listede <b>Ana Ekrana Ekle</b>'yi seç ${PLUS_ICON}<small>Görmüyorsan listeyi aşağı kaydır.</small>`, 'Sağ üstte <b>Ekle</b>\'ye dokun, sonra ana ekrandaki <b>Scuba Map</b> simgesinden aç.'])}`;
  } else {
    body = `<p class="pwa-lead">Telefon ve tablette Scuba Map, yüklenmiş bir uygulama olarak çalışır.</p>
      <button type="button" class="pwa-install hidden">Uygulamayı yükle</button>
      <div class="pwa-manual">${steps([`Tarayıcı menüsünü aç ${DOTS_ICON}`, '<b>Uygulamayı yükle</b> ya da <b>Ana ekrana ekle</b>\'yi seç.', 'Ana ekrandaki <b>Scuba Map</b> simgesinden aç.'])}</div>`;
  }
  const el = document.createElement('div');
  el.className = 'pwa-gate';
  el.innerHTML = `<div class="pwa-card">
      <img class="pwa-logo" src="icons/icon-192.png" alt="" width="72" height="72">
      <h1>Scuba Map</h1>
      ${body}
      <p class="pwa-wait hidden">Yükleniyor… İlerleme telefonun bildirimlerinde görünür; genelde 10–30 saniye sürer.<small>Uzun sürerse: Play Store'da bekleyen indirme ve güncellemeleri bitir, Chrome'u güncelle ve tekrar dene. Olmazsa tarayıcı menüsünden (⋮) <b>Ana ekrana ekle › Yükle</b>.</small></p>
      <p class="pwa-done hidden">Yüklendi. Ana ekrandaki <b>Scuba Map</b> simgesinden aç.</p>
      <p class="pwa-foot">Uygulama internetsiz de çalışır; resmî haritalar cihaza kaydedilir. Bilgisayarda tarayıcıdan kullanmaya devam edebilirsin.</p>
    </div>`;
  document.body.appendChild(el);
  document.getElementById('loading')?.remove();

  const btn = el.querySelector('.pwa-install');
  if (!btn) return;
  const manual = el.querySelector('.pwa-manual');
  const ready = () => { btn.classList.remove('hidden'); manual.classList.add('hidden'); };
  if (installEvent) ready(); else document.addEventListener('pwa-installable', ready, { once: true });
  btn.addEventListener('click', async () => {
    if (!installEvent) return;
    installEvent.prompt();
    const { outcome } = await installEvent.userChoice.catch(() => ({}));
    if (outcome === 'accepted') {
      installEvent = null; btn.classList.add('hidden');
      const wait = el.querySelector('.pwa-wait');
      wait.classList.remove('hidden');
      setTimeout(() => wait.classList.add('slow'), 45000);   // 45 sn sonra çözüm önerileri
    }
  });
  window.addEventListener('appinstalled', () => {
    btn.classList.add('hidden'); manual.classList.add('hidden');
    el.querySelector('.pwa-wait').classList.add('hidden');
    el.querySelector('.pwa-done').classList.remove('hidden');
  });
}
