// Kaya biçimleri ve kaya üst yüzeyi (THREE'siz, saf hesap: tarayıcı, editör, MCP sunucusu ve testler aynı sonucu alır).
// Kaya, iri kaya, plaka ve kaya duvarı çeşitleri sabit tohumlarla üretilir; props.js aynı parametrelerden 3B ağı kurar,
// bu modül de aynı bozulma fonksiyonundan her çeşidin yerel "üst yüzey" haritasını çıkarır. Böylece derinlik ölçümü,
// rota derinliği, canlılar ve dalgıç çarpışması kayanın görünen tepesini görür (kayanın içi boş sayılmaz).
import { mulberry32, smoothstep, lerp, clamp } from '../util/noise.js';

const TAU = Math.PI * 2;

/** Tamsayı üçlüsünden 32 bit karma (nesne başına sabit tohum; world.js ile ortak) */
export function hq(a, b, c) {
  let h = Math.imul(a | 0, 0x27d4eb2d) ^ Math.imul((b | 0) + 0x165667b1, 0x85ebca6b) ^ Math.imul((c | 0) + 0x9e3779b9, 0xc2b2ae35);
  h = Math.imul(h ^ (h >>> 15), 0x2c1b3c6d); h = Math.imul(h ^ (h >>> 12), 0x297a2d39);
  return (h ^ (h >>> 15)) >>> 0;
}

// 3B değer gürültüsü (kaya biçimi için)
export function h3(x, y, z, s) {
  let h = Math.imul(x | 0, 0x27d4eb2d) ^ Math.imul(y | 0, 0x165667b1) ^ Math.imul(z | 0, 0x85ebca6b) ^ Math.imul(s | 0, 0xc2b2ae35);
  h = Math.imul(h ^ (h >>> 15), 0x2c1b3c6d); h = Math.imul(h ^ (h >>> 12), 0x297a2d39); h ^= h >>> 15;
  return (h >>> 0) / 4294967296;
}
export function n3(x, y, z, s) {
  const ix = Math.floor(x), iy = Math.floor(y), iz = Math.floor(z);
  const fx = x - ix, fy = y - iy, fz = z - iz;
  const u = fx * fx * (3 - 2 * fx), v = fy * fy * (3 - 2 * fy), w = fz * fz * (3 - 2 * fz);
  const c = (a, b, d) => h3(ix + a, iy + b, iz + d, s);
  const x00 = lerp(c(0, 0, 0), c(1, 0, 0), u), x10 = lerp(c(0, 1, 0), c(1, 1, 0), u);
  const x01 = lerp(c(0, 0, 1), c(1, 0, 1), u), x11 = lerp(c(0, 1, 1), c(1, 1, 1), u);
  return lerp(lerp(x00, x10, v), lerp(x01, x11, v), w);
}
export function fbm3(x, y, z, oct, s) {
  let sum = 0, a = 0.5, f = 1, n = 0;
  for (let o = 0; o < oct; o++) { sum += a * n3(x * f, y * f, z * f, s + o * 17); n += a; a *= 0.5; f *= 2.03; }
  return sum / n;
}

/** Kaya parametreleri: gürültü tohumu + rastgele fay düzlemleri (rnd sırası eski props.js rockGeoRaw ile aynı) */
export function rockParams(rnd, { detail = 6, sx = 1, sy = 0.62, sz = 0.88, cuts = 4, rough = 0.3, bottom = -0.32 } = {}) {
  const s = Math.floor(rnd() * 1e5);
  const planes = [];
  for (let k = 0; k < cuts; k++) {
    const a = rnd() * TAU, e = -0.15 + rnd() * 1.2;
    let nx = Math.cos(a) * Math.cos(e), ny = Math.sin(e), nz = Math.sin(a) * Math.cos(e);
    const L = Math.hypot(nx, ny, nz); nx /= L; ny /= L; nz /= L;
    planes.push({ nx, ny, nz, d: (0.48 + rnd() * 0.3) * (Math.abs(nx) * sx + Math.abs(ny) * sy + Math.abs(nz) * sz) });
  }
  return { detail, sx, sy, sz, rough, bottom, s, planes, ty: -bottom * 0.4 };
}

/**
 * Birim küre noktasını kaya yüzeyine taşır: gürültüyle bozulmuş elipsoit + fay kesikleri + düz, geniş taban.
 * Dönüş [X, Y, Z, ao] (yerel; taban gömmesi ty dahil).
 */
export function rockDeform(x, y, z, P) {
  const f = fbm3(x * 1.4 + 3, y * 1.4, z * 1.4, 4, P.s), rg = 1 - Math.abs(n3(x * 3.4, y * 3.4, z * 3.4, P.s + 5) * 2 - 1);
  const r = 1 + P.rough * (f - 0.5) * 1.9 + 0.07 * rg;
  let X = x * r * P.sx, Y = y * r * P.sy, Z = z * r * P.sz;
  for (const pl of P.planes) {
    const d = X * pl.nx + Y * pl.ny + Z * pl.nz;
    if (d > pl.d) { const k = (d - pl.d) * 0.95; X -= pl.nx * k; Y -= pl.ny * k; Z -= pl.nz * k; }
  }
  const b = P.bottom;
  if (Y < b) Y = b + (Y - b) * 0.12;
  const wide = 1 + 0.2 * (1 - smoothstep(b, b + 0.55 * P.sy, Y));   // oturmuş taban: alt kısım daha geniş, sarkma yok
  X *= wide; Z *= wide;
  const ao = (0.5 + 0.5 * smoothstep(b, b + 0.6 * P.sy, Y)) * (0.8 + 0.35 * clamp((r - 0.82) / 0.35, 0, 1));
  return [X, Y + P.ty, Z, ao];
}

// Çeşitler: her biri parça listesi [{ P, dx, dz }] (kaya duvarı 5 kaynaşmış iri kayadır). Sabit tohum: haritadan bağımsız.
const vr = (type, k) => mulberry32(hq(0x5eed, type.length * 131 + k, 0x7a3));
const single = (P) => [{ P, dx: 0, dz: 0 }];
export const ROCK_SHAPES = {
  rock: [0, 1, 2, 3].map((k) => {
    const r = vr('rock', k);
    return single(rockParams(r, { sx: 0.85 + r() * 0.35, sy: [0.62, 0.8, 0.95, 0.55][k], sz: 0.7 + r() * 0.3, cuts: 3 + Math.floor(r() * 4), rough: 0.26 + r() * 0.12 }));
  }),
  boulder: [0, 1, 2].map((k) => {
    const r = vr('boulder', k);
    return single(rockParams(r, { detail: 8, sx: 1, sy: [0.75, 0.95, 0.62][k], sz: 0.75 + r() * 0.25, cuts: 5 + Math.floor(r() * 3), rough: 0.36 }));
  }),
  slab: [0, 1].map((k) => single(rockParams(vr('slab', k), { sx: 1.25, sy: 0.24, sz: 1, cuts: 3, rough: 0.22, bottom: -0.16 }))),
  wallrock: [0, 1].map((k) => {
    const r = vr('wallrock', k), parts = [];
    for (let i = 0; i < 5; i++) {
      const P = rockParams(r, { detail: 7, sx: 1.6 + r() * 0.5, sy: 2.1 + r() * 0.9, sz: 1.15 + r() * 0.35, cuts: 5, rough: 0.34, bottom: -0.55 });
      parts.push({ P, dx: -4 + i * 2 + (r() - 0.5) * 0.4, dz: (r() - 0.5) * 0.5 });
    }
    return parts;
  }),
};
/** Üst yüzeyi hesaplanan (içi dolu sayılan) türler */
export const SOLID_TYPES = new Set(Object.keys(ROCK_SHAPES));
export const STONE_TYPES = new Set(['rock', 'boulder', 'slab']);

// ------------------------------------------------------------------ çeşit başına yerel üst yüzey haritası
const TOP_CACHE = new Map();
/**
 * Çeşidin yerel üst yüzeyi (ölçek 1): yoğun küre örneklemesi ızgaraya en yüksek Y olarak işlenir, küçük boşluklar doldurulur.
 * { x0, z0, cell, nx, nz, top: Float32Array (NaN: kaya yok) }
 */
export function shapeTop(type, k) {
  const key = type + ':' + k;
  if (TOP_CACHE.has(key)) return TOP_CACHE.get(key);
  const parts = ROCK_SHAPES[type][k];
  const NX = 200, NY = 100, pts = [];
  let minX = Infinity, maxX = -Infinity, minZ = Infinity, maxZ = -Infinity, minY = Infinity, maxY = -Infinity;
  for (const { P, dx, dz } of parts) {
    for (let iy = 0; iy <= NY; iy++) {
      const th = (iy / NY) * Math.PI, y = Math.cos(th), sr = Math.sin(th);
      const nxr = iy === 0 || iy === NY ? 1 : NX;
      for (let ix = 0; ix < nxr; ix++) {
        const ph = (ix / NX) * TAU;
        const [X, Y, Z] = rockDeform(sr * Math.cos(ph), y, sr * Math.sin(ph), P);
        const wx = X + dx, wz = Z + dz;
        pts.push(wx, Y, wz);
        if (Y < minY) minY = Y; if (Y > maxY) maxY = Y;
        if (wx < minX) minX = wx; if (wx > maxX) maxX = wx; if (wz < minZ) minZ = wz; if (wz > maxZ) maxZ = wz;
      }
    }
  }
  const ext = Math.max(maxX - minX, maxZ - minZ);
  const cell = clamp(ext / 56, 0.03, 0.2);
  const x0 = minX - cell, z0 = minZ - cell;
  const nx = Math.ceil((maxX - minX) / cell) + 3, nz = Math.ceil((maxZ - minZ) / cell) + 3;
  const top = new Float32Array(nx * nz).fill(NaN);
  for (let p = 0; p < pts.length; p += 3) {
    const i = Math.round((pts[p] - x0) / cell), j = Math.round((pts[p + 2] - z0) / cell);
    const k2 = j * nx + i, y = pts[p + 1];
    if (!(top[k2] >= y)) top[k2] = y;
  }
  // Örnekleme seyrek kalan iç hücreler: komşuların en az yarısı doluysa ortalamayla doldur
  for (let pass = 0; pass < 2; pass++) {
    const src = top.slice();
    for (let j = 1; j < nz - 1; j++) for (let i = 1; i < nx - 1; i++) {
      if (!Number.isNaN(src[j * nx + i])) continue;
      let s = 0, c = 0;
      for (let b = -1; b <= 1; b++) for (let a = -1; a <= 1; a++) { const v = src[(j + b) * nx + i + a]; if (!Number.isNaN(v)) { s += v; c++; } }
      if (c >= 5) top[j * nx + i] = s / c;
    }
  }
  let radius = 0;
  for (let j = 0; j < nz; j++) for (let i = 0; i < nx; i++) if (!Number.isNaN(top[j * nx + i])) radius = Math.max(radius, Math.hypot(x0 + i * cell, z0 + j * cell));
  const out = { x0, z0, cell, nx, nz, top, radius: radius + cell, minY, maxY };
  TOP_CACHE.set(key, out);
  return out;
}

/** Yerel (lx, lz) noktasında çeşidin üst yüzeyi (ölçek 1) ya da NaN */
export function shapeTopAt(T, lx, lz) {
  const fx = (lx - T.x0) / T.cell, fz = (lz - T.z0) / T.cell;
  const i = Math.floor(fx), j = Math.floor(fz);
  if (i < 0 || j < 0 || i >= T.nx - 1 || j >= T.nz - 1) return NaN;
  const u = fx - i, v = fz - j, n = T.nx, t = T.top;
  const a = t[j * n + i], b = t[j * n + i + 1], c = t[(j + 1) * n + i], d = t[(j + 1) * n + i + 1];
  // Kenar hücreleri: yalnız dolu köşelerle ağırlıklı ortalama (en yakın köşe boşsa kaya dışında say)
  const near = u < 0.5 ? (v < 0.5 ? a : c) : (v < 0.5 ? b : d);
  if (Number.isNaN(near)) return NaN;
  let s = 0, w = 0;
  const add = (val, ww) => { if (!Number.isNaN(val)) { s += val * ww; w += ww; } };
  add(a, (1 - u) * (1 - v)); add(b, u * (1 - v)); add(c, (1 - u) * v); add(d, u * v);
  return s / w;
}

/** Kayanın kapladığı alanda zeminin doğu ve güney yönündeki eğimleri. */
export function stoneSlope(o, ground) {
  const step = Math.max(1, o.s * (o.t === 'wallrock' ? 2.5 : 1));
  const dx = (ground(o.x + step, o.z) - ground(o.x - step, o.z)) / (2 * step);
  const dz = (ground(o.x, o.z + step) - ground(o.x, o.z - step)) / (2 * step);
  return [dx, dz];
}

/**
 * Bir harita nesnesinin dünyadaki kaya örneği (world.js ile aynı yerleşim kuralları) ya da null.
 * baseH(x, z): oyundaki zemin yüksekliği (core.heightFn).
 */
export function solidInstance(o, seed, baseH, slopeH) {
  const shapes = ROCK_SHAPES[o.t];
  if (!shapes) return null;
  const q = hq(Math.round(o.x * 100), Math.round(o.z * 100), seed);
  const k = q % shapes.length;
  const s = o.s;
  const stone = STONE_TYPES.has(o.t);
  let y, rx = 0, rz = 0, sy = s, followsSlope = false;
  const c = Math.cos(o.r), d = Math.sin(o.r);
  const ground = baseH(o.x, o.z);
  if (stone) {
    const r = mulberry32(q);
    y = ground - 0.05 * s;
    rx = (r() - 0.5) * 0.15; rz = (r() - 0.5) * 0.15;
    sy = s * (0.8 + mulberry32(q ^ 0x5bd1e995)() * 0.45);
  } else {
    // Kaya duvarı: yapı gibi, ayaklarının altındaki en alçak zemine oturur (world.js STRUCT_SPHERES tabanı)
    y = ground;
    for (const lx of [-4, -2, 0, 2, 4]) y = Math.min(y, baseH(o.x + lx * c * s, o.z - lx * d * s));
    y -= 0.1 * s;
  }
  if (slopeH) {
    const [dx, dz] = stoneSlope(o, slopeH);
    const slope = Math.hypot(dx, dz);
    const mix = smoothstep(0.15, 0.46, slope);
    if (mix > 0) {
      const cap = Math.min(1, (stone ? 0.9 : 1.4) / slope);
      const gx = (dx * c - dz * d) * cap;
      const gz = (dx * d + dz * c) * cap;
      rx = lerp(rx, -Math.atan(gz), mix);
      rz = lerp(rz, Math.atan2(gx, Math.hypot(1, gz)), mix);
      // İnce plakalar daha az gömülür; duvarın tabanı eğime oturduktan sonra tekrar ölçülür.
      if (stone) y -= s * mix * (o.t === 'slab' ? 0.105 : 0.19);
      else y = lerp(y, ground - 0.42 * s, mix);
      followsSlope = true;
    }
  }
  const T = shapeTop(o.t, k);
  // Euler YXZ dönüş matrisi (three Matrix4.makeRotationFromEuler ile aynı): dünya = M · (X, Y, Z)
  const a = Math.cos(rx), b = Math.sin(rx), e = Math.cos(rz), f = Math.sin(rz);
  const ce = c * e, cf = c * f, de = d * e, df = d * f;
  const M = [ce + df * b, de * b - cf, a * d, a * f, a * e, -b, cf * b - de, df + ce * b, a * c];
  if (followsSlope && !stone) {
    // Uzun duvarın her parçası yamaçla temas etsin.
    for (const lx of [-4, -2, 0, 2, 4]) for (const lz of [-0.65, 0.65]) {
      const wx = o.x + (M[0] * lx + M[2] * lz) * s, wz = o.z + (M[6] * lx + M[8] * lz) * s;
      y = Math.min(y, baseH(wx, wz) + (0.12 - M[3] * lx - M[5] * lz) * s);
    }
  } else if (slopeH && stone) {
    // Sırt ve yamaç kırıklarında kayanın taban çevresi havada kalmasın: zemine oturacak kadar göm
    const pr = T.radius * 0.78, ly = T.minY, ryS = sy / s;
    let sink = 0;
    for (let i = 0; i < 8; i++) {
      const ang = (i / 8) * TAU, lx = Math.cos(ang) * pr, lz = Math.sin(ang) * pr;
      const wx = o.x + (M[0] * lx + M[1] * ly * ryS + M[2] * lz) * s;
      const wz = o.z + (M[6] * lx + M[7] * ly * ryS + M[8] * lz) * s;
      const wy = y + M[3] * lx * s + M[4] * ly * sy + M[5] * lz * s;
      const gap = wy - baseH(wx, wz);
      if (gap > sink) sink = gap;
    }
    if (sink > 0) y -= Math.min(sink + 0.06 * s, s * (o.t === 'slab' ? 0.34 : 0.58));
  }
  const R = followsSlope ? Math.hypot(T.radius * s, Math.max(-T.minY, T.maxY) * sy) : T.radius * s * 1.02;
  // Yükseltilmiş (lift) kaya havada durur: altı boştur, altından geçilebilir. bottom ≈ düz tabanın yüksekliği.
  const lift = Number.isFinite(o.lift) ? o.lift : 0;
  y += lift;
  const bottom = lift > 0.05 ? y + M[4] * T.minY * sy : -Infinity;
  return { x: o.x, y, z: o.z, s, sy, rx, ry: o.r, rz, cr: c, sr: d, M, T, R, k, followsSlope, bottom };
}

/** Eğik kayaya inen düşey ışın, yerel yükseklik alanında çapraz ilerler. */
function slopedTopAt(I, dx, dz) {
  const { M, T, s, sy } = I;
  const inv = 1 / ((M[0] * M[8] - M[2] * M[6]) * s);
  const x0 = (dx * M[8] - dz * M[2]) * inv, z0 = (dz * M[0] - dx * M[6]) * inv;
  const xh = (M[1] * M[8] - M[7] * M[2]) * inv * sy, zh = (M[7] * M[0] - M[1] * M[6]) * inv * sy;
  const inside = (h) => h <= shapeTopAt(T, x0 - xh * h, z0 - zh * h);
  let hi = T.maxY + 0.001;
  const step = (hi - T.minY) / 10;
  for (let i = 1; i <= 10; i++) {
    let lo = Math.max(T.minY, hi - step);
    if (inside(lo)) {
      for (let j = 0; j < 8; j++) {
        const mid = (hi + lo) * 0.5;
        if (inside(mid)) lo = mid;
        else hi = mid;
      }
      return I.y + M[3] * (x0 - xh * lo) * s + M[4] * lo * sy + M[5] * (z0 - zh * lo) * s;
    }
    hi = lo;
  }
  return NaN;
}

/** Örneğin (x, z) noktasındaki dünya üst yüzeyi ya da NaN (eğik kayada yerel nokta iki adımda düzeltilir) */
export function instanceTopAt(I, x, z) {
  const dx = x - I.x, dz = z - I.z;
  if (dx * dx + dz * dz > I.R * I.R) return NaN;
  if (I.followsSlope) return slopedTopAt(I, dx, dz);
  const M = I.M, s = I.s, sy = I.sy;
  // Y ekseni dönüşünün tersi (three: x' = x·cos + z·sin, z' = −x·sin + z·cos)
  let lx = (dx * I.cr - dz * I.sr) / s, lz = (dx * I.sr + dz * I.cr) / s, h = NaN;
  for (let it = 0; it < 3; it++) {
    h = shapeTopAt(I.T, lx, lz);
    if (Number.isNaN(h)) return NaN;
    const X = lx * s, Y = h * sy, Z = lz * s;
    const ex = dx - (M[0] * X + M[1] * Y + M[2] * Z), ez = dz - (M[6] * X + M[7] * Y + M[8] * Z);
    if (ex * ex + ez * ez < 1e-6) break;
    lx += (ex * I.cr - ez * I.sr) / s; lz += (ex * I.sr + ez * I.cr) / s;
  }
  h = shapeTopAt(I.T, lx, lz);
  if (Number.isNaN(h)) return NaN;
  return I.y + M[3] * lx * s + M[4] * h * sy + M[5] * lz * s;
}

/**
 * Harita nesnelerinden kaya üst yüzeyi dizini: topAt(x, z) → en yüksek kaya tepesi ya da −Infinity.
 * 4 m hücreli ızgarada örnek listeleri.
 */
export function buildSolidIndex(objects, seed, baseH, slopeH) {
  const CELL = 4, cells = new Map(), byIndex = new Array(objects.length);
  let count = 0;
  for (let k = 0; k < objects.length; k++) {
    const I = solidInstance(objects[k], seed, baseH, slopeH);
    if (!I) continue;
    byIndex[k] = I;
    count++;
    const i0 = Math.floor((I.x - I.R) / CELL), i1 = Math.floor((I.x + I.R) / CELL);
    const j0 = Math.floor((I.z - I.R) / CELL), j1 = Math.floor((I.z + I.R) / CELL);
    for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) {
      const key = Math.imul(i, 73856093) ^ Math.imul(j, 19349663);
      let a = cells.get(key);
      if (!a) cells.set(key, (a = []));
      a.push(I);
    }
  }
  const cellAt = (x, z) => cells.get(Math.imul(Math.floor(x / CELL), 73856093) ^ Math.imul(Math.floor(z / CELL), 19349663));
  const topAt = (x, z) => {
    const a = cellAt(x, z);
    if (!a) return -Infinity;
    let best = -Infinity;
    for (const I of a) { const h = instanceTopAt(I, x, z); if (h > best) best = h; }
    return best;
  };
  /** y yüksekliğindeki bir noktanın altında kalan en yüksek kaya tepesi (tabanı y'nin üstünde olan havadaki kayalar sayılmaz) */
  const topBelow = (x, z, y) => {
    const a = cellAt(x, z);
    if (!a) return -Infinity;
    let best = -Infinity;
    for (const I of a) { if (I.bottom > y) continue; const h = instanceTopAt(I, x, z); if (h > best) best = h; }
    return best;
  };
  /** y'nin üstündeki havadaki kayaların en alçak tabanı (tavan; yoksa Infinity) */
  const ceilAbove = (x, z, y) => {
    const a = cellAt(x, z);
    if (!a) return Infinity;
    let best = Infinity;
    for (const I of a) if (I.bottom > y && I.bottom < best && !Number.isNaN(instanceTopAt(I, x, z))) best = I.bottom;
    return best;
  };
  /** [y0, y1] yükseklik aralığında (x, z) noktasında kaya var mı */
  const blocks = (x, z, y0, y1) => {
    const a = cellAt(x, z);
    if (!a) return false;
    for (const I of a) { if (I.bottom > y1) continue; if (instanceTopAt(I, x, z) > y0) return true; }
    return false;
  };
  return { topAt, topBelow, ceilAbove, blocks, count, byIndex };
}
