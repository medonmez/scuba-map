// Orta kulak basıncı: inişte manuel eşitleme (Valsalva), çıkışta pasif tahliye.
export const EAR = {
  prompt: 0.05,   // bar — rahatsızlık hissi
  pain: 0.12,     // ağrı
  lock: 0.22,     // östaki tüpleri kilitlenir: eşitleme başarısız
  rupture: 0.42,  // kulak zarı yırtılması
};

export class Ears {
  constructor(P0) {
    this.pMid = P0;
    this.equalizing = 0;
    this.ruptured = false;
    this.events = [];
    this.painTime = 0;
    this.failedAttempts = 0;
    this.cooldown = 0;
  }

  // Valsalva denemesi
  equalize(Pamb) {
    if (this.cooldown > 0) return 'cooldown';
    this.cooldown = 0.6;
    const diff = Pamb - this.pMid;
    if (diff < 0.01) return 'none';
    if (diff >= EAR.lock) { this.failedAttempts++; return 'locked'; }
    this.equalizing = 0.35;
    return 'ok';
  }

  update(dt, Pamb) {
    this.events.length = 0;
    this.cooldown = Math.max(0, this.cooldown - dt);
    if (this.equalizing > 0) {
      this.equalizing -= dt;
      this.pMid += (Pamb - this.pMid) * Math.min(1, dt * 14);
      if (this.equalizing <= 0) { this.pMid = Math.max(this.pMid, Pamb - 0.004); this.events.push('pop'); }
    }
    // Çıkışta östaki tüpü pasif açılır
    if (this.pMid > Pamb + 0.04) {
      this.pMid = Pamb + 0.04;
      if (Math.random() < dt * 3) this.events.push('vent');
    }
    if (this.ruptured) this.pMid = Pamb; // yırtık zar basıncı eşitler (ama hasar var)
    const diff = this.diff(Pamb);
    if (diff > EAR.pain) this.painTime += dt;
    if (diff > EAR.rupture && !this.ruptured) { this.ruptured = true; this.events.push('rupture'); }
  }

  diff(Pamb) { return Pamb - this.pMid; }

  // 0..1 ağrı seviyesi
  pain(Pamb) {
    const d = this.diff(Pamb);
    return Math.max(0, Math.min(1, (d - EAR.prompt) / (EAR.rupture - EAR.prompt)));
  }
}
