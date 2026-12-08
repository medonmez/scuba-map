// WebAudio ile tamamen sentezlenen ses: regülatör nefesi, kabarcıklar, BC, kulak, alarm, ortam.
export class AudioEngine {
  constructor() { this.ready = false; this.under = false; this.volume = 0.8; this.muted = false; }

  setVolume(v) {
    this.volume = v;
    if (this.ready) this.master.gain.setTargetAtTime(this.muted ? 0 : 0.9 * v, this.ctx.currentTime, 0.05);
  }

  /** Tüm sesi kapat/aç (harita editörü sessiz çalışır) */
  mute(on) {
    this.muted = !!on;
    this.setVolume(this.volume);
  }

  // Menü sesleri: yumuşak kabarcık tıkları
  ui(kind) {
    if (!this.ready) return;
    if (kind === 'move') this._blip(0, 520, 900, 0.06, 0.05, this.master);
    else if (kind === 'select') { this._blip(0, 260, 620, 0.12, 0.09, this.master); this._blip(0.05, 420, 980, 0.08, 0.05, this.master); }
    else if (kind === 'back') this._blip(0, 700, 300, 0.1, 0.06, this.master);
  }

  init() {
    if (this.ready) { this.ctx.resume(); return; }
    const ctx = this.ctx = new (window.AudioContext || window.webkitAudioContext)();
    this.ready = true;
    const sr = ctx.sampleRate;
    const mk = (secs, fn) => { const b = ctx.createBuffer(1, sr * secs, sr); const d = b.getChannelData(0); fn(d); return b; };
    this.white = mk(2, (d) => { for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1; });
    this.brown = mk(4, (d) => { let l = 0; for (let i = 0; i < d.length; i++) { l = (l + 0.02 * (Math.random() * 2 - 1)) / 1.02; d[i] = l * 3.5; } });
    // Mercan resifi çıtırtısı (karides şaklamaları)
    this.crackle = mk(4, (d) => { for (let k = 0; k < 520; k++) { const s = Math.floor(Math.random() * (d.length - 400)); const a = Math.random() ** 2; for (let i = 0; i < 60; i++) d[s + i] += (Math.random() * 2 - 1) * a * Math.exp(-i / 9); } });

    this.master = ctx.createGain(); this.master.gain.value = this.muted ? 0 : 0.9 * this.volume;
    this.master.connect(ctx.destination);
    // Kafa içi (regülatör, alarm, kulak) — su ile boğuklaşmaz
    this.head = ctx.createGain(); this.head.connect(this.master);
    this.headLP = ctx.createBiquadFilter(); this.headLP.type = 'lowpass'; this.headLP.frequency.value = 16000;
    this.headLP.connect(this.head);
    // Dünya sesleri — su altında boğuk
    this.worldLP = ctx.createBiquadFilter(); this.worldLP.type = 'lowpass'; this.worldLP.frequency.value = 18000;
    this.world = ctx.createGain(); this.worldLP.connect(this.world); this.world.connect(this.master);
    // Dalış bilgisayarı bipleri: bilekte, kulağa yakın; dünya seslerinin 900 Hz boğuk süzgecinden geçmez.
    // Su altında hafif boğulur (tiz kenar yumuşar) ama su uğultusunun üstünde kalacak kadar yükselir.
    this.pcLP = ctx.createBiquadFilter(); this.pcLP.type = 'lowpass'; this.pcLP.frequency.value = 16000;
    this.pcBus = ctx.createGain(); this.pcBus.gain.value = 1; this.pcLP.connect(this.pcBus); this.pcBus.connect(this.master);

    // Su altı ortam uğultusu
    this.uwAmb = this._loop(this.brown, 'lowpass', 260, 0.0, this.worldLP);
    this.reefAmb = this._loop(this.crackle, 'highpass', 2200, 0.0, this.worldLP);
    // Yüzey: dalgalar ve rüzgâr
    this.waveAmb = this._loop(this.brown, 'lowpass', 700, 0.0, this.worldLP);
    this.windAmb = this._loop(this.white, 'highpass', 1800, 0.0, this.worldLP);
    // Tekne motoru (rölanti)
    const eng = ctx.createOscillator(); eng.type = 'sawtooth'; eng.frequency.value = 36;
    const engLP = ctx.createBiquadFilter(); engLP.type = 'lowpass'; engLP.frequency.value = 140;
    this.engGain = ctx.createGain(); this.engGain.gain.value = 0;
    eng.connect(engLP); engLP.connect(this.engGain); this.engGain.connect(this.worldLP); eng.start();
    const engLfo = ctx.createOscillator(); engLfo.frequency.value = 7; const engLfoG = ctx.createGain(); engLfoG.gain.value = 3;
    engLfo.connect(engLfoG); engLfoG.connect(eng.frequency); engLfo.start();
    this.eng = eng; this.engLP = engLP; this.engLfo = engLfo;
    // Seyir hâlindeki teknenin pervanesi: su altında uzaktan duyulan tiz vızıltı (su sesi iyi taşır; 900 Hz boğuk süzgeçten geçmez)
    this.propBus = ctx.createGain(); this.propBus.gain.value = 0; this.propBus.connect(this.master);
    const prop = ctx.createOscillator(); prop.type = 'sawtooth'; prop.frequency.value = 110;
    const propBP = ctx.createBiquadFilter(); propBP.type = 'bandpass'; propBP.frequency.value = 520; propBP.Q.value = 1.4;
    const propToneG = ctx.createGain(); propToneG.gain.value = 0.5;
    prop.connect(propBP); propBP.connect(propToneG); propToneG.connect(this.propBus); prop.start();
    this.prop = prop;
    // Kavitasyon hışırtısı, pervane kanat hızında titreşir
    const hissG = ctx.createGain(); hissG.gain.value = 0.5; hissG.connect(this.propBus);
    this.propHiss = this._loop(this.white, 'bandpass', 2600, 0.35, hissG, 1.1);
    const blade = ctx.createOscillator(); blade.frequency.value = 18; const bladeG = ctx.createGain(); bladeG.gain.value = 0.3;
    blade.connect(bladeG); bladeG.connect(hissG.gain); blade.start();
    this.blade = blade;

    // Sürekli BC şişirme / boşaltma sesleri
    this.bcIn = this._loop(this.white, 'bandpass', 1300, 0, this.headLP, 2.5);
    this.bcOut = this._loop(this.brown, 'lowpass', 900, 0, this.headLP);
    // Kalp atışı zamanlayıcı
    this.nextBeat = 0;
    this.reefLevel = 0;
  }

  _loop(buf, type, freq, gain, dest, q = 0.7) {
    const s = this.ctx.createBufferSource(); s.buffer = buf; s.loop = true;
    s.loopStart = 0; s.playbackRate.value = 0.9 + Math.random() * 0.2;
    const f = this.ctx.createBiquadFilter(); f.type = type; f.frequency.value = freq; f.Q.value = q;
    const g = this.ctx.createGain(); g.gain.value = gain;
    s.connect(f); f.connect(g); g.connect(dest); s.start(0, Math.random() * 1.5);
    return { s, f, g };
  }

  _noiseBurst({ dur, gain, type = 'bandpass', f0 = 1500, f1 = f0, q = 0.8, attack = 0.05, dest = this.headLP, buf = this.white, when = 0 }) {
    const ctx = this.ctx, t = ctx.currentTime + when;
    const s = ctx.createBufferSource(); s.buffer = buf; s.loop = true;
    const f = ctx.createBiquadFilter(); f.type = type; f.Q.value = q;
    f.frequency.setValueAtTime(f0, t); f.frequency.linearRampToValueAtTime(f1, t + dur);
    const g = ctx.createGain();
    g.gain.setValueAtTime(0, t);
    g.gain.linearRampToValueAtTime(gain, t + attack);
    g.gain.setValueAtTime(gain, t + Math.max(attack, dur - 0.15));
    g.gain.linearRampToValueAtTime(0, t + dur);
    s.connect(f); f.connect(g); g.connect(dest);
    s.start(t, Math.random()); s.stop(t + dur + 0.05);
  }

  _blip(when, f0, f1, dur, gain, dest = this.headLP) {
    const ctx = this.ctx, t = ctx.currentTime + when;
    const o = ctx.createOscillator(); o.type = 'sine';
    o.frequency.setValueAtTime(f0, t); o.frequency.exponentialRampToValueAtTime(f1, t + dur);
    const g = ctx.createGain(); g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(gain, t + 0.004); g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    o.connect(g); g.connect(dest); o.start(t); o.stop(t + dur + 0.02);
  }

  // Regülatörden nefes alma (yumuşak, gerçekçi ikinci kademe tınısı)
  inhale(dur, hard = 0, starved = false) {
    if (!this.ready) return;
    if (starved) { this._noiseBurst({ dur: 0.35, gain: 0.32, f0: 4200, f1: 2800, q: 4, attack: 0.02 }); return; }
    this._blip(0, 1550, 1100, 0.028, 0.024); // yumuşak diyafram valf açılışı
    this._noiseBurst({ dur, gain: 0.14 + hard * 0.17, f0: 1250 + hard * 1300, f1: 1680 + hard * 1300, q: 0.85 + hard * 2.6, attack: Math.min(0.28, dur * 0.2) });
    this._noiseBurst({ dur, gain: 0.065, type: 'lowpass', f0: 420, f1: 560, attack: Math.min(0.32, dur * 0.25), buf: this.brown });
  }

  // Nefes verme: belirgin ama sakin su altı egzoz kabarcık akışı + kulak kenarından yükselen kabarcık kuyruğu
  exhale(dur, intensity = 1) {
    if (!this.ready) return;
    this._noiseBurst({ dur, gain: 0.13 * intensity, type: 'lowpass', f0: 360, f1: 200, attack: 0.12, buf: this.brown });
    this._noiseBurst({ dur: dur + 0.35, gain: 0.042 * intensity, type: 'bandpass', f0: 640, f1: 420, q: 2.0, attack: 0.18, buf: this.brown });
    // Ana egzozda dolgun, düşük frekanslı su kabarcıkları ("blub-blub")
    const bigN = Math.floor(8 * dur * intensity);
    for (let i = 0; i < bigN; i++) {
      const frac = Math.random();
      const w = frac * dur * 0.85;
      const env = Math.sin(Math.min(1, frac * 1.15) * Math.PI);
      const f = 115 + Math.random() * 145;
      this._blip(w, f, f * (1.75 + Math.random() * 0.65), 0.045 + Math.random() * 0.05, (0.042 + Math.random() * 0.036) * (0.45 + 0.55 * env));
    }
    // Yanlardan yukarı yükselirken ince, sönen kabarcık tınıları (nefes bitiminden ~0.55 sn sonrasına kadar)
    const trailN = Math.floor(10 * dur * intensity);
    for (let i = 0; i < trailN; i++) {
      const frac = Math.random();
      const w = 0.08 + frac * (dur + 0.55);
      const fade = w > dur ? Math.max(0.15, 1 - (w - dur) / 0.6) : 0.6 + 0.4 * Math.sin(frac * Math.PI);
      const f = 260 + Math.random() * 340;
      this._blip(w, f, f * (1.5 + Math.random() * 0.8), 0.025 + Math.random() * 0.04, (0.02 + Math.random() * 0.026) * fade);
    }
  }

  setBC(inflating, dumping) {
    if (!this.ready) return;
    const t = this.ctx.currentTime;
    this.bcIn.g.gain.setTargetAtTime(inflating ? 0.18 : 0, t, 0.03);
    this.bcOut.g.gain.setTargetAtTime(dumping ? 0.25 : 0, t, 0.04);
    if (dumping && Math.random() < 0.3) this._blip(0, 120 + Math.random() * 200, 400, 0.05, 0.08);
  }

  beep(kind = 'short') {
    if (!this.ready) return;
    const ctx = this.ctx;
    const pat = kind === 'crit' ? [0, 0.12, 0.24, 0.36] : kind === 'long' ? [0] : kind === 'double' ? [0, 0.15] : [0];
    const len = kind === 'long' ? 0.5 : kind === 'tick' ? 0.018 : 0.07;
    for (const w of pat) {
      const t = ctx.currentTime + w;
      const o = ctx.createOscillator(); o.type = 'square'; o.frequency.value = kind === 'crit' ? 3800 : 3100;
      const g = ctx.createGain(); g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(0.045, t + 0.005); g.gain.setValueAtTime(0.045, t + len); g.gain.linearRampToValueAtTime(0, t + len + 0.01);
      o.connect(g); g.connect(this.pcLP); o.start(t); o.stop(t + len + 0.03);
    }
  }

  earPop() {
    if (!this.ready) return;
    this._blip(0, 140, 50, 0.12, 0.35);
    this._noiseBurst({ dur: 0.06, gain: 0.25, f0: 900, q: 1.5, attack: 0.005 });
  }

  earSqueak() { if (this.ready) this._blip(0, 900, 1500, 0.08, 0.04); }

  splash() {
    if (!this.ready) return;
    this._noiseBurst({ dur: 1.4, gain: 0.7, type: 'lowpass', f0: 6000, f1: 300, attack: 0.01, dest: this.master });
    for (let i = 0; i < 60; i++) { const f = 150 + Math.random() * 700; this._blip(0.1 + Math.random() * 1.6, f, f * 2.2, 0.04 + Math.random() * 0.06, 0.08, this.master); }
  }

  thud(coral = false) {
    if (!this.ready) return;
    this._blip(0, 90, 40, 0.15, 0.4, this.headLP);
    if (coral) this._noiseBurst({ dur: 0.15, gain: 0.3, f0: 3000, q: 1.2, attack: 0.005 });
  }

  heartbeat(stress) {
    if (!this.ready || stress < 0.45) return;
    const now = this.ctx.currentTime;
    if (now < this.nextBeat) return;
    const interval = 60 / (70 + stress * 60);
    this.nextBeat = now + interval;
    const g = Math.min(0.5, (stress - 0.45) * 1.2);
    this._blip(0, 60, 40, 0.12, g); this._blip(0.16, 55, 38, 0.1, g * 0.7);
  }

  // Her kare: ortam karışımı
  update({ under, depth, earPain, nearBoat, site, surfaceSwim, menu, throttle = 0 }) {
    if (!this.ready) return;
    const t = this.ctx.currentTime;
    const k = 0.25;
    this.worldLP.frequency.setTargetAtTime(under ? 900 - earPain * 600 : 18000, t, 0.08);
    this.pcLP.frequency.setTargetAtTime(under ? 5200 : 16000, t, 0.08);
    this.pcBus.gain.setTargetAtTime(under ? 1.8 : 1, t, 0.08);
    this.headLP.frequency.setTargetAtTime(earPain > 0.05 ? 16000 - earPain * 14000 : 16000, t, 0.1);
    this.uwAmb.g.gain.setTargetAtTime(under ? 0.32 : 0, t, k);
    this.reefAmb.g.gain.setTargetAtTime(under ? 0.06 : 0, t, k);
    this.waveAmb.g.gain.setTargetAtTime(under ? Math.max(0, 0.2 - depth * 0.04) : surfaceSwim ? 0.55 : 0.35, t, k);
    this.windAmb.g.gain.setTargetAtTime(under ? 0 : 0.05, t, k);
    // Motor: rölantide 35 m'de söner; gaz açıldıkça hem yükselir hem uzağa taşır, devir artar
    const thr = menu ? 0 : Math.max(0, Math.min(1, throttle));
    const reach = 35 + thr * 110;
    this.engGain.gain.setTargetAtTime(menu ? 0 : (0.14 + thr * 0.2) * Math.max(0, 1 - nearBoat / reach) * (under ? 1.6 : 1), t, k);
    this.eng.frequency.setTargetAtTime(36 + thr * 42, t, 0.4);
    this.engLP.frequency.setTargetAtTime(140 + thr * 260, t, 0.4);
    this.engLfo.frequency.setTargetAtTime(7 + thr * 9, t, 0.4);
    // Pervane yalnız su altında ve tekne yol alırken; ses suda yavaş söner (~150 m'de hâlâ seçilir)
    this.prop.frequency.setTargetAtTime(80 + thr * 150, t, 0.4);
    this.blade.frequency.setTargetAtTime(10 + thr * 22, t, 0.4);
    this.propBus.gain.setTargetAtTime(under && thr > 0.02 ? 0.22 * Math.pow(thr, 0.8) / (1 + nearBoat / 35) : 0, t, 0.3);
  }
}
