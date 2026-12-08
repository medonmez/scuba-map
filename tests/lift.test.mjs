import assert from 'node:assert/strict';
import test from 'node:test';
import { createMap, decode, encode, addObject, setObjectLift, transformObjects, heightFn, LIFT_MAX } from '../js/maps/core.js';
import { buildSolidIndex } from '../js/maps/rocks.js';

const flat = () => {
  const m = createMap({ id: 'lift-test', name: 'Yükseklik', size: 60, template: 'flat', populate: false });
  m.heights.fill(-10);
  return m;
};

test('yükseklik kaydedilip yüklenince korunur; 0 iken dosyaya yazılmaz', () => {
  const m = flat();
  addObject(m, 'slab', 0, 0, 0, 2, { lift: 3.256 });
  addObject(m, 'rock', 5, 0, 0, 1);
  addObject(m, 'dakota_tail', -5, 0, 0, 1, { pitch: 0.2, roll: 0, lift: 1 });
  const j = encode(m);
  assert.equal(j.objects[0].length, 8);
  assert.equal(j.objects[1].length, 5);
  const back = decode(j);
  assert.equal(back.objects[0].lift, 3.26);
  assert.equal(back.objects[1].lift, undefined);
  assert.equal(back.objects[2].lift, 1);
  assert.equal(back.objects[2].pitch, 0.2);
  assert.equal(setObjectLift({}, 999).lift, LIFT_MAX);
});

test('havadaki kayanın altı boş: altta taban, üstte tavan; yanlarda engel yok', () => {
  const m = flat();
  addObject(m, 'slab', 0, 0, 0, 3, { lift: 3 });
  const S = buildSolidIndex(m.objects, m.seed, heightFn(m));
  const top = S.topAt(0, 0);
  assert.ok(top > -7.5 && top < -5, `tepe ${top}`);
  // Altında (−8.5 m) yüzen dalgıç: zemin dip, tavan kayanın tabanı
  assert.equal(S.topBelow(0, 0, -8.5), -Infinity);
  const ceil = S.ceilAbove(0, 0, -8.5);
  assert.ok(ceil > -8.2 && ceil < top, `tavan ${ceil}`);
  assert.equal(S.blocks(0, 0, -9, -8.3), false);
  assert.equal(S.blocks(0, 0, ceil - 0.1, ceil + 0.1), true);
  // Üstündeki dalgıç için taban kayanın tepesi
  assert.equal(S.topBelow(0, 0, top + 1), top);
  // Yere oturan kaya eskisi gibi tüm sütunu kapatır
  transformObjects(m, { dy: -3 });
  const G = buildSolidIndex(m.objects, m.seed, heightFn(m));
  assert.equal(m.objects[0].lift, undefined);
  assert.ok(G.blocks(0, 0, -9.9, -9.5));
  assert.equal(G.ceilAbove(0, 0, -9.9), Infinity);
});
