// Başlangıç ekranı, harita kartları ve önizlemeler, bağlam menüsü, taslak kurtarma ve gezinme rehberi.
import * as M from '../maps/core.js';
import { APP_NAME, GAME_NAME } from '../brand.js';
import { isMobile, viewPoint, viewRect } from '../device.js';
import { storage } from '../storage.js';
import { $, esc, trLow, MOD, LOGO, ICON, ico, ALL_TOOLS, RECENT_KEY, ONBOARD_KEY } from './constants.js';

export function createWelcome(ctx) {
  function recent() {
    try { return JSON.parse(localStorage.getItem(RECENT_KEY) || '[]').filter((x) => typeof x === 'string'); } catch { return []; }
  }
  function pushRecent(id) {
    try { localStorage.setItem(RECENT_KEY, JSON.stringify([id, ...recent().filter((x) => x !== id)].slice(0, 8))); } catch { /* yok say */ }
  }

  // ------------------------------------------------------------------ taslak kurtarma
  function writeDraft() {
    const map = ctx.getMap();
    if (!map || !ctx.isDirty()) return;
    storage.putDraft({ at: Date.now(), onDisk: ctx.isOnDisk(), data: M.encode(map) }).catch(() => { /* kota dolu */ });
  }
  async function readDraft() {
    try {
      const d = await storage.getDraft();
      return d?.data?.format === M.FORMAT ? d : null;
    } catch { return null; }
  }
  function clearDraft() { return storage.clearDraft().catch(() => { /* yok say */ }); }
  async function restoreDraft() {
    const d = await readDraft();
    if (!d) return renderWelcome();
    try {
      const m = M.decode(d.data);
      ctx.load(m, !!d.onDisk);
      ctx.setDirty(true);
      ctx.setMeta();
      ctx.toast(`${m.name} taslağı geri yüklendi — saklamak için Kaydet`, 'good');
    } catch (err) {
      ctx.toast('Taslak okunamadı: ' + err.message, 'bad');
      await clearDraft();
      renderWelcome();
    }
  }

  // ------------------------------------------------------------------ harita kartı menüsü
  function cardMenu(id, at) {
    const root = ctx.getRoot();
    const m = ctx.getMapList().find((x) => x.id === id), ctxEl = $('#edCtx', root);
    if (!m) return;
    ctxEl.innerHTML = `<button data-ctx="open" data-id="${esc(id)}">Aç</button>`
      + `<button data-ctx="briefTour" data-id="${esc(id)}">Brifing turu</button>`
      + `<button data-ctx="briefCard" data-id="${esc(id)}">Brifing kartı (PNG / PDF)</button>`
      + `<div class="ed-msep"></div>`
      + `<button data-ctx="copy" data-id="${esc(id)}">Kopyasını oluştur</button>`
      + `<button data-ctx="export" data-id="${esc(id)}">Bilgisayara indir (.json)</button>`
      + (!m.official || !ctx.engine.staticHosting
        ? `<div class="ed-msep"></div>${!m.official ? `<button data-ctx="rename" data-id="${esc(id)}">Yeniden adlandır…</button>` : ''}<button class="danger" data-ctx="del" data-id="${esc(id)}">${m.official ? ico(ICON.lock) : ''}Sil…</button>`
        : '');
    ctxEl.classList.remove('hidden');
    const r = viewRect(ctxEl);
    ctxEl.style.left = Math.min(at.left, document.body.clientWidth - r.width - 8) + 'px';
    ctxEl.style.top = Math.min(at.bottom + 4, document.body.clientHeight - r.height - 8) + 'px';
  }

  async function ctxAction(a, id) {
    ctx.closeMenu();
    const meta = ctx.getMapList().find((x) => x.id === id);
    if (a === 'open') return ctx.openById(id);
    if (a === 'briefTour') return ctx.openById(id, { startBriefing: true });
    if (a === 'briefCard') return ctx.openBriefingCard({ name: meta?.name || id, load: () => ctx.engine.getMap(id) });
    try {
      const src = await ctx.engine.getMap(id);
      if (a === 'export') return ctx.downloadMap(src);
      if (a === 'copy') {
        const m = M.decode(M.encode(src));
        m.name = `${src.name} kopya`.slice(0, 48);
        m.id = await ctx.uniqueId(m.name);
        m.official = false;
        await ctx.engine.saveMap(m);
        ctx.toast(`${m.name} Çalışmalarım'a kaydedildi`, 'good');
        return renderWelcome();
      }
      if (a === 'rename' && !src.official) {
        ctx.modal(`<h3>Haritayı yeniden adlandır</h3>
          <label class="ed-field"><span>Yeni ad</span><input name="name" value="${esc(src.name)}" maxlength="48"></label>
          <div class="ed-actions"><button class="ed-go" data-a="ok">Kaydet</button><button class="ed-btn" data-close>Vazgeç</button></div>`, (md, close) => {
          const inp = md.querySelector('[name="name"]');
          const submit = async () => {
            const name = inp.value.trim().slice(0, 48);
            if (!name || name === src.name) { close(); return; }
            src.name = name;
            await ctx.engine.saveMap(src);
            close();
            ctx.toast(`Harita adı "${name}" yapıldı`, 'good');
            renderWelcome();
          };
          md.querySelector('[data-a="ok"]').onclick = submit;
          inp.addEventListener('keydown', (e) => { if (e.key === 'Enter') { e.preventDefault(); submit(); } });
          requestAnimationFrame(() => { inp.focus(); inp.select(); });
        });
        return;
      }
      if (a === 'del') {
        ctx.modal(`<h3>Harita silinsin mi?</h3><p><b>${esc(src.name)}</b> ${ctx.engine.staticHosting ? 'bu tarayıcıdan silinir.' : `${meta?.official ? 'resmî bir harita; silmek ana şifre ister. ' : ''}Dosya <code>maps/.trash</code> klasörüne taşınır, oradan geri alınabilir.`}</p>
          <div class="ed-actions"><button class="ed-go danger" data-a="del">Sil</button><button class="ed-btn" data-close>Vazgeç</button></div>`, (md, close) => {
          md.querySelector('[data-a="del"]').onclick = () => { close(); deleteFlow(id, !!meta?.official, renderWelcome); };
        });
      }
    } catch (err) { ctx.toast(err.message, 'bad'); }
  }

  async function deleteFlow(id, official, after) {
    const ask = (wrong) => ctx.passwordModal({
      title: 'Resmî haritayı sil', okLabel: 'Şifreyle sil', wrong,
      body: '<p>Resmî bir haritayı silmek ana şifre ister. Dosya <code>maps/.trash</code> klasörüne taşınır.</p>',
    }, (pw) => { ctx.setUnlockPw(pw); run(pw); });
    const run = async (password) => {
      try { await ctx.engine.deleteMap(id, { password }); } catch (err) {
        if (err.locked) { ctx.setUnlockPw(null); return ask(!!password); }
        return ctx.toast(err.message, 'bad');
      }
      if (ctx.getMap()?.id === id) { ctx.setOnDisk(false); ctx.setDirty(true); ctx.setMeta(); }
      ctx.toast('Harita çöp klasörüne taşındı (maps/.trash)');
      after?.();
    };
    if (official && !ctx.getUnlockPw()) return ask(false);
    run(ctx.getUnlockPw());
  }

  // ------------------------------------------------------------------ başlangıç ekranı
  async function renderWelcome() {
    const root = ctx.getRoot();
    const el = $('#edWelcome', root);
    let list = [];
    try { list = await ctx.engine.listMaps(); } catch { /* sunucu yok */ }
    if (ctx.getMap()) return;
    ctx.setMapList(list);
    ctx.checkServer();
    const byId = new Map(list.map((m) => [m.id, m]));
    const { regions, work } = ctx.groupMaps(list);
    const card = (m) => `<div class="ew-card" data-openmap="${esc(m.id)}" data-q="${esc(trLow(`${m.name} ${m.kind || ''} ${M.regionLabel(m.region)}`))}" title="${esc(m.name)} — aç" role="button" tabindex="0">
        <img class="ew-thumb" width="${M.MAP_CARD_SIZE}" height="${M.MAP_CARD_SIZE}" alt="" decoding="async"${m.thumb ? ` src="${esc(m.thumb)}"` : ''} data-thumb="${esc(m.id)}">
        <button class="ew-more" data-cardmenu="${esc(m.id)}" title="Seçenekler" aria-label="${esc(m.name)} seçenekleri">${ico(ICON.more)}</button>
        <b>${m.official ? `<i class="ed-lk">${ico(ICON.lock)}</i>` : ''}${esc(m.name)}</b>
        <small>${esc(m.kind || 'Harita')} · ${m.size} m${m.official ? '' : ` · ${esc(M.regionLabel(m.region))}`}${m.updated ? ` · ${new Date(m.updated).toLocaleDateString('tr')}` : ''}</small></div>`;
    const grid = (ms, empty) => (ms.length ? `<div class="ew-grid">${ms.map(card).join('')}</div>` : `<p class="ew-empty">${empty}</p>`);
    const rec = recent().map((id) => byId.get(id)).filter(Boolean).slice(0, 6);
    const d = await readDraft();
    if (ctx.getMap()) return;
    el.innerHTML = `<div class="ew-panel">
      <header class="ew-head"><span class="ew-logo">${LOGO}</span><h1>${APP_NAME}</h1>${isMobile ? `<button class="ew-search" data-act="palette" aria-label="Ara">${ico(ICON.search)}<span>Ara</span></button>` : ''}</header>
      ${d ? `<div class="ew-draft"><span class="ed-dot warn"></span><span><b>Kaydedilmemiş taslak:</b> ${esc(d.data.name)} · ${new Date(d.at).toLocaleString('tr', { dateStyle: 'short', timeStyle: 'short' })}</span><button class="ed-go" data-act="draftRestore">Geri yükle</button><button class="ed-btn" data-act="draftDrop">Sil</button></div>` : ''}
      <div class="ew-cols">
        <div class="ew-side">
          <h2>Başlat</h2>
          <button class="ew-act ew-sim" data-act="menu" title="${GAME_NAME} dalış simülasyonu: dalışa başla, dalış noktaları, ayarlar, kontroller">${ico(ICON.diver)}<span><b>Simülasyona git</b><small>${GAME_NAME} dalış simülasyonu</small></span></button>
          <button class="ew-act" data-act="new">${ico(ICON.plus)}<span><b>Yeni harita</b><small>Boş ya da şablondan</small></span></button>
          <button class="ew-act" data-act="import">${ico(ICON.upload)}<span><b>Bilgisayardan yükle</b><small>.json dosyası, sürükle-bırak da olur</small></span></button>
          <h2>Son açılanlar</h2>
          ${rec.length ? `<ul class="ew-recent">${rec.map((m) => `<li><button data-openmap="${esc(m.id)}"><b>${esc(m.name)}</b><small>${m.official ? esc(M.regionLabel(m.region)) : 'Çalışmalarım'}</small></button></li>`).join('')}</ul>` : '<p class="ew-empty">Henüz açılan harita yok.</p>'}
          <p class="ew-keys"><kbd>${MOD}K</kbd> komut paleti · <kbd>?</kbd> kısayollar</p>
        </div>
        <div class="ew-maps">
          <h2>Resmî haritalar <small>${ctx.engine.staticHosting ? 'kilitli · kopyasını tarayıcına kaydedebilirsin' : 'kilitli · kopyasını kaydedebilir ya da ana şifreyle düzenleyebilirsin'}</small></h2>
          ${regions.map(([r, ms]) => `<section class="ew-sec"><h3>${esc(M.regionLabel(r || null))}<small>${ms.length}</small></h3>${grid(ms, 'Bu bölgede henüz resmî harita yok.')}</section>`).join('')}
          <h2>Çalışmalarım <small>${work.length}</small></h2>
          <section class="ew-sec">${grid(work, 'Kopyaladığın ya da yeni oluşturduğun haritalar burada durur.')}</section>
        </div>
      </div>
    </div>`;
    el.querySelectorAll('.ew-card').forEach((c) => {
      c.addEventListener('contextmenu', (e) => { e.preventDefault(); const { x, y } = viewPoint(e); cardMenu(c.dataset.openmap, { left: x, bottom: y }); });
      c.addEventListener('keydown', (e) => { if (e.key === 'Enter') { e.stopPropagation(); ctx.openById(c.dataset.openmap); } });
    });
    // Önizlemeler: statik pakette maps/thumbs/<id>.png doğrudan gelir (0 JSON); diğerleri IDB önbelleğinden,
    // henüz üretilmemiş olanlar bir kez çizilip IDB'ye kaydedilir.
    for (const imgEl of el.querySelectorAll('img[data-thumb]')) {
      if (imgEl.getAttribute('src')) continue;
      const id = imgEl.dataset.thumb;
      const meta = byId.get(id);
      try {
        const cached = await storage.getThumb(id);
        if (ctx.getMap() || !imgEl.isConnected) return;
        if (cached?.data && cached.size === M.MAP_CARD_SIZE && (!meta?.updated || cached.updated === meta.updated)) {
          imgEl.src = cached.data;
          continue;
        }
        const m = await ctx.engine.getMap(id);
        if (ctx.getMap() || !imgEl.isConnected) return;
        const url = ctx.engine.renderThumbDataUrl(m);
        imgEl.src = url;
        storage.putThumb(id, url, meta?.updated || m.updated || null, M.MAP_CARD_SIZE).catch(() => {});
      } catch { /* bozuk dosya */ }
      await new Promise((r) => setTimeout(r, 0));
    }
  }

  // ------------------------------------------------------------------ gezinme rehberi (onboarding)
  const onboardHidden = () => { try { return localStorage.getItem(ONBOARD_KEY) === '1'; } catch { return false; } };
  function showOnboarding(force = false) {
    const root = ctx.getRoot();
    if (!force && onboardHidden()) return;
    if (!$('#edModal', root).classList.contains('hidden')) return;
    const keys = (s) => s.split(' ').map((x) => `<kbd>${esc(x)}</kbd>`).join('<i>+</i>');
    const alt = (s) => s.split(' / ').map(keys).join('<i>/</i>');
    const mouse = (b) => `<svg class="ed-ob-mouse" viewBox="0 0 16 22" aria-hidden="true"><rect x="1" y="1" width="14" height="20" rx="7"/><path d="M8 1v8M1 9h14"/>`
      + (b === 'l' ? '<path class="on" d="M8 1.2A6.8 6.8 0 0 0 1.2 8v1h6.8z"/>' : b === 'r' ? '<path class="on" d="M8 1.2A6.8 6.8 0 0 1 14.8 8v1H8z"/>' : '')
      + `<rect class="${b === 'w' ? 'on' : ''}" x="6.6" y="3.5" width="2.8" height="4.2" rx="1.4"/></svg>`;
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
    ctx.modal(`<div class="ed-ob-head">${LOGO}<div class="ed-ob-title"><h3>Haritada gezinme</h3><p>${esc(ctx.getMap()?.name || '')} · temel ${isMobile ? 'dokunma' : 'kamera ve görünüm'} kontrolleri</p></div>
        <label class="ed-ob-switch" title="Kapalıyken bu rehber haritaya girerken açılmaz. Yardım › Gezinme rehberi ile yine açabilirsin.">
          <span>Açılışta göster</span><input type="checkbox" data-a="show" ${onboardHidden() ? '' : 'checked'}><i aria-hidden="true"></i></label>
        <button class="ed-ob-x" data-a="ok" aria-label="Kapat" title="Kapat (Esc)">${ico(ICON.close)}</button></div>
      <div class="ed-ob-cols">${groups.map(([g, items]) => `<section><h4>${g}</h4>${items.map(row).join('')}</section>`).join('')}</div>
      <div class="ed-ob-foot">${isMobile ? '<span></span>' : '<button class="ed-ob-link" data-a="all"><kbd>?</kbd> Tüm kısayollar</button>'}<button class="ed-go" data-a="ok">Başla</button></div>`, (md, close) => {
      md.querySelectorAll('[data-a="ok"]').forEach((b) => (b.onclick = close));
      const all = md.querySelector('[data-a="all"]');
      if (all) all.onclick = () => { close(); ctx.shortcutsDialog(); };
      md.querySelector('[data-a="show"]').onchange = (e) => {
        try { if (e.target.checked) localStorage.removeItem(ONBOARD_KEY); else localStorage.setItem(ONBOARD_KEY, '1'); } catch { /* özel pencere */ }
        ctx.toast(e.target.checked ? 'Gezinme rehberi her harita açılışında görünecek' : `Gezinme rehberi kapatıldı · ${isMobile ? '⋯ menüsünden' : 'Yardım menüsünden'} açabilirsin`);
      };
    }, 'ed-ob');
    $('#edModal', root).querySelector('.ed-ob-foot .ed-go')?.focus();
  }

  return { recent, pushRecent, writeDraft, readDraft, clearDraft, restoreDraft, cardMenu, ctxAction, deleteFlow, renderWelcome, showOnboarding };
}
