import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';
import * as M from '../js/maps/core.js';
import { buildBriefingTrack, sampleBriefingPose, briefingSpeedFactor } from '../js/editor/briefing-math.js';

const ROOT = fileURLToPath(new URL('../', import.meta.url));
const loadOfficial = (id) => M.decode(JSON.parse(readFileSync(join(ROOT, 'maps', `${id}.json`), 'utf8')));

test('rotasız haritada buildBriefingTrack null döner', () => {
  const cennet = loadOfficial('ibrice-cennet');
  cennet.route = null;
  assert.equal(buildBriefingTrack(cennet), null);
});

test('kıyı girişli git-gel rotası (Cennet) girişten başlar ve girişe döner', () => {
  const cennet = loadOfficial('ibrice-cennet');
  const track = buildBriefingTrack(cennet);
  assert.ok(track);
  assert.equal(track.loop, true);
  assert.equal(track.stops.length, cennet.route.pts.length + 1);
});

test('açık rotada (Oasis Banko) tüm duraklar ve profil doğru kurulur, dönüş ayağı eklenmez', () => {
  const oasis = loadOfficial('oasis-banko');
  const track = buildBriefingTrack(oasis);
  assert.ok(track);
  assert.equal(track.loop, false);
  assert.equal(track.stops.length, oasis.route.pts.length);
  assert.equal(track.stops.at(-1).isReturn, false);
  assert.ok(track.totalDist > 100);
  assert.ok(track.estMinutes >= 10);
  assert.ok(track.profile.length >= 48);

  const start = sampleBriefingPose(track, 0, oasis);
  const mid = sampleBriefingPose(track, track.totalDist * 0.5, oasis);
  const end = sampleBriefingPose(track, track.totalDist, oasis);
  assert.equal(start.activeStop, 0);
  assert.equal(end.activeStop, track.stops.length - 1);
  assert.ok(mid.eyeY < 0, 'su altı kamera yüzeyi geçmemeli');
  assert.ok(mid.eyeY > mid.ground, 'su altı kamera zeminin üstünde kalmalı');
  assert.ok(briefingSpeedFactor(track, 0) < 0.6, 'durakta kamera yavaşlamalı');
});

test('açık rotada (İbrice Cehennem) dönüş ayağı eklenmez ve notlar korunur', () => {
  const cehennem = loadOfficial('ibrice-cehennem');
  const track = buildBriefingTrack(cehennem);
  assert.ok(track);
  assert.equal(track.loop, false);
  assert.equal(track.stops.length, cehennem.route.pts.length);
  assert.equal(track.stops.at(-1).isReturn, false);
  assert.ok(track.stops.some((s) => /Mendirek/i.test(s.note)));
});
