import assert from 'node:assert/strict';
import test from 'node:test';
import { createMap, decode, encode, paintSand, profile, routeLegs, smoothProfile, sandAt, sandColorAt, solidTopAt, surfaceHeight, baseHeight, solidIndex, SAND_IDS } from '../js/maps/core.js';
import { ROCK_SHAPES, SOLID_TYPES, shapeTop, shapeTopAt } from '../js/maps/rocks.js';

const flat = (depth = 20) => {
  const map = createMap({ id: 'yuzey-test', name: 'Yüzey testi', size: 100, template: 'flat', populate: false });
  map.heights.fill(-depth);
  map.objects = [];
  return map;
};

test('kaya varyantlarının tepe haritası dolu ve pozitif yükseklikte', () => {
  for (const type of SOLID_TYPES) {
    assert.ok(ROCK_SHAPES[type].length > 0, type);
    for (let k = 0; k < ROCK_SHAPES[type].length; k++) {
      const T = shapeTop(type, k);
      let n = 0, max = -Infinity;
      for (const v of T.top) if (!Number.isNaN(v)) { n++; max = Math.max(max, v); }
      assert.ok(n > 50, `${type}/${k} hücre`);
      assert.ok(max > 0.2, `${type}/${k} tepe ${max}`);
    }
  }
});

test('kaya üstü yüzey zeminden sığdır; rota derinliği kayanın tepesini okur', () => {
  const map = flat(20);
  map.objects.push({ t: 'boulder', x: 0, z: 0, r: 0, s: 2 });
  const top = solidTopAt(map, 0, 0);
  assert.ok(Number.isFinite(top) && top > -20 + 0.5, `kaya tepesi ${top}`);
  assert.equal(surfaceHeight(map, 0, 0), Math.max(baseHeight(map, 0, 0), top));
  assert.equal(surfaceHeight(map, 30, 30), -20);
  map.route = { pts: [{ x: 30, z: 30 }, { x: 0, z: 0 }], loop: false };
  const leg = routeLegs(map)[0];
  assert.equal(leg.d0, 20);
  assert.ok(leg.d1 < 19.5, `kaya üstü derinlik ${leg.d1}`);
});

test('yamaca oturan kayanın eğimi ve tepe yüksekliği birlikte değişir', () => {
  const map = flat();
  map.terrain.detail = 0;
  map.objects.push({ t: 'slab', x: 0, z: 0, r: 0.7, s: 3 });
  const initial = solidIndex(map).byIndex[0];
  map.terrain.rocksFollowSlope = true;
  assert.equal(solidIndex(map).byIndex[0].followsSlope, false);
  for (let j = 0; j < map.res; j++) for (let i = 0; i < map.res; i++) {
    map.heights[j * map.res + i] += 0.7 * map.size * (i / (map.res - 1) - 0.5);
  }
  assert.equal(baseHeight(map, 0, 0), -20);
  const saved = decode(encode(map));
  assert.equal(saved.terrain.rocksFollowSlope, true);
  const slope = solidIndex(map).byIndex[0];
  assert.equal(slope.followsSlope, true);
  assert.ok(slope.y < initial.y - 0.2);
  assert.ok(slope.M[1] < -0.5 && Math.abs(slope.M[7]) < 0.01, 'kaya normali eğimi izler');
  const top = shapeTopAt(slope.T, 0, 0) * slope.sy;
  const x = slope.x + slope.M[1] * top, z = slope.z + slope.M[7] * top;
  const height = slope.y + slope.M[4] * top;
  assert.ok(Math.abs(solidTopAt(map, x, z) - height) < 0.025, 'dünya yüzeyi eğik kaya tepesini bulur');
});

test('kum türü boyanır, kaydedilir ve rengi karışır', () => {
  const map = flat(10);
  assert.equal(encode(map).sand, undefined, 'boyasız harita sand yazmaz');
  const n = paintSand(map, { type: 'dark', region: { circle: { x: 0, z: 0, r: 15 } }, noise: 0 });
  assert.ok(n > 0);
  assert.equal(sandAt(map, 0, 0), 'dark');
  assert.equal(sandAt(map, 40, 40), 'default');
  map.terrain.sandTone = 'white';
  const back = decode(JSON.parse(JSON.stringify(encode(map))));
  assert.equal(back.terrain.sandTone, 'white');
  assert.equal(sandAt(back, 0, 0), 'dark');
  assert.equal(sandAt(back, 40, 40), 'white');
  const dark = sandColorAt(back, 0, 0), white = sandColorAt(back, 40, 40);
  assert.ok(dark[0] < white[0] - 0.2);
  paintSand(back, { type: 'map', noise: 0 });
  assert.equal(sandAt(back, 0, 0), 'white');
  assert.throws(() => paintSand(back, { type: 'pembe' }));
  assert.deepEqual(SAND_IDS, ['white', 'default', 'dark', 'volcanic']);
});

test('kesit yumuşatma kaya sıçramasını düzler, uçları ve uzunluğu korur', () => {
  const map = flat(20);
  map.objects.push({ t: 'boulder', x: 0, z: 0, r: 0, s: 2 });
  const raw = profile(map, -30, 0, 30, 0, 120);
  const sm = smoothProfile(raw, 5);
  assert.equal(sm.length, raw.length);
  const jump = (p) => Math.max(...p.slice(1).map((q, i) => Math.abs(q.depth - p[i].depth)));
  assert.ok(jump(sm) < jump(raw) * 0.6, `ham ${jump(raw)} yumuşak ${jump(sm)}`);
  assert.ok(Math.abs(sm[0].depth - 20) < 1e-9);
  assert.ok(Math.abs(sm.at(-1).depth - 20) < 1e-9);
  assert.ok(Math.min(...sm.map((p) => p.depth)) < 19.5, 'kaya kesitte görünmeye devam eder');
});
