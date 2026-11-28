import assert from 'node:assert/strict';
import test from 'node:test';
import { createMap, decode, encode, routeLegs } from '../js/maps/core.js';

test('rota ayağının derinliği nokta taşındığında zemini izler', () => {
  const map = createMap({ id: 'rota-test', name: 'Rota testi', size: 100, template: 'flat', populate: false });
  const midpoint = (map.res - 1) / 2;
  for (let i = 0; i < map.heights.length; i++) map.heights[i] = -(12 + (i % map.res - midpoint) / midpoint * 10);
  const end = { x: -25, z: 0, d: 34 };
  map.route = { pts: [{ x: 0, z: -25 }, end], loop: false };
  assert.equal(routeLegs(map)[0].d1, 7);
  end.x = 25;
  assert.equal(routeLegs(map)[0].d1, 17);
});

test('eski rota notları ve kapalı dönüş korunur, kayıtlı hedef derinlikler temizlenir', () => {
  const map = createMap({ id: 'rota-test', name: 'Rota testi', template: 'flat', populate: false });
  map.heights.fill(-11);
  const points = [{ x: 0, z: -10, d: 1, n: 'Tekne' }, { x: 10, z: 0, d: 5 }, { x: 0, z: 10, d: 20, n: 'Kaya' }];
  const loaded = decode({ ...encode(map), route: { pts: points, loop: true } });
  assert.deepEqual(encode(loaded).route, {
    pts: [{ x: 0, z: -10, n: 'Tekne' }, { x: 10, z: 0 }, { x: 0, z: 10, n: 'Kaya' }], loop: true,
  });
  const last = routeLegs(loaded).at(-1);
  assert.equal(last.i, points.length);
  assert.equal(last.b.n, 'Tekne');
  assert.equal(last.d1, 11);
});

test('iki noktalı kapalı rota gidiş ve dönüş için ayrı ayak üretir', () => {
  const map = createMap({ id: 'rota-test', name: 'Rota testi', populate: false });
  const a = { x: 0, z: -10 }, b = { x: 0, z: 10 };
  map.route = { pts: [a, b], loop: true };
  assert.deepEqual(routeLegs(map).map((leg) => [leg.i, leg.a, leg.b]), [[1, a, b], [2, b, a]]);
});
