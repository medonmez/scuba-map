import test from 'node:test';
import assert from 'node:assert/strict';
import * as M from '../js/maps/core.js';
import { SCHOOL_SPECIES, RESIDENTS, RESIDENT_IDS, resolveEcosystem, buildEcosystemPlan, suggestSpecies, cleanSpeciesSel, SCHOOL_LEVELS,
  COLLECTION_IDS, SPECIES_NOTES, speciesInfo, expectedSpecies, mergeCollection, canonicalSpecies, PREDATORS, PREY } from '../js/render/species.js';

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
  assert.equal(resolveEcosystem(dec).invasives, true);
  assert.equal(dec.life.biolum, 1);
  assert.equal(dec.life.species, undefined);
  assert.equal(resolveEcosystem(dec).region, 'bodrum');
  assert.ok(!buildEcosystemPlan(dec).autoResidents.some((r) => r.species === 'caretta'), 'turtle:false eski haritada Caretta otomatik gelmemeli');
});

test('yeni haritada Caretta otomatik önerilir, elle konmuşsa tekrarlanmaz', () => {
  const m = M.createMap({ name: 'Kaplumbağa', region: 'kas', populate: false });
  assert.ok(buildEcosystemPlan(m).autoResidents.some((r) => r.species === 'caretta' && r.count === 1));
  M.addObject(m, 'caretta', 0, 10, 0, 1);
  assert.ok(!buildEcosystemPlan(m).autoResidents.some((r) => r.species === 'caretta'));
});

test('öneri listesi otomatik planla aynı türleri içerir', () => {
  for (const region of ['kas', 'bodrum', 'ibrice']) {
    const m = M.createMap({ name: region, region, populate: false });
    const sug = suggestSpecies(m), plan = buildEcosystemPlan(m);
    const autoSchools = new Set(plan.schools.map((s) => s.species));
    for (const id of Object.keys(SCHOOL_SPECIES)) assert.equal(sug[id] > 0, autoSchools.has(id), `${region}/${id}`);
    for (const r of plan.autoResidents) assert.equal(sug[r.species], r.count);
    assert.equal(plan.eco.manual, false);
  }
});

test('elle tür listesi: seviyeler, kapalı türler ve yerleşik adetleri uygulanır', () => {
  const m = M.createMap({ name: 'Elle', region: 'ibrice', populate: false });
  m.life.fish = 1;
  m.life.species = { ...suggestSpecies(m), papaz: 3, karagoz: 1, kupa: 0, balon: 2, orfoz: 3, caretta: 0 };
  M.addObject(m, 'muren', 4, 4, 0, 1);
  const plan = buildEcosystemPlan(m);
  const by = Object.fromEntries(plan.schools.map((s) => [s.species, s]));
  assert.equal(plan.eco.manual, true);
  assert.equal(by.papaz.count, Math.round(SCHOOL_SPECIES.papaz.school.count * SCHOOL_LEVELS[3].mul));
  assert.equal(by.karagoz.count, Math.round(SCHOOL_SPECIES.karagoz.school.count * SCHOOL_LEVELS[1].mul));
  assert.ok(!by.kupa, 'kapatılan kupa gelmemeli');
  assert.ok(by.balon, 'İbrice\'de önerilmeyen balon elle açılınca gelmeli');
  assert.equal(plan.autoResidents.find((r) => r.species === 'orfoz')?.count, 3);
  assert.ok(!plan.autoResidents.some((r) => r.species === 'caretta'));

  // Kodla-çöz: liste korunur, eski bayraklar silinir, geçersiz değerler temizlenir
  const raw = M.encode(m);
  raw.life.turtle = false; raw.life.invasives = false; raw.life.species.papaz = 9; raw.life.species['<x>'] = 1;
  const dec = M.decode(raw);
  assert.equal(dec.life.turtle, undefined);
  assert.equal(dec.life.invasives, undefined);
  assert.equal(dec.life.species['<x>'], undefined);
  assert.equal(cleanSpeciesSel(dec.life.species).papaz, 3);
  assert.equal(buildEcosystemPlan(dec).schools.find((s) => s.species === 'balon') !== undefined, true);
});

test('koleksiyon: 23 tür, her birinin kimlik notu var, aslan balığı tek tür sayılır', () => {
  assert.equal(COLLECTION_IDS.length, 23);
  for (const id of COLLECTION_IDS) {
    assert.ok(SPECIES_NOTES[id]?.length > 20, `not eksik: ${id}`);
    const info = speciesInfo(id);
    assert.ok(info.seas?.length > 5 && info.sizeCm?.length > 3 && info.detail?.length > 80, `rehber eksik: ${id}`);
  }
  assert.equal(canonicalSpecies('aslan_gezici'), 'aslan');
  assert.equal(speciesInfo('aslan_gezici').id, 'aslan');
  assert.equal(speciesInfo('balon').invasive, true);
  for (const id of [...PREDATORS, ...PREY]) assert.ok(SCHOOL_SPECIES[id], `bilinmeyen avcı/av: ${id}`);
});

test('mergeCollection yalnız ilk görüleni yeni sayar, sayaçları artırır', () => {
  const a = mergeCollection({}, ['papaz', 'aslan_gezici', 'yok_boyle'], { date: '2026-12-06', site: 'Oasis' });
  assert.deepEqual(a.fresh.sort(), ['aslan', 'papaz']);
  assert.equal(a.store.papaz.site, 'Oasis');
  const b = mergeCollection(a.store, ['papaz', 'aslan', 'orfoz'], { date: '2026-12-07' });
  assert.deepEqual(b.fresh, ['orfoz']);
  assert.equal(b.store.papaz.count, 2);
  assert.equal(b.store.aslan.count, 2);
  assert.equal(b.store.papaz.first, '2026-12-06');
});

test('beklenen türler: gece türleri gündüz listesinde yok, elle konan yerleşik listede', () => {
  const m = M.createMap({ name: 'Brifing', region: 'ibrice', populate: false });
  m.life.species = { ...suggestSpecies(m), kalamar: 2, orfoz: 0 };
  M.addObject(m, 'orfoz', 3, 3, 0, 1);
  const ex = expectedSpecies(m);
  assert.ok(!ex.day.some((x) => x.id === 'kalamar'));
  assert.ok(ex.night.some((x) => x.id === 'kalamar'));
  assert.ok(ex.day.some((x) => x.id === 'orfoz'), 'elle konan orfoz beklenenlerde olmalı');
  assert.ok(!ex.night.some((x) => x.id === 'orfoz'), 'gündüz canlısı orfoz gece listesinde öne çıkmamalı');
});
