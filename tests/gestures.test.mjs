import assert from 'node:assert/strict';
import test from 'node:test';
import { classifyPair, pairDelta, pairFrame } from '../js/editor/gestures.js';

const P = (x, y) => ({ x, y });

test('sıkıştırma ölçeği parmak aralığının oranıdır', () => {
  const d = pairDelta(pairFrame(P(100, 100), P(200, 100)), pairFrame(P(50, 100), P(250, 100)));
  assert.equal(d.scale, 2);
  assert.equal(d.dx, 0);
  assert.equal(d.dy, 0);
});

test('çevirme açısı saat yönünde pozitif ve ±π sınırında sarılır', () => {
  const d = pairDelta(pairFrame(P(0, 0), P(100, 0)), pairFrame(P(0, 0), P(0, 100)));
  assert.ok(Math.abs(d.rot - Math.PI / 2) < 1e-9);
  const w = pairDelta({ cx: 0, cy: 0, d: 1, ang: Math.PI - 0.1 }, { cx: 0, cy: 0, d: 1, ang: -Math.PI + 0.1 });
  assert.ok(Math.abs(w.rot - 0.2) < 1e-9);
});

test('iki parmak birlikte dikey kayınca eğim, aksi halde harita jesti', () => {
  assert.equal(classifyPair(P(100, 300), P(200, 300), P(101, 260), P(199, 262)), 'tilt');
  assert.equal(classifyPair(P(100, 300), P(200, 300), P(60, 300), P(240, 300)), 'map');      // sıkıştırma
  assert.equal(classifyPair(P(100, 300), P(200, 300), P(140, 300), P(240, 300)), 'map');     // yatay kaydırma
  assert.equal(classifyPair(P(100, 300), P(200, 300), P(100, 260), P(200, 340)), 'map');     // çevirme
  assert.equal(classifyPair(P(100, 300), P(200, 300), P(102, 298), P(201, 301)), null);      // henüz az
});

test('parmaklardan biri geride kalsa da dikey kaydırma eğimdir', () => {
  // yan yana iki parmak (55 px): öndeki 16 px, geride kalan 6 px indi
  assert.equal(classifyPair(P(300, 200), P(355, 205), P(301, 216), P(355, 211)), 'tilt');
  // geride kalan henüz kıpırdamadı: karar beklenir, yetişince eğim
  assert.equal(classifyPair(P(300, 200), P(355, 200), P(302, 222), P(355, 200)), null);
  assert.equal(classifyPair(P(300, 200), P(355, 200), P(302, 226), P(355, 212)), 'tilt');
  // bir parmak sabit, öteki 30 px'den fazla döndü: çevirme
  assert.equal(classifyPair(P(300, 200), P(355, 200), P(300, 200), P(352, 236)), 'map');
  // parmaklar üst üste dizili (dikey çift) ve birlikte yukarı
  assert.equal(classifyPair(P(300, 200), P(305, 260), P(300, 186), P(306, 248)), 'tilt');
  // hafif çapraz kayma da eğim
  assert.equal(classifyPair(P(300, 200), P(360, 200), P(306, 230), P(364, 232)), 'tilt');
  // dikey ama parmaklar açılıyor: yakınlaştırma
  assert.equal(classifyPair(P(300, 200), P(360, 200), P(280, 212), P(380, 216)), 'map');
});
