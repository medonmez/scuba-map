// Prosedürel 3B deniz canlısı geometrileri (tüm modeller +z yönüne bakar, birim uzunluk ~1 m).
// Her köşede position, normal, uv ve color bulunur (Canvas2D dokularla tam uyumlu).
import * as THREE from 'three';
import { clamp, lerp } from '../util/noise.js';
import { ALL_SPECIES } from './species.js';

const GEO_CACHE = new Map();

function ensureAttrs(g, color) {
  const out = g.index ? g.toNonIndexed() : g.clone();
  const pos = out.attributes.position;
  const n = pos.count;
  if (!out.attributes.normal) out.computeVertexNormals();
  if (!out.attributes.uv) {
    const uv = new Float32Array(n * 2);
    for (let i = 0; i < n; i++) { uv[i * 2] = 0.5; uv[i * 2 + 1] = 0.5; }
    out.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
  }
  if (!color && out.attributes.color) return out;
  color ??= [1, 1, 1];
  const col = new Float32Array(n * 3);
  for (let i = 0; i < n; i++) {
    const c = typeof color === 'function' ? color(pos, i) : color;
    col[i * 3] = c[0]; col[i * 3 + 1] = c[1]; col[i * 3 + 2] = c[2];
  }
  out.setAttribute('color', new THREE.BufferAttribute(col, 3));
  return out;
}

function mergeUV(parts) {
  const list = parts.map(({ geo, matrix, color }) => {
    const g = ensureAttrs(geo, color);
    if (matrix) {
      g.applyMatrix4(matrix);
      if (matrix.determinant() < 0) {
        // Yansıtılan parçanın üçgen yönünü normallerle aynı tut.
        for (const { array, itemSize, count } of Object.values(g.attributes)) {
          for (let i = 0; i < count; i += 3) {
            for (let c = 0; c < itemSize; c++) {
              const a = (i + 1) * itemSize + c, b = (i + 2) * itemSize + c;
              const value = array[a];
              array[a] = array[b];
              array[b] = value;
            }
          }
        }
      }
    }
    return g;
  });
  let total = 0;
  for (const g of list) total += g.attributes.position.count;
  const pos = new Float32Array(total * 3);
  const nor = new Float32Array(total * 3);
  const uv = new Float32Array(total * 2);
  const col = new Float32Array(total * 3);
  let o = 0;
  for (const g of list) {
    const c = g.attributes.position.count;
    pos.set(g.attributes.position.array, o * 3);
    nor.set(g.attributes.normal.array, o * 3);
    uv.set(g.attributes.uv.array, o * 2);
    col.set(g.attributes.color.array, o * 3);
    o += c;
    g.dispose();
  }
  const out = new THREE.BufferGeometry();
  out.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  out.setAttribute('normal', new THREE.BufferAttribute(nor, 3));
  out.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
  out.setAttribute('color', new THREE.BufferAttribute(col, 3));
  out.computeBoundingSphere();
  return out;
}

// İki yüzlü ince yüzgeç / diken üçgenleri üretir: tris = [[[x,y,z,u,v], ...], ...]
function finMesh(tris) {
  const pos = [], uvs = [];
  const pushTri = (a, b, c) => {
    pos.push(a[0], a[1], a[2], b[0], b[1], b[2], c[0], c[1], c[2]);
    uvs.push(a[3], a[4], b[3], b[4], c[3], c[4]);
  };
  for (const [a, b, c] of tris) {
    pushTri(a, b, c);
    pushTri(a, c, b);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  g.computeVertexNormals();
  return g;
}

// Kesit halkalarından (loft) organik gövde üretir:
// rings: [{ z, rx, ry, cy, u }] (ön→arka sıralı)
function loftBody(rings, radSegs = 12) {
  const pos = [], uvs = [];
  const ringPt = (r, k) => {
    const a = (k / radSegs) * Math.PI * 2;
    const x = Math.sin(a) * r.rx;
    const y = (r.cy || 0) + Math.cos(a) * r.ry;
    // v = 1 üst (sırt), v = 0 alt (karın)
    const v = 0.5 + 0.48 * Math.cos(a);
    return [x, y, r.z, r.u, v];
  };
  const push = (p) => { pos.push(p[0], p[1], p[2]); uvs.push(p[3], p[4]); };
  for (let i = 0; i < rings.length - 1; i++) {
    const r0 = rings[i], r1 = rings[i + 1];
    for (let k = 0; k < radSegs; k++) {
      const a = ringPt(r0, k), b = ringPt(r0, k + 1);
      const c = ringPt(r1, k), d = ringPt(r1, k + 1);
      push(a); push(c); push(b);
      push(b); push(c); push(d);
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  g.computeVertexNormals();
  return g;
}

// ---------------------------------------------------------------------------
// 1. Parametrik Balık Gövdesi + Yüzgeçler (tüm standart/balon/külah/iskorpit/aslan türleri)
function buildFish(sp, lo = false) {
  const { height: h, width: w, length: L = 1 } = sp.body;
  const hh = h * 0.5, hw = w * 0.5;
  const shape = sp.shape;
  const parts = [];

  // Gövde kesit profili (t: 0 burun → 1 kuyruk sapı)
  const profile = (t) => {
    if (shape === 'puffer') {
      // Balon balığı: yuvarlak küt burun, dolgun orta, ince kuyruk sapı
      const r = t < 0.35 ? Math.pow(Math.sin((t / 0.35) * Math.PI * 0.5), 0.65)
        : Math.pow(Math.max(0.08, 1 - (t - 0.35) / 0.65), 0.85);
      return [r * hw * 1.15, r * hh, (0.5 - t) * 0.02 * hh];
    }
    if (shape === 'cornet') {
      // Külah balığı: uzun ince boru burun + iğne gövde
      if (t < 0.24) return [hw * (0.28 + t * 1.4), hh * (0.3 + t * 1.4), 0];
      const u = (t - 0.24) / 0.76;
      const r = Math.sin(Math.pow(u, 0.7) * Math.PI * 0.92);
      return [Math.max(hw * 0.16, hw * r), Math.max(hh * 0.16, hh * r), 0];
    }
    if (shape === 'scorpion') {
      // İskorpit: geniş tıknaz baş + hızla daralan arka gövde
      const r = t < 0.32 ? Math.pow(Math.sin((t / 0.32) * Math.PI * 0.5), 0.55)
        : Math.pow(Math.max(0.14, 1 - (t - 0.32) / 0.68), 0.78);
      return [r * hw * (t < 0.4 ? 1.18 : 0.92), r * hh * (t < 0.4 ? 1.05 : 0.9), -0.04 * hh];
    }
    // Klasik hidrodinamik balık kesiti
    const front = sp.body.snout || 0.36;
    const r = t < front
      ? Math.pow(Math.sin((t / front) * Math.PI * 0.5), 0.68)
      : Math.max(0.11, Math.pow(Math.cos(((t - front) / (1 - front)) * Math.PI * 0.48), 0.85));
    const cy = Math.sin(t * Math.PI) * hh * 0.06;
    return [r * hw, r * hh, cy];
  };

  const zStart = shape === 'cornet' ? 0.55 * L : 0.48 * L;
  const zEnd = -0.36 * L;
  const rings = [];
  const N = lo ? 7 : 12;   // uzak görünüm: seyrek halka ve kesit (~%35 üçgen)
  for (let i = 0; i <= N; i++) {
    const t = i / N;
    const [rx, ry, cy] = profile(t);
    const tip = (i === 0 || i === N) ? 0.04 : 1;
    rings.push({ z: lerp(zStart, zEnd, t), rx: rx * tip, ry: ry * tip, cy, u: t * 0.86 });
  }
  parts.push({ geo: loftBody(rings, lo ? 7 : 12), color: [1, 1, 1] });

  // Kuyruk yüzgeci
  const tz = zEnd + 0.03 * L;
  const tailKind = sp.tail || 'fork';
  const tailH = hh * (tailKind === 'lunate' ? 1.55 : tailKind === 'fork' ? 1.32 : 1.08);
  const tailLen = (tailKind === 'filament' ? 0.24 : tailKind === 'lunate' ? 0.26 : 0.22) * L;
  const tailShade = [0.88, 0.88, 0.9];
  if (tailKind === 'fork' || tailKind === 'lunate') {
    const notch = tailKind === 'lunate' ? 0.08 * L : 0.11 * L;
    parts.push({
      geo: finMesh([
        [[0, hh * 0.14, tz, 0.86, 0.58], [0, tailH, tz - tailLen, 0.99, 0.92], [0, 0, tz - notch, 0.93, 0.5]],
        [[0, -hh * 0.14, tz, 0.86, 0.42], [0, 0, tz - notch, 0.93, 0.5], [0, -tailH, tz - tailLen, 0.99, 0.08]],
        [[0, hh * 0.14, tz, 0.86, 0.58], [0, 0, tz - notch, 0.93, 0.5], [0, -hh * 0.14, tz, 0.86, 0.42]],
      ]),
      color: tailShade,
    });
  } else if (tailKind === 'filament') {
    parts.push({
      geo: finMesh([
        [[0, hh * 0.25, tz, 0.86, 0.6], [0, hh * 1.4, tz - 0.12 * L, 0.95, 0.85], [0, 0, tz - 0.08 * L, 0.92, 0.5]],
        [[0, -hh * 0.25, tz, 0.86, 0.4], [0, 0, tz - 0.08 * L, 0.92, 0.5], [0, -hh * 1.4, tz - 0.12 * L, 0.95, 0.15]],
        // Uzun külah balığı kuyruk filamenti
        [[0, 0.004, tz - 0.07 * L, 0.94, 0.5], [0, 0, tz - 0.36 * L, 0.99, 0.5], [0, -0.004, tz - 0.07 * L, 0.94, 0.5]],
      ]),
      color: tailShade,
    });
  } else {
    // Yuvarlak veya kare kuyruk (orfoz, aslan, iskorpit, iskaroz, sokar)
    const tipZ = tz - tailLen;
    const edgeZ = tailKind === 'round' ? tz - tailLen * 0.82 : tipZ;
    parts.push({
      geo: finMesh([
        [[0, hh * 0.22, tz, 0.85, 0.62], [0, tailH * 0.88, edgeZ, 0.97, 0.86], [0, 0, tipZ, 0.99, 0.5]],
        [[0, hh * 0.22, tz, 0.85, 0.62], [0, 0, tipZ, 0.99, 0.5], [0, -hh * 0.22, tz, 0.85, 0.38]],
        [[0, -hh * 0.22, tz, 0.85, 0.38], [0, 0, tipZ, 0.99, 0.5], [0, -tailH * 0.88, edgeZ, 0.97, 0.14]],
      ]),
      color: tailShade,
    });
  }

  // Sırt yüzgeci
  const dKind = sp.dorsal || 'standard';
  const finTint = [0.86, 0.86, 0.88];
  if (dKind === 'lion') {
    // Aslan balığı: 11 uzun yelpaze sırt dikeni!
    const spines = [];
    for (let k = 0; k < 11; k++) {
      const f = k / 10;
      const bz = lerp(0.26 * L, -0.24 * L, f);
      const by = hh * (0.76 - f * 0.32);
      const slen = hh * (1.85 - Math.abs(f - 0.35) * 1.15);
      const tilt = (f - 0.3) * 0.16 * L;
      const sw = 0.014 * L;
      const u = 0.22 + f * 0.55;
      spines.push([[0, by, bz + sw, u, 0.92], [0, by + slen, bz - tilt, u, 0.99], [0, by, bz - sw, u, 0.92]]);
    }
    parts.push({ geo: finMesh(spines), color: [0.95, 0.9, 0.86] });
  } else if (dKind === 'spiny') {
    // İskorpit: testere gibi 7 dikenli sırt tacı
    const spines = [];
    for (let k = 0; k < 7; k++) {
      const f = k / 6;
      const bz = lerp(0.24 * L, -0.22 * L, f);
      const by = hh * (0.78 - f * 0.32);
      const sh = hh * (0.72 - f * 0.24);
      const u = 0.24 + f * 0.48;
      spines.push([[0, by, bz + 0.032 * L, u, 0.88], [0, by + sh, bz - 0.02 * L, u, 0.98], [0, by, bz - 0.032 * L, u, 0.88]]);
    }
    parts.push({ geo: finMesh(spines), color: finTint });
  } else if (dKind === 'double') {
    parts.push({
      geo: finMesh([
        [[0, hh * 0.82, 0.16 * L, 0.32, 0.9], [0, hh * 1.48, 0.04 * L, 0.45, 0.98], [0, hh * 0.72, -0.04 * L, 0.54, 0.9]],
        [[0, hh * 0.66, -0.09 * L, 0.6, 0.9], [0, hh * 1.24, -0.20 * L, 0.7, 0.98], [0, hh * 0.42, -0.29 * L, 0.8, 0.88]],
      ]),
      color: finTint,
    });
  } else if (dKind === 'back') {
    parts.push({
      geo: finMesh([
        [[0, hh * 0.55, -0.10 * L, 0.6, 0.88], [0, hh * 1.25, -0.22 * L, 0.74, 0.98], [0, hh * 0.36, -0.29 * L, 0.82, 0.86]],
      ]),
      color: finTint,
    });
  } else if (dKind === 'long') {
    parts.push({
      geo: finMesh([
        [[0, hh * 0.84, 0.24 * L, 0.26, 0.9], [0, hh * 1.38, 0.08 * L, 0.42, 0.98], [0, hh * 0.68, -0.24 * L, 0.76, 0.88]],
        [[0, hh * 1.38, 0.08 * L, 0.42, 0.98], [0, hh * 1.15, -0.18 * L, 0.68, 0.96], [0, hh * 0.68, -0.24 * L, 0.76, 0.88]],
      ]),
      color: finTint,
    });
  } else {
    parts.push({
      geo: finMesh([
        [[0, hh * 0.82, 0.18 * L, 0.32, 0.9], [0, hh * 1.42, -0.04 * L, 0.52, 0.98], [0, hh * 0.58, -0.22 * L, 0.72, 0.88]],
      ]),
      color: finTint,
    });
  }

  // Anal ve karın yüzgeci
  parts.push({
    geo: finMesh([
      [[0, -hh * 0.56, -0.06 * L, 0.58, 0.14], [0, -hh * 1.12, -0.19 * L, 0.72, 0.04], [0, -hh * 0.36, -0.28 * L, 0.82, 0.16]],
    ]),
    color: [0.84, 0.84, 0.86],
  });

  // Göğüs (pektoral) yüzgeçleri — her iki yanda
  if (shape === 'lionfish') {
    // Aslan balığı: her iki yanda 6'şar ışınlı geniş yelpaze göğüs yüzgeçleri!
    const wings = [];
    for (const side of [-1, 1]) {
      for (let k = 0; k < 6; k++) {
        const a = -0.35 + (k / 5) * 1.25;
        const span = hh * (1.75 - Math.abs(k - 2.5) * 0.18);
        const rx = side * (hw * 0.8 + Math.cos(a) * span);
        const ry = -hh * 0.08 - Math.sin(a) * span * 0.45 + (k - 2.5) * 0.03;
        const rz = 0.14 * L - (k * 0.055 + 0.05) * L;
        wings.push([
          [side * hw * 0.8, -hh * 0.05, 0.18 * L, 0.32, 0.5],
          [rx, ry, rz, 0.48 + k * 0.05, 0.85],
          [side * hw * 0.75, -hh * 0.18, 0.10 * L, 0.38, 0.35],
        ]);
      }
    }
    parts.push({ geo: finMesh(wings), color: [0.96, 0.92, 0.88] });
  } else {
    const pSpan = shape === 'scorpion' ? hh * 1.35 : hh * 0.72;
    const pLen = shape === 'scorpion' ? 0.24 * L : 0.18 * L;
    const pTris = [];
    for (const side of [-1, 1]) {
      pTris.push([
        [side * hw * 0.82, -hh * 0.12, 0.18 * L, 0.32, 0.38],
        [side * (hw * 0.82 + pSpan), -hh * 0.32, 0.18 * L - pLen, 0.46, 0.25],
        [side * hw * 0.72, -hh * 0.34, 0.18 * L - pLen * 0.65, 0.42, 0.22],
      ]);
    }
    parts.push({ geo: finMesh(pTris), color: [0.85, 0.85, 0.88] });
  }

  return mergeUV(parts);
}

// ---------------------------------------------------------------------------
// 2. Müren (Muraena helena): esnek yılan gövde + sürekli sırt yüzgeci + açık çene
function buildMoray() {
  const parts = [];
  const rings = [];
  const N = 16;
  for (let i = 0; i <= N; i++) {
    const t = i / N;
    const z = lerp(0.5, -0.5, t);
    const rx = t < 0.12 ? lerp(0.015, 0.052, t / 0.12) : lerp(0.052, 0.008, (t - 0.12) / 0.88);
    const ry = t < 0.14 ? lerp(0.018, 0.068, t / 0.14) : lerp(0.068, 0.016, (t - 0.14) / 0.86);
    rings.push({ z, rx, ry, cy: 0, u: t });
  }
  parts.push({ geo: loftBody(rings, 10), color: [1, 1, 1] });
  // Sürekli sırt yüzgeci şeridi
  const crest = [];
  for (let i = 1; i < N - 1; i++) {
    const a = rings[i], b = rings[i + 1];
    const h0 = a.ry * 0.85, h1 = b.ry * 0.85;
    crest.push([[0, a.ry * 0.85, a.z, a.u, 0.92], [0, a.ry + h0, a.z, a.u, 0.99], [0, b.ry * 0.85, b.z, b.u, 0.92]]);
    crest.push([[0, a.ry + h0, a.z, a.u, 0.99], [0, b.ry + h1, b.z, b.u, 0.99], [0, b.ry * 0.85, b.z, b.u, 0.92]]);
  }
  parts.push({ geo: finMesh(crest), color: [0.92, 0.88, 0.72] });
  // Hafif açık alt çene
  const jaw = new THREE.ConeGeometry(0.032, 0.13, 8);
  jaw.rotateX(Math.PI * 0.56);
  jaw.translate(0, -0.025, 0.46);
  parts.push({ geo: jaw, color: [0.85, 0.78, 0.65] });
  return mergeUV(parts);
}

// ---------------------------------------------------------------------------
// 3. Ahtapot (Octopus vulgaris): kubbe manto + çıkık gözler + 8 kıvrımlı kol
function buildOctopus() {
  const parts = [];
  // Manto kubbesi (arkaya hafif yatık)
  const mantle = new THREE.SphereGeometry(0.18, 16, 12);
  mantle.scale(0.85, 0.9, 1.35);
  mantle.rotateX(0.35);
  mantle.translate(0, 0.16, -0.08);
  parts.push({ geo: mantle, color: [1, 1, 1] });

  // İki çıkık göz
  for (const s of [-1, 1]) {
    const eye = new THREE.SphereGeometry(0.038, 10, 8);
    eye.translate(s * 0.085, 0.14, 0.08);
    parts.push({ geo: eye, color: [1.0, 0.9, 0.55] });
    const pupil = new THREE.SphereGeometry(0.02, 8, 6);
    pupil.scale(1.2, 0.5, 1.2);
    pupil.translate(s * 0.095, 0.145, 0.11);
    parts.push({ geo: pupil, color: [0.06, 0.06, 0.06] });
  }

  // 8 kıvrımlı dokunaç kolu
  for (let k = 0; k < 8; k++) {
    const ang = (k / 8) * Math.PI * 2 + 0.35;
    const pts = [];
    for (let j = 0; j <= 6; j++) {
      const f = j / 6;
      const r = 0.06 + f * 0.44;
      const curl = Math.sin(f * Math.PI * 1.3 + k * 0.9) * 0.09 * f;
      const a = ang + curl;
      const y = lerp(0.05, -0.02, f) + Math.sin(f * Math.PI) * 0.04;
      pts.push(new THREE.Vector3(Math.cos(a) * r, y, Math.sin(a) * r));
    }
    const curve = new THREE.CatmullRomCurve3(pts);
    const tube = new THREE.TubeGeometry(curve, 10, 0.032, 6, false);
    // Uca doğru incelt
    const tp = tube.attributes.position;
    for (let i = 0; i < tp.count; i++) {
      const vx = tp.getX(i), vy = tp.getY(i), vz = tp.getZ(i);
      const d = clamp(Math.hypot(vx, vz) / 0.52, 0, 1);
      const cPt = curve.getPoint(d);
      const shrink = lerp(1.0, 0.22, d);
      tp.setXYZ(i, cPt.x + (vx - cPt.x) * shrink, cPt.y + (vy - cPt.y) * shrink, cPt.z + (vz - cPt.z) * shrink);
    }
    tube.computeVertexNormals();
    parts.push({ geo: tube, color: [0.95, 0.92, 0.88] });
  }
  return mergeUV(parts);
}

// ---------------------------------------------------------------------------
// 4. Dikenli Vatoz (Dasyatis pastinaca): elmas kanat diski + gözler + kamçı kuyruk
function buildRay() {
  const parts = [];
  // Elmas disk: ızgara (x: -0.45..0.45, z: -0.35..0.38)
  const NX = 14, NZ = 12;
  const discPos = [], discUV = [];
  const sampleDisc = (ix, iz, top) => {
    const u = ix / NX, v = iz / NZ; // u: sol→sağ, v: ön→arka
    const sx = (u - 0.5) * 2; // -1..1
    const sz = (v - 0.5) * 2; // -1..1
    const x = sx * 0.46 * (1 - Math.abs(sz) * 0.82);
    const z = lerp(0.36, -0.34, v);
    const r = Math.min(1, Math.hypot(sx, sz));
    const thick = Math.max(0.004, Math.pow(1 - r, 1.4) * 0.068);
    const y = top ? thick : -thick * 0.35;
    return [x, y, z, v, 0.5 + sx * 0.45];
  };
  const push = (p) => { discPos.push(p[0], p[1], p[2]); discUV.push(p[3], p[4]); };
  for (let iz = 0; iz < NZ; iz++) for (let ix = 0; ix < NX; ix++) {
    const a = sampleDisc(ix, iz, true), b = sampleDisc(ix + 1, iz, true);
    const c = sampleDisc(ix, iz + 1, true), d = sampleDisc(ix + 1, iz + 1, true);
    push(a); push(b); push(c); push(b); push(d); push(c);
    const a2 = sampleDisc(ix, iz, false), b2 = sampleDisc(ix + 1, iz, false);
    const c2 = sampleDisc(ix, iz + 1, false), d2 = sampleDisc(ix + 1, iz + 1, false);
    push(a2); push(c2); push(b2); push(b2); push(c2); push(d2);
  }
  const disc = new THREE.BufferGeometry();
  disc.setAttribute('position', new THREE.Float32BufferAttribute(discPos, 3));
  disc.setAttribute('uv', new THREE.Float32BufferAttribute(discUV, 2));
  disc.computeVertexNormals();
  parts.push({ geo: disc, color: (p, i) => (p.getY(i) >= 0 ? [1, 1, 1] : [1.35, 1.32, 1.24]) });

  // Üst göz çıkıntıları
  for (const s of [-1, 1]) {
    const eye = new THREE.SphereGeometry(0.022, 8, 6);
    eye.translate(s * 0.055, 0.055, 0.14);
    parts.push({ geo: eye, color: [0.35, 0.32, 0.25] });
  }
  // Uzun ince kamçı kuyruk (-z boyunca)
  const tail = new THREE.ConeGeometry(0.018, 0.68, 7);
  tail.rotateX(-Math.PI / 2);
  tail.translate(0, 0.008, -0.62);
  parts.push({ geo: tail, color: [0.75, 0.72, 0.65] });
  return mergeUV(parts);
}

// ---------------------------------------------------------------------------
// 5. Böcek / Dikenli Istakoz (Palinurus elephas): bölümlü kabuk + bacaklar + 2 uzun anten
function buildLobster() {
  const parts = [];
  // Karapaks + 6 kuyruk segmenti
  const rings = [];
  const N = 12;
  for (let i = 0; i <= N; i++) {
    const t = i / N;
    const z = lerp(0.32, -0.44, t);
    const seg = t > 0.38 ? 1 + 0.08 * Math.sin(t * 42) : 1;
    const rx = (t < 0.35 ? lerp(0.04, 0.11, t / 0.35) : lerp(0.105, 0.042, (t - 0.35) / 0.65)) * seg;
    const ry = (t < 0.35 ? lerp(0.035, 0.095, t / 0.35) : lerp(0.088, 0.03, (t - 0.35) / 0.65)) * seg;
    rings.push({ z, rx, ry, cy: 0.05, u: t });
  }
  parts.push({ geo: loftBody(rings, 10), color: [1, 1, 1] });
  // Kuyruk yelpazesi
  parts.push({
    geo: finMesh([
      [[0, 0.04, -0.42, 0.9, 0.5], [-0.11, 0.02, -0.56, 0.99, 0.8], [0.11, 0.02, -0.56, 0.99, 0.2]],
    ]),
    color: [0.95, 0.82, 0.65],
  });
  // İki uzun öne uzanan kırmızı-turuncu anten (Böcek'in imzası!)
  for (const s of [-1, 1]) {
    const curve = new THREE.CatmullRomCurve3([
      new THREE.Vector3(s * 0.04, 0.08, 0.30),
      new THREE.Vector3(s * 0.14, 0.16, 0.56),
      new THREE.Vector3(s * 0.28, 0.18, 0.84),
    ]);
    parts.push({ geo: new THREE.TubeGeometry(curve, 8, 0.009, 5, false), color: [1.0, 0.58, 0.32] });
    // 4 bacak çifti
    for (let k = 0; k < 4; k++) {
      const z = 0.20 - k * 0.11;
      const leg = new THREE.CatmullRomCurve3([
        new THREE.Vector3(s * 0.08, 0.04, z),
        new THREE.Vector3(s * 0.18, 0.06, z - 0.02),
        new THREE.Vector3(s * 0.21, -0.02, z - 0.05),
      ]);
      parts.push({ geo: new THREE.TubeGeometry(leg, 5, 0.011, 5, false), color: [0.92, 0.48, 0.28] });
    }
  }
  return mergeUV(parts);
}

// ---------------------------------------------------------------------------
// 6. Kalamar (Loligo vulgaris): konik manto + elmas yan yüzgeçler + gözler + dokunaçlar
function buildSquid() {
  const parts = [];
  const rings = [];
  const N = 10;
  for (let i = 0; i <= N; i++) {
    const t = i / N;
    const z = lerp(0.5, -0.18, t);
    const r = t < 0.65 ? Math.pow(Math.sin((t / 0.65) * Math.PI * 0.5), 0.72) * 0.088 : lerp(0.088, 0.065, (t - 0.65) / 0.35);
    rings.push({ z, rx: r, ry: r * 0.92, cy: 0, u: t * 0.75 });
  }
  parts.push({ geo: loftBody(rings, 10), color: [1, 1, 1] });
  // Elmas yan yüzgeçler (manto ucunda)
  parts.push({
    geo: finMesh([
      [[0, 0, 0.48, 0.04, 0.5], [0.16, 0, 0.28, 0.3, 0.9], [0, 0, 0.12, 0.45, 0.5]],
      [[0, 0, 0.48, 0.04, 0.5], [0, 0, 0.12, 0.45, 0.5], [-0.16, 0, 0.28, 0.3, 0.1]],
    ]),
    color: [0.98, 0.9, 0.9],
  });
  // İri koyu gözler
  for (const s of [-1, 1]) {
    const eye = new THREE.SphereGeometry(0.028, 8, 6);
    eye.translate(s * 0.058, 0.01, -0.16);
    parts.push({ geo: eye, color: [0.08, 0.1, 0.14] });
  }
  // Arkada uzanan 8 dokunaç
  for (let k = 0; k < 8; k++) {
    const a = (k / 8) * Math.PI * 2;
    const len = k % 4 === 0 ? 0.36 : 0.24;
    const tCone = new THREE.ConeGeometry(0.014, len, 5);
    tCone.rotateX(-Math.PI / 2);
    tCone.translate(Math.cos(a) * 0.036, Math.sin(a) * 0.032, -0.18 - len * 0.5);
    parts.push({ geo: tCone, color: [0.96, 0.86, 0.86] });
  }
  return mergeUV(parts);
}

// ---------------------------------------------------------------------------
// 7. Caretta caretta: aynı kabuk, kafa ve paletler editörde ve dalışta kullanılır.
let turtle;
export function turtleParts() {
  if (turtle) return turtle;
  const shell = new THREE.SphereGeometry(1, 40, 24);
  const pos = shell.attributes.position, uv = shell.attributes.uv;
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i), y = pos.getY(i), z = pos.getZ(i);
    const width = 0.37 * (1 + 0.21 * z);
    const rim = (1 - Math.abs(y)) ** 5 * 0.008 * Math.cos(24 * Math.atan2(x, z));
    const height = y > 0 ? y * (0.185 - 0.02 * z) : y * 0.034;
    pos.setXYZ(i, x * (width + rim), height, z * (0.50 + rim));
    uv.setXY(i, 0.5 - z * 0.48, 0.75 + x * 0.24);
  }
  shell.computeVertexNormals();

  function oval(center, radii, color, detail = 16) {
    const geo = new THREE.SphereGeometry(1, detail, Math.ceil(detail * 0.6));
    const coords = geo.attributes.uv;
    for (let i = 0; i < coords.count; i++) {
      if (color) coords.setXY(i, 0.91, 0.25);
      else coords.setXY(i, 0.016 + coords.getX(i) * 0.70, 0.017 + coords.getY(i) * 0.465);
    }
    geo.scale(...radii);
    geo.translate(...center);
    return { geo, color };
  }

  const bodyParts = [
    { geo: shell },
    oval([0, -0.033, 0.014], [0.317, 0.081, 0.441], [0.66, 0.47, 0.22], 28),
    oval([0, -0.013, 0.445], [0.088, 0.066, 0.156]),
    oval([0, 0.020, 0.579], [0.120, 0.089, 0.143], null, 24),
    oval([0, -0.032, 0.615], [0.094, 0.043, 0.107], [0.47, 0.31, 0.15]),
    oval([0, 0.004, 0.688], [0.060, 0.043, 0.049], [0.31, 0.18, 0.087]),
    oval([0, -0.046, -0.472], [0.036, 0.026, 0.100]),
  ];
  const mouth = new THREE.CatmullRomCurve3([
    [-0.107, -0.020, 0.604], [-0.079, -0.030, 0.680], [0, -0.032, 0.726],
    [0.079, -0.030, 0.680], [0.107, -0.020, 0.604],
  ].map((p) => new THREE.Vector3(...p)));
  const mouthGeo = new THREE.TubeGeometry(mouth, 20, 0.003, 5, false);
  const mouthUV = mouthGeo.attributes.uv;
  for (let i = 0; i < mouthUV.count; i++) mouthUV.setXY(i, 0.91, 0.25);
  bodyParts.push({ geo: mouthGeo, color: [0.085, 0.042, 0.019] });
  for (const s of [1, -1]) {
    bodyParts.push(
      oval([s * 0.102, 0.043, 0.636], [0.024, 0.027, 0.030], [0.32, 0.19, 0.09], 12),
      oval([s * 0.119, 0.046, 0.642], [0.013, 0.018, 0.019], [0.034, 0.023, 0.016], 12),
      oval([s * 0.034, 0.038, 0.716], [0.008, 0.006, 0.006], [0.061, 0.035, 0.017], 10),
    );
  }
  const body = mergeUV(bodyParts);
  for (const { geo } of bodyParts) geo.dispose();

  function flipper(length, width, sweep) {
    const geo = new THREE.SphereGeometry(1, 24, 12);
    const p = geo.attributes.position, coords = geo.attributes.uv;
    for (let i = 0; i < p.count; i++) {
      const u = (p.getX(i) + 1) * 0.5, y = p.getY(i), z = p.getZ(i);
      p.setXYZ(i, u * length - 0.05, y * (0.038 - u * 0.028) - u ** 2 * 0.051,
        z * width * (1 - 0.59 * u) - sweep * u ** 1.5);
      coords.setXY(i, 0.04 + u * 0.64, 0.24 + 0.19 * z);
    }
    geo.computeVertexNormals();
    const fin = ensureAttrs(geo, (p, i) => p.getY(i) < -0.015 ? [0.91, 0.88, 0.77] : [1, 1, 1]);
    geo.dispose();
    return fin;
  }
  const front = flipper(0.64, 0.154, 0.30), rear = flipper(0.29, 0.108, 0.20);
  const fins = [[1, front, 0.26, 0.25], [-1, front, 0.26, 0.25],
    [1, rear, 0.19, -0.32], [-1, rear, 0.19, -0.32]].map(([side, geo, x, z]) => ({
    geo, side, x: x * side, y: -0.035, z,
  }));
  turtle = { body, fins };
  return turtle;
}

function buildTurtleGeo() {
  const { body, fins } = turtleParts();
  return mergeUV([{ geo: body }, ...fins.map(({ geo, side, x, y, z }) => ({
    geo,
    matrix: new THREE.Matrix4().makeScale(side, 1, 1).setPosition(x, y, z),
  }))]);
}

/** Tür geometrisi (önbellekli). lo: sürü balıklarının uzak görünüm sürümü (aynı biçim, seyrek ağ; diğer biçimlerde tam geometri) */
export function speciesGeometry(id, lo = false) {
  const key = lo ? id + ':lo' : id;
  if (GEO_CACHE.has(key)) return GEO_CACHE.get(key);
  const sp = ALL_SPECIES[id];
  if (!sp) return null;
  if (lo && ['moray', 'octopus', 'ray', 'lobster', 'squid', 'turtle'].includes(sp.shape)) return speciesGeometry(id);
  let geo;
  if (sp.shape === 'moray') geo = buildMoray();
  else if (sp.shape === 'octopus') geo = buildOctopus();
  else if (sp.shape === 'ray') geo = buildRay();
  else if (sp.shape === 'lobster') geo = buildLobster();
  else if (sp.shape === 'squid') geo = buildSquid();
  else if (sp.shape === 'turtle') geo = buildTurtleGeo();
  else geo = buildFish(sp, lo);
  GEO_CACHE.set(key, geo);
  return geo;
}
