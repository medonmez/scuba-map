// Birinci şahıs kol ve el modelleri: neopren ön kol (manşet, dikiş, renk bandı), eklemli parmaklarla el
// (çıplak ten ya da eldiven). El yerel ekseni: bilek orijinde, parmaklar -z, avuç -y, ön kol +z.
import * as THREE from 'three';
import { patchMaterial } from '../render/water.js';

const sstep = (a, b, x) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };

let neoTex = null;
function neopreneBump() {
  if (neoTex) return neoTex;
  const c = document.createElement('canvas'); c.width = c.height = 128;
  const g = c.getContext('2d');
  const img = g.createImageData(128, 128);
  for (let i = 0; i < img.data.length; i += 4) {
    const v = 110 + Math.random() * 40;
    img.data[i] = img.data[i + 1] = img.data[i + 2] = v; img.data[i + 3] = 255;
  }
  g.putImageData(img, 0, 0);
  neoTex = new THREE.CanvasTexture(c);
  neoTex.wrapS = neoTex.wrapT = THREE.RepeatWrapping;
  neoTex.repeat.set(6, 10);
  return neoTex;
}

const noShadow = (m) => { m.castShadow = false; m.receiveShadow = false; m.frustumCulled = false; return m; };

export function materials(glove) {
  const skin = patchMaterial(new THREE.MeshStandardMaterial({ color: 0xc89478, roughness: 0.55 }));
  const gloveM = patchMaterial(new THREE.MeshStandardMaterial({ color: 0x1a1d20, roughness: 0.82, bumpMap: neopreneBump(), bumpScale: 0.6 }));
  const sleeve = patchMaterial(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.8, bumpMap: neopreneBump(), bumpScale: 0.8 }));
  return { hand: glove ? gloveM : skin, sleeve, skin, glove: gloveM };
}

// Ön kol: bilekten (z=0) dirseğe (+z) daralan değil genişleyen, elips kesitli neopren kol
export function buildForearm(mat, { length = 0.3, accent = [0.1, 0.45, 0.7] } = {}) {
  const geo = new THREE.CylinderGeometry(1, 1, length, 32, 18, true);
  geo.rotateX(Math.PI / 2);                  // ekseni z yap
  geo.translate(0, 0, length / 2);           // 0..length
  const pos = geo.attributes.position;
  const col = new Float32Array(pos.count * 3);
  const base = [0.045, 0.05, 0.055], seam = [0.12, 0.13, 0.14];
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i), y = pos.getY(i), z = pos.getZ(i);
    const t = z / length;
    const r = 0.03 + 0.017 * sstep(0.02, 0.6, t) - 0.002 * sstep(0.8, 1, t);
    pos.setXYZ(i, x * r * 1.18, y * r * 0.92, z);
    const ang = Math.atan2(y, x);
    let c = base;
    if (t > 0.07 && t < 0.11) c = accent;                                  // renk bandı
    else if (Math.abs(Math.abs(ang) - Math.PI / 2) < 0.05 && ang < 0) c = seam; // alt dikiş
    else if (Math.abs(ang) < 0.04) c = seam;                                // yan dikiş
    col.set(c, i * 3);
  }
  geo.setAttribute('color', new THREE.BufferAttribute(col, 3));
  geo.computeVertexNormals();
  const g = new THREE.Group();
  g.add(noShadow(new THREE.Mesh(geo, mat)));
  // Manşet kenarı (bilek ucunda kalın kıvrım)
  const cuff = new THREE.TorusGeometry(0.0305, 0.0035, 8, 32);
  cuff.scale(1.18, 0.92, 1);
  const cm = noShadow(new THREE.Mesh(cuff, mat));
  cm.position.z = 0.003;
  g.add(cm);
  g.userData.radiusAt = (z) => { const t = z / length; return 0.03 + 0.017 * sstep(0.02, 0.6, t) - 0.002 * sstep(0.8, 1, t); };
  return g;
}

function capsule(r, len, mat) {
  const g = new THREE.CapsuleGeometry(r, Math.max(0.001, len - r * 2 + r * 0.6), 6, 14);
  g.rotateX(Math.PI / 2);
  g.translate(0, 0, -len / 2);
  return noShadow(new THREE.Mesh(g, mat));
}

const FINGERS = [ // [x (başparmak tarafından), z taban, uzunluklar, yarıçap]
  [0.027, -0.088, [0.042, 0.026, 0.02], 0.0088],
  [0.009, -0.093, [0.047, 0.029, 0.021], 0.0092],
  [-0.009, -0.09, [0.044, 0.027, 0.02], 0.0087],
  [-0.026, -0.082, [0.034, 0.021, 0.018], 0.0077],
];

/**
 * side: +1 sol el (avuç aşağıdayken başparmak +x), -1 sağ el.
 * Dönüş: { group, pose(curls, thumb) }
 */
export function buildHand(mat, { side = 1, glove = false } = {}) {
  const hand = new THREE.Group();
  const fat = glove ? 1.14 : 1;
  // Avuç: kareleştirilmiş elipsoid
  const palm = new THREE.SphereGeometry(1, 28, 18);
  const p = palm.attributes.position;
  for (let i = 0; i < p.count; i++) {
    let x = p.getX(i), y = p.getY(i), z = p.getZ(i);
    x = Math.sign(x) * Math.pow(Math.abs(x), 0.62);
    z = Math.sign(z) * Math.pow(Math.abs(z), 0.7);
    const heel = 1 + 0.25 * Math.max(0, z);          // bileğe doğru kalınlaşır
    p.setXYZ(i, x * 0.042 * fat, y * 0.0145 * fat * heel, z * 0.047);
  }
  palm.computeVertexNormals();
  palm.translate(0, 0, -0.05);
  hand.add(noShadow(new THREE.Mesh(palm, mat)));
  // Bilek bağlantısı
  const wrist = new THREE.CylinderGeometry(0.024 * fat, 0.026 * fat, 0.03, 20);
  wrist.rotateX(Math.PI / 2); wrist.scale(1.15, 0.72, 1); wrist.translate(0, 0, -0.006);
  hand.add(noShadow(new THREE.Mesh(wrist, mat)));

  const chains = [];
  for (const [fx, fz, lens, r] of FINGERS) {
    const segs = [];
    let parent = hand;
    let x = side * fx, z = fz, rr = r * fat;
    for (let k = 0; k < 3; k++) {
      const j = new THREE.Group();
      j.position.set(k === 0 ? x : 0, k === 0 ? 0.001 : 0, k === 0 ? z : -lens[k - 1]);
      j.rotation.order = 'YXZ';
      j.add(capsule(rr, lens[k], mat));
      parent.add(j);
      segs.push(j);
      parent = j;
      rr *= 0.9;
    }
    chains.push(segs);
  }
  // Başparmak: avucun yanından öne-dışa
  const thumb = [];
  {
    let parent = hand;
    const lens = [0.038, 0.03, 0.025];
    let rr = 0.0108 * fat;
    for (let k = 0; k < 3; k++) {
      const j = new THREE.Group();
      j.rotation.order = 'YXZ';
      if (k === 0) { j.position.set(side * 0.03, -0.004, -0.022); j.rotation.set(-0.25, -side * 0.75, side * 0.5); }
      else j.position.z = -lens[k - 1];
      j.add(capsule(rr, lens[k], mat));
      parent.add(j);
      thumb.push(j);
      parent = j;
      rr *= 0.9;
    }
  }
  const pose = (curl = [0.3, 0.35, 0.25], tc = [0.15, 0.2], spread = 0.06) => {
    chains.forEach((segs, i) => {
      const extra = i * 0.08;                       // serçe parmağa doğru daha kıvrık
      segs[0].rotation.x = -(curl[0] + extra);
      segs[0].rotation.y = side * (1.5 - i) * spread;
      segs[1].rotation.x = -(curl[1] + extra);
      segs[2].rotation.x = -(curl[2] + extra * 0.5);
    });
    thumb[1].rotation.x = -tc[0];
    thumb[2].rotation.x = -tc[1];
  };
  pose();
  return { group: hand, pose, chains, thumb };
}
