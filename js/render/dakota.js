// Paçoz'daki C-47: metre biriminde, yerel +x burun ve +z sağ kanat yönü.
import * as THREE from 'three';
import { branch, merge } from '../util/geom.js';
import { Noise2D, lerp, smoothstep } from '../util/noise.js';

const V = (x, y, z) => new THREE.Vector3(x, y, z);
const ALLOY = [0.62, 0.64, 0.60];
const FRAME = [0.24, 0.27, 0.23];
const EDGE = [0.36, 0.35, 0.28];
const SEAM = [0.43, 0.45, 0.40];
const DARK = [0.11, 0.13, 0.12];
const GROWTH = [0.23, 0.30, 0.17];
const noise = new Noise2D(47);
const CHORD = [0, 0.12, 0.31, 0.55, 0.78, 1];
const MAIN_WING = [
  [0.45, -1.06, -6.25, 0.68, 0.46], [2.9, -1.04, -6.19, 0.69, 0.42], [5.8, -1.21, -6.03, 0.77, 0.34],
  [8.9, -2.11, -5.92, 0.91, 0.29], [11.0, -2.83, -5.65, 1.05, 0.23], [12.65, -3.45, -5.61, 1.18, 0.16],
  [13.65, -4.01, -5.53, 1.29, 0.12], [14.35, -4.52, -5.32, 1.37, 0.07], [14.55, -4.93, -5.10, 1.40, 0.02],
];
const missingPanel = (side, i, j) => (i >= (side < 0 ? 4 : 3) && j === 4) || (side < 0 && i === 5 && j === 3);

function skin(positions, indices) {
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  g.setIndex(indices);
  g.computeVertexNormals();
  return g;
}

function joint(parts, a, b, width, color = FRAME) {
  parts.push({ geo: branch(a, b, width, width * 0.85, 6), color });
}

function box(parts, center, size, color = FRAME) {
  parts.push({ geo: new THREE.BoxGeometry(...size).translate(...center), color });
}

function finished(parts) {
  const mesh = merge(parts.map(({ geo, color }) => ({ geo, color: (p, i) => {
    const x = p.getX(i), y = p.getY(i), z = p.getZ(i);
    const mottling = noise.fbm(x * 0.76 + y * 0.38, z * 0.76 - y * 0.41, 3);
    const fouling = smoothstep(0.03, 0.62, mottling) * (0.48 + 0.25 * (1 - smoothstep(0, 2, y)));
    return color.map((v, channel) => lerp(v, GROWTH[channel], fouling) * (0.88 + 0.22 * mottling));
  } })));
  for (const { geo } of parts) geo.dispose();
  return mesh;
}

// Kesik kenar boyunca sac gövde, açık pencereler ve içten görünen taşıyıcı halkalar.
function fuselage(parts, stations, opening, cut) {
  const segments = 32, positions = [], indices = [];
  const point = (j, k, shrink = 0) => {
    const [x, center, ry, rz] = stations[j];
    const a = k * Math.PI * 2 / segments;
    const tear = j === cut ? 0.24 * Math.sin(k * 2.1) + 0.36 * Math.sin(k * 0.62) : 0;
    return V(x + tear, center + (ry - shrink) * Math.sin(a), (rz - shrink) * Math.cos(a));
  };
  for (let j = 0; j < stations.length; j++) {
    for (let k = 0; k < segments; k++) positions.push(...point(j, k));
  }
  for (let j = 0; j < stations.length - 1; j++) {
    for (let k = 0; k < segments; k++) {
      const a = j * segments + k, b = j * segments + (k + 1) % segments;
      if (opening(j, k)) continue;
      indices.push(a, a + segments, b, b, a + segments, b + segments);
    }
  }
  parts.push({ geo: skin(positions, indices), color: ALLOY });
  for (let k = 0; k < segments; k++) joint(parts, point(cut, k), point(cut, k + 1), 0.04, EDGE);
  // Halkalar ve kirişler dış yüzeyin içine alınır, yarıktan bakıldığında görünür.
  for (let j = 0; j < stations.length; j += 2) {
    if (stations[j][2] < 0.4 || j === cut) continue;
    for (let k = 0; k < segments; k += 2) joint(parts, point(j, k, 0.06), point(j, k + 2, 0.06), 0.035);
  }
  for (let j = 2; j < stations.length - 2; j += 2) {
    for (let k = 0; k < segments; k++) {
      if (opening(j - 1, k) || opening(j, k)) continue;
      const a = point(j, k, -0.012), b = point(j, k + 1, -0.012);
      joint(parts, a, b, 0.010, SEAM);
      if (k % 4 === 0) parts.push({ geo: new THREE.SphereGeometry(0.024, 5, 4).translate(...a), color: SEAM });
    }
  }
  const inner = cut === 0 ? 1 : cut - 1;
  for (const k of [0, 4, 8, 12, 16, 20, 24, 28]) joint(parts, point(cut, k, 0.08), point(inner, k, 0.12), 0.045);
}

// İçeri doğru daralan gerçek profilli kanat; eksik firar panelleri altında nervür bırakır.
function foil(parts, sections, { side = 1, missing = () => false, roof = false } = {}) {
  const point = (i, u, surface) => {
    const [span, leading, trailing, center, half] = sections[i];
    const x = lerp(leading, trailing, u);
    const y = center + surface * (0.018 + half * Math.sin(Math.PI * u) ** 0.72);
    return roof ? V(x, span, -y) : V(x, y, side * span);
  };
  for (const surface of [1, -1]) {
    const positions = [], indices = [];
    for (let i = 0; i < sections.length; i++) for (const u of CHORD) positions.push(...point(i, u, surface));
    const stride = CHORD.length;
    for (let i = 0; i < sections.length - 1; i++) {
      for (let j = 0; j < stride - 1; j++) {
        if (missing(i, j, surface)) continue;
        const a = i * stride + j, b = a + stride;
        if (surface * side > 0) indices.push(a, a + 1, b, a + 1, b + 1, b);
        else indices.push(a, b, a + 1, a + 1, b, b + 1);
      }
    }
    parts.push({ geo: skin(positions, indices), color: surface === 1 ? ALLOY : [0.35, 0.39, 0.36] });
  }
  for (let i = 0; i < sections.length - 1; i++) {
    joint(parts, point(i, 0, 0), point(i + 1, 0, 0), 0.035, EDGE);
    joint(parts, point(i, 0.57, 0), point(i + 1, 0.57, 0), 0.065);
    for (const u of [0.31, 0.55]) joint(parts, point(i, u, 1), point(i + 1, u, 1), 0.012, SEAM);
    for (let j = 0; j < CHORD.length - 1; j++) {
      if (missing(i, j, 1)) continue;
      joint(parts, point(i, CHORD[j], 1), point(i, CHORD[j + 1], 1), 0.012, SEAM);
    }
    if (!missing(i, 4, 1)) continue;
    for (const t of [0, 0.45, 0.82]) {
      const from = point(i, 0.54, 0).lerp(point(i + 1, 0.54, 0), t);
      const to = point(i, 0.96, 0).lerp(point(i + 1, 0.96, 0), t);
      joint(parts, from, to, 0.043, EDGE);
    }
  }
}

// Pratt & Whitney çift sıralı yıldız motor. Bağlı motorun kaportası, kopan motorun silindirleri açıkta.
function radialEngine(cowled) {
  const parts = [];
  const cyl = (r0, r1, length, x, color, open = false) => {
    const geo = new THREE.CylinderGeometry(r1, r0, length, 28, 1, open).rotateZ(-Math.PI / 2).translate(x, 0, 0);
    parts.push({ geo, color });
  };
  cyl(0.48, 0.42, 0.92, -0.12, DARK);
  if (cowled) {
    cyl(0.52, 0.77, 1.48, -1.0, ALLOY);
    cyl(0.77, 0.69, 0.55, 0.02, ALLOY, true);
  }
  for (let row = 0; row < 2; row++) {
    for (let i = 0; i < 7; i++) {
      const a = (i + row * 0.5) * Math.PI * 2 / 7;
      const x = 0.05 - row * 0.47, y = Math.cos(a), z = Math.sin(a);
      joint(parts, V(x, y * 0.29, z * 0.29), V(x, y * 0.67, z * 0.67), 0.11, FRAME);
      for (const r of [0.47, 0.52, 0.57, 0.62]) joint(parts, V(x, y * r, z * r), V(x, y * (r + 0.023), z * (r + 0.023)), 0.14, EDGE);
    }
  }
  cyl(0.24, 0.19, 0.42, 0.60, EDGE);
  cyl(0.10, 0.07, 0.16, 0.88, ALLOY);
  const blade = new THREE.Shape();
  blade.moveTo(-0.095, 0.18); blade.lineTo(-0.19, 0.64); blade.quadraticCurveTo(-0.26, 1.36, -0.12, 1.71);
  blade.quadraticCurveTo(0.10, 1.79, 0.13, 1.55); blade.quadraticCurveTo(0.14, 0.85, 0.08, 0.18); blade.closePath();
  for (let i = 0; i < 3; i++) {
    const geo = new THREE.ExtrudeGeometry(blade, { depth: 0.065, bevelEnabled: false, curveSegments: 8 });
    geo.rotateY(Math.PI / 2).rotateX(0.24 + i * Math.PI * 2 / 3).translate(0.69, 0, 0);
    parts.push({ geo, color: FRAME });
  }
  return parts;
}

function detachedEngine() {
  const parts = radialEngine(false);
  for (const { geo } of parts) geo.rotateZ(1.48).translate(0, 0.80, 0);
  return finished(parts);
}

function mainSection() {
  const parts = [];
  const stations = [
    [-8.1, 1.47, 1.39, 1.16], [-6.8, 1.47, 1.42, 1.2], [-5.9, 1.47, 1.43, 1.23], [-5.15, 1.47, 1.43, 1.23],
    [-4.65, 1.47, 1.44, 1.23], [-3.95, 1.47, 1.44, 1.23], [-3.45, 1.46, 1.42, 1.21], [-2.76, 1.46, 1.42, 1.2],
    [-2.26, 1.45, 1.40, 1.18], [-1.27, 1.44, 1.33, 1.14], [-0.62, 1.42, 1.25, 1.10],
    [0.12, 1.37, 1.12, 1.01], [0.67, 1.22, 0.92, 0.86], [1.36, 1.05, 0.67, 0.61], [2.01, 0.98, 0.35, 0.33], [2.30, 0.99, 0.018, 0.018],
  ];
  fuselage(parts, stations, (j, k) => {
    const window = [2, 4, 6, 9].includes(j) && (k === 0 || k === 1 || k === 14 || k === 15);
    const windshield = (j === 10 && (k === 2 || k === 3 || k === 12 || k === 13))
      || (j === 11 && ((k >= 3 && k <= 6) || (k >= 8 && k <= 11)));
    return window || windshield || (j === 0 && k > 5 && k < 11) || (j === 1 && k >= 25 && k <= 29);
  }, 0);
  box(parts, [-4.1, 0.84, 0], [7.4, 0.07, 1.75], DARK);
  for (const z of [-0.43, 0.43]) {
    box(parts, [-0.57, 1.02, z], [0.47, 0.10, 0.42]);
    box(parts, [-0.8, 1.31, z], [0.08, 0.62, 0.42]);
  }
  box(parts, [0.44, 1.42, 0], [0.31, 0.22, 1.62], DARK);
  for (const side of [-1, 1]) {
    foil(parts, MAIN_WING, { side, missing: (i, j) => missingPanel(side, i, j) });
  }
  for (const part of radialEngine(true)) {
    part.geo.translate(-1.12, 1.00, -4.12);
    parts.push(part);
  }
  // Boş bağlantı ve kanadın altındaki eğilmiş motor askısı.
  for (const z of [3.72, 4.52]) joint(parts, V(-1.3, 1.1, z), V(-3.4, 0.75, z), 0.12, EDGE);
  return finished(parts);
}

function tailSection() {
  const parts = [];
  fuselage(parts, [
    [-4.9, 0.75, 0.06, 0.07], [-4.48, 0.84, 0.28, 0.33], [-3.6, 0.93, 0.57, 0.54], [-2.35, 1.0, 0.73, 0.65],
    [-1.07, 1.13, 0.88, 0.77], [0.2, 1.24, 1.0, 0.91], [1.18, 1.32, 1.13, 1.00], [2.02, 1.38, 1.2, 1.04],
    [2.81, 1.41, 1.30, 1.09], [3.56, 1.43, 1.35, 1.12], [4.36, 1.45, 1.38, 1.15],
  ], (j, k) => (j === 6 && (k <= 1 || k === 14 || k === 15))
    || (j === 8 && k >= 12 && k <= 18) || (j === 9 && k >= 9 && k <= 20), 10);
  box(parts, [1.32, 0.83, 0], [4.1, 0.07, 1.35], DARK);
  const stabilizer = [[0.28, -1.42, -4.50, 0.93, 0.19], [1.72, -1.80, -4.69, 0.97, 0.15], [2.75, -2.28, -4.72, 1.0, 0.12], [3.68, -2.75, -4.68, 1.03, 0.08], [4.26, -3.31, -4.56, 1.06, 0.05], [4.46, -3.8, -4.26, 1.07, 0.02]];
  for (const side of [-1, 1]) foil(parts, stabilizer, { side, missing: (i, j) => i >= 1 && (j === 4 || (side > 0 && i > 2 && j === 3)) });
  foil(parts, [[1.08, -0.95, -4.82, 0, 0.18], [1.58, -2.0, -4.88, 0, 0.16], [2.5, -2.62, -4.72, 0, 0.13], [3.4, -3.12, -4.54, 0, 0.09], [4.18, -3.6, -4.27, 0, 0.05], [4.42, -3.79, -4.04, 0, 0.02]], { roof: true, missing: (i, j) => i <= 2 && j === 4 });
  return finished(parts);
}

export function dakotaGeometries() {
  return { dakota_engine: detachedEngine(), dakota_wing: mainSection(), dakota_tail: tailSection() };
}

// Küreler, ayrı parçaların görünen gövde ve taşıyıcılarına oturur.
export const DAKOTA_COLLIDERS = {
  dakota_engine: [[0, 0.7, 0, 0.68], [0, 1.45, 0, 0.43]],
  dakota_wing: [
    ...[-7.3, -5.6, -3.9, -2.2, -0.6, 0.8].map((x) => [x, 1.40, 0, x > 0 ? 0.8 : 1.16]),
    [-1.15, 1.0, -4.12, 0.77],
  ],
  dakota_tail: [
    ...[-2.9, -1.5, 0.05, 1.66, 3.15, 4.02].map((x) => [x, 1.12, 0, x < -1 ? 0.66 : 1.05]),
    [-3.6, 1.04, -2.0, 0.61], [-3.6, 1.04, 2.0, 0.61], [-3.95, 1.05, -3.35, 0.46], [-3.95, 1.05, 3.35, 0.46],
    [-3.3, 1.9, 0, 0.58], [-3.55, 2.9, 0, 0.48], [-3.84, 3.75, 0, 0.37],
  ],
};

// Kanat sacı: aynı profilden türetilen ince kutular, kopuk firar panellerini boş bırakır.
export const DAKOTA_WING_BOXES = [-1, 1].flatMap((side) => MAIN_WING.slice(1).map((b, i) => {
  const a = MAIN_WING[i];
  const cut = CHORD.findIndex((_, j) => missingPanel(side, i, j));
  const chord = cut < 0 ? 1 : CHORD[cut];
  const front = Math.min(a[1], b[1]);
  const rear = Math.max(lerp(a[1], a[2], chord), lerp(b[1], b[2], chord));
  return [(front + rear) / 2, (a[3] + b[3]) / 2, (a[0] + b[0]) / 2 * side,
    (front - rear) / 2, (a[4] + b[4]) / 2, (b[0] - a[0]) / 2];
}));
