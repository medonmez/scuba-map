// Harita editörü: 3D (yörünge kamera) + üstten görünüm; zemin fırçaları, eğim, katman boyama (kaya / kum / Posidonia),
// nesne yerleştirme ve dağıtma, tekne konumu, su ve harita ayarları, ölçüm ve kesit, referans görüntü,
// geri al/yinele, kaydet/aç/dosyaya indir-yükle.
import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import * as M from '../maps/core.js';
import { APP_NAME, APP_TAGLINE, GAME_NAME } from '../brand.js';
import { isMobile, isPhone, enterFullscreen } from '../device.js';
import { classifyPair, pairDelta, pairFrame } from './gestures.js';

const $ = (sel, root = document) => root.querySelector(sel);
const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const MOD = /Mac|iPhone|iPad/.test(navigator.platform || navigator.userAgent) ? '⌘' : 'Ctrl ';
// Logo: iç içe eş derinlik eğrileri (haritadaki bir banko); en içteki vurgu renginde
const LOGO_PATHS = ['M22.6 12.4C22.8 14 21.9 16.2 20.9 17.5C19.9 18.9 18.2 19.9 16.8 20.6C15.3 21.3 13.6 21.8 12 21.7C10.4 21.7 8.7 21.1 7.4 20.3C6.1 19.5 5.1 18.2 4.3 16.8C3.5 15.5 2.6 14 2.4 12.4C2.1 10.8 1.9 8.5 2.6 7C3.3 5.5 5.2 3.9 6.7 3.3C8.3 2.7 10.4 3.3 12 3.6C13.6 4 14.7 4.7 16.1 5.3C17.4 6 19.1 6.5 20.2 7.7C21.3 8.8 22.5 10.8 22.6 12.4Z',
  'M20 11.4C20 12.6 19 14.2 18.2 15.1C17.3 16 16.1 16.8 14.9 17C13.8 17.3 12.4 17.3 11.3 16.9C10.3 16.5 9.4 15.6 8.6 14.7C7.8 13.8 6.9 12.6 6.6 11.4C6.4 10.2 6.6 8.1 7.3 7.2C8.1 6.3 10.1 5.9 11.3 5.8C12.5 5.7 13.5 6.3 14.6 6.7C15.8 7 17.2 7 18.1 7.8C18.9 8.6 20 10.2 20 11.4Z',
  'M16.8 10.6C16.9 11.2 16.3 12.1 15.9 12.5C15.4 12.8 14.6 12.8 14 12.8C13.4 12.7 12.8 12.6 12.3 12.3C11.9 11.9 11.2 11.2 11.2 10.6C11.1 10 11.7 9.1 12.1 8.7C12.6 8.4 13.4 8.4 14 8.4C14.6 8.5 15.2 8.6 15.7 8.9C16.1 9.3 16.8 10 16.8 10.6Z'];
const LOGO = `<svg class="ed-logo" viewBox="0 0 24 24" aria-hidden="true"><path d="${LOGO_PATHS[0]}" opacity=".45"/><path d="${LOGO_PATHS[1]}" opacity=".75"/><path class="c" d="${LOGO_PATHS[2]}"/></svg>`;

const ICON = {
  undo: 'M9 14 4 9l5-5M4 9h10.5a5.5 5.5 0 0 1 0 11H11',
  redo: 'm15 14 5-5-5-5M20 9H9.5a5.5 5.5 0 0 0 0 11H13',
  top: 'M12 3v4M12 17v4M3 12h4M17 12h4M12 9a3 3 0 1 0 0 6 3 3 0 0 0 0-6z',
  frame: 'M4 9V4h5M20 9V4h-5M4 15v5h5M20 15v5h-5',
  caret: 'm6 9 6 6 6-6',
  check: 'm5 12 5 5 9-10',
  north: 'M12 2 19 20 12 16 5 20z',
  fly: 'M3 11l18-7-7 18-2.5-8.5z',
  diver: 'M4 10a3 3 0 0 1 3-3h10a3 3 0 0 1 3 3v2a3 3 0 0 1-3 3h-2.5l-1.5-2h-2l-1.5 2H7a3 3 0 0 1-3-3zM12 15v5',
  mini: 'M4 4h16v16H4zM4 12h16M12 4v16',
  menu: 'M4 6h16M4 12h16M4 18h16',
  plus: 'M12 5v14M5 12h14',
  folder: 'M3 7a2 2 0 0 1 2-2h4l2 2h8a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z',
  upload: 'M12 15V4m0 0-4 4m4-4 4 4M4 15v4a1 1 0 0 0 1 1h14a1 1 0 0 0 1-1v-4',
  play: 'M7 4.5v15l12.5-7.5z',
  lock: 'M6 11h12v9H6zM8.5 11V8a3.5 3.5 0 0 1 7 0v3',
  unlock: 'M6 11h12v9H6zM8.5 11V8a3.5 3.5 0 0 1 6.9-.8',
  layers: 'M12 3 2.5 8 12 13l9.5-5zM2.5 12.5 12 17.5l9.5-5M2.5 16.5 12 21.5l9.5-5',
  history: 'M3.5 12a8.5 8.5 0 1 0 2.5-6M3 4v4.5h4.5M12 7.5V12l3 2',
  search: 'M10.5 17a6.5 6.5 0 1 0 0-13 6.5 6.5 0 0 0 0 13zM15.5 15.5 20 20',
  close: 'M6 6l12 12M18 6 6 18',
  arrow: 'M5 12h14m-5-5 5 5-5 5',
  more: 'M6 12h.01M12 12h.01M18 12h.01',
  back: 'M15 18l-6-6 6-6',
  sliders: 'M4 6h9m4 0h3M4 12h3m4 0h9M4 18h11m4 0h1M15 4v4M9 10v4M17 16v4',
  pinPanel: 'M9 4h6l-1 6 3 3H7l3-3-1-6zM12 13v7',
  chevUp: 'M6 15l6-6 6 6',
  chevDown: 'M6 9l6 6 6-6',
  eye: 'M2 12s3.6-6.5 10-6.5S22 12 22 12s-3.6 6.5-10 6.5S2 12 2 12zM12 9.5a2.5 2.5 0 1 0 0 5 2.5 2.5 0 0 0 0-5z',
  eyeOff: 'M3 3l18 18M10.6 6a10 10 0 0 1 1.4-.1c6.4 0 10 6.1 10 6.1a17 17 0 0 1-3 3.6M6.3 6.6A17 17 0 0 0 2 12s3.6 6.5 10 6.5a9.6 9.6 0 0 0 4.3-1M9.9 10a2.5 2.5 0 0 0 3.6 3.6',
};

const TOOLS = [
  { group: 'Gezinme', items: [
    { id: 'pan', label: 'El (Gez)', key: 'X', icon: 'M18 11V6a2 2 0 0 0-4 0v5M14 10V4a2 2 0 0 0-4 0v6M10 10.5V5a2 2 0 0 0-4 0v9a6 6 0 0 0 6 6h1.5a5.5 5.5 0 0 0 5.5-5.5v-5a2 2 0 0 0-4 0', desc: 'Sol tıkla tutup sürükleyerek haritada gezinir (sağ tık döndürür, tekerlek yakınlaştırır). Herhangi bir araçtayken Boşluk (Space) basılı tutarak da geçici olarak kullanabilirsin.' },
  ] },
  { group: 'Zemin', items: [
    { id: 'raise', label: 'Yükselt', key: '1', icon: 'M12 19V5m0 0-6 6m6-6 6 6', desc: 'Zemini yükseltir, suyu sığlaştırır. Basılı tutup sürükle.' },
    { id: 'lower', label: 'Alçalt', key: '2', icon: 'M12 5v14m0 0-6-6m6 6 6-6', desc: 'Zemini alçaltır, suyu derinleştirir. Basılı tutup sürükle.' },
    { id: 'smooth', label: 'Yumuşat', key: '3', icon: 'M3 14c3-5 6-5 9 0s6 5 9 0', desc: 'Keskin basamakları ve sivri tepeleri yumuşatır; ortalama derinliği korur.' },
    { id: 'flatten', label: 'Düzle', key: '4', icon: 'M3 12h18M7 8h10M7 16h10', desc: 'Fırça altını tek bir derinliğe getirir: kumluk düzlük, platform, teras.' },
    { id: 'ramp', label: 'Eğim', key: '5', icon: 'M3 19 21 7M3 19h18M15 19v-8', desc: 'Başlangıç noktasından bitişe sürükle: iki nokta arasında düzgün bir şev oluşur (kıyı eğimi, duvar eteği, kanal).' },
    { id: 'noise', label: 'Pürüzlendir', key: '6', icon: 'M3 15l3-5 3 6 3-8 3 7 3-4 3 4', desc: 'Zemine doğal düzensizlik ekler. Her vuruş farklı bir desen kullanır.' },
  ] },
  { group: 'Derinlik', items: [
    { id: 'pin', label: 'Derinlik iğnesi', key: 'P', icon: 'M12 21s-6-5.6-6-10.5a6 6 0 0 1 12 0C18 15.4 12 21 12 21zM12 8.5v4', desc: 'Bildiğin derinlikleri haritaya iğne olarak koy ("bu kayanın dibi 18 m"). Birkaç iğne koyup Enter\'a basınca zemin iğnelerden geçecek şekilde bükülür; aradaki zemin derinlikler arasında yumuşakça akışır, mevcut biçim korunur.' },
    { id: 'contour', label: 'Eş derinlik çizgisi', key: 'C', icon: 'M3 7c4-3 8 3 12 0s4-1 6 0M3 13c4-3 8 3 12 0s4-1 6 0M3 19c4-3 8 3 12 0s4-1 6 0', desc: 'Referans görüntüdeki bir izobatı nokta nokta tıklayarak çiz, Enter ile bitirip derinliğini yaz. Birkaç çizgi ve iğne biriktirip birlikte uygula; zemin bu çizgilere oturur.' },
    { id: 'carve', label: 'Sırt / kanal', key: 'K', icon: 'M3 19 8 9l4 6 4-6 5 10M3 5h18', desc: 'Nokta nokta bir çizgi çiz, Enter\'a bas: çizgi boyunca kanal oyar ya da sırt yükseltir. Mevcut eğimi korur; kesit U, V ya da dik duvarlı olabilir.' },
  ] },
  { group: 'Zemin örtüsü', items: [
    { id: 'p-rock', label: 'Kaya zemin', key: '7', icon: 'M4 18l5-9 4 5 3-3 4 7z', desc: 'Kayalık zemin boyar. Kaya alanında çayır büyümez; mercan karışımları kayaya yerleşir.' },
    { id: 'p-sand', label: 'Kum', key: '8', icon: 'M4 16c2-1 4 1 6 0s4-1 6 0 3 1 4 0M4 11c2-1 4 1 6 0s4-1 6 0 3 1 4 0', desc: 'Kayayı siler, kumlu zemine çevirir.' },
    { id: 'p-grass', label: 'Posidonia', key: '9', icon: 'M8 20c0-6-2-10-4-13M12 20c0-7 0-11 1-15M16 20c0-5 2-9 4-12', desc: 'Posidonia çayırı boyar. Kumlu zeminde 3–35 m arası doğal görünür; üst üste boyamak yoğunlaştırır.' },
    { id: 'p-nograss', label: 'Çayır sil', key: '0', icon: 'M8 20c0-6-2-10-4-13M16 20c0-5 2-9 4-12M4 4l16 16', desc: 'Posidonia çayırını siler.' },
  ] },
  { group: 'Nesne', items: [
    { id: 'select', label: 'Seç ve düzenle', key: 'V', icon: 'M5 3l13 8.5-5.6 1.6L10 19z', desc: 'Nesneye tıkla: seç. Shift+tık: seçime ekle/çıkar. Boş yerden sürükle: kutuyla çoklu seçim. Seçili nesneyi sürükle: taşı. Döndür, boyutlandır, kopyala, çoğalt, sil ya da türünü değiştir.' },
    { id: 'place', label: 'Yerleştir', key: 'Q', icon: 'M12 3v18M3 12h18', desc: 'Tıkladığın yere tek bir nesne koyar. Yön ve boyut biraz rastgeledir.' },
    { id: 'line', label: 'Dizi', key: 'L', icon: 'M4 19 20 5M5 19h.01M9.5 15h.01M14.5 10.5h.01M19 6h.01', desc: 'Nokta nokta bir çizgi çiz, Enter\'a bas: seçili nesne çizgi boyunca eşit aralıkla dizilir. Amfora sırası, kaya hattı, resif kenarı, iskele boyu.' },
    { id: 'scatter', label: 'Dağıt', key: 'E', icon: 'M6 7h.01M12 5h.01M18 8h.01M8 13h.01M15 12h.01M6 18h.01M12 18h.01M18 17h.01', desc: 'Basılı tutup sürükle: fırça altına nesne serpiştirir.' },
    { id: 'erase', label: 'Nesne sil', key: 'R', icon: 'M5 7h14M10 11v6M14 11v6M7 7l1 13h8l1-13M9 7V4h6v3', desc: 'Basılı tutup sürükle: fırça altındaki nesneleri siler.' },
  ] },
  { group: 'Sahne', items: [
    { id: 'boat', label: 'Başlangıç', key: 'B', icon: 'M3 15h18l-3 4H6zM7 15V9h7l3 6M10 9V5', desc: 'Dalışın başladığı yer: tekne ya da kıyı girişi. Tıkla: taşı, sürükle: yön.' },
    { id: 'route', label: 'Dalış rotası', key: 'J', icon: 'M5 19a2 2 0 1 0 0-4 2 2 0 0 0 0 4zM19 9a2 2 0 1 0 0-4 2 2 0 0 0 0 4zM6.5 15.5 10 12l3 2 4.5-6', desc: 'Navigasyon prova rotası: tıklayarak dönüm noktaları koy. Her ayak için pusula yönü ve mesafe hesaplanır. Dalışta rota görünmez; dalgıç tabletten (R) okur ve dalış sonunda izlediği yol rotayla karşılaştırılıp puanlanır.' },
    { id: 'water', label: 'Su', key: 'U', icon: 'M12 3c4 5 6 8 6 11a6 6 0 0 1-12 0c0-3 2-6 6-11z', desc: 'Su tipi, görüş, akıntı, dalga ve Türkiye saatine göre güneş konumu.' },
    { id: 'info', label: 'Harita', key: 'I', icon: 'M4 5l5-2 6 2 5-2v16l-5 2-6-2-5 2zM9 3v16M15 5v16', desc: 'Harita bilgileri, zemin görünümü, canlılar ve oynanabilirlik denetimi.' },
  ] },
  { group: 'Yardımcı', items: [
    { id: 'measure', label: 'Ölç', key: 'M', icon: 'M3 17 17 3l4 4L7 21zM7 13l2 2M10 10l2 2M13 7l2 2', desc: 'İki nokta arasında sürükle: mesafe, pusula yönü, derinlik farkı, eğim ve zemin kesiti.' },
    { id: 'ref', label: 'Referans', key: 'O', icon: 'M4 5h16v14H4zM4 16l5-5 4 4 3-3 4 4M15 9h.01', desc: 'Uydu görüntüsü, deniz haritası ya da izobat çizimini zeminin üstüne yansıtır. Gerçek bir bölgeyi kopyalarken kılavuz olur.' },
    { id: 'crop', label: 'Kırp / Genişlet', key: 'Y', icon: 'M6 2v14a2 2 0 0 0 2 2h14M18 22V8a2 2 0 0 0-2-2H2', desc: 'Harita sınırlarını kırpar ya da genişletir. Çerçeveyi harita üstünde sürükleyerek veya kenar düğmeleriyle ayarla; Ctrl+Z ile geri alınır.' },
  ] },
];
const ALL_TOOLS = TOOLS.flatMap((g) => g.items);
const toolDef = (id) => ALL_TOOLS.find((t) => t.id === id) || ALL_TOOLS[0];
const SCULPT = ['raise', 'lower', 'smooth', 'flatten', 'noise'];
const PAINT = ['p-rock', 'p-sand', 'p-grass', 'p-nograss'];
const BRUSH_TOOLS = [...SCULPT, ...PAINT, 'scatter', 'erase', 'ramp'];
const ANCHOR_TOOLS = ['pin', 'contour'];
const LINE_TOOLS = ['contour', 'carve', 'line'];
const PANEL_ONLY = ['water', 'info', 'ref'];
const MIX_LABELS = { coral_mix: 'Mercan karışık', reef_mix: 'Resif karışık', med_mix: 'Akdeniz kayalığı', med_life: 'Akdeniz canlıları', rubble: 'Kaya döküntüsü' };

const HINTS = {
  pan: 'Sol tık + sürükle: haritayı kaydır · Sağ tık: döndür · Tekerlek: yakınlaş',
  crop: 'Kenar tutamaçlarını (Kuzey/Güney/Batı/Doğu) resim kırpar gibi sürükle · İçten sürükle: çerçeveyi taşı · Enter: uygula',
  sculpt: 'Sol tık + sürükle: uygula · [ ] veya Shift+tekerlek: fırça boyutu · Boşluk: el aracı',
  flatten: 'Sol tık + sürükle: düzle · Alt+tık: hedef derinliği al',
  ramp: 'Başlangıçtan bitişe sürükle · Esc: iptal',
  place: 'Sol tık: nesne koy',
  scatter: 'Sol tık + sürükle: dağıt · [ ]: fırça boyutu',
  erase: 'Sol tık + sürükle: sil · [ ]: fırça boyutu',
  boat: 'Tık: tekneyi / kıyı girişini taşı · Sürükle: yön',
  measure: 'Sol tık + sürükle: ölç · Esc: ölçümü temizle',
  pin: 'Tık: iğne koy · İğneye tık: derinliği değiştir · Alt+tık: iğneyi sil · Enter: zemine uygula',
  contour: 'Tık: nokta ekle · İlk noktaya tık: kapat · Enter: çizgiyi bitir, sonra uygula · ⌫: son nokta · Esc: iptal',
  carve: 'Tık: nokta ekle · Enter: uygula · ⌫: son nokta · Esc: iptal',
  line: 'Tık: nokta ekle · Enter: diz · ⌫: son nokta · Esc: iptal',
  route: 'Tık: nokta ekle · Çizgiye tık: araya ekle · Noktayı sürükle: taşı · Alt+tık / ⌫: sil',
  select: 'Tık: seç · Shift+tık: ekle · Sürükle: taşı / kutuyla seç · , . döndür · - = boyut · Del: sil · Ctrl+C/V/D',
  panel: 'Ayarlar sağ panelde',
};
const hintFor = (t) => (t in HINTS ? HINTS[t] : PANEL_ONLY.includes(t) ? HINTS.panel : HINTS.sculpt);

const FMT = {
  radius: (v) => `${(+v).toFixed(0)} m`, strength: (v) => `%${Math.round(v * 100)}`, falloff: (v) => `%${Math.round(v * 100)}`,
  rampStrength: (v) => `%${Math.round(v * 100)}`,
  lineSpacing: (v) => `${(+v).toFixed(1)} m`, lineJitter: (v) => `${(+v).toFixed(1)} m`, selRot: (v) => `${v}° ${compass(v)}`, selScale: (v) => `×${(+v).toFixed(2)}`,
  selPitch: (v) => `${v}°`, selRoll: (v) => `${v}°`,
  bendRadius: (v) => `${(+v).toFixed(0)} m`, carveWidth: (v) => `${(+v).toFixed(1)} m`, carveHeight: (v) => `${(+v).toFixed(1)} m`,
  target: (v) => `${(+v).toFixed(1)} m`, rampFrom: (v) => `${(+v).toFixed(1)} m`, rampTo: (v) => `${(+v).toFixed(1)} m`,
  density: (v) => `${(+v).toFixed(1)} / 100 m²`, scaleMul: (v) => `×${(+v).toFixed(2)}`,
  visibility: (v) => `${v} m`, speed: (v) => `${(+v).toFixed(2)} m/s`,
  heading: (v) => `${v}° ${compass(v)}`, surge: (v) => (+v).toFixed(2), waves: (v) => (+v).toFixed(2), sunElev: (v) => `${v}°`, sunAz: (v) => `${v}° ${compass(v)}`,
  particles: (v) => (+v).toFixed(1), fish: (v) => `×${(+v).toFixed(1)}`, detail: (v) => `×${(+v).toFixed(1)}`, boatHeading: (v) => `${v}° ${compass(v)}`, entryHeading: (v) => `${v}° ${compass(v)}`,
  refOpacity: (v) => `%${Math.round(v * 100)}`, refSize: (v) => `${(+v).toFixed(0)} m`, refX: (v) => `${(+v).toFixed(1)} m`, refZ: (v) => `${(+v).toFixed(1)} m`, refRot: (v) => `${(+v).toFixed(1)}°`,
  cropSize: (v) => `${(+v).toFixed(0)} × ${(+v).toFixed(0)} m`, cropX: (v) => `${+v > 0 ? '+' : ''}${(+v).toFixed(0)} m`, cropZ: (v) => `${+v > 0 ? '+' : ''}${(+v).toFixed(0)} m`,
};
function compass(deg) { return ['K', 'KD', 'D', 'GD', 'G', 'GB', 'B', 'KB'][Math.round((((+deg % 360) + 360) % 360) / 45) % 8]; }

// ------------------------------------------------------------------ panel bileşenleri
function sl(k, label, min, max, step, val, title = '') {
  const pct = clamp(((val - min) / (max - min)) * 100, 0, 100);
  return `<div class="ed-sl" data-k="${k}" data-min="${min}" data-max="${max}" data-step="${step}" role="slider" tabindex="0"
    aria-label="${esc(label)}" aria-valuemin="${min}" aria-valuemax="${max}" aria-valuenow="${val}" ${title ? `title="${esc(title)}"` : ''}>
    <i style="width:${pct}%"></i><span>${label}</span><b title="Değer yazmak için tıkla">${(FMT[k] || String)(val)}</b></div>`;
}
const chips = (k, opts, val, cols) => `<div class="ed-chips" data-k="${k}" style="--cols:${cols || opts.length}">${opts.map(([v, l, t]) =>
  `<button data-v="${v}" class="${String(val) === String(v) ? 'on' : ''}" ${t ? `title="${esc(t)}"` : ''}>${l}</button>`).join('')}</div>`;
const toggle = (k, label, on) => `<button class="ed-tg${on ? ' on' : ''}" data-tg="${k}" role="switch" aria-checked="${!!on}"><span>${label}</span><i></i></button>`;
const sec = (t) => `<h4 class="ed-sec">${t}</h4>`;
const note = (t, cls = '') => `<p class="ed-note ${cls}">${t}</p>`;

// Derinlik görünümü: eş derinlik çizgili, renk bantlı arazi; 10 m / 50 m ızgara; gerçek harita sınırı ve kırpma maskesi
function depthMaterial() {
  return new THREE.ShaderMaterial({
    uniforms: {
      uStep: { value: 3 },
      uHalf: { value: 100 },
      uCropOn: { value: 0 },
      uCrop: { value: new THREE.Vector4(-100, -100, 100, 100) },
    },
    vertexShader: /* glsl */`
      attribute vec3 color; attribute float aContourD; varying vec3 vW; varying vec3 vN; varying vec3 vC; varying float vCD;
      void main() { vec4 w = modelMatrix * vec4(position, 1.0); vW = w.xyz; vN = normal; vC = color; vCD = aContourD; gl_Position = projectionMatrix * viewMatrix * w; }`,
    fragmentShader: /* glsl */`
      uniform float uStep; uniform float uHalf; uniform float uCropOn; uniform vec4 uCrop;
      varying vec3 vW; varying vec3 vN; varying vec3 vC; varying float vCD;
      vec3 ramp(float d) {
        if (d < 0.0) return vec3(0.55, 0.5, 0.33);
        vec3 a = vec3(0.35, 0.85, 0.8), b = vec3(0.07, 0.5, 0.75), c = vec3(0.03, 0.2, 0.5), e = vec3(0.01, 0.05, 0.18);
        if (d < 10.0) return mix(a, b, d / 10.0);
        if (d < 25.0) return mix(b, c, (d - 10.0) / 15.0);
        return mix(c, e, clamp((d - 25.0) / 35.0, 0.0, 1.0));
      }
      float gridLine(vec2 p, float s) { vec2 g = p / s, w = fwidth(g); vec2 l = 1.0 - smoothstep(vec2(0.0), w * 1.2, abs(fract(g - 0.5) - 0.5)); return max(l.x, l.y); }
      void main() {
        float d = vCD;
        vec3 col = ramp(d);
        col = mix(col, col * vC * 1.6, 0.32);
        float lam = 0.56 + 0.48 * max(dot(normalize(vN), normalize(vec3(-0.4, 1.0, -0.3))), 0.0);
        col *= lam;
        col = mix(col, vec3(1.0), gridLine(vW.xz, 10.0) * 0.09 + gridLine(vW.xz, 50.0) * 0.15);
        // Sabit ekran-pikseli kalınlığında, yumuşatılmış temel derinlikten çizilen akıcı ve kesintisiz eş derinlik çizgileri
        float f = d / uStep;
        float fw = max(fwidth(f), 1e-5);
        float px = abs(fract(f - 0.5) - 0.5) / fw;
        float major = 1.0 - step(0.5, abs(mod(floor(f + 0.5), 5.0)));
        float th = mix(0.75, 1.25, major);
        float line = (1.0 - smoothstep(th - 0.4, th + 0.45, px)) * smoothstep(0.0001, 0.0012, fw);
        float deepFade = smoothstep(28.0, 44.0, d);
        vec3 lineCol = mix(vec3(0.02, 0.05, 0.09), vec3(0.62, 0.84, 0.96), deepFade * 0.72);
        col = mix(col, lineCol, line * mix(0.52, 0.85, major));
        // Gerçek harita kenarı dışındaki tampon alanı hafifçe soluklaştır
        float bDist = max(abs(vW.x), abs(vW.z)) - uHalf;
        if (bDist > 0.0) {
          float lum = dot(col, vec3(0.299, 0.587, 0.114));
          col = mix(col, vec3(lum) * 0.58, 0.42);
        }
        float bw = max(fwidth(bDist), 0.15);
        float bEdge = 1.0 - smoothstep(0.0, bw * 1.8, abs(bDist));
        col = mix(col, vec3(1.0), bEdge * 0.35);
        // Kırpma modunda yeni çerçevenin dışını resim kırpar gibi karart
        if (uCropOn > 0.5) {
          float cd = max(max(uCrop.x - vW.x, vW.x - uCrop.z), max(uCrop.y - vW.z, vW.z - uCrop.w));
          if (cd > 0.0) {
            float lum = dot(col, vec3(0.299, 0.587, 0.114));
            col = mix(col, vec3(lum), 0.45) * 0.34;
          }
        }
        gl_FragColor = vec4(col, 1.0);
      }`,
  });
}

// Referans görüntü: arazi geometrisini paylaşan, dünya xz'sinden doku koordinatı üreten yarı saydam katman
function refMaterial() {
  return new THREE.ShaderMaterial({
    uniforms: { uTex: { value: null }, uOp: { value: 0.6 }, uC: { value: new THREE.Vector2() }, uS: { value: new THREE.Vector2(200, 200) }, uR: { value: 0 } },
    transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -4,
    vertexShader: /* glsl */`varying vec2 vXZ; void main() { vec4 w = modelMatrix * vec4(position, 1.0); vXZ = w.xz; gl_Position = projectionMatrix * viewMatrix * w; }`,
    fragmentShader: /* glsl */`
      uniform sampler2D uTex; uniform float uOp, uR; uniform vec2 uC, uS; varying vec2 vXZ;
      void main() {
        vec2 p = vXZ - uC; float c = cos(uR), s = sin(uR);
        p = vec2(c * p.x + s * p.y, -s * p.x + c * p.y);
        vec2 uv = p / uS + 0.5;
        if (uv.x < 0.0 || uv.y < 0.0 || uv.x > 1.0 || uv.y > 1.0) discard;
        vec4 t = texture2D(uTex, vec2(uv.x, 1.0 - uv.y));
        float e = min(min(uv.x, 1.0 - uv.x), min(uv.y, 1.0 - uv.y));
        float edge = 1.0 - smoothstep(0.0, fwidth(e) * 2.0, e);
        gl_FragColor = vec4(mix(t.rgb, vec3(1.0, 0.83, 0.3), edge), max(uOp * t.a, edge * 0.9));
      }`,
  });
}

function makeLine(color, opacity = 0.95, max = 256, loop = false) {
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(new Float32Array(max * 3), 3).setUsage(THREE.DynamicDrawUsage));
  g.setDrawRange(0, 0);
  const l = new (loop ? THREE.LineLoop : THREE.Line)(g, new THREE.LineBasicMaterial({ color, depthTest: false, transparent: true, opacity }));
  l.renderOrder = 999; l.frustumCulled = false; l.visible = false;
  return l;
}
function setLine(l, pts) {
  const p = l.geometry.attributes.position, n = Math.min(pts.length, p.count);
  let first = n, last = -1;
  for (let k = 0; k < n; k++) {
    const [x, y, z] = pts[k], i = k * 3;
    if (p.array[i] === Math.fround(x) && p.array[i + 1] === Math.fround(y) && p.array[i + 2] === Math.fround(z)) continue;
    p.setXYZ(k, x, y, z);
    first = Math.min(first, k);
    last = k;
  }
  if (last >= first) {
    const start = first * 3, end = (last + 1) * 3;
    const pending = p.updateRanges[0];
    if (pending) {
      const lo = Math.min(pending.start, start);
      pending.count = Math.max(pending.start + pending.count, end) - lo;
      pending.start = lo;
    } else p.addUpdateRange(start, end - start);
    p.needsUpdate = true;
  }
  l.geometry.setDrawRange(0, n);
  l.visible = n > 1;
}

const PREF_KEY = 'derinlik.editor';
const REF_KEY = (id) => `derinlik.ref.${id}`;
const RECENT_KEY = 'derinlik.recent';
const DRAFT_KEY = 'derinlik.draft';
const LAYER_KEY = 'derinlik.layers';
const ONBOARD_KEY = 'derinlik.onboard.hide.v2';   // '1' = haritaya girerken gezinme rehberini gösterme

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
    radius: 8, strength: 0.5, falloff: 0.6, flatMode: 'pick', target: 10,
    rampMode: 'terrain', rampFrom: 5, rampTo: 20, rampStrength: 1,
    objType: 'branching', density: 3, scaleMul: 1, eraseAll: true, on: 'any',
    lineSpacing: 2.5, lineJitter: 0.3, lineAlign: true,
    mini: true, contourStep: 3, multiSel: false,
    bendRadius: 25, pinDepth: 10, carveMode: 'channel', carveWidth: 8, carveHeight: 3, carveProfile: 'u',
  };
  try {
    const p = JSON.parse(localStorage.getItem(PREF_KEY) || 'null');
    if (p?.brush) for (const k of Object.keys(brush)) if (typeof p.brush[k] === typeof brush[k]) brush[k] = p.brush[k];
    if (p?.tool && ALL_TOOLS.some((t) => t.id === p.tool)) tool = p.tool;
  } catch { /* tarayıcı belleği kapalı */ }
  brush.contourStep = clamp(Math.round((Number(brush.contourStep) || 3) * 2) / 2, 0.5, 25);
  const savePrefs = () => { try { localStorage.setItem(PREF_KEY, JSON.stringify({ tool, brush })); } catch { /* yok say */ } };

  const undo = [], redo = [];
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
  function updateStart() {
    const e = map?.entry;
    entryMark.visible = !!e;
    if (e) { entryMark.position.set(e.x, Math.max(0, world.heightAt(e.x, e.z)), e.z); entryMark.rotation.y = -e.heading * Math.PI / 180; }
    if (world?.edit?.setBoatVisible) world.edit.setBoatVisible(!e);
    else if (world?.boat) world.boat.visible = !e;
    if (!e && world?.edit) world.edit.setBoat(map.boat.x, map.boat.z, map.boat.yaw);
  }
  let depthMat = null, naturalMat = null;
  const raycaster = new THREE.Raycaster();
  const mouse = new THREE.Vector2();
  const mouseClient = { x: 0, y: 0 };
  let mouseIn = false;

  // Referans görüntü (haritaya yazılmaz; tarayıcıda harita başına hatırlanır)
  const ref = { data: null, name: '', aspect: 1, opacity: 0.6, size: 200, x: 0, z: 0, rot: 0, on: true };
  const refMat = refMaterial();
  let refMesh = null;

  // ------------------------------------------------------------------ DOM
  const ico = (d) => `<svg viewBox="0 0 24 24"><path d="${d}"/></svg>`;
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
            <div class="ed-msep">Kamera</div>
            <button role="menuitem" data-act="frame"><b>Haritayı ortala</b></button>
            <button role="menuitem" data-act="fly"><b>Uçuş modu</b></button>
            <button role="menuitem" data-act="mini"><b>Mini harita</b></button>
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
        <button class="ed-simbtn ed-homeonly" data-act="menu" title="${GAME_NAME} dalış simülasyonu: dalışa başla, dalış noktaları, ayarlar, kontroller">Simülasyona git${ico(ICON.arrow)}</button>
      </header>
      <nav class="ed-tools" id="edTools" aria-label="Araçlar">${TOOLS.map((g) => `<div class="ed-group"><span>${g.group}</span>${g.items.map((t) => `
        <button data-tool="${t.id}" title="${esc(t.desc)}">${ico(t.icon)}<em>${t.label}</em><kbd>${t.key}</kbd></button>`).join('')}</div>`).join('')}
      </nav>
      <aside class="ed-panel" id="edPanel"></aside>
      <button class="ed-drawer-tab ed-tab-tools ed-monly" data-act="drawerTools" id="edToolTab" title="Araçlar" aria-label="Araçlar"></button>
      <button class="ed-drawer-tab ed-tab-panel ed-monly" data-act="drawerPanel" title="Araç ayarları" aria-label="Araç ayarları">${ico(ICON.sliders)}</button>
      <div class="ed-joy ed-monly hidden" id="edJoy">
        <div class="ed-joy-pad" id="edJoyPad"><i></i></div>
        <div class="ed-joy-side"><button class="ed-joy-x" data-act="flyExit">Çık</button><button class="ed-joy-fast" data-act="flyFast" aria-pressed="false" aria-label="Hızlı yüz">${ico('M4 7l6 5-6 5M12 7l6 5-6 5')}</button><button data-hold="KeyE" aria-label="Yüksel">${ico('M6 15l6-6 6 6')}</button><button data-hold="KeyQ" aria-label="Alçal">${ico('M6 9l6 6 6-6')}</button></div>
      </div>
      <button class="ed-barshow ed-monly" data-act="barShow" title="Üst çubuğu göster" aria-label="Üst çubuğu göster">${ico(ICON.chevDown)}</button>
      <div class="ed-tiltbar ed-monly" id="edTilt" title="Eğim: yukarı/aşağı sürükle" aria-label="Kamera eğimi"><i></i><span>Eğim</span></div>
      <div class="ed-applybar ed-monly hidden" id="edApply"><button class="ed-btn" data-act="mUndoPt">Sonuncuyu sil</button><button class="ed-btn" data-act="mCancel">İptal</button><button class="ed-go" data-act="mApply">Uygula</button></div>
      <div class="ed-rotate ed-monly" aria-live="polite"><div><svg viewBox="0 0 64 64" aria-hidden="true"><rect x="22" y="10" width="20" height="36" rx="4"/><path d="M50 30a18 18 0 0 1-18 18m0 0 5-4m-5 4 4 5"/></svg>
        <b>Cihazı yatay çevir</b><span>Harita yatay ekranda açılır.</span><button class="ed-btn" data-act="closeMap">Haritayı kapat</button></div></div>
      <footer class="ed-status"><span id="edCamD" class="ed-camd" title="Kameranın bulunduğu noktanın derinliği"></span><span id="edCursor">—</span><span class="ed-hints"><b id="edHint"></b></span><span id="edInfo" class="ed-info"></span><button class="ed-keys" data-act="keys" title="Klavye kısayolları (?)"><kbd>?</kbd>Kısayollar</button></footer>
      <div class="ed-scale" id="edScale"><i></i><span></span></div>
      <div class="ed-pal hidden" id="edPal"><div class="ed-palbox" role="dialog" aria-label="Komut paleti">${ico(ICON.search)}<input id="edPalIn" placeholder="Araç, eylem ya da harita ara…" spellcheck="false" autocomplete="off"><ul id="edPalList" role="listbox"></ul></div></div>
      <div class="ed-ctx hidden" id="edCtx" role="menu"></div>
      <div class="ed-north" id="edNorth" title="Kuzey">${ico(ICON.north)}<span>K</span></div>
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
      <div class="ed-ask hidden" id="edAsk"><label for="edAskIn">Derinlik</label><input id="edAskIn" type="number" step="0.5" min="-5" max="400"><span>m</span><small>Enter: tamam · Esc: vazgeç</small></div>
      <section class="ed-welcome hidden" id="edWelcome" aria-label="Başlangıç"></section>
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
  function objPicker(withMixes, setType = false) {
    const groups = {};
    for (const [k, o] of Object.entries(M.OBJECTS)) (groups[o.group] ||= []).push([k, o.label]);
    if (withMixes) groups['Hazır karışım'] = Object.keys(M.MIXES).map((k) => [k, MIX_LABELS[k] || k]);
    const cur = setType && sel.size ? new Set([...sel].map((o) => o.t)) : null;
    return `<div class="ed-objs">${Object.entries(groups).map(([g, items]) => `<span>${g}</span>${items.map(([k, l]) =>
      `<button ${setType ? 'data-settype' : 'data-obj'}="${k}" class="${(cur ? cur.has(k) : brush.objType === k) ? 'on' : ''}">${l}</button>`).join('')}`).join('')}</div>`;
  }

  function panelHtml() {
    const t = toolDef(tool);
    let h = `<header class="ed-ph">${ico(t.icon)}<h3>${t.label}</h3><kbd>${t.key}</kbd></header><p class="ed-desc">${t.desc}</p>`;
    const brushBlock = () => sec('Fırça') + sl('radius', 'Boyut', 1, 40, 1, brush.radius, 'Fırça yarıçapı · [ ] ya da Shift+tekerlek')
      + sl('strength', 'Güç', 0.05, 1, 0.05, brush.strength, 'Ne kadar hızlı etki eder')
      + sl('falloff', 'Kenar yumuşaklığı', 0, 1, 0.05, brush.falloff, '0: sert kenar, 100: kenara doğru yumuşak geçiş');
    if (SCULPT.includes(tool) || PAINT.includes(tool)) {
      h += brushBlock();
      if (tool === 'flatten') {
        h += sec('Hedef derinlik') + chips('flatMode', [['pick', 'Tıklanan nokta', 'Fırçaya ilk bastığın noktanın derinliği'], ['fixed', 'Sabit derinlik', 'Aşağıda seçtiğin derinlik']], brush.flatMode);
        h += brush.flatMode === 'fixed'
          ? sl('target', 'Derinlik', -2, 60, 0.5, brush.target) + note('Sarı halka hedef seviyeyi gösterir. <b>Alt + tık</b>: haritadaki bir noktanın derinliğini hedef al.')
          : note('Fırçaya ilk bastığın noktanın derinliği hedef olur; sürükledikçe çevre o seviyeye gelir. Sarı halka hedef seviyeyi gösterir. Yalnız pürüzleri gidermek için <b>Yumuşat</b> daha uygundur.');
      }
      if (tool === 'smooth') h += note('Büyük fırça geniş tepeleri, küçük fırça ince basamakları yumuşatır.');
      if (tool === 'noise') h += note('Kumluk için düşük güç, kayalık için yüksek güç ve küçük fırça dene.');
    } else if (tool === 'ramp') {
      h += sec('Şerit') + sl('radius', 'Yarı genişlik', 1, 40, 1, brush.radius, 'Eğimin çizgiden her iki yana genişliği')
        + sl('falloff', 'Kenar yumuşaklığı', 0, 1, 0.05, brush.falloff) + sl('rampStrength', 'Güç', 0.1, 1, 0.05, brush.rampStrength, '100: tam uygular, düşük değer mevcut zeminle karıştırır');
      h += sec('Uç derinlikleri') + chips('rampMode', [['terrain', 'Zeminden al', 'Başlangıç ve bitiş noktasındaki mevcut derinlik'], ['manual', 'Elle gir', 'Derinlikleri aşağıdan seç']], brush.rampMode);
      if (brush.rampMode === 'manual') h += sl('rampFrom', 'Başlangıç', -2, 60, 0.5, brush.rampFrom) + sl('rampTo', 'Bitiş', -2, 60, 0.5, brush.rampTo);
      h += note('Sürüklerken sarı çizgi zemini, yeşil çizgi oluşacak eğimi gösterir. Bırakınca uygulanır; Ctrl+Z ile geri alınır.');
    } else if (ANCHOR_TOOLS.includes(tool)) {
      if (tool === 'contour' && draft) h += note(`<b>Çiziliyor: ${draft.pts.length} nokta.</b> Enter ile bitir ve derinliğini yaz · ⌫ son noktayı siler · Esc iptal.`, 'ok');
      h += sec('Etki') + sl('bendRadius', 'Etki yarıçapı', 5, 150, 1, brush.bendRadius, 'Tek başına kalan bir iğnenin ya da çizginin zemini etkilediği uzaklık. Birden çok işaret varsa her biri en az komşusuna kadar etki eder.')
        + sl('falloff', 'Kenar yumuşaklığı', 0, 1, 0.05, brush.falloff, '0: geniş düz alan, 100: yumuşak tepe/çukur');
      h += sec(`Bekleyen işaretler (${anchors.length})`);
      if (!anchors.length) h += note(tool === 'pin'
        ? 'Haritaya tıkla, derinliği yaz. İstediğin kadar iğne biriktir; <b>Enter</b> ya da aşağıdaki düğme hepsini birlikte uygular.'
        : 'Referans görüntüdeki izobatı nokta nokta tıkla. Enter ile çizgiyi bitirip derinliğini yaz. Birkaç çizgi ve iğneyi birlikte uygula.');
      else {
        h += `<ul class="ed-anchors">${anchors.map((a, i) => `<li><i class="${a.points.length > 1 ? 'ln' : 'pn'}"></i><span>${a.points.length > 1 ? `Çizgi · ${a.points.length} nokta${a.closed ? ' · kapalı' : ''}` : `İğne · x ${a.points[0][0].toFixed(0)} z ${a.points[0][1].toFixed(0)}`}</span>
          <button class="ed-btn" data-act="anEdit" data-i="${i}" title="Derinliği değiştir">${a.depth} m</button><button class="ed-btn danger" data-act="anDel" data-i="${i}" title="Kaldır">×</button></li>`).join('')}</ul>`
          + `<button class="ed-go ed-wide" data-act="anApply">Zemine uygula <kbd>Enter</kbd></button><button class="ed-btn ed-wide" data-act="anClear">Hepsini kaldır</button>`;
      }
      h += note('Uygulama tek seferliktir: işaretler zemine işlenir ve kaybolur, sonra fırçalarla ince ayar yaparsın. Ctrl+Z ile geri alınır.');
    } else if (tool === 'carve') {
      const ch = brush.carveMode === 'channel';
      if (draft) h += note(`<b>Çiziliyor: ${draft.pts.length} nokta.</b> Enter uygular · ⌫ son noktayı siler · Esc iptal.`, 'ok');
      h += sec('Tür') + chips('carveMode', [['channel', 'Kanal', 'Zemini oyar: kanal, oluk, dere yatağı'], ['ridge', 'Sırt', 'Zemini yükseltir: kaya sırtı, set, resif kenarı']], brush.carveMode)
        + sec('Kesit') + sl('carveWidth', 'Genişlik', 1, 80, 0.5, brush.carveWidth, 'Kanalın ya da sırtın kenardan kenara toplam genişliği')
        + sl('carveHeight', ch ? 'Derinlik' : 'Yükseklik', 0.5, 25, 0.5, brush.carveHeight, ch ? 'Mevcut zeminin ne kadar altına oyulur' : 'Mevcut zeminin ne kadar üstüne yükselir')
        + `<div class="ed-lbl">Biçim</div>` + chips('carveProfile', [['u', 'U', 'Düz taban, yuvarlak kenar'], ['v', 'V', 'Sivri taban / sivri tepe'], ['wall', 'Dik duvar', 'Neredeyse dik kenarlar, düz taban/tepe']], brush.carveProfile);
      h += note('Çizgi mevcut eğimi izler: yamaçtan aşağı inen bir kanal da yamaçla birlikte derinleşir. Sarı çizgi merkez, beyaz çizgiler kenarlardır.');
    } else if (tool === 'route') {
      const R = map.route, legs = M.routeLegs(map);
      if (!R?.pts?.length) {
        h += note('Haritaya tıklayarak dönüm noktalarını sırayla koy. İlk tıkta tekne (ya da kıyı girişi) başlangıç noktası olarak eklenir. Her ayak için pusula yönü, mesafe ve derinlik hesaplanır.')
          + note('Dalışta rota çizgisi görünmez: dalgıç teknede ve suda <b>R</b> ile dalış tabletini açıp yönleri okur, pusulayla yüzer. Dalış sonunda izlediği yol rotayla üst üste gösterilir ve puanlanır.');
      } else {
        const total = legs.reduce((a, l) => a + l.dist, 0);
        h += toggle('routeVisible', 'Rotayı haritada göster', layers.route)
          + toggle('routeLoop', 'Başlangıca dön (kapalı rota)', R.loop)
          + sec(`Ayaklar · toplam ${total.toFixed(0)} m · ~${Math.max(1, Math.round(total / 12))} dk`)
          + `<ol class="ed-legs">${legs.map((l) => {
            const returning = l.i === R.pts.length;
            const label = returning ? 'Dönüş ayağına nokta ekle' : `${l.i}. ayağa nokta ekle`;
            return `<li><b${returning ? ' title="Dönüş ayağı"' : ''}>${returning ? '↩' : l.i}</b><span>${Math.round(l.brg).toString().padStart(3, '0')}° ${M.compassName(l.brg)}</span><span>${l.dist.toFixed(0)} m</span><span>${l.d1.toFixed(1)} m</span><button class="ed-btn" data-act="wpInsert" data-i="${l.i}" aria-label="${label}" title="${label}" ${l.dist > 0 && R.pts.length < M.MAX_ROUTE_POINTS ? '' : 'disabled'}>+</button></li>`;
          }).join('')}</ol>`
          + note('Araya nokta eklemek için çizgiye ya da ayağın + düğmesine tıkla. Derinlik zeminden okunur.');
        h += sec(`Noktalar (${R.pts.length})`) + `<ul class="ed-wps">${R.pts.map((p, i) => `<li class="${i === wpSel ? 'on' : ''}"><button data-act="wpPick" data-i="${i}"><b>${i + 1}</b><span>${esc(p.n || (i === 0 ? 'Başlangıç' : 'Nokta'))}</span><em>${M.routeDepth(map, p).toFixed(1)} m</em></button></li>`).join('')}</ul>`;
        const p = R.pts[wpSel];
        if (p) {
          h += sec(`${wpSel + 1}. nokta`) + `<label class="ed-field"><span>Not</span><input data-k="wpNote" value="${esc(p.n || '')}" maxlength="60" placeholder="büyük kaya, çapa, ipe dön…"></label>`
            + `<div class="ed-row4"><button class="ed-btn" data-act="wpUp" ${wpSel ? '' : 'disabled'}>↑ Önce</button><button class="ed-btn" data-act="wpDown" ${wpSel < R.pts.length - 1 ? '' : 'disabled'}>↓ Sonra</button><button class="ed-btn" data-act="wpFocus">Git</button><button class="ed-btn danger" data-act="wpDel">Sil</button></div>`;
        }
        h += `<div class="ed-row4"><button class="ed-btn" data-act="routeRev" title="Rotayı tersine çevir">Ters</button><button class="ed-btn" data-act="routeBoat" title="İlk noktayı tekneye ya da kıyı girişine taşı">Başla</button><span></span><button class="ed-btn danger" data-act="routeClear">Temizle</button></div>`;
      }
    } else if (tool === 'select') {
      const L = [...sel];
      if (isMobile) h += toggle('multiSel', 'Çoklu seçim: dokunuş seçime ekler/çıkarır', brush.multiSel);
      if (!L.length) {
        h += (isMobile ? note('Nesneye dokun ya da boş yerden sürükleyerek kutuyla seç.')
          : note('Nesneye tıkla ya da boş yerden sürükleyerek kutuyla seç. Shift basılıyken tıklamak seçime ekler/çıkarır. <b>Ctrl+A</b> tüm nesneleri seçer.'))
          + (clip ? `<button class="ed-wide" data-act="selPaste">Yapıştır (${clip.length}) <kbd>Ctrl+V</kbd></button>` : '');
      } else {
        const cnt = {};
        for (const o of L) cnt[o.t] = (cnt[o.t] || 0) + 1;
        h += sec(`${L.length} nesne seçili`) + `<p class="ed-selsum">${Object.entries(cnt).map(([t, n]) => `<span>${esc(M.OBJECTS[t]?.label || t)}${n > 1 ? ` ×${n}` : ''}</span>`).join('')}</p>`;
        if (L.length === 1) {
          const o = L[0], tilt = M.OBJECTS[o.t].tilt;
          const azimuth = (tilt ? 90 : 0) - o.r * 180 / Math.PI;
          const deg = ((Math.round(azimuth) % 360) + 360) % 360;
          h += sl('selRot', 'Yön', 0, 359, 1, deg, 'Nesnenin baktığı pusula yönü') + sl('selScale', 'Boyut', 0.1, 8, 0.05, o.s)
            + `<dl class="ed-stats"><dt>Konum</dt><dd>x ${o.x.toFixed(1)} · z ${o.z.toFixed(1)}</dd><dt>Derinlik</dt><dd>${(-M.baseHeight(map, o.x, o.z)).toFixed(1)} m</dd></dl>`;
          if (tilt) {
            h += sl('selPitch', 'Boyuna eğim', -90, 90, 1, Math.round((o.pitch || 0) * 180 / Math.PI), 'Pozitif değer burnu yükseltir')
              + sl('selRoll', 'Yana yatış', -90, 90, 1, Math.round((o.roll || 0) * 180 / Math.PI));
          }
        } else {
          h += `<div class="ed-row4"><button class="ed-btn" data-act="selRotL" title="15° sola döndür ( , )">↺ 15°</button><button class="ed-btn" data-act="selRotR" title="15° sağa döndür ( . )">↻ 15°</button><button class="ed-btn" data-act="selSmaller" title="Küçült ( - )">×0.9</button><button class="ed-btn" data-act="selBigger" title="Büyüt ( = )">×1.1</button></div>`;
        }
        h += `<div class="ed-row4"><button class="ed-btn" data-act="selDup" title="Ctrl+D">Çoğalt</button><button class="ed-btn" data-act="selCopy" title="Ctrl+C">Kopyala</button><button class="ed-btn" data-act="selPaste" title="Ctrl+V: imlecin olduğu yere" ${clip ? '' : 'disabled'}>Yapıştır</button><button class="ed-btn danger" data-act="selDel" title="Delete">Sil</button></div>`;
        h += sec('Türünü değiştir') + objPicker(false, true);
      }
      h += note('Sürükleyerek taşırken nesneler zemine oturur. Klavye: <b>,</b> <b>.</b> döndürür (Shift ile 5°), <b>-</b> <b>=</b> boyutlandırır, <b>Del</b> siler, <b>Esc</b> seçimi bırakır.');
    } else if (tool === 'line') {
      if (draft) h += note(`<b>Çiziliyor: ${draft.pts.length} nokta.</b> Enter dizer · ⌫ son noktayı siler · Esc iptal.`, 'ok');
      h += sec('Nesne') + objPicker(true)
        + sec('Dizi') + sl('lineSpacing', 'Aralık', 0.5, 20, 0.5, brush.lineSpacing, 'İki nesne arası mesafe') + sl('lineJitter', 'Düzensizlik', 0, 5, 0.1, brush.lineJitter, 'Çizgiden yana ve ileri rastgele sapma')
        + sl('scaleMul', 'Boyut çarpanı', 0.4, 2.5, 0.05, brush.scaleMul) + toggle('lineAlign', 'Çizgi yönüne döndür', brush.lineAlign);
      h += note('Sarı noktalar nesnelerin yaklaşık yerini gösterir. Karışım seçersen her noktaya karışımdan bir nesne gelir.');
    } else if (tool === 'place' || tool === 'scatter') {
      h += sec('Nesne') + objPicker(true);
      h += sec('Ayarlar');
      if (tool === 'scatter') h += sl('radius', 'Fırça', 1, 40, 1, brush.radius) + sl('density', 'Yoğunluk', 0.5, 20, 0.5, brush.density)
        + `<div class="ed-lbl">Yalnız şu zemine</div>` + chips('on', [['any', 'Her yer'], ['rock', 'Kaya'], ['sand', 'Kum'], ['seagrass', 'Çayır']], brush.on);
      h += sl('scaleMul', 'Boyut çarpanı', 0.4, 2.5, 0.05, brush.scaleMul);
      h += note(tool === 'place' ? 'Karışım seçiliyse her tıkta karışımdan bir nesne gelir.' : 'Fırça altında, seçili zemin türüne uyan yerlere serpiştirir.');
    } else if (tool === 'erase') {
      h += sec('Fırça') + sl('radius', 'Fırça', 1, 40, 1, brush.radius) + toggle('eraseAll', 'Tüm nesne türleri', brush.eraseAll);
      if (!brush.eraseAll) h += sec('Yalnız bu tür') + objPicker(false);
    } else if (tool === 'boat' && map.entry) {
      const e = map.entry, d = -M.baseHeight(map, e.x, e.z), st = M.entryStand(map);
      h += sec('Başlangıç') + chips('startMode', [['boat', 'Tekne', 'Dalış teknenin kıçından başlar'], ['shore', 'Kıyı girişi', 'Hazırlık karada, suya kıyıdan girilir']], 'shore')
        + sec('Kıyı girişi') + `<dl class="ed-stats"><dt>Konum</dt><dd>x ${e.x.toFixed(1)} · z ${e.z.toFixed(1)}</dd><dt>Su derinliği</dt><dd class="${d < 1 ? 'bad' : ''}">${d.toFixed(1)} m</dd><dt>Hazırlık</dt><dd class="${st ? '' : 'bad'}">${st ? `karada, girişe ${st.dist.toFixed(0)} m` : 'arkada kara yok (suda)'}</dd></dl>`
        + sl('entryHeading', 'Bakış yönü', 0, 359, 1, e.heading)
        + `<button class="ed-wide" data-act="focusBoat">Girişe git</button>`
        + note('Tıkla: suya girilen noktayı taşı (en az 1 m su; plajın ya da kayalığın hemen önü). Sürükle: açık denize bakış yönü. Dalgıç hazırlığı bu noktanın arkasında karada ayakta yapar, Enter ile girişte yüzeyde suya girer. Tekne gizlenir.');
    } else if (tool === 'boat') {
      const d = -M.baseHeight(map, map.boat.x, map.boat.z);
      h += sec('Başlangıç') + chips('startMode', [['boat', 'Tekne', 'Dalış teknenin kıçından başlar'], ['shore', 'Kıyı girişi', 'Hazırlık karada, suya kıyıdan girilir']], 'boat')
        + sec('Konum') + `<dl class="ed-stats"><dt>Konum</dt><dd>x ${map.boat.x.toFixed(1)} · z ${map.boat.z.toFixed(1)}</dd><dt>Su derinliği</dt><dd class="${d < 2.5 ? 'bad' : ''}">${d.toFixed(1)} m</dd></dl>`
        + sl('boatHeading', 'Baş yönü', 0, 359, 1, Math.round(((90 - map.boat.yaw * 180 / Math.PI) % 360 + 360) % 360))
        + `<button class="ed-wide" data-act="focusBoat">Tekneye git</button>`
        + note('Tekne en az 2.5 m suda olmalı. Dalış teknenin kıçındaki platformdan başlar.');
    } else if (tool === 'pan') {
      h += sec('Hızlı görünüm')
        + `<div class="ed-row4"><button class="ed-btn" data-act="top" title="T">Üstten</button><button class="ed-btn" data-act="frame" title="F">Ortala</button><button class="ed-btn" data-act="focusBoat">Başlangıç</button><button class="ed-btn" data-act="diver" title="H">Su altı</button></div>`
        + note('<b>Sol tık + sürükle:</b> haritayı kaydır.<br><b>Sağ tık + sürükle:</b> kamerayı döndür.<br><b>Tekerlek:</b> yakınlaş / uzaklaş.')
        + note('İpucu: Başka bir araçta çalışırken <b>Boşluk (Space)</b> tuşuna basılı tutarak geçici olarak el aracına geçebilirsin.');
    } else if (tool === 'crop') {
      const half = cropCfg.size / 2, lim = half - 1;
      const outObjs = map.objects.filter((o) => Math.abs(o.x - cropCfg.ox) > lim || Math.abs(o.z - cropCfg.oz) > lim).length;
      const boatOut = map.entry
        ? (Math.abs(map.entry.x - cropCfg.ox) > lim || Math.abs(map.entry.z - cropCfg.oz) > lim)
        : (Math.abs(map.boat.x - cropCfg.ox) > lim || Math.abs(map.boat.z - cropCfg.oz) > lim);
      const changed = cropCfg.size !== map.size || cropCfg.ox !== 0 || cropCfg.oz !== 0;
      const modeLbl = cropCfg.size < map.size ? 'Kırpma' : cropCfg.size > map.size ? 'Genişletme' : 'Kaydırma';
      h += sec('Yeni çerçeve')
        + sl('cropSize', 'Yeni boyut', M.MIN_SIZE, M.MAX_SIZE, 10, cropCfg.size, 'Kare haritanın yeni kenar uzunluğu (m)')
        + sl('cropX', 'Merkez Doğu–Batı', -250, 250, 5, cropCfg.ox, '+ doğuya, - batıya kaydırır')
        + sl('cropZ', 'Merkez Kuzey–Güney', -250, 250, 5, cropCfg.oz, '+ güneye, - kuzeye kaydırır')
        + sec('Kenarlardan hızlı kırp (−20 m)')
        + `<div class="ed-row4"><button class="ed-btn" data-act="cropTrimN" title="Kuzey kenarını 20 m içeri çek">Kuzey</button><button class="ed-btn" data-act="cropTrimS" title="Güney kenarını 20 m içeri çek">Güney</button><button class="ed-btn" data-act="cropTrimW" title="Batı (sol) kenarını 20 m içeri çek">Batı</button><button class="ed-btn" data-act="cropTrimE" title="Doğu (sağ) kenarını 20 m içeri çek">Doğu</button></div>`
        + sec('Kenarlardan hızlı genişlet (+20 m)')
        + `<div class="ed-row4"><button class="ed-btn" data-act="cropExpN" title="Kuzey kenarını 20 m dışa genişlet">Kuzey</button><button class="ed-btn" data-act="cropExpS" title="Güney kenarını 20 m dışa genişlet">Güney</button><button class="ed-btn" data-act="cropExpW" title="Batı (sol) kenarını 20 m dışa genişlet">Batı</button><button class="ed-btn" data-act="cropExpE" title="Doğu (sağ) kenarını 20 m dışa genişlet">Doğu</button></div>`
        + sec('Özet')
        + `<dl class="ed-stats"><dt>Mevcut</dt><dd>${map.size} × ${map.size} m</dd><dt>Yeni (${modeLbl})</dt><dd>${cropCfg.size} × ${cropCfg.size} m</dd><dt>Kırpılacak nesne</dt><dd class="${outObjs ? 'bad' : ''}">${outObjs}</dd></dl>`
        + (boatOut ? note('Başlangıç noktası (tekne / kıyı girişi) çerçevenin dışında kalıyor; uygulandığında yeni sınırın içine çekilir.', 'bad') : '')
        + `<button class="ed-wide ed-go" data-act="cropApply" ${changed ? '' : 'disabled'}>Uygula <kbd>Enter</kbd></button>`
        + `<button class="ed-wide" data-act="cropReset" ${changed ? '' : 'disabled'}>Sıfırla</button>`
        + note('Sarı çerçeve yeni harita sınırını gösterir; harita üzerinde sürükleyerek de kaydırabilirsin. Dışa taşan kenarlar mevcut kıyı/derinlikten yumuşakça uzatılır. <b>Ctrl+Z</b> ile geri alınır.');
    } else if (tool === 'water') {
      const w = map.water;
      const sDate = w.sunDate || '2026-07-15';
      const sTime = w.sunTime || '11:30';
      const sol = M.solarPositionTurkey(sDate, sTime, map.region);
      h += sec('Su') + chips('preset', Object.entries(M.WATER_PRESETS).map(([k, v]) => [k, v.label]), w.preset, 2)
        + sl('visibility', 'Görüş', 3, 60, 1, w.visibility) + sl('particles', 'Askıda parçacık', 0, 2, 0.1, w.particles)
        + sec('Akıntı ve dalga') + sl('speed', 'Akıntı hızı', 0, 0.6, 0.01, w.current.speed) + sl('heading', 'Akıntı yönü', 0, 359, 1, w.current.heading, 'Akıntının aktığı yön (pusula)')
        + sl('surge', 'Dalga itmesi', 0, 1, 0.05, w.surge) + sl('waves', 'Dalga boyu', 0, 2, 0.05, w.waves)
        + sec('Güneş (Türkiye · TSİ)')
        + `<div class="ed-sunrow"><label class="ed-field"><span>Tarih</span><input type="date" data-k="sunDate" value="${esc(sDate)}"></label><label class="ed-field"><span>Saat</span><input type="time" data-k="sunTime" value="${esc(sTime)}"></label></div>`
        + `<div class="ed-row4"><button class="ed-btn" data-act="sunPreset" data-t="09:00">Sabah</button><button class="ed-btn" data-act="sunPreset" data-t="13:00">Öğle</button><button class="ed-btn" data-act="sunPreset" data-t="16:30">İkindi</button><button class="ed-btn" data-act="sunPreset" data-t="18:30">Akşam</button></div>`
        + `<dl class="ed-stats"><dt>Konum</dt><dd>${esc(sol.place)}</dd><dt>Yükseklik</dt><dd>${w.sunElev}°${sol.night ? ' (gece → min 8°)' : ''}</dd><dt>Yön</dt><dd>${w.sunAz}° ${compass(w.sunAz)}</dd></dl>`
        + (sol.night ? note('Seçilen saatte güneş ufkun altında; su altı görünürlüğü için en düşük gün ışığı açısı (8°) kullanılıyor.') : '')
        + note('Su tipi ve görüş anında uygulanır; güneş, dalga ve parçacık değişiklikleri sahneyi bir saniye içinde yeniler.');
    } else if (tool === 'info') {
      const st = M.stats(map), v = M.validate(map);
      h += sec('Bölge') + chips('region', [...Object.entries(M.REGIONS), ['', 'Yok']], map.region || '')
        + note(map.official ? 'Resmî harita: haritalar listesinde ve oyundaki dalış noktası seçiminde bu bölgenin altında görünür.' : 'Çalışmalarım\'da durur; bölge, Resmî haritalara ekle denildiğinde hangi bölgeye gireceğini belirler.')
        + sec('Alan') + `<dl class="ed-stats"><dt>Boyut</dt><dd>${map.size} × ${map.size} m</dd></dl>`
        + `<button class="ed-wide" data-act="openCrop">Haritayı kırp / genişlet… <kbd>Y</kbd></button>`
        + sec('Bilgi') + `<label class="ed-field"><span>Tür</span><input data-k="kind" value="${esc(map.kind)}" maxlength="24" placeholder="Koy, banko, duvar…"></label>
        <label class="ed-field"><span>Açıklama</span><textarea data-k="description" rows="4" maxlength="400" placeholder="Dalış noktaları listesinde görünür">${esc(map.description)}</textarea></label>
        <p class="ed-note">Dosya: <code>maps/${esc(map.id)}.json</code></p>`
        + sec('Zemin görünümü') + `<div class="ed-lbl">Kaya tonu</div>` + chips('rockTone', Object.entries(M.ROCK_TONES).map(([k, l]) => [k, l.replace(/ \(.*\)/, ''), l]), map.terrain.rockTone)
        + sl('detail', 'Zemin ayrıntısı', 0, 2, 0.1, map.terrain.detail, 'Kum dalgacıkları ve kaya pürüzü')
        + sec('Canlılar') + sl('fish', 'Balık yoğunluğu', 0, 3, 0.1, map.life.fish) + toggle('turtle', 'Kaplumbağa', map.life.turtle) + toggle('farBoat', 'Uzakta demirli tekne (süs)', M.hasFarBoat(map))
        + sec('Özet') + `<dl class="ed-stats"><dt>Derinlik</dt><dd>${st.minDepth} – ${st.maxDepth} m</dd><dt>Ortalama</dt><dd>${st.meanDepth} m</dd><dt>Kaya</dt><dd>%${st.rockPct}</dd><dt>Posidonia</dt><dd>%${st.seagrassPct}</dd><dt>Nesne</dt><dd>${st.objectTotal}</dd></dl>`
        + (v.issues.length ? `<ul class="ed-issues">${v.issues.map((i) => `<li>${esc(i)}</li>`).join('')}</ul>` : note('Harita oynanabilir görünüyor.', 'ok'));
    } else if (tool === 'measure') {
      h += `<div id="edMeasure"></div>`;
    } else if (tool === 'ref') {
      if (!ref.data) {
        h += `<button class="ed-drop" data-act="refLoad">${ico(toolDef('ref').icon)}<b>Görüntü seç…</b><small>ya da görüntüyü pencereye sürükle bırak</small></button>`
          + note('Uydu görüntüsü, deniz haritası ya da izobat çizimi kullanabilirsin. Kuzey yukarıda olmalı. Görüntü haritaya kaydedilmez; bu tarayıcıda bu harita için hatırlanır.');
      } else {
        h += `<div class="ed-refname"><b>${esc(ref.name || 'Görüntü')}</b><span><button class="ed-btn" data-act="refLoad">Değiştir</button><button class="ed-btn danger" data-act="refClear">Kaldır</button></span></div>`
          + toggle('refOn', 'Görünür', ref.on) + sl('refOpacity', 'Saydamlık', 0.05, 1, 0.05, ref.opacity)
          + sec('Yerleşim') + sl('refSize', 'Genişlik', 10, 1000, 1, ref.size, 'Görüntünün gerçek dünyadaki genişliği (m)')
          + sl('refX', 'Doğu–batı', -map.size, map.size, 0.5, ref.x) + sl('refZ', 'Kuzey–güney', -map.size, map.size, 0.5, ref.z, '+ güneye')
          + sl('refRot', 'Dönüş', -180, 180, 0.5, ref.rot)
          + `<button class="ed-wide" data-act="refFit">Haritaya sığdır</button>`
          + note('Ölçeği oturtmak için görüntüde bilinen bir mesafeyi <b>Ölç</b> aracıyla karşılaştır. Üstten görünüm (T) ve Derinlik görünümü en net sonucu verir.');
      }
    }
    return h;
  }

  function renderPanel() {
    const p = $('#edPanel', root);
    root.querySelectorAll('[data-tool]').forEach((b) => b.classList.toggle('on', b.dataset.tool === tool));
    root.querySelectorAll('[data-view]').forEach((b) => b.classList.toggle('on', b.dataset.view === view));
    $('#edHint', root).textContent = hintFor(tool);
    const st = p.scrollTop;
    p.innerHTML = (isMobile ? mobilePanelHead() : '') + panelHtml();
    if (isMobile) { const t = ALL_TOOLS.find((x) => x.id === tool); $('#edToolTab', root).innerHTML = t ? ico(t.icon) : ''; }
    p.scrollTop = st;
    p.querySelectorAll('.ed-sl').forEach(bindSlider);
    p.querySelectorAll('input[data-k],textarea[data-k]').forEach((el) => el.addEventListener('change', () => applyValue(el.dataset.k, el.value)));
    if (tool === 'measure') renderMeasure();
  }

  // Oyun tarzı kaydırma çubuğu: çubuğun herhangi bir yerine bas-sürükle; Shift ile ince ayar; değere tıkla → yaz
  function bindSlider(el) {
    const k = el.dataset.k, min = +el.dataset.min, max = +el.dataset.max, step = +el.dataset.step;
    const fill = el.querySelector('i'), out = el.querySelector('b');
    const dec = (String(step).split('.')[1] || '').length;
    const snap = (v) => +clamp(Math.round((v - min) / step) * step + min, min, max).toFixed(dec);
    let cur = +el.getAttribute('aria-valuenow'), drag = null;
    const show = (v) => {
      fill.style.width = `${clamp((v - min) / (max - min), 0, 1) * 100}%`;
      out.textContent = (FMT[k] || String)(v); el.setAttribute('aria-valuenow', v);
    };
    const set = (v) => { v = snap(v); if (v === cur) return; cur = v; show(v); applyValue(k, v); };
    el.addEventListener('pointerdown', (e) => {
      if (e.button !== 0 || e.target === out || e.target.tagName === 'INPUT') return;
      e.preventDefault(); el.focus({ preventScroll: true });
      try { el.setPointerCapture(e.pointerId); } catch { /* yapay olay */ }
      const r = el.getBoundingClientRect();
      drag = { lastX: e.clientX, left: r.left, w: r.width, acc: cur };
      if (!e.shiftKey) { drag.acc = min + ((e.clientX - r.left) / r.width) * (max - min); set(drag.acc); }
      el.classList.add('drag');
    });
    el.addEventListener('pointermove', (e) => {
      if (!drag) return;
      if (e.shiftKey) drag.acc += ((e.clientX - drag.lastX) / drag.w) * (max - min) * 0.15;
      else drag.acc = min + ((e.clientX - drag.left) / drag.w) * (max - min);
      drag.lastX = e.clientX;
      set(drag.acc);
    });
    const end = () => { drag = null; el.classList.remove('drag'); };
    el.addEventListener('pointerup', end); el.addEventListener('pointercancel', end);
    el.addEventListener('keydown', (e) => {
      const m = e.shiftKey ? 10 : 1;
      const d = { ArrowLeft: -1, ArrowDown: -1, ArrowRight: 1, ArrowUp: 1 }[e.key];
      if (d) { e.preventDefault(); e.stopPropagation(); set(cur + d * step * m); }
      else if (e.key === 'Home') { e.preventDefault(); set(min); }
      else if (e.key === 'End') { e.preventDefault(); set(max); }
      else if (e.key === 'Enter') { e.preventDefault(); out.click(); }
    });
    out.addEventListener('click', () => {
      const inp = document.createElement('input');
      inp.type = 'number'; inp.min = min; inp.max = max; inp.step = step; inp.value = cur;
      out.replaceWith(inp); inp.focus(); inp.select();
      let done = false;
      const finish = (ok) => {
        if (done) return; done = true;
        if (ok && inp.value !== '' && Number.isFinite(+inp.value)) set(+inp.value);
        inp.replaceWith(out); show(cur); el.focus({ preventScroll: true });
      };
      inp.addEventListener('keydown', (e) => { e.stopPropagation(); if (e.key === 'Enter') finish(true); else if (e.key === 'Escape') finish(false); });
      inp.addEventListener('blur', () => finish(true));
    });
  }

  let waterTimer = 0;
  const REPANEL = new Set(['eraseAll', 'flatMode', 'rampMode', 'carveMode']);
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
    else if (k === 'startMode') {
      snapshot();
      if (v === 'shore' && !map.entry) {
        map.entry = M.cleanEntry({ x: map.boat.x, z: map.boat.z, heading: Math.round(((90 - map.boat.yaw * 180 / Math.PI) % 360 + 360) % 360) });
        toast('Kıyı girişi tekne yerine kondu; tıklayarak plajın önüne taşı');
      } else if (v === 'boat') map.entry = null;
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
    else if (k === 'fish') map.life.fish = v;
    else if (k === 'turtle') map.life.turtle = v;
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

  // ------------------------------------------------------------------ ölçüm
  function renderMeasure() {
    const box = $('#edMeasure', root);
    if (!box) return;
    if (!measure) {
      box.innerHTML = note('Haritada bir noktadan diğerine sürükle. Mesafe, pusula yönü, iki uçtaki derinlik, eğim ve zemin kesiti burada görünür.')
        + note('Gerçek bir bölgeyi kopyalarken referans görüntüdeki bilinen bir mesafeyi (iskele boyu, iki kaya arası) ölçerek ölçeği doğrula.');
      return;
    }
    box.innerHTML = `${sec('Ölçüm')}<dl class="ed-stats ed-mstats">
        <dt>Mesafe</dt><dd data-m="dist"></dd><dt>Yön</dt><dd data-m="brg"></dd>
        <dt>Başlangıç</dt><dd data-m="d0"></dd><dt>Bitiş</dt><dd data-m="d1"></dd>
        <dt>Fark</dt><dd data-m="dd"></dd><dt>Ortalama eğim</dt><dd data-m="avg"></dd><dt>En dik</dt><dd data-m="max"></dd><dt>En derin</dt><dd data-m="deep"></dd>
      </dl>${sec('Zemin kesiti')}<canvas class="ed-prof" id="edProf"></canvas>
      <button class="ed-wide" data-act="measureClear">Ölçümü temizle</button>`;
    paintMeasure();
  }
  function measureInfo() {
    const { a, b } = measure;
    const dx = b.x - a.x, dz = b.z - a.z, dist = Math.hypot(dx, dz);
    const brg = ((Math.atan2(dx, -dz) * 180 / Math.PI) % 360 + 360) % 360;
    const prof = M.profile(map, a.x, a.z, b.x, b.z, 96);
    let maxS = 0, deep = -Infinity;
    for (let k = 1; k < prof.length; k++) {
      const ds = prof[k].s - prof[k - 1].s;
      if (ds > 0) maxS = Math.max(maxS, Math.atan(Math.abs(prof[k].depth - prof[k - 1].depth) / ds) * 180 / Math.PI);
    }
    for (const p of prof) deep = Math.max(deep, p.depth);
    const d0 = prof[0].depth, d1 = prof[prof.length - 1].depth;
    return { dist, brg, prof, d0, d1, avg: dist > 0.01 ? Math.atan(Math.abs(d1 - d0) / dist) * 180 / Math.PI : 0, maxS, deep };
  }
  function paintMeasure() {
    const box = $('#edMeasure', root);
    if (!box || !measure) return;
    const I = measureInfo();
    const put = (k, v) => { const e = box.querySelector(`[data-m="${k}"]`); if (e) e.textContent = v; };
    put('dist', `${I.dist.toFixed(1)} m`); put('brg', `${I.brg.toFixed(0)}° ${compass(I.brg)}`);
    put('d0', `${I.d0.toFixed(1)} m`); put('d1', `${I.d1.toFixed(1)} m`);
    put('dd', `${I.d1 - I.d0 >= 0 ? '+' : ''}${(I.d1 - I.d0).toFixed(1)} m`);
    put('avg', `${I.avg.toFixed(0)}°`); put('max', `${I.maxS.toFixed(0)}°`); put('deep', `${I.deep.toFixed(1)} m`);
    const cv = $('#edProf', root);
    if (!cv) return;
    const dpr = Math.min(2, window.devicePixelRatio || 1), W = cv.clientWidth, H = cv.clientHeight;
    if (cv.width !== Math.round(W * dpr)) { cv.width = Math.round(W * dpr); cv.height = Math.round(H * dpr); }
    const g = cv.getContext('2d');
    g.setTransform(dpr, 0, 0, dpr, 0, 0);
    g.clearRect(0, 0, W, H);
    const ds = I.prof.map((p) => p.depth);
    let lo = Math.min(0, ...ds), hi = Math.max(...ds);
    const pad = Math.max(1, (hi - lo) * 0.12); lo -= pad * 0.4; hi += pad;
    const L = Math.max(0.01, I.dist), mx = 34, my = 8;
    const X = (s) => mx + (s / L) * (W - mx - 8), Y = (d) => my + ((d - lo) / (hi - lo)) * (H - my - 18);
    const sea = g.createLinearGradient(0, Y(0), 0, H);
    sea.addColorStop(0, 'rgba(70,200,215,.28)'); sea.addColorStop(1, 'rgba(10,40,80,.5)');
    g.fillStyle = sea; g.fillRect(mx, Y(Math.max(0, lo)), W - mx - 8, H - 18 - Y(Math.max(0, lo)));
    // derinlik ızgarası
    const span = hi - lo, stp = span > 40 ? 10 : span > 16 ? 5 : span > 6 ? 2 : 1;
    g.font = '600 10px "Barlow Condensed", sans-serif'; g.fillStyle = 'rgba(200,225,232,.7)'; g.textAlign = 'right'; g.textBaseline = 'middle';
    for (let d = Math.ceil(lo / stp) * stp; d <= hi; d += stp) {
      g.strokeStyle = d === 0 ? 'rgba(255,255,255,.45)' : 'rgba(255,255,255,.08)';
      g.beginPath(); g.moveTo(mx, Y(d)); g.lineTo(W - 8, Y(d)); g.stroke();
      g.fillText(`${d} m`, mx - 4, Y(d));
    }
    // zemin
    g.beginPath(); g.moveTo(X(0), H - 18);
    for (const p of I.prof) g.lineTo(X(p.s), Y(p.depth));
    g.lineTo(X(L), H - 18); g.closePath();
    g.fillStyle = 'rgba(214,196,150,.85)'; g.fill();
    g.beginPath(); I.prof.forEach((p, k) => (k ? g.lineTo(X(p.s), Y(p.depth)) : g.moveTo(X(p.s), Y(p.depth))));
    g.strokeStyle = '#ffd34d'; g.lineWidth = 1.5; g.stroke();
    g.textAlign = 'center'; g.textBaseline = 'alphabetic'; g.fillStyle = 'rgba(200,225,232,.75)';
    g.fillText('0', X(0), H - 4); g.fillText(`${(L / 2).toFixed(0)} m`, X(L / 2), H - 4); g.fillText(`${L.toFixed(0)} m`, X(L) - 8, H - 4);
  }

  // ------------------------------------------------------------------ referans görüntü
  function attachRef() {
    refMesh?.removeFromParent(); refMesh = null;
    if (!ref.data || !world) return;
    refMesh = new THREE.Mesh(world.edit.terrain.geometry, refMat);
    refMesh.renderOrder = 5; refMesh.frustumCulled = false;
    world.edit.terrain.add(refMesh);
    updateRef();
  }
  function updateRef() {
    const u = refMat.uniforms;
    u.uOp.value = ref.opacity; u.uC.value.set(ref.x, ref.z); u.uS.value.set(ref.size, ref.size * ref.aspect); u.uR.value = ref.rot * Math.PI / 180;
    if (refMesh) refMesh.visible = ref.on;
  }
  function setRefImage(dataUrl, name, keep = null) {
    return new Promise((res, rej) => {
      const img = new Image();
      img.onload = () => {
        u_tex(img);
        ref.data = dataUrl; ref.name = name; ref.aspect = img.naturalHeight / img.naturalWidth;
        Object.assign(ref, keep || { opacity: 0.6, size: map.size, x: 0, z: 0, rot: 0, on: true });
        attachRef(); res();
      };
      img.onerror = () => rej(new Error('Görüntü okunamadı'));
      img.src = dataUrl;
    });
  }
  function u_tex(img) {
    refMat.uniforms.uTex.value?.dispose();
    const tex = new THREE.Texture(img);
    tex.colorSpace = THREE.SRGBColorSpace; tex.anisotropy = 4; tex.needsUpdate = true;
    refMat.uniforms.uTex.value = tex;
  }
  async function loadRefFile(f) {
    try {
      const bmp = await createImageBitmap(f);
      const s = Math.min(1, 2048 / Math.max(bmp.width, bmp.height));
      const cv = document.createElement('canvas');
      cv.width = Math.round(bmp.width * s); cv.height = Math.round(bmp.height * s);
      cv.getContext('2d').drawImage(bmp, 0, 0, cv.width, cv.height);
      await setRefImage(cv.toDataURL('image/jpeg', 0.86), f.name);
      persistRef(true);
      tool = 'ref'; savePrefs(); renderPanel();
      toast('Referans görüntü yüklendi — üstten görünüme geçmek için T');
    } catch (err) { toast('Görüntü okunamadı: ' + err.message, 'bad'); }
  }
  function persistRef(withImage) {
    if (!map) return;
    try {
      if (!ref.data) { localStorage.removeItem(REF_KEY(map.id)); return; }
      const prev = withImage ? null : JSON.parse(localStorage.getItem(REF_KEY(map.id)) || 'null');
      const { data, ...rest } = ref;
      localStorage.setItem(REF_KEY(map.id), JSON.stringify({ ...rest, data: withImage || !prev ? data : prev.data }));
    } catch { if (withImage) toast('Görüntü bu oturumda kalacak (tarayıcı belleği yetersiz)'); }
  }
  function clearRef() {
    ref.data = null; ref.name = '';
    refMesh?.removeFromParent(); refMesh = null;
    refMat.uniforms.uTex.value?.dispose(); refMat.uniforms.uTex.value = null;
  }
  async function restoreRef() {
    clearRef();
    try {
      const s = JSON.parse(localStorage.getItem(REF_KEY(map.id)) || 'null');
      if (s?.data) { const { data, name, ...keep } = s; await setRefImage(data, name, keep); }
    } catch { /* yok say */ }
    if (tool === 'ref') renderPanel();
  }

  // ------------------------------------------------------------------ sahne
  function rebuild() {
    engine.registerMap(map);
    for (const l of HELPERS) l.removeFromParent();
    marker.removeFromParent(); entryMark.removeFromParent();
    refMesh?.removeFromParent(); refMesh = null;
    world = engine.buildScene('map:' + map.id);
    engine.scene.add(...HELPERS, marker, entryMark);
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
  const fwd = new THREE.Vector3(), right = new THREE.Vector3();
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
    const p = hit && mouseIn ? hit : (() => { const t = controls.target; return new THREE.Vector3(t.x, world.heightAt(t.x, t.z), t.z); })();
    if (world.heightAt(p.x, p.z) > -1.2) return toast('Burası su altı bakışı için fazla sığ', 'bad');
    camera.getWorldDirection(fwd);
    diverPrev = { pos: camera.position.clone(), target: controls.target.clone(), view, fly };
    if (!fly) enterFly();
    const g = world.heightAt(p.x, p.z);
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
    $('#edMiniBtn', root).classList.toggle('on', brush.mini);
    $('#edMini', root).classList.toggle('hidden', !brush.mini);
    const hud = $('#edFlyHud', root);
    hud.classList.toggle('hidden', !fly || isMobile);
    root.classList.toggle('ed-flying', fly);
    root.classList.toggle('ed-mini-off', !brush.mini);
    if (!fly && joy.fast) { joy.fast = false; $('.ed-joy-fast', root)?.classList.remove('on'); }
    $('#edJoy', root).classList.toggle('hidden', !fly);
    hud.innerHTML = diverPrev ? '<b>Su altı bakışı</b> WASD yüz · Q/E alçal/yüksel · sağ tık bak · Shift hızlı · <kbd>H</kbd> çık'
      : '<b>Uçuş</b> WASD ilerle · Q/E alçal/yüksel · sağ tık bak · tekerlek ileri/geri · Shift hızlı · <kbd>G</kbd> çık';
  }
  function flyStep(dt) {
    const c = camera.position, H = world.heightAt;
    const ground = H(c.x, c.z), alt = c.y - ground;
    let sp = diverPrev ? 2.2 : clamp(Math.max(alt, 2) * 0.9, 4, 90);
    if (held.has('ShiftLeft') || held.has('ShiftRight') || joy.fast) sp *= 3;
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
    let g = world.heightAt(c.x, c.z);
    for (let k = 0; k < 6; k++) { const a = (k / 6) * Math.PI * 2; g = Math.max(g, world.heightAt(c.x + Math.cos(a) * 0.8, c.z + Math.sin(a) * 0.8)); }
    c.y = clamp(c.y, g + (diverPrev ? 0.5 : 0.8), diverPrev ? -0.4 : 900);
  }

  // Mini harita & kontur ayarları
  const CONTOUR_PRESETS = [1, 2, 3, 5, 10];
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
    const r = $('#edMiniOv', root).getBoundingClientRect();
    const x = ((e.clientX - r.left) / r.width - 0.5) * map.size, z = ((e.clientY - r.top) / r.height - 0.5) * map.size;
    if (fly) {
      const c = camera.position, alt = c.y - world.heightAt(c.x, c.z);
      c.x = x; c.z = z; c.y = world.heightAt(x, z) + alt; flyClamp();
    } else {
      const t = controls.target, dx = x - t.x, dz = z - t.z;
      t.x += dx; t.z += dz; camera.position.x += dx; camera.position.z += dz;
      const ny = world.heightAt(t.x, t.z), dy = ny - t.y; t.y += dy; camera.position.y += dy;
      controls.update();
    }
  }

  // ------------------------------------------------------------------ fare
  function pick() {
    if (!world || !map) return null;
    raycaster.setFromCamera(mouse, camera);
    const o = raycaster.ray.origin, d = raycaster.ray.direction;
    const H = world.heightAt, lim = map.size / 2 + 60;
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
    for (let k = 0; k <= n; k++) { const x = ax + (bx - ax) * k / n, z = az + (bz - az) * k / n; pts.push([x, world.heightAt(x, z) + off, z]); }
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

  const drapePts = (pts, off = 0.25) => pts.map(([x, z]) => [x, world.heightAt(x, z) + off, z]);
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
    const cr = canvas.getBoundingClientRect(), br = box.getBoundingClientRect(), v = new THREE.Vector3();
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
    const cr = canvas.getBoundingClientRect(), br = box.getBoundingClientRect(), v = new THREE.Vector3();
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
    const yF = (x, z) => world.heightAt(x, z) + 0.3;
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
      entryMark.visible = false;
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
    const el = $('#edNorth', root);
    const t = controls.target;
    const a = t.clone().project(camera), b = t.clone().add(new THREE.Vector3(0, 0, -10)).project(camera);
    const dx = b.x - a.x, dy = -(b.y - a.y) * (canvas.clientHeight / canvas.clientWidth);
    if (Math.hypot(dx, dy) < 1e-5) return;
    const ang = Math.atan2(dx, -dy);
    if (Math.abs(ang - (updateNorth.last ?? 99)) > 0.002) { el.style.setProperty('--rot', `${ang}rad`); updateNorth.last = ang; }
  }

  const snapState = () => ({ size: map.size, res: map.res, nox: map.terrain?.noiseOx || 0, noz: map.terrain?.noiseOz || 0, h: map.heights.slice(), r: map.rock.slice(), g: map.seagrass.slice(), o: map.objects.map((o) => ({ ...o })), b: { ...map.boat }, e: map.entry ? { ...map.entry } : null, rt: map.route ? structuredClone(map.route) : null, refX: ref.x, refZ: ref.z });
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
      map.heights = s.h.slice(); map.rock = s.r.slice(); map.seagrass = s.g.slice();
      map.terrain.noiseOx = s.nox || 0; map.terrain.noiseOz = s.noz || 0;
      if (ref.data && Number.isFinite(s.refX)) { ref.x = s.refX; ref.z = s.refZ; persistRef(false); }
    } else {
      map.heights.set(s.h); map.rock.set(s.r); map.seagrass.set(s.g);
    }
    map.objects = s.o.map((o) => ({ ...o })); map.boat = { ...s.b }; map.entry = s.e ? { ...s.e } : null;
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
    const W = window.innerWidth, H = window.innerHeight;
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
    const r = canvas.getBoundingClientRect();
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
  function insertWaypoint({ x, z }, index) {
    if (map.route?.pts.length >= M.MAX_ROUTE_POINTS) return toast(`Rota en fazla ${M.MAX_ROUTE_POINTS} nokta alır.`);
    snapshot();
    if (!map.route) map.route = { pts: [map.entry ? { x: map.entry.x, z: map.entry.z, n: 'Giriş' } : { x: map.boat.x, z: map.boat.z, n: 'Tekne' }], loop: false };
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
    else if (act === 'routeBoat') { const b = map.entry || map.boat; R.pts[0] = { ...R.pts[0], x: b.x, z: b.z, n: R.pts[0].n || (map.entry ? 'Giriş' : 'Tekne') }; }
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
      selDrag = { sx: hit ? hit.x : o.x, sz: hit ? hit.z : o.z, orig: new Map([...sel].map((q) => [q, [q.x, q.z]])), moved: false };
      renderPanel();
      return;
    }
    if (!e.shiftKey) sel.clear();
    boxSel = { x0: e.clientX, y0: e.clientY, x1: e.clientX, y1: e.clientY };
    renderPanel();
  }
  function dragSelection() {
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
    const r = canvas.getBoundingClientRect(), v = new THREE.Vector3();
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
    const r = canvas.getBoundingClientRect();
    mouse.set(((e.clientX - r.left) / r.width) * 2 - 1, -((e.clientY - r.top) / r.height) * 2 + 1);
    mouseClient.x = e.clientX; mouseClient.y = e.clientY;
    mouseIn = true;
    if (boxSel) {
      boxSel.x1 = e.clientX; boxSel.y1 = e.clientY;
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

  // ------------------------------------------------------------------ mobil kabuk
  // Telefon/tablette araç şeridi ve ayar paneli harita üstüne kayan çekmecelerdir (varsayılan kapalı);
  // haritaya dokununca kapanır. Tablette panel sabitlenebilir. Seyrek kullanılanlar ⋯ menüsünde.
  const PIN_KEY = 'derinlik.panelPin';
  function setupMobile() {
    root.classList.add('ed-mobile');
    setupTouchUi();
    // Dosya, Katmanlar, Kontur ve Geçmiş açılır pencereleri ⋯ menüsünün altına taşınır: aynı pencereler oradan açılır
    const more = $('#edMoreWrap', root);
    for (const id of ['edMenu', 'edLayers', 'edContourPop', 'edHist']) more.appendChild($('#' + id, root));
    let pinned = false;
    try { pinned = !isPhone() && localStorage.getItem(PIN_KEY) === '1'; } catch { /* yok */ }
    root.classList.toggle('ed-panel-pin', pinned);
    try { root.classList.toggle('ed-bar-hidden', localStorage.getItem(BAR_KEY) === '1'); } catch { /* yok */ }
    // Haritaya ilk dokunuş açık çekmeceyi kapatır; araç o dokunuşla çalışmaz
    canvas.addEventListener('pointerdown', (e) => {
      if (!root.classList.contains('ed-tools-open') && !(root.classList.contains('ed-panel-open') && !root.classList.contains('ed-panel-pin'))) return;
      closeDrawers(); e.stopImmediatePropagation(); e.preventDefault();
    }, true);
  }
  // Üst çubuk gizlenebilir (harita tam ekran); üstte ortadaki küçük tutamaç geri getirir. Tercih cihazda saklanır.
  const BAR_KEY = 'derinlik.barHidden';
  function setBarHidden(on) {
    closeMenu();
    root.classList.toggle('ed-bar-hidden', on);
    try { localStorage.setItem(BAR_KEY, on ? '1' : '0'); } catch { /* yok */ }
  }
  function closeDrawers() { root?.classList.remove('ed-tools-open', 'ed-panel-open'); }
  function toggleDrawer(which) {
    if (which === 'panel' && root.classList.contains('ed-panel-pin')) return togglePanelPin();   // sabit panel: kapat = sabitlemeyi bırak
    const cls = which === 'tools' ? 'ed-tools-open' : 'ed-panel-open';
    const open = !root.classList.contains(cls);
    closeMenu();
    if (isPhone() || which === 'tools') root.classList.remove('ed-tools-open', ...(root.classList.contains('ed-panel-pin') ? [] : ['ed-panel-open']));
    root.classList.toggle(cls, open);
  }
  function togglePanelPin() {
    const on = !root.classList.contains('ed-panel-pin');
    root.classList.toggle('ed-panel-pin', on);
    root.classList.toggle('ed-panel-open', on);
    try { localStorage.setItem(PIN_KEY, on ? '1' : '0'); } catch { /* yok */ }
    renderPanel();
  }
  function mobilePanelHead() {
    return '<div class="ed-pbtns">'
      + (isPhone() ? '' : `<button class="ed-ico${root.classList.contains('ed-panel-pin') ? ' on' : ''}" data-act="panelPin" title="Paneli sabitle: harita yanında açık kalsın" aria-label="Paneli sabitle">${ico(ICON.pinPanel)}</button>`)
      + `<button class="ed-ico" data-act="drawerPanel" title="Paneli kapat" aria-label="Paneli kapat">${ico(ICON.close)}</button></div>`;
  }

  // ------------------------------------------------------------------ dokunma
  // El aracında 1 parmak haritayı kaydırır; her zaman 2 parmak kaydırır + sıkıştırınca yakınlaşır + çevirince döner;
  // iki parmağı birlikte dikey kaydırmak her araçta eğimdir (sağdaki Eğim çubuğu da aynı işi yapar).
  // Araçta 1 parmak aracı kullanır: dokunuş kısa bir beklemeden sonra araca iletilir, bu sürede ikinci parmak
  // gelirse kamera jestine döner (yanlışlıkla boya/yerleştirme olmaz). Düzle, iğne ve rotada uzun basma = Alt+tık.
  // Uçuş / su altı bakışında 1 parmak etrafa bakar, 2 parmak ileri-geri; yüzme joystick'le.
  const ALT_TOOLS = ['flatten', 'pin', 'route'];
  const tp = new Map();               // pointerId → { id, x, y, x0, y0 }
  let tg = null;                      // etkin jest: pend | tool | pan | look | two | idle
  const joy = { x: 0, y: 0, fast: false };
  const grabPlane = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0);
  const tv = new THREE.Vector3(), tOff = new THREE.Vector3(), tNdc = new THREE.Vector2(), tSph = new THREE.Spherical(), UP = new THREE.Vector3(0, 1, 0);
  // Kamera bir hareket içinde birkaç kez değişir: ışın atmadan önce yönü ve matrisi güncel olmalı
  function syncCam() { if (!fly) camera.lookAt(controls.target); camera.updateMatrixWorld(); }
  function groundAt(x, y, planeY) {
    syncCam();
    const r = canvas.getBoundingClientRect();
    tNdc.set(((x - r.left) / r.width) * 2 - 1, -((y - r.top) / r.height) * 2 + 1);
    raycaster.setFromCamera(tNdc, camera);
    grabPlane.constant = -planeY;
    const p = raycaster.ray.intersectPlane(grabPlane, new THREE.Vector3());
    // Ufka çok yakın noktalar küçük bir parmak hareketini yüzlerce metreye çevirir: yok say
    const far = Math.max(300, camera.position.distanceTo(controls.target) * 6);
    return p && p.distanceTo(camera.position) < far ? p : null;
  }
  // Ekrandaki (x, y) noktasının altına `g` zemin noktası gelecek şekilde kamera ve hedef kayar
  function grabTo(g, x, y) {
    const p = groundAt(x, y, g.y);
    if (!p) return;
    tv.subVectors(g, p); tv.y = 0;
    const lim = map.size / 2 + 150, t = controls.target;
    tv.x = clamp(t.x + tv.x, -lim, lim) - t.x; tv.z = clamp(t.z + tv.z, -lim, lim) - t.z;   // harita dışına kaçma
    camera.position.add(tv); t.add(tv);
    syncCam();
  }
  function tiltBy(dphi) {
    tOff.subVectors(camera.position, controls.target);
    tSph.setFromVector3(tOff);
    tSph.phi = clamp(tSph.phi + dphi, 0.02, controls.maxPolarAngle);
    tOff.setFromSpherical(tSph);
    camera.position.copy(controls.target).add(tOff);
    syncCam();
  }
  function mapGesture(prev, cur, d) {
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
    return { clientX: t.x, clientY: t.y, button: 0, pointerId: t.id, pointerType: 'touch', altKey: false, ctrlKey: false, metaKey: false,
      shiftKey: tool === 'select' && brush.multiSel, target: canvas, preventDefault() {}, stopPropagation() {}, ...extra };
  }
  function startTool(t, alt = false) {
    clearTimeout(tg?.timer);
    tg = { kind: 'tool', id: t.id };
    onPointerDown(fakeEvt(t, { altKey: alt }));
    if (alt) navigator.vibrate?.(12);
  }
  function onTouchDown(e) {
    if (e.pointerType !== 'touch' || !active || !map) return;
    e.stopImmediatePropagation(); e.preventDefault();
    try { canvas.setPointerCapture(e.pointerId); } catch { /* yapay olay */ }
    const t = { id: e.pointerId, x: e.clientX, y: e.clientY, x0: e.clientX, y0: e.clientY };
    tp.set(e.pointerId, t);
    closeMenu();
    if (askCb) finishAsk(true);
    if (tp.size === 1) {
      if (fly) { tg = { kind: 'look' }; return; }
      if (tool === 'pan') { tg = { kind: 'pan', g: groundAt(t.x, t.y, controls.target.y) }; return; }
      onPointerMove(fakeEvt(t));
      const alt = ALT_TOOLS.includes(tool);
      tg = { kind: 'pend', timer: setTimeout(() => { if (tg?.kind === 'pend') startTool({ ...t, x: t.x0, y: t.y0 }, alt); }, alt ? 450 : 110) };
      return;
    }
    if (tp.size === 2) {
      if (tg?.kind === 'pend') clearTimeout(tg.timer);
      if (tg?.kind === 'tool') onPointerUp({ button: 0 });   // araç bırakılır, kamera jestine geçilir
      const [a, b] = [...tp.values()];
      tg = { kind: 'two', a0: { ...a }, b0: { ...b }, prev: pairFrame(a, b), mode: null };
    }
  }
  function onTouchMove(e) {
    if (e.pointerType !== 'touch') return;
    const t = tp.get(e.pointerId);
    if (!t || !tg) return;
    const dx = e.clientX - t.x, dy = e.clientY - t.y;
    t.x = e.clientX; t.y = e.clientY;
    if (tg.kind === 'tool') return;            // editörün kendi pointermove'u işler
    e.stopImmediatePropagation();
    if (tg.kind === 'pend') {
      if (Math.hypot(t.x - t.x0, t.y - t.y0) > 8) { startTool({ ...t, x: t.x0, y: t.y0 }); onPointerMove(fakeEvt(t)); }
      return;
    }
    if (tg.kind === 'look') { flyYaw -= dx * 0.005; flyPitch = clamp(flyPitch - dy * 0.005, -1.52, 1.52); return; }   // bakış parmağın gittiği yöne döner
    if (tg.kind === 'pan') { if (tg.g) grabTo(tg.g, t.x, t.y); else tg.g = groundAt(t.x, t.y, controls.target.y); return; }
    if (tg.kind !== 'two' || tp.size < 2) return;
    const [a, b] = [...tp.values()];
    if (!fly && !tg.mode && !(tg.mode = classifyPair(tg.a0, tg.b0, a, b))) return;   // tür belli olana kadar hareket birikir
    const cur = pairFrame(a, b), prev = tg.prev, d = pairDelta(prev, cur);
    tg.prev = cur;
    if (fly) {
      const c = camera.position, alt = Math.max(1, c.y - world.heightAt(c.x, c.z));
      camera.getWorldDirection(fwd);
      c.addScaledVector(fwd, (d.scale - 1) * (diverPrev ? 8 : clamp(alt, 2, 200) * 2));
      flyClamp();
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
      if (e.type === 'pointerup') startTool({ ...t, x: t.x0, y: t.y0 });   // kısa dokunuş = tık; bırakmayı editörün pointerup'ı yapar
    } else if (tg?.kind === 'tool' && e.type === 'pointercancel') onPointerUp({ button: 0 });
    if (!tp.size) { tg = null; return; }
    if (tg?.kind === 'two') {
      const r = [...tp.values()][0];
      tg = fly ? { kind: 'look' } : tool === 'pan' ? { kind: 'pan', g: groundAt(r.x, r.y, controls.target.y) } : { kind: 'idle' };
    }
  }
  function setupTouch() {
    canvas.addEventListener('pointerdown', onTouchDown, true);
    canvas.addEventListener('pointermove', onTouchMove, true);
    canvas.addEventListener('pointerup', onTouchUp, true);
    canvas.addEventListener('pointercancel', onTouchUp, true);
  }
  // Joystick (uçuş / su altı), yüksel-alçal düğmeleri ve eğim çubuğu
  function setupTouchUi() {
    const cap = (el, e) => { try { el.setPointerCapture(e.pointerId); } catch { /* yapay olay */ } };
    const pad = $('#edJoyPad', root), knob = pad.firstElementChild;
    let jid = null;
    const setJoy = (e) => {
      const r = pad.getBoundingClientRect(), R = r.width / 2;
      let x = (e.clientX - r.left - R) / R, y = (e.clientY - r.top - R) / R;
      const m = Math.hypot(x, y); if (m > 1) { x /= m; y /= m; }
      joy.x = x; joy.y = y;
      knob.style.transform = `translate(${x * R * 0.55}px, ${y * R * 0.55}px)`;
    };
    const endJoy = () => { jid = null; joy.x = joy.y = 0; knob.style.transform = ''; };
    pad.addEventListener('pointerdown', (e) => { e.preventDefault(); jid = e.pointerId; cap(pad, e); setJoy(e); });
    pad.addEventListener('pointermove', (e) => { if (e.pointerId === jid) setJoy(e); });
    for (const ev of ['pointerup', 'pointercancel']) pad.addEventListener(ev, (e) => { if (e.pointerId === jid) endJoy(); });
    root.querySelectorAll('[data-hold]').forEach((b) => {
      const k = b.dataset.hold, off = () => held.delete(k);
      b.addEventListener('pointerdown', (e) => { e.preventDefault(); held.add(k); cap(b, e); });
      for (const ev of ['pointerup', 'pointercancel', 'lostpointercapture']) b.addEventListener(ev, off);
    });
    const tilt = $('#edTilt', root);
    let ty = null;
    tilt.addEventListener('pointerdown', (e) => { e.preventDefault(); ty = e.clientY; cap(tilt, e); tilt.classList.add('on'); });
    tilt.addEventListener('pointermove', (e) => { if (ty === null || fly || !controls) return; tiltBy((ty - e.clientY) * 0.008); ty = e.clientY; });
    for (const ev of ['pointerup', 'pointercancel']) tilt.addEventListener(ev, () => { ty = null; tilt.classList.remove('on'); });
  }
  // Enter / ⌫ / Esc karşılıkları: bekleyen çizgi ya da derinlik işaretleri varken altta Uygula · İptal
  function pendingEdit() { return !!map && ((draft && LINE_TOOLS.includes(tool)) || (anchors.length > 0 && ANCHOR_TOOLS.includes(tool))); }
  function mobileEdit(act) {
    if (act === 'mApply') { if (draft && LINE_TOOLS.includes(tool)) finishDraft(); else if (anchors.length && ANCHOR_TOOLS.includes(tool)) applyAnchors(); }
    else if (act === 'mUndoPt') { if (draft) { draft.pts.pop(); if (!draft.pts.length) draft = null; } else anchors.pop(); }
    else if (act === 'mCancel') { if (!cancelDrag()) { anchors = []; toast('Bekleyen işaretler kaldırıldı'); } }
    renderPanel();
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
    if (b.dataset.cardmenu) { e.stopPropagation(); return cardMenu(b.dataset.cardmenu, b.getBoundingClientRect()); }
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
    const MAP_ACTS = new Set(['closeMap', 'publish', 'lockInfo', 'top', 'fly', 'diver', 'mini', 'frame', 'undo', 'redo', 'save', 'saveas', 'export', 'test', 'focusBoat']);
    if (!map && MAP_ACTS.has(act)) return;
    if (isMobile && act === 'test') return;   // mobilde simülasyona yalnız ana ekrandan girilir
    switch (act) {
      case 'menu': if (isMobile) enterFullscreen(); return engine.exitToMenu();
      case 'drawerTools': return toggleDrawer('tools');
      case 'drawerPanel': return toggleDrawer('panel');
      case 'panelPin': return togglePanelPin();
      case 'guide': return showOnboarding(true);
      case 'barHide': case 'barShow': return setBarHidden(act === 'barHide');
      case 'flyFast': { joy.fast = !joy.fast; const fb = $('.ed-joy-fast', root); fb.classList.toggle('on', joy.fast); fb.setAttribute('aria-pressed', joy.fast); return; }
      case 'flyExit': return diverPrev ? exitDiver() : exitFly();
      case 'mApply': case 'mUndoPt': case 'mCancel': return mobileEdit(act);
      case 'palette': return openPalette();
      case 'draftRestore': return restoreDraft();
      case 'draftDrop': clearDraft(); return renderWelcome();
      case 'keys': return shortcutsDialog();
      case 'closeMap': return confirmLeave(closeMap);
      case 'publish': return publishDialog();
      case 'lockInfo': return lockInfo();
      case 'top': return topView();
      case 'fly': return toggleFly();
      case 'diver': return diverPrev ? exitDiver() : enterDiver();
      case 'mini': brush.mini = !brush.mini; savePrefs(); updateNavUi(); return miniDirty(true);
      case 'frame': return frameCamera();
      case 'undo': return doUndo(false);
      case 'redo': return doUndo(true);
      case 'save': return save();
      case 'new': return confirmLeave(newDialog);
      case 'open': return confirmLeave(openDialog);
      case 'saveas': return saveAsDialog();
      case 'export': return exportMap();
      case 'import': return $('#edFile', root).click();
      case 'focusBoat': return map.entry ? focusOn(map.entry.x, map.entry.z, 35) : focusOn(map.boat.x, map.boat.z, 45);
      case 'measureClear': measure = null; return renderMeasure();
      case 'anEdit': { const r = b.getBoundingClientRect(); return editAnchor(+b.dataset.i, { x: r.left - 250, y: r.top + 10 }); }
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

  async function openById(id) {
    const go = async () => {
      try { const m = await engine.loadMap(id); $('#edModal', root).classList.add('hidden'); load(m, true); } catch (err) { toast(err.message, 'bad'); }
    };
    return map && map.id !== id ? confirmLeave(go) : map ? undefined : go();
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
  const LAYERS = [['objects', 'Nesneler', 'Kayalar, mercanlar, yapılar'], ['grass', 'Posidonia', 'Çayır halısı ve tutamları'], ['life', 'Balıklar', 'Sürüler ve kaplumbağa'], ['surface', 'Su yüzeyi', 'Dalgalı yüzey'], ['route', 'Dalış rotası', 'Rota çizgisi ve noktaları'], ['contours', 'Derinlik rakamları', 'Kontur çizgileri üstünde metre etiketleri']];
  function renderLayers() {
    const row = (k, l, d, on) => `<button class="ed-lyr${on ? '' : ' off'}" data-layer="${k}" role="menuitemcheckbox" aria-checked="${on}">${ico(on ? ICON.eye : ICON.eyeOff)}<span><b>${l}</b><small>${d}</small></span></button>`;
    $('#edLayers', root).innerHTML = `<div class="ed-msep first">Katmanlar <small>yalnız editörde</small></div>`
      + LAYERS.map(([k, l, d]) => row(k, l, d, layers[k])).join('')
      + (ref.data ? row('ref', 'Referans görüntü', esc(ref.name || 'Uydu / çizim'), ref.on) : '');
  }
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
  function renderHistory() {
    const n = undo.length, items = [];
    for (let k = n + redo.length; k >= 1; k--) {
      const label = k <= n ? undo[k - 1].label : redo[redo.length - (k - n)].label;
      items.push(`<button class="ed-hi${k === n ? ' cur' : ''}${k > n ? ' fut' : ''}" data-hist="${k}"><i></i>${esc(label || 'Düzenleme')}</button>`);
    }
    items.push(`<button class="ed-hi base${n === 0 ? ' cur' : ''}" data-hist="0"><i></i>${undo.length >= 40 ? 'Saklanan en eski hâl' : 'Açılış'}</button>`);
    $('#edHist', root).innerHTML = `<div class="ed-msep first">Geçmiş <small>${n} adım${redo.length ? ` · ${redo.length} ileri` : ''}</small></div><div class="ed-hlist">${items.join('')}</div>`;
  }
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

  // ------------------------------------------------------------------ taslak kurtarma
  function writeDraft() {
    if (!map || !dirty) return;
    try { localStorage.setItem(DRAFT_KEY, JSON.stringify({ at: Date.now(), onDisk, data: M.encode(map) })); } catch { /* kota dolu */ }
  }
  function readDraft() { try { const d = JSON.parse(localStorage.getItem(DRAFT_KEY) || 'null'); return d?.data?.format === M.FORMAT ? d : null; } catch { return null; } }
  function clearDraft() { try { localStorage.removeItem(DRAFT_KEY); } catch { /* yok say */ } }
  function restoreDraft() {
    const d = readDraft();
    if (!d) return renderWelcome();
    try {
      const m = M.decode(d.data);
      load(m, !!d.onDisk); dirty = true; setMeta();
      toast(`${m.name} taslağı geri yüklendi — saklamak için Kaydet`, 'good');
    } catch (err) { toast('Taslak okunamadı: ' + err.message, 'bad'); clearDraft(); renderWelcome(); }
  }

  // ------------------------------------------------------------------ komut paleti
  let palItems = [], palSel = 0;
  const trLow = (t) => String(t).toLocaleLowerCase('tr');
  function commands() {
    const c = [], add = (g, l, run, k = '') => c.push({ g, l, run, k });
    if (map) {
      add('Dosya', 'Kaydet', () => save(), `${MOD}S`);
      add('Dosya', 'Kopyasını kaydet…', saveAsDialog);
      if (!map.official && !engine.staticHosting) add('Dosya', 'Resmî haritalara ekle…', publishDialog);
      add('Dosya', 'Bilgisayara indir (.json)', exportMap);
      add('Dosya', 'Haritayı kapat', () => confirmLeave(closeMap));
      if (!isMobile) add('Dalış', 'Dalışı dene', () => doAct('test'));
      for (const t of ALL_TOOLS) add('Araç', t.label, () => setTool(t.id), t.key);
      for (const [v, l] of [['depth', 'Derinlik'], ['clear', 'Net'], ['natural', 'Doğal']]) add('Görünüm', l, () => { view = v; applyView(); });
      for (const s of CONTOUR_PRESETS) add('Kontur', `Kontur aralığı: ${s} m`, () => { view = 'depth'; setContourStep(s); applyView(); });
      add('Kamera', 'Üstten bak', topView, 'T'); add('Kamera', 'Haritayı ortala', () => frameCamera(), 'F');
      add('Kamera', 'Uçuş modu', toggleFly, 'G'); add('Kamera', 'Su altı bakışı', () => (diverPrev ? exitDiver() : enterDiver()), 'H');
      add('Kamera', 'Mini harita aç/kapat', () => doAct('mini'), 'N');
      add('Görünüm', 'Performans sayacı aç/kapat', () => toast(engine.togglePerf() ? 'Performans sayacı açık' : 'Performans sayacı kapalı'));
      add('Düzen', 'Geri al', () => doUndo(false), `${MOD}Z`); add('Düzen', 'Yinele', () => doUndo(true), `${MOD}⇧Z`);
      for (const [k, l] of LAYERS) add('Katman', `${l}: ${layers[k] ? 'gizle' : 'göster'}`, () => toggleLayer(k));
    }
    add('Dosya', 'Yeni harita…', () => confirmLeave(newDialog));
    add('Dosya', 'Haritalar…', () => confirmLeave(openDialog));
    add('Dosya', 'Bilgisayardan yükle (.json)…', () => $('#edFile', root).click());
    if (!map) add('Dalış', 'Simülasyona git', () => doAct('menu'));
    add('Yardım', 'Klavye kısayolları', shortcutsDialog, '?');
    if (map) add('Yardım', 'Gezinme rehberi', () => showOnboarding(true));
    for (const m of mapList) if (m.id !== map?.id) add('Harita', m.name, () => openById(m.id), m.official ? M.regionLabel(m.region) : 'Çalışmalarım');
    return c;
  }
  async function openPalette() {
    closeMenu();
    const pal = $('#edPal', root), inp = $('#edPalIn', root);
    pal.classList.remove('hidden'); inp.value = ''; renderPalette(); inp.focus();
    try { mapList = await engine.listMaps(); if (!pal.classList.contains('hidden')) renderPalette(); } catch { /* sunucu yok */ }
  }
  function closePalette() { $('#edPal', root).classList.add('hidden'); }
  function renderPalette() {
    const q = trLow($('#edPalIn', root).value.trim()).split(/\s+/).filter(Boolean);
    palItems = commands().filter((c) => { const t = trLow(`${c.g} ${c.l} ${c.k}`); return q.every((w) => t.includes(w)); }).slice(0, 14);
    palSel = 0; paintPalette();
  }
  function paintPalette() {
    $('#edPalList', root).innerHTML = palItems.length ? palItems.map((c, i) => `<li class="${i === palSel ? 'on' : ''}" data-pi="${i}" role="option"><em>${esc(c.g)}</em><b>${esc(c.l)}</b>${c.k ? `<kbd>${esc(c.k)}</kbd>` : ''}</li>`).join('')
      : '<li class="none">Sonuç yok</li>';
    $('#edPalList li.on', root)?.scrollIntoView({ block: 'nearest' });
  }
  function runPalette(i) { const c = palItems[i]; if (!c) return; closePalette(); c.run(); }
  function bindPalette() {
    const inp = $('#edPalIn', root), pal = $('#edPal', root);
    inp.addEventListener('input', renderPalette);
    inp.addEventListener('keydown', (e) => {
      e.stopPropagation();
      if (e.key === 'ArrowDown' || e.key === 'ArrowUp') { e.preventDefault(); palSel = clamp(palSel + (e.key === 'ArrowDown' ? 1 : -1), 0, Math.max(0, palItems.length - 1)); paintPalette(); }
      else if (e.key === 'Enter') { e.preventDefault(); runPalette(palSel); }
      else if (e.key === 'Escape' || ((e.ctrlKey || e.metaKey) && e.code === 'KeyK')) { e.preventDefault(); closePalette(); }
    });
    pal.addEventListener('pointerdown', (e) => { if (e.target === pal) closePalette(); });
    $('#edPalList', root).addEventListener('click', (e) => { const li = e.target.closest('[data-pi]'); if (li) runPalette(+li.dataset.pi); });
    $('#edPalList', root).addEventListener('mousemove', (e) => { const li = e.target.closest('[data-pi]'); if (li && +li.dataset.pi !== palSel) { palSel = +li.dataset.pi; paintPalette(); } });
  }

  // ------------------------------------------------------------------ kısayollar
  function shortcutsDialog() {
    const k = (keys) => keys.split(' ').map((x) => `<kbd>${esc(x)}</kbd>`).join('');
    const rows = (list) => `<dl class="ed-keys-l">${list.map(([a, b]) => `<dt>${k(a)}</dt><dd>${b}</dd>`).join('')}</dl>`;
    const tools = TOOLS.map((g) => `<h4>${g.group}</h4>` + rows(g.items.map((t) => [t.key, t.label]))).join('');
    modal(`<h3>Klavye kısayolları</h3><div class="ed-keys-g">
      <div>${tools}</div>
      <div><h4>Kamera</h4>${rows([['Boşluk (basılı)', 'Geçici El (Gez) aracı'], ['Sol-tık (El aracı)', 'Haritayı kaydır'], ['Sağ-tık', 'Döndür (basılı sürükle)'], ['Orta-tık W A S D', 'Kaydır'], ['Tekerlek', 'Yakınlaş / uzaklaş'], ['T', 'Üstten bak'], ['F', 'Haritayı ortala'], ['G', 'Uçuş modu'], ['H', 'Su altı bakışı'], ['Q E', 'Uçuşta alçal / yüksel'], ['N', 'Mini harita'], ['Tab', 'Görünüm: Derinlik → Doğal → Net']])}
        <h4>Düzenleme</h4>${rows([[`${MOD}Z`, 'Geri al'], [`${MOD}⇧Z`, 'Yinele'], [`${MOD}S`, 'Kaydet'], ['[ ]', 'Fırça boyutu (Shift+tekerlek de olur)'], ['Alt-tık', 'Düzle: hedef derinliği seç · iğne: sil'], ['Enter', 'Çizgiyi / işaretleri uygula'], ['⌫', 'Son noktayı ya da seçimi sil'], ['Esc', 'İptal / seçimi bırak']])}
        <h4>Seçim</h4>${rows([[`${MOD}C ${MOD}V`, 'Kopyala / yapıştır'], [`${MOD}D`, 'Çoğalt'], [`${MOD}A`, 'Hepsini seç'], [', .', 'Döndür (Shift ile 5°)'], ['- =', 'Küçült / büyüt']])}
        <h4>Genel</h4>${rows([[`${MOD}K`, 'Komut paleti'], [`${MOD}O`, 'Haritalar'], ['?', 'Bu pencere']])}</div>
    </div><div class="ed-actions"><button class="ed-btn" data-close>Kapat</button></div>`, () => {}, 'wide');
  }

  // ------------------------------------------------------------------ harita kartı menüsü (başlangıç ekranı)
  function cardMenu(id, at) {
    const m = mapList.find((x) => x.id === id), ctx = $('#edCtx', root);
    if (!m) return;
    ctx.innerHTML = `<button data-ctx="open" data-id="${esc(id)}">Aç</button><button data-ctx="copy" data-id="${esc(id)}">Kopyasını oluştur</button>`
      + `<button data-ctx="export" data-id="${esc(id)}">Bilgisayara indir (.json)</button>`
      + (engine.staticHosting && m.official ? '' : `<div class="ed-msep"></div><button class="danger" data-ctx="del" data-id="${esc(id)}">${m.official ? ico(ICON.lock) : ''}Sil…</button>`);
    ctx.classList.remove('hidden');
    const r = ctx.getBoundingClientRect();
    ctx.style.left = Math.min(at.left, innerWidth - r.width - 8) + 'px';
    ctx.style.top = Math.min(at.bottom + 4, innerHeight - r.height - 8) + 'px';
  }
  async function ctxAction(a, id) {
    closeMenu();
    const meta = mapList.find((x) => x.id === id);
    if (a === 'open') return openById(id);
    try {
      const src = await engine.getMap(id);
      if (a === 'export') return downloadMap(src);
      if (a === 'copy') {
        const m = M.decode(M.encode(src));
        m.name = `${src.name} kopya`.slice(0, 48); m.id = await uniqueId(m.name); m.official = false;
        await engine.saveMap(m);
        toast(`${m.name} Çalışmalarım'a kaydedildi`, 'good');
        return renderWelcome();
      }
      if (a === 'del') {
        modal(`<h3>Harita silinsin mi?</h3><p><b>${esc(src.name)}</b> ${engine.staticHosting ? 'bu tarayıcıdan silinir.' : `${meta?.official ? 'resmî bir harita; silmek ana şifre ister. ' : ''}Dosya <code>maps/.trash</code> klasörüne taşınır, oradan geri alınabilir.`}</p>
          <div class="ed-actions"><button class="ed-go danger" data-a="del">Sil</button><button class="ed-btn" data-close>Vazgeç</button></div>`, (md, close) => {
          md.querySelector('[data-a="del"]').onclick = () => { close(); deleteFlow(id, !!meta?.official, renderWelcome); };
        });
      }
    } catch (err) { toast(err.message, 'bad'); }
  }
  async function deleteFlow(id, official, after) {
    const ask = (wrong) => passwordModal({ title: 'Resmî haritayı sil', okLabel: 'Şifreyle sil', wrong, body: '<p>Resmî bir haritayı silmek ana şifre ister. Dosya <code>maps/.trash</code> klasörüne taşınır.</p>' }, (pw) => { unlockPw = pw; run(pw); });
    const run = async (password) => {
      try { await engine.deleteMap(id, { password }); } catch (err) {
        if (err.locked) { unlockPw = null; return ask(!!password); }
        return toast(err.message, 'bad');
      }
      if (map?.id === id) { onDisk = false; dirty = true; setMeta(); }
      toast('Harita çöp klasörüne taşındı (maps/.trash)');
      after?.();
    };
    if (official && !unlockPw) return ask(false);
    run(unlockPw);
  }

  // ------------------------------------------------------------------ başlangıç ekranı
  function recent() { try { return JSON.parse(localStorage.getItem(RECENT_KEY) || '[]').filter((x) => typeof x === 'string'); } catch { return []; } }
  function pushRecent(id) { try { localStorage.setItem(RECENT_KEY, JSON.stringify([id, ...recent().filter((x) => x !== id)].slice(0, 8))); } catch { /* yok say */ } }

  async function renderWelcome() {
    const el = $('#edWelcome', root);
    let list = [];
    try { list = await engine.listMaps(); } catch { /* sunucu yok */ }
    if (map) return;
    mapList = list;
    checkServer();
    const byId = new Map(list.map((m) => [m.id, m]));
    const { regions, work } = groupMaps(list);
    const card = (m) => `<div class="ew-card" data-openmap="${esc(m.id)}" data-q="${esc(trLow(`${m.name} ${m.kind || ''} ${M.regionLabel(m.region)}`))}" title="${esc(m.name)} — aç" role="button" tabindex="0">
        <canvas width="256" height="256" data-thumb="${esc(m.id)}"></canvas>
        <button class="ew-more" data-cardmenu="${esc(m.id)}" title="Seçenekler" aria-label="${esc(m.name)} seçenekleri">${ico(ICON.more)}</button>
        <b>${m.official ? `<i class="ed-lk">${ico(ICON.lock)}</i>` : ''}${esc(m.name)}</b>
        <small>${esc(m.kind || 'Harita')} · ${m.size} m${m.official ? '' : ` · ${esc(M.regionLabel(m.region))}`}${m.updated ? ` · ${new Date(m.updated).toLocaleDateString('tr')}` : ''}</small></div>`;
    const grid = (ms, empty) => (ms.length ? `<div class="ew-grid">${ms.map(card).join('')}</div>` : `<p class="ew-empty">${empty}</p>`);
    const rec = recent().map((id) => byId.get(id)).filter(Boolean).slice(0, 6);
    const d = readDraft();
    el.innerHTML = `<div class="ew-panel">
      <header class="ew-head"><span class="ew-logo">${LOGO}</span><h1>${APP_NAME}</h1>${isMobile ? `<button class="ew-search" data-act="palette" aria-label="Ara">${ico(ICON.search)}<span>Ara</span></button>` : ''}</header>
      ${d ? `<div class="ew-draft"><span class="ed-dot warn"></span><span><b>Kaydedilmemiş taslak:</b> ${esc(d.data.name)} · ${new Date(d.at).toLocaleString('tr', { dateStyle: 'short', timeStyle: 'short' })}</span><button class="ed-go" data-act="draftRestore">Geri yükle</button><button class="ed-btn" data-act="draftDrop">Sil</button></div>` : ''}
      <div class="ew-cols">
        <div class="ew-side">
          <h2>Başlat</h2>
          ${isMobile ? `<button class="ew-act ew-sim" data-act="menu">${ico(ICON.diver)}<span><b>Simülasyona git</b><small>${GAME_NAME} dalış simülasyonu · yatay ekranda</small></span></button>` : ''}
          <button class="ew-act" data-act="new">${ico(ICON.plus)}<span><b>Yeni harita</b><small>Boş ya da şablondan</small></span></button>
          <button class="ew-act" data-act="import">${ico(ICON.upload)}<span><b>Bilgisayardan yükle</b><small>.json dosyası, sürükle-bırak da olur</small></span></button>
          <h2>Son açılanlar</h2>
          ${rec.length ? `<ul class="ew-recent">${rec.map((m) => `<li><button data-openmap="${esc(m.id)}"><b>${esc(m.name)}</b><small>${m.official ? esc(M.regionLabel(m.region)) : 'Çalışmalarım'}</small></button></li>`).join('')}</ul>` : '<p class="ew-empty">Henüz açılan harita yok.</p>'}
          <p class="ew-keys"><kbd>${MOD}K</kbd> komut paleti · <kbd>?</kbd> kısayollar</p>
        </div>
        <div class="ew-maps">
          <h2>Resmî haritalar <small>${engine.staticHosting ? 'kilitli · kopyasını tarayıcına kaydedebilirsin' : 'kilitli · kopyasını kaydedebilir ya da ana şifreyle düzenleyebilirsin'}</small></h2>
          ${regions.map(([r, ms]) => `<section class="ew-sec"><h3>${esc(M.regionLabel(r || null))}<small>${ms.length}</small></h3>${grid(ms, 'Bu bölgede henüz resmî harita yok.')}</section>`).join('')}
          <h2>Çalışmalarım <small>${work.length}</small></h2>
          <section class="ew-sec">${grid(work, 'Kopyaladığın ya da yeni oluşturduğun haritalar burada durur.')}</section>
        </div>
      </div>
    </div>`;
    el.querySelectorAll('.ew-card').forEach((c) => {
      c.addEventListener('contextmenu', (e) => { e.preventDefault(); cardMenu(c.dataset.openmap, { left: e.clientX, bottom: e.clientY }); });
      c.addEventListener('keydown', (e) => { if (e.key === 'Enter') { e.stopPropagation(); openById(c.dataset.openmap); } });
    });
    // Küçük derinlik önizlemeleri (tam kare harita, yumuşak eş derinlik çizgileri)
    for (const cv of el.querySelectorAll('canvas[data-thumb]')) {
      try {
        const m = await engine.getMap(cv.dataset.thumb);
        if (map || !cv.isConnected) return;
        const img = M.previewRGBA(m, { size: 256, mode: 'depth', contourStep: brush.contourStep, grid: 50, objects: true, route: true, boat: true });
        cv.getContext('2d').putImageData(new ImageData(img.data, img.width, img.height), 0, 0);
      } catch { /* bozuk dosya */ }
      await new Promise((r) => setTimeout(r, 0));
    }
  }

  // Gezinme rehberi: her harita açılışında görünür; sağ üstteki anahtarla kapatılabilir (Yardım menüsünden yeniden açılır)
  const onboardHidden = () => { try { return localStorage.getItem(ONBOARD_KEY) === '1'; } catch { return false; } };
  function showOnboarding(force = false) {
    if (!force && onboardHidden()) return;
    if (!$('#edModal', root).classList.contains('hidden')) return;   // başka bir pencere açıksa araya girme
    const keys = (s) => s.split(' ').map((x) => `<kbd>${esc(x)}</kbd>`).join('<i>+</i>');
    const alt = (s) => s.split(' / ').map(keys).join('<i>/</i>');
    // Fare simgesi: vurgulanan düğme (l: sol, r: sağ, w: tekerlek)
    const mouse = (b) => `<svg class="ed-ob-mouse" viewBox="0 0 16 22" aria-hidden="true"><rect x="1" y="1" width="14" height="20" rx="7"/><path d="M8 1v8M1 9h14"/>`
      + (b === 'l' ? '<path class="on" d="M8 1.2A6.8 6.8 0 0 0 1.2 8v1h6.8z"/>' : b === 'r' ? '<path class="on" d="M8 1.2A6.8 6.8 0 0 1 14.8 8v1H8z"/>' : '')
      + `<rect class="${b === 'w' ? 'on' : ''}" x="6.6" y="3.5" width="2.8" height="4.2" rx="1.4"/></svg>`;
    // Parmak simgeleri (mobil): dokunma noktaları ve hareket okları
    const fin = (k) => `<svg class="ed-ob-mouse ed-ob-fin" viewBox="0 0 34 22" aria-hidden="true">${{
      one: '<circle class="on" cx="13" cy="11" r="4"/><path d="M20 11h9m-3-3 3 3-3 3"/>',
      pinch: '<circle class="on" cx="11" cy="11" r="3.5"/><circle class="on" cx="23" cy="11" r="3.5"/><path d="M6 11H1.5m2-2-2 2 2 2M28 11h4.5m-2-2 2 2-2 2"/>',
      twist: '<circle class="on" cx="10" cy="15" r="3.5"/><circle class="on" cx="24" cy="7" r="3.5"/><path d="M27 13a11 11 0 0 1-8 7m0 0 3 .5m-3-.5 1.5-2.5"/>',
      tilt: '<circle class="on" cx="11" cy="13" r="3.5"/><circle class="on" cx="23" cy="13" r="3.5"/><path d="M11 7V1.5m-2 2 2-2 2 2M23 7V1.5m-2 2 2-2 2 2"/>',
      hold: '<circle class="on" cx="17" cy="11" r="4"/><circle cx="17" cy="11" r="8.5" stroke-dasharray="2.5 2.5"/>',
    }[k]}</svg>`;
    const groups = isMobile ? [
      ['Parmakla gezinme', [
        [fin('one'), 'El aracında', 'Haritayı kaydır'],
        [fin('pinch'), 'İki parmağı aç / kapat', 'Yakınlaş / uzaklaş'],
        [fin('twist'), 'İki parmağı çevir', 'Döndür'],
        [fin('tilt'), 'İki parmak birlikte yukarı / aşağı · ya da sağdaki Eğim çubuğu', 'Eğ'],
      ]],
      ['Araçlar', [
        [`<span class="ed-ob-chip">${ico(ALL_TOOLS[0].icon)}</span>`, 'Sol üstteki düğme araçları, sağ üstteki ayarları açar', 'Araç seç'],
        [fin('one'), 'Kamera bu sırada iki parmakla', 'Araçta tek parmak aracı kullanır'],
        [fin('hold'), 'Düzle: hedef derinlik · iğne ve rota noktası: sil', 'Uzun bas'],
      ]],
      ['Görünüm', [
        [`<span class="ed-ob-chip">${ico(ICON.diver)}</span>`, 'Joystick ile yüz, parmakla etrafa bak', 'Su altı bakışı'],
        [`<span class="ed-ob-chip">${ico(ICON.more)}</span>`, 'Dosya, katmanlar, geçmiş, uçuş, mini harita', 'Diğer'],
      ]],
    ] : [
      ['Fare', [
        [mouse('r'), 'Sağ tık + sürükle', 'Kamerayı döndür'],
        [mouse('w'), 'Tekerlek', 'Yakınlaş / uzaklaş'],
        [keys('Boşluk'), 'Basılı tut + sürükle · kalıcı El aracı: X', 'Haritayı kaydır'],
      ]],
      ['Klavye', [
        [keys('W A S D').replaceAll('<i>+</i>', ''), '', 'Haritada ilerle'],
        [alt('T / F'), '', 'Üstten bak · haritayı ortala'],
        [keys('Tab'), '', 'Görünüm: Derinlik · Doğal · Net'],
        [keys('H'), '', 'Dalgıç gözüyle su altına bak'],
      ]],
      ['Düzenleme', [
        [keys(`${MOD}Z`), '', 'Geri al · <kbd>⇧</kbd> ile yinele'],
        [keys(`${MOD}K`), '', 'Komut paleti: araç ya da eylem ara'],
      ]],
    ];
    const row = ([vis, how, what]) => `<div class="ed-ob-item"><span class="ed-ob-k">${vis}</span><span class="ed-ob-t"><b>${what}</b>${how ? `<small>${how}</small>` : ''}</span></div>`;
    modal(`<div class="ed-ob-head">${LOGO}<div class="ed-ob-title"><h3>Haritada gezinme</h3><p>${esc(map?.name || '')} · temel ${isMobile ? 'dokunma' : 'kamera ve görünüm'} kontrolleri</p></div>
        <label class="ed-ob-switch" title="Kapalıyken bu rehber haritaya girerken açılmaz. Yardım › Gezinme rehberi ile yine açabilirsin.">
          <span>Açılışta göster</span><input type="checkbox" data-a="show" ${onboardHidden() ? '' : 'checked'}><i aria-hidden="true"></i></label>
        <button class="ed-ob-x" data-a="ok" aria-label="Kapat" title="Kapat (Esc)">${ico(ICON.close)}</button></div>
      <div class="ed-ob-cols">${groups.map(([g, items]) => `<section><h4>${g}</h4>${items.map(row).join('')}</section>`).join('')}</div>
      <div class="ed-ob-foot">${isMobile ? '<span></span>' : '<button class="ed-ob-link" data-a="all"><kbd>?</kbd> Tüm kısayollar</button>'}<button class="ed-go" data-a="ok">Başla</button></div>`, (md, close) => {
      md.querySelectorAll('[data-a="ok"]').forEach((b) => (b.onclick = close));
      const all = md.querySelector('[data-a="all"]');
      if (all) all.onclick = () => { close(); shortcutsDialog(); };
      md.querySelector('[data-a="show"]').onchange = (e) => {
        try { if (e.target.checked) localStorage.removeItem(ONBOARD_KEY); else localStorage.setItem(ONBOARD_KEY, '1'); } catch { /* özel pencere */ }
        toast(e.target.checked ? 'Gezinme rehberi her harita açılışında görünecek' : `Gezinme rehberi kapatıldı · ${isMobile ? '⋯ menüsünden' : 'Yardım menüsünden'} açabilirsin`);
      };
    }, 'ed-ob');
    $('#edModal', root).querySelector('.ed-ob-foot .ed-go')?.focus();   // Enter ile hemen kapansın
  }

  function showWelcome() {
    if (diverPrev) exitDiver();
    if (fly) exitFly();
    map = null; world = null;
    for (const l of HELPERS) l.removeFromParent();
    marker.removeFromParent(); entryMark.removeFromParent();
    refMesh?.removeFromParent(); refMesh = null;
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

  function load(m, saved = true) {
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
    setTimeout(() => { if (active && map) showOnboarding(false); }, 180);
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
    root.classList.remove('ed-nomap');
    $('#edWelcome', root).classList.add('hidden');
    rebuild();
    if (camSave) { camera.position.copy(camSave.pos); controls.target.copy(camSave.target); camera.lookAt(controls.target); controls.update(); }
    else frameCamera();
    setMeta(); miniDirty(true); updateUndoUi(); renderPanel();
  }

  function close() {
    if (!active) return;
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
    marker.removeFromParent(); entryMark.removeFromParent();
  }

  const held = new Set();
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
    if (e.code === 'Space' && !mod && !modalOpen && map && !fly) {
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
      if (diverPrev) exitDiver();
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
    }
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
    const t = controls.target, c = camera.position, H = world.heightAt;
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
      const d = -M.baseHeight(map, hit.x, hit.z);
      $('#edCursor', root).textContent = `x ${hit.x.toFixed(1)}  z ${hit.z.toFixed(1)}  ·  derinlik ${d.toFixed(1)} m  ·  eğim ${M.slopeDeg(map, hit.x, hit.z).toFixed(0)}°  ·  kaya %${Math.round(M.layerAt(map, 'rock', hit.x, hit.z) * 100)}  ·  çayır %${Math.round(M.layerAt(map, 'seagrass', hit.x, hit.z) * 100)}`;
    }
    if (painting && hit) applyStroke(Math.min(dt, 0.05));
    if (boatDrag && hit && map.entry && hit.distanceTo(boatDrag) > 1.5) {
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
    get diverEye() { return !!diverPrev; },
    get showSurface() { return layers.surface; },
    get focus() { return controls ? controls.target : camera.position; },
    get map() { return map; },
  };
}
