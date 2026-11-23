// Bühlmann ZHL-16C (azot) + Gradient Factor. NDL, tavan ve dekompresyon planı.
import { P_SURF, PH2O, BAR_PER_M, ambientPressure } from '../config.js';

const HT = [5.0, 8.0, 12.5, 18.5, 27.0, 38.3, 54.3, 77.0, 109.0, 146.0, 187.0, 239.0, 305.0, 390.0, 498.0, 635.0];
const A = [1.1696, 1.0, 0.8618, 0.7562, 0.62, 0.5043, 0.441, 0.4, 0.375, 0.35, 0.3295, 0.3065, 0.2835, 0.261, 0.248, 0.2327];
const B = [0.5578, 0.6514, 0.7222, 0.7825, 0.8126, 0.8434, 0.8693, 0.891, 0.9092, 0.9222, 0.9319, 0.9403, 0.9477, 0.9544, 0.9602, 0.9653];
const LN2 = Math.LN2;
const N = HT.length;

export class Deco {
  constructor(fO2 = 0.21, gfLo = 0.4, gfHi = 0.85) {
    this.fN2 = 1 - fO2;
    this.gfLo = gfLo;
    this.gfHi = gfHi;
    const surfN2 = (P_SURF - PH2O) * 0.7902; // havada doymuş dokular
    this.p = new Float64Array(N).fill(surfN2);
    this.firstStopDepth = 0; // GF eğimi için ilk durak (sabitlenir)
  }

  clone() {
    const d = new Deco(1 - this.fN2, this.gfLo, this.gfHi);
    d.p.set(this.p);
    d.firstStopDepth = this.firstStopDepth;
    return d;
  }

  inspired(Pamb) { return Math.max(0, (Pamb - PH2O) * this.fN2); }

  // Sabit derinlikte dt saniye (Schreiner sabit basınç = Haldane)
  update(dt, Pamb) {
    const pi = this.inspired(Pamb);
    for (let i = 0; i < N; i++) {
      const k = 1 - Math.exp((-dt * LN2) / (HT[i] * 60));
      this.p[i] += (pi - this.p[i]) * k;
    }
  }

  // Doğrusal basınç değişimi sırasında (çıkış simülasyonu) - Schreiner denklemi
  updateLinear(dtSec, P0, P1) {
    const pi0 = this.inspired(P0);
    const R = ((P1 - P0) * this.fN2) / (dtSec / 60); // bar/dk
    const t = dtSec / 60;
    for (let i = 0; i < N; i++) {
      const k = LN2 / HT[i];
      this.p[i] = pi0 + R * (t - 1 / k) - (pi0 - this.p[i] - R / k) * Math.exp(-k * t);
    }
  }

  // Yüzeye izin verilen doku basıncı (GF hi)
  surfaceLimit(i) {
    const m = P_SURF / B[i] + A[i];
    return P_SURF + this.gfHi * (m - P_SURF);
  }

  // Dakika cinsinden dekompresyonsuz limit (sabit derinlik varsayımı). 0 = deko.
  ndl(Pamb) {
    const pi = this.inspired(Pamb);
    let best = Infinity;
    for (let i = 0; i < N; i++) {
      const lim = this.surfaceLimit(i);
      if (this.p[i] >= lim) return 0;
      if (pi <= lim) continue;
      const t = (-HT[i] / LN2) * Math.log((lim - pi) / (this.p[i] - pi));
      if (t < best) best = t;
    }
    return best;
  }

  // Verilen GF ile tolere edilebilir en düşük ortam basıncı → tavan derinliği (m)
  ceiling(gf) {
    let maxP = 0;
    for (let i = 0; i < N; i++) {
      const tol = (this.p[i] - A[i] * gf) / (gf / B[i] + 1 - gf);
      if (tol > maxP) maxP = tol;
    }
    return Math.max(0, (maxP - P_SURF) / BAR_PER_M);
  }

  gfAt(depth) {
    if (this.firstStopDepth <= 0) return this.gfHi;
    const f = Math.min(1, Math.max(0, depth / this.firstStopDepth));
    return this.gfHi + (this.gfLo - this.gfHi) * f;
  }

  // Mevcut durumdan yüzeye çıkış planı. ascentRate m/dk, duraklar 3 m katları.
  plan(depth, ascentRate = 9, lastStop = 3) {
    const sim = this.clone();
    const stops = [];
    let d = depth;
    let tts = 0;
    let first = Math.ceil(sim.ceiling(sim.gfLo) / 3) * 3;
    if (first <= 0) {
      return { stops, tts: depth / ascentRate, firstStop: 0 };
    }
    if (first > d) first = Math.ceil(d / 3) * 3;
    sim.firstStopDepth = Math.max(sim.firstStopDepth, first);
    // İlk durağa çık
    const toFirst = Math.max(0, d - first);
    if (toFirst > 0) {
      const dt = (toFirst / ascentRate) * 60;
      sim.updateLinear(dt, ambientPressure(d), ambientPressure(first));
      tts += dt / 60;
    }
    d = first;
    let guard = 0;
    while (d > 0 && guard++ < 400) {
      const next = d - 3 < lastStop ? 0 : d - 3;
      let mins = 0;
      while (sim.ceiling(sim.gfAt(next)) > next + 0.01 && mins < 300) {
        sim.update(60, ambientPressure(d));
        mins++;
      }
      if (mins > 0) stops.push({ depth: d, minutes: mins });
      tts += mins;
      const dt = ((d - next) / ascentRate) * 60;
      sim.updateLinear(dt, ambientPressure(d), ambientPressure(next));
      tts += dt / 60;
      d = next;
    }
    return { stops, tts, firstStop: first };
  }

  // GF99: en yüklü bölmenin, verilen ortam basıncındaki M-değerine göre aşırı doygunluğu (%).
  // Doku ortamdan düşük basınçtaysa (gaz alıyorsa) 0.
  gf99(Pamb) {
    let m = 0;
    for (let i = 0; i < N; i++) {
      const M = Pamb / B[i] + A[i];
      const g = (this.p[i] - Pamb) / (M - Pamb);
      if (g > m) m = g;
    }
    return m * 100;
  }

  surfGF() { return this.gf99(P_SURF); }

  // Her bölmenin yüzey M-değerine oranı (0..1+), doku grafiği için
  tissues(out = new Float32Array(N)) {
    for (let i = 0; i < N; i++) out[i] = this.p[i] / (P_SURF / B[i] + A[i]);
    return out;
  }

  // En yüklü bölmenin yüzey M-değerine göre yüzdesi (gösterge için)
  loading() {
    let m = 0;
    for (let i = 0; i < N; i++) {
      const raw = P_SURF / B[i] + A[i];
      const pct = (this.p[i] - (P_SURF - PH2O) * 0.79) / (raw - (P_SURF - PH2O) * 0.79);
      if (pct > m) m = pct;
    }
    return Math.max(0, m);
  }
}
