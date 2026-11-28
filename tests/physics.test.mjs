// Fizik / dekompresyon modelinin gerçekçilik testleri:  node tests/physics.test.mjs
import { Deco } from '../js/physics/deco.js';
import { Diver } from '../js/physics/diver.js';
import { DIVER, ambientPressure, recommendedWeight } from '../js/config.js';
import { createMap, mapToSite } from '../js/maps/core.js';

const SITE = mapToSite(createMap({ id: 'test', template: 'flat', populate: false }));

let fails = 0;
const check = (name, ok, info) => { console.log(`${ok ? 'OK  ' : 'FAIL'} ${name}  ${info ?? ''}`); if (!ok) fails++; };

// --- NDL tablosu (taze dokular, sabit derinlik) ---
const ndlAt = (d, fO2 = 0.21, gfHi = 0.85) => new Deco(fO2, 0.4, gfHi).ndl(ambientPressure(d));
const row = [12, 18, 24, 30, 40].map((d) => `${d}m:${ndlAt(d).toFixed(0)}`).join(' ');
console.log('NDL hava GF85 →', row);
check('NDL 18 m hava 40-60 dk', ndlAt(18) > 40 && ndlAt(18) < 60, ndlAt(18).toFixed(1));
check('NDL 30 m hava 12-20 dk', ndlAt(30) > 12 && ndlAt(30) < 20, ndlAt(30).toFixed(1));
check('NDL 12 m çok uzun', ndlAt(12) > 120, ndlAt(12).toFixed(0));
check('EAN32 30 m NDL > hava', ndlAt(30, 0.32) > ndlAt(30) * 1.5, ndlAt(30, 0.32).toFixed(1));

// --- Deko: 30 m'de 30 dk → zorunlu durak ---
{
  const d = new Deco(0.21, 0.4, 0.85);
  for (let i = 0; i < 30 * 60; i++) d.update(1, ambientPressure(30));
  const p = d.plan(30);
  console.log('30m/30dk plan:', JSON.stringify(p.stops), 'TTS', p.tts.toFixed(1));
  check('30m/30dk deko gerektirir', p.stops.length > 0 && p.tts > 5);
  check('Tavan > 0', d.ceiling(0.4) > 0, d.ceiling(0.4).toFixed(1));
}

// --- Yüzerlilik ---
const env = (floor = -200) => ({
  t: 0, waterLevel: () => 0, current: { x: 0, y: 0, z: 0 },
  collide: (p, r) => (p.y - r < floor ? [{ n: { x: 0, y: 1, z: 0 }, pen: floor - (p.y - r), kind: 'sand' }] : []),
});
const mk = (suit = '3mm', tank = 'al80') => new Diver({ site: SITE, suit, tank, gas: 'air', weight: recommendedWeight(suit, tank), conservatism: 'med' });
const idle = { fwd: 0, strafe: 0, strong: false, inflate: false, deflate: false, inhale: false, exhale: false };

for (const [s, t] of [['3mm', 'al80'], ['5mm', 'steel12'], ['7mm', 'steel15']]) {
  const dv = mk(s, t);
  dv.bcGas = 0; dv.tankP = 50;
  const b = dv.buoyancyAt(5);
  check(`Ağırlık ${s}/${t} = ${recommendedWeight(s, t)} kg → 5 m/50 bar nötr`, Math.abs(b) < 0.6, b.toFixed(2) + ' kg');
}

{
  // Yüzeyde şişik BC ile yüzer, boş BC + dolu tüple batar
  const dv = mk(); dv.inWater = true; dv.pos.y = 0;
  for (let i = 0; i < 600; i++) dv.step(1 / 60, idle, env());
  check('Şişik BC ile yüzeyde yüzer', dv.pos.y > -0.4, dv.pos.y.toFixed(2));
  dv.bcGas = 0;
  let t = 0;
  while (dv.pos.y > -15 && t < 300) { dv.step(1 / 60, idle, env()); t += 1 / 60; }
  const sink = (-dv.vel.y * 60).toFixed(1);
  console.log(`Boş BC ile 15 m'ye iniş: ${t.toFixed(0)} sn, anlık hız ${sink} m/dk, net ${dv.netBuoyancy.toFixed(2)} kg`);
  check('Boş BC ile negatif ve hızlanarak batar', dv.netBuoyancy < -1 && t < 200);
  check('Kulak eşitlenmezse zar yırtılır', dv.ears.ruptured);

  // 15 m'de nötr ol: BC'ye hava ekle
  const dv2 = mk(); dv2.inWater = true; dv2.pos.y = -15; dv2.bcGas = 0; dv2.ears.pMid = ambientPressure(15);
  dv2.breathing.vol = DIVER.frc + DIVER.meanTidalOffset;
  const need = -dv2.buoyancyAt(15);
  dv2.bcGas = need / 1.025 * ambientPressure(15); dv2.breathing.vol = DIVER.frc + 0.2; dv2.breathing.startVol = dv2.breathing.vol;
  console.log(`15 m'de nötr için BC: ${(need / 1.025).toFixed(2)} L`);
  for (let i = 0; i < 60 * 30; i++) dv2.step(1 / 60, idle, env());
  check('Nötr dalgıç 30 sn sonra ±1 m içinde (dengesiz denge)', Math.abs(dv2.pos.y + 15) < 1, dv2.pos.y.toFixed(2));
  // Nefes tutunca yükselir
  const y0 = dv2.pos.y;
  for (let i = 0; i < 60 * 8; i++) dv2.step(1 / 60, { ...idle, inhale: true }, env());
  check('Derin nefes tutunca yükselir', dv2.pos.y > y0 + 0.2, (dv2.pos.y - y0).toFixed(2) + ' m');

  // Fin itişi hızı
  const dv3 = mk(); dv3.inWater = true; dv3.pos.y = -15; dv3.ears.pMid = ambientPressure(15); dv3.bcGas = (-dv3.buoyancyAt(15) / 1.025) * ambientPressure(15);
  for (let i = 0; i < 60 * 20; i++) dv3.step(1 / 60, { ...idle, fwd: 1 }, env());
  const sp = Math.hypot(dv3.vel.x, dv3.vel.z);
  check('Normal fin hızı 0.45-0.85 m/s', sp > 0.45 && sp < 0.85, sp.toFixed(2));

  // Gaz tüketimi: 18 m'de durgun
  const dv4 = mk(); dv4.inWater = true; dv4.pos.y = -18; dv4.ears.pMid = ambientPressure(18);
  dv4.bcGas = (-dv4.buoyancyAt(18) / 1.025) * ambientPressure(18);
  const p0 = dv4.tankP;
  for (let i = 0; i < 60 * 60; i++) { dv4.pos.y = -18; dv4.vel.y = 0; dv4.step(1 / 60, idle, env()); }
  const perMin = p0 - dv4.tankP;
  const sacMeasured = (perMin * 11.1) / ambientPressure(18);
  check('Dinlenik SAC 11-18 L/dk', sacMeasured > 11 && sacMeasured < 18, sacMeasured.toFixed(1) + ' L/dk, ' + perMin.toFixed(1) + ' bar/dk');
}

console.log(fails ? `\n${fails} test başarısız` : '\nTüm testler geçti');
process.exit(fails ? 1 : 0);
