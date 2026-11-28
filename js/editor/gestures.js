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
 * 'tilt': iki parmak birlikte dikey kayıyor (aralık ve açı neredeyse sabit) → kamera eğimi.
 * 'map' : kaydır + yakınlaş + döndür. null: henüz karar için hareket az.
 * a0/b0 başlangıç, a1/b1 şimdiki konumlar.
 */
export function classifyPair(a0, b0, a1, b1, { minMove = 10 } = {}) {
  const da = { x: a1.x - a0.x, y: a1.y - a0.y }, db = { x: b1.x - b0.x, y: b1.y - b0.y };
  const f0 = pairFrame(a0, b0), f1 = pairFrame(a1, b1), d = pairDelta(f0, f1);
  const moved = Math.max(Math.hypot(da.x, da.y), Math.hypot(db.x, db.y), Math.abs(f1.d - f0.d));
  if (moved < minMove) return null;
  const vertical = (v) => Math.abs(v.y) > 2 * Math.abs(v.x) && Math.abs(v.y) > minMove * 0.6;
  const together = Math.sign(da.y) === Math.sign(db.y);
  if (vertical(da) && vertical(db) && together && Math.abs(d.scale - 1) < 0.12 && Math.abs(d.rot) < 0.12) return 'tilt';
  return 'map';
}
