// Dalış bilgisayarı: derinlik/süre, NDL, deko planı, çıkış hızı, emniyet beklemesi, ppO₂, alarmlar ve profil kaydı.
import { ambientPressure } from './config.js';

export const ASCENT_LIMIT = 10; // m/dk
const STOP_TOP = 3, STOP_BOTTOM = 6;

// Dalış öncesi ayarlar (teknede bilekten yapılır)
export const PC_DEFAULTS = { o2: 21, gfLo: 40, gfHi: 85, ppo2: 1.4, stop: 3, alarm: 0, water: 'salt' };
export const PC_OPTIONS = {
  o2: [21, 22, 24, 26, 28, 30, 32, 34, 36, 40],
  // Gerçek bilgisayarlardaki gibi iki GF de 10–100 arasında 5'er adımla; GF düşük, GF yüksekten büyük olamaz
  gfLo: [10, 15, 20, 25, 30, 35, 40, 45, 50, 55, 60, 65, 70, 75, 80, 85, 90, 95, 100],
  gfHi: [10, 15, 20, 25, 30, 35, 40, 45, 50, 55, 60, 65, 70, 75, 80, 85, 90, 95, 100],
  ppo2: [1.2, 1.3, 1.4, 1.5, 1.6],
  stop: [0, 3, 5],
  alarm: [0, 12, 18, 25, 30, 40],
  water: ['salt', 'fresh'],
};
// Maksimum çalışma derinliği (m, tuzlu su)
export const mod = (o2, ppo2) => Math.floor(((ppo2 / (o2 / 100)) - 1) * 10);

export class DiveComputer {
  constructor(pc = PC_DEFAULTS) {
    const s = this.settings = { ...PC_DEFAULTS, ...pc };
    const fO2 = s.o2 / 100;
    const STOP_TIME = Math.max(1, s.stop) * 60;
    this.stopTime = STOP_TIME;
    // Tatlı su ayarı: basınçtan derinliğe çevirirken tatlı su yoğunluğu (deniz suyunda ~%2.5 derin okur)
    this.depthFactor = s.water === 'fresh' ? 1.025 : 1;
    this.fO2 = fO2;
    this.state = 'predive';    // predive | diving | ended
    this.diveTime = 0;
    this.maxDepth = 0;
    this.depthIntegral = 0;
    this.depth = 0;
    this.hist = [];            // [t, depth]
    this.clock = 0;
    this.rate = 0;             // + çıkış, - iniş (m/dk)
    this.ndl = Infinity;
    this.plan = null;
    this.ceiling = 0;
    this.ppO2 = fO2;
    this.safetyStop = { required: false, remaining: STOP_TIME, total: STOP_TIME, active: false, done: false, missed: false };
    this.violations = { ascent: 0, ascentSevere: 0, ceiling: 0, ppO2: 0, missedStop: false, decoEntered: false, minNDL: Infinity };
    this.fastTime = 0;
    this.ceilTime = 0;
    this.alarms = new Set();
    this.profile = [];
    this.profileTimer = 0;
    this.calcTimer = 0;
    this.surfaceTimer = 0;
    this.events = [];
    this.lastAlarmBeep = 0;
    this.gf99 = 0;
    this.surfGF = 0;
    this.tts = 0;
    this.tissues = new Float32Array(16);
    this.bearing = null;
  }

  update(dt, trueDepth, deco) {
    this.events.length = 0;
    this.clock += dt;
    const P = ambientPressure(trueDepth);
    const depth = trueDepth * this.depthFactor;   // bilgisayarın okuduğu derinlik
    this.depth = depth;
    this.ppO2 = this.fO2 * P;

    if (this.state === 'predive' && depth > 1.2) { this.state = 'diving'; this.events.push('diveStart'); }
    if (this.state !== 'diving') { this.rate = 0; return; }

    this.diveTime += dt;
    this.maxDepth = Math.max(this.maxDepth, depth);
    this.depthIntegral += depth * dt;

    // Çıkış hızı: 5 sn kayan pencere + anlık ~1 sn hız kontrolü (kısa 1 m kaya atlamasında durulunca yanlış alarm çalmasın)
    this.hist.push([this.clock, depth]);
    while (this.hist.length > 2 && this.clock - this.hist[0][0] > 5) this.hist.shift();
    const [t0, d0] = this.hist[0];
    const span = this.clock - t0;
    if (span > 0.6) this.rate += (((d0 - depth) / span) * 60 - this.rate) * Math.min(1, dt * 2.2);
    let recent = this.hist[0];
    for (let i = this.hist.length - 2; i >= 0; i--) {
      if (this.clock - this.hist[i][0] >= 1.0) { recent = this.hist[i]; break; }
    }
    const rSpan = this.clock - recent[0];
    const instRate = rSpan > 0.25 ? ((recent[1] - depth) / rSpan) * 60 : this.rate;

    // Hesaplamalar 1 Hz
    this.calcTimer -= dt;
    if (this.calcTimer <= 0) {
      this.calcTimer = 1;
      this.ndl = deco.ndl(P);
      if (this.diveTime > 30) this.violations.minNDL = Math.min(this.violations.minNDL, this.ndl);
      if (this.ndl <= 0) {
        this.violations.decoEntered = true;
        this.plan = deco.plan(trueDepth);
        if (this.plan.firstStop > deco.firstStopDepth) deco.firstStopDepth = this.plan.firstStop;
      } else this.plan = null;
      this.ceiling = deco.ceiling(deco.gfAt(trueDepth));
      this.gf99 = deco.gf99(P);
      this.surfGF = deco.surfGF();
      deco.tissues(this.tissues);
      this.tts = this.plan ? this.plan.tts : trueDepth / 9 + (this.safetyStop.required && !this.safetyStop.done && this.settings.stop ? this.safetyStop.remaining / 60 : 0);
    }

    this.alarms.clear();
    // Çıkış hızı alarmı: hem 5 sn ortalama > 10 m/dk hem de yükseliş hâlâ sürüyorsa (1.2 sn veya >15 m/dk'da 0.5 sn) uyarır
    const stillRising = instRate > ASCENT_LIMIT * 0.6;
    if (this.rate > ASCENT_LIMIT && stillRising) {
      this.fastTime += dt;
      if (this.fastTime >= 1.2 || (this.rate > 15 && this.fastTime >= 0.5)) this.alarms.add('ascent');
      if (this.fastTime > 3.5 && this.fastTime - dt <= 3.5) { this.violations.ascent++; this.events.push('ascentViolation'); }
      if (this.rate > 18 && this.fastTime > 2) this.violations.ascentSevere += dt;
    } else this.fastTime = Math.max(0, this.fastTime - dt * 2.5);

    // Tavan ihlali
    if (this.ceiling > 0 && depth < this.ceiling - 0.4) {
      this.alarms.add('ceiling');
      this.ceilTime += dt;
      if (this.ceilTime > 5 && this.ceilTime - dt <= 5) this.violations.ceiling++;
    } else this.ceilTime = 0;

    if (this.ppO2 > this.settings.ppo2) this.alarms.add(this.ppO2 > 1.6 ? 'ppO2crit' : 'ppO2');
    if (this.settings.alarm && depth > this.settings.alarm) this.alarms.add('depth');
    if (this.ppO2 > 1.6) this.violations.ppO2 += dt;
    if (this.ndl > 0 && this.ndl < 5) this.alarms.add('ndlLow');
    if (this.ndl <= 0) this.alarms.add('deco');

    // Emniyet beklemesi (10 m'den derine inildiyse)
    const ss = this.safetyStop;
    if (this.maxDepth > 10 && !ss.required && this.settings.stop) ss.required = true;
    if (ss.required && !ss.done) {
      const inZone = depth <= STOP_BOTTOM + 0.3 && depth >= STOP_TOP - 0.3;
      if (inZone && this.ndl > 0) {
        if (!ss.active) this.events.push('stopStart');
        ss.active = true;
        ss.remaining -= dt;
        if (ss.remaining <= 0) { ss.done = true; ss.active = false; this.events.push('stopDone'); }
      } else {
        if (ss.active && depth > STOP_BOTTOM + 3) { ss.remaining = this.stopTime; } // derine dönerse sıfırla
        ss.active = false;
      }
      if (depth < 1.5 && !ss.done && ss.remaining < this.stopTime + 1) ss.missed = true;
    }

    // Profil kaydı
    this.profileTimer -= dt;
    if (this.profileTimer <= 0) {
      this.profileTimer = 5;
      this.profile.push({ t: this.diveTime, d: depth, r: this.rate, ndl: this.ndl });
    }

    // Alarm bipi
    if (this.alarms.size && this.clock - this.lastAlarmBeep > 1.0) {
      const crit = this.alarms.has('ascent') || this.alarms.has('ceiling') || this.alarms.has('ppO2crit');
      if (crit || this.clock - this.lastAlarmBeep > 4) {
        this.lastAlarmBeep = this.clock;
        this.events.push(crit ? 'alarmCrit' : 'alarm');
      }
    }
  }

  get avgDepth() { return this.diveTime > 0 ? this.depthIntegral / this.diveTime : 0; }

  finish() {
    if (this.safetyStop.required && !this.safetyStop.done) this.violations.missedStop = true;
    this.state = 'ended';
  }
}
