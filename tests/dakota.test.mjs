import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { addObject, baseHeight, createMap, decode, encode, heightFn, routeLegs } from '../js/maps/core.js';

const readPacoz = () => decode(JSON.parse(readFileSync(new URL('../maps/bodrum-pacoz.json', import.meta.url), 'utf8')));

test('Dakota parçaları kaydedilip açılınca eğimlerini korur', () => {
  const map = createMap({ id: 'dakota-test', name: 'Dakota testi', populate: false });
  for (const type of ['dakota_engine', 'dakota_wing', 'dakota_tail']) {
    assert.equal(addObject(map, type, 4, -8, Math.PI, 1, { pitch: 0.35, roll: -0.55 }), true);
  }
  const saved = encode(map);
  assert.deepEqual(saved.objects[1], ['dakota_wing', 4, -8, 3.142, 1, 0.35, -0.55]);
  assert.deepEqual(decode(saved).objects, map.objects);
});

test('eski nesne kayıtları beş alanlı olarak açılır ve kaydedilir', () => {
  const map = createMap({ id: 'dakota-test', name: 'Dakota testi', populate: false });
  const oldObject = ['wreck', 4, -8, 0.3, 1];
  const oldMap = { ...encode(map), objects: [oldObject] };
  const loaded = decode(oldMap);
  assert.equal(loaded.objects[0].roll, undefined);
  assert.deepEqual(encode(loaded).objects, [oldObject]);
});

test('Paçoz batık parçaları yamaca yayılır ve tekne rotası suda kalır', () => {
  const map = readPacoz();
  const parts = map.objects.filter((o) => o.t.startsWith('dakota_'));
  assert.deepEqual(parts.map((o) => o.t).sort(), ['dakota_engine', 'dakota_tail', 'dakota_wing']);
  const engine = parts.find((o) => o.t === 'dakota_engine');
  const wing = parts.find((o) => o.t === 'dakota_wing');
  const tail = parts.find((o) => o.t === 'dakota_tail');
  assert.ok(Math.cos(wing.r) < -0.99, 'Kokpit batıya bakmalı');
  const heightAt = heightFn(map);
  assert.ok(heightAt(engine.x, engine.z) > heightAt(wing.x, wing.z));
  assert.ok(tail.x > wing.x && heightAt(tail.x, tail.z) < heightAt(wing.x, wing.z));
  assert.ok(-heightAt(map.boat.x, map.boat.z) > 4.5);
  const legs = routeLegs(map);
  assert.ok(map.route.loop && legs.length > 4);
  for (const leg of legs) {
    const steps = Math.ceil(leg.dist * 2);
    for (let i = 0; i <= steps; i++) {
      const t = i / steps;
      const x = leg.a.x + (leg.b.x - leg.a.x) * t;
      const z = leg.a.z + (leg.b.z - leg.a.z) * t;
      assert.ok(-heightAt(x, z) > 0.6, `Rota ayağı ${leg.i} suda kalmalı`);
    }
  }
});

test('Paçoz batığının altındaki yamaç açığa doğru kesintisiz derinleşir', () => {
  const map = readPacoz();
  for (let x = 10; x <= 75; x += 2) {
    for (let z = -5; z <= 55; z += 3) {
      const height = baseHeight(map, x, z);
      const offshore = baseHeight(map, x, z + 3);
      assert.ok(offshore <= height + 0.15, `x=${x}, z=${z}: zeminde yerel çukur kenarı oluştu`);
    }
  }
});
