// Prosedürel, kenarları birleşen (tileable) yüzey dokuları: albedo (RGB) + yükseklik (A) ve normal haritası.
// Harici görsel dosyası gerekmez; sayfa açılışında bir kez üretilir ve tüm haritalarda paylaşılır.
import * as THREE from 'three';

function hash2(x, y, s) {
  let h = Math.imul(x | 0, 0x27d4eb2d) ^ Math.imul((y | 0) + 0x165667b1, 0x85ebca6b) ^ Math.imul((s | 0) + 0x9e3779b9, 0xc2b2ae35);
  h = Math.imul(h ^ (h >>> 15), 0x2c1b3c6d);
  h = Math.imul(h ^ (h >>> 12), 0x297a2d39);
  h ^= h >>> 15;
  return (h >>> 0) / 4294967296;
}
const wrap = (a, P) => ((a % P) + P) % P;
const sstep = (a, b, x) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };

/** Periyodik değer gürültüsü; x,y kafes biriminde, periyot P kafes */
function vnoise(x, y, P, s) {
  const ix = Math.floor(x), iy = Math.floor(y), fx = x - ix, fy = y - iy;
  const u = fx * fx * (3 - 2 * fx), v = fy * fy * (3 - 2 * fy);
  const x0 = wrap(ix, P), x1 = wrap(ix + 1, P), y0 = wrap(iy, P), y1 = wrap(iy + 1, P);
  const a = hash2(x0, y0, s), b = hash2(x1, y0, s), c = hash2(x0, y1, s), d = hash2(x1, y1, s);
  return a + (b - a) * u + (c - a) * v + (a - b - c + d) * u * v;
}
function fbm(x, y, P, oct, s) {
  let sum = 0, amp = 0.5, f = 1, norm = 0;
  for (let o = 0; o < oct; o++) { sum += amp * vnoise(x * f, y * f, P * f, s + o * 31); norm += amp; amp *= 0.5; f *= 2; }
  return sum / norm;
}
/** Periyodik hücresel gürültü: W.f1, W.f2 (en yakın iki nokta), W.id (en yakın hücrenin kimliği 0..1) */
const W = { f1: 0, f2: 0, id: 0 };
function worley(x, y, P, s) {
  const ix = Math.floor(x), iy = Math.floor(y);
  let f1 = 9, f2 = 9, id = 0;
  for (let j = -1; j <= 1; j++) for (let i = -1; i <= 1; i++) {
    const cx = ix + i, cy = iy + j, wx = wrap(cx, P), wy = wrap(cy, P);
    const px = cx + hash2(wx, wy, s), py = cy + hash2(wx, wy, s + 1);
    const d = Math.hypot(px - x, py - y);
    if (d < f1) { f2 = f1; f1 = d; id = hash2(wx, wy, s + 2); } else if (d < f2) f2 = d;
  }
  W.f1 = f1; W.f2 = f2; W.id = id;
  return W;
}

function dataTex(data, N) {
  const t = new THREE.DataTexture(data, N, N, THREE.RGBAFormat);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.magFilter = THREE.LinearFilter; t.minFilter = THREE.LinearMipmapLinearFilter;
  t.generateMipmaps = true; t.anisotropy = 8; t.needsUpdate = true;
  return t;
}

/** fn(u, v) → [r, g, b, h]; albedo 0..1.6 aralığında (1 = nötr), h serbest ölçekli */
function build(N, bump, fn) {
  const H = new Float32Array(N * N), A = new Float32Array(N * N * 3);
  let lo = Infinity, hi = -Infinity;
  for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
    const r = fn(x / N, y / N), k = y * N + x;
    A[k * 3] = r[0]; A[k * 3 + 1] = r[1]; A[k * 3 + 2] = r[2]; H[k] = r[3];
    if (r[3] < lo) lo = r[3]; if (r[3] > hi) hi = r[3];
  }
  const span = hi - lo || 1;
  const a = new Uint8Array(N * N * 4), n = new Uint8Array(N * N * 4);
  for (let k = 0; k < N * N; k++) H[k] = (H[k] - lo) / span;
  for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
    const k = y * N + x;
    for (let c = 0; c < 3; c++) a[k * 4 + c] = Math.max(0, Math.min(255, Math.round((A[k * 3 + c] / 1.6) * 255)));
    a[k * 4 + 3] = Math.round(H[k] * 255);
    const dx = H[y * N + ((x + 1) % N)] - H[y * N + ((x - 1 + N) % N)];
    const dy = H[((y + 1) % N) * N + x] - H[((y - 1 + N) % N) * N + x];
    let nx = -dx * bump, ny = -dy * bump, nz = 1;
    const l = Math.hypot(nx, ny, nz); nx /= l; ny /= l; nz /= l;
    n[k * 4] = Math.round((nx * 0.5 + 0.5) * 255); n[k * 4 + 1] = Math.round((ny * 0.5 + 0.5) * 255); n[k * 4 + 2] = Math.round((nz * 0.5 + 0.5) * 255); n[k * 4 + 3] = 255;
  }
  return { a: dataTex(a, N), n: dataTex(n, N) };
}

const TAU = Math.PI * 2;
const MAKERS = {
  // Kum: rüzgâr/dalga dalgacıkları (~15 cm), ince tane, yer yer kabuk kırıntısı ve çakıl. Döşeme 2 m.
  sand: () => build(512, 9, (u, v) => {
    const w = fbm(u * 4, v * 4, 4, 3, 11) - 0.5;
    const ph = u * 13 + v * 2 + w * 2.4;
    let rip = 0.5 + 0.5 * Math.sin(TAU * ph);
    rip = Math.pow(rip, 1.6);
    const amp = 0.35 + 0.65 * fbm(u * 3, v * 3, 3, 2, 21);
    const g1 = vnoise(u * 256, v * 256, 256, 31), g2 = vnoise(u * 96, v * 96, 96, 37);
    worley(u * 36, v * 36, 36, 41);
    const peb = W.id > 0.86 ? 1 - sstep(0.06, 0.2, W.f1) : 0, pid = W.id;
    const blot = 0.93 + 0.14 * fbm(u * 2, v * 2, 2, 3, 51);
    let al = (1.0 - (1 - rip) * amp * 0.14 + (g2 - 0.5) * 0.14 + (g1 - 0.5) * 0.16) * blot;
    let r = al * 1.02, g = al, b = al * 0.95;
    if (peb > 0) { const pc = pid > 0.94 ? [1.35, 1.3, 1.2] : pid > 0.9 ? [0.55, 0.5, 0.46] : [1.05, 0.88, 0.78]; r = r + (pc[0] - r) * peb; g = g + (pc[1] - g) * peb; b = b + (pc[2] - b) * peb; }
    return [r, g, b, rip * amp * 0.8 + g2 * 0.12 + g1 * 0.07 + peb * 0.3];
  }),
  // Kaya: yuvarlak tümsekler, pürüz, katmanlanma, seyrek kıvrımlı çatlaklar, oyuklar. Döşeme ~3.2 m.
  rock: () => build(512, 11, (u, v) => {
    const b = fbm(u * 8, v * 8, 8, 5, 71);
    const wx = (fbm(u * 3, v * 3, 3, 3, 101) - 0.5) * 0.9, wy = (fbm(u * 3, v * 3, 3, 3, 111) - 0.5) * 0.9;
    worley(u * 4 + wx, v * 4 + wy, 4, 61);
    const edge = W.f2 - W.f1, knob = 1 - sstep(0, 0.85, W.f1), pid = W.id;
    const crackMask = sstep(0.55, 0.62, fbm(u * 4, v * 4, 4, 2, 121));
    const crack = 1 - (1 - sstep(0.0, 0.04, edge)) * crackMask;
    worley(u * 11 + wy, v * 11 + wx, 11, 141);
    const knob2 = 1 - sstep(0, 0.9, W.f1);
    const ridge = 1 - Math.abs(fbm(u * 6, v * 6, 6, 4, 81) * 2 - 1);
    worley(u * 40, v * 40, 40, 91);
    const pit = W.id > 0.86 ? sstep(0.2, 0.03, W.f1) * (0.5 + 0.5 * W.id) : 0;
    const strata = 0.5 + 0.5 * Math.sin(TAU * (v * 6 + b * 2.2));
    const fine = vnoise(u * 220, v * 220, 220, 97), mid = fbm(u * 24, v * 24, 24, 3, 131);
    let al = 0.8 + (b - 0.5) * 0.45 + (pid - 0.5) * 0.08 + knob * 0.1 + knob2 * 0.06 + (fine - 0.5) * 0.14 + (mid - 0.5) * 0.22;
    al *= 0.82 + 0.18 * crack; al *= 1 - pit * 0.2;
    if (fine > 0.9) al += 0.1;
    return [al * (1.03 + (b - 0.5) * 0.08), al, al * (0.95 - (b - 0.5) * 0.06),
      knob * 0.55 + knob2 * 0.3 + b * 0.45 + ridge * 0.18 + mid * 0.22 + strata * 0.04 - (1 - crack) * 0.15 - pit * 0.12 + fine * 0.05];
  }),
  // Mercan polipleri: sık kabarcıklar ve ortada ağız çukuru. Döşeme 0.25 m.
  polyp: () => build(256, 5, (u, v) => {
    worley(u * 16, v * 16, 16, 7);
    const bump = 1 - sstep(0, 0.55, W.f1), mouth = sstep(0.13, 0.0, W.f1), id = W.id;
    const f = fbm(u * 8, v * 8, 8, 3, 9);
    const al = 0.78 + bump * 0.34 - mouth * 0.4 + (f - 0.5) * 0.2 + (id - 0.5) * 0.08;
    return [al, al, al, bump * 0.8 - mouth * 0.5 + f * 0.15];
  }),
  // Beyin mercanı: kıvrımlı, labirent gibi sırt ve oluklar. Döşeme 0.45 m.
  brain: () => build(256, 6, (u, v) => {
    const n = fbm(u * 5, v * 5, 5, 3, 13) * 15 + fbm(u * 3, v * 3, 3, 2, 17) * 5;
    const s = Math.abs(Math.sin(Math.PI * n));
    const ridge = sstep(0.12, 0.7, s), g = vnoise(u * 128, v * 128, 128, 19);
    const al = 0.62 + ridge * 0.5 + (g - 0.5) * 0.1;
    return [al, al * 0.98, al * 0.92, ridge + g * 0.08];
  }),
  // Sünger: gözenekli yüzey. Döşeme 0.35 m.
  sponge: () => build(256, 5, (u, v) => {
    worley(u * 12, v * 12, 12, 23);
    const pore = sstep(0.07, 0.24, W.f1), f = fbm(u * 10, v * 10, 10, 3, 29);
    const al = 0.42 + pore * 0.62 + (f - 0.5) * 0.25;
    return [al, al, al, pore * 0.7 + f * 0.3];
  }),
};

const cache = {};
/** Ad: sand | rock | polyp | brain | sponge → { a: albedo+yükseklik, n: normal } (önbellekli) */
export function surface(name) {
  return cache[name] || (cache[name] = MAKERS[name]());
}
