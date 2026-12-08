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
  let collFilter = 'all', collItems = [], guideMode = false;
  let detailList = [], detailIdx = -1, wildPhotos = [], wildIdx = 0, lbItems = [], lbIdx = -1;

  const M = !!opts.mobile;   // dokunmatik: klavye ipuçları gizli, satırlara dokunulur
  const nav = (html) => { $('navHints').innerHTML = M ? '' : html; };
  if (M) $('toEditor').querySelector('b').textContent = 'Ana Ekrana Dön';
  const K = (k) => `<span class="key">${k}</span>`;

  function show(name) {
    for (const s of screens) $('s-' + s).classList.toggle('hidden', s !== name);
    $('ui').classList.toggle('hidden', !name);
    $('ui').dataset.screen = name || '';
    cur = name;
    opts.onScreen?.(name);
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
    cfg.visibility = null;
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
    const defVis = () => Math.max(4, Math.min(60, Math.round(SITES[cfg.site]?.visibility || 20)));
    const curVis = () => (Number.isFinite(cfg.visibility) ? cfg.visibility : defVis());
    const stepVis = (d) => {
      const dv = defVis(), c = curVis();
      let next = Math.max(4, Math.min(60, c + d * 2));
      if ((d > 0 && c < dv && next >= dv) || (d < 0 && c > dv && next <= dv)) next = dv;
      cfg.visibility = next === dv ? null : next;
      opts.save();
    };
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
      {
        label: 'Görüş', choice: true,
        display: () => {
          const v = curVis(), dv = defVis();
          return `${v} m${v === dv ? '<small>harita</small>' : `<small>harita ${dv} m</small>`}`;
        },
        change: (d) => stepVis(d),
      },
      {
        label: 'Rota', choice: true,
        display: () => (cfg.freeDive ? 'Serbest<small>rotasız</small>' : 'Planlı'),
        change: () => { cfg.freeDive = !cfg.freeDive; opts.save(); },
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

  // ---------------- Tür koleksiyonu
  function photoList(id) {
    const raw = SPECIES_PHOTOS[id];
    if (!raw) return [];
    return Array.isArray(raw) ? raw : [{ file: `images/species/wild/${id}.webp`, ...raw }];
  }

  function formatCredit(p) {
    if (!p) return '';
    const who = p.author
      ? `<a href="${esc(p.source)}" target="_blank" rel="noopener noreferrer" aria-label="${esc(p.author)} · Fotoğraf kaynağı">${esc(p.author)}</a>`
      : `<a href="${esc(p.source)}" target="_blank" rel="noopener noreferrer">Kamu malı</a>`;
    const lic = `<a href="${esc(p.licenseUrl)}" target="_blank" rel="noopener noreferrer">${esc(p.license)}</a>`;
    return `${who} · ${lic}`;
  }

  function renderCollectionGrid() {
    const filtered = collItems.filter((x) => {
      if (collFilter === 'seen') return x.seen;
      if (collFilter === 'invasive') return x.invasive;
      if (collFilter === 'night') return x.active === 'night' || x.active === 'both';
      return true;
    });
    const grid = $('collGrid');
    if (!filtered.length) {
      grid.innerHTML = `<li class="coll-empty">Bu filtrede henüz tür yok.</li>`;
      return;
    }
    grid.innerHTML = filtered.map((x) => {
      if (x.seen || guideMode) {
        const thumb = photoList(x.id)[0]?.file || `images/species/sim/${x.id}.webp`;
        const meta = x.seen
          ? [x.first, x.site, x.count > 1 ? `${x.count} dalış` : ''].filter(Boolean).map(esc).join(' · ')
          : 'Henüz görülmedi';
        const cls = (x.seen ? 'seen' : 'seen unseen-open') + (x.invasive ? ' inv' : '');
        return `<li class="${cls}"><button type="button" data-species="${esc(x.id)}"><img class="coll-thumb" src="${esc(thumb)}" width="58" height="42" loading="lazy" decoding="async" alt=""><b>${esc(x.name)}</b><em>${esc(x.latin)}</em><small>${meta}</small></button></li>`;
      }
      const hint = [x.habitatLabel, x.activeLabel, x.invasive ? 'İstilacı' : ''].filter(Boolean).map(esc).join(' · ');
      return `<li class="unseen${x.invasive ? ' inv' : ''}"><span class="coll-q" aria-hidden="true">?</span><b>? ? ?</b><em>${hint || 'henüz görülmedi'}</em></li>`;
    }).join('');
    const browseList = filtered.filter((x) => x.seen || guideMode);
    const byId = new Map(browseList.map((x) => [x.id, x]));
    grid.querySelectorAll('[data-species]').forEach((button) => {
      button.onclick = () => {
        sfx('select');
        const item = byId.get(button.dataset.species);
        speciesDetail(item, { returnBtn: button, listItems: browseList });
      };
    });
  }

  const GUIDE_TIP_KEY = 'derinlik.rehberIpucu.v1';
  const hideGuideTip = (persist = true) => {
    $('collGuideTip')?.classList.add('hidden');
    if (persist) { try { localStorage.setItem(GUIDE_TIP_KEY, '1'); } catch { /* yok */ } }
  };
  const maybeShowGuideTip = () => {
    const tip = $('collGuideTip');
    if (!tip || guideMode) return;
    const allSeen = collItems.length > 0 && collItems.every((x) => x.seen);
    if (allSeen) return;
    let dismissed = false;
    try { dismissed = localStorage.getItem(GUIDE_TIP_KEY) === '1'; } catch { dismissed = false; }
    tip.classList.toggle('hidden', dismissed);
  };
  const setGuideMode = (on) => {
    guideMode = !!on;
    const b = $('collGuide');
    b.classList.toggle('on', guideMode);
    b.setAttribute('aria-pressed', guideMode ? 'true' : 'false');
    hideGuideTip(true);
    renderCollectionGrid();
  };
  $('collGuide').onclick = () => {
    sfx('move');
    setGuideMode(!guideMode);
  };
  $('collGuideTipOpen').onclick = () => { sfx('select'); setGuideMode(true); };
  $('collGuideTipOk').onclick = () => { sfx('move'); hideGuideTip(true); };

  $('collFilters').querySelectorAll('button[data-f]').forEach((btn) => {
    btn.onclick = () => {
      if (collFilter === btn.dataset.f) return;
      collFilter = btn.dataset.f;
      sfx('move');
      $('collFilters').querySelectorAll('button[data-f]').forEach((b) => {
        const on = b.dataset.f === collFilter;
        b.classList.toggle('on', on);
        b.setAttribute('aria-selected', on ? 'true' : 'false');
      });
      renderCollectionGrid();
      $('collGrid').scrollTop = 0;
    };
  });

  function collection(returnTo) {
    closeLightbox();
    show('collection');
    back = title;
    list = null;
    if (returnTo && returnTo.isConnected) returnTo.focus();
    else {
      collItems = opts.collection?.() || [];
      const have = collItems.filter((x) => x.seen).length;
      $('collCount').textContent = `${have} / ${collItems.length} tür`;
      renderCollectionGrid();
      $('collGrid').scrollTop = 0;
    }
    maybeShowGuideTip();
    nav(`${K('Esc')} Geri`);
  }

  function renderWildPhoto(item) {
    const hasWild = wildPhotos.length > 0;
    $('speciesWildFigure').classList.toggle('hidden', !hasWild);
    if (!hasWild) return;
    const p = wildPhotos[wildIdx];
    $('speciesWild').src = p.file;
    $('speciesWild').alt = `${item.name} doğal ortamında${p.caption ? ` (${p.caption})` : ''}`;
    $('speciesWildCap').textContent = p.caption ? `· ${p.caption}` : '';
    $('speciesCredit').innerHTML = formatCredit(p);
    const multi = wildPhotos.length > 1;
    $('speciesWildPager').classList.toggle('hidden', !multi);
    if (multi) $('speciesWildIdx').textContent = `${wildIdx + 1} / ${wildPhotos.length}`;
  }

  function stepWildPhoto(d) {
    if (wildPhotos.length < 2 || detailIdx < 0) return;
    wildIdx = (wildIdx + d + wildPhotos.length) % wildPhotos.length;
    sfx('move');
    renderWildPhoto(detailList[detailIdx]);
  }

  function openLightbox(idx) {
    if (!lbItems.length) return;
    lbIdx = (idx + lbItems.length) % lbItems.length;
    const curImg = lbItems[lbIdx];
    $('lbImg').src = curImg.src;
    $('lbImg').alt = curImg.alt;
    $('lbCaption').textContent = curImg.label;
    $('lbCredit').innerHTML = curImg.credit || '';
    const multi = lbItems.length > 1;
    $('lbPos').classList.toggle('hidden', !multi);
    if (multi) $('lbPos').textContent = `${lbIdx + 1} / ${lbItems.length}`;
    $('lbPrev').classList.toggle('hidden', !multi);
    $('lbNext').classList.toggle('hidden', !multi);
    $('speciesLightbox').classList.remove('hidden');
    $('lbClose').focus();
  }

  function closeLightbox() {
    if (lbIdx < 0) return;
    lbIdx = -1;
    $('speciesLightbox').classList.add('hidden');
  }

  function stepLightbox(d) {
    if (lbIdx < 0 || lbItems.length < 2) return;
    sfx('move');
    openLightbox(lbIdx + d);
  }

  function renderSpeciesView(item) {
    const sp = ALL_SPECIES[item.id];
    wildPhotos = photoList(item.id);
    wildIdx = 0;
    $('speciesName').textContent = item.name;
    const badges = [];
    if (item.invasive) badges.push('<span class="sp-badge inv">İstilacı</span>');
    if (item.cautionKind === 'venom') badges.push('<span class="sp-badge ven">Zehirli</span>');
    if (item.cautionKind === 'protect') badges.push('<span class="sp-badge pro">Koruma altında</span>');
    $('speciesBadges').innerHTML = badges.join('');
    $('speciesLatin').textContent = item.latin;

    const facts = [
      item.seas ? ['Türkiye', item.seas] : null,
      item.habitatLabel ? ['Ortam', item.habitatLabel] : null,
      item.activeLabel ? ['Zaman', item.activeLabel] : null,
      sp?.depth ? ['Derinlik', `${sp.depth[0]}–${sp.depth[1]} m`] : null,
      item.sizeCm ? ['Boy', item.sizeCm] : null,
    ].filter(Boolean);
    $('speciesFacts').innerHTML = facts.map(([k, v]) => `<span><b>${esc(k)}</b> ${esc(v)}</span>`).join('');
    $('speciesNote').textContent = item.detail || item.note;

    const caut = $('speciesCaution');
    caut.classList.toggle('hidden', !item.caution);
    if (item.caution) {
      caut.textContent = item.caution;
      caut.className = `species-caution ${item.cautionKind || 'venom'}`;
    }

    const simSrc = `images/species/sim/${item.id}.webp`;
    $('speciesGame').src = simSrc;
    $('speciesGame').alt = `${item.name} · Scuba Sim su altı görünümü`;
    renderWildPhoto(item);

    lbItems = [
      { src: simSrc, alt: `${item.name} · Oyunda`, label: `${item.name} · Oyunda`, credit: '' },
      ...wildPhotos.map((p, i) => ({
        src: p.file,
        alt: `${item.name} doğal ortamında`,
        label: `${item.name} · Doğada${p.caption ? ` (${p.caption})` : wildPhotos.length > 1 ? ` ${i + 1}/${wildPhotos.length}` : ''}`,
        credit: formatCredit(p),
      })),
    ];

    const logEl = $('speciesLog');
    const logParts = item.seen ? [
      item.first ? `İlk görüş: ${item.first}` : '',
      item.site || '',
      item.count > 1 ? `${item.count} dalışta görüldü` : '1 dalışta görüldü',
    ].filter(Boolean) : ['Henüz dalışta görülmedi'];
    logEl.classList.remove('hidden');
    logEl.textContent = logParts.join(' · ');

    const multiSp = detailList.length > 1;
    $('speciesNav').classList.toggle('hidden', !multiSp);
    if (multiSp) $('speciesPos').textContent = `${detailIdx + 1} / ${detailList.length}`;
    document.querySelector('.species-detail').scrollTop = 0;
  }

  function speciesDetail(item, { returnBtn = null, listItems = null, backLabel = '‹ KOLEKSİYON', onBack = null } = {}) {
    if (!item) return;
    closeLightbox();
    detailList = listItems?.length ? listItems : [item];
    detailIdx = Math.max(0, detailList.findIndex((x) => x.id === item.id));
    $('speciesBack').textContent = backLabel;
    renderSpeciesView(detailList[detailIdx]);
    show('species');
    back = onBack || (() => {
      const target = $('collGrid').querySelector(`[data-species="${detailList[detailIdx]?.id}"]`) || returnBtn;
      collection(target);
    });
    list = null;
    $('speciesName').focus();
    const hint = detailList.length > 1
      ? `${K('←')}${K('→')} Tür değiştir &nbsp; ${K('Esc')} Geri`
      : `${K('Esc')} Geri`;
    nav(hint);
  }

  function stepSpecies(d) {
    if (detailList.length < 2) return;
    detailIdx = (detailIdx + d + detailList.length) % detailList.length;
    sfx('move');
    renderSpeciesView(detailList[detailIdx]);
  }

  function openSpecies(id, { listIds = null, backLabel = '‹ RAPOR', onBack = null } = {}) {
    const all = opts.collection?.() || [];
    const byId = new Map(all.map((x) => [x.id, x]));
    const item = byId.get(id);
    if (!item) return;
    const listItems = listIds ? listIds.map((k) => byId.get(k)).filter(Boolean) : [item];
    speciesDetail(item, { listItems, backLabel, onBack });
  }

  $('speciesPrev').onclick = () => stepSpecies(-1);
  $('speciesNext').onclick = () => stepSpecies(1);
  $('speciesWildPrev').onclick = (e) => { e.stopPropagation(); stepWildPhoto(-1); };
  $('speciesWildNext').onclick = (e) => { e.stopPropagation(); stepWildPhoto(1); };
  $('speciesGameBtn').onclick = () => { sfx('select'); openLightbox(0); };
  $('speciesWildBtn').onclick = () => { sfx('select'); openLightbox(1 + wildIdx); };
  $('lbClose').onclick = () => { sfx('back'); closeLightbox(); };
  $('lbPrev').onclick = () => stepLightbox(-1);
  $('lbNext').onclick = () => stepLightbox(1);
  $('speciesLightbox').addEventListener('click', (e) => {
    if (e.target === $('speciesLightbox')) { sfx('back'); closeLightbox(); }
  });
  // Dokunmatik: tür detayında ve lightbox'ta sağ/sol geçiş + aşağıdan yukarı geri jesti
  {
    let start = null, swiped = false;
    const el = $('s-species'), detail = document.querySelector('.species-detail');
    el.addEventListener('pointerdown', (e) => {
      if (e.pointerType !== 'touch') return;
      if (e.target.closest('a, button:not(.species-photo-btn)')) return;
      const p = viewPoint(e);
      const atBottom = !detail || (detail.scrollTop + detail.clientHeight >= detail.scrollHeight - 8);
      start = { ...p, atBottom, inLb: lbIdx >= 0, id: e.pointerId };
      swiped = false;
    });
    el.addEventListener('pointerup', (e) => {
      if (!start || e.pointerId !== start.id) return;
      const { x, y } = viewPoint(e), dx = x - start.x, dy = y - start.y;
      const { atBottom, inLb } = start;
      start = null;
      if (inLb && lbIdx >= 0) {
        if (Math.abs(dx) > 48 && Math.abs(dx) > Math.abs(dy) * 1.25) {
          swiped = true; stepLightbox(dx < 0 ? 1 : -1);
        } else if (dy < -52 && Math.abs(dy) > Math.abs(dx) * 1.25) {
          swiped = true; sfx('back'); closeLightbox();
        }
        return;
      }
      if (Math.abs(dx) > 55 && Math.abs(dx) > Math.abs(dy) * 1.35) {
        swiped = true; stepSpecies(dx < 0 ? 1 : -1);
      } else if (dy < -65 && Math.abs(dy) > Math.abs(dx) * 1.35 && atBottom) {
        swiped = true; sfx('back'); back?.();
      }
    });
    el.addEventListener('pointercancel', () => { start = null; });
    el.addEventListener('click', (e) => {
      if (swiped) { swiped = false; e.preventDefault(); e.stopImmediatePropagation(); }
    }, true);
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

  // Site ekranındaki ok düğmeleri ve brifing kartı kısayolları
  $('sitePrev').onclick = () => stepSite(-1);
  $('siteNext').onclick = () => stepSite(1);
  $('siteGo').onclick = confirmSite;
  $('siteCard').onclick = () => { sfx('select'); opts.onBriefingCard?.(cfg.site); };
  $('gearCard').onclick = () => { sfx('select'); opts.onBriefingCard?.(cfg.site); };
  // Dokunmatik: dalış noktası ekranında yatay kaydırma noktayı, dikey kaydırma bölgeyi değiştirir
  {
    let start = null;
    const el = $('s-sites');
    el.addEventListener('pointerdown', (e) => { if (e.pointerType === 'touch' && !e.target.closest('button')) start = { ...viewPoint(e), id: e.pointerId }; });
    el.addEventListener('pointerup', (e) => {
      if (!start || e.pointerId !== start.id) return;
      const { x, y } = viewPoint(e), dx = x - start.x, dy = y - start.y;
      start = null;
      if (Math.abs(dx) > 50 && Math.abs(dx) > Math.abs(dy) * 1.4) stepSite(dx < 0 ? 1 : -1);
      else if (Math.abs(dy) > 55 && Math.abs(dy) > Math.abs(dx) * 1.4) stepRegion(dy < 0 ? 1 : -1);
    });
    el.addEventListener('pointercancel', () => { start = null; });
  }
  // Dokunmatik: sol kenardan sağa kaydırarak önceki menüye dön (koleksiyon, ekipman, ayarlar, kontroller)
  {
    let edge = null;
    const uiEl = $('ui');
    uiEl.addEventListener('pointerdown', (e) => {
      if (e.pointerType !== 'touch' || !cur || cur === 'title' || cur === 'pause' || (cur === 'species' && lbIdx >= 0)) return;
      const p = viewPoint(e);
      if (p.x <= 34) edge = { ...p, id: e.pointerId };
    });
    uiEl.addEventListener('pointerup', (e) => {
      if (!edge || e.pointerId !== edge.id) return;
      const { x, y } = viewPoint(e), dx = x - edge.x, dy = y - edge.y;
      edge = null;
      if (dx > 65 && dx > Math.abs(dy) * 1.5 && back) { sfx('back'); back(); }
    });
    uiEl.addEventListener('pointercancel', () => { edge = null; });
  }
  $('toEditor').onclick = () => { sfx('back'); opts.onEditor(); };
  document.querySelectorAll('[data-back]').forEach((b) => (b.onclick = () => { sfx('back'); back?.(); }));

  function key(e) {
    if (!cur) return false;
    if (cur === 'species' && lbIdx >= 0) {
      if (e.code === 'Escape' || e.code === 'Backspace') { sfx('back'); closeLightbox(); return true; }
      if (e.code === 'ArrowLeft' || e.code === 'KeyA') { stepLightbox(-1); return true; }
      if (e.code === 'ArrowRight' || e.code === 'KeyD') { stepLightbox(1); return true; }
      return false;
    }
    if (e.code === 'Escape' || e.code === 'Backspace') {
      if (back) { sfx('back'); back(); }
      return true;
    }
    if (cur === 'species') {
      if (e.code === 'ArrowLeft' || e.code === 'KeyA') { stepSpecies(-1); return true; }
      if (e.code === 'ArrowRight' || e.code === 'KeyD') { stepSpecies(1); return true; }
      return false;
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
    title, sites, gear, settings, controls, pause, key, collection, openSpecies,
    refreshSite: () => { if (cur === 'sites') renderSite(); },
    close: () => { closeLightbox(); show(null); list = null; back = null; },
    get screen() { return cur; },
  };
}
