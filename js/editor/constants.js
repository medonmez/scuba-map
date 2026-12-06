// Harita editörü sabitleri, ikonları, araç tanımları, panel bileşenleri ve yardımcı shader/çizgi kurucuları.
import * as THREE from 'three';

export const $ = (sel, root = document) => root.querySelector(sel);
export const esc = (s) => String(s ?? '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);
export const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
export const trLow = (t) => String(t).toLocaleLowerCase('tr');
export const MOD = /Mac|iPhone|iPad/.test(navigator.platform || navigator.userAgent) ? '⌘' : 'Ctrl ';

// Logo: iç içe eş derinlik eğrileri (haritadaki bir banko); en içteki vurgu renginde
export const LOGO_PATHS = [
  'M22.6 12.4C22.8 14 21.9 16.2 20.9 17.5C19.9 18.9 18.2 19.9 16.8 20.6C15.3 21.3 13.6 21.8 12 21.7C10.4 21.7 8.7 21.1 7.4 20.3C6.1 19.5 5.1 18.2 4.3 16.8C3.5 15.5 2.6 14 2.4 12.4C2.1 10.8 1.9 8.5 2.6 7C3.3 5.5 5.2 3.9 6.7 3.3C8.3 2.7 10.4 3.3 12 3.6C13.6 4 14.7 4.7 16.1 5.3C17.4 6 19.1 6.5 20.2 7.7C21.3 8.8 22.5 10.8 22.6 12.4Z',
  'M20 11.4C20 12.6 19 14.2 18.2 15.1C17.3 16 16.1 16.8 14.9 17C13.8 17.3 12.4 17.3 11.3 16.9C10.3 16.5 9.4 15.6 8.6 14.7C7.8 13.8 6.9 12.6 6.6 11.4C6.4 10.2 6.6 8.1 7.3 7.2C8.1 6.3 10.1 5.9 11.3 5.8C12.5 5.7 13.5 6.3 14.6 6.7C15.8 7 17.2 7 18.1 7.8C18.9 8.6 20 10.2 20 11.4Z',
  'M16.8 10.6C16.9 11.2 16.3 12.1 15.9 12.5C15.4 12.8 14.6 12.8 14 12.8C13.4 12.7 12.8 12.6 12.3 12.3C11.9 11.9 11.2 11.2 11.2 10.6C11.1 10 11.7 9.1 12.1 8.7C12.6 8.4 13.4 8.4 14 8.4C14.6 8.5 15.2 8.6 15.7 8.9C16.1 9.3 16.8 10 16.8 10.6Z',
];
export const LOGO = `<svg class="ed-logo" viewBox="0 0 24 24" aria-hidden="true"><path d="${LOGO_PATHS[0]}" opacity=".45"/><path d="${LOGO_PATHS[1]}" opacity=".75"/><path class="c" d="${LOGO_PATHS[2]}"/></svg>`;
export const ico = (d) => `<svg viewBox="0 0 24 24"><path d="${d}"/></svg>`;

export const ICON = {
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
  briefTour: 'M5 18a2 2 0 1 0 0-4 2 2 0 0 0 0 4zM19 8a2 2 0 1 0 0-4 2 2 0 0 0 0 4zM6.8 14.8l4.2-4.2 3 2.4 3.4-5.2M13 18l5-2.8-5-2.8z',
  briefCard: 'M4 5h16a1 1 0 0 1 1 1v12a1 1 0 0 1-1 1H4a1 1 0 0 1-1-1V6a1 1 0 0 1 1-1zM7 9h4v6H7zM14 9h4M14 12h4M14 15h3',
  pause: 'M8 5h3v14H8zM13 5h3v14h-3z',
  download: 'M12 4v11m0 0-4-4m4 4 4-4M4 16v3a1 1 0 0 0 1 1h14a1 1 0 0 0 1-1v-3',
  share: 'M12 3v12M8 7l4-4 4 4M5 12v7a1 1 0 0 0 1 1h12a1 1 0 0 0 1-1v-7',
  print: 'M6 9V4h12v5M6 17H4a1 1 0 0 1-1-1v-6a1 1 0 0 1 1-1h16a1 1 0 0 1 1 1v6a1 1 0 0 1-1 1h-2M6 14h12v6H6z',
};

export const TOOLS = [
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
    { id: 'p-sandtype', label: 'Kum türü', key: '', icon: 'M4 17c2-1 4 1 6 0s4-1 6 0 3 1 4 0M7 11h.01M12 8h.01M16 11h.01M10 13h.01M14 14h.01', desc: 'Kumun rengini/türünü boyar: beyaz mercan kumu, sarımsı Ege kumu, koyu çamurlu kum, volkanik kum. Kayaya ve çayıra dokunmaz; kalkan tortu da kumun renginde olur.' },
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
    { id: 'life', label: 'Canlılar', key: 'Z', icon: 'M2.5 12c3-4.5 7.5-5.5 12-3l4.5-3.5v13L14.5 15c-4.5 2.5-9 1.5-12-3zM8 11h.01', desc: 'Dalışta görülecek sürüleri ve yerleşik canlıları seç. Liste bölge ve mevsime göre önerilir; bir türü açıp kapattığında ya da miktarını değiştirdiğinde harita kendi listesini saklar.' },
    { id: 'info', label: 'Harita', key: 'I', icon: 'M4 5l5-2 6 2 5-2v16l-5 2-6-2-5 2zM9 3v16M15 5v16', desc: 'Harita bilgileri, zemin görünümü ve oynanabilirlik denetimi.' },
  ] },
  { group: 'Yardımcı', items: [
    { id: 'measure', label: 'Ölç', key: 'M', icon: 'M3 17 17 3l4 4L7 21zM7 13l2 2M10 10l2 2M13 7l2 2', desc: 'İki nokta arasında sürükle: mesafe, pusula yönü, derinlik farkı, eğim ve zemin kesiti.' },
    { id: 'ref', label: 'Referans', key: 'O', icon: 'M4 5h16v14H4zM4 16l5-5 4 4 3-3 4 4M15 9h.01', desc: 'Uydu görüntüsü, deniz haritası ya da izobat çizimini zeminin üstüne yansıtır. Gerçek bir bölgeyi kopyalarken kılavuz olur.' },
    { id: 'crop', label: 'Kırp / Genişlet', key: 'Y', icon: 'M6 2v14a2 2 0 0 0 2 2h14M18 22V8a2 2 0 0 0-2-2H2', desc: 'Harita sınırlarını kırpar ya da genişletir. Çerçeveyi harita üstünde sürükleyerek veya kenar düğmeleriyle ayarla; Ctrl+Z ile geri alınır.' },
  ] },
];
export const ALL_TOOLS = TOOLS.flatMap((g) => g.items);
export const toolDef = (id) => ALL_TOOLS.find((t) => t.id === id) || ALL_TOOLS[0];
export const SCULPT = ['raise', 'lower', 'smooth', 'flatten', 'noise'];
export const PAINT = ['p-rock', 'p-sand', 'p-sandtype', 'p-grass', 'p-nograss'];
export const BRUSH_TOOLS = [...SCULPT, ...PAINT, 'scatter', 'erase', 'ramp'];
export const ANCHOR_TOOLS = ['pin', 'contour'];
export const LINE_TOOLS = ['contour', 'carve', 'line'];
export const PANEL_ONLY = ['water', 'info', 'ref', 'life'];
export const MIX_LABELS = { coral_mix: 'Mercan karışık', reef_mix: 'Resif karışık', med_mix: 'Akdeniz kayalığı', med_life: 'Akdeniz canlıları', kas_fauna: 'Kaş canlıları', bodrum_fauna: 'Bodrum canlıları', saros_fauna: 'Saros canlıları', rubble: 'Kaya döküntüsü' };
export const CONTOUR_PRESETS = [1, 2, 3, 5, 10];
export const LAYERS = [
  ['objects', 'Nesneler', 'Kayalar, mercanlar, yapılar'],
  ['grass', 'Posidonia', 'Çayır halısı ve tutamları'],
  ['life', 'Balıklar', 'Sürüler ve yerleşik canlılar'],
  ['surface', 'Su yüzeyi', 'Dalgalı yüzey'],
  ['route', 'Dalış rotası', 'Rota çizgisi ve noktaları'],
  ['contours', 'Derinlik rakamları', 'Kontur çizgileri üstünde metre etiketleri'],
];

export const HINTS = {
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
export const hintFor = (t) => (t in HINTS ? HINTS[t] : PANEL_ONLY.includes(t) ? HINTS.panel : HINTS.sculpt);

export function compass(deg) { return ['K', 'KD', 'D', 'GD', 'G', 'GB', 'B', 'KB'][Math.round((((+deg % 360) + 360) % 360) / 45) % 8]; }

export const FMT = {
  radius: (v) => `${(+v).toFixed(0)} m`, strength: (v) => `%${Math.round(v * 100)}`, falloff: (v) => `%${Math.round(v * 100)}`,
  rampStrength: (v) => `%${Math.round(v * 100)}`,
  lineSpacing: (v) => `${(+v).toFixed(1)} m`, lineJitter: (v) => `${(+v).toFixed(1)} m`, selRot: (v) => `${v}° ${compass(v)}`, selScale: (v) => `×${(+v).toFixed(2)}`,
  selPitch: (v) => `${v}°`, selRoll: (v) => `${v}°`,
  bendRadius: (v) => `${(+v).toFixed(0)} m`, carveWidth: (v) => `${(+v).toFixed(1)} m`, carveHeight: (v) => `${(+v).toFixed(1)} m`,
  target: (v) => `${(+v).toFixed(1)} m`, rampFrom: (v) => `${(+v).toFixed(1)} m`, rampTo: (v) => `${(+v).toFixed(1)} m`,
  density: (v) => `${(+v).toFixed(1)} / 100 m²`, scaleMul: (v) => `×${(+v).toFixed(2)}`,
  visibility: (v) => `${v} m`, speed: (v) => `${(+v).toFixed(2)} m/s`,
  heading: (v) => `${v}° ${compass(v)}`, surge: (v) => (+v).toFixed(2), waves: (v) => (+v).toFixed(2), sunElev: (v) => `${v}°`, sunAz: (v) => `${v}° ${compass(v)}`,
  particles: (v) => (+v).toFixed(1), fish: (v) => `×${(+v).toFixed(1)}`, biolum: (v) => `×${(+v).toFixed(1)}`, detail: (v) => `×${(+v).toFixed(1)}`, boatHeading: (v) => `${v}° ${compass(v)}`, entryHeading: (v) => `${v}° ${compass(v)}`,
  refOpacity: (v) => `%${Math.round(v * 100)}`, refSize: (v) => `${(+v).toFixed(0)} m`, refX: (v) => `${(+v).toFixed(1)} m`, refZ: (v) => `${(+v).toFixed(1)} m`, refRot: (v) => `${(+v).toFixed(1)}°`,
  cropSize: (v) => `${(+v).toFixed(0)} × ${(+v).toFixed(0)} m`, cropX: (v) => `${+v > 0 ? '+' : ''}${(+v).toFixed(0)} m`, cropZ: (v) => `${+v > 0 ? '+' : ''}${(+v).toFixed(0)} m`,
};

// ------------------------------------------------------------------ panel bileşenleri
export function sl(k, label, min, max, step, val, title = '') {
  const pct = clamp(((val - min) / (max - min)) * 100, 0, 100);
  return `<div class="ed-sl" data-k="${k}" data-min="${min}" data-max="${max}" data-step="${step}" role="slider" tabindex="0"
    aria-label="${esc(label)}" aria-valuemin="${min}" aria-valuemax="${max}" aria-valuenow="${val}" ${title ? `title="${esc(title)}"` : ''}>
    <i style="width:${pct}%"></i><span>${label}</span><b title="Değer yazmak için tıkla">${(FMT[k] || String)(val)}</b></div>`;
}
export const chips = (k, opts, val, cols) => `<div class="ed-chips" data-k="${k}" style="--cols:${cols || opts.length}">${opts.map(([v, l, t]) =>
  `<button data-v="${v}" class="${String(val) === String(v) ? 'on' : ''}" ${t ? `title="${esc(t)}"` : ''}>${l}</button>`).join('')}</div>`;
export const toggle = (k, label, on) => `<button class="ed-tg${on ? ' on' : ''}" data-tg="${k}" role="switch" aria-checked="${!!on}"><span>${label}</span><i></i></button>`;
export const sec = (t) => `<h4 class="ed-sec">${t}</h4>`;
export const note = (t, cls = '') => `<p class="ed-note ${cls}">${t}</p>`;

// Derinlik görünümü: eş derinlik çizgili, renk bantlı arazi; 10 m / 50 m ızgara; gerçek harita sınırı ve kırpma maskesi
export function depthMaterial() {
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
        float f = d / uStep;
        float fw = max(fwidth(f), 1e-5);
        float px = abs(fract(f - 0.5) - 0.5) / fw;
        float major = 1.0 - step(0.5, abs(mod(floor(f + 0.5), 5.0)));
        float th = mix(0.75, 1.25, major);
        float line = (1.0 - smoothstep(th - 0.4, th + 0.45, px)) * smoothstep(0.0001, 0.0012, fw);
        float deepFade = smoothstep(28.0, 44.0, d);
        vec3 lineCol = mix(vec3(0.02, 0.05, 0.09), vec3(0.62, 0.84, 0.96), deepFade * 0.72);
        col = mix(col, lineCol, line * mix(0.52, 0.85, major));
        float bDist = max(abs(vW.x), abs(vW.z)) - uHalf;
        if (bDist > 0.0) {
          float lum = dot(col, vec3(0.299, 0.587, 0.114));
          col = mix(col, vec3(lum) * 0.58, 0.42);
        }
        float bw = max(fwidth(bDist), 0.15);
        float bEdge = 1.0 - smoothstep(0.0, bw * 1.8, abs(bDist));
        col = mix(col, vec3(1.0), bEdge * 0.35);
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
export function refMaterial() {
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

export function makeLine(color, opacity = 0.95, max = 256, loop = false) {
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(new Float32Array(max * 3), 3).setUsage(THREE.DynamicDrawUsage));
  g.setDrawRange(0, 0);
  const l = new (loop ? THREE.LineLoop : THREE.Line)(g, new THREE.LineBasicMaterial({ color, depthTest: false, transparent: true, opacity }));
  l.renderOrder = 999; l.frustumCulled = false; l.visible = false;
  return l;
}

export function setLine(l, pts) {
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

export const PREF_KEY = 'derinlik.editor';
export const RECENT_KEY = 'derinlik.recent';
export const LAYER_KEY = 'derinlik.layers';
export const ONBOARD_KEY = 'derinlik.onboard.hide.v2';
export const PIN_KEY = 'derinlik.panelPin';
export const BAR_KEY = 'derinlik.barHidden';
