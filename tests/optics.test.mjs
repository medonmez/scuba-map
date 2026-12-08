// Su optiği: görüş mesafesi tanımı, renk–görüş ayrımı ve güneş gölgesi yükseklik haritası
import test from 'node:test';
import assert from 'node:assert/strict';
import * as M from '../js/maps/core.js';

const best = (o, r) => Math.max(...M.opticsTransmit(o.kAbs, o.scatterQ, o.visibility, r));

test('görüş: büyük nesnenin kontrastı tam ayarlanan mesafede %2', () => {
  for (const preset of Object.keys(M.WATER_PRESETS)) for (const visibility of [6, 15, 25, 40]) {
    const o = M.waterOptics({ preset, visibility });
    if (o.scatterQ === 0) continue;   // soğurma tek başına daha kısa görüş veriyor (ör. bulanık liman + 40 m)
    assert.ok(Math.abs(best(o, visibility) - M.VIS_CONTRAST) < 1e-6, `${preset} ${visibility} m`);
    // Yakın mesafe net: görüşün üçte birinde kontrastın %40'ından fazlası kalır (saçılmanın baskın olduğu sularda; eski modelde ~%25)
    if (o.scatterQ > 2) assert.ok(best(o, visibility / 3) > 0.4, `${preset} ${visibility} m yakın net değil`);
    // Çizim uzaklığı görüşün ötesinde, ama sonsuz değil
    const far = M.opticsFar(o.kAbs, o.scatterQ, o.visibility);
    assert.ok(far > visibility && far < visibility * 2, `${preset} ${visibility} m far ${far}`);
  }
});

test('görüş suyun rengini değiştirmez: soğurma yalnız su tipinden', () => {
  for (const preset of Object.keys(M.WATER_PRESETS)) {
    const a = M.waterOptics({ preset, visibility: 8 }), b = M.waterOptics({ preset, visibility: 40 });
    assert.deepEqual(a.kAbs, b.kAbs, preset);
    assert.ok(a.scatter > b.scatter, `${preset}: düşük görüş daha çok saçılma`);
  }
});

test('güneş gölgesi: duvarın güneşe ters dibi gölgede, açık kumluk aydınlık', () => {
  const m = M.createMap({ id: 'golge-deneme', name: 'Gölge', template: 'flat' });
  const n = m.res, half = m.size / 2, cell = m.size / (n - 1);
  // Kuzey yarı −5 m sığlık, güney yarı −25 m: aralarında doğuya uzanan dik duvar (z = 0)
  for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) m.heights[j * n + i] = -half + j * cell < 0 ? -5 : -25;
  // Güneş kuzeyden, 40° yükseklikte: duvarın güney dibi gölgede kalmalı
  const sh = M.sunShadowHeights(m, 40, 0);
  const at = (x, z) => { const i = Math.round((x + half) / cell), j = Math.round((z + half) / cell); return sh.h[j * n + i]; };
  assert.ok(at(0, 4) > -24, 'duvar dibi (güney, 4 m) gölgede olmalı');
  assert.ok(at(0, 4) < -5, 'duvar dibinin üst suyu aydınlık olmalı');
  assert.ok(at(0, half * 0.8) < -25, 'duvardan uzak güney kumluk aydınlık');
  assert.ok(at(0, -half * 0.5) < -5, 'sığlık aydınlık');
  // Güneş güneyden: duvar dibi aydınlık
  const sh2 = M.sunShadowHeights(m, 40, 180);
  const j = Math.round((4 + half) / cell), i = Math.round(half / cell);
  assert.ok(sh2.h[j * n + i] < -25, 'güneye bakan duvar dibi aydınlık');
});
