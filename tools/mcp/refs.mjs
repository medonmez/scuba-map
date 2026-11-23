// Referans görüntüler (uydu, dalış merkezi çizimi, batimetri haritası...): görüntü pikselinden dünya metresine
// benzerlik dönüşümü (ölçek + dönüş + öteleme). Haritanın yanında maps/<id>.refs.json dosyasında saklanır.
// Dönüşüm: x = a·u − b·v + tx,  z = b·u + a·v + tz  (u sağa, v aşağı piksel; x doğu, z güney metre)
import fs from 'node:fs';
import path from 'node:path';
import { readImageRGBA } from './png.mjs';

const deg = (r) => (r * 180) / Math.PI;
const wrap360 = (d) => ((d % 360) + 360) % 360;

export const refsPath = (mapsDir, id) => path.join(mapsDir, `${id}.refs.json`);
export function loadRefs(mapsDir, id) {
  const f = refsPath(mapsDir, id);
  if (!fs.existsSync(f)) return {};
  let refs = {};
  try { refs = JSON.parse(fs.readFileSync(f, 'utf8')).refs || {}; } catch { return {}; }
  // Göreli yollar proje köküne göredir (maps/ klasörünün üstü)
  for (const r of Object.values(refs)) if (r.path && !path.isAbsolute(r.path)) r.path = path.join(path.dirname(mapsDir), r.path);
  return refs;
}
export function saveRefs(mapsDir, id, refs) {
  const f = refsPath(mapsDir, id);
  if (!Object.keys(refs).length) { fs.rmSync(f, { force: true }); return; }
  const root = path.dirname(mapsDir), out = {};
  for (const [k, r] of Object.entries(refs)) {
    const rel = path.relative(root, r.path);
    out[k] = { ...r, path: rel.startsWith('..') || path.isAbsolute(rel) ? r.path : rel };
  }
  fs.writeFileSync(f, JSON.stringify({ format: 'derinlik-refs', version: 1, refs: out }, null, 1));
}

export const pxToWorld = (t, u, v) => [t.a * u - t.b * v + t.tx, t.b * u + t.a * v + t.tz];
export function worldToPx(t, x, z) {
  const dx = x - t.tx, dz = z - t.tz, s2 = t.a * t.a + t.b * t.b;
  return [(t.a * dx + t.b * dz) / s2, (-t.b * dx + t.a * dz) / s2];
}
export const mPerPx = (t) => Math.hypot(t.a, t.b);
/** Kuzeyin görüntüdeki yönü: görüntünün üstünden saat yönünde derece (0 = kuzey yukarı, 270 = kuzey solda) */
export const northDeg = (t) => wrap360(-deg(Math.atan2(t.b, t.a)));
/** Görüntüde (üstten saat yönü) ölçülen açıyı pusula açısına çevirir */
export const imageAngleToCompass = (t, a) => wrap360(a - northDeg(t));

/** En küçük kareler benzerlik uydurma. pairs: [[u, v, x, z], ...] (en az 2) */
export function fitSimilarity(pairs) {
  if (pairs.length < 2) throw new Error('Eşleme için en az 2 kontrol noktası gerekli.');
  const n = pairs.length;
  let mu = 0, mv = 0, mx = 0, mz = 0;
  for (const [u, v, x, z] of pairs) { mu += u / n; mv += v / n; mx += x / n; mz += z / n; }
  let num_re = 0, num_im = 0, den = 0;
  for (const [u, v, x, z] of pairs) {
    const pu = u - mu, pv = v - mv, wx = x - mx, wz = z - mz;
    num_re += wx * pu + wz * pv; num_im += wz * pu - wx * pv; den += pu * pu + pv * pv;
  }
  if (den < 1e-9) throw new Error('Kontrol noktaları üst üste; farklı yerlerde en az iki nokta ver.');
  const a = num_re / den, b = num_im / den;
  return { a, b, tx: mx - (a * mu - b * mv), tz: mz - (b * mu + a * mv) };
}
export function fromScale({ mpp, north = 0, anchorPx, anchorWorld }) {
  const phi = (-north * Math.PI) / 180, a = mpp * Math.cos(phi), b = mpp * Math.sin(phi);
  const [u, v] = anchorPx, [x, z] = anchorWorld;
  return { a, b, tx: x - (a * u - b * v), tz: z - (b * u + a * v) };
}

export function describe(name, r, size) {
  const t = r.t, half = size / 2;
  const corners = [[0, 0], [r.width, 0], [r.width, r.height], [0, r.height]].map(([u, v]) => pxToWorld(t, u, v).map((q) => +q.toFixed(1)));
  const xs = corners.map((c) => c[0]), zs = corners.map((c) => c[1]);
  const inMap = Math.max(0, Math.min(half, Math.max(...xs)) - Math.max(-half, Math.min(...xs))) * Math.max(0, Math.min(half, Math.max(...zs)) - Math.max(-half, Math.min(...zs)));
  return `"${name}": ${path.basename(r.path)} ${r.width}×${r.height} px · ${mPerPx(t).toFixed(3)} m/px (${(1 / mPerPx(t)).toFixed(2)} px/m) · kuzey görüntüde ${northDeg(t).toFixed(1)}° (üstten saat yönü)` +
    ` · köşeler (sol üst, sağ üst, sağ alt, sol alt): ${corners.map((c) => `[${c}]`).join(' ')}` +
    ` · harita kapsamı %${Math.round((inMap / (size * size)) * 100)}` + (r.rms !== undefined ? ` · eşleme hatası (RMS) ${r.rms.toFixed(1)} m` : '');
}

// Görüntü önbelleği (süreç boyunca)
const cache = new Map();
export function imageOf(r) {
  const st = fs.statSync(r.path), key = r.path + ':' + st.mtimeMs;
  if (!cache.has(key)) { cache.clear(); cache.set(key, readImageRGBA(r.path)); }
  return cache.get(key);
}

/** Görüntüden dünya noktasında örnek (en yakın piksel); dışarıdaysa null */
export function sampleRef(r, img, x, z) {
  const [u, v] = worldToPx(r.t, x, z), i = Math.floor(u), j = Math.floor(v);
  if (i < 0 || j < 0 || i >= img.width || j >= img.height) return null;
  const o = (j * img.width + i) * 4;
  return [img.rgba[o], img.rgba[o + 1], img.rgba[o + 2]];
}

// ------------------------------------------------------------------ karaltı / açık leke bulma
function boxBlur(src, W, H, rad) {
  if (rad < 1) return src.slice();
  const I = new Float64Array((W + 1) * (H + 1)), C = new Float64Array((W + 1) * (H + 1));
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    const v = src[y * W + x], ok = Number.isNaN(v) ? 0 : 1, k = (y + 1) * (W + 1) + x + 1;
    I[k] = (ok ? v : 0) + I[k - 1] + I[k - W - 1] - I[k - W - 2];
    C[k] = ok + C[k - 1] + C[k - W - 1] - C[k - W - 2];
  }
  const out = new Float32Array(W * H);
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    const x0 = Math.max(0, x - rad), x1 = Math.min(W, x + rad + 1), y0 = Math.max(0, y - rad), y1 = Math.min(H, y + rad + 1);
    const s = I[y1 * (W + 1) + x1] - I[y0 * (W + 1) + x1] - I[y1 * (W + 1) + x0] + I[y0 * (W + 1) + x0];
    const c = C[y1 * (W + 1) + x1] - C[y0 * (W + 1) + x1] - C[y1 * (W + 1) + x0] + C[y0 * (W + 1) + x0];
    out[y * W + x] = c ? s / c : NaN;
  }
  return out;
}

/**
 * Görüntüde çevresine göre koyu (kaya, Posidonia) ya da açık (kum, kara) lekeleri bulur.
 * Dönüş: { blobs: [{ label, cx, cz, u, v, diam, area, strength, outline: [[x,z]...] }], ascii, cellM }
 */
export function findSpots(r, img, { kind = 'dark', backgroundM = 60, detailM = 5, sensitivity = 1, minSizeM = 6, max = 12, ignore = [], landBright = 165 } = {}) {
  const mpp = mPerPx(r.t);
  const step = Math.max(1, Math.ceil(Math.max(img.width, img.height) / 320));
  const W = Math.floor(img.width / step), H = Math.floor(img.height / step), cellM = step * mpp;
  const L = new Float32Array(W * H);
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    let s = 0;
    for (let b = 0; b < step; b++) for (let a = 0; a < step; a++) {
      const o = ((y * step + b) * img.width + x * step + a) * 4;
      s += 0.3 * img.rgba[o] + 0.59 * img.rgba[o + 1] + 0.11 * img.rgba[o + 2];
    }
    let v = s / (step * step);
    const u = (x + 0.5) * step, vv = (y + 0.5) * step;
    if (ignore.some(([u0, v0, u1, v1]) => u >= Math.min(u0, u1) && u <= Math.max(u0, u1) && vv >= Math.min(v0, v1) && vv <= Math.max(v0, v1))) v = NaN;
    if (kind === 'dark' && v > landBright) v = NaN;   // kara / beyaz arayüz arka planı bozmasın
    L[y * W + x] = v;
  }
  const S = boxBlur(L, W, H, Math.max(0, Math.round(detailM / cellM / 2)));
  const B = boxBlur(L, W, H, Math.max(2, Math.round(backgroundM / cellM / 2)));
  // Ham fark (koyu için ters çevrilmiş) ve yerel kontrasta göre normalize fark: derin, düşük kontrastlı sudaki
  // soluk lekeler (derindeki resif) sığdaki güçlü desenler kadar görünür olsun.
  const raw = new Float32Array(W * H), sq = new Float32Array(W * H);
  let sum2 = 0, cnt = 0;
  for (let i = 0; i < W * H; i++) {
    const a = Number.isNaN(S[i]) || Number.isNaN(B[i]) ? 0 : (S[i] - B[i]) * (kind === 'dark' ? -1 : 1);
    raw[i] = a; sq[i] = Number.isNaN(L[i]) ? NaN : a * a;
    if (!Number.isNaN(L[i])) { sum2 += a * a; cnt++; }
  }
  const gsd = Math.sqrt(sum2 / Math.max(1, cnt)) || 1;
  const LV = boxBlur(sq, W, H, Math.max(3, Math.round((backgroundM * 1.5) / cellM / 2)));
  const A = new Float32Array(W * H);
  for (let i = 0; i < W * H; i++) {
    const lsd = Math.sqrt(Number.isNaN(LV[i]) ? gsd * gsd : LV[i]);
    A[i] = raw[i] < 1.5 ? 0 : raw[i] / Math.max(lsd, gsd * 0.35);
  }
  const thr = 1.25 / Math.max(0.2, sensitivity);
  const lab = new Int32Array(W * H).fill(-1), comps = [];
  for (let i = 0; i < W * H; i++) {
    if (A[i] < thr || lab[i] >= 0) continue;
    const id = comps.length, stack = [i], cells = [];
    lab[i] = id;
    while (stack.length) {
      const k = stack.pop(); cells.push(k);
      const x = k % W, y = (k / W) | 0;
      for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
        const xx = x + dx, yy = y + dy, kk = yy * W + xx;
        if (xx < 0 || yy < 0 || xx >= W || yy >= H || lab[kk] >= 0 || A[kk] < thr * 0.7) continue;
        lab[kk] = id; stack.push(kk);
      }
    }
    comps.push(cells);
  }
  const blobs = [];
  comps.forEach((cells, id) => {
    const area = cells.length * cellM * cellM, diam = 2 * Math.sqrt(area / Math.PI);
    if (diam < minSizeM) return;
    let cx = 0, cy = 0, st = 0;
    for (const k of cells) { cx += (k % W) + 0.5; cy += ((k / W) | 0) + 0.5; st += raw[k]; }
    cx /= cells.length; cy /= cells.length;
    const rad = new Float32Array(16);
    for (const k of cells) {
      const dx = (k % W) + 0.5 - cx, dy = ((k / W) | 0) + 0.5 - cy, ang = Math.atan2(dy, dx);
      const bin = ((Math.round((ang / (2 * Math.PI)) * 16) % 16) + 16) % 16;
      rad[bin] = Math.max(rad[bin], Math.hypot(dx, dy) + 0.5);
    }
    const outline = [];
    for (let q = 0; q < 16; q++) {
      const rr = rad[q] || (rad[(q + 15) % 16] + rad[(q + 1) % 16]) / 2 || 0.5, ang = (q / 16) * 2 * Math.PI;
      const w = pxToWorld(r.t, (cx + Math.cos(ang) * rr) * step, (cy + Math.sin(ang) * rr) * step);
      outline.push(w.map((p) => +p.toFixed(1)));
    }
    const [wx, wz] = pxToWorld(r.t, cx * step, cy * step);
    blobs.push({ id, cx: +wx.toFixed(1), cz: +wz.toFixed(1), u: Math.round(cx * step), v: Math.round(cy * step), diam: +diam.toFixed(1), area: Math.round(area), strength: +(st / cells.length).toFixed(1), score: cells.reduce((t, k) => t + A[k], 0), outline });
  });
  blobs.sort((p, q) => q.score - p.score);
  const top = blobs.slice(0, max);
  top.forEach((b, i) => { b.label = String.fromCharCode(65 + i); });
  // Kaba ASCII harita (en çok 64 sütun): harf = leke, # / + / - = koyuluk (açık için parlaklık) derecesi
  const ac = Math.max(1, Math.ceil(W / 64)), rows = [];
  const byId = new Map(top.map((b) => [b.id, b.label]));
  for (let y = 0; y < H; y += ac * 2) {
    let row = '';
    for (let x = 0; x < W; x += ac) {
      const k = y * W + x, l = lab[k] >= 0 ? byId.get(lab[k]) : undefined;
      row += Number.isNaN(L[k]) ? '·' : l || (A[k] > thr * 1.6 ? '#' : A[k] > thr ? '+' : A[k] > thr * 0.5 ? '-' : ' ');
    }
    rows.push(row);
  }
  top.forEach((b) => delete b.score);
  return { blobs: top, ascii: rows.join('\n'), cellM, thr: +thr.toFixed(2), total: blobs.length };
}
