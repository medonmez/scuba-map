// Diegetik göstergeler: G ile sol kol görüşe kalkar. Bilekte yuvarlak ekranlı dalış bilgisayarı
// (çok sayfalı; teknede dalış öncesi ayar menüsü), sağ elde konsol SPG. Ekranlar canvas dokusudur.
import * as THREE from 'three';
import { patchMaterial } from '../render/water.js';
import { PC_OPTIONS, mod } from '../computer.js';
import { materials, buildForearm, buildHand } from './hands.js';

const CARD = ['K', 'KD', 'D', 'GD', 'G', 'GB', 'B', 'KB'];
const ease = (t) => t * t * (3 - 2 * t);
export const PAGES = ['ANA', 'PUSULA', 'DEKO', 'PROFİL'];
export const SETUP = [
  { k: 'o2', label: 'O₂', f: (v) => `%${v}` },
  { k: 'gfLo', label: 'GF DÜŞÜK', f: (v) => `${v}` },
  { k: 'gfHi', label: 'GF YÜKSEK', f: (v) => `${v}` },
  { k: 'ppo2', label: 'pO₂ MAKS', f: (v) => v.toFixed(1) },
  { k: 'stop', label: 'EMNİYET', f: (v) => (v ? `${v} DK` : 'KAPALI') },
  { k: 'alarm', label: 'DERİNLİK ALARMI', f: (v) => (v ? `${v} M` : 'KAPALI') },
  { k: 'water', label: 'SU', f: (v) => (v === 'salt' ? 'TUZLU' : 'TATLI') },
];
const mmss = (s) => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, '0')}`;
const cardinal = (h) => CARD[Math.round(h / 45) % 8];

function canvasTex(size) {
  const c = document.createElement('canvas');
  c.width = c.height = size;
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 8;
  return { c, g: c.getContext('2d'), tex };
}
const noShadow = (m) => { m.castShadow = false; m.receiveShadow = false; m.frustumCulled = false; return m; };
const basis = (zDir, yHint) => {
  const z = zDir.clone().normalize();
  const y = yHint.clone().addScaledVector(z, -yHint.dot(z)).normalize();
  const x = new THREE.Vector3().crossVectors(y, z);
  return new THREE.Euler().setFromRotationMatrix(new THREE.Matrix4().makeBasis(x, y, z));
};

export class Wrist {
  constructor(camera) {
    this.camera = camera;
    this.raise = 0;
    this.timer = 0;
    this.page = 0;
    this.setupRow = 0;
    this.group = new THREE.Group();
    this.group.visible = false;
    camera.add(this.group);

    const metal = patchMaterial(new THREE.MeshStandardMaterial({ color: 0x8b9298, roughness: 0.28, metalness: 0.85 }));
    const rubber = patchMaterial(new THREE.MeshStandardMaterial({ color: 0x1d2124, roughness: 0.6 }));
    const glass = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.04, metalness: 0, transparent: true, opacity: 0.1 });
    this.mats = { metal, rubber, glass };

    // --- Sol kol: ön kol + el + saat
    this.arm = new THREE.Group();
    this.arm.scale.setScalar(0.95);
    this.group.add(this.arm);

    const watch = new THREE.Group();
    const caseG = noShadow(new THREE.Mesh(new THREE.CylinderGeometry(0.0235, 0.025, 0.011, 64), metal));
    watch.add(caseG);
    // Seramik bezel: dakika işaretli halka
    const bz = canvasTex(256);
    {
      const g = bz.g, C = 128;
      g.fillStyle = '#0c0e10'; g.fillRect(0, 0, 256, 256);
      g.translate(C, C);
      for (let m = 0; m < 60; m++) {
        const a = (m / 60) * Math.PI * 2;
        g.save(); g.rotate(a);
        g.fillStyle = m === 0 ? '#ff9a2a' : '#c9d2d8';
        if (m === 0) { g.beginPath(); g.moveTo(-9, -124); g.lineTo(9, -124); g.lineTo(0, -106); g.fill(); }
        else if (m % 5 === 0) g.fillRect(-3, -124, 6, 16);
        else g.fillRect(-1.2, -122, 2.4, 8);
        g.restore();
      }
      bz.tex.center.set(0.5, 0.5); bz.tex.rotation = Math.PI / 2;
    }
    const bezel = noShadow(new THREE.Mesh(new THREE.RingGeometry(0.0195, 0.0247, 64), patchMaterial(new THREE.MeshStandardMaterial({ map: bz.tex, roughness: 0.3 }))));
    bezel.rotation.x = -Math.PI / 2; bezel.position.y = 0.0058;
    const lip = noShadow(new THREE.Mesh(new THREE.TorusGeometry(0.0247, 0.0012, 8, 64), metal));
    lip.rotation.x = Math.PI / 2; lip.position.y = 0.0056;
    this.comp = canvasTex(640);
    this.comp.tex.center.set(0.5, 0.5);
    this.comp.tex.rotation = Math.PI / 2;
    this.screenMat = new THREE.MeshBasicMaterial({ map: this.comp.tex, toneMapped: false });
    const screen = noShadow(new THREE.Mesh(new THREE.CircleGeometry(0.0195, 64), this.screenMat));
    screen.rotation.x = -Math.PI / 2; screen.position.y = 0.0061;
    const cover = noShadow(new THREE.Mesh(new THREE.CircleGeometry(0.0197, 48), glass));
    cover.rotation.x = -Math.PI / 2; cover.position.y = 0.0067;
    watch.add(bezel, lip, screen, cover);
    // Düğmeler (sağ yanda iki) ve kordon kulakları
    for (const a of [-0.45, 0.45]) {
      const btn = noShadow(new THREE.Mesh(new THREE.CylinderGeometry(0.0028, 0.0028, 0.005, 12), metal));
      btn.rotation.z = Math.PI / 2;
      btn.position.set(Math.cos(a) * 0.0262, 0, Math.sin(a) * 0.0262);
      btn.rotation.y = -a;
      watch.add(btn);
    }
    for (const sz of [-1, 1]) for (const sx of [-1, 1]) {
      const lug = noShadow(new THREE.Mesh(new THREE.BoxGeometry(0.004, 0.006, 0.01), metal));
      lug.position.set(sx * 0.011, -0.001, sz * 0.025);
      watch.add(lug);
    }
    watch.position.set(0, 0.0365, 0.035);
    watch.rotation.y = -0.6;                // kol açısını dengele: ekran göze dik okunsun
    this.watch = watch;
    this.arm.add(watch);

    // --- Sağ el: konsol SPG
    this.spgG = new THREE.Group();
    this.spgG.scale.setScalar(0.8);
    const prof = [[0, -0.02], [0.034, -0.021], [0.043, -0.015], [0.0465, -0.002], [0.046, 0.01], [0.042, 0.0165], [0.0375, 0.017]].map(([r, h]) => new THREE.Vector2(r, h));
    const bootG = new THREE.LatheGeometry(prof, 48);
    bootG.rotateX(Math.PI / 2);
    // kauçuk kılıf: hafif yivli
    const bp = bootG.attributes.position;
    for (let i = 0; i < bp.count; i++) {
      const x = bp.getX(i), y = bp.getY(i), r = Math.hypot(x, y);
      if (r > 0.04) { const a = Math.atan2(y, x); const k = 1 + 0.025 * Math.max(0, Math.cos(a * 18)); bp.setXY(i, x * k, y * k); }
    }
    bootG.computeVertexNormals();
    const boot = noShadow(new THREE.Mesh(bootG, patchMaterial(new THREE.MeshStandardMaterial({ color: 0x1a2a3a, roughness: 0.55, side: THREE.DoubleSide }))));
    const ring = noShadow(new THREE.Mesh(new THREE.TorusGeometry(0.0365, 0.0026, 10, 48), metal));
    ring.position.z = 0.0165;
    this.spg = canvasTex(512);
    this.spgMat = new THREE.MeshBasicMaterial({ map: this.spg.tex, toneMapped: false });
    const face = noShadow(new THREE.Mesh(new THREE.CircleGeometry(0.0345, 64), this.spgMat));
    face.position.z = 0.0158;
    const spgGlass = noShadow(new THREE.Mesh(new THREE.SphereGeometry(0.035, 32, 8, 0, Math.PI * 2, 0, 0.35), glass));
    spgGlass.rotation.x = Math.PI / 2; spgGlass.position.z = 0.0105;
    // Hortum: metal rakor + bükülme koruyucu + hortum (aşağı-arkaya, birinci kademeye)
    const ferrule = noShadow(new THREE.Mesh(new THREE.CylinderGeometry(0.0085, 0.0075, 0.016, 16), metal));
    ferrule.position.set(0, -0.052, -0.004);
    const relief = noShadow(new THREE.Mesh(new THREE.CylinderGeometry(0.0072, 0.0095, 0.03, 14), rubber));
    relief.position.set(0, -0.074, -0.006);
    const hosePts = [new THREE.Vector3(0, -0.088, -0.007), new THREE.Vector3(-0.004, -0.13, -0.02), new THREE.Vector3(0.02, -0.2, -0.01), new THREE.Vector3(0.07, -0.28, 0.05)];
    const hose = noShadow(new THREE.Mesh(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(hosePts), 32, 0.0068, 10), rubber));
    this.spgG.add(boot, ring, face, spgGlass, ferrule, relief, hose);
    this.group.add(this.spgG);

    // Pozlar (kamera uzayında). Sol kol: ön kol (+z) sol-alttan gelir, saat yüzü (+y) göze bakar
    this.poseArm = {
      hidden: { p: new THREE.Vector3(-0.2, -0.3, -0.16), r: basis(new THREE.Vector3(-0.4, -0.6, 0.6), new THREE.Vector3(0.3, 0.6, 0.4)) },
      shown: { p: new THREE.Vector3(), r: basis(new THREE.Vector3(-0.85, -0.5, 0.3), new THREE.Vector3(0.1, 0.25, 1)) },
    };
    // Kolun konumunu, saat merkezi hedef noktaya gelecek şekilde çöz
    {
      const target = new THREE.Vector3(-0.042, -0.03, -0.155);
      const off = watch.position.clone().multiplyScalar(this.arm.scale.x).applyEuler(this.poseArm.shown.r);
      this.poseArm.shown.p.copy(target).sub(off);
    }
    this.poseSpg = {
      hidden: { p: new THREE.Vector3(0.16, -0.32, -0.2), r: new THREE.Euler(-0.4, -0.3, 0.2) },
      shown: { p: new THREE.Vector3(0.085, -0.052, -0.22), r: new THREE.Euler(0.12, -0.32, -0.05) },
    };
    this._q1 = new THREE.Quaternion(); this._q2 = new THREE.Quaternion();
    this.lastSpg = -1;
    this.setGear(false);
  }

  /** Eldiven (kalın elbiselerde) ya da çıplak el ile kolları yeniden kur */
  setGear(glove) {
    if (this.gloved === glove && this.leftParts) return;
    this.gloved = glove;
    for (const o of this.leftParts || []) this.arm.remove(o);
    for (const o of this.rightParts || []) this.spgG.remove(o);
    const m = materials(glove);

    // Sol: ön kol, el (avuç aşağı, hafif gevşek), saat kordonu
    const fore = buildForearm(m.sleeve, { length: 0.32 });
    const lh = buildHand(m.hand, { side: 1, glove });
    lh.group.rotation.x = -0.4;                  // bilek aşağı, el gevşek yumruk
    lh.group.scale.setScalar(0.85);
    lh.pose([0.95, 1.1, 0.7], [0.35, 0.45], 0.02);
    const r = fore.userData.radiusAt(0.035);
    const strap = new THREE.CylinderGeometry(1, 1, 0.022, 40, 1, true);
    strap.rotateX(Math.PI / 2); strap.scale(r * 1.18 + 0.0025, r * 0.92 + 0.0025, 1);
    const strapM = noShadow(new THREE.Mesh(strap, this.mats.rubber));
    strapM.position.z = 0.035;
    this.leftParts = [fore, lh.group, strapM];
    this.arm.add(...this.leftParts);

    // Sağ: konsol avuçta, el arkada; parmaklar yukarı uzanıp üst kenarı kavrar, başparmak sağ kenarda
    const rh = buildHand(m.hand, { side: -1, glove });
    rh.group.scale.setScalar(0.85);
    // avuç konsol sırtında (+z'ye bakar), parmaklar sola uzanır, başparmak üstten öne kıvrılır
    rh.group.position.set(0.074, -0.012, -0.03);
    rh.group.quaternion.setFromRotationMatrix(new THREE.Matrix4().makeBasis(new THREE.Vector3(0, -1, 0), new THREE.Vector3(0, 0, -1), new THREE.Vector3(1, 0, 0)));
    rh.pose([0.3, 0.5, 0.45], [0.6, 0.7], 0.03);
    const rf = buildForearm(m.sleeve, { length: 0.32 });
    rf.position.copy(rh.group.position);
    rf.rotation.copy(basis(new THREE.Vector3(0.45, -0.75, 0.5), new THREE.Vector3(0, 0, -1)));
    this.rightParts = [rh.group, rf];
    this.spgG.add(...this.rightParts);
  }

  _pose(obj, pose, k, jitter) {
    obj.position.lerpVectors(pose.hidden.p, pose.shown.p, k);
    if (jitter) obj.position.add(jitter);
    this._q1.setFromEuler(pose.hidden.r); this._q2.setFromEuler(pose.shown.r);
    obj.quaternion.slerpQuaternions(this._q1, this._q2, k);
  }

  /** Dalışta ekranlar arasında, teknede ayar satırları arasında gez */
  nav(d, setup) {
    if (setup) this.setupRow = (this.setupRow + d + SETUP.length) % SETUP.length;
    else this.page = (this.page + d + PAGES.length) % PAGES.length;
    this.timer = 0;
  }

  /** Ayar değerini değiştir (pc nesnesini yerinde günceller). Değiştiyse true. */
  adjust(d, pc) {
    const row = SETUP[this.setupRow];
    const opts = PC_OPTIONS[row.k];
    let i = opts.indexOf(pc[row.k]);
    if (i < 0) i = 0;
    const ni = Math.max(0, Math.min(opts.length - 1, i + d));
    if (ni === i) return false;
    pc[row.k] = opts[ni];
    if (pc.gfLo > pc.gfHi) { if (row.k === 'gfLo') pc.gfHi = pc.gfLo; else pc.gfLo = pc.gfHi; }
    this.timer = 0;
    return true;
  }

  /** s: { raised, diver, comp, setup, pc, tankO2, exposure, light, t, kick, kickPower } */
  update(dt, s) {
    if (!s.comp || !s.diver) { this.raise = 0; this.group.visible = false; return; }
    const target = s.raised ? 1 : 0;
    this.raise += (target - this.raise) * Math.min(1, dt * (s.raised ? 7 : 9));
    if (Math.abs(this.raise - target) < 0.002) this.raise = target;
    this.group.visible = this.raise > 0.01;
    if (!this.group.visible) return;

    const k = ease(this.raise);
    const sway = new THREE.Vector3(Math.sin(s.t * 0.9) * 0.002, Math.sin(s.t * 1.3) * 0.0015 + Math.sin(s.kick * 2) * 0.003 * (s.kickPower || 0), 0);
    const crit = s.comp.alarms.has('ascent') || s.comp.alarms.has('ceiling') || s.comp.alarms.has('ppO2crit');
    const buzz = crit && Math.sin(s.t * 40) > 0 ? new THREE.Vector3((Math.random() - 0.5) * 0.0012, (Math.random() - 0.5) * 0.0012, 0) : null;
    this._pose(this.arm, this.poseArm, k, buzz ? sway.clone().add(buzz) : sway);
    this._pose(this.spgG, this.poseSpg, k, sway);

    // Ekran parlaklığı: bilgisayar arka ışıklı; SPG fosforlu kadran, ortam ışığıyla kararır
    const ex = Math.max(0.3, s.exposure);
    this.screenMat.color.setScalar(Math.min(1, 1.05 / ex));
    this.spgMat.color.setScalar(Math.min(1, (0.35 + 0.65 * s.light) * 1.0 / ex));

    this.timer -= dt;
    if (this.timer <= 0) {
      this.timer = 0.1;
      this.drawComputer(s);
      if (Math.abs(s.diver.tankP - this.lastSpg) > 0.2) { this.drawSpg(s.diver.tankP); this.lastSpg = s.diver.tankP; }
    }
  }

  // ------------------------------------------------------------------ Ekranlar
  drawComputer(s) {
    const { g, tex } = this.comp;
    const S = 640, C = S / 2;
    const c = s.comp, d = s.diver;
    g.setTransform(1, 0, 0, 1, 0, 0);
    g.fillStyle = '#000'; g.fillRect(0, 0, S, S);
    g.scale(S / 512, S / 512);              // çizimler 512 ölçeğinde
    const crit = c.alarms.has('ascent') || c.alarms.has('ceiling') || c.alarms.has('ppO2crit');
    if (crit && Math.floor(s.t * 4) % 2 === 0) { g.fillStyle = '#3a0000'; g.beginPath(); g.arc(256, 256, 256, 0, Math.PI * 2); g.fill(); }
    g.textAlign = 'center'; g.textBaseline = 'middle';
    this.ctx = { g, c, d, s, C: 256 };
    if (s.setup) this.pageSetup();
    else [this.pageMain, this.pageCompass, this.pageDeco, this.pageProfile][this.page].call(this);
    if (!s.setup) this.pageDots();
    tex.needsUpdate = true;
  }

  get col() { return { W: '#eaf6ff', MUT: '#6f8b99', ACC: '#4fd7ea', WARN: '#ffb43c', BAD: '#ff4b4b', OK: '#5be59d', BOX: '#0d1a20' }; }
  font(w, px) { return `${w} ${px}px "Barlow Condensed", "Arial Narrow", sans-serif`; }

  pageDots() {
    const { g } = this.ctx, K = this.col;
    for (let i = 0; i < PAGES.length; i++) {
      g.fillStyle = i === this.page ? K.W : '#33444c';
      g.beginPath(); g.arc(486, 256 + (i - (PAGES.length - 1) / 2) * 20, i === this.page ? 6 : 4.5, 0, Math.PI * 2); g.fill();
    }
  }

  heading() { return ((-this.ctx.d.yaw * 180 / Math.PI) % 360 + 360) % 360; }

  compassRing(inner, big) {
    const { g, C } = this.ctx, K = this.col;
    const hdg = this.heading();
    g.save(); g.translate(C, C);
    for (let a = 0; a < 360; a += big ? 5 : 10) {
      const r = ((a - hdg) * Math.PI) / 180;
      const major = a % 90 === 0, mid = a % 30 === 0;
      const r0 = C - (major ? 30 : mid ? 22 : 13), r1 = C - 6;
      g.strokeStyle = major ? K.W : mid ? '#9fb3bd' : K.MUT; g.lineWidth = major ? 5 : mid ? 3 : 2;
      g.beginPath(); g.moveTo(Math.sin(r) * r0, -Math.cos(r) * r0); g.lineTo(Math.sin(r) * r1, -Math.cos(r) * r1); g.stroke();
      if (major) { g.fillStyle = a === 0 ? K.BAD : K.W; g.font = this.font(700, big ? 40 : 34); g.fillText(CARD[a / 45], Math.sin(r) * (C - inner), -Math.cos(r) * (C - inner)); }
      else if (big && mid) { g.fillStyle = '#9fb3bd'; g.font = this.font(600, 26); g.fillText(String(a), Math.sin(r) * (C - inner), -Math.cos(r) * (C - inner)); }
    }
    // Rota işareti (yeşil) ve tersi (kırmızı)
    const b = this.ctx.c.bearing;
    if (b !== null && b !== undefined) {
      for (const [ang, colr] of [[b, K.OK], [(b + 180) % 360, K.BAD]]) {
        const r = ((ang - hdg) * Math.PI) / 180;
        g.save(); g.rotate(r); g.fillStyle = colr;
        g.beginPath(); g.moveTo(-11, -(C - 34)); g.lineTo(11, -(C - 34)); g.lineTo(0, -(C - 52)); g.fill();
        g.restore();
      }
    }
    g.restore();
    g.fillStyle = K.ACC; g.beginPath(); g.moveTo(C - 12, 2); g.lineTo(C + 12, 2); g.lineTo(C, 22); g.fill();
  }

  statusBox(y) {
    const { g, c, C } = this.ctx, K = this.col;
    let label = 'NDL', val, colr = K.W;
    const ss = c.safetyStop;
    if (c.state !== 'diving') { label = 'YÜZEY'; val = '--'; colr = K.MUT; }
    else if (c.plan && c.plan.stops.length) { label = `DEKO ${c.plan.stops[0].depth}m`; val = `${c.plan.stops[0].minutes}'`; colr = K.BAD; }
    else if (ss.active) { label = 'EMNİYET'; val = mmss(ss.remaining); colr = K.OK; }
    else { val = c.ndl > 99 ? '99+' : `${Math.floor(c.ndl)}'`; colr = c.ndl < 5 ? K.BAD : c.ndl < 10 ? K.WARN : K.W; }
    g.fillStyle = K.BOX; g.beginPath(); g.roundRect(C - 150, y, 300, 70, 16); g.fill();
    g.textAlign = 'left'; g.fillStyle = K.MUT; g.font = this.font(600, 32); g.fillText(label, C - 132, y + 36);
    g.textAlign = 'right'; g.fillStyle = colr; g.font = this.font(700, 52); g.fillText(val, C + 132, y + 36);
    g.textAlign = 'center';
  }

  alarmText(y) {
    const { g, c } = this.ctx, K = this.col;
    const a = c.alarms;
    let msg = '';
    if (a.has('ascent')) msg = 'YAVAŞ'; else if (a.has('ceiling')) msg = 'TAVAN'; else if (a.has('ppO2crit')) msg = 'pO₂ KRİTİK';
    else if (a.has('deco')) msg = 'DEKO'; else if (a.has('depth')) msg = 'DERİNLİK'; else if (a.has('ppO2')) msg = 'pO₂'; else if (a.has('ndlLow')) msg = 'NDL';
    if (msg) { g.fillStyle = a.has('ascent') || a.has('ceiling') || a.has('ppO2crit') ? K.BAD : K.WARN; g.font = this.font(700, 40); g.fillText(msg, 256, y); }
    return !!msg;
  }

  depthNow() { const { c, d } = this.ctx; return c.state === 'diving' ? c.depth : Math.max(0, d.depth) * c.depthFactor; }

  // 1) Ana ekran: derinlik, süre (dk:sn), NDL/emniyet/deko, çıkış hızı, maks/sıcaklık/pO₂
  pageMain() {
    const { g, c, d, C } = this.ctx, K = this.col;
    this.compassRing(54, false);
    const rate = Math.max(0, c.rate);
    for (let i = 0; i < 6; i++) {
      const a0 = Math.PI * (0.62 + i * 0.07), a1 = a0 + 0.055;
      const on = rate > i * 2 + 0.8;
      g.strokeStyle = on ? (i >= 5 ? K.BAD : i >= 4 ? K.WARN : K.OK) : '#1c262b';
      g.lineWidth = 16; g.beginPath(); g.arc(C, C, C - 82, Math.PI * 2 - a1, Math.PI * 2 - a0); g.stroke();
    }
    g.fillStyle = K.W; g.font = this.font(700, 150);
    g.fillText(this.depthNow().toFixed(1), C - 6, C - 18);
    g.fillStyle = K.MUT; g.font = this.font(600, 34); g.fillText('m', C + 118, C + 8);
    g.font = this.font(600, 46); g.fillStyle = K.W;
    g.fillText(mmss(c.diveTime), C, C - 122);
    this.statusBox(C + 58);
    g.font = this.font(600, 30); g.fillStyle = K.MUT;
    g.fillText(`MAKS ${c.maxDepth.toFixed(1)}   ${Math.round(d.temp)}°   pO₂ ${c.ppO2.toFixed(2)}`, C, C + 160);
    this.alarmText(C + 200);
  }

  // 2) Pusula: büyük gül, sayısal yön, rota/ters rota, rotadan sapma
  pageCompass() {
    const { g, c, C } = this.ctx, K = this.col;
    this.compassRing(62, true);
    const h = this.heading();
    g.fillStyle = K.W; g.font = this.font(700, 112);
    g.fillText(`${Math.round(h) % 360}°`, C, C - 18);
    g.fillStyle = K.ACC; g.font = this.font(700, 40); g.fillText(cardinal(h), C, C + 52);
    g.font = this.font(600, 30);
    if (c.bearing !== null && c.bearing !== undefined) {
      let off = ((c.bearing - h + 540) % 360) - 180;
      const ok = Math.abs(off) < 8;
      g.fillStyle = ok ? K.OK : K.WARN;
      g.fillText(`ROTA ${Math.round(c.bearing)}°  ${ok ? '✓' : (off > 0 ? '→ ' : '← ') + Math.abs(Math.round(off)) + '°'}`, C, C + 102);
    } else { g.fillStyle = K.MUT; g.fillText('→  ROTA KAYDET', C, C + 102); }
    g.fillStyle = K.MUT; g.font = this.font(600, 30);
    g.fillText(`${this.depthNow().toFixed(1)} m   ${mmss(c.diveTime)}`, C, C + 146);
  }

  // 3) Deko: GF99, SurfGF, tavan, TTS, ayarlar ve 16 dokunun yük grafiği
  pageDeco() {
    const { g, c, C } = this.ctx, K = this.col, st = c.settings;
    g.fillStyle = K.ACC; g.font = this.font(600, 28); g.fillText('DEKO · ZHL-16C', C, 70);
    const cell = (x, y, label, val, colr = K.W) => {
      g.fillStyle = K.MUT; g.font = this.font(600, 26); g.fillText(label, x, y);
      g.fillStyle = colr; g.font = this.font(700, 56); g.fillText(val, x, y + 44);
    };
    const gf99 = c.state === 'diving' ? Math.round(c.gf99) : 0;
    cell(C - 92, 112, 'GF99', c.gf99 > 0.5 ? `${gf99}%` : '--', gf99 > st.gfHi ? K.BAD : gf99 > st.gfLo ? K.WARN : K.W);
    cell(C + 92, 112, 'SURF GF', `${Math.round(c.surfGF)}%`, c.surfGF > st.gfHi ? K.BAD : c.surfGF > 70 ? K.WARN : K.W);
    cell(C - 92, 206, 'TAVAN', c.ceiling > 0.1 ? `${c.ceiling.toFixed(1)}` : '--', c.ceiling > 0.1 ? K.BAD : K.W);
    cell(C + 92, 206, 'TTS', c.state === 'diving' ? `${Math.ceil(c.tts)}'` : '--');
    g.fillStyle = K.MUT; g.font = this.font(600, 28);
    g.fillText(`GF ${st.gfLo}/${st.gfHi}   O₂ %${st.o2}`, C, 306);
    // Doku grafiği: her çubuk yüzey M-değerinin yüzdesi; çizgi = GF yüksek
    const x0 = 116, w = 280, y0 = 420, hgt = 84, bw = w / 16;
    g.fillStyle = '#0a1418'; g.fillRect(x0 - 6, y0 - hgt - 6, w + 12, hgt + 12);
    for (let i = 0; i < 16; i++) {
      const v = c.tissues[i] || 0;
      const h = Math.min(1.15, v) / 1.15 * hgt;
      g.fillStyle = v * 100 > st.gfHi ? K.BAD : v > 0.6 ? K.WARN : K.ACC;
      g.fillRect(x0 + i * bw + 1.5, y0 - h, bw - 3, h);
    }
    const gy = y0 - (st.gfHi / 100) / 1.15 * hgt;
    g.strokeStyle = K.BAD; g.lineWidth = 2; g.setLineDash([6, 5]);
    g.beginPath(); g.moveTo(x0 - 6, gy); g.lineTo(x0 + w + 6, gy); g.stroke(); g.setLineDash([]);
    g.fillStyle = K.MUT; g.font = this.font(600, 20);
    g.fillText('HIZLI', x0 + 20, y0 + 18); g.fillText('YAVAŞ', x0 + w - 20, y0 + 18);
  }

  // 4) Profil: derinlik-zaman grafiği, maks/ort/süre/sıcaklık
  pageProfile() {
    const { g, c, d, C } = this.ctx, K = this.col;
    g.fillStyle = K.ACC; g.font = this.font(600, 28); g.fillText('PROFİL', C, 70);
    const pts = c.profile.map((p) => [p.t, p.d]);
    if (c.state === 'diving') pts.push([c.diveTime, c.depth]);
    const x0 = 92, x1 = 420, y0 = 128, y1 = 318;
    const T = Math.max(120, pts.length ? pts[pts.length - 1][0] : 120);
    const D = Math.max(6, Math.ceil((c.maxDepth + 1) / 5) * 5);
    g.strokeStyle = '#1c2a30'; g.lineWidth = 2;
    for (let dd = 0; dd <= D; dd += D > 20 ? 10 : 5) {
      const y = y0 + (dd / D) * (y1 - y0);
      g.beginPath(); g.moveTo(x0, y); g.lineTo(x1, y); g.stroke();
      g.fillStyle = K.MUT; g.font = this.font(600, 20); g.textAlign = 'right'; g.fillText(`${dd}`, x0 - 8, y); g.textAlign = 'center';
    }
    // emniyet bandı
    g.fillStyle = 'rgba(91,229,157,0.1)';
    g.fillRect(x0, y0 + (3 / D) * (y1 - y0), x1 - x0, (3 / D) * (y1 - y0));
    if (pts.length > 1) {
      g.beginPath(); g.moveTo(x0, y0);
      for (const [t, dd] of pts) g.lineTo(x0 + (t / T) * (x1 - x0), y0 + (dd / D) * (y1 - y0));
      g.strokeStyle = K.ACC; g.lineWidth = 4; g.stroke();
      const [lt, ld] = pts[pts.length - 1];
      g.fillStyle = K.W; g.beginPath(); g.arc(x0 + (lt / T) * (x1 - x0), y0 + (ld / D) * (y1 - y0), 7, 0, Math.PI * 2); g.fill();
    }
    const cell = (x, label, val) => {
      g.fillStyle = K.MUT; g.font = this.font(600, 22); g.fillText(label, x, 352);
      g.fillStyle = K.W; g.font = this.font(700, 38); g.fillText(val, x, 386);
    };
    cell(C - 135, 'MAKS', `${c.maxDepth.toFixed(1)}`);
    cell(C - 45, 'ORT', `${c.avgDepth.toFixed(1)}`);
    cell(C + 45, 'SÜRE', mmss(c.diveTime));
    cell(C + 135, 'SU', `${Math.round(d.temp)}°`);
  }

  // Teknede: dalış öncesi ayar menüsü — seçili satır ortada büyük, komşular silik (döner liste)
  pageSetup() {
    const { g, C, s } = this.ctx, K = this.col, pc = s.pc;
    g.fillStyle = K.ACC; g.font = this.font(600, 30); g.fillText('DALIŞ AYARI', C, 70);
    const n = SETUP.length, i = this.setupRow;
    const mismatchRow = (k) => k === 'o2' && s.tankO2 !== undefined && pc.o2 !== s.tankO2;
    for (const off of [-1, 1]) {
      const row = SETUP[(i + off + n) % n];
      const y = C + off * 128;
      g.fillStyle = '#5b7480'; g.font = this.font(600, 34);
      g.fillText(`${row.label}  ${row.f(pc[row.k])}`, C, y);
    }
    const row = SETUP[i];
    g.fillStyle = '#10262e'; g.beginPath(); g.roundRect(56, C - 86, 400, 172, 26); g.fill();
    g.fillStyle = K.MUT; g.font = this.font(600, 42); g.fillText(row.label, C, C - 50);
    g.fillStyle = mismatchRow(row.k) ? K.WARN : K.W; g.font = this.font(700, 92);
    g.fillText(row.f(pc[row.k]), C, C + 22);
    g.fillStyle = K.ACC; g.font = this.font(400, 70);
    g.fillText('‹', 92, C + 18); g.fillText('›', 420, C + 18);
    // Alt bilgi: gaz uyuşmazlığı ya da MOD
    g.font = this.font(600, 30);
    if (s.tankO2 !== undefined && pc.o2 !== s.tankO2) { g.fillStyle = K.WARN; g.fillText(`TÜP %${s.tankO2} O₂`, C, 448); }
    else { g.fillStyle = K.MUT; g.fillText(`MOD ${mod(pc.o2, pc.ppo2)} m  ·  GF ${pc.gfLo}/${pc.gfHi}`, C, 448); }
    // Sıra göstergesi (sağ kenar)
    for (let k = 0; k < n; k++) {
      g.fillStyle = k === i ? K.W : '#33444c';
      g.beginPath(); g.arc(486, C + (k - (n - 1) / 2) * 18, k === i ? 6 : 4, 0, Math.PI * 2); g.fill();
    }
  }

  drawSpg(bar) {
    const { g, tex } = this.spg;
    const S = 512, C = S / 2;
    const grd = g.createRadialGradient(C, C - 60, 20, C, C, C);
    grd.addColorStop(0, '#f4f1e8'); grd.addColorStop(1, '#cfcab9');
    g.fillStyle = '#111'; g.fillRect(0, 0, S, S);
    g.fillStyle = grd; g.beginPath(); g.arc(C, C, C - 4, 0, Math.PI * 2); g.fill();
    const ang = (b) => (-135 + (b / 300) * 270) * Math.PI / 180;
    const arc = (b0, b1, col) => { g.strokeStyle = col; g.lineWidth = 26; g.beginPath(); g.arc(C, C, C - 46, ang(b0) - Math.PI / 2, ang(b1) - Math.PI / 2); g.stroke(); };
    arc(0, 50, '#d12a1f'); arc(50, 100, '#e8a21a');
    g.strokeStyle = '#1a1a1a'; g.fillStyle = '#1a1a1a';
    g.textAlign = 'center'; g.textBaseline = 'middle';
    for (let b = 0; b <= 300; b += 10) {
      const a = ang(b), major = b % 50 === 0;
      const r0 = C - (major ? 84 : 66), r1 = C - 34;
      g.lineWidth = major ? 7 : 3;
      g.beginPath(); g.moveTo(C + Math.sin(a) * r0, C - Math.cos(a) * r0); g.lineTo(C + Math.sin(a) * r1, C - Math.cos(a) * r1); g.stroke();
      if (major) { g.font = '700 46px "Barlow Condensed", "Arial Narrow", sans-serif'; g.fillText(b, C + Math.sin(a) * (C - 124), C - Math.cos(a) * (C - 124)); }
    }
    g.font = '600 30px "Barlow Condensed", sans-serif'; g.fillStyle = '#555'; g.fillText('BAR', C, C + 92);
    const a = ang(Math.max(0, Math.min(300, bar)));
    g.save(); g.translate(C, C); g.rotate(a);
    g.fillStyle = '#c4161c'; g.beginPath(); g.moveTo(-9, 30); g.lineTo(0, -(C - 52)); g.lineTo(9, 30); g.closePath(); g.fill();
    g.restore();
    g.fillStyle = '#222'; g.beginPath(); g.arc(C, C, 22, 0, Math.PI * 2); g.fill();
    tex.needsUpdate = true;
  }
}
