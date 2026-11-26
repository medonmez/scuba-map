// Akciğer hacmi döngüsü, regülatörden gaz çekişi ve nefes tutma / boşaltma kontrolü.
import { DIVER } from '../config.js';

const smooth = (t) => t * t * (3 - 2 * t);

export class Breathing {
  constructor() {
    this.vol = DIVER.frc + 0.2;
    this.phase = 'out';
    this.phaseT = 0;
    this.phaseDur = 2;
    this.startVol = this.vol;
    this.targetVol = DIVER.frc;
    this.mode = 'auto';         // auto | hold | exhale
    this.holdTime = 0;          // nefes alınmadan geçen süre
    this.rate = 7.5;            // nefes/dk (sakin dalış temposu: ~8.0 sn/nefes)
    this.tidal = 0.6;
    this.exhaleFlow = 0;        // L/s (ortam basıncında) — kabarcık üretimi
    this.inhaleFlow = 0;
    this.lastInhaleStart = false;
    this.lastExhaleStart = false;
    this.starved = false;       // tüp boş / regülatör gaz veremiyor
    this.hardBreathing = 0;     // 0..1 düşük tüp basıncında direnç
    this.forcedRelease = false;
  }

  _startPhase(phase, target, dur) {
    this.phase = phase;
    this.phaseT = 0;
    this.phaseDur = Math.max(0.2, dur);
    this.startVol = this.vol;
    this.targetVol = target;
    if (phase === 'in') this.lastInhaleStart = true;
    if (phase === 'out') this.lastExhaleStart = true;
  }

  /**
   * @param dt saniye
   * @param rmv dakika hacmi (L/dk, ortam basıncında hacim olarak)
   * @param input {inhale:bool, exhale:bool}
   * @param supply 0..1 — regülatörün verebildiği akış oranı
   * @returns çekilen gaz (ortam basıncında litre)
   */
  update(dt, rmv, input, supply) {
    this.lastInhaleStart = false;
    this.lastExhaleStart = false;
    this.forcedRelease = false;
    const prevVol = this.vol;

    this.rate = Math.min(24, Math.max(5.5, this.rate));
    this.tidal = Math.min(2.4, rmv / this.rate);
    const period = 60 / this.rate;

    // CO₂ birikimi: uzun nefes tutma/boşaltma zorla bırakılır
    let wantInhale = input.inhale, wantExhale = input.exhale;
    if (this.holdTime > 25) {
      wantInhale = false; wantExhale = false;
      if (this.mode !== 'auto') this.forcedRelease = true;
    }

    if (wantInhale && supply > 0.05) {
      if (this.mode !== 'hold') { this.mode = 'hold'; this._startPhase('in', DIVER.tlc - 0.3, (DIVER.tlc - 0.3 - this.vol) / 1.6); }
    } else if (wantExhale) {
      if (this.mode !== 'exhale') { this.mode = 'exhale'; this._startPhase('out', DIVER.rv + 0.25, (this.vol - DIVER.rv) / 1.1); }
    } else if (this.mode !== 'auto') {
      this.mode = 'auto';
      // Bırakınca: tutulan nefesi ver ya da boşaltılmış akciğeri doldur
      if (this.vol > DIVER.frc + this.tidal * 0.6) this._startPhase('out', DIVER.frc, period * 0.36);
      else this._startPhase('in', DIVER.frc + this.tidal, period * 0.28);
    }

    this.phaseT += dt;
    const k = Math.min(1, this.phaseT / this.phaseDur);
    let target = this.startVol + (this.targetVol - this.startVol) * smooth(k);

    // Gaz arzı yetersizse akciğer dolamaz
    if (target > this.vol) {
      const want = target - this.vol;
      target = this.vol + want * Math.max(0, Math.min(1, supply));
      this.starved = supply < 0.3;
    } else this.starved = false;
    this.vol = target;

    if (this.mode === 'auto' && k >= 1) {
      if (this.phase === 'in') this._startPhase('out', DIVER.frc, period * 0.36);
      else if (this.phase === 'out') { this.phase = 'pause'; this.phaseT = 0; this.phaseDur = period * 0.36; this.startVol = this.targetVol = this.vol; }
      else this._startPhase('in', DIVER.frc + this.tidal, period * 0.28);
    }

    const dv = this.vol - prevVol;
    this.inhaleFlow = dv > 0 ? dv / dt : 0;
    this.exhaleFlow = dv < 0 ? -dv / dt : 0;

    // Nefes tutma süresi: akciğer dolu tutuluyorsa ya da boş bekleniyorsa
    if (this.mode !== 'auto' && k >= 1) this.holdTime += dt;
    else if (this.lastInhaleStart || this.mode === 'auto') this.holdTime = Math.max(0, this.holdTime - dt * 4);

    return Math.max(0, dv);
  }

  get breathHeld() { return this.mode === 'hold' && this.phaseT >= this.phaseDur * 0.9; }
}
