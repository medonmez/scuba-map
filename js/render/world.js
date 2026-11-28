// Dalış bölgeleri: arazi (yükseklik alanı), mercan/kaya/sünger dağılımı, batık, tekne, şamandıra/halat, çarpışma.
import * as THREE from 'three';
import { Noise2D, mulberry32, smoothstep, lerp, clamp } from '../util/noise.js';
import { merge, mat, branch, lumpySphere } from '../util/geom.js';
import { patchMaterial } from './water.js';
import { waveHeight } from '../config.js';
import { heightFn, baseHeight, layerAt, hasFarBoat, OBJECTS as MAP_OBJECTS } from '../maps/core.js';
import { surface } from './surfaces.js';
import { propGeometries } from './props.js';
import { DAKOTA_COLLIDERS, DAKOTA_WING_BOXES, dakotaGeometries } from './dakota.js';

const SIZE0 = 320, SEG0 = 320;

// ---------------------------------------------------------------------------
// Yükseklik fonksiyonları: {h, rock(0..1)}
function reefField(nz) {
  const bommies = [];
  const rnd = mulberry32(77);
  for (let i = 0; i < 26; i++) {
    bommies.push({ x: (rnd() - 0.5) * 220, z: 22 + rnd() * 90, r: 2.5 + rnd() * 4, h: 2 + rnd() * 5 });
  }
  return (x, z) => {
    const n = nz.fbm(x * 0.018, z * 0.018, 4);
    const zz = z + n * 16 + Math.sin(x * 0.028) * 7;
    const plateau = -5.2 + nz.fbm(x * 0.09, z * 0.09, 3) * 1.6 + smoothstep(-20, -90, zz) * 2.0;
    const sandH = -24 + nz.fbm(x * 0.01 + 5, z * 0.01, 3) * 2.0 + Math.sin(x * 1.1 + z * 0.35 + nz.noise(x * 0.05, z * 0.05) * 3) * 0.07;
    const t = smoothstep(-14, 36, zz);
    let h = lerp(plateau, sandH, t);
    const slopeMask = Math.exp(-Math.pow((zz - 10) / 22, 2));
    h += (nz.ridge(x * 0.055, z * 0.012, 3) - 0.55) * 4.0 * slopeMask;
    let rock = 1 - smoothstep(26, 36, zz);
    for (const b of bommies) {
      const d2 = ((x - b.x) ** 2 + (z - b.z) ** 2) / (b.r * b.r);
      if (d2 < 4) {
        const k = Math.exp(-d2 * 1.4);
        h += b.h * k * (0.85 + 0.3 * nz.noise(x * 0.4, z * 0.4));
        rock = Math.max(rock, smoothstep(0.15, 0.4, k));
      }
    }
    h = Math.min(h, -3.2 + nz.noise(x * 0.2, z * 0.2) * 0.4);
    return { h, rock };
  };
}

function wreckField(nz) {
  return (x, z) => {
    let h = -31.4 + nz.fbm(x * 0.008, z * 0.008, 3) * 2.2;
    h += Math.sin(x * 0.9 + z * 0.5 + nz.noise(x * 0.03, z * 0.03) * 4) * 0.1;
    // Gövde çevresinde akıntı oyuntusu
    const lx = x * Math.cos(0.35) - z * Math.sin(0.35), lz = x * Math.sin(0.35) + z * Math.cos(0.35);
    const dx = Math.max(0, Math.abs(lx) - 30), dz = Math.max(0, Math.abs(lz) - 5);
    const d = Math.hypot(dx, dz);
    h -= 0.8 * Math.exp(-d * d / 18) ;
    const rock = smoothstep(0.35, 0.6, nz.fbm(x * 0.05 + 9, z * 0.05, 2) + 0.15);
    return { h, rock: rock * 0.6 };
  };
}

function wallField(nz) {
  return (x, z) => {
    const face = nz.fbm(x * 0.02, 3.3, 3) * 7 + Math.sin(x * 0.017) * 9;
    const d = z - face;
    const top = -7 + nz.fbm(x * 0.07, z * 0.07, 3) * 1.4 + smoothstep(0, -80, d) * 3.0;
    let h;
    if (d < 0) h = top;
    else {
      // duvar profili: kenar, dikey yüz, çıkıntı, sonsuz mavi
      const ledgeD = 34 + nz.noise(x * 0.04, 1.7) * 6;
      const p1 = smoothstep(0, 1.6, d) * 5;                        // kenar yuvarlaması
      const p2 = smoothstep(1.2, 3.0, d) * (ledgeD - 12);           // dikey duvar
      const p3 = smoothstep(3.0, 4.2, d) * 3;                       // çıkıntı
      const p4 = smoothstep(4.6, 7.5, d) * 180;                     // derinlik
      h = top - p1 - p2 - p3 - p4 + nz.noise(x * 0.3, d * 0.5) * 0.8 * smoothstep(0.5, 3, d);
    }
    const rock = 0.6 + 0.4 * smoothstep(-3, 0.5, d);
    return { h, rock };
  };
}

// ---------------------------------------------------------------------------
// Prosedürel mercan geometrileri (yerel birim boyut)
/** Tamsayı üçlüsünden 32 bit karma (nesne başına sabit tohum) */
function hq(a, b, c) {
  let h = Math.imul(a | 0, 0x27d4eb2d) ^ Math.imul((b | 0) + 0x165667b1, 0x85ebca6b) ^ Math.imul((c | 0) + 0x9e3779b9, 0xc2b2ae35);
  h = Math.imul(h ^ (h >>> 15), 0x2c1b3c6d); h = Math.imul(h ^ (h >>> 12), 0x297a2d39);
  return (h ^ (h >>> 15)) >>> 0;
}
function coralGeometries(rnd) {
  const V = (x, y, z) => new THREE.Vector3(x, y, z);
  const tipColor = (lo, hi, h0, h1) => (p, i) => { const t = smoothstep(h0, h1, p.getY(i)); return [lerp(lo[0], hi[0], t), lerp(lo[1], hi[1], t), lerp(lo[2], hi[2], t)]; };

  // Dallı / masa / beyin mercanı, yelpaze, sünger ve kayalar: props.js (ayrıntılı modeller)

  // Yumuşak mercan / deniz kırbacı demeti
  const sp = [];
  for (let i = 0; i < 13; i++) {
    const a = rnd() * Math.PI * 2, rr = rnd() * 0.15;
    const b = V(Math.cos(a) * rr, 0, Math.sin(a) * rr);
    const t = V(b.x * 2.2 + (rnd() - 0.5) * 0.15, 0.3 + rnd() * 0.35, b.z * 2.2 + (rnd() - 0.5) * 0.15);
    sp.push({ geo: branch(b, t, 0.035, 0.012, 4) });
  }
  const soft = merge(sp.map((p) => ({ ...p, color: tipColor([0.7, 0.7, 0.7], [1.2, 1.2, 1.2], 0.05, 0.6) })));

  // Yosun öbeği (Cystoseira benzeri, kısa dallı ve sık)
  const al = [];
  for (let i = 0; i < 22; i++) {
    const a = rnd() * Math.PI * 2, rr = rnd() * 0.12;
    const b = V(Math.cos(a) * rr, 0, Math.sin(a) * rr);
    const m1 = V(b.x * 1.8 + (rnd() - 0.5) * 0.1, 0.12 + rnd() * 0.12, b.z * 1.8 + (rnd() - 0.5) * 0.1);
    al.push({ geo: branch(b, m1, 0.012, 0.008, 3) });
    for (let k = 0; k < 2; k++) al.push({ geo: branch(m1, V(m1.x + (rnd() - 0.5) * 0.16, m1.y + 0.08 + rnd() * 0.14, m1.z + (rnd() - 0.5) * 0.16), 0.008, 0.004, 3) });
  }
  const algae = merge(al.map((p) => ({ ...p, color: tipColor([0.6, 0.6, 0.6], [1.15, 1.15, 1.1], 0, 0.4) })));

  // Şerit yapraklar (uzun yosun ve Posidonia için)
  const ribbon = (len, w0, w1, bend, segs, ang, colLo, colHi, wave = 0, ox = 0, oz = 0) => {
    const pos = [], col = [];
    const ca = Math.cos(ang), sa = Math.sin(ang);
    let prev = null;
    for (let k = 0; k <= segs; k++) {
      const t = k / segs, y = t * len * (1 - bend * t * 0.35), out = bend * t * t * len * 0.45;
      const w = lerp(w0, w1, t) * (1 + wave * Math.sin(t * 18) * 0.25);
      const cx = ox + ca * out, cz = oz + sa * out;
      const l = [cx - sa * w, y, cz + ca * w], r = [cx + sa * w, y, cz - ca * w];
      const c = [lerp(colLo[0], colHi[0], t), lerp(colLo[1], colHi[1], t), lerp(colLo[2], colHi[2], t)];
      if (prev) { pos.push(...prev.l, ...prev.r, ...l, ...prev.r, ...r, ...l); col.push(...prev.c, ...prev.c, ...c, ...prev.c, ...c, ...c); }
      prev = { l, r, c };
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    g.computeVertexNormals();
    return { geo: g, color: (pp, i) => col.slice(i * 3, i * 3 + 3) };
  };
  // Uzun yosun: 5 geniş, dalgalı kenarlı şerit
  const kelp = merge([...Array(5)].map((_, i) => ribbon(1.6 + rnd() * 1.4, 0.035, 0.06, 0.25 + rnd() * 0.3, 10, rnd() * 6.28, [0.55, 0.45, 0.2], [1.1, 0.95, 0.5], 1)));
  // Posidonia yaması: ~0.5 m çaplı alanda 4 sürgün, her birinde 3-4 uzun, ucu kahverengileşen yaprak
  const gl = [];
  for (let sh = 0; sh < 6; sh++) {
    const a0 = rnd() * 6.28, r0 = Math.sqrt(rnd()) * 0.28, ox = Math.cos(a0) * r0, oz = Math.sin(a0) * r0;
    const nl = 3 + Math.floor(rnd() * 2), base = rnd() * 6.28;
    for (let k = 0; k < nl; k++) gl.push(ribbon(0.5 + rnd() * 0.45, 0.0075, 0.0065, 0.2 + rnd() * 0.55, 4, base + (k / nl) * 6.28 + (rnd() - 0.5) * 0.6, [0.2, 0.3, 0.12], [0.5, 0.52, 0.26], 0, ox, oz));
  }
  const grass = merge(gl);
  // Amfora (yan yatmış, testi biçimli)
  const ap = [[0.0, 0.0], [0.07, 0.01], [0.16, 0.12], [0.2, 0.3], [0.19, 0.45], [0.12, 0.6], [0.06, 0.68], [0.055, 0.8], [0.075, 0.82], [0.06, 0.84]].map(([r, h]) => new THREE.Vector2(r, h));
  const amphoraG = new THREE.LatheGeometry(ap, 16);
  const handle = (s) => new THREE.TorusGeometry(0.06, 0.012, 6, 10, Math.PI);
  const amphora = merge([
    { geo: amphoraG, color: [1, 1, 1] },
    { geo: handle(), matrix: mat(0.075, 0.71, 0, 0, 0, -Math.PI / 2), color: [0.95, 0.95, 0.95] },
    { geo: handle(), matrix: mat(-0.075, 0.71, 0, 0, 0, Math.PI / 2), color: [0.95, 0.95, 0.95] },
  ]);
  amphora.translate(0, -0.12, 0);

  return { soft, algae, kelp, grass, amphora };
}

const PALETTES = {
  branching: [[0.75, 0.62, 0.45], [0.55, 0.42, 0.65], [0.45, 0.6, 0.72], [0.8, 0.7, 0.4]],
  table: [[0.6, 0.62, 0.45], [0.72, 0.58, 0.42], [0.5, 0.55, 0.6]],
  brain: [[0.7, 0.62, 0.35], [0.55, 0.6, 0.35], [0.75, 0.5, 0.45]],
  fan: [[0.85, 0.15, 0.2], [0.6, 0.2, 0.6], [0.9, 0.5, 0.15], [0.85, 0.75, 0.2]],
  sponge: [[0.75, 0.35, 0.2], [0.55, 0.3, 0.45], [0.7, 0.55, 0.3]],
  soft: [[0.9, 0.35, 0.45], [0.95, 0.6, 0.3], [0.6, 0.35, 0.75], [0.85, 0.85, 0.75]],
  rock: [[0.42, 0.38, 0.34], [0.37, 0.35, 0.33], [0.47, 0.42, 0.36]],
  boulder: [[0.42, 0.38, 0.34], [0.37, 0.35, 0.33], [0.47, 0.42, 0.36]],
  slab: [[0.44, 0.4, 0.35], [0.39, 0.37, 0.34]],
  pinna: [[0.55, 0.42, 0.32], [0.5, 0.4, 0.3], [0.6, 0.48, 0.36]],
  urchin: [[0.2, 0.1, 0.24], [0.12, 0.1, 0.12], [0.32, 0.12, 0.18]],
  starfish: [[0.88, 0.32, 0.12], [0.78, 0.2, 0.15], [0.58, 0.25, 0.52], [0.92, 0.56, 0.2]],
  anemone: [[0.42, 0.58, 0.3], [0.58, 0.36, 0.58], [0.78, 0.5, 0.4]],
  fanworm: [[0.88, 0.62, 0.46], [0.92, 0.82, 0.72], [0.72, 0.46, 0.62]],
  cucumber: [[0.26, 0.17, 0.12], [0.18, 0.14, 0.12], [0.34, 0.21, 0.14]],
  anchor: [[0.4, 0.23, 0.15], [0.32, 0.21, 0.16]],
  column: [[0.88, 0.86, 0.8], [0.82, 0.8, 0.74]],
  ribs: [[0.32, 0.23, 0.15], [0.26, 0.2, 0.14]],
  algae: [[0.36, 0.42, 0.17], [0.46, 0.4, 0.14], [0.27, 0.38, 0.18], [0.52, 0.3, 0.24]],
  kelp: [[0.62, 0.5, 0.2], [0.5, 0.45, 0.18]],
  grass: [[1, 1, 1], [0.9, 0.95, 0.85], [1.05, 1, 0.9]],
  amphora: [[0.68, 0.36, 0.2], [0.6, 0.4, 0.27], [0.55, 0.3, 0.2]],
  wreck: [[1, 1, 1], [0.92, 0.9, 0.88]], pier: [[1, 1, 1], [0.94, 0.95, 0.9]], pierdeck: [[1, 1, 1]], mooring: [[1, 1, 1], [0.92, 0.94, 0.9]],
  mrope: [[1, 1, 1]], mbuoy: [[1, 1, 1]], platform: [[1, 1, 1], [0.9, 0.92, 0.95]], statue: [[1, 1, 1], [0.94, 0.97, 0.93]],
};
for (const k of ['wallrock', 'arch', 'tunnel']) PALETTES[k] = PALETTES.rock;
const COLLIDE = { branching: [0.55, 0.4], table: [0.9, 0.4], brain: [0.55, 0.15], fan: [0.5, 0.6], sponge: [0.4, 0.45], soft: [0.35, 0.25], rock: [0.85, 0.1], boulder: [0.85, 0.1], slab: [1.0, 0.05], amphora: [0.3, 0.2], pinna: [0.15, 0.3], anchor: [0.55, 0.12], column: [0.5, 0.22], ribs: [1.0, 0.3] };
const STONE = new Set(['rock', 'boulder', 'slab']);
const ROCKY = new Set(['rock', 'boulder', 'slab', 'wallrock', 'arch', 'tunnel']);
// Büyük yapılar: dik durur, birden çok çarpışma küresi (yerel [x, y, z, r], ölçek 1) ve en alçak taban noktasına oturur
const STRUCT_SPHERES = (() => {
  const arc = (R, r, zs) => { const o = []; for (const z of zs) for (let k = 0; k <= 8; k++) { const a = (k / 8) * Math.PI; o.push([Math.cos(a) * R, Math.sin(a) * R - 0.35, z, r]); } return o; };
  return {
    wallrock: [-4, -2, 0, 2, 4].flatMap((x) => [[x, 0.9, 0, 1.6], [x, 2.2, 0, 1.1]]),
    arch: [...arc(3.4, 0.9, [0]), [-3.5, 0.4, 0, 1.4], [3.5, 0.4, 0, 1.4]],
    tunnel: arc(3.45, 0.85, [-3.6, -2.2, -0.8, 0.6, 2, 3.4]),
    wreck: [-4.8, -3.2, -1.6, 0, 1.6, 3.2, 4.6].map((x) => [x, 0.9, 0, x > 3 ? 1.1 : 1.6]).concat([[-2.6, 3.1, 0, 1.3]]),
    mooring: [[0, 0.4, 0, 0.75]],
    platform: [[-0.8, 0.75, -0.8, 0.75], [0.8, 0.75, -0.8, 0.75], [-0.8, 0.75, 0.8, 0.75], [0.8, 0.75, 0.8, 0.75], [0, 0.75, 0, 0.75]],
    statue: [[-0.75, 0.3, 0, 0.5], [0, 0.3, 0, 0.5], [0.75, 0.3, 0, 0.5], [-0.35, 0.95, 0, 0.35], [0.1, 1.4, 0, 0.42], [0.75, 2.1, 0, 0.3]],
    pier: [],
  };
})();
const PIER_LEGS = [-2.2, 2.2].flatMap((z) => [-4.5, -1.5, 1.5, 4.5].map((x) => [x, z]));

// ---------------------------------------------------------------------------
export function buildWorld(siteKey, scene, map = null) {
  const nz = new Noise2D(map ? map.seed : siteKey === 'reef' ? 7 : siteKey === 'wreck' ? 11 : 23);
  const rnd = mulberry32(map ? map.seed + 5 : siteKey.length * 1013 + 5);
  let field;
  if (map) {
    // Özel harita: ızgara + doğal ayrıntı; harita dışındaki 60 m'lik etekte kaya gürültüsü söner ve kenar yüksekliği yumuşakça yayılır
    const hf = heightFn(map), mh = map.size / 2;
    field = (x, z) => {
      const ox = Math.max(0, Math.abs(x) - mh), oz = Math.max(0, Math.abs(z) - mh);
      const out = Math.hypot(ox, oz);
      const cx = clamp(x, -mh, mh), cz = clamp(z, -mh, mh);
      let bh = baseHeight(map, cx, cz);
      if (out > 0) {
        const sp = smoothstep(0, 48, out) * 18;
        if (sp > 0.2) {
          bh = (bh * 2
            + baseHeight(map, clamp(cx - sp, -mh, mh), clamp(cz - sp, -mh, mh))
            + baseHeight(map, clamp(cx + sp, -mh, mh), clamp(cz - sp, -mh, mh))
            + baseHeight(map, clamp(cx - sp, -mh, mh), clamp(cz + sp, -mh, mh))
            + baseHeight(map, clamp(cx + sp, -mh, mh), clamp(cz + sp, -mh, mh))
            + baseHeight(map, clamp(cx - sp * 0.5, -mh, mh), cz)
            + baseHeight(map, clamp(cx + sp * 0.5, -mh, mh), cz)
            + baseHeight(map, cx, clamp(cz - sp * 0.5, -mh, mh))
            + baseHeight(map, cx, clamp(cz + sp * 0.5, -mh, mh))) / 10;
        }
        const detailFade = 1 - smoothstep(0, 14, out);
        const h = lerp(bh, hf(x, z), detailFade);
        const rock = layerAt(map, 'rock', cx, cz) * (1 - smoothstep(0, 35, out) * 0.65);
        return { h, bh, rock, grass: 0 };
      }
      return { h: hf(x, z), bh, rock: layerAt(map, 'rock', x, z), grass: layerAt(map, 'seagrass', x, z) };
    };
  } else field = siteKey === 'reef' ? reefField(nz) : siteKey === 'wreck' ? wreckField(nz) : wallField(nz);
  const SIZE = map ? map.size + 120 : SIZE0;
  const SEG = map ? Math.min(384, Math.ceil(SIZE / 0.9)) : SEG0;
  const group = new THREE.Group();
  scene.add(group);

  // --- Arazi ızgarası ---
  const N = SEG + 1, half = SIZE / 2, cell = SIZE / SEG;
  const H = new Float32Array(N * N), BH = new Float32Array(N * N), CD = new Float32Array(N * N), CDTmp = new Float32Array(N * N);
  const R = new Float32Array(N * N), GR = new Float32Array(N * N);
  const fillField = (i0, j0, i1, j1) => {
    for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) {
      const f = field(-half + i * cell, -half + j * cell);
      const k = j * N + i;
      H[k] = f.h; BH[k] = -(f.bh ?? f.h); R[k] = f.rock; GR[k] = f.grass || 0;
    }
  };
  // Kontur derinliği: kaya gürültüsünden arındırılmış temel derinliğe 2 geçişli yumuşatma (kısmi güncellemede dikişsiz)
  const smoothContours = (i0, j0, i1, j1) => {
    const a0 = Math.max(0, i0 - 2), a1 = Math.min(N - 1, i1 + 2);
    const b0 = Math.max(0, j0 - 2), b1 = Math.min(N - 1, j1 + 2);
    const p0 = Math.max(0, a0 - 1), p1 = Math.min(N - 1, a1 + 1);
    const q0 = Math.max(0, b0 - 1), q1 = Math.min(N - 1, b1 + 1);
    for (let j = q0; j <= q1; j++) for (let i = p0; i <= p1; i++) {
      const l = Math.max(0, i - 1), r = Math.min(N - 1, i + 1);
      const u = Math.max(0, j - 1), d = Math.min(N - 1, j + 1);
      CDTmp[j * N + i] = (BH[j * N + i] * 4 + BH[j * N + l] + BH[j * N + r] + BH[u * N + i] + BH[d * N + i]) * 0.125;
    }
    for (let j = b0; j <= b1; j++) for (let i = a0; i <= a1; i++) {
      const l = Math.max(0, i - 1), r = Math.min(N - 1, i + 1);
      const u = Math.max(0, j - 1), d = Math.min(N - 1, j + 1);
      CD[j * N + i] = (CDTmp[j * N + i] * 4 + CDTmp[j * N + l] + CDTmp[j * N + r] + CDTmp[u * N + i] + CDTmp[d * N + i]) * 0.125;
    }
  };
  fillField(0, 0, N - 1, N - 1);
  smoothContours(0, 0, N - 1, N - 1);
  const sample = (arr, x, z) => {
    const fx = clamp((x + half) / cell, 0, SEG - 0.001), fz = clamp((z + half) / cell, 0, SEG - 0.001);
    const i = Math.floor(fx), j = Math.floor(fz), u = fx - i, v = fz - j;
    const a = arr[j * N + i], b = arr[j * N + i + 1], c = arr[(j + 1) * N + i], d = arr[(j + 1) * N + i + 1];
    return lerp(lerp(a, b, u), lerp(c, d, u), v);
  };
  const heightAt = (x, z) => sample(H, x, z);
  const rockAt = (x, z) => sample(R, x, z);

  const tg = new THREE.PlaneGeometry(SIZE, SIZE, SEG, SEG);
  tg.rotateX(-Math.PI / 2);
  const tp = tg.attributes.position;
  const tc = new Float32Array(tp.count * 3), tc2 = new Float32Array(tp.count * 3), trk = new Float32Array(tp.count);
  tg.setAttribute('color', new THREE.BufferAttribute(tc, 3));     // kum sürümü
  tg.setAttribute('gCol2', new THREE.BufferAttribute(tc2, 3));    // kaya sürümü
  tg.setAttribute('gRock', new THREE.BufferAttribute(trk, 1));    // kaya ağırlığı (gölgelendiricide doku yüksekliğiyle karışır)
  tg.setAttribute('aContourD', new THREE.BufferAttribute(CD, 1)); // editör derinlik görünümü için yumuşatılmış kontur derinliği
  const sand = siteKey === 'wreck' ? [0.62, 0.6, 0.5] : [0.86, 0.8, 0.66];
  const tone = map?.terrain?.rockTone;
  const rockC = tone === 'light' ? [0.62, 0.6, 0.55] : tone === 'algae' ? [0.4, 0.43, 0.31] : tone === 'dark' ? [0.3, 0.28, 0.27] : siteKey === 'wall' ? [0.34, 0.31, 0.3] : [0.46, 0.4, 0.33];
  const ROCK_PAL = tone === 'light' ? [[0.74, 0.71, 0.64], [0.68, 0.66, 0.6], [0.78, 0.74, 0.66]] : tone === 'algae' ? [[0.5, 0.52, 0.4], [0.44, 0.48, 0.36], [0.55, 0.55, 0.44]] : tone === 'dark' ? [[0.3, 0.28, 0.27], [0.25, 0.24, 0.24], [0.34, 0.31, 0.29]] : null;
  const meadow = [0.3, 0.31, 0.19];
  // PlaneGeometry köşe sırası ızgara sırasıyla aynı: k = j·N + i
  const paintTerrain = (i0, j0, i1, j1) => {
  for (let jj = j0; jj <= j1; jj++) for (let ii = i0; ii <= i1; ii++) {
    const k = jj * N + ii;
    const x = tp.getX(k), z = tp.getZ(k);
    const i = ii, j = jj;
    const h = H[j * N + i], r = R[j * N + i], gr = GR[j * N + i];
    tp.setY(k, h);
    const n1 = nz.fbm(x * 0.15, z * 0.15, 2), n2 = nz.noise(x * 0.6 + 3, z * 0.6);
    const vv = 0.9 + n2 * 0.14;
    const mk = (rr, out) => {
      let c = [lerp(sand[0], rockC[0], rr), lerp(sand[1], rockC[1], rr), lerp(sand[2], rockC[2], rr)];
      // kabuklu algler / kireçli kırmızı yosun lekeleri
      if (rr > 0.4) {
        const enc = smoothstep(0.1, 0.45, n1);
        const pick = tone === 'algae' ? (n2 > 0 ? [0.34, 0.42, 0.22] : [0.48, 0.46, 0.3]) : n2 > 0 ? [0.62, 0.34, 0.4] : [0.38, 0.44, 0.28];
        c = c.map((v, q) => lerp(v, pick[q], enc * 0.5 * rr));
      }
      if (gr > 0.02) c = c.map((v, q) => lerp(v, meadow[q], clamp(gr * 1.2, 0, 0.85)));   // çayır altı koyu
      if (h > -0.4) {
        // Kara: ıslak kumsal → kuru kum → maki (yeşil); kayalık kıyıda gri kaya
        const beach = h < 0.6 ? [0.66, 0.58, 0.44] : [0.86, 0.79, 0.62];
        const scrub = [0.3, 0.36, 0.18].map((v) => v * (0.85 + n1 * 0.3));
        let lc = beach.map((v, q) => lerp(v, [0.55, 0.53, 0.5][q], clamp(rr * 1.2, 0, 0.9)));
        lc = lc.map((v, q) => lerp(v, scrub[q], smoothstep(1.4, 3.0, h + n2 * 0.8) * (0.75 + 0.25 * n1)));
        c = c.map((v, q) => lerp(v, lc[q], smoothstep(-0.4, 0.2, h)));
      }
      out[k * 3] = c[0] * vv; out[k * 3 + 1] = c[1] * vv; out[k * 3 + 2] = c[2] * vv;
    };
    mk(0, tc); mk(1, tc2); trk[k] = r;
  }
  };
  paintTerrain(0, 0, N - 1, N - 1);
  tg.computeVertexNormals();
  const terrainMat = patchMaterial(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.95, metalness: 0 }),
    { ground: { sand: surface('sand'), rock: surface('rock'), sandScale: 1 / 2, rockScale: 1 / 3.2 } });
  const terrain = new THREE.Mesh(tg, terrainMat);
  terrain.receiveShadow = true;
  group.add(terrain);

  // --- Çarpışma yapıları ---
  const spheres = new Map();
  const CELL = 4;
  const addSphere = (x, y, z, r, kind) => {
    const key = Math.floor(x / CELL) + ',' + Math.floor(z / CELL);
    if (!spheres.has(key)) spheres.set(key, []);
    spheres.get(key).push({ x, y, z, r, kind });
  };
  const boxes = [];
  const addBox = (obj, cx, cy, cz, hx, hy, hz, kind) => {
    boxes.push({ obj, c: new THREE.Vector3(cx, cy, cz), h: new THREE.Vector3(hx, hy, hz), kind, inv: new THREE.Matrix4() });
  };

  // --- Mercan ve kaya dağılımı ---
  const geos = { ...coralGeometries(rnd), ...propGeometries(rnd) };
  const S = (name, scale, o = {}) => ({ tex: surface(name), scale, ...o });
  const std = (o = {}) => new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.85, ...o });
  const coralMat = patchMaterial(std(), { surface: S('polyp', 4, { normal: 1.2, amount: 0.8 }) });
  const brainMat = patchMaterial(std(), { surface: S('brain', 2.2, { normal: 1.7, amount: 0.9 }) });
  const swayMat = patchMaterial(std({ roughness: 0.8, side: THREE.DoubleSide }), { sway: 0.12, surface: S('polyp', 5, { amount: 0.6 }) });
  const fanMat = patchMaterial(std({ roughness: 0.8 }), { sway: 0.06, surface: S('polyp', 6, { amount: 0.6 }) });
  const spongeMat = patchMaterial(std({ roughness: 0.9, side: THREE.DoubleSide }), { surface: S('sponge', 2.8, { normal: 1.5 }) });
  const rockMat = patchMaterial(std({ roughness: 0.95 }), { surface: S('rock', 0.62, { normal: 1.5, cover: 1 }) });
  const relicMat = patchMaterial(std({ roughness: 0.9 }), { surface: S('rock', 1.3, { normal: 0.7, amount: 0.55, cover: 0.55 }) });
  const shellMat = patchMaterial(std({ roughness: 0.7 }), { surface: S('rock', 3, { normal: 0.6, amount: 0.45 }) });
  const critterMat = patchMaterial(std({ roughness: 0.75 }), { surface: S('polyp', 9, { normal: 0.9, amount: 0.6 }) });
  const anemoneMat = patchMaterial(std({ roughness: 0.6, side: THREE.DoubleSide }), { sway: 0.9 });
  const wormMat = patchMaterial(std({ roughness: 0.6, side: THREE.DoubleSide }), { sway: 0.5 });
  const algaeMat = patchMaterial(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.85, side: THREE.DoubleSide }), { sway: 0.5 });
  const kelpMat = patchMaterial(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.7, side: THREE.DoubleSide }), { sway: 0.05 });
  const grassMat = patchMaterial(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.75, side: THREE.DoubleSide }), { sway: 0.32 });
  const amphoraMat = patchMaterial(std({ roughness: 0.9 }), { surface: S('rock', 2.5, { normal: 0.5, amount: 0.4, cover: 0.4 }) });
  const dakotaMat = patchMaterial(std({ roughness: 0.88, side: THREE.DoubleSide }), { surface: S('rock', 1.4, { normal: 0.45, amount: 0.4, cover: 0.38 }) });
  const MATS = {
    branching: coralMat, table: coralMat, brain: brainMat, fan: fanMat, sponge: spongeMat, soft: swayMat,
    rock: rockMat, boulder: rockMat, slab: rockMat, algae: algaeMat, kelp: kelpMat, grass: grassMat, amphora: amphoraMat,
    anchor: relicMat, column: relicMat, ribs: relicMat, pinna: shellMat, urchin: critterMat, starfish: critterMat, cucumber: critterMat,
    anemone: anemoneMat, fanworm: wormMat,
    wallrock: rockMat, arch: rockMat, tunnel: rockMat, wreck: relicMat, pier: relicMat, pierdeck: relicMat, mooring: relicMat, platform: relicMat, statue: relicMat,
    dakota_engine: dakotaMat, dakota_wing: dakotaMat, dakota_tail: dakotaMat,
    mrope: patchMaterial(std({ roughness: 0.8 })), mbuoy: patchMaterial(std({ roughness: 0.45 })),
  };
  const NO_SHADOW = new Set(['soft', 'grass', 'algae', 'kelp', 'urchin', 'starfish', 'anemone', 'fanworm', 'cucumber', 'mrope']);
  const newPlacements = () => Object.fromEntries(Object.keys(geos).map((k) => [k, []]));
  let placements = newPlacements();
  let wallZ = null; // duvar yüzü z(x, y) — yalnızca duvar bölgesinde

  const placeOnGround = (type, x, z, s, extra = {}) => {
    const y = heightAt(x, z) - 0.05 * s;
    placements[type].push({ x, y, z, s, ry: rnd() * Math.PI * 2, rx: extra.rx || (rnd() - 0.5) * 0.15, rz: extra.rz || (rnd() - 0.5) * 0.15, q: (rnd() * 4294967296) >>> 0 });
    const cc = COLLIDE[type];
    if (cc) addSphere(x, y + cc[1] * s, z, cc[0] * s, STONE.has(type) ? 'rock' : 'coral');
  };

  // Dalış alanı çevresinde yoğun, kümeli dağılım (cx,cz merkezli, rad yarıçaplı disk)
  const scatter = (count, pickType, accept, cx = 0, cz = 0, rad = SIZE / 2 - 20, clump = 0.6) => {
    let placed = 0, tries = 0;
    while (placed < count && tries++ < count * 40) {
      const a = rnd() * Math.PI * 2, rr = rad * Math.sqrt(rnd());
      const x = cx + Math.cos(a) * rr, z = cz + Math.sin(a) * rr;
      if (Math.abs(x) > half - 5 || Math.abs(z) > half - 5) continue;
      if (clump && nz.fbm(x * 0.07 + 40, z * 0.07, 2) + 0.25 < rnd() * clump) continue;
      const h = heightAt(x, z), r = rockAt(x, z);
      if (!accept(x, z, h, r)) continue;
      const type = pickType(h, r);
      const s = type === 'rock' ? 0.6 + rnd() * 1.6 : type === 'table' ? 0.6 + rnd() * 1.1 : 0.5 + rnd() * 1.2;
      placeOnGround(type, x, z, s);
      placed++;
    }
  };
  const weighted = (opts) => { let t = 0; for (const [, w] of opts) t += w; let r = rnd() * t; for (const [k, w] of opts) { r -= w; if (r <= 0) return k; } return opts[0][0]; };

  // Özel harita: nesneler ve Posidonia çayırı dosyadan
  const wreckAngles = new THREE.Euler(), wreckPoint = new THREE.Vector3();
  const dakotaRotationOrder = 'YZX'; // Yana yatış burun yönünü değiştirmesin.
  const fillObjects = () => {
    map.objects.forEach((o, oi) => {
      const type = o.t;
      const dakota = DAKOTA_COLLIDERS[type];
      if (dakota && !geos[type]) Object.assign(geos, dakotaGeometries());
      if (dakota && !placements[type]) placements[type] = [];
      if (!placements[type]) return;
      // Nesnenin konumundan türeyen sabit rastgelelik: zemin düzenlense de biçim/renk değişmez
      const q = hq(Math.round(o.x * 100), Math.round(o.z * 100), map.seed), r = mulberry32(q);
      if (dakota) {
        const y = heightAt(o.x, o.z) - 0.06 * o.s;
        const rx = o.roll || 0, ry = o.r, rz = o.pitch || 0;
        placements[type].push({ x: o.x, y, z: o.z, s: o.s, rx, ry, rz, q, oi, rotationOrder: dakotaRotationOrder });
        wreckAngles.set(rx, ry, rz, dakotaRotationOrder);
        for (const [lx, ly, lz, radius] of dakota) {
          wreckPoint.set(lx, ly, lz).multiplyScalar(o.s).applyEuler(wreckAngles);
          addSphere(o.x + wreckPoint.x, y + wreckPoint.y, o.z + wreckPoint.z, radius * o.s, 'wreck');
        }
        if (type === 'dakota_wing') {
          const frame = new THREE.Object3D();
          frame.position.set(o.x, y, o.z);
          frame.rotation.copy(wreckAngles);
          frame.updateMatrixWorld(true);
          for (const [cx, cy, cz, hx, hy, hz] of DAKOTA_WING_BOXES) {
            addBox(frame, cx * o.s, cy * o.s, cz * o.s, hx * o.s, hy * o.s, hz * o.s, 'wreck');
          }
        }
        return;
      }
      const sph = STRUCT_SPHERES[type];
      if (sph) {
        const c = Math.cos(o.r), sn = Math.sin(o.r), W = (lx, lz) => [o.x + (lx * c + lz * sn) * o.s, o.z + (-lx * sn + lz * c) * o.s];
        // Taban: yapının altındaki en alçak zemin (eğimde havada kalmasın)
        const foot = type === 'pier' ? PIER_LEGS : sph.filter((t) => t[1] < 1.2).map((t) => [t[0], t[2]]);
        let y = heightAt(o.x, o.z);
        for (const [lx, lz] of foot) { const [wx, wz] = W(lx, lz); y = Math.min(y, heightAt(wx, wz)); }
        y -= 0.1 * o.s;
        const base = { x: o.x, z: o.z, s: o.s, ry: o.r, rx: 0, rz: 0, q, oi };
        if (type === 'pier') {
          // Kazıklar zeminden su yüzünün 1 m üstüne uzanır; üstte iskele tabliyesi
          placements.pier.push({ ...base, y, sy: Math.max(1, 1.0 - y) });
          placements.pierdeck.push({ ...base, y: 1.0, oi });
          for (const [lx, lz] of PIER_LEGS) { const [wx, wz] = W(lx, lz); for (let yy = y + 0.5; yy < 0.5; yy += 1.2) addSphere(wx, yy, wz, 0.38 * o.s, 'rock'); }
          return;
        }
        placements[type].push({ ...base, y });
        for (const [lx, ly, lz, rr] of sph) { const [wx, wz] = W(lx, lz); addSphere(wx, y + ly * o.s, wz, rr * o.s, type === 'wreck' || type === 'platform' ? 'coral' : 'rock'); }
        if (type === 'mooring') {
          const top = y + 0.86 * o.s;
          if (top < -0.5) { placements.mrope.push({ x: o.x, y: top, z: o.z, s: 1, sy: -top, ry: 0, rx: 0, rz: 0, q, oi }); placements.mbuoy.push({ x: o.x, y: 0.05, z: o.z, s: 1, ry: 0, rx: 0, rz: 0, q, oi }); }
        }
        return;
      }
      const y = heightAt(o.x, o.z) - 0.05 * o.s;
      const rx = type === 'amphora' ? 1.35 + (r() - 0.5) * 0.3 : (r() - 0.5) * 0.15;
      placements[type].push({ x: o.x, y, z: o.z, s: o.s, ry: o.r, rx, rz: (r() - 0.5) * 0.15, q, oi });
      const cc = COLLIDE[type];
      if (cc) addSphere(o.x, y + cc[1] * o.s, o.z, cc[0] * o.s, STONE.has(type) ? 'rock' : 'coral');
    });
  };
  const fillCustom = () => {
    fillObjects();
    // Çayır: yoğunluk katmanına göre 0.8 m aralıklı jitter'lı öbekler (en fazla ~45 bin)
    const mh = map.size / 2, gstep = 0.55;
    let est = 0;
    for (let k = 0; k < map.seagrass.length; k++) est += map.seagrass[k];
    const area = est * (map.size / (map.res - 1)) ** 2;
    const keep = Math.min(1, 42000 / Math.max(1, area / (gstep * gstep)));
    const nG = Math.ceil(map.size / gstep);
    for (let gj = 0; gj < nG; gj++) for (let gi = 0; gi < nG; gi++) {
      const x = -mh + gi * gstep, z = -mh + gj * gstep;
      const grnd = mulberry32(hq(gi, gj, map.seed + 77));   // hücre başına sabit: başka yer boyansa da öbek yerinde kalır
      const jx = x + (grnd() - 0.5) * gstep, jz = z + (grnd() - 0.5) * gstep, keepR = grnd();
      const d = layerAt(map, 'seagrass', jx, jz);
      if (d < 0.08 || keepR > d * keep) continue;
      const nn = nz.fbm(jx * 0.3, jz * 0.3, 2);
      placements.grass.push({ x: jx, y: heightAt(jx, jz) - 0.03, z: jz, s: (0.65 + grnd() * 0.6) * (0.8 + d * 0.4) * (1 + nn * 0.3), ry: grnd() * 6.28, rx: (grnd() - 0.5) * 0.2, rz: (grnd() - 0.5) * 0.2, q: (grnd() * 4294967296) >>> 0 });
    }
  };
  if (map) fillCustom();
  else if (siteKey === 'reef') {
    const reefPick = (h) => weighted([['branching', h > -12 ? 4 : 1.5], ['table', h > -10 ? 1.5 : 0.4], ['brain', 2], ['soft', 2.5], ['fan', h < -10 ? 2 : 0.3], ['sponge', h < -12 ? 1 : 0.1], ['rock', 0.8]]);
    scatter(3800, reefPick, (x, z, h, r) => r > 0.45, 0, 6, 70);
    scatter(900, reefPick, (x, z, h, r) => r > 0.45, 0, 6, 150, 0.3);
    scatter(140, () => (rnd() < 0.6 ? 'rock' : 'brain'), (x, z, h, r) => r < 0.3, 0, 30, 90, 0);
  } else if (siteKey === 'wall') {
    const wallPick = () => weighted([['branching', 3], ['table', 1.5], ['brain', 2], ['soft', 2], ['rock', 1]]);
    scatter(2400, wallPick, (x, z, h) => h > -12, 0, -10, 65);
    scatter(500, wallPick, (x, z, h) => h > -12, 0, -10, 150, 0.3);
    // Dikey duvar yüzü: yükseklik alanı bu dikliği çözemez, ayrı bir "perde" mesh'i oyulur
    const faceZ = (x, y) => {
      let lo = -15, hi = 25;
      for (let k = 0; k < 22; k++) { const m = (lo + hi) / 2; if (heightAt(x, m) < y) hi = m; else lo = m; }
      return hi;
    };
    const disp = (x, y) => nz.fbm(x * 0.11 + 7, y * 0.13, 4) * 2.0 + nz.noise(x * 0.7, y * 0.5) * 0.35 + (nz.ridge(x * 0.3, y * 0.04, 2) - 0.6) * 0.9 + 0.9;
    wallZ = (x, y) => faceZ(x, y) + disp(x, y);
    const X0 = -120, X1 = 120, Y0 = -8.5, Y1 = -120;
    const cols = X1 - X0 + 1, rows = Math.round(Y0 - Y1) + 1;
    const wp = new Float32Array(cols * rows * 3), wc = new Float32Array(cols * rows * 3);
    for (let j = 0; j < rows; j++) for (let i = 0; i < cols; i++) {
      const x = X0 + i, y = Y0 - j * ((Y0 - Y1) / (rows - 1));
      const dd = disp(x, y) - 0.9;
      const k = (j * cols + i) * 3;
      wp[k] = x + nz.noise(x * 0.5, y * 0.5 + 9) * 0.4; wp[k + 1] = y + nz.noise(x * 0.4 + 3, y * 0.4) * 0.4; wp[k + 2] = faceZ(x, y) + dd + 0.9;
      const n1 = nz.fbm(x * 0.2 + 3, y * 0.2, 3), n2 = nz.noise(x * 0.9, y * 0.9);
      let c = [0.5, 0.47, 0.44];
      const pick = n2 > 0.15 ? [0.95, 0.55, 0.3] : n2 < -0.2 ? [0.62, 0.4, 0.72] : [0.85, 0.6, 0.6];
      const t = smoothstep(-0.05, 0.3, n1);
      c = c.map((v, q) => lerp(v, pick[q], t * 0.8));
      const crev = smoothstep(-1.4, 0.5, dd) * 0.75 + 0.25;
      wc[k] = c[0] * crev; wc[k + 1] = c[1] * crev; wc[k + 2] = c[2] * crev;
    }
    const idx = [];
    for (let j = 0; j < rows - 1; j++) for (let i = 0; i < cols - 1; i++) {
      const a = j * cols + i, b = a + 1, c = a + cols, d = c + 1;
      idx.push(a, c, b, b, c, d);
    }
    const wg = new THREE.BufferGeometry();
    wg.setAttribute('position', new THREE.BufferAttribute(wp, 3));
    wg.setAttribute('color', new THREE.BufferAttribute(wc, 3));
    wg.setAttribute('gCol2', new THREE.BufferAttribute(wc.slice(), 3));
    wg.setAttribute('gRock', new THREE.BufferAttribute(new Float32Array(cols * rows).fill(1), 1));
    wg.setIndex(idx);
    wg.computeVertexNormals();
    const wallMesh = new THREE.Mesh(wg, terrainMat);
    wallMesh.castShadow = wallMesh.receiveShadow = true;
    group.add(wallMesh);

    // Duvar yüzeyine tutunan yelpaze, sünger ve yumuşak mercanlar
    for (let k = 0; k < 1100; k++) {
      const x = (rnd() - 0.5) * (k < 800 ? 120 : 230);
      const y = -9.5 - Math.pow(rnd(), 1.3) * 50;
      const z = wallZ(x, y);
      const type = rnd() < 0.5 ? 'fan' : rnd() < 0.55 ? 'sponge' : 'soft';
      const s = 0.5 + rnd() * 1.3;
      const rx = type === 'fan' ? 0.15 + rnd() * 0.3 : type === 'sponge' ? 0.9 + rnd() * 0.4 : 1.1;
      placements[type].push({ x, y, z: z - 0.1, s, ry: type === 'fan' ? (rnd() - 0.5) * 0.5 : rnd() * 6.28, rx, rz: (rnd() - 0.5) * 0.3 });
      addSphere(x, y + 0.2 * s, z + 0.3 * s, 0.4 * s, 'coral');
    }
  } else {
    scatter(260, () => weighted([['rock', 3], ['soft', 1], ['sponge', 1]]), (x, z, h, r) => r > 0.25 && Math.hypot(x, z) > 14, 0, 0, 90, 0.3);
  }

  // --- Batık ---
  let wreckObj = null, buoyPos = null, lineBottom = null;
  if (siteKey === 'wreck') {
    wreckObj = buildWreck(rnd, nz);
    wreckObj.position.set(0, -32.2, 0);
    wreckObj.rotation.set(0.12, -0.35, 0.02, 'YXZ');
    wreckObj.updateMatrixWorld(true);
    group.add(wreckObj);
    for (const b of wreckObj.userData.colliders) addBox(wreckObj, ...b);
    // Güvertede büyüme
    for (const p of wreckObj.userData.growth) {
      const wp = p.v.clone().applyMatrix4(wreckObj.matrixWorld);
      const type = rnd() < 0.45 ? 'soft' : rnd() < 0.5 ? 'fan' : 'sponge';
      placements[type].push({ x: wp.x, y: wp.y, z: wp.z, s: 0.4 + rnd() * 0.8, ry: rnd() * 6.28, rx: p.rx ?? 0.12, rz: p.rz ?? 0 });
    }
    const bow = new THREE.Vector3(27, 8.4, 0).applyMatrix4(wreckObj.matrixWorld);
    lineBottom = bow;
    buoyPos = new THREE.Vector3(bow.x + 3, 0, bow.z + 4);
  }

  // Instanced mercanları oluştur
  const tmpM = new THREE.Matrix4(), tq = new THREE.Quaternion(), te = new THREE.Euler(), tv = new THREE.Vector3(), ts = new THREE.Vector3();
  const tcol = new THREE.Color();
  let instMeshes = [];
  const buildInstances = () => {
  for (const im of instMeshes) { group.remove(im); im.dispose(); }
  instMeshes = [];
  for (const [type, list] of Object.entries(placements)) {
    if (!list.length) continue;
    const m = MATS[type] || coralMat;
    const variants = Array.isArray(geos[type]) ? geos[type] : [geos[type]];
    variants.forEach((geo, vi) => {
      for (const p of list) if (p.q === undefined) p.q = (rnd() * 4294967296) >>> 0;
      const sub = variants.length > 1 ? list.filter((p) => p.q % variants.length === vi) : list;
      if (!sub.length) return;
      const im = new THREE.InstancedMesh(geo, m, sub.length);
      sub.forEach((p, i) => {
        const pr = mulberry32(p.q ^ 0x5bd1e995);
        te.set(p.rx, p.ry, p.rz, p.rotationOrder ?? 'YXZ');
        tq.setFromEuler(te);
        const yk = STONE.has(type) ? 0.8 + pr() * 0.45 : 1;
        tmpM.compose(tv.set(p.x, p.y, p.z), tq, ts.set(p.s, p.sy ?? p.s * yk, p.s));
        im.setMatrixAt(i, tmpM);
        const pal = ROCKY.has(type) && ROCK_PAL ? ROCK_PAL : PALETTES[type] || [[1, 1, 1]];
        const c = pal[Math.floor(pr() * pal.length)];
        const v = 0.85 + pr() * 0.3;
        im.setColorAt(i, tcol.setRGB(c[0] * v, c[1] * v, c[2] * v));
      });
      im.userData.oi = sub.map((p) => p.oi ?? -1);   // örnek → harita nesnesi indeksi (editörde seçim için)
      im.userData.layer = type === 'grass' ? 'grass' : 'objects';   // editörde katman görünürlüğü
      im.castShadow = !NO_SHADOW.has(type);
      im.receiveShadow = true;
      group.add(im);
      instMeshes.push(im);
    });
  }
  };
  buildInstances();

  // Posidonia halısı: çayırlı hücrelerden zemin kopyası; 16 katman, yoğunluk katmanı yaprak sıklığını belirler
  const SHELLS = 16;
  const shellGrassMat = patchMaterial(new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.85 }), { shell: { height: 0.55, density: 22 } });
  let shellMesh = null;
  const buildShells = () => {
    if (shellMesh) { group.remove(shellMesh); shellMesh.geometry.dispose(); shellMesh.dispose(); shellMesh = null; }
    if (!map) return;
    const tnn = tg.attributes.normal, remap = new Int32Array(N * N).fill(-1);
    const pos = [], nor = [], gr = [], idx = [];
    const vid = (k) => {
      if (remap[k] < 0) { remap[k] = gr.length; pos.push(tp.getX(k), tp.getY(k), tp.getZ(k)); nor.push(tnn.getX(k), tnn.getY(k), tnn.getZ(k)); gr.push(GR[k]); }
      return remap[k];
    };
    for (let j = 0; j < N - 1; j++) for (let i = 0; i < N - 1; i++) {
      const a = j * N + i, b = a + 1, c = a + N, d = c + 1;
      if (Math.max(GR[a], GR[b], GR[c], GR[d]) < 0.04) continue;
      idx.push(vid(a), vid(c), vid(b), vid(b), vid(c), vid(d));
    }
    if (!idx.length) return;
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
    g.setAttribute('shGr', new THREE.Float32BufferAttribute(gr, 1));
    g.setAttribute('shLayer', new THREE.InstancedBufferAttribute(Float32Array.from({ length: SHELLS }, (_, k) => (k + 1) / SHELLS), 1));
    g.setIndex(idx);
    g.computeBoundingSphere();
    g.boundingSphere.radius += 1;
    shellMesh = new THREE.InstancedMesh(g, shellGrassMat, SHELLS);
    shellMesh.userData.layer = 'grass';
    shellMesh.receiveShadow = true;
    group.add(shellMesh);
  };
  buildShells();

  // --- Tekne, şamandıra, halat ---
  let boatPos, boatYaw;
  if (map) { boatPos = new THREE.Vector3(map.boat.x, 0, map.boat.z); boatYaw = map.boat.yaw; }
  else if (siteKey === 'reef') { boatPos = new THREE.Vector3(0, 0, 4); boatYaw = 0.4; }
  else if (siteKey === 'wall') { boatPos = new THREE.Vector3(4, 0, -12); boatYaw = -0.2; }
  else { boatPos = new THREE.Vector3(buoyPos.x + 9, 0, buoyPos.z + 9); boatYaw = 2.2; }
  // Kıyı girişli haritada tekne yok: haritanın çok dışına alınır ve gizlenir (uzaktaki tekne girişe göre aranır)
  const shoreEntry = map?.entry ? new THREE.Vector3(map.entry.x, 0, map.entry.z) : null;
  if (shoreEntry) boatPos.set(map.size * 4, 0, map.size * 4);
  const boat = buildBoat();
  boat.position.copy(boatPos);
  boat.rotation.y = boatYaw;
  boat.visible = !shoreEntry;
  group.add(boat);
  addBox(boat, 0, 0.1, 0, 7.4, 0.9, 2.35, 'boat');
  // Uzakta demirli ikinci tekne (atmosfer için; çarpışma yok)
  const farBoat = buildBoat('far');
  let farPos = boatPos.clone().add(new THREE.Vector3(-58 * Math.cos(boatYaw) - 30, 0, -46 + 20 * Math.sin(boatYaw)));
  if (map) {
    // Özel haritada derin suda (≥ 6 m) uygun bir demir yeri ara; bulunamazsa gizle
    let best = null;
    for (let k = 0; k < 48 && !best; k++) {
      const a = k * 2.4, d = 70 + (k % 4) * 15;
      const c0 = shoreEntry || boatPos, x = c0.x + Math.cos(a) * d, z = c0.z + Math.sin(a) * d;
      if (heightAt(x, z) < -6 && heightAt(x + 6, z) < -4 && heightAt(x - 6, z) < -4) best = new THREE.Vector3(x, 0, z);
    }
    if (best) farPos = best; else farBoat.visible = false;
    if (!hasFarBoat(map)) farBoat.visible = false;
  }
  const farYaw = boatYaw + 1.1;
  farBoat.scale.setScalar(0.85);
  group.add(farBoat);

  const rope = new THREE.MeshStandardMaterial({ color: 0xd8d0b0, roughness: 0.9 });
  patchMaterial(rope);
  let buoy = null, lineTop = null, anchorMesh = null;
  const placeAnchor = () => {
    const bow = new THREE.Vector3(7, 0.6, 0).applyAxisAngle(new THREE.Vector3(0, 1, 0), boatYaw).add(boatPos);
    const dir = new THREE.Vector3(Math.cos(boatYaw + 0.3), 0, -Math.sin(boatYaw + 0.3));
    const ax = bow.x + dir.x * 16, az = bow.z + dir.z * 16;
    lineBottom = new THREE.Vector3(ax, heightAt(ax, az) + 0.3, az);
    anchorMesh.position.copy(lineBottom);
  };
  if (siteKey === 'wreck') {
    lineTop = buoyPos.clone();
    buoy = new THREE.Mesh(new THREE.SphereGeometry(0.4, 16, 12), patchMaterial(new THREE.MeshStandardMaterial({ color: 0xff6a10, roughness: 0.5 })));
    group.add(buoy);
  } else {
    // Tekne çapa halatı
    anchorMesh = new THREE.Mesh(new THREE.TorusGeometry(0.3, 0.06, 6, 12, Math.PI), patchMaterial(new THREE.MeshStandardMaterial({ color: 0x555555, metalness: 0.6, roughness: 0.5 })));
    anchorMesh.rotation.x = Math.PI;
    group.add(anchorMesh);
    placeAnchor();
  }
  const lineMesh = new THREE.Mesh(branch(new THREE.Vector3(0, 0, 0), new THREE.Vector3(0, 1, 0), 0.014, 0.014, 5), rope);
  group.add(lineMesh);
  if (shoreEntry) { lineMesh.visible = false; if (anchorMesh) anchorMesh.visible = false; }
  const updateLine = (top) => {
    const g = branch(lineBottom, top, 0.014, 0.014, 5);
    lineMesh.geometry.dispose();
    lineMesh.geometry = g;
  };

  // --- Uzak adalar ---
  const islandMat = new THREE.MeshStandardMaterial({ color: 0x6b7a5a, roughness: 1, flatShading: true });
  const isl = [[1300, 0.4, 180], [1600, 1.1, 120], [1500, 2.6, 240], [1800, 4.4, 90], [1250, 5.3, 140]];
  for (const [d, a, h] of isl) {
    const g = new THREE.ConeGeometry(h * 2.6, h, 24, 4);
    const p = g.attributes.position;
    for (let i = 0; i < p.count; i++) {
      const y = p.getY(i);
      if (y > -h / 2 + 1) p.setX(i, p.getX(i) * (0.9 + 0.2 * Math.sin(i * 1.7))), p.setY(i, y * (0.85 + 0.25 * Math.sin(i * 2.3)));
    }
    g.computeVertexNormals();
    const m = new THREE.Mesh(g, islandMat);
    m.position.set(Math.cos(a) * d, h / 2 - 8, Math.sin(a) * d);
    group.add(m);
  }

  // --- Çarpışma sorgusu ---
  const _v = new THREE.Vector3(), _c = new THREE.Vector3(), _n = new THREE.Vector3();
  const collide = (p, r) => {
    const out = [];
    const h = heightAt(p.x, p.z);
    if (p.y - r < h + 2.5) {
      const e = 0.35;
      const gx = (heightAt(p.x + e, p.z) - heightAt(p.x - e, p.z)) / (2 * e);
      const gz = (heightAt(p.x, p.z + e) - heightAt(p.x, p.z - e)) / (2 * e);
      const inv = 1 / Math.hypot(gx, 1, gz);
      const n = { x: -gx * inv, y: inv, z: -gz * inv };
      const dist = (p.y - h) * n.y;
      if (dist < r) out.push({ n, pen: Math.min(r - dist, 0.5), kind: rockAt(p.x, p.z) > 0.5 ? 'rock' : 'sand' });
    }
    // Duvar yüzü (perde) çarpışması
    if (wallZ && p.y < -8.6 && p.y > -119) {
      const wz = wallZ(p.x, p.y);
      if (p.z - r < wz && p.z > wz - 3) {
        const e = 0.3;
        const gx = (wallZ(p.x + e, p.y) - wallZ(p.x - e, p.y)) / (2 * e);
        const gy = (wallZ(p.x, p.y + e) - wallZ(p.x, p.y - e)) / (2 * e);
        const l = Math.hypot(gx, gy, 1);
        const n = { x: -gx / l, y: -gy / l, z: 1 / l };
        out.push({ n, pen: Math.min(0.5, (wz - (p.z - r)) * n.z), kind: 'rock' });
      }
    }
    const cx = Math.floor(p.x / CELL), cz = Math.floor(p.z / CELL);
    for (let i = -1; i <= 1; i++) for (let j = -1; j <= 1; j++) {
      const list = spheres.get((cx + i) + ',' + (cz + j));
      if (!list) continue;
      for (const s of list) {
        const dx = p.x - s.x, dy = p.y - s.y, dz = p.z - s.z;
        const d = Math.hypot(dx, dy, dz), rr = r + s.r;
        if (d < rr && d > 1e-4) out.push({ n: { x: dx / d, y: dy / d, z: dz / d }, pen: rr - d, kind: s.kind });
      }
    }
    for (const b of boxes) {
      b.inv.copy(b.obj.matrixWorld).invert();
      _v.set(p.x, p.y, p.z).applyMatrix4(b.inv).sub(b.c);
      if (Math.abs(_v.x) > b.h.x + r || Math.abs(_v.y) > b.h.y + r || Math.abs(_v.z) > b.h.z + r) continue;
      _c.set(clamp(_v.x, -b.h.x, b.h.x), clamp(_v.y, -b.h.y, b.h.y), clamp(_v.z, -b.h.z, b.h.z));
      _n.subVectors(_v, _c);
      let d = _n.length(), pen;
      if (d < 1e-5) {
        const ox = b.h.x - Math.abs(_v.x), oy = b.h.y - Math.abs(_v.y), oz = b.h.z - Math.abs(_v.z);
        if (ox < oy && ox < oz) _n.set(Math.sign(_v.x), 0, 0), pen = ox + r;
        else if (oy < oz) _n.set(0, Math.sign(_v.y), 0), pen = oy + r;
        else _n.set(0, 0, Math.sign(_v.z)), pen = oz + r;
      } else { if (d >= r) continue; _n.divideScalar(d); pen = r - d; }
      _n.transformDirection(b.obj.matrixWorld);
      out.push({ n: { x: _n.x, y: _n.y, z: _n.z }, pen: Math.min(pen, 0.5), kind: b.kind });
    }
    return out;
  };

  // --- Güncelleme: tekne ve şamandıra dalgada ---
  const update = (t, waveScale) => {
    const fwd = new THREE.Vector3(Math.cos(boatYaw), 0, -Math.sin(boatYaw));
    const hb = waveHeight(boatPos.x + fwd.x * 6, boatPos.z + fwd.z * 6, t, waveScale);
    const hs = waveHeight(boatPos.x - fwd.x * 6, boatPos.z - fwd.z * 6, t, waveScale);
    const side = new THREE.Vector3(-fwd.z, 0, fwd.x);
    const hl = waveHeight(boatPos.x + side.x * 2, boatPos.z + side.z * 2, t, waveScale);
    const hr = waveHeight(boatPos.x - side.x * 2, boatPos.z - side.z * 2, t, waveScale);
    boat.position.set(boatPos.x, (hb + hs + hl + hr) * 0.25 * 0.8 - 0.08, boatPos.z);
    boat.rotation.set(0, 0, 0);
    boat.rotateY(boatYaw);
    boat.userData.pitch = Math.atan2(hb - hs, 12) * 0.7;
    boat.userData.roll = -Math.atan2(hl - hr, 4) * 0.6;
    boat.rotateZ(boat.userData.pitch);
    boat.rotateX(boat.userData.roll);
    boat.updateMatrixWorld(true);
    {
      const fx = Math.cos(farYaw), fz = -Math.sin(farYaw);
      const a = waveHeight(farPos.x + fx * 5, farPos.z + fz * 5, t, waveScale), b = waveHeight(farPos.x - fx * 5, farPos.z - fz * 5, t, waveScale);
      const l = waveHeight(farPos.x - fz * 1.8, farPos.z + fx * 1.8, t, waveScale), r = waveHeight(farPos.x + fz * 1.8, farPos.z - fx * 1.8, t, waveScale);
      farBoat.position.set(farPos.x, (a + b + l + r) * 0.2, farPos.z);
      farBoat.rotation.set(0, 0, 0);
      farBoat.rotateY(farYaw);
      farBoat.rotateZ(Math.atan2(a - b, 10) * 0.7);
      farBoat.rotateX(-Math.atan2(l - r, 3.6) * 0.6);
    }
    if (buoy) {
      buoy.position.set(buoyPos.x, waveHeight(buoyPos.x, buoyPos.z, t, waveScale) + 0.1, buoyPos.z);
      updateLine(buoy.position.clone().add(new THREE.Vector3(0, -0.3, 0)));
    } else {
      updateLine(new THREE.Vector3(7.2, 0.5, 0).applyMatrix4(boat.matrixWorld));
    }
  };

  const sandyAt = (x, z) => rockAt(x, z) < 0.5;

  // --- Editör için canlı güncelleme (yalnız özel haritalar) ---
  const tn = tg.attributes.normal;
  const edit = map ? {
    terrain, terrainMat,
    /** Harita ızgarası kutusu [i0,j0,i1,j1] değişti: arazi köşelerini, renkleri ve normalleri yenile */
    refreshTerrain(bb) {
      const mc = map.size / (map.res - 1), mh = map.size / 2;
      const x0 = bb[0] <= 0 ? -half : -mh + bb[0] * mc - 3;
      const x1 = bb[2] >= map.res - 1 ? half : -mh + bb[2] * mc + 3;
      const z0 = bb[1] <= 0 ? -half : -mh + bb[1] * mc - 3;
      const z1 = bb[3] >= map.res - 1 ? half : -mh + bb[3] * mc + 3;
      const i0 = clamp(Math.floor((x0 + half) / cell), 0, N - 1), i1 = clamp(Math.ceil((x1 + half) / cell), 0, N - 1);
      const j0 = clamp(Math.floor((z0 + half) / cell), 0, N - 1), j1 = clamp(Math.ceil((z1 + half) / cell), 0, N - 1);
      fillField(i0, j0, i1, j1);
      smoothContours(i0, j0, i1, j1);
      paintTerrain(i0, j0, i1, j1);
      for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) {
        const hx = H[j * N + Math.min(N - 1, i + 1)] - H[j * N + Math.max(0, i - 1)];
        const hz = H[Math.min(N - 1, j + 1) * N + i] - H[Math.max(0, j - 1) * N + i];
        const nx = -hx / (2 * cell), nzv = -hz / (2 * cell), l = Math.hypot(nx, 1, nzv);
        tn.setXYZ(j * N + i, nx / l, 1 / l, nzv / l);
      }
      tp.needsUpdate = true; tn.needsUpdate = true; tg.attributes.color.needsUpdate = true; tg.attributes.gCol2.needsUpdate = true; tg.attributes.gRock.needsUpdate = true; tg.attributes.aContourD.needsUpdate = true;
      tg.computeBoundingSphere();
    },
    /** Nesneleri ve çayırı haritadan yeniden kur (çarpışmalar dahil) */
    refreshObjects(light = false) {
      spheres.clear();
      boxes.length = 0;
      const grass = placements.grass;
      placements = newPlacements();
      if (light) {   // sürükleme sırasında: çayıra dokunma, yalnız nesneleri yeniden kur
        fillObjects();
        placements.grass = grass;
        buildInstances();
        return;
      }
      fillCustom();
      buildInstances();
      buildShells();
    },
    /** Editörde tıklanabilir nesne örnekleri (userData.oi: örnek → map.objects indeksi) */
    objectMeshes() { return instMeshes.filter((m) => m.userData.oi?.some((v) => v >= 0)); },
    setBoat(x, z, yaw) {
      boatPos.set(x, 0, z); boatYaw = yaw;
      boat.position.x = x; boat.position.z = z;
      boat.rotation.y = yaw;
      boat.updateMatrixWorld(true);
      placeAnchor();
      if (anchorMesh) anchorMesh.visible = boat.visible;
      lineMesh.visible = boat.visible;
    },
    setBoatVisible(v) {
      boat.visible = v;
      if (anchorMesh) anchorMesh.visible = v;
      lineMesh.visible = v;
    },
  } : null;

  return {
    group, heightAt, rockAt, collide, update, sandyAt, boat, boatPos, get boatYaw() { return boatYaw; },
    get lineBottom() { return lineBottom; }, buoyPos, wreck: wreckObj, edit, size: SIZE, map,
    // Tekne kıçındaki dalış platformu (dünya uzayı) ve bakış yönü
    deckPose() {
      const p = new THREE.Vector3(-7.6, 0.55, 0).applyMatrix4(boat.matrixWorld);
      return { pos: p, yaw: boatYaw + Math.PI / 2 };
    },
    dispose() {
      scene.remove(group);
      group.traverse((o) => { if (o.geometry) o.geometry.dispose(); });
    },
  };
}

// ---------------------------------------------------------------------------
function buildWreck(rnd, nz) {
  const g = new THREE.Group();
  const L = 31, W = 5.2, Hh = 8.4;
  const shape = new THREE.Shape();
  shape.moveTo(-L, -W * 0.85);
  shape.quadraticCurveTo(-L - 1.2, 0, -L, W * 0.85);
  shape.lineTo(16, W);
  shape.quadraticCurveTo(26, W * 0.85, L, 0);
  shape.quadraticCurveTo(26, -W * 0.85, 16, -W);
  shape.lineTo(-L, -W * 0.85);
  const hullG = new THREE.ExtrudeGeometry(shape, { depth: Hh, bevelEnabled: false, curveSegments: 10 });
  hullG.rotateX(-Math.PI / 2);
  // ExtrudeGeometry: z=0..Hh → döndürünce y=0..Hh
  const hp = hullG.attributes.position;
  const col = new Float32Array(hp.count * 3);
  for (let i = 0; i < hp.count; i++) {
    const x = hp.getX(i), y = hp.getY(i), z = hp.getZ(i);
    const n = nz.fbm(x * 0.2 + z * 0.1, y * 0.25, 3);
    const rust = [0.42, 0.24, 0.15], growth = [0.36, 0.4, 0.3], pink = [0.55, 0.36, 0.38];
    const t = smoothstep(-0.2, 0.3, n);
    const c = rust.map((v, k) => lerp(v, n > 0.15 ? pink[k] : growth[k], t * 0.8));
    const v = 0.8 + 0.25 * nz.noise(x * 1.3, y * 1.7 + z);
    col[i * 3] = c[0] * v; col[i * 3 + 1] = c[1] * v; col[i * 3 + 2] = c[2] * v;
  }
  hullG.setAttribute('color', new THREE.BufferAttribute(col, 3));
  hullG.computeVertexNormals();
  const metal = patchMaterial(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.9, metalness: 0.1 }), { detail: true });
  const hull = new THREE.Mesh(hullG, metal);
  hull.castShadow = hull.receiveShadow = true;
  g.add(hull);

  const plain = (c) => patchMaterial(new THREE.MeshStandardMaterial({ color: c, roughness: 0.9, metalness: 0.1 }), { detail: true });
  const rustM = plain(0x6a4a3a), darkM = new THREE.MeshStandardMaterial({ color: 0x050505, roughness: 1 });
  patchMaterial(darkM);
  const box = (w, h, d, x, y, z, m, ry = 0) => {
    const b = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), m);
    b.position.set(x, y, z); b.rotation.y = ry;
    b.castShadow = b.receiveShadow = true;
    g.add(b);
    return b;
  };
  // Ambar kapakları (açık, karanlık ambarlar)
  for (const hx of [-6, 3, 12]) {
    box(6.2, 0.7, 4.4, hx, Hh + 0.35, 0, rustM);
    box(5.4, 0.1, 3.6, hx, Hh + 0.71, 0, darkM);
  }
  // Köprü üstü yapısı
  box(9, 4.6, 8.4, -23, Hh + 2.3, 0, rustM);
  box(6, 2.6, 7, -24, Hh + 5.9, 0, rustM);
  for (let i = -3; i <= 3; i++) box(0.7, 0.8, 0.1, -21.0 + 0, Hh + 6.2, i * 0.95, darkM, Math.PI / 2);
  for (let i = -3; i <= 3; i++) box(0.9, 0.7, 0.05, -18.45, Hh + 3.2, i * 1.1, darkM);
  // Baca
  const funnel = new THREE.Mesh(new THREE.CylinderGeometry(1.0, 1.25, 4.5, 14), rustM);
  funnel.position.set(-27.5, Hh + 6.8, 0); funnel.rotation.z = 0.12; funnel.castShadow = true;
  g.add(funnel);
  // Direkler
  const mast = (x, h) => {
    const m = new THREE.Mesh(new THREE.CylinderGeometry(0.22, 0.3, h, 10), rustM);
    m.position.set(x, Hh + h / 2, 0); m.castShadow = true; g.add(m);
    const boom = new THREE.Mesh(new THREE.CylinderGeometry(0.12, 0.14, 7, 8), rustM);
    boom.position.set(x, Hh + h * 0.7, 0); boom.rotation.x = Math.PI / 2; g.add(boom);
  };
  mast(8, 12); mast(-12, 9);
  // Küpeşte direkleri
  const postG = new THREE.CylinderGeometry(0.04, 0.04, 1.0, 5);
  const postParts = [];
  for (let x = -29; x < 24; x += 1.6) for (const s of [-1, 1]) {
    const w = x > 16 ? W * (1 - (x - 16) / 15) : W;
    postParts.push({ geo: postG, matrix: mat(x, Hh + 0.5, s * (w - 0.15)) });
  }
  const railG = merge(postParts);
  const rails = new THREE.Mesh(railG, rustM);
  g.add(rails);

  // Çarpışma kutuları (yerel): [cx, cy, cz, hx, hy, hz, kind]
  g.userData.colliders = [
    [-7.5, Hh / 2, 0, 23.5, Hh / 2, W * 0.9, 'wreck'],
    [19.5, Hh / 2, 0, 3.5, Hh / 2, W * 0.75, 'wreck'],
    [25.5, Hh / 2, 0, 2.5, Hh / 2, W * 0.45, 'wreck'],
    [29.3, Hh / 2, 0, 1.3, Hh / 2, W * 0.15, 'wreck'],
    [-23, Hh + 2.3, 0, 4.5, 2.3, 4.2, 'wreck'],
    [-24, Hh + 5.9, 0, 3, 1.3, 3.5, 'wreck'],
    [-27.5, Hh + 6.8, 0, 1.1, 2.25, 1.1, 'wreck'],
    [8, Hh + 6, 0, 0.3, 6, 0.3, 'wreck'],
    [-12, Hh + 4.5, 0, 0.3, 4.5, 0.3, 'wreck'],
  ];
  // Güverte ve gövde yanlarında büyüme noktaları
  const growth = [];
  for (let k = 0; k < 320; k++) {
    const x = -29 + rnd() * 50;
    if (rnd() < 0.6) growth.push({ v: new THREE.Vector3(x, Hh + 0.02, (rnd() - 0.5) * W * 1.6) });
    else { const s = rnd() < 0.5 ? -1 : 1; growth.push({ v: new THREE.Vector3(x, 1 + rnd() * (Hh - 2), s * (W * (x > 16 ? 0.6 : 0.95))), rx: s * 1.3, rz: 0 }); }
  }
  g.userData.growth = growth;
  return g;
}

// ---------------------------------------------------------------------------
// Dalış teknesi (~15 m): loft edilmiş V gövde, çizgili boya, köprü üstü, gölgelik, raylar.
// Parçalar malzemeye göre birleştirilir (tekne başına ~7 çizim çağrısı).
const HULL_X0 = -7.4, HULL_X1 = 7.8, WL = 0.02;
function hullSection(t) {
  const B = t < 0.5 ? 2.2 + 0.2 * t : 2.3 * Math.sqrt(Math.max(0, 1 - Math.pow((t - 0.5) / 0.5, 1.8)));
  const S = 1.15 + 0.5 * Math.pow(t, 2.2);
  const K = t < 0.62 ? -0.95 : -0.95 + Math.pow((t - 0.62) / 0.38, 1.7) * 1.55;
  const h = B / 2.3;
  const yC = K + 0.4 * h;
  const yW = Math.min(Math.max(yC + 0.05, WL), S - 0.05);
  const pts = [[0, K], [0.45 * B, K + 0.16 * h], [0.82 * B, K + 0.36 * h], [0.9 * B, yC], [0.97 * B, yW], [1.0 * B, (yW + S) / 2], [1.03 * B, S]];
  return { B, S, K, pts, x: HULL_X0 + t * (HULL_X1 - HULL_X0) };
}
// Boya şeridi dokusu: v<0.5 su altı (zehirli boya), v=0.5 su çizgisi, üstte beyaz + renkli şerit
function hullV(y, K, S) {
  if (y <= WL) return WL - K > 0.05 ? 0.5 * (y - K) / (WL - K) : 0.5;
  return 0.5 + 0.5 * (y - WL) / Math.max(0.05, S - WL);
}
function stripeTexture(c) {
  const cv = document.createElement('canvas'); cv.width = 4; cv.height = 1024;
  const g = cv.getContext('2d');
  const band = (v0, v1, col) => { g.fillStyle = col; g.fillRect(0, (1 - v1) * 1024, 4, (v1 - v0) * 1024 + 1); };
  band(0, 1, c.top); band(0, 0.5, c.bottom); band(0.5, 0.535, c.boot);
  band(0.79, 0.865, c.stripe); band(0.89, 0.902, c.stripe);
  const tex = new THREE.CanvasTexture(cv);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}
function hullGeometry() {
  const N = 60, C = 13, pos = [], uv = [], idx = [];
  const rows = [];
  for (let i = 0; i <= N; i++) {
    const t = i / N, sct = hullSection(t);
    rows.push(sct);
    for (let j = 0; j < C; j++) {
      const side = j < 6 ? -1 : 1, k = j < 6 ? 6 - j : j - 6;
      const [z, y] = sct.pts[k];
      pos.push(sct.x, y, side * z);
      uv.push(t, hullV(y, sct.K, sct.S));
    }
  }
  for (let i = 0; i < N; i++) for (let j = 0; j < C - 1; j++) {
    const a = i * C + j, b = a + 1, c = a + C, d = c + 1;
    idx.push(a, c, b, b, c, d);
  }
  // Kıç aynası
  const s0 = rows[0], base = pos.length / 3;
  pos.push(s0.x, (s0.K + s0.S) / 2, 0); uv.push(0, hullV((s0.K + s0.S) / 2, s0.K, s0.S));
  for (let j = 0; j < C; j++) {
    const side = j < 6 ? -1 : 1, k = j < 6 ? 6 - j : j - 6;
    const [z, y] = s0.pts[k];
    pos.push(s0.x, y, side * z); uv.push(0, hullV(y, s0.K, s0.S));
  }
  // üst kapanış (iki sheer noktası arası)
  for (let j = 0; j < C; j++) idx.push(base, base + 1 + ((j + 1) % C), base + 1 + j);
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.setIndex(idx);
  g.computeVertexNormals();
  return g;
}
// Güverte, iç küpeşte ve küpeşte kapağı
function deckGeometries() {
  const N = 48, out = [];
  const shape = new THREE.Shape();
  const sts = [];
  for (let i = 0; i <= N; i++) sts.push(hullSection((i / N) * 0.985));
  sts.forEach((sc, i) => (i ? shape.lineTo(sc.x, sc.B * 0.955) : shape.moveTo(sc.x, sc.B * 0.955)));
  for (let i = N; i >= 0; i--) shape.lineTo(sts[i].x, -sts[i].B * 0.955);
  const deck = new THREE.ShapeGeometry(shape, 1);
  deck.rotateX(-Math.PI / 2); deck.translate(0, 1.02, 0);
  out.push(deck);
  for (const side of [-1, 1]) {
    const pos = [], idx = [];
    sts.forEach((sc) => {
      const zi = side * sc.B * 0.955, zo = side * sc.B * 1.035;
      pos.push(sc.x, 1.02, zi, sc.x, sc.S, zi, sc.x, sc.S, zo);
    });
    for (let i = 0; i < N; i++) for (let j = 0; j < 2; j++) {
      const a = i * 3 + j, b = a + 1, c = a + 3, d = c + 1;
      if (side > 0) idx.push(a, b, c, b, d, c); else idx.push(a, c, b, b, c, d);
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    g.setIndex(idx); g.computeVertexNormals();
    out.push(g);
  }
  return out;
}
function nameTexture(name, color) {
  const cv = document.createElement('canvas'); cv.width = 512; cv.height = 96;
  const g = cv.getContext('2d');
  g.font = '600 70px "Barlow Condensed", "Arial Narrow", sans-serif';
  g.fillStyle = color; g.textBaseline = 'middle';
  g.fillText(name, 8, 50);
  const tex = new THREE.CanvasTexture(cv);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

const BOAT_STYLES = {
  dive: { top: '#f2f1ec', bottom: '#5a1a14', boot: '#0d2a4a', stripe: '#0d4f7a', name: 'DERİNLİK', fly: true, bimini: [0.05, 0.16, 0.3] },
  far: { top: '#e8e6df', bottom: '#14233a', boot: '#b23a22', stripe: '#1d7a6a', name: 'MAVİ KUM', fly: false, bimini: [0.55, 0.5, 0.42] },
};

function buildBoat(styleKey = 'dive') {
  const st = BOAT_STYLES[styleKey];
  const g = new THREE.Group();
  const P = (m) => patchMaterial(m);
  const hull = new THREE.Mesh(hullGeometry(), P(new THREE.MeshStandardMaterial({ map: stripeTexture(st), roughness: 0.32, side: THREE.DoubleSide })));
  hull.castShadow = true; hull.receiveShadow = true;
  g.add(hull);

  const white = [], glass = [], steel = [], soft = [], wood = [];
  const W = [0.93, 0.93, 0.9], DECK = [0.8, 0.79, 0.75];
  const box = (arr, sx, sy, sz, x, y, z, col = W, rx = 0, ry = 0, rz = 0) => arr.push({ geo: new THREE.BoxGeometry(sx, sy, sz), matrix: mat(x, y, z, rx, ry, rz), color: col });
  const cyl = (arr, r, h, x, y, z, col = W, rx = 0, ry = 0, rz = 0, seg = 8) => arr.push({ geo: new THREE.CylinderGeometry(r, r, h, seg), matrix: mat(x, y, z, rx, ry, rz), color: col });
  const tube = (arr, pts, r, col = W, closed = false) => arr.push({ geo: new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts, closed), pts.length * 6, r, 6, closed), color: col });
  const V = (x, y, z) => new THREE.Vector3(x, y, z);

  // Güverte ve küpeşte
  const [deck, bwL, bwR] = deckGeometries();
  white.push({ geo: deck, color: DECK }, { geo: bwL, color: W }, { geo: bwR, color: W });

  // Kaporta ve yan bant (rubrail)
  for (const side of [-1, 1]) {
    const pts = [];
    for (let i = 0; i <= 24; i++) { const sc = hullSection((i / 24) * 0.985); pts.push(V(sc.x, sc.S - 0.03, side * sc.B * 1.045)); }
    tube(soft, pts, 0.055, [0.12, 0.13, 0.14]);
  }
  // Küpeşte rayı + baş korkuluğu (pulpit)
  const railPts = [];
  for (let i = 0; i <= 14; i++) { const sc = hullSection(0.08 + (i / 14) * 0.86); railPts.push(V(sc.x, sc.S + 0.78, -sc.B * 0.99)); }
  railPts.push(V(HULL_X1 - 0.35, hullSection(1).S + 0.8, 0));
  for (let i = 14; i >= 0; i--) { const sc = hullSection(0.08 + (i / 14) * 0.86); railPts.push(V(sc.x, sc.S + 0.78, sc.B * 0.99)); }
  tube(steel, railPts, 0.024, [0.85, 0.87, 0.9]);
  for (let i = 0; i <= 14; i += 1) for (const side of [-1, 1]) {
    const sc = hullSection(0.08 + (i / 14) * 0.86);
    cyl(steel, 0.018, 0.78, sc.x, sc.S + 0.39, side * sc.B * 0.99, [0.85, 0.87, 0.9]);
  }

  // Kabin: yan profilden ekstrüzyon (eğik ön cam)
  const prof = new THREE.Shape();
  prof.moveTo(-2.4, 1.02); prof.lineTo(3.4, 1.02); prof.lineTo(3.4, 1.9); prof.lineTo(2.5, 2.95); prof.lineTo(-2.4, 2.95); prof.lineTo(-2.4, 1.02);
  const cab = new THREE.ExtrudeGeometry(prof, { depth: 3.3, bevelEnabled: true, bevelThickness: 0.05, bevelSize: 0.05, bevelSegments: 2 });
  cab.translate(0, 0, -1.65);
  white.push({ geo: cab, color: W });
  const fx = (y) => 3.4 - ((y - 1.9) / 1.05) * 0.9;
  const gl = new THREE.Shape();
  gl.moveTo(-2.05, 2.05); gl.lineTo(fx(2.05) + 0.06, 2.05); gl.lineTo(fx(2.78) + 0.06, 2.78); gl.lineTo(-2.05, 2.78); gl.lineTo(-2.05, 2.05);
  const glG = new THREE.ExtrudeGeometry(gl, { depth: 3.42, bevelEnabled: false });
  glG.translate(0, 0, -1.71);
  glass.push({ geo: glG, color: [1, 1, 1] });
  for (const x of [-0.7, 0.8, 2.1]) for (const side of [-1, 1]) box(white, 0.1, 0.76, 0.04, x, 2.415, side * 1.72);
  box(glass, 0.04, 1.6, 0.8, -2.47, 1.85, -0.75);                             // kabin kapısı
  // Sert tente (hardtop) ve direkleri
  box(white, 7.6, 0.14, 4.1, -1.05, 3.07, 0);
  for (const side of [-1, 1]) cyl(steel, 0.045, 2.0, -4.7, 2.03, side * 1.9, [0.85, 0.87, 0.9]);
  // Seyir fenerleri
  box(soft, 0.12, 0.08, 0.06, 2.9, 2.98, 1.66, [0.05, 0.8, 0.2]);
  box(soft, 0.12, 0.08, 0.06, 2.9, 2.98, -1.66, [0.9, 0.08, 0.05]);

  if (st.fly) {
    // Köprü üstü: konsol, ön cam, koltuk, korkuluk
    box(white, 0.9, 0.8, 1.2, 1.5, 3.54, 0.35);
    box(glass, 0.05, 0.35, 1.1, 1.98, 4.05, 0.35, [1, 1, 1], 0, 0, -0.35);
    box(soft, 0.55, 0.12, 0.55, 0.7, 3.62, 0.35, [0.06, 0.12, 0.2]);
    box(soft, 0.12, 0.6, 0.55, 0.42, 3.95, 0.35, [0.06, 0.12, 0.2]);
    cyl(white, 0.07, 0.45, 0.7, 3.37, 0.35);
    const rr = [V(-3.9, 3.82, -1.85), V(2.3, 3.82, -1.85), V(2.4, 3.82, 1.85), V(-3.9, 3.82, 1.85)];
    tube(steel, [rr[0], V(-0.8, 3.82, -1.86), rr[1], V(2.45, 3.82, 0), rr[2], V(-0.8, 3.82, 1.86), rr[3]], 0.022, [0.85, 0.87, 0.9]);
    for (const [x, z] of [[-3.9, -1.85], [-1.4, -1.85], [1.0, -1.85], [2.3, -1.85], [-3.9, 1.85], [-1.4, 1.85], [1.0, 1.85], [2.4, 1.85], [2.45, 0]]) cyl(steel, 0.018, 0.68, x, 3.48, z, [0.85, 0.87, 0.9]);
    // Gölgelik (bimini)
    box(soft, 2.6, 0.05, 2.7, 1.0, 4.8, 0.2, st.bimini);
    for (const [x, z] of [[-0.25, -1.1], [-0.25, 1.5], [2.25, -1.1], [2.25, 1.5]]) cyl(steel, 0.022, 1.66, x, 3.96, z, [0.85, 0.87, 0.9]);
    // Kemer direk: radar, antenler, dalış bayrağı
    for (const side of [-1, 1]) box(white, 0.18, 1.6, 0.14, -1.2, 3.92, side * 1.45, W, side * -0.18, 0, 0);
    box(white, 0.22, 0.16, 3.2, -1.2, 4.72, 0);
    cyl(white, 0.32, 0.2, -1.2, 4.92, 0, W, 0, 0, 0, 16);
    for (const side of [-1, 1]) cyl(steel, 0.012, 1.9, -1.2, 5.7, side * 1.4, [0.9, 0.9, 0.9]);
    // Köprü üstü merdiveni
    for (const z of [1.15, 1.55]) cyl(steel, 0.02, 2.0, -2.5, 2.05, z, [0.85, 0.87, 0.9]);
    for (let k = 0; k < 6; k++) cyl(steel, 0.016, 0.4, -2.5, 1.3 + k * 0.3, 1.35, [0.85, 0.87, 0.9], Math.PI / 2);
  } else {
    // Basit direk
    cyl(steel, 0.03, 2.2, -1.2, 4.2, 0, [0.85, 0.87, 0.9]);
  }
  // Bayrak direği (Alfa bayrağı)
  cyl(steel, 0.025, 1.6, -1.2, st.fly ? 5.75 : 5.4, 0.3, [0.85, 0.87, 0.9]);

  // Kıç güverte: banklar, tüp rafları, BC'ler, yıkama tankı
  for (const side of [-1, 1]) {
    const zc = side * 1.72;
    box(white, 4.2, 0.45, 0.55, -4.7, 1.245, zc);
    box(soft, 4.2, 0.07, 0.5, -4.7, 1.5, zc - side * 0.02, [0.06, 0.2, 0.36]);
    box(steel, 4.2, 0.05, 0.04, -4.7, 1.95, zc + side * 0.18, [0.75, 0.77, 0.8]);
    for (let k = 0; k < 6; k++) {
      const x = -6.4 + k * 0.68;
      const col = (k + (side > 0 ? 1 : 0)) % 2 ? [0.75, 0.76, 0.78] : [0.85, 0.66, 0.08];
      cyl(soft, 0.1, 0.66, x, 1.86, zc + side * 0.1, col, 0, 0, 0, 12);
      cyl(steel, 0.025, 0.08, x, 2.23, zc + side * 0.1, [0.2, 0.2, 0.22]);
      if (k % 2 === 0) box(soft, 0.36, 0.5, 0.16, x, 1.9, zc - side * 0.06, [0.05, 0.06, 0.07]);
    }
  }
  box(soft, 0.7, 0.5, 0.5, -2.9, 1.27, 0.9, [0.1, 0.35, 0.6]);

  // Dalış platformu ve merdiven
  const plat = new THREE.Shape();
  plat.moveTo(-7.4, -2.0); plat.lineTo(-8.3, -2.0); plat.quadraticCurveTo(-8.5, -2.0, -8.5, -1.8);
  plat.lineTo(-8.5, 1.8); plat.quadraticCurveTo(-8.5, 2.0, -8.3, 2.0); plat.lineTo(-7.4, 2.0); plat.lineTo(-7.4, -2.0);
  const pg = new THREE.ExtrudeGeometry(plat, { depth: 0.1, bevelEnabled: false });
  pg.rotateX(Math.PI / 2); pg.translate(0, 0.4, 0);
  wood.push({ geo: pg, color: [1, 1, 1] });
  for (let k = 0; k < 8; k++) box(wood, 1.05, 0.004, 0.02, -7.95, 0.402, -1.75 + k * 0.5, [0.45, 0.35, 0.25]);
  for (const s of [-0.35, 0.35]) cyl(steel, 0.03, 1.9, -8.55, -0.3, s, [0.85, 0.87, 0.9], 0, 0, 0.25);
  for (let k = 0; k < 4; k++) cyl(steel, 0.02, 0.7, -8.42 - k * 0.12, 0.2 - k * 0.42, 0, [0.85, 0.87, 0.9], Math.PI / 2);
  // Kıç aynası kapısı yanında tutamaklar
  for (const s of [-0.75, 0.75]) cyl(steel, 0.022, 0.9, -7.5, 1.2, s, [0.85, 0.87, 0.9]);

  // Usturmaçalar (iskele tarafı) ve can simidi
  for (const x of [-3.5, -0.5, 2.4]) {
    const sc = hullSection((x - HULL_X0) / (HULL_X1 - HULL_X0));
    soft.push({ geo: new THREE.CapsuleGeometry(0.12, 0.34, 4, 10), matrix: mat(x, sc.S - 0.55, -(sc.B * 1.05 + 0.14)), color: [0.9, 0.9, 0.88] });
  }
  soft.push({ geo: new THREE.TorusGeometry(0.28, 0.07, 8, 22), matrix: mat(-2.5, 2.15, 0.95, 0, Math.PI / 2, 0), color: [0.95, 0.35, 0.08] });
  // Çapa makarası
  box(steel, 0.6, 0.12, 0.18, HULL_X1 - 0.1, hullSection(1).S - 0.02, 0, [0.7, 0.72, 0.75]);

  const vc = (o) => P(new THREE.MeshStandardMaterial({ vertexColors: true, ...o }));
  const add = (parts, m, shadow = true) => { if (!parts.length) return; const mesh = new THREE.Mesh(merge(parts), m); mesh.castShadow = shadow; mesh.receiveShadow = true; g.add(mesh); };
  add(white, vc({ roughness: 0.45 }));
  add(glass, vc({ color: 0x0c171d, roughness: 0.08, metalness: 0.6 }), false);
  add(steel, vc({ roughness: 0.35, metalness: 0.35 }));
  add(soft, vc({ roughness: 0.55 }));
  add(wood, vc({ color: 0x9a7350, roughness: 0.75 }));

  // Bayrak
  const flagG = new THREE.PlaneGeometry(0.9, 0.6, 2, 1);
  const fc = new Float32Array(flagG.attributes.position.count * 3);
  for (let i = 0; i < flagG.attributes.position.count; i++) fc.set(flagG.attributes.position.getX(i) < 0 ? [1, 1, 1] : [0.05, 0.15, 0.6], i * 3);
  flagG.setAttribute('color', new THREE.BufferAttribute(fc, 3));
  const flag = new THREE.Mesh(flagG, P(new THREE.MeshStandardMaterial({ vertexColors: true, side: THREE.DoubleSide })));
  flag.position.set(-0.75, (st.fly ? 5.75 : 5.4) + 0.5, 0.3);
  g.add(flag);
  g.userData.flag = flag;
  // Tekne adı (iki yanda, baş tarafında)
  const nm = new THREE.MeshStandardMaterial({ map: nameTexture(st.name, st.stripe), transparent: true, roughness: 0.4, depthWrite: false });
  P(nm);
  // Ad plakası: gövde yanına teğet, beyaz bölgede (şeridin altında)
  const ta = 0.6, tb = 0.73, sa = hullSection(ta), sb = hullSection(tb);
  const len = sb.x - sa.x, ym = Math.min(sa.S, sb.S) - 0.78;
  for (const side of [-1, 1]) {
    const pl = new THREE.Mesh(new THREE.PlaneGeometry(len * 0.92, 0.36), nm);
    const zc = (sa.B + sb.B) / 2 + 0.03;
    pl.position.set((sa.x + sb.x) / 2, ym, side * zc);
    pl.rotation.y = (side > 0 ? 0 : Math.PI) + side * Math.atan2(sa.B - sb.B, len);
    g.add(pl);
  }
  return g;
}
