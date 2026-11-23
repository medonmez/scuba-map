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
// Görüş mesafesi ≈ 3 / (scatter + kAbs.g)
export const SITES = {
  reef: {
    name: 'Kırmızı Burun Resifi',
    kind: 'Resif',
    blurb: 'Kumluk zeminden yükselen eğimli mercan resifi. Bol balık, sığ plato 6 m, resif eteği 24 m. Sakin, ılık ve berrak su — nötr yüzerliliği ve kulak eşitlemeyi öğrenmek için ideal.',
    depthRange: '5 – 24 m', visibility: 28, temp: 26, tempDeep: 25, thermocline: 99,
    current: [0, 0, 0], surge: 0.35, waves: 0.7,
    kAbs: [0.33, 0.055, 0.025], scatter: 0.03, sunElev: 62, sunAz: 140,
    deepTint: [0.05, 0.32, 0.55],
    suggestedSuit: '3mm', fishDensity: 1.0, region: 'egitim',
  },
  wreck: {
    name: 'Mavi Yıldız Batığı',
    kind: 'Batık',
    blurb: '62 m uzunluğunda bir kargo gemisi 31 m\'de kum üzerinde dik duruyor. Güverte 23 m, köprü üstü 18 m. Şamandıra halatından iniş. 15 m\'de termoklin; yeşilimsi, daha bulanık su. NDL burada hızla erir.',
    depthRange: '18 – 31 m', visibility: 14, temp: 21, tempDeep: 16, thermocline: 15,
    current: [0.05, 0, 0.02], surge: 0.15, waves: 1.1,
    kAbs: [0.38, 0.055, 0.08], scatter: 0.055, sunElev: 48, sunAz: 210,
    deepTint: [0.06, 0.30, 0.32],
    suggestedSuit: '5mm', fishDensity: 0.8, region: 'egitim',
  },
  wall: {
    name: 'Derin Mavi Duvar',
    kind: 'Duvar',
    blurb: 'Resif tepesi 7 m\'de; ardından dipsiz maviye dikey bir duvar iner. Görüş harika ama referans noktası yok — derinlik sessizce artar. Duvar boyunca hafif bir akıntı var. Yüzerlilik disiplini şart.',
    depthRange: '7 – ∞ m', visibility: 38, temp: 24, tempDeep: 21, thermocline: 25,
    current: [0.12, 0, 0.0], surge: 0.2, waves: 0.85,
    kAbs: [0.34, 0.055, 0.02], scatter: 0.022, sunElev: 56, sunAz: 15,
    deepTint: [0.03, 0.18, 0.45],
    suggestedSuit: '5mm', fishDensity: 0.7, region: 'egitim',
  },
};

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
