// Fiziksel sabitler ve dalış bölgesi / ekipman tanımları.

export const RHO_SW = 1025;            // deniz suyu yoğunluğu kg/m³
export const G = 9.81;
export const P_SURF = 1.01325;         // deniz seviyesi atmosfer basıncı (bar)
export const BAR_PER_M = (RHO_SW * G) / 1e5; // ≈0.1006 bar/m
export const PH2O = 0.0627;            // alveoler su buharı basıncı (bar)
export const GAS_DENSITY = 1.23e-3;    // kg / yüzey-litresi (hava ~15°C)

export const ambientPressure = (depth) => P_SURF + Math.max(0, depth) * BAR_PER_M;

export const SUITS = {
  '3mm': { label: '3 mm tam boy', buoyancy: 3.5, warmth: 0.0 },
  '5mm': { label: '5 mm tam boy', buoyancy: 6.0, warmth: 0.35 },
  '7mm': { label: '7 mm tam boy + başlık', buoyancy: 9.0, warmth: 0.6 },
};

export const TANKS = {
  al80:    { label: 'Alüminyum 11.1 L (AL80)', volume: 11.1, emptyBuoyancy: 1.8, fill: 207 },
  steel12: { label: 'Çelik 12 L', volume: 12, emptyBuoyancy: -1.2, fill: 200 },
  steel15: { label: 'Çelik 15 L', volume: 15, emptyBuoyancy: -1.6, fill: 200 },
};

export const GASES = {
  air:   { label: 'Hava (%21 O₂)', fO2: 0.21 },
  ean32: { label: 'EAN32 (%32 O₂)', fO2: 0.32 },
};

export const CONSERVATISM = {
  low:  { label: 'Düşük (GF 50/95)', gfLo: 0.50, gfHi: 0.95 },
  med:  { label: 'Orta (GF 40/85)', gfLo: 0.40, gfHi: 0.85 },
  high: { label: 'Yüksek (GF 30/70)', gfLo: 0.30, gfHi: 0.70 },
};

// Optik katsayılar (1/m): kAbs spektral soğurma (R,G,B), scatter gri saçılma.
// Görüş modeli ve katsayılar: js/maps/core.js waterOptics (kontrast V metrede %2)
// Dalış noktaları maps/ klasöründeki haritalardan çalışma anında eklenir (anahtar 'map:<id>').
export const SITES = {};

export const DIVER = {
  bodyBuoyancy: -2.4,     // akciğer havası hariç vücut + regülatör/BC donanımı (kg)
  frc: 2.5,               // fonksiyonel rezidüel kapasite (L)
  rv: 1.5,                // rezidüel hacim (L)
  tlc: 5.6,               // total akciğer kapasitesi (L)
  bcCapacity: 16,         // BC iç hacmi (L)
  mass: 165,              // vücut + ekipman + eklenen kütle (kg) - eylemsizlik için
  suitCompressible: 0.8,  // neopren gaz oranı (Boyle'a uyan kısım)
  baseSAC: 14,            // dinlenik yüzey hava tüketimi L/dk
  meanTidalOffset: 0.58,  // nefes döngüsü boyunca ortalama akciğer hacmi = FRC + bu
};

// Yüzey dalgaları: hem JS hem GLSL aynı dalga setini kullanır.
// [amplitude, wavelength, dirX, dirZ, phase]
export const WAVE_SET = [
  [0.22, 34, 0.80, 0.60, 0.0],
  [0.11, 15, 0.30, 0.95, 1.7],
  [0.06, 7.5, -0.55, 0.83, 4.1],
  [0.0, 3.6, 0.95, -0.31, 2.3],   // kısa dalga yalnız yüzey normallerinde (ızgaradan küçük)
];

export function waveHeight(x, z, t, scale = 1) {
  let h = 0;
  for (const [a, l, dx, dz, ph] of WAVE_SET) {
    const k = (2 * Math.PI) / l;
    const w = Math.sqrt(G * k);
    h += a * scale * Math.sin(k * (dx * x + dz * z) - w * t + ph);
  }
  return h;
}

// Ağırlık önerisi: 5 m'de, 50 bar kalan tüp, boş BC ve normal nefesle nötr.
export function recommendedWeight(suitKey, tankKey) {
  const suit = SUITS[suitKey], tank = TANKS[tankKey];
  const P = ambientPressure(5);
  const lungs = (DIVER.frc + DIVER.meanTidalOffset) * (RHO_SW / 1000);
  const suitB = suit.buoyancy * ((1 - DIVER.suitCompressible) + DIVER.suitCompressible * P_SURF / P);
  const tankB = tank.emptyBuoyancy - tank.volume * 50 * GAS_DENSITY;
  const total = DIVER.bodyBuoyancy + lungs + suitB + tankB;
  const perKg = 1 - (RHO_SW / 1000) / 11.3; // kurşunun net etkisi
  return Math.max(0, Math.round((total / perKg) * 2) / 2);
}
