// Ayrıntılı prosedürel nesne modelleri: kırık yüzlü kayalar, mercanlar, Akdeniz canlıları ve kalıntılar.
// Tümü yerel birim ölçekte, tabanı y≈0'da; renkler köşe rengi olarak (doku ve örnek rengiyle çarpılır).
import * as THREE from 'three';
import { mergeVertices, mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { merge, mat, branch, lumpySphere } from '../util/geom.js';
import { smoothstep, lerp, clamp } from '../util/noise.js';

const TAU = Math.PI * 2;
const V = (x, y, z) => new THREE.Vector3(x, y, z);

// 3B değer gürültüsü (kaya biçimi için)
function h3(x, y, z, s) {
  let h = Math.imul(x | 0, 0x27d4eb2d) ^ Math.imul(y | 0, 0x165667b1) ^ Math.imul(z | 0, 0x85ebca6b) ^ Math.imul(s | 0, 0xc2b2ae35);
  h = Math.imul(h ^ (h >>> 15), 0x2c1b3c6d); h = Math.imul(h ^ (h >>> 12), 0x297a2d39); h ^= h >>> 15;
  return (h >>> 0) / 4294967296;
}
function n3(x, y, z, s) {
  const ix = Math.floor(x), iy = Math.floor(y), iz = Math.floor(z);
  const fx = x - ix, fy = y - iy, fz = z - iz;
  const u = fx * fx * (3 - 2 * fx), v = fy * fy * (3 - 2 * fy), w = fz * fz * (3 - 2 * fz);
  const c = (a, b, d) => h3(ix + a, iy + b, iz + d, s);
  const x00 = lerp(c(0, 0, 0), c(1, 0, 0), u), x10 = lerp(c(0, 1, 0), c(1, 1, 0), u);
  const x01 = lerp(c(0, 0, 1), c(1, 0, 1), u), x11 = lerp(c(0, 1, 1), c(1, 1, 1), u);
  return lerp(lerp(x00, x10, v), lerp(x01, x11, v), w);
}
function fbm3(x, y, z, oct, s) {
  let sum = 0, a = 0.5, f = 1, n = 0;
  for (let o = 0; o < oct; o++) { sum += a * n3(x * f, y * f, z * f, s + o * 17); n += a; a *= 0.5; f *= 2.03; }
  return sum / n;
}
const tipColor = (lo, hi, h0, h1) => (p, i) => { const t = smoothstep(h0, h1, p.getY(i)); return [lerp(lo[0], hi[0], t), lerp(lo[1], hi[1], t), lerp(lo[2], hi[2], t)]; };
function setColors(g, fn) {
  const p = g.attributes.position, c = new Float32Array(p.count * 3);
  for (let i = 0; i < p.count; i++) { const v = fn(p.getX(i), p.getY(i), p.getZ(i), i); c[i * 3] = v[0]; c[i * 3 + 1] = v[1]; c[i * 3 + 2] = v[2]; }
  g.setAttribute('color', new THREE.BufferAttribute(c, 3));
  return g;
}

/** Kırık yüzlü kaya; userData.lod: aynı biçimin seyrek ağlı sürümü (uzak görünüm, aynı rastgele sayılarla) */
function rockGeo(rnd, opts = {}) {
  const seq = [];
  const g = rockGeoRaw(() => { const v = rnd(); seq.push(v); return v; }, opts);
  let i = 0;
  g.userData.lod = [rockGeoRaw(() => seq[i++], { ...opts, detail: 3 })];
  return g;
}
/** Kırık yüzlü kaya: gürültüyle bozulmuş elipsoit + rastgele düzlem kesikleri (fay yüzeyleri) + düz taban */
function rockGeoRaw(rnd, { detail = 6, sx = 1, sy = 0.62, sz = 0.88, cuts = 4, rough = 0.3, bottom = -0.32 } = {}) {
  let g = new THREE.IcosahedronGeometry(1, detail);
  g.deleteAttribute('normal'); g.deleteAttribute('uv');
  g = mergeVertices(g);
  const p = g.attributes.position, s = Math.floor(rnd() * 1e5);
  const planes = [];
  for (let k = 0; k < cuts; k++) {
    const a = rnd() * TAU, e = -0.15 + rnd() * 1.2;
    const n = V(Math.cos(a) * Math.cos(e), Math.sin(e), Math.sin(a) * Math.cos(e)).normalize();
    planes.push({ n, d: (0.48 + rnd() * 0.3) * (Math.abs(n.x) * sx + Math.abs(n.y) * sy + Math.abs(n.z) * sz) });
  }
  const col = new Float32Array(p.count * 3);
  for (let i = 0; i < p.count; i++) {
    const x = p.getX(i), y = p.getY(i), z = p.getZ(i);
    const f = fbm3(x * 1.4 + 3, y * 1.4, z * 1.4, 4, s), rg = 1 - Math.abs(n3(x * 3.4, y * 3.4, z * 3.4, s + 5) * 2 - 1);
    const r = 1 + rough * (f - 0.5) * 1.9 + 0.07 * rg;
    let X = x * r * sx, Y = y * r * sy, Z = z * r * sz;
    for (const pl of planes) {
      const d = X * pl.n.x + Y * pl.n.y + Z * pl.n.z;
      if (d > pl.d) { const k = (d - pl.d) * 0.95; X -= pl.n.x * k; Y -= pl.n.y * k; Z -= pl.n.z * k; }
    }
    if (Y < bottom) Y = bottom + (Y - bottom) * 0.12;
    const wide = 1 + 0.2 * (1 - smoothstep(bottom, bottom + 0.55 * sy, Y));   // oturmuş taban: alt kısım daha geniş, sarkma yok
    X *= wide; Z *= wide;
    p.setXYZ(i, X, Y, Z);
    const ao = (0.5 + 0.5 * smoothstep(bottom, bottom + 0.6 * sy, Y)) * (0.8 + 0.35 * clamp((r - 0.82) / 0.35, 0, 1));
    col[i * 3] = col[i * 3 + 1] = col[i * 3 + 2] = ao;
  }
  g.setAttribute('color', new THREE.BufferAttribute(col, 3));
  g.translate(0, -bottom * 0.4, 0);   // taban zemine gömülür (pürüzlü zeminde boşluk kalmasın)
  g.computeVertexNormals();
  g.computeBoundingSphere();
  return g;
}

function branchingGeo(rnd) {
  const parts = [];
  const grow = (p, dir, len, r, depth) => {
    const q = p.clone().addScaledVector(dir, len);
    parts.push({ geo: branch(p, q, r, r * 0.8, 6) });
    if (depth === 0) { const tip = new THREE.SphereGeometry(r * 0.85, 6, 4); tip.translate(q.x, q.y, q.z); parts.push({ geo: tip }); return; }
    const n = 2 + (rnd() < 0.35 ? 1 : 0);
    for (let k = 0; k < n; k++) {
      const d = dir.clone().add(V((rnd() - 0.5) * 1.0, 0.3 + rnd() * 0.35, (rnd() - 0.5) * 1.0)).normalize();
      grow(q, d, len * (0.68 + rnd() * 0.16), r * 0.76, depth - 1);
    }
  };
  for (let t = 0; t < 6; t++) {
    const a = (t / 6) * TAU + rnd() * 0.6;
    grow(V(Math.cos(a) * 0.05, 0, Math.sin(a) * 0.05), V(Math.cos(a) * 0.55, 1, Math.sin(a) * 0.55).normalize(), 0.2 + rnd() * 0.08, 0.05, 3);
  }
  return merge(parts.map((p) => ({ ...p, color: tipColor([0.72, 0.72, 0.72], [1.2, 1.18, 1.12], 0.15, 0.75) })));
}

function tableGeo(rnd) {
  const prof = [[0.001, 0.5], [0.45, 0.52], [0.82, 0.545], [0.98, 0.535], [1.03, 0.505], [0.96, 0.47], [0.62, 0.445], [0.26, 0.41], [0.13, 0.33], [0.11, 0.12], [0.15, 0.0]].map(([r, h]) => new THREE.Vector2(r, h));
  const g = new THREE.LatheGeometry(prof, 56);
  const p = g.attributes.position, p1 = rnd() * TAU, p2 = rnd() * TAU;
  for (let i = 0; i < p.count; i++) {
    const x = p.getX(i), y = p.getY(i), z = p.getZ(i), rr = Math.hypot(x, z), a = Math.atan2(z, x);
    if (rr < 0.2) continue;
    const k = 1 + 0.11 * Math.sin(3 * a + p1) + 0.05 * Math.sin(7 * a + p2) + 0.025 * Math.sin(13 * a);
    p.setXYZ(i, x * k, y - 0.035 * rr * rr * (1 + Math.sin(5 * a + p2)), z * k);
  }
  g.computeVertexNormals();
  const nn = g.attributes.normal;   // tepe kutbundaki bozuk normaller (koyu leke) yukarı baksın
  for (let i = 0; i < p.count; i++) if (Math.hypot(p.getX(i), p.getZ(i)) < 0.05 && p.getY(i) > 0.45) nn.setXYZ(i, 0, 1, 0);
  return merge([{ geo: g, color: (pp, i) => { const t = smoothstep(0.3, 0.52, pp.getY(i)); const v = lerp(0.7, 1.12, t); return [v, v, v]; } }]);
}

function spongeGeo(rnd) {
  const pts = [];
  for (let i = 0; i <= 12; i++) { const t = i / 12; pts.push(new THREE.Vector2(0.27 + Math.sin(t * 2.6) * 0.2 - t * 0.02, t * 0.95)); }
  pts.push(new THREE.Vector2(0.27, 0.985), new THREE.Vector2(0.23, 0.98));
  for (let i = 12; i >= 2; i--) { const t = i / 12; pts.push(new THREE.Vector2(0.2 + Math.sin(t * 2.6) * 0.16, t * 0.93)); }
  const g = new THREE.LatheGeometry(pts, 40);
  const p = g.attributes.position, ph = rnd() * TAU;
  for (let i = 0; i < p.count; i++) {
    const x = p.getX(i), y = p.getY(i), z = p.getZ(i), a = Math.atan2(z, x);
    const k = 1 + 0.05 * Math.pow(0.5 + 0.5 * Math.cos(a * 9 + ph + y * 2), 2) + 0.03 * (n3(x * 6, y * 6, z * 6, 9) - 0.5);
    p.setXYZ(i, x * k, y, z * k);
  }
  g.computeVertexNormals();
  return merge([{ geo: g, color: (pp, i) => { const y = pp.getY(i); const ins = Math.hypot(pp.getX(i), pp.getZ(i)) < 0.2 + y * 0.27 ? 0.42 : 1; const v = ins * (0.85 + 0.2 * smoothstep(0, 0.9, y)); return [v, v, v]; } }]);
}

function fanGeo(rnd) {
  const parts = [];
  const grow = (p, ang, len, r, depth) => {
    const q = V(p.x + Math.sin(ang) * len, p.y + Math.cos(ang) * len, (rnd() - 0.5) * 0.04);
    parts.push({ geo: branch(p, q, r, r * 0.75, 4) });
    if (depth > 0) {
      grow(q, ang - 0.22 - rnd() * 0.35, len * 0.8, r * 0.74, depth - 1);
      grow(q, ang + 0.22 + rnd() * 0.35, len * 0.8, r * 0.74, depth - 1);
    }
  };
  grow(V(0, 0, 0), 0, 0.24, 0.032, 6);
  return merge(parts.map((p) => ({ ...p, color: tipColor([0.78, 0.78, 0.78], [1.12, 1.1, 1.1], 0, 1.3) })));
}

// --- Akdeniz canlıları ---
function pinnaGeo(rnd) {
  const g = new THREE.CylinderGeometry(0.17, 0.012, 0.72, 24, 10);
  g.translate(0, 0.36 - 0.14, 0);
  const p = g.attributes.position, s = Math.floor(rnd() * 1e4);
  for (let i = 0; i < p.count; i++) {
    let x = p.getX(i), y = p.getY(i), z = p.getZ(i);
    const k = 1 + 0.05 * Math.sin(y * 46) * smoothstep(-0.1, 0.4, y);
    x *= k; z *= 0.3 * k;
    if (y > 0.57) y += (n3(x * 30, 0, z * 30, s) - 0.5) * 0.05;
    p.setXYZ(i, x, y, z);
  }
  g.computeVertexNormals();
  return merge([{ geo: g, color: (pp, i) => { const y = pp.getY(i); const v = lerp(0.6, 1.1, smoothstep(-0.1, 0.55, y)) * (0.92 + 0.12 * Math.sin(pp.getX(i) * 90)); return [v, v * 0.96, v * 0.9]; } }]);
}

function urchinGeo(rnd) {
  const body = new THREE.SphereGeometry(0.055, 14, 10); body.scale(1, 0.72, 1); body.translate(0, 0.035, 0);
  const parts = [{ geo: body, color: [0.7, 0.7, 0.7] }];
  const n = 80, ga = Math.PI * (3 - Math.sqrt(5));
  for (let k = 0; k < n; k++) {
    const y = 1 - (k / (n - 1)) * 1.25, r = Math.sqrt(Math.max(0, 1 - y * y)), a = k * ga;
    const d = V(Math.cos(a) * r, y, Math.sin(a) * r).normalize();
    if (d.y < -0.25) continue;
    const L = 0.06 + rnd() * 0.05, base = V(d.x * 0.05, 0.035 + d.y * 0.036, d.z * 0.05);
    parts.push({ geo: branch(base, base.clone().addScaledVector(d, L), 0.0035, 0.0004, 4), color: [1, 1, 1] });
  }
  return merge(parts);
}

function starfishGeo() {
  const sh = new THREE.Shape();
  for (let k = 0; k <= 160; k++) {
    const t = (k / 160) * TAU, r = 0.035 + 0.09 * Math.pow(0.5 + 0.5 * Math.cos(5 * t), 2.4);
    if (k === 0) sh.moveTo(Math.cos(t) * r, Math.sin(t) * r); else sh.lineTo(Math.cos(t) * r, Math.sin(t) * r);
  }
  const g = new THREE.ExtrudeGeometry(sh, { depth: 0.008, bevelEnabled: true, bevelThickness: 0.012, bevelSize: 0.012, bevelSegments: 3, curveSegments: 1 });
  g.rotateX(-Math.PI / 2); g.translate(0, 0.012, 0);
  const p = g.attributes.position;
  for (let i = 0; i < p.count; i++) { const r = Math.hypot(p.getX(i), p.getZ(i)); p.setY(i, p.getY(i) * (1.3 - r * 4) - r * r * 0.4); }
  g.computeVertexNormals();
  return merge([{ geo: g, color: (pp, i) => { const v = 0.8 + 0.35 * smoothstep(0, 0.03, pp.getY(i)); return [v, v, v]; } }]);
}

function anemoneGeo(rnd) {
  const col = new THREE.CylinderGeometry(0.042, 0.055, 0.06, 16); col.translate(0, 0.03, 0);
  const parts = [{ geo: col, color: [0.55, 0.5, 0.45] }];
  for (let k = 0; k < 44; k++) {
    const a = (k / 44) * TAU + rnd() * 0.2, rr = 0.012 + (k % 3) * 0.012;
    const out = V(Math.cos(a), 0, Math.sin(a));
    const b = V(out.x * rr, 0.06, out.z * rr);
    const m = b.clone().addScaledVector(out, 0.04 + rnd() * 0.03).add(V(0, 0.05 + rnd() * 0.03, 0));
    const t = m.clone().addScaledVector(out, 0.03 + rnd() * 0.03).add(V((rnd() - 0.5) * 0.03, 0.02 + rnd() * 0.04, (rnd() - 0.5) * 0.03));
    parts.push({ geo: branch(b, m, 0.006, 0.0045, 4) }, { geo: branch(m, t, 0.0045, 0.0015, 4) });
  }
  return merge(parts.map((p) => ({ ...p, color: p.color || tipColor([0.6, 0.6, 0.6], [1.25, 1.25, 1.25], 0.06, 0.16) })));
}

function fanwormGeo(rnd) {
  const parts = [{ geo: branch(V(0, -0.05, 0), V(0.015, 0.32, 0), 0.013, 0.011, 8), color: [0.55, 0.5, 0.42] }];
  const top = V(0.015, 0.32, 0);
  for (let k = 0; k < 40; k++) {
    const t = k / 40, a = t * TAU * 1.7, rr = 0.006 + t * 0.012;
    const b = V(top.x + Math.cos(a) * rr, top.y + t * 0.025, top.z + Math.sin(a) * rr);
    const tip = V(b.x + Math.cos(a) * (0.07 + rnd() * 0.02), b.y + 0.09 + rnd() * 0.03, b.z + Math.sin(a) * (0.07 + rnd() * 0.02));
    parts.push({ geo: branch(b, tip, 0.0025, 0.001, 3), color: (pp, i) => { const d = pp.getY(i) - top.y; const band = Math.sin(d * 120) > 0.2 ? 1.25 : 0.7; return [band, band, band]; } });
  }
  return merge(parts);
}

function cucumberGeo(rnd) {
  let g = new THREE.CapsuleGeometry(0.045, 0.22, 6, 14);
  g.deleteAttribute('uv'); g.deleteAttribute('normal');
  g = mergeVertices(g);
  g.rotateZ(Math.PI / 2); g.scale(1, 0.75, 1.05);
  const p = g.attributes.position, s = Math.floor(rnd() * 1e4);
  for (let i = 0; i < p.count; i++) {
    const x = p.getX(i), y = p.getY(i), z = p.getZ(i), up = y > -0.01 ? 1 : 0.3;
    const b = Math.pow(Math.max(0, n3(x * 45, y * 45, z * 45, s) - 0.62) / 0.38, 2) * 0.012 * up;
    const l = Math.hypot(y, z) || 1;
    p.setXYZ(i, x, y + (y / l) * b, z + (z / l) * b);
  }
  g.translate(0, 0.032, 0);
  g.computeVertexNormals();
  return setColors(g.toNonIndexed(), (x, y) => { const v = lerp(0.6, 1.05, smoothstep(-0.02, 0.06, y)); return [v, v, v]; });
}

// --- Kalıntılar ---
function anchorGeo() {
  const parts = [];
  parts.push({ geo: branch(V(-0.8, 0.07, 0), V(0.72, 0.07, 0), 0.045, 0.04, 10) });
  const ring = new THREE.TorusGeometry(0.1, 0.02, 8, 18); ring.translate(-0.9, 0.07, 0);
  parts.push({ geo: ring });
  parts.push({ geo: branch(V(-0.66, 0.05, 0), V(-0.66, 0.05, 0.62), 0.036, 0.022, 8) }, { geo: branch(V(-0.66, 0.05, 0), V(-0.66, 0.05, -0.62), 0.036, 0.022, 8) });
  const arm = new THREE.TorusGeometry(0.5, 0.042, 8, 22, Math.PI * 0.88);
  arm.rotateZ(-Math.PI * 0.44); arm.translate(0.25, 0.07, 0);
  parts.push({ geo: arm });
  for (const sgn of [1, -1]) {
    const a = sgn * Math.PI * 0.44, tx = 0.25 + Math.cos(a) * 0.5, ty = 0.07 + Math.sin(a) * 0.5;
    const fl = new THREE.ConeGeometry(0.13, 0.24, 3); fl.scale(1, 1, 0.3);
    fl.rotateZ(a - Math.PI / 2 + sgn * 0.5);   // kol ucunda, dışa ve geriye bakan pençe
    fl.translate(tx - 0.04, ty - sgn * 0.04, 0);
    parts.push({ geo: fl });
  }
  const g = merge(parts.map((p) => ({ ...p, color: (pp, i) => { const v = 0.75 + 0.35 * n3(pp.getX(i) * 9, pp.getY(i) * 9, pp.getZ(i) * 9, 3); return [v, v, v]; } })));
  return g;
}

function columnGeo(rnd) {
  const g = new THREE.CylinderGeometry(0.3, 0.31, 1.8, 40, 8);
  const p = g.attributes.position, s = Math.floor(rnd() * 1e4);
  for (let i = 0; i < p.count; i++) {
    let x = p.getX(i), y = p.getY(i), z = p.getZ(i);
    const rr = Math.hypot(x, z), a = Math.atan2(z, x);
    if (rr > 0.2) { const k = 1 - 0.05 * Math.pow(0.5 + 0.5 * Math.cos(a * 20), 3); x *= k; z *= k; }
    if (Math.abs(y) > 0.85) y += (n3(x * 9, 0, z * 9, s + (y > 0 ? 1 : 2)) - 0.5) * 0.22;
    p.setXYZ(i, x, y, z);
  }
  g.computeVertexNormals();
  g.rotateZ(Math.PI / 2);
  g.translate(0, 0.22, 0);
  return merge([{ geo: g, color: (pp, i) => { const vein = Math.abs(Math.sin(pp.getX(i) * 7 + n3(pp.getX(i) * 4, pp.getY(i) * 4, pp.getZ(i) * 4, 5) * 6)); const v = 0.95 + 0.08 * vein - (vein < 0.08 ? 0.18 : 0); return [v, v * 0.98, v * 0.94]; } }]);
}

function ribsGeo(rnd) {
  const parts = [];
  const keel = new THREE.BoxGeometry(4.2, 0.16, 0.24); keel.translate(0, 0.02, 0);
  parts.push({ geo: keel });
  for (let k = 0; k < 8; k++) {
    const x = -1.75 + k * 0.5;
    for (const sd of [1, -1]) {
      if (rnd() < 0.18) continue;
      const len = 0.7 + rnd() * 0.8, pts = [];
      for (let t = 0; t <= 6; t++) { const ang = -Math.PI / 2 + (t / 6) * len; pts.push(V(x, 0.9 + 0.9 * Math.sin(ang), sd * 0.9 * Math.cos(ang))); }
      parts.push({ geo: new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts), 8, 0.05, 5) });
    }
  }
  for (let k = 0; k < 4; k++) {
    const pl = new THREE.BoxGeometry(1 + rnd() * 0.8, 0.035, 0.18);
    pl.applyMatrix4(mat((rnd() - 0.5) * 3, 0.12, (rnd() - 0.5) * 2.4, (rnd() - 0.5) * 0.2, rnd() * TAU, (rnd() - 0.5) * 0.15));
    parts.push({ geo: pl });
  }
  const g = merge(parts.map((p) => ({ ...p, color: (pp, i) => { const v = 0.75 + 0.3 * n3(pp.getX(i) * 2, pp.getY(i) * 20, pp.getZ(i) * 2, 7); return [v, v, v]; } })));
  g.translate(0, -0.28, 0);
  return g;
}

// ---------------------------------------------------------------------------------- büyük yapılar
/** Geometriyi kaya gibi pürüzlendirir: normal yönünde fbm kabartma + oyuklarda koyulaşan köşe rengi */
function rockify(g, { amp = 0.35, freq = 0.7, seed = 1, ao = true, keepBelow = -Infinity } = {}) {
  g.deleteAttribute('uv'); g.deleteAttribute('normal');
  g = mergeVertices(g, 1e-3);
  g.computeVertexNormals();
  const p = g.attributes.position, nrm = g.attributes.normal, col = new Float32Array(p.count * 3);
  for (let i = 0; i < p.count; i++) {
    const x = p.getX(i), y = p.getY(i), z = p.getZ(i);
    const f = fbm3(x * freq + 7, y * freq, z * freq, 4, seed), r2 = n3(x * freq * 4, y * freq * 4, z * freq * 4, seed + 9);
    const d = y < keepBelow ? 0 : amp * ((f - 0.5) * 2 + (r2 - 0.5) * 0.35);
    p.setXYZ(i, x + nrm.getX(i) * d, y + nrm.getY(i) * d, z + nrm.getZ(i) * d);
    const v = ao ? clamp(0.62 + 0.75 * (f - 0.3), 0.45, 1.08) : 1;
    col[i * 3] = col[i * 3 + 1] = col[i * 3 + 2] = v;
  }
  g.setAttribute('color', new THREE.BufferAttribute(col, 3));
  g.computeVertexNormals();
  return g;
}
const keepPNC = (g) => { for (const k of Object.keys(g.attributes)) if (!['position', 'normal', 'color'].includes(k)) g.deleteAttribute(k); return g; };
const joinIdx = (list) => { const g = mergeGeometries(list.map((x) => keepPNC(x.index ? x : mergeVertices(x)))); g.computeBoundingSphere(); return g; };

/** Kaya duvarı: yan yana kaynaşmış iri kayalar; ~10 m uzun, ~3 m yüksek (ölçek 1) */
function wallRockGeo(rnd) {
  const parts = [], far = [];
  for (let k = 0; k < 5; k++) {
    const g = rockGeo(rnd, { detail: 7, sx: 1.6 + rnd() * 0.5, sy: 2.1 + rnd() * 0.9, sz: 1.15 + rnd() * 0.35, cuts: 5, rough: 0.34, bottom: -0.55 });
    const dx = -4 + k * 2 + (rnd() - 0.5) * 0.4, dz = (rnd() - 0.5) * 0.5;
    g.translate(dx, 0, dz); g.userData.lod[0].translate(dx, 0, dz);
    parts.push(g); far.push(g.userData.lod[0]);
  }
  const wall = joinIdx(parts);
  wall.userData.lod = [joinIdx(far)];
  return wall;
}
/** Kaya kemeri: içinden yüzülebilen yay; açıklık ~4.8 m, iç yükseklik ~2 m (ölçek 1) */
function archGeo(rnd) {
  const t = new THREE.TorusGeometry(3.4, 1.0, 16, 52, Math.PI);
  t.translate(0, -0.35, 0);
  const arch = rockify(t, { amp: 0.32, freq: 0.75, seed: 31 });
  const feet = [-1, 1].map((sg) => { const g = rockGeo(rnd, { detail: 6, sx: 1.6, sy: 1.3, sz: 1.5, cuts: 4, rough: 0.3, bottom: -0.4 }); g.translate(sg * 3.5, 0, 0); return g; });
  return joinIdx([arch, ...feet]);
}
/** Tünel / mağara girişi: kalın kaya kabuk; içi ~5 m geniş, ~2.6 m yüksek, 8 m uzun */
function tunnelGeo() {
  const R1 = 4.3, R0 = 2.6, sh = new THREE.Shape();
  sh.moveTo(-R1, -0.4); sh.absarc(0, -0.4, R1, Math.PI, 0, true); sh.lineTo(R0, -0.4); sh.absarc(0, -0.4, R0, 0, Math.PI, false); sh.lineTo(-R1, -0.4);
  const g = new THREE.ExtrudeGeometry(sh, { depth: 8, steps: 18, curveSegments: 30, bevelEnabled: false });
  g.translate(0, 0, -4);
  const r = rockify(g, { amp: 0.42, freq: 0.6, seed: 47 });
  const p = r.attributes.position, c = r.attributes.color;
  for (let i = 0; i < p.count; i++) {   // iç yüzey ve uçlar daha koyu (gölgeli mağara)
    const rr = Math.hypot(p.getX(i), p.getY(i) + 0.4);
    const k = rr < (R0 + R1) / 2 ? 0.7 : 1;
    c.setXYZ(i, c.getX(i) * k, c.getY(i) * k, c.getZ(i) * k);
  }
  return r;
}
/** Küçük balıkçı teknesi batığı: ~12 m, yana yatık, paslı ve yosunlu */
function wreckGeo(rnd) {
  const L = 6, W = 2, H = 2.2, sh = new THREE.Shape();
  sh.moveTo(-L, -W * 0.9); sh.quadraticCurveTo(-L - 0.4, 0, -L, W * 0.9); sh.lineTo(L * 0.45, W);
  sh.quadraticCurveTo(L * 0.85, W * 0.8, L, 0); sh.quadraticCurveTo(L * 0.85, -W * 0.8, L * 0.45, -W); sh.lineTo(-L, -W * 0.9);
  const hull = new THREE.ExtrudeGeometry(sh, { depth: H, steps: 4, curveSegments: 12, bevelEnabled: false });
  hull.rotateX(-Math.PI / 2);   // y = 0..H
  const hp = hull.attributes.position;
  for (let i = 0; i < hp.count; i++) {   // V biçimli karina: alta doğru daralır
    const y = hp.getY(i), k = lerp(0.35, 1, smoothstep(0, H * 0.8, y));
    hp.setZ(i, hp.getZ(i) * k); hp.setY(i, y + Math.pow(Math.abs(hp.getX(i)) / L, 3) * 0.6);
  }
  const parts = [{ geo: hull }];
  const cabin = new THREE.BoxGeometry(2.8, 1.8, 2.6); cabin.translate(-2.6, H + 0.9, 0); parts.push({ geo: cabin });
  const roof = new THREE.BoxGeometry(3.2, 0.12, 3.0); roof.translate(-2.6, H + 1.86, 0); parts.push({ geo: roof });
  parts.push({ geo: branch(V(0.8, H, 0), V(1.2, H + 3.6, 0.3), 0.1, 0.07, 8) });
  parts.push({ geo: branch(V(1.15, H + 3.3, 0.28), V(3.4, H + 1.2, 0.5), 0.05, 0.04, 6) });
  for (const sd of [1, -1]) for (let k = 0; k < 6; k++) parts.push({ geo: branch(V(-4.8 + k * 1.6, H, sd * W * 0.95), V(-4.8 + k * 1.6, H + 0.6, sd * W * 0.95), 0.03, 0.03, 5) });
  const g = merge(parts.map((pp) => ({ ...pp, color: (P, i) => {
    const x = P.getX(i), y = P.getY(i), z = P.getZ(i), n = fbm3(x * 0.5, y * 0.6, z * 0.5, 3, 11);
    const rust = [0.55, 0.3, 0.18], paint = [0.72, 0.7, 0.62], grow = [0.42, 0.46, 0.32];
    const t = smoothstep(0.35, 0.65, n), base = y > H * 0.55 && y < H + 0.1 ? paint : rust;
    return base.map((v, k) => lerp(v, grow[k], t * 0.85));
  } })));
  g.rotateX(0.22); g.translate(0, -0.55, 0);
  return g;
}
/** İskele ayakları: 2 × 4 kazık; birim yükseklik (oyun su yüzeyine kadar uzatır) */
function pierGeo() {
  const parts = [];
  for (const z of [-2.2, 2.2]) for (const x of [-4.5, -1.5, 1.5, 4.5]) { const c = new THREE.CylinderGeometry(0.24, 0.27, 1, 12, 1, true); c.translate(x, 0.5, z); parts.push({ geo: c }); }
  return merge(parts.map((pp) => ({ ...pp, color: [0.72, 0.7, 0.64] })));
}
function pierDeckGeo() {
  const parts = [];
  for (let k = 0; k < 12; k++) { const b = new THREE.BoxGeometry(0.86, 0.12, 5.4); b.translate(-5.2 + k * 0.95, 0.2, 0); parts.push({ geo: b, color: k % 3 ? [0.62, 0.5, 0.36] : [0.56, 0.45, 0.33] }); }
  for (const z of [-2.2, 2.2]) { const b = new THREE.BoxGeometry(11.4, 0.3, 0.3); b.translate(0, 0, z); parts.push({ geo: b, color: [0.5, 0.42, 0.32] }); }
  return merge(parts);
}
/** Şamandıra bağlama bloğu (beton) + halka; ip ve şamandıra ayrı (yüzeye uzanır) */
function mooringGeo(rnd) {
  const b = rockify(new THREE.BoxGeometry(1.3, 0.8, 1.3, 6, 4, 6), { amp: 0.03, freq: 3, seed: 5, ao: false });
  b.translate(0, 0.32, 0);
  const ring = new THREE.TorusGeometry(0.14, 0.035, 8, 16); ring.rotateY(Math.PI / 2); ring.translate(0, 0.86, 0);
  return merge([{ geo: b, color: (P, i) => { const v = 0.8 + 0.25 * n3(P.getX(i) * 4, P.getY(i) * 4, P.getZ(i) * 4, 2); return [v, v * 0.98, v * 0.93]; } }, { geo: ring, color: [0.5, 0.32, 0.2] }]);
}
const ropeGeo = () => { const c = new THREE.CylinderGeometry(0.018, 0.018, 1, 6, 1, true); c.translate(0, 0.5, 0); return merge([{ geo: c, color: [0.95, 0.9, 0.75] }]); };
const buoyGeo = () => { const s = new THREE.SphereGeometry(0.38, 20, 14); return merge([{ geo: s, color: (P, i) => (Math.abs(P.getY(i)) < 0.07 ? [1, 1, 1] : [1.0, 0.42, 0.08]) }]); };
/** Eğitim platformu: 3 × 3 m ızgaralı tabla, 1 m bacaklar */
function platformGeo() {
  const parts = [], Y = [0.95, 0.85, 0.2];
  const top = new THREE.BoxGeometry(3, 0.06, 3); top.translate(0, 1.0, 0); parts.push({ geo: top, color: [0.78, 0.76, 0.7] });
  for (let k = -1; k <= 1; k++) { const g = new THREE.BoxGeometry(3.04, 0.1, 0.08); g.translate(0, Y[0], k * 1.45); parts.push({ geo: g, color: [0.95, 0.75, 0.15] }); }
  for (const x of [-1.4, 1.4]) for (const z of [-1.4, 1.4]) { const l = new THREE.BoxGeometry(0.1, 1, 0.1); l.translate(x, 0.5, z); parts.push({ geo: l, color: [0.95, 0.75, 0.15] }); }
  for (const z of [-1.4, 1.4]) { const g = new THREE.BoxGeometry(2.8, 0.06, 0.06); g.translate(0, Y[2], z); parts.push({ geo: g, color: [0.95, 0.75, 0.15] }); }
  return merge(parts);
}

/** Su altı heykeli: beton kaide üstünde şaha kalkmış stilize at (bronz, yosun tutmuş). Yerel +x atın baktığı yön. */
function statueGeo() {
  const parts = [];
  const ell = (rx, ry, rz, x, y, z, rotZ = 0, seg = 18) => { const g = new THREE.SphereGeometry(1, seg, Math.round(seg * 0.7)); g.scale(rx, ry, rz); g.rotateZ(rotZ); g.translate(x, y, z); return g; };
  const limb = (pts, r0, r1, z) => { for (let k = 0; k < pts.length - 1; k++) { const t0 = k / (pts.length - 1), t1 = (k + 1) / (pts.length - 1); parts.push({ geo: branch(V(pts[k][0], pts[k][1], z), V(pts[k + 1][0], pts[k + 1][1], z), lerp(r0, r1, t0), lerp(r0, r1, t1), 9), kind: 'horse' }); parts.push({ geo: ell(lerp(r0, r1, t1) * 1.05, lerp(r0, r1, t1) * 1.05, lerp(r0, r1, t1) * 1.05, pts[k + 1][0], pts[k + 1][1], z, 0, 8), kind: 'horse' }); } };
  // Kaide: 2.3 × 0.5 × 1.1 m beton blok
  const base = rockify(new THREE.BoxGeometry(2.3, 0.5, 1.1, 8, 3, 4), { amp: 0.025, freq: 3, seed: 61, ao: false });
  base.translate(0, 0.25, 0); parts.push({ geo: base, kind: 'base' });
  // Gövde 35° şahlanmış; göğüs önde ve yukarıda
  const tilt = 0.61, C = [0, 1.32];
  parts.push({ geo: ell(0.68, 0.31, 0.27, C[0], C[1], 0, tilt, 22), kind: 'horse' });
  parts.push({ geo: ell(0.3, 0.3, 0.28, 0.42, 1.62, 0, tilt), kind: 'horse' });    // göğüs
  parts.push({ geo: ell(0.32, 0.31, 0.3, -0.45, 1.02, 0, tilt), kind: 'horse' });  // sağrı
  parts.push({ geo: branch(V(0.48, 1.7, 0), V(0.78, 2.32, 0), 0.19, 0.12, 12), kind: 'horse' });   // boyun
  parts.push({ geo: ell(0.31, 0.13, 0.12, 0.93, 2.3, 0, -0.75), kind: 'horse' });                  // baş, aşağı-öne
  for (const z of [0.05, -0.05]) { const e = new THREE.ConeGeometry(0.04, 0.13, 6); e.rotateZ(0.35); e.translate(0.74, 2.5, z); parts.push({ geo: e, kind: 'horse' }); }
  const mane = new THREE.BoxGeometry(0.06, 0.62, 0.05); mane.rotateZ(-0.45); mane.translate(0.55, 2.02, 0); parts.push({ geo: mane, kind: 'horse' });
  // Ön bacaklar havada, kıvrık; arka bacaklar kaideye basar
  limb([[0.42, 1.42], [0.78, 1.3], [0.74, 0.96]], 0.085, 0.05, 0.13);
  limb([[0.42, 1.42], [0.86, 1.52], [0.98, 1.18]], 0.085, 0.05, -0.13);
  limb([[-0.42, 0.98], [-0.18, 0.76], [-0.42, 0.62], [-0.34, 0.52]], 0.11, 0.055, 0.15);
  limb([[-0.42, 0.98], [-0.2, 0.78], [-0.46, 0.63], [-0.4, 0.52]], 0.11, 0.055, -0.15);
  limb([[-0.66, 1.0], [-0.92, 0.78], [-1.02, 0.52]], 0.07, 0.05, 0);   // kuyruk kaideye değer (üçüncü dayanak)
  return merge(parts.map((pp) => ({ geo: pp.geo, color: (P, i) => {
    const x = P.getX(i), y = P.getY(i), z = P.getZ(i), n = fbm3(x * 2.2, y * 2.2, z * 2.2, 3, 29);
    if (pp.kind === 'base') { const v = 0.62 + (n - 0.5) * 0.25, g = smoothstep(0.58, 0.75, n) * 0.5; return [lerp(v, 0.45, g), lerp(v * 0.98, 0.47, g), lerp(v * 0.92, 0.3, g)]; }
    const bronze = [0.36, 0.33, 0.24], patina = [0.3, 0.42, 0.36], grow = [0.42, 0.44, 0.26];
    const t = smoothstep(0.4, 0.62, n), g = smoothstep(0.55, 0.7, n + y * 0.06);
    return bronze.map((v, k) => lerp(lerp(v, patina[k], t), grow[k], g * 0.6));
  } })));
}

/** Tür → geometri ya da geometri dizisi (çeşitler örnekler arasında dağıtılır) */
export function propGeometries(rnd) {
  const brainG = lumpySphere(0.6, 5, 0.05, rnd, 0.012);
  brainG.scale(1, 0.72, 1); brainG.translate(0, 0.12, 0);
  return {
    rock: [0, 1, 2, 3].map((k) => rockGeo(rnd, { sx: 0.85 + rnd() * 0.35, sy: [0.62, 0.8, 0.95, 0.55][k], sz: 0.7 + rnd() * 0.3, cuts: 3 + Math.floor(rnd() * 4), rough: 0.26 + rnd() * 0.12 })),
    boulder: [0, 1, 2].map((k) => rockGeo(rnd, { detail: 8, sx: 1, sy: [0.75, 0.95, 0.62][k], sz: 0.75 + rnd() * 0.25, cuts: 5 + Math.floor(rnd() * 3), rough: 0.36 })),
    slab: [0, 1].map(() => rockGeo(rnd, { sx: 1.25, sy: 0.24, sz: 1, cuts: 3, rough: 0.22, bottom: -0.16 })),
    branching: branchingGeo(rnd), table: tableGeo(rnd), fan: fanGeo(rnd), sponge: spongeGeo(rnd),
    brain: merge([{ geo: brainG, color: tipColor([0.75, 0.75, 0.7], [1.05, 1.05, 1.0], 0, 0.5) }]),
    pinna: pinnaGeo(rnd), urchin: urchinGeo(rnd), starfish: starfishGeo(), anemone: anemoneGeo(rnd), fanworm: fanwormGeo(rnd), cucumber: cucumberGeo(rnd),
    anchor: anchorGeo(), column: columnGeo(rnd), ribs: ribsGeo(rnd),
    wallrock: [0, 1].map(() => wallRockGeo(rnd)), arch: archGeo(rnd), tunnel: tunnelGeo(), wreck: wreckGeo(rnd),
    pier: pierGeo(), pierdeck: pierDeckGeo(), mooring: mooringGeo(rnd), mrope: ropeGeo(), mbuoy: buoyGeo(), platform: platformGeo(), statue: statueGeo(),
  };
}
