// Minimal, bağlama duyarlı HUD: yalnız gerektiğinde beliren komut balonu, kısa olay bandı,
// zaman hızlandırma, bölge başlık kartı ve sol altta durum kümesi (derinlik hep silik;
// BC, hava ve kulak göstergeleri yalnız ilgili anda belirir).
const $ = (id) => document.getElementById(id);

export class Hud {
  constructor() {
    this.el = {};
    for (const id of ['hud', 'prompt', 'banner', 'warp', 'titleCard', 'tcKind', 'tcName', 'lockHint',
      'status', 'depthBox', 'depthVal', 'vsRow', 'vsVal', 'infoRow', 'gBC', 'bcFill', 'bcPct', 'trimDot',
      'gAir', 'airFill', 'airVal', 'gEar', 'earFill', 'earTxt',
      'spotRing', 'spotArc', 'specCard', 'scSwatch', 'scKind', 'scName', 'scLatin', 'scNote']) this.el[id] = $(id);
    this.specTimer = 0;
    this.vis = { bc: 0, air: 0, ear: 0 };
    this.cache = {};
    this.depthAlpha = 0.5;
    this.curPrompt = null;
    this.bannerTimer = 0;
    this.bannerSeen = new Map();
  }

  show(on) { this.el.hud.classList.toggle('hidden', !on); if (!on) this.prompt(null); }

  keyHtml(k) { return k.split('+').map((x) => `<span class="key">${x}</span>`).join('<i class="plus">+</i>'); }

  /** p: { key, text, level: 'info'|'warn'|'crit' } veya null */
  prompt(p) {
    const id = p ? `${p.key}|${p.text}|${p.key2}|${p.text2}|${p.level}` : null;
    if (id === this.curPrompt) return;
    this.curPrompt = id;
    const el = this.el.prompt;
    if (!p) { el.classList.remove('on'); return; }
    el.className = 'pill on ' + (p.level || 'info');
    el.innerHTML = (p.key ? this.keyHtml(p.key) : '') + `<span>${p.text}</span>`
      + (p.key2 ? `<i class="sep"></i>${this.keyHtml(p.key2)}<span>${p.text2}</span>` : '');
  }

  /** Kısa olay bandı (aynı anahtar kısa sürede tekrar gösterilmez) */
  banner(key, text, level = 'info', dur = 2.8) {
    const now = performance.now();
    if (now - (this.bannerSeen.get(key) || -1e9) < 8000) return;
    this.bannerSeen.set(key, now);
    const el = this.el.banner;
    el.className = 'banner ' + level;
    el.textContent = text;
    void el.offsetWidth;
    el.classList.add('on');
    this.bannerTimer = dur;
  }

  setWarp(x) { this.el.warp.classList.toggle('on', x > 1); }

  /** Bir göstergeyi kısa süreliğine göster (sn) */
  ping(name, secs) { this.vis[name] = Math.max(this.vis[name], secs); }

  _set(key, el, fn, val) {
    if (this.cache[key] === val) return;
    this.cache[key] = val;
    fn(el, val);
  }

  /**
   * s: null (gizle) veya { dim, depth, rate, info:{text,level}|null,
   *   bc:{frac, net, mode:'in'|'out'|''}, air:{p, frac, level, force}, ear:{frac, level, force} }
   */
  status(s) {
    const e = this.el;
    if (!s) { this._set('st', e.status, (el, v) => { el.className = v; }, ''); return; }
    this._set('st', e.status, (el, v) => { el.className = v; }, s.dim ? 'on dim' : 'on');

    // Derinlik: her zaman; değişim/uyarı anında belirginleşir
    this._set('dv', e.depthVal, (el, v) => { el.textContent = v; }, s.depth.toFixed(1));
    const ar = Math.abs(s.rate);
    const vsOn = ar >= 3;
    const vsCls = 'vs' + (vsOn ? ' on' : '') + (s.rate < 0 ? ' down' : '') + (s.rate > 10 ? ' bad' : s.rate > 8 ? ' warn' : '');
    this._set('vsc', e.vsRow, (el, v) => { el.className = v; }, vsCls);
    if (vsOn) this._set('vsv', e.vsVal, (el, v) => { el.textContent = v; }, `${Math.round(ar)} m/dk`);
    const info = s.info;
    this._set('inf', e.infoRow, (el, v) => { el.className = 'info' + (v ? ' on ' + info.level : ''); if (v) el.textContent = v; }, info ? info.text : '');
    const anyGauge = this.vis.bc > 0 || this.vis.air > 0 || this.vis.ear > 0 || s.air.force || s.ear.force;
    const target = vsOn || info || anyGauge ? 0.95 : 0.5;
    this.depthAlpha += (target - this.depthAlpha) * 0.08;
    e.depthBox.style.opacity = this.depthAlpha.toFixed(2);

    // BC: doluluk, akış yönü ve denge noktası (+ yükseliyor / − batıyor)
    const bc = s.bc;
    this._set('bcOn', e.gBC, (el, v) => { el.className = v; }, 'gauge' + (this.vis.bc > 0 ? ' on' : '') + (bc.mode ? ' ' + bc.mode : ''));
    this._set('bcF', e.bcFill, (el, v) => { el.style.transform = `scaleY(${v})`; }, Math.max(0.02, Math.min(1, bc.frac)).toFixed(3));
    this._set('bcP', e.bcPct, (el, v) => { el.textContent = v; }, String(Math.round(bc.frac * 100)));
    const tn = Math.max(-1, Math.min(1, bc.net / 3));
    this._set('trim', e.trimDot, (el, v) => { el.style.top = `${50 - v * 46}%`; el.className = v > 0.08 ? 'up' : v < -0.08 ? 'down' : ''; }, tn.toFixed(2));

    // Hava
    const air = s.air;
    this._set('airOn', e.gAir, (el, v) => { el.className = v; }, 'gauge' + (this.vis.air > 0 || air.force ? ' on' : '') + (air.level ? ' ' + air.level : ''));
    this._set('airF', e.airFill, (el, v) => { el.style.transform = `scaleY(${v})`; }, Math.max(0, Math.min(1, air.frac)).toFixed(3));
    this._set('airV', e.airVal, (el, v) => { el.textContent = v; }, String(Math.round(air.p)));

    // Kulak basınç farkı
    const ear = s.ear;
    this._set('earOn', e.gEar, (el, v) => { el.className = v; }, 'gauge' + (this.vis.ear > 0 || ear.force ? ' on' : '') + (ear.level ? ' ' + ear.level : ''));
    this._set('earF', e.earFill, (el, v) => { el.style.transform = `scaleY(${v})`; }, Math.max(0, Math.min(1, ear.frac)).toFixed(3));
  }

  titleCard(kind, name) {
    this.el.tcKind.textContent = kind;
    this.el.tcName.textContent = name;
    this.titleCardOpacity(0);
    this.el.titleCard.classList.remove('hidden');
  }

  titleCardOpacity(opacity) { this.el.titleCard.style.opacity = opacity; }
  hideTitleCard() { this.el.titleCard.classList.add('hidden'); }

  /** Canlı tanıma odak halkası (0..1; 0 iken gizli) */
  spotProgress(p) {
    const ring = this.el.spotRing, arc = this.el.spotArc;
    if (!ring || !arc) return;
    const on = p > 0.02 && p < 1;
    ring.classList.toggle('on', on);
    if (on) arc.style.strokeDashoffset = (87.96 * (1 - Math.min(1, p))).toFixed(2);
  }

  /** Tür kimlik kartı (info: species.js speciesInfo) — fresh: koleksiyona ilk kez giriyor */
  species(info, fresh) {
    this.spotProgress(0);
    const e = this.el;
    if (!e.specCard || !info) return;
    e.scSwatch.style.background = info.color;
    e.scKind.textContent = fresh ? 'Yeni tür · koleksiyona eklendi' : 'Tür tanındı';
    e.scName.textContent = info.name + (info.invasive ? ' · istilacı' : '');
    e.scLatin.textContent = info.latin;
    e.scNote.textContent = info.note;
    e.specCard.className = 'spec-card' + (info.invasive ? ' inv' : '') + (fresh ? ' fresh' : '');
    void e.specCard.offsetWidth;
    e.specCard.classList.add('on');
    this.specTimer = 7;
  }

  lockHint(on) { this.el.lockHint.classList.toggle('on', on); }

  update(dt) {
    for (const k in this.vis) this.vis[k] = Math.max(0, this.vis[k] - dt);
    if (this.specTimer > 0) {
      this.specTimer -= dt;
      if (this.specTimer <= 0) this.el.specCard?.classList.remove('on');
    }
    if (this.bannerTimer > 0) {
      this.bannerTimer -= dt;
      if (this.bannerTimer <= 0) this.el.banner.classList.remove('on');
    }
  }

  reset() {
    this.prompt(null);
    this.spotProgress(0);
    this.specTimer = 0;
    this.el.specCard?.classList.remove('on');
    this.el.banner.classList.remove('on');
    this.bannerSeen.clear();
    this.setWarp(1);
    for (const k in this.vis) this.vis[k] = 0;
    this.status(null);
  }
}
