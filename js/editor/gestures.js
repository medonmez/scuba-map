// İki parmak jestinin saf matematiği (DOM ve Three.js'ten bağımsız; tests/gestures.test.mjs).
// Noktalar ekran pikseli: { x, y } (y aşağı doğru artar).

/** İki parmağın orta noktası, aralığı ve açısı (radyan, ekran yönünde: saat yönü pozitif). */
export function pairFrame(a, b) {
  return { cx: (a.x + b.x) / 2, cy: (a.y + b.y) / 2, d: Math.hypot(b.x - a.x, b.y - a.y), ang: Math.atan2(b.y - a.y, b.x - a.x) };
}

/** İki kare arasındaki değişim: orta nokta kayması, ölçek (aralık oranı: >1 parmaklar açıldı), dönüş (−π..π). */
export function pairDelta(prev, cur) {
  let rot = cur.ang - prev.ang;
  if (rot > Math.PI) rot -= 2 * Math.PI; else if (rot < -Math.PI) rot += 2 * Math.PI;
  return { dx: cur.cx - prev.cx, dy: cur.cy - prev.cy, scale: prev.d > 0 ? cur.d / prev.d : 1, rot };
}

/**
 * Jest başladıktan sonra yeterince hareket olunca türünü bir kez belirler.
 * 'tilt': iki parmak birlikte dikey kayıyor → kamera eğimi. 'map': kaydır + yakınlaş + döndür. null: henüz karar için hareket az.
 * Karar orta noktanın kaymasına göre verilir, parmak başına değil: gerçek elde parmaklardan biri hep biraz geride kalır,
 * önde gidenin 10 px'i geride kalanın dikeyliğini bozmasın. Aralık değişimi ve dönüşün parmak başına yay boyu,
 * orta noktanın dikey kaymasının yarısından küçükse jest eğimdir.
 * a0/b0 başlangıç, a1/b1 şimdiki konumlar.
 */
export function classifyPair(a0, b0, a1, b1, { minMove = 10 } = {}) {
  const f0 = pairFrame(a0, b0), f1 = pairFrame(a1, b1), d = pairDelta(f0, f1);
  const spread = Math.abs(f1.d - f0.d), arc = Math.abs(d.rot) * (f0.d + f1.d) / 4, mid = Math.hypot(d.dx, d.dy);
  if (Math.max(mid, spread, arc) < minMove) return null;
  const vy = Math.abs(d.dy);
  if (vy > 2 * Math.abs(d.dx) && spread < 0.5 * vy) {
    if (arc < 0.5 * vy) return 'tilt';
    // Tek parmak dikey gidip öteki henüz kıpırdamadıysa bu, eğimin geç kalan parmağı da olabilir, bir parmak
    // etrafında çevirme de: geride kalan yetişene ya da öndeki 3 × minMove gidene kadar karar ertelenir.
    const ma = Math.hypot(a1.x - a0.x, a1.y - a0.y), mb = Math.hypot(b1.x - b0.x, b1.y - b0.y);
    if (Math.min(ma, mb) < 0.35 * Math.max(ma, mb) && Math.max(ma, mb) < 3 * minMove) return null;
  }
  return 'map';
}
