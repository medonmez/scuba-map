// Dalgıç dinamiği: yüzerlilik (Boyle), BC, elbise sıkışması, tüp gazı, fin itişi, anizotropik sürükleme.
import {
  RHO_SW, G, P_SURF, GAS_DENSITY, DIVER, SUITS, TANKS, GASES, CONSERVATISM, ambientPressure,
} from '../config.js';
import { Breathing } from './breathing.js';
import { Ears } from './ears.js';
import { Deco } from './deco.js';

const RHO = RHO_SW / 1000; // kg/L

const v3 = (x = 0, y = 0, z = 0) => ({ x, y, z });
const dot = (a, b) => a.x * b.x + a.y * b.y + a.z * b.z;

export class Diver {
  constructor(opts) {
    this.site = opts.site;
    this.suit = SUITS[opts.suit];
    this.tank = TANKS[opts.tank];
    this.gas = GASES[opts.gas];
    this.weight = opts.weight;
    const cons = CONSERVATISM[opts.conservatism || 'med'];

    this.pos = v3(0, 1.2, 0);
    this.vel = v3();
    this.yaw = 0;
    this.pitch = 0;

    this.tankP = this.tank.fill;
    this.bcGas = 6 * P_SURF;   // yüzeyde ~+6 kg kaldırma için şişik BC (bar·L)
    this.breathing = new Breathing();
    this.ears = new Ears(P_SURF);
    // Doku modeli dalış bilgisayarının ayarlarıyla çalışır (O₂ % ve GF); ayar yoksa muhafazakârlık önayarı
    this.deco = opts.pc ? new Deco(opts.pc.o2 / 100, opts.pc.gfLo / 100, opts.pc.gfHi / 100) : new Deco(this.gas.fO2, cons.gfLo, cons.gfHi);

    this.exertion = 0;
    this.stress = 0;
    this.kickPhase = 0;
    this.kickPower = 0;        // anlık itiş oranı 0..1
    this.events = [];
    this.netBuoyancy = 0;
    this.bcVolume = 0;
    this.depth = 0;
    this.Pamb = P_SURF;
    this.gasUsedSurfL = 0;
    this.holdStartP = null;
    this.lungWarned = false;
    this.injuries = [];
    this.contactCooldown = 0;
    this.coralContacts = 0;
    this.bottomContacts = 0;
    this.onSurface = true;
    this.temp = opts.site.temp;
    this.sac = DIVER.baseSAC;
    this.outOfAirTime = 0;
    this.inWater = false;
    // Yüzerlilik yardımı: deneyimli dalgıcın bilinçsiz akciğer ayarı (±1 kg), nötre yakınken
    this.assist = !!opts.assist;
    this.trimKg = 0;
    this.bcIdle = 0;           // son BC kullanımından beri geçen süre
  }

  waterTemp(depth) {
    const s = this.site;
    const t = Math.min(1, Math.max(0, (depth - s.thermocline + 1.5) / 3));
    return s.temp + (s.tempDeep - s.temp) * t;
  }

  axes() {
    const cy = Math.cos(this.yaw), sy = Math.sin(this.yaw);
    // Baş eğimi ≠ gövde eğimi: hafif aşağı/yukarı bakmak yönü değiştirmez (ölü bölge)
    const ap = Math.abs(this.pitch);
    const pb = Math.sign(this.pitch) * Math.max(0, ap - 0.22) * (1 + 0.12 * Math.max(0, ap - 0.22));
    const cp = Math.cos(pb), sp = Math.sin(pb);
    const f = v3(-sy * cp, sp, -cy * cp);
    const r = v3(cy, 0, -sy);
    // u = r × f
    const u = v3(r.y * f.z - r.z * f.y, r.z * f.x - r.x * f.z, r.x * f.y - r.y * f.x);
    return { f, r, u };
  }

  // Net yüzerlilik (kg, + yukarı)
  buoyancyAt(depth, outOfWaterL = 0) {
    const P = ambientPressure(depth);
    const s = this.suit;
    const suitB = s.buoyancy * ((1 - DIVER.suitCompressible) + DIVER.suitCompressible * P_SURF / P);
    const bcVol = Math.min(DIVER.bcCapacity, this.bcGas / P);
    const gasMass = this.tank.volume * this.tankP * GAS_DENSITY;
    const lead = -this.weight + (this.weight / 11.3) * RHO;
    return DIVER.bodyBuoyancy + this.breathing.vol * RHO + suitB + bcVol * RHO
      + this.tank.emptyBuoyancy - gasMass + lead - outOfWaterL * RHO;
  }

  drawGas(surfLiters) {
    const dp = surfLiters / this.tank.volume;
    this.tankP = Math.max(0, this.tankP - dp);
    this.gasUsedSurfL += surfLiters;
  }

  /**
   * env: { t, waterLevel(x,z), current:{x,y,z}, collide(pos,r)->[{n,pen,kind}] }
   * input: { fwd, strafe, strong, inflate, deflate, inhale, exhale }
   */
  step(dt, input, env) {
    const ev = this.events;
    const depth = Math.max(0, -this.pos.y);
    const P = ambientPressure(depth);
    this.depth = depth;
    this.Pamb = P;
    this.temp = this.waterTemp(depth);

    // --- İtiş (fin vuruşu) ---
    const { f, r, u } = this.axes();
    let kickTarget = 0;
    if (input.fwd !== 0) kickTarget = input.strong ? 1 : 0.45;
    this.kickPower += (kickTarget - this.kickPower) * Math.min(1, dt * (kickTarget > this.kickPower ? 4.5 : 6));
    const freq = input.strong ? 1.05 : 0.72;
    if (this.kickPower > 0.02) this.kickPhase += dt * Math.PI * 2 * freq;
    const pulse = 1 + 0.22 * Math.sin(this.kickPhase);   // ritmik ama yumuşak itiş
    // S: geri vuruş (back kick) — ileri giderken önce frenler
    const vfNow = dot(this.vel, f);
    const dir = input.fwd >= 0 ? 1 : (vfNow > 0.08 ? -1.1 : -0.6);
    this.kickDir = input.fwd < 0 ? -1 : 1;
    const thrust = this.kickPower * 100 * pulse * dir; // N
    const scull = (input.strafe || 0) * 24;

    // --- Gaz arzı ---
    const ip = this.tankP - P;                // birinci kademe ara basınç payı
    const supply = Math.max(0, Math.min(1, (ip - 0.5) / 6));
    this.breathing.hardBreathing = Math.max(0, Math.min(1, 1 - (ip - 2) / 25));

    // --- Efor ve stres ---
    const effortTarget = this.kickPower * (0.9 + 0.4 * Math.hypot(env.current.x, env.current.z) * 5);
    this.exertion += (effortTarget - this.exertion) * dt / (effortTarget > this.exertion ? 14 : 28);
    let stressT = 0;
    stressT = Math.max(stressT, this.ears.pain(P) * 0.9);
    if (this.tankP < 50) stressT = Math.max(stressT, 0.35);
    if (supply < 0.5) stressT = Math.max(stressT, 1);
    if (this.breathing.holdTime > 15) stressT = Math.max(stressT, 0.5);
    this.stress += (stressT - this.stress) * dt / (stressT > this.stress ? 3 : 15);

    // --- Nefes ---
    const cold = Math.max(0, 22 - this.temp) * 0.35 * (1 - this.suit.warmth);
    this.sac = (DIVER.baseSAC + cold) * (1 + 1.7 * this.exertion) * (1 + 0.6 * this.stress);
    this.breathing.rate += ((7.5 + 6.5 * this.exertion + 5.5 * this.stress) - this.breathing.rate) * dt * 0.28;
    const inWater = this.inWater;
    const regIn = inWater && depth > 0.15; // yüzeyde de regülatörden soluyor sayılır
    const drawn = this.breathing.update(dt, this.sac, input, regIn ? supply : 1);
    if (regIn) this.drawGas(drawn * P);
    if (this.breathing.lastInhaleStart) ev.push('inhale');
    if (this.breathing.lastExhaleStart) ev.push('exhale');
    if (this.breathing.forcedRelease) ev.push('forcedBreath');
    if (supply < 0.05 && regIn) {
      this.outOfAirTime += dt;
      if (this.outOfAirTime < dt * 1.5) ev.push('outOfAir');
    } else this.outOfAirTime = Math.max(0, this.outOfAirTime - dt * 2);

    // --- Akciğer aşırı genişleme kontrolü (nefes tutarak çıkış) ---
    if (this.breathing.breathHeld && inWater) {
      if (this.holdStartP === null) this.holdStartP = P;
      this.holdStartP = Math.max(this.holdStartP, P);
      const ratio = this.holdStartP / P;
      if (ratio > 1.06 && !this.lungWarned) { this.lungWarned = true; ev.push('lungWarn'); }
      if (ratio > 1.18 && !this.injuries.includes('lung')) { this.injuries.push('lung'); ev.push('lungInjury'); }
    } else { this.holdStartP = null; this.lungWarned = false; }

    // --- BC ---
    const bcVol = this.bcGas / P;
    this.bcIdle = input.inflate || input.deflate ? 0 : this.bcIdle + dt;
    if (input.inflate && this.tankP > P + 3) {
      const add = 1.0 * dt * P; // ~1 L/s gerçek hacim (kısa basışlarla ince ayar)
      this.bcGas += add;
      this.drawGas(add);
    }
    if (input.deflate && bcVol > 0) {
      const out = Math.min(bcVol, 1.8 * dt);
      this.bcGas -= out * P;
    }
    if (this.bcGas / P > DIVER.bcCapacity) {
      this.bcGas = DIVER.bcCapacity * P;
      ev.push('bcVent');
    }
    this.bcGas = Math.max(0, this.bcGas);
    this.bcVolume = this.bcGas / P;

    // --- Kulaklar ---
    this.ears.update(dt, P);
    for (const e of this.ears.events) ev.push('ear_' + e);

    // --- Yüzerlilik ve yüzey etkileşimi ---
    const wl = env.waterLevel(this.pos.x, this.pos.z);
    const top = this.pos.y + 0.32 - wl;           // baş üstünün su seviyesine göre yüksekliği
    const outL = top > 0 ? Math.min(top, 0.7) / 0.7 * 14 : 0;
    const subFrac = Math.max(0, Math.min(1, (wl - (this.pos.y - 0.9)) / 1.2));
    this.netBuoyancy = this.buoyancyAt(depth);
    // Yüzerlilik yardımı: nötre yakınken dikey hızı akciğerle sönümler (sınırlı, BC'nin yerini tutmaz)
    let trimT = 0;
    if (this.assist && inWater && depth > 1.2 && !this.onSurface && this.bcIdle > 1.2
      && this.breathing.mode === 'auto') {
      // nefes döngüsünden arındırılmış ortalama yüzerlilik
      const netMean = this.netBuoyancy - (this.breathing.vol - DIVER.frc - DIVER.meanTidalOffset) * RHO;
      if (Math.abs(netMean) < 2) trimT = Math.max(-1.2, Math.min(1.2, -this.vel.y * 7 - netMean * 0.5));
    }
    this.trimKg += (trimT - this.trimKg) * Math.min(1, dt / 1.2);
    let Bkg = this.buoyancyAt(depth, outL) + this.trimKg;
    // Tamamen sudan çıkarsa (teknede) — tüm ağırlık
    const totalMass = 75 + this.weight + 18 + this.tank.volume * this.tankP * GAS_DENSITY;
    if (subFrac <= 0) Bkg = -totalMass;
    this.onSurface = top > -0.05;

    // --- Kuvvetler ---
    const cur = env.current;
    const vr = v3(this.vel.x - cur.x, this.vel.y - cur.y, this.vel.z - cur.z);
    const vf = dot(vr, f), vu = dot(vr, u), vs = dot(vr, r);
    const q = 0.5 * RHO_SW;
    const wet = subFrac > 0 ? 1 : 0.004; // havada (tekneden atlarken) su direnci yok
    // Doğrusal terimler: vuruş yokken süzülme kısalır; yan ve dikeyde finler omurga gibi çalışır
    const linF = 9 + (1 - Math.min(1, this.kickPower * 2)) * 16;
    const dF = -(q * 0.13 * Math.abs(vf) * vf + linF * vf) * wet;
    const dU = -(q * 0.62 * Math.abs(vu) * vu + 24 * vu) * wet;
    const dS = -(q * 0.36 * Math.abs(vs) * vs + 34 * vs) * wet;

    let Fx = f.x * (thrust + dF) + u.x * dU + r.x * (dS + scull);
    let Fy = f.y * (thrust + dF) + u.y * dU + r.y * (dS + scull) + Bkg * G;
    let Fz = f.z * (thrust + dF) + u.z * dU + r.z * (dS + scull);
    // Yüzey dalgasında ek sönüm (dalgıç yüzeyde dik durur, dalga yapar)
    if (this.onSurface && subFrac > 0) Fy -= 140 * this.vel.y;
    // Yüzeyde itiş verimi düşük, dikeye yönelmez
    if (this.onSurface && thrust * f.y > 0) Fy -= thrust * f.y * 0.8;

    const m = DIVER.mass;
    this.vel.x += (Fx / m) * dt;
    this.vel.y += (Fy / m) * dt;
    this.vel.z += (Fz / m) * dt;
    this.pos.x += this.vel.x * dt;
    this.pos.y += this.vel.y * dt;
    this.pos.z += this.vel.z * dt;

    // --- Çarpışma ---
    this.contactCooldown = Math.max(0, this.contactCooldown - dt);
    const contacts = env.collide(this.pos, 0.42);
    for (const c of contacts) {
      this.pos.x += c.n.x * c.pen; this.pos.y += c.n.y * c.pen; this.pos.z += c.n.z * c.pen;
      const vn = dot(this.vel, c.n);
      if (vn < 0) {
        this.vel.x -= c.n.x * vn * 1.15; this.vel.y -= c.n.y * vn * 1.15; this.vel.z -= c.n.z * vn * 1.15;
        this.vel.x *= 0.85; this.vel.z *= 0.85;
        if (this.contactCooldown <= 0 && -vn > 0.03) {
          this.contactCooldown = 1.5;
          if (c.kind === 'coral') { this.coralContacts++; ev.push('coral'); }
          else if (c.kind !== 'boat') { this.bottomContacts++; ev.push('contact'); }
        }
      }
    }

    // Fin konumu (silt kaldırma kontrolü için)
    this.finPos = v3(this.pos.x - f.x * 1.1 - u.x * 0.2, this.pos.y - f.y * 1.1 - u.y * 0.2, this.pos.z - f.z * 1.1 - u.z * 0.2);
    this.deco.update(dt, ambientPressure(Math.max(0, -this.pos.y)));
  }
}
