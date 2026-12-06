// Türkiye deniz canlıları kataloğu ve bölgesel/mevsimsel ekosistem kuralları.
// DOM ve Three.js bağımsız saf veri modülüdür (Node testleri ve tarayıcı ortak kullanır).

export const ECOSYSTEMS = {
  auto: 'Bölgeye göre (Otomatik)',
  kas: 'Kaş (Akdeniz)',
  bodrum: 'Bodrum (Ege)',
  ibrice: 'İbrice (Saros / Kuzey Ege)',
};

// Sürü ve özgür gezen türler (16 Türkiye türü: yerel + istilacı Lessepsiyen)
export const SCHOOL_SPECIES = {
  papaz: {
    id: 'papaz', name: 'Papaz balığı', latin: 'Chromis chromis',
    invasive: false, shape: 'fish', tail: 'fork', dorsal: 'standard',
    body: { height: 0.37, width: 0.14, length: 1.0, snout: 0.42 },
    size: 0.11, speed: [0.16, 0.95], wiggle: 15, ground: [0.8, 4.5],
    habitat: 'rock', depth: [2, 28], active: 'day',
    regions: { kas: 1.0, bodrum: 1.0, ibrice: 1.0 }, warmBias: 0.5,
    school: { count: 55, above: 2.0, spread: 3.4, range: 5.5, wander: 0.028 },
    tex: { back: '#1d2738', mid: '#354965', belly: '#7d8fa8', accent: '#2c5ba8', pattern: 'chromis', fin: '#27384d', eye: '#e2d7a4' },
  },
  karagoz: {
    id: 'karagoz', name: 'Karagöz', latin: 'Diplodus vulgaris',
    invasive: false, shape: 'fish', tail: 'fork', dorsal: 'long',
    body: { height: 0.48, width: 0.14, length: 1.0, snout: 0.35 },
    size: 0.24, speed: [0.22, 1.15], wiggle: 11, ground: [0.5, 4.0],
    habitat: 'rock', depth: [2, 30], active: 'day',
    regions: { kas: 0.95, bodrum: 1.0, ibrice: 1.0 }, warmBias: 0.45,
    school: { count: 24, above: 1.5, spread: 3.2, range: 9.0, wander: 0.02 },
    tex: { back: '#7f909e', mid: '#c9d2d8', belly: '#eef2f4', accent: '#12151a', pattern: 'karagoz', fin: '#9aa7b0', eye: '#d9c472' },
  },
  sargoz: {
    id: 'sargoz', name: 'Sargoz', latin: 'Diplodus sargus',
    invasive: false, shape: 'fish', tail: 'fork', dorsal: 'long',
    body: { height: 0.47, width: 0.14, length: 1.0, snout: 0.36 },
    size: 0.27, speed: [0.22, 1.15], wiggle: 10.5, ground: [0.6, 4.5],
    habitat: 'rock', depth: [2, 25], active: 'day',
    regions: { kas: 0.75, bodrum: 0.95, ibrice: 1.0 }, warmBias: 0.4,
    school: { count: 16, above: 1.6, spread: 3.2, range: 10.0, wander: 0.018 },
    tex: { back: '#7a8a95', mid: '#c4cdd4', belly: '#ebeff2', accent: '#353e47', pattern: 'sargoz', fin: '#95a2ab', eye: '#e0d08a' },
  },
  sarpa: {
    id: 'sarpa', name: 'Sarpa', latin: 'Sarpa salpa',
    invasive: false, shape: 'fish', tail: 'fork', dorsal: 'long',
    body: { height: 0.38, width: 0.13, length: 1.0, snout: 0.38 },
    size: 0.25, speed: [0.24, 1.2], wiggle: 11, ground: [0.4, 3.0],
    habitat: 'seagrass', depth: [1, 18], active: 'day',
    regions: { kas: 0.7, bodrum: 0.95, ibrice: 1.0 }, warmBias: 0.45,
    school: { count: 32, above: 1.1, spread: 2.8, range: 11.0, wander: 0.022 },
    tex: { back: '#6f8594', mid: '#c8d2d9', belly: '#eff3f5', accent: '#d8b22c', pattern: 'sarpa', fin: '#a3b0b8', eye: '#e6c84a' },
  },
  kupa: {
    id: 'kupa', name: 'Kupa', latin: 'Boops boops',
    invasive: false, shape: 'fish', tail: 'fork', dorsal: 'standard',
    body: { height: 0.27, width: 0.11, length: 1.0, snout: 0.4 },
    size: 0.19, speed: [0.28, 1.35], wiggle: 13, ground: [2.0, 9.0],
    habitat: 'open', depth: [4, 32], active: 'both',
    regions: { kas: 0.7, bodrum: 0.85, ibrice: 1.0 }, warmBias: 0.4,
    school: { count: 42, above: 3.6, spread: 3.8, range: 14.0, wander: 0.024 },
    tex: { back: '#5a7d7b', mid: '#b7c9cb', belly: '#e7eff0', accent: '#c9b86c', pattern: 'kupa', fin: '#9cb0b3', eye: '#ece4b5' },
  },
  gelin: {
    id: 'gelin', name: 'Gelin balığı', latin: 'Coris julis',
    invasive: false, shape: 'fish', tail: 'round', dorsal: 'long',
    body: { height: 0.23, width: 0.10, length: 1.0, snout: 0.34 },
    size: 0.17, speed: [0.2, 1.05], wiggle: 13.5, ground: [0.3, 2.2],
    habitat: 'rock', depth: [2, 22], active: 'day',
    regions: { kas: 1.0, bodrum: 0.95, ibrice: 0.75 }, warmBias: 0.65,
    school: { count: 14, above: 0.9, spread: 4.5, range: 9.0, wander: 0.025 },
    tex: { back: '#1f7c78', mid: '#4eb39c', belly: '#ebe9d8', accent: '#f26a1b', pattern: 'gelin', fin: '#e88b3a', eye: '#f2b84b' },
  },
  gun: {
    id: 'gun', name: 'Gün balığı', latin: 'Thalassoma pavo',
    invasive: false, shape: 'fish', tail: 'lunate', dorsal: 'long',
    body: { height: 0.25, width: 0.10, length: 1.0, snout: 0.35 },
    size: 0.15, speed: [0.22, 1.1], wiggle: 14, ground: [0.3, 2.0],
    habitat: 'rock', depth: [1, 16], active: 'day',
    regions: { kas: 1.0, bodrum: 0.8, ibrice: 0.3 }, warmBias: 0.75,
    school: { count: 12, above: 0.85, spread: 4.0, range: 8.0, wander: 0.028 },
    tex: { back: '#247f5d', mid: '#3ba17f', belly: '#c9d96e', accent: '#d93829', accent2: '#2c88e0', pattern: 'gun', fin: '#d94836', eye: '#f0c546' },
  },
  kardinal: {
    id: 'kardinal', name: 'Kardinal balığı', latin: 'Apogon imberbis',
    invasive: false, shape: 'fish', tail: 'fork', dorsal: 'double',
    body: { height: 0.38, width: 0.14, length: 1.0, snout: 0.38 },
    size: 0.10, speed: [0.1, 0.65], wiggle: 14, ground: [0.3, 2.0],
    habitat: 'rock', depth: [4, 35], active: 'night',
    regions: { kas: 1.0, bodrum: 0.95, ibrice: 0.8 }, warmBias: 0.5,
    school: { count: 22, above: 0.8, spread: 2.0, range: 3.5, wander: 0.015 },
    tex: { back: '#b8251a', mid: '#e84125', belly: '#f27252', accent: '#ffffff', pattern: 'kardinal', fin: '#d43a24', eye: '#1a1514' },
  },
  sokar: {
    id: 'sokar', name: 'Sokar balığı', latin: 'Siganus luridus',
    invasive: true, shape: 'fish', tail: 'square', dorsal: 'long',
    body: { height: 0.42, width: 0.13, length: 1.0, snout: 0.36 },
    size: 0.22, speed: [0.18, 0.95], wiggle: 11, ground: [0.4, 2.5],
    habitat: 'rock', depth: [2, 20], active: 'day',
    regions: { kas: 1.0, bodrum: 0.75, ibrice: 0.08 }, warmBias: 0.85,
    school: { count: 18, above: 1.0, spread: 3.0, range: 8.5, wander: 0.02 },
    tex: { back: '#4d4a2d', mid: '#78734b', belly: '#b4ae88', accent: '#2e2b1a', pattern: 'mottle', fin: '#696441', eye: '#d9c472' },
  },
  balon: {
    id: 'balon', name: 'Gümüş balon balığı', latin: 'Lagocephalus sceleratus',
    invasive: true, shape: 'puffer', tail: 'lunate', dorsal: 'back',
    body: { height: 0.30, width: 0.21, length: 1.0, snout: 0.32 },
    size: 0.48, speed: [0.22, 1.15], wiggle: 7.5, ground: [0.6, 4.5],
    habitat: 'sand', depth: [4, 35], active: 'both',
    regions: { kas: 0.95, bodrum: 0.7, ibrice: 0.18 }, warmBias: 0.85,
    school: { count: 4, above: 1.6, spread: 4.5, range: 16.0, wander: 0.014 },
    tex: { back: '#56644f', mid: '#c8d6dd', belly: '#f2f5f7', accent: '#1d241c', pattern: 'balon', fin: '#7f8c7a', eye: '#d4be68' },
  },
  aslan_gezici: {
    id: 'aslan_gezici', name: 'Aslan balığı', latin: 'Pterois miles',
    invasive: true, shape: 'lionfish', tail: 'round', dorsal: 'lion',
    body: { height: 0.34, width: 0.14, length: 1.0, snout: 0.38 },
    size: 0.33, speed: [0.06, 0.36], wiggle: 4.5, ground: [0.4, 2.8],
    habitat: 'rock', depth: [5, 35], active: 'night',
    regions: { kas: 1.0, bodrum: 0.72, ibrice: 0.06 }, warmBias: 0.85,
    school: { count: 3, above: 1.2, spread: 4.0, range: 6.5, wander: 0.008 },
    tex: { back: '#6e1c17', mid: '#9e2e24', belly: '#f0dfca', accent: '#f5e8d5', pattern: 'lionfish', fin: '#d9b89c', eye: '#e0b050' },
  },
  kulah: {
    id: 'kulah', name: 'Külah balığı', latin: 'Fistularia commersonii',
    invasive: true, shape: 'cornet', tail: 'filament', dorsal: 'back',
    body: { height: 0.075, width: 0.065, length: 1.0, snout: 0.22 },
    size: 0.88, speed: [0.2, 1.0], wiggle: 6, ground: [0.9, 4.0],
    habitat: 'seagrass', depth: [3, 25], active: 'day',
    regions: { kas: 0.9, bodrum: 0.65, ibrice: 0.05 }, warmBias: 0.85,
    school: { count: 5, above: 1.8, spread: 3.5, range: 14.0, wander: 0.015 },
    tex: { back: '#4d6f5d', mid: '#8cb3a0', belly: '#dce8e3', accent: '#42a3c9', pattern: 'kulah', fin: '#7fa192', eye: '#d6d09c' },
  },
  iskaroz: {
    id: 'iskaroz', name: 'Iskaroz', latin: 'Sparisoma cretense',
    invasive: false, shape: 'fish', tail: 'square', dorsal: 'long',
    body: { height: 0.37, width: 0.16, length: 1.0, snout: 0.34 },
    size: 0.32, speed: [0.2, 1.05], wiggle: 8.5, ground: [0.4, 2.6],
    habitat: 'rock', depth: [3, 22], active: 'day',
    regions: { kas: 0.95, bodrum: 0.75, ibrice: 0.05 }, warmBias: 0.8,
    school: { count: 6, above: 1.1, spread: 4.0, range: 11.0, wander: 0.016 },
    tex: { back: '#a62c22', mid: '#cf422d', belly: '#e28f52', accent: '#e8c438', accent2: '#5c6670', pattern: 'iskaroz', fin: '#c43e2b', eye: '#f0b840' },
  },
  barakuda: {
    id: 'barakuda', name: 'Akdeniz barakudası', latin: 'Sphyraena viridensis',
    invasive: false, shape: 'fish', tail: 'fork', dorsal: 'double',
    body: { height: 0.145, width: 0.09, length: 1.0, snout: 0.25 },
    size: 0.88, speed: [0.3, 1.65], wiggle: 5.5, ground: [4.5, 22.0],
    habitat: 'open', depth: [6, 35], active: 'both',
    regions: { kas: 0.95, bodrum: 0.9, ibrice: 0.35 }, warmBias: 0.7,
    school: { count: 24, above: 6.5, spread: 4.5, range: 10.0, wander: 0, orbit: 0.032 },
    tex: { back: '#4d6575', mid: '#b7c7d1', belly: '#edf3f7', accent: '#283845', pattern: 'barakuda', fin: '#7f93a1', eye: '#e3d57a' },
  },
  akya: {
    id: 'akya', name: 'Akya', latin: 'Seriola dumerili',
    invasive: false, shape: 'fish', tail: 'lunate', dorsal: 'double',
    body: { height: 0.30, width: 0.14, length: 1.0, snout: 0.35 },
    size: 0.96, speed: [0.45, 2.0], wiggle: 6.5, ground: [3.5, 18.0],
    habitat: 'open', depth: [8, 40], active: 'day',
    regions: { kas: 0.95, bodrum: 0.9, ibrice: 0.6 }, warmBias: 0.75,
    school: { count: 7, above: 5.5, spread: 4.5, range: 18.0, wander: 0, orbit: 0.042 },
    tex: { back: '#4b6b7a', mid: '#adbcc4', belly: '#e9eff2', accent: '#c9a33c', accent2: '#332f20', pattern: 'akya', fin: '#bda44a', eye: '#d9c66c' },
  },
  kalamar: {
    id: 'kalamar', name: 'Kalamar', latin: 'Loligo vulgaris',
    invasive: false, shape: 'squid', tail: 'none', dorsal: 'none',
    body: { height: 0.18, width: 0.18, length: 1.0, snout: 0.5 },
    size: 0.32, speed: [0.16, 0.9], wiggle: 7, ground: [1.5, 10.0],
    habitat: 'open', depth: [4, 28], active: 'night',
    regions: { kas: 0.75, bodrum: 0.85, ibrice: 1.0 }, warmBias: 0.45,
    school: { count: 9, above: 3.2, spread: 3.2, range: 9.0, wander: 0.022 },
    tex: { back: '#d9a4a8', mid: '#ecd2cf', belly: '#f7ece8', accent: '#a84e5e', pattern: 'squid', fin: '#e3bab8', eye: '#181c24' },
  },
};

// Editörden ve MCP'den yerleştirilebilen yerleşik / bölgeci türler (8 tür)
export const RESIDENTS = {
  orfoz: {
    id: 'orfoz', name: 'Orfoz', latin: 'Epinephelus marginatus',
    invasive: false, shape: 'fish', tail: 'round', dorsal: 'long',
    body: { height: 0.39, width: 0.21, length: 1.0, snout: 0.36 },
    size: 0.78, scale: [0.65, 1.45], speed: [0.1, 0.7], wiggle: 5.0,
    habitat: 'rock', depth: [4, 40], active: 'day', behavior: 'patrol', patrolR: 3.8, groundOff: 0.65,
    regions: { kas: 1.0, bodrum: 0.9, ibrice: 0.65 }, warmBias: 0.6,
    mapColor: [148, 118, 68],
    tex: { back: '#3d3622', mid: '#5f5232', belly: '#c9b478', accent: '#e0d29b', pattern: 'orfoz', fin: '#4a4128', eye: '#d9b54c' },
  },
  muren: {
    id: 'muren', name: 'Müren', latin: 'Muraena helena',
    invasive: false, shape: 'moray', tail: 'none', dorsal: 'none',
    body: { height: 0.13, width: 0.10, length: 1.0, snout: 0.5 },
    size: 1.15, scale: [0.75, 1.35], speed: [0.08, 0.55], wiggle: 5.5,
    habitat: 'rock', depth: [4, 40], active: 'night', behavior: 'den', patrolR: 5.5, groundOff: 0.18,
    regions: { kas: 0.95, bodrum: 0.9, ibrice: 0.95 }, warmBias: 0.5,
    mapColor: [165, 130, 42],
    tex: { back: '#3b2919', mid: '#593d22', belly: '#75542d', accent: '#e3c044', pattern: 'moray', fin: '#52381e', eye: '#e0c048' },
  },
  ahtapot: {
    id: 'ahtapot', name: 'Ahtapot', latin: 'Octopus vulgaris',
    invasive: false, shape: 'octopus', tail: 'none', dorsal: 'none',
    body: { height: 0.35, width: 0.35, length: 1.0, snout: 0.5 },
    size: 0.58, scale: [0.65, 1.4], speed: [0.08, 0.45], wiggle: 4.0,
    habitat: 'rock', depth: [2, 35], active: 'night', behavior: 'crawl', patrolR: 4.5, groundOff: 0.14,
    regions: { kas: 0.9, bodrum: 0.95, ibrice: 0.95 }, warmBias: 0.5,
    mapColor: [168, 96, 74],
    tex: { back: '#7a4d3c', mid: '#9e6b54', belly: '#d4b49a', accent: '#4d2b20', pattern: 'octopus', fin: '#8a5a46', eye: '#e6c562' },
  },
  aslan: {
    id: 'aslan', name: 'Aslan balığı', latin: 'Pterois miles',
    invasive: true, shape: 'lionfish', tail: 'round', dorsal: 'lion',
    body: { height: 0.34, width: 0.14, length: 1.0, snout: 0.38 },
    size: 0.34, scale: [0.7, 1.3], speed: [0.05, 0.32], wiggle: 4.2,
    habitat: 'rock', depth: [5, 38], active: 'night', behavior: 'hover', patrolR: 2.6, groundOff: 0.85,
    regions: { kas: 1.0, bodrum: 0.75, ibrice: 0.08 }, warmBias: 0.85,
    mapColor: [215, 72, 56],
    tex: { back: '#6e1c17', mid: '#9e2e24', belly: '#f0dfca', accent: '#f5e8d5', pattern: 'lionfish', fin: '#d9b89c', eye: '#e0b050' },
  },
  iskorpit: {
    id: 'iskorpit', name: 'İskorpit', latin: 'Scorpaena scrofa',
    invasive: false, shape: 'scorpion', tail: 'round', dorsal: 'spiny',
    body: { height: 0.36, width: 0.24, length: 1.0, snout: 0.4 },
    size: 0.34, scale: [0.7, 1.35], speed: [0.1, 0.85], wiggle: 6.0,
    habitat: 'rock', depth: [3, 40], active: 'both', behavior: 'ambush', patrolR: 2.4, groundOff: 0.09,
    regions: { kas: 0.85, bodrum: 0.95, ibrice: 1.0 }, warmBias: 0.45,
    mapColor: [204, 78, 52],
    tex: { back: '#9e3222', mid: '#c95036', belly: '#e39878', accent: '#4a1d14', pattern: 'scorpion', fin: '#b5432c', eye: '#e8a842' },
  },
  vatoz: {
    id: 'vatoz', name: 'Dikenli vatoz', latin: 'Dasyatis pastinaca',
    invasive: false, shape: 'ray', tail: 'none', dorsal: 'none',
    body: { height: 0.09, width: 0.85, length: 1.0, snout: 0.5 },
    size: 0.88, scale: [0.7, 1.4], speed: [0.15, 0.75], wiggle: 3.2,
    habitat: 'sand', depth: [4, 38], active: 'both', behavior: 'glide', patrolR: 9.0, groundOff: 0.08,
    regions: { kas: 0.85, bodrum: 0.85, ibrice: 0.8 }, warmBias: 0.55,
    mapColor: [138, 124, 96],
    tex: { back: '#695c46', mid: '#85775d', belly: '#dfd8c8', accent: '#4a4030', pattern: 'ray', fin: '#756850', eye: '#c4ae64' },
  },
  bocek: {
    id: 'bocek', name: 'Böcek (Istakoz)', latin: 'Palinurus elephas',
    invasive: false, shape: 'lobster', tail: 'none', dorsal: 'none',
    body: { height: 0.22, width: 0.24, length: 1.0, snout: 0.5 },
    size: 0.38, scale: [0.75, 1.3], speed: [0.04, 0.22], wiggle: 3.0,
    habitat: 'rock', depth: [8, 45], active: 'night', behavior: 'den', patrolR: 2.2, groundOff: 0.08,
    regions: { kas: 0.45, bodrum: 0.65, ibrice: 1.0 }, warmBias: 0.35,
    mapColor: [188, 66, 38],
    tex: { back: '#8c2b19', mid: '#b54024', belly: '#d47c48', accent: '#e8c456', pattern: 'lobster', fin: '#9e351e', eye: '#141414' },
  },
  caretta: {
    id: 'caretta', name: 'Caretta caretta', latin: 'Caretta caretta',
    invasive: false, shape: 'turtle', tail: 'none', dorsal: 'none',
    body: { height: 0.28, width: 0.72, length: 1.0, snout: 0.5 },
    size: 1.02, scale: [0.8, 1.25], speed: [0.18, 0.55], wiggle: 1.6,
    habitat: 'open', depth: [2, 35], active: 'day', behavior: 'turtle', patrolR: 28.0, groundOff: 2.2,
    regions: { kas: 1.0, bodrum: 0.65, ibrice: 0.15 }, warmBias: 0.8,
    mapColor: [122, 108, 62],
    tex: { back: '#694e2c', mid: '#8c6b3d', belly: '#c9b47a', accent: '#3d2c17', pattern: 'turtle', fin: '#7a7554', eye: '#1b1a16' },
  },
};

// Davranış etiketleri: curious (0–1) sakin dalgıca yanaşma isteği; predator/prey avcı–av eşleşmesi (life.js)
const CURIOUS = { papaz: 0.45, karagoz: 0.6, sargoz: 0.5, gelin: 0.85, gun: 0.85, akya: 0.9, barakuda: 0.35 };
for (const [id, v] of Object.entries(CURIOUS)) SCHOOL_SPECIES[id].curious = v;
export const PREDATORS = ['barakuda', 'akya'];
export const PREY = ['kupa', 'papaz', 'karagoz', 'sargoz', 'sarpa', 'gelin', 'gun'];

export const RESIDENT_IDS = Object.keys(RESIDENTS);
export const ALL_SPECIES = { ...SCHOOL_SPECIES, ...RESIDENTS };

/** Haritanın ekosistem bölgesini ve mevsim sıcaklık katsayısını (0: serin kış/Saros .. 1: sıcak yaz/Akdeniz) hesaplar. */
export function resolveEcosystem(map) {
  const pref = map?.life?.ecosystem;
  const region = pref && pref !== 'auto' && ['kas', 'bodrum', 'ibrice'].includes(pref)
    ? pref
    : (['kas', 'bodrum', 'ibrice'].includes(map?.region) ? map.region : 'kas');

  // Tarih (ay) + su sıcaklığından mevsim katsayısı
  const dm = /^\d{4}-(\d{2})-\d{2}$/.exec(String(map?.water?.sunDate || ''));
  const month = dm ? +dm[1] : 7;
  // Yaz/sonbahar zirvesi: Ağustos (8) = 1.0, Şubat (2) = 0.0
  const dateWarm = 0.5 - 0.5 * Math.cos(((month - 2) / 12) * Math.PI * 2);
  const temp = Number.isFinite(map?.water?.temp) ? map.water.temp : 23;
  const tempWarm = Math.max(0, Math.min(1, (temp - 15) / 11));
  const warmth = +(dateWarm * 0.55 + tempWarm * 0.45).toFixed(2);
  const invasives = map?.life?.invasives !== false;
  const biolum = Number.isFinite(map?.life?.biolum) ? map.life.biolum : 1;
  return { region, month, warmth, season: warmth >= 0.55 ? 'warm' : 'cool', invasives, biolum };
}

// ---------------------------------------------------------------------------
// Tür seçimi (map.life.species): editördeki Canlılar aracının elle düzenlenen listesi.
// Yoksa harita tamamen otomatiktir (bölge + mevsim önerisi). Varsa yalnız listedeki türler gelir:
//   sürü türleri  → 0 kapalı, 1 az, 2 normal, 3 çok (SCHOOL_LEVELS çarpanı)
//   yerleşikler   → haritaya elle konanlara ek olarak üretilen otomatik birey sayısı (0–RESIDENT_MAX)
export const SCHOOL_LEVELS = [
  { v: 0, label: 'Yok', mul: 0 },
  { v: 1, label: 'Az', mul: 0.5 },
  { v: 2, label: 'Normal', mul: 1 },
  { v: 3, label: 'Çok', mul: 1.8 },
];
export const RESIDENT_MAX = 5;

/** map.life.species'i temizler: bilinen türler, tam sayı seviyeler. Geçersizse null (otomatik). */
export function cleanSpeciesSel(sel) {
  if (!sel || typeof sel !== 'object' || Array.isArray(sel)) return null;
  const out = {};
  for (const id of Object.keys(SCHOOL_SPECIES)) {
    const v = Math.round(Number(sel[id]));
    out[id] = Number.isFinite(v) ? Math.max(0, Math.min(3, v)) : 0;
  }
  for (const id of RESIDENT_IDS) {
    const v = Math.round(Number(sel[id]));
    out[id] = Number.isFinite(v) ? Math.max(0, Math.min(RESIDENT_MAX, v)) : 0;
  }
  return out;
}

function placedCounts(map) {
  const c = {};
  for (const o of map?.objects || []) if (RESIDENTS[o.t]) c[o.t] = (c[o.t] || 0) + 1;
  return c;
}

// Otomatik (öneri) plan: bölge + mevsim ağırlığı; eski haritaların turtle/invasives bayrakları da burada okunur.
function autoPlan(map, eco, dens) {
  const schools = [];
  for (const sp of Object.values(SCHOOL_SPECIES)) {
    if (sp.invasive && !eco.invasives) continue;
    const regW = sp.regions[eco.region] ?? 0.5;
    if (regW < 0.15) continue;
    // Mevsim uyumu: sıcak türler yazın güçlü, soğuk/ılıman türler yıl boyu dengeli
    const seasonW = 1 - Math.abs(eco.warmth - sp.warmBias) * (sp.invasive ? 0.65 : 0.35);
    const weight = regW * Math.max(0.25, seasonW);
    if (weight < 0.24) continue;
    schools.push({ sp, weight });
  }

  // Haritada elle yerleştirilmiş türler eksikse bölgeye yakışan 1-2 doğal bölgeci canlı
  const placed = placedCounts(map);
  const residents = [];
  for (const r of Object.values(RESIDENTS)) {
    if (r.id === 'caretta') {
      // Kaplumbağa: eski haritalarda life.turtle:false ile kapatılabilir; elle konmuşsa tekrar etmez
      if (map?.life?.turtle !== false && !placed.caretta) residents.push({ sp: r, count: 1 });
      continue;
    }
    if (r.invasive && !eco.invasives) continue;
    if (placed[r.id]) continue;
    const regW = r.regions[eco.region] ?? 0.4;
    if (regW < 0.45) continue;
    const seasonW = 1 - Math.abs(eco.warmth - r.warmBias) * (r.invasive ? 0.6 : 0.25);
    if (regW * seasonW < 0.4) continue;
    residents.push({ sp: r, count: regW >= 0.9 && dens >= 1 ? 2 : 1 });
  }
  return { schools, residents };
}

/** Bölge + mevsim önerisini Canlılar aracının seviye listesine çevirir (map.life.species biçiminde). */
export function suggestSpecies(map) {
  const eco = resolveEcosystem(map);
  const { schools, residents } = autoPlan(map, eco, map?.life?.fish ?? 1);
  const out = cleanSpeciesSel({});
  for (const s of schools) out[s.sp.id] = s.weight >= 0.6 ? 2 : 1;
  for (const r of residents) out[r.sp.id] = r.count;
  return out;
}

/** Verilen harita için bölgeye ve mevsime göre (ya da elle seçilen listeye göre) sürü + otomatik yerleşik canlı planını üretir. */
export function buildEcosystemPlan(map) {
  const eco = resolveEcosystem(map);
  const dens = map?.life?.fish ?? 1;
  const sel = cleanSpeciesSel(map?.life?.species);
  eco.manual = !!sel;

  let schoolItems, residentItems;
  if (sel) {
    schoolItems = Object.values(SCHOOL_SPECIES)
      .filter((sp) => sel[sp.id] > 0)
      .map((sp) => ({ sp, weight: SCHOOL_LEVELS[sel[sp.id]].mul }));
    residentItems = Object.values(RESIDENTS)
      .filter((r) => sel[r.id] > 0)
      .map((r) => ({ sp: r, count: sel[r.id] }));
  } else {
    const a = autoPlan(map, eco, dens);
    schoolItems = a.schools; residentItems = a.residents;
  }

  const schools = dens <= 0 ? [] : schoolItems.map(({ sp, weight }) => {
    const base = sp.school;
    return {
      species: sp.id,
      count: Math.max(1, Math.round(base.count * dens * weight)),
      above: base.above,
      spread: base.spread,
      range: base.range,
      wander: base.wander,
      orbit: base.orbit || 0,
      habitat: sp.habitat,
      depth: sp.depth,
      active: sp.active,
      weight: +weight.toFixed(2),
    };
  });
  const autoResidents = residentItems.map(({ sp, count }) => ({ species: sp.id, count, habitat: sp.habitat, depth: sp.depth }));
  return { eco, schools, autoResidents };
}

// ---------------------------------------------------------------------------
// Tür kimlik kartı: kısa tanıtım ve güvenlik notları (dalışta bakınca açılan kart, dalış sonu raporu, koleksiyon)
// Aynı türün iki kaydı (sürü aslan_gezici + yerleşik aslan) koleksiyonda tek tür sayılır.
export const SPECIES_ALIAS = { aslan_gezici: 'aslan' };
export const canonicalSpecies = (id) => SPECIES_ALIAS[id] || id;
export const COLLECTION_IDS = [...new Set([...Object.keys(SCHOOL_SPECIES), ...RESIDENT_IDS].map(canonicalSpecies))];

export const SPECIES_NOTES = {
  papaz: 'Kayalıkların üstünde sürüyle asılı durur. Yavruları parlak elektrik mavisidir.',
  karagoz: 'Başında ve kuyruk sapında iki koyu siyah bant taşır. Kayalıkta küçük gruplar halinde dolaşır.',
  sargoz: 'Gövdesinde ince dikey çizgiler, kuyruk sapında siyah leke vardır. Kıyıya yakın kayalıkları sever.',
  sarpa: 'Gövdesi boyunca altın sarısı çizgiler uzanır. Posidonia çayırlarında otlayan otçul bir balıktır.',
  kupa: 'İri gözlü, ince gövdeli bir balıktır. Açık suda kalabalık sürüler oluşturur.',
  gelin: 'Erkeklerinde turuncu zikzak bir bant vardır. Gece kuma gömülerek uyur.',
  gun: 'Akdeniz\'in en renkli balıklarındandır. Isınan sularla birlikte kuzeye yayılıyor.',
  kardinal: 'Gündüz mağara ve yarıklarda saklanır, gece açığa çıkar. Erkek, yumurtaları ağzında taşır.',
  sokar: 'Kızıldeniz kökenli, istilacı ve otçul bir balıktır. Yüzgeç dikenleri zehirlidir; dokunma.',
  balon: 'İstilacıdır. Eti ve iç organları ölümcül tetrodotoksin içerir. Keskin dişleriyle ısırabilir; yaklaşma.',
  aslan: 'İstilacıdır. Yelpaze gibi açılan yüzgeç dikenleri zehirlidir. Dalgıçtan pek kaçmaz; dokunma.',
  kulah: 'Kızıldeniz\'den gelen istilacı bir türdür. Boru gibi uzun burnuyla küçük balıkları emerek avlar.',
  iskaroz: 'Papağan gagasına benzeyen dişleriyle kayalardaki algleri kazır. Dişileri kırmızı ve sarı lekelidir.',
  barakuda: 'Uzun, gümüşi bir avcıdır. Açık suda küçük balık sürülerine dalar.',
  akya: 'Hızlı ve meraklı bir açık su avcısıdır. Sakin dalgıcın kabarcıklarına yaklaşabilir.',
  kalamar: 'Gece fener ışığına merakla yaklaşır. Rengini saniyeler içinde değiştirebilir.',
  orfoz: 'Kayalık yuvasını sahiplenen iri bir balıktır. Uzun ömürlüdür, yavaş ürer ve korunması gerekir.',
  muren: 'Gündüz yarıktan başını çıkarıp ağzını açıp kapar; bu saldırı değil, solunumdur. Gece avlanır.',
  ahtapot: 'Rengini ve deri dokusunu anında değiştirir. Yuvasının önündeki kabuk yığını onu ele verir.',
  iskorpit: 'Kayaya karışıp pusuda bekler. Sırt dikenleri zehirlidir; elini dibe koyarken dikkat et.',
  vatoz: 'Kuma gömülü dinlenir. Kuyruğundaki zehirli dikeni yalnız üstüne basılınca kullanır.',
  bocek: 'Akdeniz dikenli ıstakozudur. Gündüz yarıklarda bekler, uzun antenleri dışarıda kalır.',
  caretta: 'Koruma altındadır. En az 3 m mesafe koru, yolunu kesme ve dokunma.',
};

// Tür koleksiyonu detay kartı için kısa, dengeli saha rehberi (Türkiye denizlerindeki gerçek dağılım ve boy).
export const HABITAT_LABELS = { rock: 'Kayalık', seagrass: 'Posidonia', sand: 'Kumluk', open: 'Açık su' };
export const ACTIVE_LABELS = { day: 'Gündüz', night: 'Gece', both: 'Gündüz / Gece' };

export const SPECIES_GUIDE = {
  papaz: {
    seas: 'Akdeniz, Ege, Marmara, Karadeniz', sizeCm: '10–14 cm',
    detail: 'Erişkinleri koyu kahverengi–siyah tonlardadır; kayalık sırtların üzerinde planktonla beslenen yoğun bulutlar oluşturur. Yavruları yaz aylarında kayaların hemen yanında parlayan elektrik mavisi rengiyle kolayca seçilir. Tehlike sezince tüm sürü aynı anda kaya çatlaklarına çekilir.',
  },
  karagoz: {
    seas: 'Akdeniz, Ege, Marmara, Karadeniz', sizeCm: '20–35 cm',
    detail: 'Gümüşi gövdesinde enseden solungaç arkasına inen ve kuyruk sapını saran iki belirgin siyah bantla benzerlerinden hemen ayrılır. Kayalık zemin ve Posidonia kenarlarında küçük gruplar halinde dolaşır. Sakin dalgıçlara merakla yaklaşıp kumdan kalkan canlıları yoklar.',
  },
  sargoz: {
    seas: 'Akdeniz, Ege, Marmara, Karadeniz', sizeCm: '20–35 cm',
    detail: 'Gövdesinde 8–9 ince koyu dikey çizgi ve kuyruk sapında siyah bir leke bulunur; karagözde olduğu gibi ensede kalın bant yoktur. Dalgalı sığ kayalıklardan orta derinlikteki duvarlara kadar yaygındır. Güçlü dişleriyle midye, deniz kestanesi ve kabukluları kırarak beslenir.',
  },
  sarpa: {
    seas: 'Akdeniz, Ege, Marmara, Karadeniz', sizeCm: '20–35 cm',
    detail: 'Gümüşi gövdesi boyunca uzanan 10–12 parlak altın sarısı yatay çizgiyle uzaktan bile tanınır. Posidonia çayırları ve yosunlu kayalar üzerinde senkronize hareket eden büyük sürüler kurar. Akdeniz\'in yerli otçul balıklarından biridir; alg ve deniz çayırı filizleriyle beslenir.',
  },
  kupa: {
    seas: 'Akdeniz, Ege, Marmara, Karadeniz', sizeCm: '15–25 cm',
    detail: 'İnce, silindirik gövdesi ve başa oranla oldukça iri gözleriyle açık su sürüleri arasında kolayca seçilir. Gündüzleri kıyıdan açık suya uzanan geniş katmanlarda planktonla beslenir. Gece yüzeye doğru yükselir; barakuda ve akya gibi avcıların başlıca besinidir.',
  },
  gelin: {
    seas: 'Akdeniz, Ege, Marmara, Karadeniz', sizeCm: '12–22 cm',
    detail: 'İnce uzun yapılı, çok hareketli bir lapin türüdür; iri erkeklerin yanlarında parlak turuncu zikzak bant ve göğüs yüzgeci arkasında koyu leke bulunur. Hayatına dişi olarak başlayıp büyüdükçe erkeğe dönüşebilir. Hava karardığında kendini ince kuma gömerek uyur.',
  },
  gun: {
    seas: 'Akdeniz, Ege, Marmara (seyrek)', sizeCm: '12–20 cm',
    detail: 'Akdeniz\'in en canlı renkli kıyıcı balıklarındandır; baskın erkeklerin başı mavi ağ desenli, sırtı yeşil, gövdesinde parlak mavi bir dikey kuşak vardır. Sığ ve güneşli kayalıklarda sürekli hareket eder. Deniz suyu ısındıkça Ege\'nin kuzeyine doğru daha sık görülmektedir.',
  },
  kardinal: {
    seas: 'Akdeniz, Ege, Marmara (seyrek)', sizeCm: '8–12 cm',
    detail: 'Parlak kırmızı gövdesi ve gözünü yatay kesen iki beyaz çizgisiyle tanınır. Gündüzleri mağara tavanlarında, kaya kovuklarında ve batık gölgelerinde hareketsiz bekler; hava kararınca avlanmaya çıkar. Üreme döneminde erkek balık döllenmiş yumurtaları günlerce ağzında taşır.',
  },
  sokar: {
    seas: 'Akdeniz, Ege', sizeCm: '15–28 cm',
    detail: 'Süveyş Kanalı üzerinden gelen Lessepsiyen bir türdür; gri-kahverengi gövdesi duruma göre hızla benekli kamuflaja dönebilir. Yosunlu kayalıkları yoğun biçimde otlayarak çıplak bırakmasıyla yerli ekosistemi etkiler. Genellikle sürü halinde ve yüzeye yakın kayalıklarda dolaşır.',
    caution: 'Sırt, karın ve anüs yüzgeçlerindeki dikenler zehirlidir; yakından bakabilirsin ama dokunma.', cautionKind: 'venom',
  },
  balon: {
    seas: 'Akdeniz, Ege', sizeCm: '35–75 cm',
    detail: 'Sırtı koyu benekli, yanları geniş gümüşi bantlı, gaga gibi güçlü dört dişli bir istilacıdır. Kumluk ve resif sınırlarında yavaş ama kendinden emin devriye gezer; kabuklu, kalamar ve küçük balıkları avlar. Tehdit hissettiğinde su yutarak gövdesini şişirebilir.',
    caution: 'Dokuları ölümcül tetrodotoksin içerir ve güçlü çenesiyle ısırabilir; el uzatma ve mesafeni koru.', cautionKind: 'venom',
  },
  aslan: {
    seas: 'Akdeniz, Güney ve Orta Ege', sizeCm: '20–35 cm',
    detail: 'Kızıldeniz kökenli istilacı bir avcıdır; kırmızı-beyaz çizgili gövdesi ve yelpaze gibi açılan uzun yüzgeç ışınlarıyla hemen tanınır. Gündüzleri çıkıntı altlarında ve oyuklarda süzülür, alacakaranlıkta küçük balıkları köşeye sıkıştırarak avlar. Doğal avcısı az olduğundan dalgıçtan pek çekinmez.',
    caution: 'Uzun sırt, karın ve anüs dikenleri kuvvetli zehir taşır; fotoğraf çekerken akıntıya dikkat et ve temas etme.', cautionKind: 'venom',
  },
  kulah: {
    seas: 'Akdeniz, Ege', sizeCm: '60–110 cm',
    detail: 'Kızıldeniz\'den gelen, ip gibi ince ve çok uzun gövdeli istilacı bir avcıdır; kuyruğunun ucundan ince bir kamçı uzanır. Posidonia ve resif üstünde neredeyse hareketsiz süzülüp boru biçimli ağzıyla avını ani vakumla emer. Rengini bulunduğu zemine göre mavimsi ya da benekli yapabilir.',
  },
  iskaroz: {
    seas: 'Akdeniz, Ege', sizeCm: '20–40 cm',
    detail: 'Akdeniz\'in tek yerli papağan balığıdır; kaynaşmış gaga biçimli dişleriyle kayalardaki algleri kazır. Dişileri canlı kırmızı, baş ve kuyruk çevresi parlak sarı-gri; erkekleri ise tekdüze gri-kahverengidir. Gece kayalık oyuklarda dinlenirken çevresinde koruyucu ince mukus tabakası oluşturabilir.',
  },
  barakuda: {
    seas: 'Akdeniz, Ege, Marmara (seyrek)', sizeCm: '50–100 cm',
    detail: 'İnce, torpido biçimli gümüşi gövdesi ve sırtından inen koyu dikey çizgileriyle açık suda kolayca seçilir. Genellikle banko tepelerinde ve akıntılı burunlarda düzenli daireler çizen sürüler oluşturur. Şafak ve gün batımında kupa gibi küçük balık sürülerine ani hamlelerle dalar.',
  },
  akya: {
    seas: 'Akdeniz, Ege, Marmara', sizeCm: '60–130 cm',
    detail: 'Güçlü, iri ve hızlı bir açık su avcısıdır; gözünden ensesine uzanan koyu çapraz bant ve yanındaki hafif sarı şerit ayırt edicidir. Çoğunlukla banko kenarlarında ve derin duvarlarda küçük gruplar halinde devriye gezer. Sakin dalgıçları uzaktan süzüp merakla bir tur atabilir.',
  },
  kalamar: {
    seas: 'Akdeniz, Ege, Marmara', sizeCm: '20–40 cm',
    detail: 'On kollu, yarı saydam gövdeli ve eşkenar dörtgen yüzgeçli bir kafadanbacaklıdır. Derisindeki renk hücreleriyle saniyeler içinde pembe, kahverengi veya gümüşi desenlere bürünebilir. Özellikle gece dalışlarında fener ışığının çevresinde toplanıp küçük balıkları avlar.',
  },
  orfoz: {
    seas: 'Akdeniz, Ege', sizeCm: '50–110 cm',
    detail: 'İri, güçlü çeneli, zeytin kahverengi gövdesinde açık sarı-yeşil lekeler taşıyan bölgeci bir dip balığıdır. Aynı kayalık mağarayı yıllarca yuva edinir ve meraklı ama temkinli biçimde dalgıcı izler. Yaşamının ilk yıllarında dişidir; ileri yaşta erkeğe dönüşür ve çok yavaş çoğalır.',
    caution: 'Nesli baskı altındadır ve Türkiye sularında avcılığı yasaktır; yuvasına ışık tutup sıkıştırma.', cautionKind: 'protect',
  },
  muren: {
    seas: 'Akdeniz, Ege, Marmara (seyrek)', sizeCm: '80–130 cm',
    detail: 'Koyu kahverengi derisi sarı mermer desenli, pulsuz ve yılan biçimli bir gece avcısıdır. Gündüzleri kaya yarıklarından yalnız başını çıkarır; ağzını sürekli açıp kapaması tehdit değil, solungaçlarından su geçirmesidir. Gece kayalık boyunca çıkıp koku duyusuyla ahtapot ve balık arar.',
  },
  ahtapot: {
    seas: 'Akdeniz, Ege, Marmara', sizeCm: '50–100 cm (kol açıklığı)',
    detail: 'Sekiz vantuzlu kolu, yüksek zekâsı ve anlık renk-doku değiştirme yeteneğiyle kayaya kusursuz karışır. Gündüz çoğunlukla taş oyuklarında saklanır; yuva girişine dizdiği boş kabuk ve çakıl taşları onu ele verir. Rahatsız edilince su püskürterek ya da mürekkep bulutu bırakarak uzaklaşır.',
  },
  iskorpit: {
    seas: 'Akdeniz, Ege, Marmara', sizeCm: '20–40 cm',
    detail: 'Kırmızı-turuncu benekli gövdesi ve çenesindeki deri uzantılarıyla yosunlu kayadan neredeyse ayırt edilemez. Hareket etmeden bekleyen bir pusu avcısıdır; yakınından geçen küçük balığı tek hamlede yutar. Tehlike anında kaçmak yerine sırt dikenlerini dikleştirir.',
    caution: 'Sırt ve solungaç dikenleri zehirlidir; kayalara tutunurken ya da dizini koyarken zemini mutlaka kontrol et.', cautionKind: 'venom',
  },
  vatoz: {
    seas: 'Akdeniz, Ege, Marmara, Karadeniz', sizeCm: '40–90 cm (kanat açıklığı)',
    detail: 'Eşkenar dörtgen gövdesiyle kumlu ve çamurlu diplerin üzerinde dalgalanarak süzülür. Dinlenirken gövdesini ince kum tabakasının altına gizler; yalnız dışarıda kalan gözleri ve nefes delikleri onu ele verir. Kum içindeki kabuklu ve yumuşakçalarla beslenir.',
    caution: 'Uzun kuyruğunda savunma amaçlı zehirli bir diken taşır; sakin izle, üstüne yaklaşma ve dibe basma.', cautionKind: 'venom',
  },
  bocek: {
    seas: 'Ege, Akdeniz, Marmara (nadir)', sizeCm: '25–45 cm',
    detail: 'Kızıl-kahverengi kabuklu, sarı benekli ve gövdesinden uzun kamçı antenli Akdeniz dikenli ıstakozudur. Gündüzleri derin duvar çatlaklarında ve mağara tavanlarında gizlenir; çoğu kez yalnız dışarı taşan antenleri görülür. Gece kayalık boyunca yürüyerek beslenir.',
    caution: 'Aşırı avcılık nedeniyle hassas bir türdür; yuvasından çıkarmaya çalışma ve antenlerine dokunma.', cautionKind: 'protect',
  },
  caretta: {
    seas: 'Akdeniz, Ege', sizeCm: '75–100 cm (kabuk)',
    detail: 'İri başı ve kızıl-kahverengi sırt kabuğuyla Akdeniz\'in simgesel deniz kaplumbağasıdır. Nefes almak için düzenli olarak yüzeye çıkar; su altında yengeç, deniz kestanesi ve yumuşakçalarla beslenir. Türkiye\'nin Akdeniz kumsalları türün Akdeniz\'deki en önemli yuvalama alanları arasındadır.',
    caution: 'Uluslararası koruma altındadır; en az 3 m mesafe koru, nefes için yüzeye çıkış yolunu kapatma ve dokunma.', cautionKind: 'protect',
  },
};

/** Kimlik kartı verisi: ad, Latince ad, istilacı mı, not, saha rehberi alanları ve kart vurgu rengi */
export function speciesInfo(id) {
  const sp = ALL_SPECIES[id];
  if (!sp) return null;
  const key = canonicalSpecies(id);
  const g = SPECIES_GUIDE[key] || {};
  return {
    id: key, name: sp.name, latin: sp.latin, invasive: !!sp.invasive,
    active: sp.active, activeLabel: ACTIVE_LABELS[sp.active] || '',
    habitat: sp.habitat, habitatLabel: HABITAT_LABELS[sp.habitat] || '',
    depth: sp.depth, seas: g.seas || '', sizeCm: g.sizeCm || '',
    note: SPECIES_NOTES[key] || '', detail: g.detail || SPECIES_NOTES[key] || '',
    caution: g.caution || '', cautionKind: g.cautionKind || '',
    color: sp.tex?.mid || '#8aa',
  };
}

/**
 * Haritada beklenen türler: { day: [info], night: [info] } — sürüler ağırlığa göre, ardından yerleşikler.
 * Gece listesi gece aktif olanları öne çıkarır (gündüz balıklarının çoğu kayaya siner).
 */
export function expectedSpecies(map) {
  const plan = buildEcosystemPlan(map);
  const day = [], night = [];
  const add = (list, id) => { const info = speciesInfo(id); if (info && !list.some((x) => x.id === info.id)) list.push(info); };
  const schools = [...plan.schools].sort((a, b) => b.weight * b.count - a.weight * a.count);
  for (const s of schools) {
    const sp = SCHOOL_SPECIES[s.species];
    if (sp.active !== 'night') add(day, s.species);
    if (sp.active !== 'day') add(night, s.species);
  }
  const res = new Set(plan.autoResidents.map((r) => r.species));
  for (const o of map?.objects || []) if (RESIDENTS[o.t]) res.add(o.t);
  for (const id of RESIDENT_IDS) {
    if (!res.has(id)) continue;
    add(day, id);
    if (RESIDENTS[id].active !== 'day') add(night, id);
  }
  return { day, night };
}

/**
 * Kalıcı tür koleksiyonuna bir dalışın görülenlerini ekler (saf; localStorage main.js'de).
 * store: { [id]: { first: 'YYYY-AA-GG', site, count } } · döner: { store, fresh: [yeni id'ler] }
 */
export function mergeCollection(store, seenIds, { date, site } = {}) {
  const out = { ...(store || {}) };
  const fresh = [];
  for (const raw of seenIds) {
    const id = canonicalSpecies(raw);
    if (!COLLECTION_IDS.includes(id)) continue;
    if (out[id]) out[id] = { ...out[id], count: (out[id].count || 1) + 1 };
    else { out[id] = { first: date || '', site: site || '', count: 1 }; fresh.push(id); }
  }
  return { store: out, fresh };
}
