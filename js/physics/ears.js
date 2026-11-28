// Orta kulak basıncı: inişte manuel eşitleme (Valsalva), çıkışta pasif tahliye.
// Eşikler göreli: kulak zarı belli bir HACİM değişimini tolere eder (Boyle). Yüzeyde 1 m iniş orta kulak
// havasını %10 sıkıştırır, 20 m'de yalnız %3. Bu yüzden ilk metrelerde sık, derinde seyrek eşitlenir.
// Değerler yüzey basıncına (1 bar) göre bar; derinde mutlak basınçla orantılı büyür
// (ör. rahatsızlık yüzeyde ~0.7 m, 10 m'de ~1.4 m, 20 m'de ~2.1 m inişte).
export const EAR = {
  prompt: 0.07,   // rahatsızlık hissi (eşitleme zamanı)
  pain: 0.14,     // ağrı
  lock: 0.24,     // östaki tüpleri kilitlenir: eşitleme başarısız
  rupture: 0.45,  // kulak zarı yırtılması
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
    this.sinceRupture = 0;
  }

  // Valsalva denemesi
  equalize(Pamb) {
    if (this.cooldown > 0) return 'cooldown';
    this.cooldown = 0.6;
    const diff = this.diff(Pamb);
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
    if (this.ruptured) { this.pMid = Pamb; this.sinceRupture += dt; } // yırtık zar basıncı eşitler (ama hasar var)
    const diff = this.diff(Pamb);
    if (diff > EAR.pain) this.painTime += dt;
    if (diff > EAR.rupture && !this.ruptured) { this.ruptured = true; this.events.push('rupture'); }
  }

  // Etkin basınç farkı (yüzey barı cinsinden): fark / orta kulak mutlak basıncı
  diff(Pamb) { return (Pamb - this.pMid) / Math.max(1, this.pMid); }

  // 0..1 baş dönmesi: orta kulağa giren soğuk su iç kulağı uyarır (kalorik vertigo).
  // Yırtılma anında güçlü dönme hissi, ~1 dk içinde söner; hasar boyunca hafif sersemlik kalır.
  vertigo() {
    if (!this.ruptured) return 0;
    const t = this.sinceRupture;
    return Math.min(1, t / 0.6) * (0.4 + 0.6 * Math.exp(-t / 45));
  }

  // 0..1 ağrı seviyesi
  pain(Pamb) {
    const d = this.diff(Pamb);
    return Math.max(0, Math.min(1, (d - EAR.prompt) / (EAR.rupture - EAR.prompt)));
  }
}
