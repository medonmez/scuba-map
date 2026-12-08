import assert from 'node:assert/strict';
import test from 'node:test';
import { createMap, decode, encode, boatPath, pathLength, dropOf, validate, baseHeight, headingToYaw, yawToHeading } from '../js/maps/core.js';

// 100 m düz 12 m dip; ortada kuzey-güney uzanan, güney ucu açık bir kara şeridi (x −5..5, z −50..20)
function walledMap() {
  const map = createMap({ id: 'drop-test', name: 'Drop testi', size: 100, template: 'flat', populate: false });
  const n = map.res, c = map.size / (n - 1);
  for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) {
    const x = -50 + i * c, z = -50 + j * c;
    map.heights[j * n + i] = Math.abs(x) < 5 && z < 20 ? 2 : -12;
  }
  return map;
}

test('drop-off kaydedilip yüklenince korunur, kıyı girişi varsa yok sayılır', () => {
  const map = walledMap();
  map.drop = { x: -30, z: -30, heading: 45 };
  const back = decode(encode(map));
  assert.deepEqual(back.drop, { x: -30, z: -30, heading: 45 });
  assert.deepEqual(dropOf(back), back.drop);
  const shore = decode({ ...encode(map), entry: { x: -30, z: 30, heading: 180 } });
  assert.equal(shore.drop, null);
  assert.equal(dropOf(shore), null);
});

test('tekne yolu karayı dolanır ve hep derin suda kalır', () => {
  const map = walledMap();
  const a = { x: -30, z: -30 }, b = { x: 30, z: -30 };
  const P = boatPath(map, a, b);
  assert.ok(P && P.length > 2, 'dönüşlü yol bekleniyor');
  assert.deepEqual(P[0], a); assert.deepEqual(P[P.length - 1], b);
  for (let k = 1; k < P.length; k++) {
    for (let t = 0; t <= 20; t++) {
      const x = P[k - 1].x + (P[k].x - P[k - 1].x) * t / 20, z = P[k - 1].z + (P[k].z - P[k - 1].z) * t / 20;
      assert.ok(-baseHeight(map, x, z) >= 2.5, `yol sığa giriyor: ${x.toFixed(1)}, ${z.toFixed(1)}`);
    }
  }
  assert.ok(pathLength(P) > 60 && pathLength(P) < 160);
  // açık suda düz gider
  assert.equal(boatPath(map, { x: -30, z: 30 }, { x: 30, z: 30 }).length, 2);
});

test('doğrulama: sığ bırakma noktası ve yolsuz alma noktası uyarılır', () => {
  const map = walledMap();
  map.boat = { x: 30, z: -30, yaw: 0 };
  map.drop = { x: 0, z: -30, heading: 90 };
  assert.ok(validate(map).issues.some((s) => s.includes('Bırakma noktası')));
  map.drop = { x: -30, z: -30, heading: 90 };
  assert.ok(!validate(map).issues.some((s) => s.includes('Bırakma') || s.includes('gidemiyor')));
  for (let k = 0; k < map.heights.length; k++) if (Math.floor(k / map.res) > map.res * 0.65) map.heights[k] = 2;   // güney geçidi kapat
  assert.ok(validate(map).issues.some((s) => s.includes('gidemiyor')));
});

test('baş yönü ↔ yaw dönüşümü tekneyle aynı kuralı izler', () => {
  for (const h of [0, 45, 90, 180, 270, 359]) assert.equal(yawToHeading(headingToYaw(h)), h);
  const y = headingToYaw(90);
  assert.ok(Math.abs(Math.cos(y) - 1) < 1e-9);   // doğu: ileri = (cos yaw, −sin yaw) = (1, 0)
});
