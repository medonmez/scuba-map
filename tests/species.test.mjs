import test from 'node:test';
import assert from 'node:assert/strict';
import * as M from '../js/maps/core.js';
import { SCHOOL_SPECIES, RESIDENTS, RESIDENT_IDS, resolveEcosystem, buildEcosystemPlan } from '../js/render/species.js';

test('tüm yerleşik deniz canlıları harita çekirdeğinde kayıtlıdır ve kodlanıp çözülür', () => {
  assert.equal(RESIDENT_IDS.length, 8);
  const m = M.createMap({ name: 'Canlı testi', region: 'kas', populate: false });
  m.life.ecosystem = 'bodrum';
  m.life.invasives = false;
  m.life.biolum = 1.6;
  RESIDENT_IDS.forEach((id, i) => {
    assert.ok(M.OBJECTS[id], `OBJECTS içinde eksik: ${id}`);
    assert.equal(M.OBJECTS[id].creature, true);
    assert.ok(M.addObject(m, id, -20 + i * 5, 10, 0.5, 1.1));
  });
  const dec = M.decode(M.encode(m));
  assert.equal(dec.objects.length, RESIDENT_IDS.length);
  assert.deepEqual(dec.objects.map((o) => o.t), RESIDENT_IDS);
  assert.equal(dec.life.ecosystem, 'bodrum');
  assert.equal(dec.life.invasives, false);
  assert.equal(dec.life.biolum, 1.6);
});

test('Kaş ve İbrice ekosistemleri bölgesel ve istilacı türlerde ayrışır', () => {
  const kasMap = M.createMap({ name: 'Kaş', region: 'kas', populate: false });
  kasMap.water.sunDate = '2026-08-15';
  kasMap.water.temp = 26;
  const kasPlan = buildEcosystemPlan(kasMap);
  const kasIds = new Set(kasPlan.schools.map((s) => s.species));
  assert.equal(kasPlan.eco.region, 'kas');
  assert.equal(kasPlan.eco.season, 'warm');
  assert.ok(kasIds.has('papaz') && kasIds.has('karagoz') && kasIds.has('aslan_gezici') && kasIds.has('balon') && kasIds.has('sokar'));
  assert.ok(kasPlan.autoResidents.some((r) => r.species === 'aslan'));

  const ibriceMap = M.createMap({ name: 'İbrice', region: 'ibrice', populate: false });
  ibriceMap.water.sunDate = '2026-03-15';
  ibriceMap.water.temp = 15;
  const ibricePlan = buildEcosystemPlan(ibriceMap);
  const ibriceIds = new Set(ibricePlan.schools.map((s) => s.species));
  assert.equal(ibricePlan.eco.region, 'ibrice');
  assert.equal(ibricePlan.eco.season, 'cool');
  assert.ok(ibriceIds.has('karagoz') && ibriceIds.has('sargoz') && ibriceIds.has('kupa') && ibriceIds.has('kalamar'));
  assert.ok(!ibriceIds.has('aslan_gezici'), 'İbrice serin suda aslan balığı sürüsü olmamalı');
  assert.ok(!ibriceIds.has('sokar'), 'İbrice serin suda sokar sürüsü olmamalı');
  assert.ok(ibricePlan.autoResidents.some((r) => r.species === 'bocek'), 'Saros/İbrice otomatik canlılarında böcek (ıstakoz) olmalı');
});

test('invasives:false tüm istilacı türleri eler ve elle konulan yerleşik tür otomatik tekrarlanmaz', () => {
  const m = M.createMap({ name: 'Yerel Kaş', region: 'kas', populate: false });
  m.life.invasives = false;
  M.addObject(m, 'orfoz', 5, 5, 0, 1);
  const plan = buildEcosystemPlan(m);
  for (const s of plan.schools) assert.equal(SCHOOL_SPECIES[s.species].invasive, false, `İstilacı sürü sızdı: ${s.species}`);
  for (const r of plan.autoResidents) assert.equal(RESIDENTS[r.species].invasive, false, `İstilacı yerleşik sızdı: ${r.species}`);
  assert.ok(!plan.autoResidents.some((r) => r.species === 'orfoz'), 'Elle yerleştirilen orfoz otomatik tekrar edilmemeli');
});

test('eski haritalar yeni life alanları olmadan da varsayılanlarla açılır', () => {
  const m = M.createMap({ name: 'Eski', region: 'bodrum', populate: false });
  const raw = M.encode(m);
  raw.life = { fish: 1.2, turtle: false };
  const dec = M.decode(raw);
  assert.equal(dec.life.fish, 1.2);
  assert.equal(dec.life.turtle, false);
  assert.equal(dec.life.ecosystem, 'auto');
  assert.equal(dec.life.invasives, true);
  assert.equal(dec.life.biolum, 1);
  assert.equal(resolveEcosystem(dec).region, 'bodrum');
});
