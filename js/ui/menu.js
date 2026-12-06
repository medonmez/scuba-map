// Klavye (↑↓←→ Enter Esc) ve fare ile gezilen menü ekranları.
import { SITES, SUITS, TANKS, GASES, CONSERVATISM, recommendedWeight } from '../config.js';
import { REGIONS, regionLabel } from '../maps/core.js';
import { viewPoint } from '../device.js';
import { ALL_SPECIES } from '../render/species.js';
import { SPECIES_PHOTOS } from './species-photos.js';

const $ = (id) => document.getElementById(id);
const esc = (t) => String(t ?? '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);
// Özel haritalar çalışma anında SITES'a eklenir; liste her seferinde okunur
const allSiteKeys = () => Object.keys(SITES);
// Bölgeler: tanımlı dalış bölgeleri, sonra çalışmalar ve bölgesiz haritalar
const regionOf = (k) => SITES[k]?.region || 'diger';
const regionTabs = () => [...Object.keys(REGIONS), 'calisma', 'diger'].filter((r) => REGIONS[r] || allSiteKeys().some((k) => regionOf(k) === r));
const siteKeys = (r = regionOf(cfgSite())) => allSiteKeys().filter((k) => regionOf(k) === r);
let cfgSite = () => null;

// Bir liste: eylem satırları ve ‹ değer › seçicileri
class List {
  constructor(el, items, sfx) {
    this.el = el; this.items = items; this.sfx = sfx; this.i = 0;
    this.render();
  }

  render() {
    this.el.innerHTML = '';
    this.rows = this.items.map((it, i) => {
      const li = document.createElement('li');
      li.className = 'mi' + (it.choice ? ' choice' : '');
      li.innerHTML = `<span class="ml">${it.label}</span>` + (it.choice
        ? `<span class="mv"><button class="ar" data-d="-1" aria-label="Önceki">‹</button><em></em><button class="ar" data-d="1" aria-label="Sonraki">›</button></span>`
        : '');
      li.addEventListener('mouseenter', () => this.focus(i));
      li.addEventListener('click', (e) => {
        const d = e.target.closest('.ar')?.dataset.d;
        this.focus(i, true);
        if (d) this.adjust(+d); else this.activate();
      });
      this.el.appendChild(li);
      return li;
    });
    this.refresh();
    this.focus(Math.min(this.i, this.items.length - 1), true);
  }

  refresh() {
    this.items.forEach((it, i) => {
      if (!it.choice) return;
      this.rows[i].querySelector('em').innerHTML = it.display();
    });
  }

  focus(i, silent = false) {
    if (i === this.i && this.rows[i].classList.contains('on')) return;
    this.rows[this.i]?.classList.remove('on');
    this.i = i;
    this.rows[i].classList.add('on');
    if (!silent) this.sfx('move');
  }

  move(d) { this.focus((this.i + d + this.items.length) % this.items.length); }
  adjust(d) { const it = this.items[this.i]; if (it.choice) { it.change(d); this.refresh(); this.sfx('move'); } }
  activate() {
    const it = this.items[this.i];
    if (it.action) { this.sfx('select'); it.action(); } else if (it.choice) this.adjust(1);
  }

  key(code) {
    if (code === 'ArrowUp' || code === 'KeyW') this.move(-1);
    else if (code === 'ArrowDown' || code === 'KeyS') this.move(1);
    else if (code === 'ArrowLeft' || code === 'KeyA') this.adjust(-1);
    else if (code === 'ArrowRight' || code === 'KeyD') this.adjust(1);
    else if (code === 'Enter' || code === 'Space') this.activate();
    else return false;
    return true;
  }
}

const cycle = (arr, cur, d) => arr[(arr.indexOf(cur) + d + arr.length) % arr.length];

/**
 * opts: { cfg (dalış ayarları), prefs (oyun ayarları), sfx(kind), onPreviewSite(key),
 *         onStart(), onResume(), onEndDive(), onMainMenu(), onPrefs(), save() }
 */
export function createMenu(opts) {
  const { cfg, prefs, sfx } = opts;
  cfgSite = () => cfg.site;
  const screens = ['title', 'sites', 'gear', 'settings', 'controls', 'pause', 'collection', 'species'];
  let cur = null, back = null, list = null, siteMode = 'start';

  const M = !!opts.mobile;   // dokunmatik: klavye ipuçları gizli, satırlara dokunulur
  const nav = (html) => { $('navHints').innerHTML = M ? '' : html; };
  if (M) $('toEditor').querySelector('b').textContent = 'Ana Ekrana Dön';
  const K = (k) => `<span class="key">${k}</span>`;

  function show(name) {
    for (const s of screens) $('s-' + s).classList.toggle('hidden', s !== name);
    $('ui').classList.toggle('hidden', !name);
    $('ui').dataset.screen = name || '';
    cur = name;
  }

  // ---------------- Başlık (dalış simülasyonu menüsü; uygulamanın ana ekranı harita editörüdür)
  function title() {
    show('title');
    back = () => opts.onEditor();
    list = new List($('titleList'), [
      { label: 'Dalışa Başla', action: () => sites('start') },
      { label: 'Dalış Noktaları', action: () => sites('browse') },
      { label: 'Tür Koleksiyonu', action: () => collection() },
      { label: 'Ayarlar', action: () => settings('title') },
      { label: 'Kontroller', action: () => controls('title') },
    ], sfx);
    list.focus(0, true);
    nav(`${K('↑')}${K('↓')} Seç &nbsp; ${K('Enter')} Onayla &nbsp; ${K('Esc')} Harita editörüne dön`);
  }

  // ---------------- Dalış noktası seçimi
  function sites(mode) {
    siteMode = mode;
    show('sites');
    list = null;
    back = title;
    renderSite();
    nav(`${K('↑')}${K('↓')} Bölge &nbsp; ${K('←')}${K('→')} Nokta &nbsp; ${K('Enter')} ${mode === 'start' ? 'Seç' : 'Varsayılan yap'} &nbsp; ${K('Esc')} Geri`);
  }

  function renderSite() {
    const s = SITES[cfg.site], reg = regionOf(cfg.site);
    $('siteRegions').innerHTML = regionTabs().map((r) => {
      const n = siteKeys(r).length;
      return `<button data-r="${esc(r)}" class="${r === reg ? 'on' : ''}" ${n ? '' : 'disabled title="Henüz harita yok"'}>${esc(regionLabel(r))}<small>${n}</small></button>`;
    }).join('');
    $('siteRegions').querySelectorAll('button[data-r]').forEach((b) => (b.onclick = () => pickRegion(b.dataset.r)));
    const idx = siteKeys().indexOf(cfg.site);
    $('siteKind').textContent = s.kind;
    $('siteName').textContent = s.name;
    $('siteStats').innerHTML = [
      ['depth', s.depthRange], ['eye', `${s.visibility} m`], ['temp', `${s.temp}°C`], ['flow', Math.hypot(...s.current) > 0.08 ? 'Akıntı' : 'Sakin'],
    ].map(([ic, v]) => `<span><svg class="ic"><use href="#i-${ic}"/></svg>${esc(v)}</span>`).join('');
    const life = opts.siteLife?.(cfg.site);
    $('siteLife').innerHTML = life ? `<span>Beklenen canlılar</span>${esc(life)}` : '';
    $('siteDots').innerHTML = siteKeys().map((k, i) => `<i class="${i === idx ? 'on' : ''}" data-k="${esc(k)}"></i>`).join('');
    $('siteDots').querySelectorAll('i').forEach((d) => (d.onclick = () => pickSite(d.dataset.k)));
    $('siteIndex').textContent = `${String(idx + 1).padStart(2, '0')} / ${String(siteKeys().length).padStart(2, '0')}`;
  }

  function pickSite(k) {
    if (k === cfg.site) return;
    cfg.site = k;
    cfg.suit = SITES[k].suggestedSuit;
    cfg.weight = recommendedWeight(cfg.suit, cfg.tank);
    sfx('move');
    renderSite();
    opts.onPreviewSite(k);
  }
  const stepSite = (d) => pickSite(cycle(siteKeys(), cfg.site, d));
  function pickRegion(r) { const ks = siteKeys(r); if (ks.length && r !== regionOf(cfg.site)) pickSite(ks[0]); }
  function stepRegion(d) {
    const tabs = regionTabs().filter((r) => siteKeys(r).length);
    if (tabs.length > 1) pickRegion(cycle(tabs, regionOf(cfg.site), d));
  }
  const confirmSite = () => { sfx('select'); opts.save(); if (siteMode === 'start') gear(); else title(); };

  // ---------------- Ekipman
  function gear() {
    show('gear');
    back = () => sites('start');
    const rec = () => recommendedWeight(cfg.suit, cfg.tank);
    const setW = () => { cfg.weight = rec(); };
    list = new List($('gearList'), [
      { label: 'Elbise', choice: true, display: () => SUITS[cfg.suit].label.replace(' tam boy', '').replace(' + başlık', ''), change: (d) => { cfg.suit = cycle(Object.keys(SUITS), cfg.suit, d); setW(); } },
      { label: 'Tüp', choice: true, display: () => ({ al80: 'Alüminyum 11 L', steel12: 'Çelik 12 L', steel15: 'Çelik 15 L' })[cfg.tank], change: (d) => { cfg.tank = cycle(Object.keys(TANKS), cfg.tank, d); setW(); } },
      { label: 'Gaz', choice: true, display: () => (cfg.gas === 'air' ? 'Hava' : 'Nitrox 32'), change: (d) => { cfg.gas = cycle(Object.keys(GASES), cfg.gas, d); } },
      {
        label: 'Ağırlık', choice: true,
        display: () => `${cfg.weight.toFixed(1)} kg${Math.abs(cfg.weight - rec()) < 0.25 ? '<small>önerilen</small>' : cfg.weight > rec() ? '<small class="w">ağır</small>' : '<small class="w">hafif</small>'}`,
        change: (d) => { cfg.weight = Math.max(0, Math.min(16, cfg.weight + d * 0.5)); },
      },
      {
        label: 'Zaman', choice: true,
        display: () => (cfg.night ? 'Gece<small>fenerle</small>' : 'Gündüz'),
        change: () => { cfg.night = !cfg.night; opts.save(); },
      },
      { label: SITES[cfg.site]?.shore ? 'Kıyıya İn' : 'Tekneye Çık', action: () => { opts.save(); opts.onStart(); } },
    ], sfx);
    list.focus(list.items.length - 1, true);   // son satır: Tekneye çık / Kıyıya in
    $('gearSite').textContent = SITES[cfg.site].name;
    nav(`${K('↑')}${K('↓')} Seç &nbsp; ${K('←')}${K('→')} Değiştir &nbsp; ${K('Enter')} Onayla &nbsp; ${K('Esc')} Geri`);
  }

  // ---------------- Ayarlar
  function settings(from) {
    show('settings');
    back = from === 'pause' ? pause : title;
    const onOff = (v) => (v ? 'Açık' : 'Kapalı');
    const bar = (v, n = 10) => `<span class="pips">${'<i class="on"></i>'.repeat(v)}${'<i></i>'.repeat(n - v)}</span>`;
    const changed = () => { opts.onPrefs(); opts.save(); };
    list = new List($('settingsList'), [
      { label: M ? 'Bakış hassasiyeti' : 'Fare hassasiyeti', choice: true, display: () => bar(prefs.sens), change: (d) => { prefs.sens = Math.max(1, Math.min(10, prefs.sens + d)); changed(); } },
      { label: 'Dikey eksen', choice: true, display: () => (prefs.invertY ? 'Ters' : 'Normal'), change: () => { prefs.invertY = !prefs.invertY; changed(); } },
      { label: 'Ses', choice: true, display: () => bar(prefs.volume), change: (d) => { prefs.volume = Math.max(0, Math.min(10, prefs.volume + d)); changed(); } },
      { label: 'Yüzerlilik yardımı', choice: true, display: () => onOff(prefs.assist), change: () => { prefs.assist = !prefs.assist; changed(); } },
      { label: 'Mini harita', choice: true, display: () => onOff(prefs.minimap), change: () => { prefs.minimap = !prefs.minimap; changed(); } },
      { label: 'İpuçları', choice: true, display: () => onOff(prefs.hints), change: () => { prefs.hints = !prefs.hints; changed(); } },
      M ? { label: 'Görüntü kalitesi', choice: true, display: () => ({ low: 'Düşük', med: 'Orta', high: 'Yüksek' })[prefs.mquality], change: (d) => { opts.setMobileQuality(cycle(['low', 'med', 'high'], prefs.mquality, d)); } }
        : { label: 'Görüntü kalitesi', choice: true, display: () => ({ low: 'Düşük', med: 'Orta', high: 'Yüksek' })[prefs.quality], change: (d) => { prefs.quality = cycle(['low', 'med', 'high'], prefs.quality, d); changed(); } },
      { label: 'Geri', action: () => back() },
    ], sfx);
    nav(`${K('↑')}${K('↓')} Seç &nbsp; ${K('←')}${K('→')} Değiştir &nbsp; ${K('Esc')} Geri`);
  }

  // ---------------- Tür koleksiyonu (opts.collection(): [{ id, name, latin, invasive, color, seen, first, site, count }])
  function collection(returnTo) {
    show('collection');
    back = title;
    list = null;
    if (returnTo) returnTo.focus();
    else {
      const items = opts.collection?.() || [];
      const have = items.filter((x) => x.seen).length;
      $('collCount').textContent = `${have} / ${items.length} tür`;
      const grid = $('collGrid');
      grid.innerHTML = items.map((x) => x.seen
        ? `<li class="seen${x.invasive ? ' inv' : ''}"><button type="button" data-species="${esc(x.id)}"><i style="background:${esc(x.color)}"></i><b>${esc(x.name)}</b><em>${esc(x.latin)}</em><small>${[x.first, x.site, x.count > 1 ? `${x.count} dalış` : ''].filter(Boolean).map(esc).join(' · ')}</small></button></li>`
        : `<li class="unseen"><i></i><b>? ? ?</b><em>${x.invasive ? 'istilacı tür' : 'henüz görülmedi'}</em></li>`).join('');
      const seen = new Map(items.filter((x) => x.seen).map((x) => [x.id, x]));
      grid.querySelectorAll('[data-species]').forEach((button) => {
        button.onclick = () => { sfx('select'); speciesDetail(seen.get(button.dataset.species), button); };
      });
      grid.scrollTop = 0;
    }
    nav(`${K('Esc')} Geri`);
  }

  function speciesDetail(item, button) {
    const sp = ALL_SPECIES[item.id];
    const photo = SPECIES_PHOTOS[item.id];
    $('speciesName').textContent = item.name;
    $('speciesMeta').innerHTML = `<i>${esc(item.latin)}</i>${item.invasive ? ' · İstilacı tür' : ''} · Oyunda ${sp.depth.join('–')} m`;
    $('speciesNote').textContent = item.note;
    $('speciesGame').src = `images/species/sim/${item.id}.webp`;
    $('speciesGame').alt = `${item.name} · Scuba Sim su altı görünümü`;
    $('speciesWildFigure').classList.toggle('hidden', !photo);
    if (photo) {
      $('speciesWild').src = `images/species/wild/${item.id}.webp`;
      $('speciesWild').alt = `${item.name} doğal ortamında`;
      $('speciesCredit').innerHTML = `<a href="${esc(photo.source)}" target="_blank" rel="noopener noreferrer" aria-label="${esc(photo.author)} · Fotoğraf kaynağı">${esc(photo.author)}</a> · <a href="${esc(photo.licenseUrl)}" target="_blank" rel="noopener noreferrer">${esc(photo.license)}</a> · Boyutlandırıldı`;
    }
    show('species');
    back = () => collection(button);
    list = null;
    document.querySelector('.species-detail').scrollTop = 0;
    $('speciesName').focus();
    nav(`${K('Esc')} Koleksiyona dön`);
  }

  // ---------------- Kontroller
  function controls(from) {
    show('controls');
    back = from === 'pause' ? pause : title;
    list = null;
    nav(`${K('Esc')} Geri`);
  }

  // ---------------- Duraklat
  function pause() {
    show('pause');
    back = () => opts.onResume();
    list = new List($('pauseList'), [
      { label: 'Devam Et', action: () => opts.onResume() },
      { label: 'Ayarlar', action: () => settings('pause') },
      { label: 'Kontroller', action: () => controls('pause') },
      { label: 'Dalışı Bitir', action: () => opts.onEndDive() },
      { label: opts.fromEditor?.() ? 'Editöre Dön' : 'Ana Menü', action: () => opts.onMainMenu() },
    ], sfx);
    nav(`${K('↑')}${K('↓')} Seç &nbsp; ${K('Enter')} Onayla &nbsp; ${K('Esc')} Devam`);
  }

  // Site ekranındaki ok düğmeleri
  $('sitePrev').onclick = () => stepSite(-1);
  $('siteNext').onclick = () => stepSite(1);
  $('siteGo').onclick = confirmSite;
  // Dokunmatik: dalış noktası ekranında yatay kaydırma noktayı değiştirir
  {
    let start = null;
    const el = $('s-sites');
    el.addEventListener('pointerdown', (e) => { if (e.pointerType === 'touch' && !e.target.closest('button')) start = viewPoint(e); });
    el.addEventListener('pointerup', (e) => {
      if (!start) return;
      const { x, y } = viewPoint(e), dx = x - start.x, dy = y - start.y;
      start = null;
      if (Math.abs(dx) > 50 && Math.abs(dx) > Math.abs(dy) * 1.5) stepSite(dx < 0 ? 1 : -1);
    });
  }
  $('toEditor').onclick = () => { sfx('back'); opts.onEditor(); };
  document.querySelectorAll('[data-back]').forEach((b) => (b.onclick = () => { sfx('back'); back?.(); }));

  function key(e) {
    if (!cur) return false;
    if (e.code === 'Escape' || e.code === 'Backspace') {
      if (back) { sfx('back'); back(); }
      return true;
    }
    if (cur === 'sites') {
      if (e.code === 'ArrowLeft' || e.code === 'KeyA') stepSite(-1);
      else if (e.code === 'ArrowRight' || e.code === 'KeyD') stepSite(1);
      else if (e.code === 'ArrowUp' || e.code === 'KeyW') stepRegion(-1);
      else if (e.code === 'ArrowDown' || e.code === 'KeyS') stepRegion(1);
      else if (e.code === 'Enter' || e.code === 'Space') confirmSite();
      else return false;
      return true;
    }
    return list ? list.key(e.code) : false;
  }

  return {
    title, sites, gear, settings, controls, pause, key, collection,
    refreshSite: () => { if (cur === 'sites') renderSite(); },
    close: () => { show(null); list = null; back = null; },
    get screen() { return cur; },
  };
}
