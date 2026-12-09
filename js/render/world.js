// Dalış bölgeleri: arazi (yükseklik alanı), mercan/kaya/sünger dağılımı, batık, tekne, şamandıra/halat, çarpışma.
import * as THREE from 'three';
import { Noise2D, mulberry32, smoothstep, lerp, clamp } from '../util/noise.js';
import { merge, mat, branch, lumpySphere } from '../util/geom.js';
import { patchMaterial, setBoatShadow } from './water.js';
import { Q } from '../quality.js';
import { waveHeight } from '../config.js';
import { heightFn, baseHeight, layerAt, hasFarBoat, sandColorAt, dropOf, headingToYaw, boatPath, OBJECTS as MAP_OBJECTS } from '../maps/core.js';
import { surface } from './surfaces.js';
import { propGeometries } from './props.js';
import { DAKOTA_COLLIDERS, DAKOTA_WING_BOXES, dakotaGeometries } from './dakota.js';
import { RESIDENTS } from './species.js';
import { speciesGeometry } from './fauna-geo.js';
import { speciesMaterial } from './life.js';
import { hq, buildSolidIndex, STONE_TYPES } from '../maps/rocks.js';

// ---------------------------------------------------------------------------
// Prosedürel mercan geometrileri (yerel birim boyut)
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
  // Uzak görünüm (LOD) için aynı yapraklar: 2 parçalı şerit, en uzakta yaprakların yarısı (bkz. GRASS_LOD).
  const gArgs = [];
  for (let sh = 0; sh < 6; sh++) {
    const a0 = rnd() * 6.28, r0 = Math.sqrt(rnd()) * 0.28, ox = Math.cos(a0) * r0, oz = Math.sin(a0) * r0;
    const nl = 3 + Math.floor(rnd() * 2), base = rnd() * 6.28;
    for (let k = 0; k < nl; k++) gArgs.push([0.5 + rnd() * 0.45, 0.0075, 0.0065, 0.2 + rnd() * 0.55, 4, base + (k / nl) * 6.28 + (rnd() - 0.5) * 0.6, [0.2, 0.3, 0.12], [0.5, 0.52, 0.26], 0, ox, oz]);
  }
  const ribbons = (segs, every = 1) => merge(gArgs.filter((_, i) => i % every === 0).map((a) => { const b = a.slice(); b[4] = segs; return ribbon(...b); }));
  const grass = ribbons(4);
  grass.userData.lod = [ribbons(2), ribbons(2, 2)];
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
for (const k of ['wallrock', 'arch', 'tunnel', 'passage']) PALETTES[k] = PALETTES.rock;
const COLLIDE = { branching: [0.55, 0.4], table: [0.9, 0.4], brain: [0.55, 0.15], fan: [0.5, 0.6], sponge: [0.4, 0.45], soft: [0.35, 0.25], rock: [0.85, 0.1], boulder: [0.85, 0.1], slab: [1.0, 0.05], amphora: [0.3, 0.2], pinna: [0.15, 0.3], anchor: [0.55, 0.12], column: [0.5, 0.22], ribs: [1.0, 0.3] };
const ROCKY = new Set(['rock', 'boulder', 'slab', 'wallrock', 'arch', 'tunnel', 'passage']);
const ROCK_TILE_SIZE = 24;
const GRASS_TILE_SIZE = 24;
const ROCK_TILE_MIN_TRIANGLES = 40000;
const GRASS_TILE_MIN_TRIANGLES = 40000;
const GRASS_SWAY = 0.32;
// Su altında uzaklığa göre detay: döşemenin en yakın noktası bu mesafelerin ötesindeyse sıradaki (seyrek) geometri.
// Görüş ~40-70 m; yapraklar 10 m'den sonra piksel altı kalınlıkta, kayaların ince pürüzü 16 m'de sise karışır.
const GRASS_LOD = [10, 24];
// Su üstünde (editörün genel görünümü, tekne) sis yok: daha uzak eşikler ve yaprak sayısı hiç azalmaz (yalnız şerit parçası).
const GRASS_LOD_AIR = [25, Infinity];
const ROCK_LOD_AIR = [45];
const TERRAIN_CHUNK = 32;
const SHELL_TILE = 24;      // Posidonia halısı döşemesi (hücre)
const SHELL_DENSITY = 22;   // halı yaprak hücresi sıklığı (1/m); gölgelendiricideki shDens   // su altı arazi parçası (hücre; ~30-40 m)
const ROCK_LOD = [16];
// Büyük yapılar: dik durur, birden çok çarpışma küresi (yerel [x, y, z, r], ölçek 1) ve en alçak taban noktasına oturur
const STRUCT_SPHERES = (() => {
  const arc = (R, r, zs) => { const o = []; for (const z of zs) for (let k = 0; k <= 8; k++) { const a = (k / 8) * Math.PI; o.push([Math.cos(a) * R, Math.sin(a) * R - 0.35, z, r]); } return o; };
  return {
    wallrock: [-4, -2, 0, 2, 4].flatMap((x) => [[x, 0.9, 0, 1.6], [x, 2.2, 0, 1.1]]),
    arch: [...arc(3.4, 0.9, [0]), [-3.5, 0.4, 0, 1.4], [3.5, 0.4, 0, 1.4]],
    tunnel: arc(3.45, 0.85, [-3.6, -2.2, -0.8, 0.6, 2, 3.4]),
    passage: [-3.6, -1.8, 0, 1.8, 3.6].flatMap((z) => [[-3.6, 0.9, z + 0.4, 1.6], [-3.6, 2.5, z + 0.4, 1.3], [3.7, 0.9, z - 0.5, 1.6], [3.7, 2.3, z - 0.5, 1.3]])
      .concat([-2.6, 0, 2.6].flatMap((x) => [-1.9, 0.2, 2.3].map((z) => [x, 3.55, z, 0.95]))),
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
  if (!map) throw new Error('Dalış noktası haritası gerekli: ' + siteKey);
  const nz = new Noise2D(map.seed);
  const rnd = mulberry32(map.seed + 5);
  let field;
  {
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
  }
  const SIZE = map.size + 120;
  const SEG = Math.min(384, Math.ceil(SIZE / 0.9));
  const group = new THREE.Group();
  scene.add(group);

  // --- Arazi ızgarası ---
  const N = SEG + 1, half = SIZE / 2, cell = SIZE / SEG;
  const H = new Float32Array(N * N), BH = new Float32Array(N * N), CD = new Float32Array(N * N), CDTmp = new Float32Array(N * N);
  const R = new Float32Array(N * N), GR = new Float32Array(N * N), SC = new Float32Array(N * N * 3);   // SC: kum rengi (kum türü katmanı)
  const fillField = (i0, j0, i1, j1) => {
    for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) {
      const f = field(-half + i * cell, -half + j * cell);
      const k = j * N + i;
      H[k] = f.h; BH[k] = -(f.bh ?? f.h); R[k] = f.rock; GR[k] = f.grass || 0;
      const mh = map.size / 2, sc = sandColorAt(map, clamp(-half + i * cell, -mh, mh), clamp(-half + j * cell, -mh, mh));
      SC[k * 3] = sc[0]; SC[k * 3 + 1] = sc[1]; SC[k * 3 + 2] = sc[2];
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
  // Kaya üst yüzeyi (rocks.js): kaya/iri kaya/plaka/kaya duvarı içi dolu sayılır. fillObjects her kurulumda yeniler.
  let solid = { topAt: () => -Infinity };
  const solidTopAt = (x, z) => solid.topAt(x, z);
  /** Görünen yüzey: zemin ya da üstündeki kayanın tepesi (canlılar, dalgıç, editör ölçümleri) */
  const surfaceAt = (x, z) => Math.max(heightAt(x, z), solid.topAt(x, z));

  const tg = new THREE.PlaneGeometry(SIZE, SIZE, SEG, SEG);
  tg.rotateX(-Math.PI / 2);
  const tp = tg.attributes.position;
  const tc = new Float32Array(tp.count * 3), tc2 = new Float32Array(tp.count * 3), trk = new Float32Array(tp.count);
  tg.setAttribute('color', new THREE.BufferAttribute(tc, 3));     // kum sürümü
  tg.setAttribute('gCol2', new THREE.BufferAttribute(tc2, 3));    // kaya sürümü
  tg.setAttribute('gRock', new THREE.BufferAttribute(trk, 1));    // kaya ağırlığı (gölgelendiricide doku yüksekliğiyle karışır)
  tg.setAttribute('aContourD', new THREE.BufferAttribute(CD, 1)); // editör derinlik görünümü için yumuşatılmış kontur derinliği
  const tone = map?.terrain?.rockTone;
  const rockC = tone === 'light' ? [0.62, 0.6, 0.55] : tone === 'algae' ? [0.4, 0.43, 0.31] : tone === 'dark' ? [0.3, 0.28, 0.27] : [0.46, 0.4, 0.33];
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
    const sand = [SC[k * 3], SC[k * 3 + 1], SC[k * 3 + 2]];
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
        const beach = h < 0.6 ? sand.map((v) => v * 0.77) : sand.map((v) => v * 0.99);   // ıslak/kuru kumsal kum türünün tonunda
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

  // Su altı için parçalı arazi: aynı köşe dizilerini paylaşan TERRAIN_CHUNK hücrelik parçalar (yalnız kendi indeksleri).
  // Su altında tek parça arazi yerine bunlar çizilir; görüş sınırı ve kadraj dışındaki parçalar elenir.
  // Editör (malzeme değişimi, referans katmanı, düzenleme) tek parça araziyle çalışmayı sürdürür.
  const chunkGroup = new THREE.Group();
  chunkGroup.visible = false;
  group.add(chunkGroup);
  const chunks = [];
  for (let cj = 0; cj < SEG; cj += TERRAIN_CHUNK) for (let ci = 0; ci < SEG; ci += TERRAIN_CHUNK) {
    const i1 = Math.min(SEG, ci + TERRAIN_CHUNK), j1 = Math.min(SEG, cj + TERRAIN_CHUNK);
    const idx = [];
    for (let j = cj; j < j1; j++) for (let i = ci; i < i1; i++) {
      const a = j * N + i, b = (j + 1) * N + i, c = (j + 1) * N + i + 1, d = j * N + i + 1;
      idx.push(a, b, d, b, c, d);
    }
    const g = new THREE.BufferGeometry();
    for (const [k, v] of Object.entries(tg.attributes)) g.setAttribute(k, v);
    g.setIndex(idx);
    g.boundingSphere = new THREE.Sphere();
    const m = new THREE.Mesh(g, terrainMat);
    m.receiveShadow = true;
    chunkGroup.add(m);
    chunks.push({ m, i0: ci, j0: cj, i1, j1 });
  }
  const chunkBounds = (i0, j0, i1, j1) => {
    const box = new THREE.Box3();
    for (const c of chunks) {
      if (c.i1 < i0 || c.i0 > i1 || c.j1 < j0 || c.j0 > j1) continue;
      let lo = Infinity, hi = -Infinity;
      for (let j = c.j0; j <= c.j1; j++) for (let i = c.i0; i <= c.i1; i++) { const y = tp.getY(j * N + i); if (y < lo) lo = y; if (y > hi) hi = y; }
      box.min.set(-half + c.i0 * cell, lo, -half + c.j0 * cell);
      box.max.set(-half + c.i1 * cell, hi, -half + c.j1 * cell);
      box.getBoundingSphere(c.m.geometry.boundingSphere);
    }
  };
  chunkBounds(0, 0, N - 1, N - 1);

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
  for (const id of Object.keys(RESIDENTS)) geos[id] = speciesGeometry(id);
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
  const grassMat = patchMaterial(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.75, side: THREE.DoubleSide }), { sway: GRASS_SWAY, fade: [38, 62] });
  const amphoraMat = patchMaterial(std({ roughness: 0.9 }), { surface: S('rock', 2.5, { normal: 0.5, amount: 0.4, cover: 0.4 }) });
  const dakotaMat = patchMaterial(std({ roughness: 0.88, side: THREE.DoubleSide }), { surface: S('rock', 1.4, { normal: 0.45, amount: 0.4, cover: 0.38 }) });
  const MATS = {
    branching: coralMat, table: coralMat, brain: brainMat, fan: fanMat, sponge: spongeMat, soft: swayMat,
    rock: rockMat, boulder: rockMat, slab: rockMat, algae: algaeMat, kelp: kelpMat, grass: grassMat, amphora: amphoraMat,
    anchor: relicMat, column: relicMat, ribs: relicMat, pinna: shellMat, urchin: critterMat, starfish: critterMat, cucumber: critterMat,
    anemone: anemoneMat, fanworm: wormMat,
    wallrock: rockMat, arch: rockMat, tunnel: rockMat, passage: rockMat, wreck: relicMat, pier: relicMat, pierdeck: relicMat, mooring: relicMat, platform: relicMat, statue: relicMat,
    dakota_engine: dakotaMat, dakota_wing: dakotaMat, dakota_tail: dakotaMat,
    mrope: patchMaterial(std({ roughness: 0.8 })), mbuoy: patchMaterial(std({ roughness: 0.45 })),
  };
  for (const id of Object.keys(RESIDENTS)) MATS[id] = speciesMaterial(id, false);
  const NO_SHADOW = new Set(['soft', 'grass', 'algae', 'kelp', 'urchin', 'starfish', 'anemone', 'fanworm', 'cucumber', 'mrope', 'muren', 'ahtapot', 'aslan', 'iskorpit', 'bocek']);
  const newPlacements = () => Object.fromEntries(Object.keys(geos).map((k) => [k, []]));
  let placements = newPlacements();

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
    const slopeH = map.terrain?.rocksFollowSlope === true ? (x, z) => baseHeight(map, x, z) : undefined;
    solid = buildSolidIndex(map.objects, map.seed, slopeH ? heightFn(map) : heightAt, slopeH);
    map.objects.forEach((o, oi) => {
      const type = o.t;
      const dakota = DAKOTA_COLLIDERS[type];
      if (dakota && !geos[type]) Object.assign(geos, dakotaGeometries());
      if (dakota && !placements[type]) placements[type] = [];
      if (!placements[type]) return;
      // Nesnenin konumundan türeyen sabit rastgelelik: zemin düzenlense de biçim/renk değişmez
      const q = hq(Math.round(o.x * 100), Math.round(o.z * 100), map.seed), r = mulberry32(q);
      if (dakota) {
        const y = heightAt(o.x, o.z) - 0.06 * o.s + (o.lift || 0);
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
      const stone = solid.byIndex[oi];
      if (stone) {
        const { x, y, z, s, sy, rx, ry, rz } = stone;
        placements[type].push({ x, y, z, s, sy, rx, ry, rz, q, oi });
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
        y += o.lift || 0;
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
      if (RESIDENTS[type]) {
        const sp = RESIDENTS[type];
        const y = Math.min(-0.5, surfaceAt(o.x, o.z) + sp.groundOff * o.s);   // kayanın üstündeyse tepesine oturur
        placements[type].push({ x: o.x, y, z: o.z, s: o.s * sp.size, ry: o.r, rx: 0, rz: 0, q, oi, creature: true });
        return;
      }
      // Mercan, sünger ve kirpi gibi nesneler altındaki kayanın tepesine oturur.
      const y = surfaceAt(o.x, o.z) - 0.05 * o.s + (o.lift || 0);
      const rx = type === 'amphora' ? 1.35 + (r() - 0.5) * 0.3 : (r() - 0.5) * 0.15;
      placements[type].push({ x: o.x, y, z: o.z, s: o.s, ry: o.r, rx, rz: (r() - 0.5) * 0.15, q, oi });
      const cc = COLLIDE[type];
      if (cc) addSphere(o.x, y + cc[1] * o.s, o.z, cc[0] * o.s, 'coral');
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
  fillCustom();

  let lineBottom = null;

  // Ağır kaya ve Posidonia gruplarını bölerek kamera ve gölge kamerasının kendi alanlarını elemesine izin ver.
  const tmpM = new THREE.Matrix4(), tq = new THREE.Quaternion(), te = new THREE.Euler(), tv = new THREE.Vector3(), ts = new THREE.Vector3();
  const tcol = new THREE.Color();
  const dynPV = new THREE.Matrix4(), dynLast = new THREE.Matrix4().makeScale(0, 0, 0), dynFrustum = new THREE.Frustum();
  const wideInstances = new THREE.Group(), tiledInstances = new THREE.Group(), creatureStatics = new THREE.Group();
  tiledInstances.visible = false;
  creatureStatics.visible = false;
  group.add(wideInstances, tiledInstances, creatureStatics);
  let instMeshes = [];
  // Dalışta kayalar örnek örnek elenir: her biçim için tek yakın (tam ağ) + tek uzak (seyrek ağ) örnekli mesh.
  // Döşemeli çizimin (biçim × döşeme kadar çağrı, döşemenin en yakın noktasına göre tek LOD) yerini alır.
  const dynGroup = new THREE.Group();
  dynGroup.visible = false;
  group.add(dynGroup);
  let dynRocks = [];       // { near, far, src, col, cx, cy, cz, cr, n }
  let rockyMeshes = [];    // döşemeli/toplu kaya mesh'leri (dinamik LOD açıkken gizlenir)
  let dynOn = false;
  let lodTiles = [];   // { mesh, geos: [tam, uzak1, uzak2], box, near }: su altında döşeme uzaklığına göre geometri değişir
  let instanceVersion = 0;
  const buildInstances = () => {
    for (const im of instMeshes) { im.removeFromParent(); im.dispose(); }
    instMeshes = [];
    lodTiles = [];
    for (const r of dynRocks) { r.near.removeFromParent(); r.near.dispose(); r.far.removeFromParent(); r.far.dispose(); }
    dynRocks = [];
    rockyMeshes = [];
    dynLast.makeScale(0, 0, 0);
    instanceVersion++;
    for (const [type, list] of Object.entries(placements)) {
      if (!list.length) continue;
      const grass = type === 'grass';
      const layer = grass ? 'grass' : 'objects';
      const material = MATS[type] || coralMat;
      const variants = Array.isArray(geos[type]) ? geos[type] : [geos[type]];
      const tileSize = grass ? GRASS_TILE_SIZE : ROCK_TILE_SIZE;
      const minTriangles = grass ? GRASS_TILE_MIN_TRIANGLES : ROCK_TILE_MIN_TRIANGLES;
      for (const p of list) if (p.q === undefined) p.q = (rnd() * 4294967296) >>> 0;
      variants.forEach((geo, vi) => {
        const sub = variants.length > 1 ? list.filter((p) => p.q % variants.length === vi) : list;
        if (!sub.length) return;
        const triangles = (geo.index?.count ?? geo.attributes.position.count) / 3;
        const dynable = ROCKY.has(type) && !!geo.userData.lod;
        let batches = null;
        if ((grass || ROCKY.has(type)) && triangles * sub.length >= minTriangles) {
          const tiles = new Map();
          for (const p of sub) {
            const key = `${Math.floor(p.x / tileSize)},${Math.floor(p.z / tileSize)}`;
            if (!tiles.has(key)) tiles.set(key, []);
            tiles.get(key).push(p);
          }
          if (tiles.size > 1) batches = [...tiles.values()];
        }
        if (grass && !geo.boundingBox) geo.computeBoundingBox();
        const pal = RESIDENTS[type] ? [[1, 1, 1]] : ((ROCKY.has(type) && ROCK_PAL) || PALETTES[type] || [[1, 1, 1]]);
        const ordered = batches ? batches.flat() : sub;
        const merged = new THREE.InstancedMesh(geo, material, ordered.length);
        let maxScale = 0;
        ordered.forEach((p, i) => {
          const pr = mulberry32(p.q ^ 0x5bd1e995);
          te.set(p.rx, p.ry, p.rz, p.rotationOrder ?? 'YXZ');
          tq.setFromEuler(te);
          if (STONE_TYPES.has(type)) pr();   // Önceki kaya renklerinin sırasını koru.
          tmpM.compose(tv.set(p.x, p.y, p.z), tq, ts.set(p.s, p.sy ?? p.s, p.s));
          merged.setMatrixAt(i, tmpM);
          maxScale = Math.max(maxScale, p.s);
          const c = pal[Math.floor(pr() * pal.length)];
          const v = RESIDENTS[type] ? 1.0 : 0.85 + pr() * 0.3;
          merged.setColorAt(i, tcol.setRGB(c[0] * v, c[1] * v, c[2] * v));
        });
        const addInstances = (im, parent, indices) => {
          if (grass) {
            // GPU'da salınan yaprak uçları da görünürlük sınırına dahil olsun.
            im.computeBoundingSphere();
            im.boundingSphere.radius += GRASS_SWAY * Math.hypot(1, 0.6) * geo.boundingBox.max.y ** 2 * maxScale;
          }
          im.userData.oi = indices;   // örnek → harita nesnesi indeksi (editörde seçim için)
          if (dynable) rockyMeshes.push(im);
          im.userData.layer = layer;
          im.castShadow = !NO_SHADOW.has(type);
          im.receiveShadow = true;
          parent.add(im);
          instMeshes.push(im);
        };
        const indices = ordered.map((p) => p.oi ?? -1);
        if (dynable) {
          // Dinamik LOD kaydı: örnek merkezleri ve sınır yarıçapları (tam ağın küresi × ölçek; taş y-esnemesi ≤ 1,25)
          if (!geo.boundingSphere) geo.computeBoundingSphere();
          const n = ordered.length, gs = geo.boundingSphere;
          const cx = new Float32Array(n), cy = new Float32Array(n), cz = new Float32Array(n), cr = new Float32Array(n);
          ordered.forEach((p, i) => {
            const sy = p.sy ?? p.s * 1.25;
            cx[i] = p.x; cy[i] = p.y + gs.center.y * sy; cz[i] = p.z;
            cr[i] = (gs.radius + Math.hypot(gs.center.x, gs.center.z)) * Math.max(p.s, sy);
          });
          const mk = (g) => {
            const m = new THREE.InstancedMesh(g, material, n);
            m.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
            m.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(n * 3), 3);
            m.instanceColor.setUsage(THREE.DynamicDrawUsage);
            m.frustumCulled = false;   // örnekler CPU'da elenir
            m.castShadow = !NO_SHADOW.has(type);
            m.receiveShadow = true;
            m.count = 0; m.visible = false;
            dynGroup.add(m);
            return m;
          };
          dynRocks.push({ near: mk(geo), far: mk(geo.userData.lod[0]), src: merged.instanceMatrix.array, col: merged.instanceColor.array, cx, cy, cz, cr, n });
        }
        addInstances(merged, RESIDENTS[type] ? creatureStatics : (batches ? wideInstances : group), indices);
        if (geo.userData.lod) {
          const box = new THREE.Box3();
          for (const p of ordered) box.expandByPoint(tv.set(p.x, p.y, p.z));
          if (!geo.boundingSphere) geo.computeBoundingSphere();
          box.expandByScalar(maxScale * geo.boundingSphere.radius);
          if (!merged.boundingSphere) merged.computeBoundingSphere();
          lodTiles.push({ mesh: merged, geos: [geo, ...geo.userData.lod], box, near: grass ? GRASS_LOD : ROCK_LOD, air: grass ? GRASS_LOD_AIR : ROCK_LOD_AIR });
        }
        if (!batches) return;
        // Genel görünüm tek çağrıda çizer; dar görüşte parçalar aynı matris/renk dizilerini paylaşır.
        let start = 0;
        for (const batch of batches) {
          const end = start + batch.length;
          const tile = new THREE.InstancedMesh(geo, material, batch.length);
          tile.instanceMatrix = new THREE.InstancedBufferAttribute(merged.instanceMatrix.array.subarray(start * 16, end * 16), 16);
          tile.instanceColor = new THREE.InstancedBufferAttribute(merged.instanceColor.array.subarray(start * 3, end * 3), 3);
          addInstances(tile, tiledInstances, indices.slice(start, end));
          if (geo.userData.lod) {
            const box = new THREE.Box3();
            for (const p of batch) box.expandByPoint(tv.set(p.x, p.y, p.z));
            if (!geo.boundingSphere) geo.computeBoundingSphere();
            box.expandByScalar(maxScale * geo.boundingSphere.radius);
            tile.computeBoundingSphere();   // tam geometriyle (uzak geometri her zaman içinde kalır)
            lodTiles.push({ mesh: tile, geos: [geo, ...geo.userData.lod], box, near: grass ? GRASS_LOD : ROCK_LOD, air: grass ? GRASS_LOD_AIR : ROCK_LOD_AIR });
          }
          start = end;
        }
      });
    }
    // Dinamik kaya LOD'u açıkken yeniden kurulan döşemeli kaya mesh'leri gizli başlar
    if (dynOn) for (const m of rockyMeshes) { m.userData.preDyn = m.visible; m.visible = false; }
  };
  buildInstances();

  // Posidonia halısı: çayırlı hücrelerden zemin kopyası; 16 katman, yoğunluk katmanı yaprak sıklığını belirler
  const SHELLS = Q.shells;   // görüntü kalitesine göre (js/quality.js)
  const shellGrassMat = patchMaterial(new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.85, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 }), { shell: { height: 0.55, density: SHELL_DENSITY } });   // öne itme: alt katman zeminle çakışıp titremez
  // Halı döşemelere bölünür: uzak döşemede (yaprak hücresi piksel altı) gölgelendiricinin uzak dalı yalnız en alt katmanı
  // (shLayer ≤ 0,07) çizer, üsttekiler atılır. Bu döşemelerde o katmanlar hiç çizilmez (instance sayısı kısılır): görüntü aynı,
  // katman başına tüm halı alanının taranıp atılması kalkar. Bkz. updateLod.
  let shellTiles = [];
  const SHELL_FAR_LAYERS = Array.from({ length: SHELLS }, (_, k) => (k + 1) / SHELLS).filter((v) => v <= 0.07).length;
  const buildShells = () => {
    for (const t of shellTiles) { group.remove(t.mesh); t.mesh.geometry.dispose(); t.mesh.dispose(); }
    shellTiles = [];
    if (!map) return;
    const tnn = tg.attributes.normal;
    const layerAttr = new THREE.InstancedBufferAttribute(Float32Array.from({ length: SHELLS }, (_, k) => (k + 1) / SHELLS), 1);
    const tiles = new Map();
    for (let j = 0; j < N - 1; j++) for (let i = 0; i < N - 1; i++) {
      const a = j * N + i, b = a + 1, c = a + N, d = c + 1;
      if (Math.max(GR[a], GR[b], GR[c], GR[d]) < 0.04) continue;
      const key = Math.floor(i / SHELL_TILE) + ',' + Math.floor(j / SHELL_TILE);
      let t = tiles.get(key);
      if (!t) tiles.set(key, (t = { remap: new Map(), pos: [], nor: [], gr: [], idx: [] }));
      const vid = (k) => {
        let v = t.remap.get(k);
        if (v === undefined) { v = t.gr.length; t.remap.set(k, v); t.pos.push(tp.getX(k), tp.getY(k), tp.getZ(k)); t.nor.push(tnn.getX(k), tnn.getY(k), tnn.getZ(k)); t.gr.push(GR[k]); }
        return v;
      };
      t.idx.push(vid(a), vid(c), vid(b), vid(b), vid(c), vid(d));
    }
    for (const t of tiles.values()) {
      const g = new THREE.BufferGeometry();
      g.setAttribute('position', new THREE.Float32BufferAttribute(t.pos, 3));
      g.setAttribute('normal', new THREE.Float32BufferAttribute(t.nor, 3));
      g.setAttribute('shGr', new THREE.Float32BufferAttribute(t.gr, 1));
      g.setAttribute('shLayer', layerAttr);
      g.setIndex(t.idx);
      g.computeBoundingSphere();
      g.boundingSphere.radius += 1;
      g.computeBoundingBox();
      const mesh = new THREE.InstancedMesh(g, shellGrassMat, SHELLS);
      mesh.userData.layer = 'grass';
      mesh.receiveShadow = true;
      group.add(mesh);
      shellTiles.push({ mesh, box: g.boundingBox.clone().expandByScalar(1) });
    }
  };
  buildShells();

  // --- Tekne, şamandıra, halat ---
  let boatPos, boatYaw;
  boatPos = new THREE.Vector3(map.boat.x, 0, map.boat.z); boatYaw = map.boat.yaw;
  // Kıyı girişli haritada tekne yok: haritanın çok dışına alınır ve gizlenir (uzaktaki tekne girişe göre aranır)
  const shoreEntry = map?.entry ? new THREE.Vector3(map.entry.x, 0, map.entry.z) : null;
  if (shoreEntry) boatPos.set(map.size * 4, 0, map.size * 4);
  // Drop-off: tekne dalışa bırakma noktasında başlar (demirsiz); dalgıç suya atlayınca alma noktasına (map.boat) gider
  const dropPt = shoreEntry ? null : dropOf(map);
  if (dropPt) { boatPos.set(dropPt.x, 0, dropPt.z); boatYaw = headingToYaw(dropPt.heading); }
  const boat = buildBoat();
  boat.position.copy(boatPos);
  boat.rotation.y = boatYaw;
  boat.visible = !shoreEntry;
  group.add(boat);
  addBox(boat, 0, 0.1, 0, 7.4, 0.9, 2.35, 'boat');
  // Uzakta demirli ikinci tekne (atmosfer için; çarpışma yok)
  const farBoat = buildBoat('far');
  let farPos = boatPos.clone().add(new THREE.Vector3(-58 * Math.cos(boatYaw) - 30, 0, -46 + 20 * Math.sin(boatYaw)));
  {
    // Derin suda (≥ 6 m) uygun bir demir yeri ara; bulunamazsa gizle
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
  setBoatShadow(0, null); setBoatShadow(1, null);   // önceki sahnenin tekne gölgesi kalmasın (update ilk karede kurar)

  const rope = new THREE.MeshStandardMaterial({ color: 0xd8d0b0, roughness: 0.9 });
  patchMaterial(rope);
  let anchorMesh = null;
  const placeAnchor = () => {
    const bow = new THREE.Vector3(7, 0.6, 0).applyAxisAngle(new THREE.Vector3(0, 1, 0), boatYaw).add(boatPos);
    const dir = new THREE.Vector3(Math.cos(boatYaw + 0.3), 0, -Math.sin(boatYaw + 0.3));
    const ax = bow.x + dir.x * 16, az = bow.z + dir.z * 16;
    lineBottom = new THREE.Vector3(ax, heightAt(ax, az) + 0.3, az);
    anchorMesh.position.copy(lineBottom);
  };
  // Tekne çapa halatı
  anchorMesh = new THREE.Mesh(new THREE.TorusGeometry(0.3, 0.06, 6, 12, Math.PI), patchMaterial(new THREE.MeshStandardMaterial({ color: 0x555555, metalness: 0.6, roughness: 0.5 })));
  anchorMesh.rotation.x = Math.PI;
  group.add(anchorMesh);
  placeAnchor();
  const lineUp = new THREE.Vector3(0, 1, 0), lineDir = new THREE.Vector3(), lineTop = new THREE.Vector3();
  const lineMesh = new THREE.Mesh(branch(new THREE.Vector3(), lineUp, 0.014, 0.014, 5), rope);
  group.add(lineMesh);
  if (shoreEntry || dropPt) { lineMesh.visible = false; if (anchorMesh) anchorMesh.visible = false; }

  // --- Drop-off: tekne motorla alma noktasına gider (kinematik sürüş: hızlanma, dönüş hızı, yavaşlayıp yanaşma) ---
  const BOAT_VMAX = 4.5;   // ≈ 9 knot
  let drive = null, boatSpeed = 0, throttle = 0, lastT = null;
  const startDrive = () => {
    if (!dropPt || drive) return false;
    const a = { x: boatPos.x, z: boatPos.z }, b = { x: map.boat.x, z: map.boat.z };
    // Yanaşma: alma noktasının 20 m gerisinden onun baş yönünde düz gelir (varınca hizalı durur)
    const ap = { x: b.x - Math.cos(map.boat.yaw) * 20, z: b.z + Math.sin(map.boat.yaw) * 20 };
    const toAp = boatPath(map, a, ap), last = boatPath(map, ap, b);
    drive = { P: toAp && last?.length === 2 && Math.hypot(ap.x - a.x, ap.z - a.z) > 25 ? [...toAp, b] : boatPath(map, a, b) || [a, b], k: 1, done: false };
    return true;
  };
  const wrapPi = (a) => Math.atan2(Math.sin(a), Math.cos(a));
  const stepBoat = (dt) => {
    if (!drive || drive.done) {
      boatSpeed = Math.max(0, boatSpeed - 1.2 * dt); throttle += (0 - throttle) * Math.min(1, dt * 1.5);
      if (drive) {   // durduktan sonra kalan süzülme ve baş yönünü bekleme yönüne yavaşça çevirme
        boatPos.x += Math.cos(boatYaw) * boatSpeed * dt; boatPos.z += -Math.sin(boatYaw) * boatSpeed * dt;
        boatYaw += clamp(wrapPi(map.boat.yaw - boatYaw), -0.07 * dt, 0.07 * dt);
      }
      return;
    }
    const P = drive.P, last = drive.k === P.length - 1, tg = P[drive.k];
    const dx = tg.x - boatPos.x, dz = tg.z - boatPos.z, d = Math.hypot(dx, dz);
    let rem = d;
    for (let k = drive.k + 1; k < P.length; k++) rem += Math.hypot(P[k].x - P[k - 1].x, P[k].z - P[k - 1].z);
    const want = Math.atan2(-dz, dx);
    const err = wrapPi(want - boatYaw);
    const turnRate = 0.12 + 0.3 * Math.min(1, boatSpeed / 2);
    boatYaw += clamp(err, -turnRate * dt, turnRate * dt);
    let vt = Math.min(BOAT_VMAX, Math.sqrt(2 * 0.45 * Math.max(0, rem - 1)) + 0.3) * clamp(Math.cos(err), 0.25, 1);
    // Vardı: noktaya 1.5 m'den yakın ya da yanından geçip arkada bıraktı
    if (last && (d < 2 || (d < 8 && Math.cos(boatYaw) * dx - Math.sin(boatYaw) * dz < 0))) { vt = 0; drive.done = true; }
    boatSpeed += clamp(vt - boatSpeed, -1.0 * dt, 0.7 * dt);
    boatPos.x += Math.cos(boatYaw) * boatSpeed * dt;
    boatPos.z += -Math.sin(boatYaw) * boatSpeed * dt;
    if (!last && d < (drive.k === P.length - 2 ? 4 : 8)) drive.k++;
    // Gaz: hıza ve hızlanmaya göre (rölanti 0, tam yol 1)
    const want01 = clamp(boatSpeed / BOAT_VMAX + Math.max(0, vt - boatSpeed) * 0.5, 0, 1);
    throttle += (want01 - throttle) * Math.min(1, dt * 2);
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
    // Zemin ya da kaya tepesi (üstten temas): yüzeyin eğiminden normal
    // Havadaki (yükseltilmiş) kayaların altında yüzerken zemin, gövdenin altındaki ilk yüzeydir
    const refY = p.y - r * 0.35;
    const floorAt = (x, z) => Math.max(heightAt(x, z), solid.topBelow(x, z, refY));
    const h = floorAt(p.x, p.z);
    if (p.y - r < h + 2.5) {
      const e = 0.35;
      const gx = (floorAt(p.x + e, p.z) - floorAt(p.x - e, p.z)) / (2 * e);
      const gz = (floorAt(p.x, p.z + e) - floorAt(p.x, p.z - e)) / (2 * e);
      const inv = 1 / Math.hypot(gx, 1, gz);
      const n = { x: -gx * inv, y: inv, z: -gz * inv };
      const dist = (p.y - h) * n.y;
      const onRock = solid.topBelow(p.x, p.z, refY) > heightAt(p.x, p.z) + 0.05;
      if (dist < r) out.push({ n, pen: Math.min(r - dist, 0.5), kind: onRock || rockAt(p.x, p.z) > 0.5 ? 'rock' : 'sand' });
    }
    // Kaya yanları: gövdenin çevresinde 8 yönde kaya tepesi gövdenin alt yarısından yüksekse yandan it (tek toplu temas)
    {
      let sx = 0, sz = 0, pen = 0;
      for (let k = 0; k < 8; k++) {
        const a = k * Math.PI / 4, ux = Math.cos(a), uz = Math.sin(a);
        if (!solid.blocks(p.x + ux * r, p.z + uz * r, p.y - r * 0.4, p.y + r * 0.4)) continue;
        sx -= ux; sz -= uz;
        pen = Math.max(pen, solid.blocks(p.x + ux * r * 0.5, p.z + uz * r * 0.5, p.y - r * 0.4, p.y + r * 0.4) ? r * 0.5 : r * 0.18);
      }
      const L = Math.hypot(sx, sz);
      if (L > 1e-3) out.push({ n: { x: sx / L, y: 0, z: sz / L }, pen, kind: 'rock' });
    }
    // Havadaki kayanın altı (tavan): baş/sırt alttan çarparsa aşağı it
    {
      const c = solid.ceilAbove(p.x, p.z, refY);
      if (p.y + r > c) out.push({ n: { x: 0, y: -1, z: 0 }, pen: Math.min(p.y + r - c, 0.5), kind: 'rock' });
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
    const sdt = lastT === null ? 0 : clamp(t - lastT, 0, 0.25);
    lastT = t;
    if (dropPt) stepBoat(sdt);
    const fwd = new THREE.Vector3(Math.cos(boatYaw), 0, -Math.sin(boatYaw));
    const hb = waveHeight(boatPos.x + fwd.x * 6, boatPos.z + fwd.z * 6, t, waveScale);
    const hs = waveHeight(boatPos.x - fwd.x * 6, boatPos.z - fwd.z * 6, t, waveScale);
    const side = new THREE.Vector3(-fwd.z, 0, fwd.x);
    const hl = waveHeight(boatPos.x + side.x * 2, boatPos.z + side.z * 2, t, waveScale);
    const hr = waveHeight(boatPos.x - side.x * 2, boatPos.z - side.z * 2, t, waveScale);
    boat.position.set(boatPos.x, (hb + hs + hl + hr) * 0.25 * 0.8 - 0.08, boatPos.z);
    boat.rotation.set(0, 0, 0);
    boat.rotateY(boatYaw);
    boat.userData.pitch = Math.atan2(hb - hs, 12) * 0.7 + (boatSpeed / BOAT_VMAX) * 0.06;   // hızda baş kalkar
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
    setBoatShadow(0, boat, boatYaw);
    setBoatShadow(1, farBoat, farYaw);
    if (lineMesh.visible) {
      lineTop.set(7.2, 0.5, 0).applyMatrix4(boat.matrixWorld);
      lineDir.subVectors(lineTop, lineBottom);
      lineMesh.position.copy(lineBottom);
      lineMesh.scale.y = lineDir.length();
      lineMesh.quaternion.setFromUnitVectors(lineUp, lineDir.normalize());
    }
  };

  const sandyAt = (x, z) => rockAt(x, z) < 0.5 && !(solid.topAt(x, z) > heightAt(x, z) + 0.05);   // kaya tepesinde tortu kalkmaz

  // --- Editör için canlı güncelleme (yalnız özel haritalar) ---
  const tn = tg.attributes.normal;
  const edit = {
    terrain, terrainMat,
    get instanceVersion() { return instanceVersion; },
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
      chunkBounds(i0, j0, i1, j1);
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
    objectMeshes() { return instMeshes.filter((m) => m.visible && m.parent.visible && m.userData.oi?.some((v) => v >= 0)); },
    setBoat(x, z, yaw) {
      boatPos.set(x, 0, z); boatYaw = yaw;
      boat.position.x = x; boat.position.z = z;
      boat.rotation.y = yaw;
      boat.updateMatrixWorld(true);
      placeAnchor();
      const anchored = boat.visible && !dropOf(map);
      if (anchorMesh) anchorMesh.visible = anchored;
      lineMesh.visible = anchored;
    },
    setBoatVisible(v) {
      boat.visible = v;
      const anchored = v && !dropOf(map);
      if (anchorMesh) anchorMesh.visible = anchored;
      lineMesh.visible = anchored;
    },
  };

  return {
    group, heightAt, rockAt, surfaceAt, solidTopAt, sandColorAt: (x, z) => sandColorAt(map, clamp(x, -map.size / 2, map.size / 2), clamp(z, -map.size / 2, map.size / 2)), collide, update, sandyAt, boat, boatPos, get boatYaw() { return boatYaw; },
    /** Drop-off: tekne alma noktasına hareket etsin (bir kez; drop yoksa false) */
    startBoatDrive: startDrive,
    get boatDrop() { return !!dropPt; },
    get boatDriving() { return !!drive && !drive.done; },
    get boatThrottle() { return throttle; },
    get boatSpeed() { return boatSpeed; },
    /** Su altında parçalı arazi (görüş sınırıyla elenir); kapalıyken editörün tek parça arazisi. */
    setTerrainChunks(on) {
      if (chunkGroup.visible === on) return;
      chunkGroup.visible = on;
      tg.setDrawRange(0, on ? 0 : Infinity);   // tek parça (ve ona bağlı referans katmanı) çizilmez; köşeler paylaşılır
      if (on) for (const c of chunks) c.m.material = terrain.material;
    },
    setTiledInstances(enabled) { tiledInstances.visible = enabled; wideInstances.visible = !enabled; },
    /** Dalışta kayaların örnek bazlı LOD'u (editör hep döşemeli/toplu çizimi kullanır: seçim userData.oi'ye bağlı) */
    setDynamicRocks(on) {
      on = !!on;
      if (on === dynOn) return;
      dynOn = on;
      dynGroup.visible = on;
      for (const m of rockyMeshes) {
        if (on) { m.userData.preDyn = m.visible; m.visible = false; } else m.visible = m.userData.preDyn ?? true;
      }
      dynLast.makeScale(0, 0, 0);
    },
    /** Kamera konisi (+ gölge payı) ve görüş mesafesi içindeki kayaları yakın/uzak mesh'lere dağıt */
    updateDynamicRocks(camera) {
      if (!dynOn) return;
      camera.updateMatrixWorld();
      dynPV.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse);
      // Kamera/izdüşüm değişmediyse dağılım aynı kalır
      let same = true;
      for (let k = 0; k < 16; k++) if (Math.abs(dynPV.elements[k] - dynLast.elements[k]) > 1e-5) { same = false; break; }
      if (same) return;
      dynLast.copy(dynPV);
      dynFrustum.setFromProjectionMatrix(dynPV);
      const pl = dynFrustum.planes, cp = camera.position, far = camera.far, nearD = ROCK_LOD[0];
      for (const r of dynRocks) {
        const nm = r.near.instanceMatrix.array, fm = r.far.instanceMatrix.array;
        const nc = r.near.instanceColor.array, fc = r.far.instanceColor.array;
        let nN = 0, nF = 0;
        for (let i = 0; i < r.n; i++) {
          const x = r.cx[i], y = r.cy[i], z = r.cz[i], rad = r.cr[i];
          const d = Math.hypot(x - cp.x, y - cp.y, z - cp.z) - rad;
          if (d > far) continue;
          // Kadraj dışındaki kaya da gölgesini kadraja düşürebilir: koni ~3 m genişletilir
          let out = false;
          for (let k = 0; k < 6; k++) {
            const P = pl[k];
            if (P.normal.x * x + P.normal.y * y + P.normal.z * z + P.constant < -(rad + 3)) { out = true; break; }
          }
          if (out) continue;
          if (d < nearD) { nm.set(r.src.subarray(i * 16, i * 16 + 16), nN * 16); nc.set(r.col.subarray(i * 3, i * 3 + 3), nN * 3); nN++; }
          else { fm.set(r.src.subarray(i * 16, i * 16 + 16), nF * 16); fc.set(r.col.subarray(i * 3, i * 3 + 3), nF * 3); nF++; }
        }
        for (const [m, c] of [[r.near, nN], [r.far, nF]]) {
          m.count = c; m.visible = c > 0;
          if (c) { m.instanceMatrix.needsUpdate = true; m.instanceColor.needsUpdate = true; }
        }
      }
    },
    setCreatureStaticsVisible(enabled) { creatureStatics.visible = !!enabled; },
    /** Uzaklığa göre detay: döşemenin (ya da genel görünümde tüm grubun) en yakın noktası eşiklerin ötesindeyse
     *  seyrek geometri. Su altında sis nedeniyle yakın eşikler, su üstünde uzak eşikler. */
    updateLod(pos, under, pxAngle = 0) {
      // Halı: döşemenin en yakın noktasında bile piksel başına > 0,45 yaprak hücresi düşüyorsa gölgelendirici uzak dala geçer
      // ve yalnız en alt katman(lar)ı çizer. Güvenli pay: dik yamaçta xz türevi en az ~0,7 kat, ekran köşesinde piksel açısı
      // ~0,55 kat küçülür; 0,45 / (0,7 × 0,55) ≈ 1,2.
      for (const t of shellTiles) {
        const far = pxAngle > 0 && SHELL_DENSITY * t.box.distanceToPoint(pos) * pxAngle > 1.2;
        t.mesh.count = far ? SHELL_FAR_LAYERS : SHELLS;
      }
      for (const t of lodTiles) {
        if (!t.mesh.visible || !t.mesh.parent?.visible) continue;
        const near = under ? t.near : t.air, d = t.box.distanceToPoint(pos);
        let k = 0;
        while (k < near.length && d > near[k]) k++;
        const g = t.geos[Math.min(k, t.geos.length - 1)];
        if (t.mesh.geometry !== g) t.mesh.geometry = g;
      }
    },
    get lineBottom() { return lineBottom; }, edit, size: SIZE, map,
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
