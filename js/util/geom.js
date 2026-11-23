// Basit geometri birleştirme ve prosedürel parça yardımcıları.
import * as THREE from 'three';

// Geometrileri (indekssiz) birleştir; isteğe bağlı vertex rengi ekle.
export function merge(parts) {
  const geos = parts.map(({ geo, matrix, color }) => {
    let g = geo.index ? geo.toNonIndexed() : geo.clone();
    if (matrix) g.applyMatrix4(matrix);
    const n = g.attributes.position.count;
    if (!g.attributes.normal) g.computeVertexNormals();
    const c = new Float32Array(n * 3);
    const col = color || [1, 1, 1];
    for (let i = 0; i < n; i++) {
      const cc = typeof col === 'function' ? col(g.attributes.position, i) : col;
      c[i * 3] = cc[0]; c[i * 3 + 1] = cc[1]; c[i * 3 + 2] = cc[2];
    }
    g.setAttribute('color', new THREE.BufferAttribute(c, 3));
    return g;
  });
  let total = 0;
  for (const g of geos) total += g.attributes.position.count;
  const pos = new Float32Array(total * 3), nor = new Float32Array(total * 3), col = new Float32Array(total * 3);
  let o = 0;
  for (const g of geos) {
    pos.set(g.attributes.position.array, o * 3);
    nor.set(g.attributes.normal.array, o * 3);
    col.set(g.attributes.color.array, o * 3);
    o += g.attributes.position.count;
    g.dispose();
  }
  const out = new THREE.BufferGeometry();
  out.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  out.setAttribute('normal', new THREE.BufferAttribute(nor, 3));
  out.setAttribute('color', new THREE.BufferAttribute(col, 3));
  out.computeBoundingSphere();
  return out;
}

const _m = new THREE.Matrix4(), _q = new THREE.Quaternion(), _s = new THREE.Vector3(), _p = new THREE.Vector3(), _e = new THREE.Euler();
export function mat(px, py, pz, rx = 0, ry = 0, rz = 0, sx = 1, sy = 1, sz = 1) {
  _e.set(rx, ry, rz);
  _q.setFromEuler(_e);
  return new THREE.Matrix4().compose(_p.set(px, py, pz), _q, _s.set(sx, sy, sz));
}

// Bir noktadan yön boyunca konik dal
export function branch(from, to, r0, r1, seg = 5) {
  const dir = new THREE.Vector3().subVectors(to, from);
  const len = dir.length();
  const g = new THREE.CylinderGeometry(r1, r0, len, seg, 1, true);
  g.translate(0, len / 2, 0);
  _q.setFromUnitVectors(new THREE.Vector3(0, 1, 0), dir.normalize());
  _m.compose(from, _q, _s.set(1, 1, 1));
  g.applyMatrix4(_m);
  return g;
}

// Gürültüyle yüzeyi bozulmuş küre (kaya / beyin mercanı)
export function lumpySphere(radius, detail, amp, rnd, grooves = 0) {
  const g = new THREE.IcosahedronGeometry(radius, detail);
  const p = g.attributes.position;
  const ox = rnd() * 10, oy = rnd() * 10;
  for (let i = 0; i < p.count; i++) {
    const x = p.getX(i), y = p.getY(i), z = p.getZ(i);
    const l = Math.hypot(x, y, z);
    let d = 1 + amp * (Math.sin(x * 3.1 + ox) * Math.sin(y * 2.7 + oy) * Math.sin(z * 3.3) * 0.6 + Math.sin(x * 7 + z * 5) * 0.2);
    if (grooves) d += grooves * Math.sin((x * 9 + Math.sin(z * 6) * 1.5 + y * 4) * 1.6);
    p.setXYZ(i, (x / l) * radius * d, (y / l) * radius * d, (z / l) * radius * d);
  }
  g.computeVertexNormals();
  return grooves || amp < 0.2 ? smoothNormals(g) : g;
}

// İndekssiz geometride aynı konumdaki köşelerin normallerini ortala (pürüzsüz gölgeleme)
export function smoothNormals(g) {
  const p = g.attributes.position, n = g.attributes.normal;
  const map = new Map();
  const key = (i) => `${p.getX(i).toFixed(4)},${p.getY(i).toFixed(4)},${p.getZ(i).toFixed(4)}`;
  for (let i = 0; i < p.count; i++) {
    const k = key(i);
    const a = map.get(k) || [0, 0, 0];
    a[0] += n.getX(i); a[1] += n.getY(i); a[2] += n.getZ(i);
    map.set(k, a);
  }
  for (let i = 0; i < p.count; i++) {
    const a = map.get(key(i));
    const l = Math.hypot(a[0], a[1], a[2]) || 1;
    n.setXYZ(i, a[0] / l, a[1] / l, a[2] / l);
  }
  n.needsUpdate = true;
  return g;
}
