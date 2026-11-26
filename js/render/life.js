// Deniz yaşamı (sürü balıklar, kaplumbağa) ve parçacıklar (deniz karı, kabarcık, tortu).
import * as THREE from 'three';
import { mulberry32, smoothstep, clamp } from '../util/noise.js';
import { merge, mat } from '../util/geom.js';
import { patchMaterial } from './water.js';
import { ambientPressure } from '../config.js';

// ---------------------------------------------------------------------------
// Balık geometrisi: +z baş, -z kuyruk, birim uzunluk
function fishGeometry({ height = 0.32, width = 0.13, stripes = 0, slender = 1 }) {
  const body = new THREE.SphereGeometry(0.5, 14, 10);
  body.scale(width, height, slender);
  const tail = new THREE.BufferGeometry();
  const tz = -0.5 * slender;
  tail.setAttribute('position', new THREE.Float32BufferAttribute([
    0, 0, tz + 0.06, 0, height * 0.75, tz - 0.22, 0, 0, tz - 0.12,
    0, 0, tz + 0.06, 0, 0, tz - 0.12, 0, -height * 0.75, tz - 0.22,
  ], 3));
  tail.computeVertexNormals();
  const dorsal = new THREE.BufferGeometry();
  dorsal.setAttribute('position', new THREE.Float32BufferAttribute([
    0, height * 0.42, 0.18 * slender, 0, height * 0.75, -0.05 * slender, 0, height * 0.4, -0.3 * slender,
  ], 3));
  dorsal.computeVertexNormals();
  const shade = (p, i) => {
    const y = p.getY(i), z = p.getZ(i);
    let v = 0.55 + 0.6 * smoothstep(height * 0.35, -height * 0.4, y);
    if (stripes && Math.sin(z * stripes * 6.28) > 0.55 && Math.abs(y) < height * 0.45) v *= 0.25;
    if (z > 0.38 * slender && Math.abs(p.getX(i)) > width * 0.25 && Math.abs(y - height * 0.08) < 0.035) v = 0.05; // göz
    return [v, v, v];
  };
  return merge([{ geo: body, color: shade }, { geo: tail, color: [0.7, 0.7, 0.7] }, { geo: dorsal, color: [0.6, 0.6, 0.6] }]);
}

const SPECIES = {
  chromis:   { geo: { height: 0.36, width: 0.14 }, size: 0.11, color: [0.3, 0.62, 0.9], speed: [0.15, 0.9], wiggle: 16, ground: [0.8, 4] },
  anthias:   { geo: { height: 0.34, width: 0.13 }, size: 0.1, color: [1.0, 0.42, 0.32], speed: [0.15, 0.9], wiggle: 16, ground: [0.5, 3] },
  sergeant:  { geo: { height: 0.42, width: 0.12, stripes: 2.6 }, size: 0.17, color: [0.95, 0.88, 0.35], speed: [0.2, 1.0], wiggle: 12, ground: [0.6, 5] },
  snapper:   { geo: { height: 0.3, width: 0.12, stripes: 0 }, size: 0.38, color: [0.95, 0.8, 0.45], speed: [0.25, 1.2], wiggle: 9, ground: [1, 7] },
  jack:      { geo: { height: 0.34, width: 0.11 }, size: 0.62, color: [0.75, 0.8, 0.85], speed: [0.4, 1.8], wiggle: 8, ground: [3, 14] },
  barracuda: { geo: { height: 0.14, width: 0.08, slender: 1 }, size: 1.15, color: [0.72, 0.78, 0.82], speed: [0.25, 1.6], wiggle: 5, ground: [6, 30] },
  glassfish: { geo: { height: 0.3, width: 0.1 }, size: 0.06, color: [0.95, 0.85, 0.55], speed: [0.1, 0.7], wiggle: 20, ground: [0.3, 3] },
  grouper:   { geo: { height: 0.36, width: 0.2, stripes: 0 }, size: 0.95, color: [0.45, 0.36, 0.3], speed: [0.1, 0.9], wiggle: 5, ground: [0.3, 2] },
  parrot:    { geo: { height: 0.36, width: 0.16 }, size: 0.5, color: [0.25, 0.7, 0.6], speed: [0.2, 1.1], wiggle: 7, ground: [0.4, 3] },
};

class School {
  constructor(scene, spec, cfg, rnd) {
    this.spec = spec; this.cfg = cfg; this.rnd = rnd;
    const n = cfg.count;
    const geo = fishGeometry(spec.geo);
    const m = patchMaterial(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.4, metalness: 0.0 }), { fish: spec.wiggle });
    this.mesh = new THREE.InstancedMesh(geo, m, n);
    this.mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    this.mesh.frustumCulled = false;
    this.mesh.castShadow = spec.size > 0.3;
    this.mesh.userData.layer = 'life';
    scene.add(this.mesh);
    this.pos = new Float32Array(n * 3); this.vel = new Float32Array(n * 3);
    this.off = new Float32Array(n * 3); this.scale = new Float32Array(n);
    const c = new THREE.Color();
    this.center = new THREE.Vector3().copy(cfg.home);
    this.cvel = new THREE.Vector3();
    this.phase = rnd() * 100;
    for (let i = 0; i < n; i++) {
      const u = rnd() * 2 - 1, a = rnd() * Math.PI * 2, rr = Math.cbrt(rnd());
      const s = Math.sqrt(1 - u * u);
      this.off[i * 3] = s * Math.cos(a) * rr; this.off[i * 3 + 1] = u * rr * 0.5; this.off[i * 3 + 2] = s * Math.sin(a) * rr;
      this.pos[i * 3] = cfg.home.x + this.off[i * 3] * cfg.spread;
      this.pos[i * 3 + 1] = cfg.home.y + this.off[i * 3 + 1] * cfg.spread;
      this.pos[i * 3 + 2] = cfg.home.z + this.off[i * 3 + 2] * cfg.spread;
      this.vel[i * 3] = (rnd() - 0.5) * 0.3; this.vel[i * 3 + 2] = (rnd() - 0.5) * 0.3;
      this.scale[i] = spec.size * (0.8 + rnd() * 0.4);
      const v = 0.85 + rnd() * 0.3;
      this.mesh.setColorAt(i, c.setRGB(spec.color[0] * v, spec.color[1] * v, spec.color[2] * v));
    }
    this.m4 = new THREE.Matrix4(); this.tmp = new THREE.Vector3(); this.zero = new THREE.Vector3(); this.up = new THREE.Vector3(0, 1, 0);
  }

  update(dt, t, diver, heightAt) {
    const cfg = this.cfg, sp = this.spec;
    // Sürü merkezi: ev noktası çevresinde gezinir
    const w = t * cfg.wander + this.phase;
    const tx = cfg.home.x + Math.sin(w) * cfg.range + Math.sin(w * 2.3) * cfg.range * 0.3;
    const tz = cfg.home.z + Math.cos(w * 0.8) * cfg.range;
    let ty = cfg.home.y + Math.sin(w * 1.7) * cfg.range * 0.15;
    if (cfg.orbit) { // daire çizen sürü (barakuda/karanlık)
      const a = t * cfg.orbit + this.phase;
      this.tmp.set(cfg.home.x + Math.cos(a) * cfg.range, ty, cfg.home.z + Math.sin(a) * cfg.range);
    } else this.tmp.set(tx, ty, tz);
    let gh = heightAt(this.tmp.x, this.tmp.z);
    // Gezinti hedefi karaya ya da çok sığa (< 2.5 m) düşerse eve doğru geri çek: sürü sudan çıkmasın
    for (let k = 0; k < 4 && gh > -2.5; k++) {
      this.tmp.x = (this.tmp.x + cfg.home.x) / 2; this.tmp.z = (this.tmp.z + cfg.home.z) / 2;
      gh = heightAt(this.tmp.x, this.tmp.z);
    }
    this.tmp.y = Math.min(-1.5, Math.max(this.tmp.y, gh + sp.ground[0] + cfg.spread * 0.4));
    // Dalgıçtan uzak dur
    const dxc = this.center.x - diver.pos.x, dyc = this.center.y - diver.pos.y, dzc = this.center.z - diver.pos.z;
    const dc = Math.hypot(dxc, dyc, dzc);
    const avoidR = cfg.spread + 2 + diver.speed * 6;
    if (dc < avoidR) { const k = (1 - dc / avoidR) * 3; this.tmp.x += dxc / dc * k * cfg.spread; this.tmp.z += dzc / dc * k * cfg.spread; }
    this.cvel.set(this.tmp.x - this.center.x, this.tmp.y - this.center.y, this.tmp.z - this.center.z).multiplyScalar(0.25);
    const cs = this.cvel.length(); if (cs > sp.speed[1] * 0.5) this.cvel.multiplyScalar(sp.speed[1] * 0.5 / cs);
    this.center.addScaledVector(this.cvel, dt);

    const n = cfg.count, P = this.pos, V = this.vel, O = this.off;
    const threatR = 1.2 + diver.speed * 5 + sp.size * 1.5 + (diver.kick ? 1.2 : 0);
    for (let i = 0; i < n; i++) {
      const i3 = i * 3;
      const px = P[i3], py = P[i3 + 1], pz = P[i3 + 2];
      // Kişisel hedef: merkez + ofset (zamanla yavaşça değişen)
      const wob = Math.sin(t * 0.3 + i) * 0.25;
      let gx = this.center.x + (O[i3] + wob) * cfg.spread - px;
      let gy = this.center.y + O[i3 + 1] * cfg.spread - py;
      let gz = this.center.z + (O[i3 + 2] - wob) * cfg.spread - pz;
      const gl = Math.hypot(gx, gy, gz) + 1e-4;
      const cruise = Math.min(sp.speed[1] * 0.6, sp.speed[0] + gl * 0.5);
      let dx = gx / gl * cruise + this.cvel.x * 0.8, dy = gy / gl * cruise * 0.6, dz = gz / gl * cruise + this.cvel.z * 0.8;
      // Kaçış
      const ex = px - diver.pos.x, ey = py - diver.pos.y, ez = pz - diver.pos.z;
      const ed = Math.hypot(ex, ey, ez);
      if (ed < threatR) {
        const k = (1 - ed / threatR) * sp.speed[1] * 2.5 / (ed + 0.1);
        dx += ex * k; dy += ey * k * 0.6; dz += ez * k;
      }
      // Zemin ve yüzey
      // Sığda zemin payı yüzeyin altında kalacak kadar küçülür; yüzey kuralı her zaman baskındır
      const h = heightAt(px, pz), floor = Math.min(h + sp.ground[0], (h - 1.2) / 2);
      if (py < floor) dy += (floor - py) * 2;
      if (py > -1.2) dy -= (py + 1.2) * 2;
      if (h > -1.5) { dx += (this.center.x - px) * 0.8; dz += (this.center.z - pz) * 0.8; }   // karaya yaklaşınca sürüye dön
      // Yönelme
      const turn = Math.min(1, dt * (ed < threatR ? 5 : 1.6));
      V[i3] += (dx - V[i3]) * turn; V[i3 + 1] += (dy - V[i3 + 1]) * turn; V[i3 + 2] += (dz - V[i3 + 2]) * turn;
      let s = Math.hypot(V[i3], V[i3 + 1], V[i3 + 2]);
      const mx = sp.speed[1] * (ed < threatR ? 2 : 1);
      if (s > mx) { V[i3] *= mx / s; V[i3 + 1] *= mx / s; V[i3 + 2] *= mx / s; s = mx; }
      if (s < 0.05) { V[i3] += 0.05; s = 0.05; }
      P[i3] += V[i3] * dt; P[i3 + 1] = Math.min(-0.5, P[i3 + 1] + V[i3 + 1] * dt); P[i3 + 2] += V[i3 + 2] * dt;
      // Matris
      this.tmp.set(V[i3], V[i3 + 1] * 0.5, V[i3 + 2]);
      this.m4.lookAt(this.tmp, this.zero, this.up);
      const sc = this.scale[i];
      const e = this.m4.elements;
      e[0] *= sc; e[1] *= sc; e[2] *= sc; e[4] *= sc; e[5] *= sc; e[6] *= sc; e[8] *= sc; e[9] *= sc; e[10] *= sc;
      e[12] = P[i3]; e[13] = P[i3 + 1]; e[14] = P[i3 + 2];
      this.mesh.setMatrixAt(i, this.m4);
    }
    this.mesh.instanceMatrix.needsUpdate = true;
  }
}

// ---------------------------------------------------------------------------
// Deniz kaplumbağası (resif)
class Turtle {
  constructor(scene, home) {
    this.g = new THREE.Group();
    const shellM = patchMaterial(new THREE.MeshStandardMaterial({ color: 0x5a4a2a, roughness: 0.6 }), { detail: true });
    const skinM = patchMaterial(new THREE.MeshStandardMaterial({ color: 0x7a7a5a, roughness: 0.7 }), { detail: true });
    const shell = new THREE.Mesh(new THREE.SphereGeometry(0.5, 20, 12), shellM);
    shell.scale.set(0.75, 0.28, 1); shell.castShadow = true;
    const belly = new THREE.Mesh(new THREE.SphereGeometry(0.48, 16, 8), skinM);
    belly.scale.set(0.7, 0.14, 0.95); belly.position.y = -0.05;
    const head = new THREE.Mesh(new THREE.SphereGeometry(0.13, 12, 10), skinM);
    head.scale.set(1, 0.85, 1.3); head.position.set(0, 0.02, 0.6);
    this.g.add(shell, belly, head);
    this.fl = [];
    const finG = new THREE.BoxGeometry(0.55, 0.03, 0.18); finG.translate(0.27, 0, 0);
    const rfinG = new THREE.BoxGeometry(0.25, 0.03, 0.12); rfinG.translate(0.12, 0, 0);
    for (const [s, z, g] of [[1, 0.25, finG], [-1, 0.25, finG], [1, -0.35, rfinG], [-1, -0.35, rfinG]]) {
      const f = new THREE.Mesh(g, skinM);
      f.position.set(s * 0.3, -0.02, z); f.scale.x = s;
      this.g.add(f); this.fl.push(f);
    }
    this.g.scale.setScalar(1.1);
    this.home = home.clone();
    this.pos = home.clone();
    this.vel = new THREE.Vector3(0.2, 0, 0);
    this.t = 0;
    this.g.userData.layer = 'life';
    scene.add(this.g);
  }

  update(dt, t, diver, heightAt) {
    const a = t * 0.025;
    const target = new THREE.Vector3(this.home.x + Math.sin(a) * 35, 0, this.home.z + Math.sin(a * 1.7) * 18);
    const th = heightAt(target.x, target.z);
    if (th > -3) target.set(this.home.x, this.home.y, this.home.z); else target.y = Math.min(-1.5, th + 2.2);
    const d = new THREE.Vector3().subVectors(target, this.pos);
    const dp = new THREE.Vector3(diver.pos.x, diver.pos.y, diver.pos.z);
    const dd = dp.distanceTo(this.pos);
    if (dd < 2.5 + diver.speed * 4) d.add(new THREE.Vector3().subVectors(this.pos, dp).multiplyScalar(2));
    d.normalize().multiplyScalar(0.32);
    this.vel.lerp(d, Math.min(1, dt * 0.5));
    this.pos.addScaledVector(this.vel, dt);
    const gh = heightAt(this.pos.x, this.pos.z);
    if (this.pos.y < gh + 1.2) this.pos.y += (gh + 1.2 - this.pos.y) * dt;
    this.pos.y = Math.min(this.pos.y, -0.8);
    this.g.position.copy(this.pos);
    this.g.lookAt(this.pos.clone().add(this.vel));
    const s = Math.sin(t * 1.4);
    this.fl[0].rotation.z = s * 0.6; this.fl[1].rotation.z = -s * 0.6;
    this.fl[0].rotation.y = Math.cos(t * 1.4) * 0.3; this.fl[1].rotation.y = -Math.cos(t * 1.4) * 0.3;
    this.fl[2].rotation.z = s * 0.2; this.fl[3].rotation.z = -s * 0.2;
  }
}

// ---------------------------------------------------------------------------
export function buildLife(siteKey, scene, world) {
  const rnd = mulberry32(99 + siteKey.length);
  const schools = [];
  const H = world.heightAt;
  const add = (sp, count, x, z, aboveGround, spread, range, wander, orbit = 0) => {
    const y = Math.min(-1.5, H(x, z) + aboveGround);
    schools.push(new School(scene, SPECIES[sp], { count, home: new THREE.Vector3(x, y, z), spread, range, wander, orbit }, rnd));
  };
  let turtle = null;
  if (world.map) {
    // Özel harita: balık sürüleri mercan/kaya kümelerinin çevresinde; yoğunluk haritadan
    const m = world.map, dens = m.life?.fish ?? 1;
    // Ev noktası: en az 4 m sudaki nesneler (dalgakıran / kıyı kayaları ve sığ yosunlar sürü yeri olmaz)
    const hosts = m.objects.filter((o) => o.t !== 'grass' && H(o.x, o.z) < -4);
    const pickHost = () => {
      if (hosts.length) { const o = hosts[Math.floor(rnd() * hosts.length)]; return [o.x, o.z]; }
      for (let k = 0; k < 40; k++) { const x = (rnd() - 0.5) * m.size * 0.6, z = (rnd() - 0.5) * m.size * 0.6; if (H(x, z) < -4) return [x, z]; }
      return [0, 0];
    };
    if (dens > 0) {
      const plan = [['chromis', 60, 2, 3.5, 5, 0.03], ['anthias', 45, 1.5, 3, 4, 0.035], ['sergeant', 25, 2, 3, 8, 0.02], ['snapper', 22, 3, 4, 12, 0.015], ['chromis', 45, 1.8, 3, 5, 0.03], ['parrot', 3, 1.2, 6, 22, 0.01], ['grouper', 2, 0.8, 5, 16, 0.008]];
      for (const [sp, cnt, above, spread, range, wander] of plan) {
        const [x, z] = pickHost();
        add(sp, Math.max(1, Math.round(cnt * dens)), x, z, above, spread, range, wander);
      }
      if (dens > 1.2) { const [x, z] = pickHost(); schools.push(new School(scene, SPECIES.barracuda, { count: Math.round(30 * dens), home: new THREE.Vector3(x, Math.min(-4, H(x, z) + 8), z), spread: 5, range: 9, wander: 0, orbit: 0.035 }, rnd)); }
    }
    if (m.life?.turtle) { const [x, z] = pickHost(); turtle = new Turtle(scene, new THREE.Vector3(x, Math.min(-2, H(x, z) + 3), z)); }
  } else if (siteKey === 'reef') {
    add('chromis', 70, 6, 12, 2.0, 3.5, 5, 0.03);
    add('anthias', 60, -10, 18, 1.5, 3, 4, 0.04);
    add('anthias', 45, 14, 4, 1.2, 2.5, 4, 0.03);
    add('sergeant', 30, -4, -2, 2.0, 3, 8, 0.02);
    add('snapper', 28, 22, 26, 3.5, 4, 14, 0.015);
    add('chromis', 50, -22, 6, 1.5, 3, 5, 0.03);
    add('parrot', 4, 0, 14, 1.2, 6, 25, 0.01);
    add('grouper', 2, 10, 20, 0.8, 5, 18, 0.008);
    turtle = new Turtle(scene, new THREE.Vector3(5, -10, 15));
  } else if (siteKey === 'wreck') {
    const wpos = (lx, ly, lz) => new THREE.Vector3(lx, ly, lz).applyMatrix4(world.wreck.matrixWorld);
    const br = wpos(-23, 9, 7);
    schools.push(new School(scene, SPECIES.glassfish, { count: 160, home: br, spread: 2.2, range: 1.5, wander: 0.05 }, rnd));
    const mid = wpos(0, 16, 0);
    schools.push(new School(scene, SPECIES.jack, { count: 34, home: mid, spread: 4, range: 14, wander: 0, orbit: 0.06 }, rnd));
    add('snapper', 24, 8, 12, 2.5, 3.5, 8, 0.02);
    add('grouper', 2, -6, -6, 0.6, 5, 12, 0.01);
    add('sergeant', 25, 4, -8, 9, 3, 6, 0.02);
  } else {
    add('chromis', 70, -10, -6, 2.0, 3.5, 6, 0.03);
    add('anthias', 70, 6, 3, -14, 3, 5, 0.03);
    add('anthias', 50, -28, 2, -20, 3, 5, 0.025);
    add('sergeant', 30, 20, -10, 2, 3, 8, 0.02);
    schools.push(new School(scene, SPECIES.barracuda, { count: 42, home: new THREE.Vector3(10, -22, 22), spread: 5, range: 9, wander: 0, orbit: 0.035 }, rnd));
    add('parrot', 3, 0, -10, 1.2, 6, 25, 0.01);
    add('grouper', 1, 12, 1, -20, 2, 10, 0.01);
  }
  return {
    update(dt, t, diver) {
      for (const s of schools) s.update(dt, t, diver, H);
      if (turtle) turtle.update(dt, t, diver, H);
    },
  };
}

// ---------------------------------------------------------------------------
// Deniz karı: kamera çevresinde sarılan noktalar (yüzerliliği görsel olarak hissettirir)
export function createSnow(scene) {
  const N = 2600, B = 22;
  const pos = new Float32Array(N * 3), sz = new Float32Array(N);
  const rnd = mulberry32(5);
  for (let i = 0; i < N; i++) { pos[i * 3] = rnd() * B; pos[i * 3 + 1] = rnd() * B; pos[i * 3 + 2] = rnd() * B; sz[i] = 0.4 + rnd() * rnd() * 2.2; }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  g.setAttribute('size', new THREE.BufferAttribute(sz, 1));
  const uniforms = {
    uCam: { value: new THREE.Vector3() }, uOff: { value: new THREE.Vector3() }, uColor: { value: new THREE.Color(0.5, 0.6, 0.6) },
    uPx: { value: 600 }, uTorch: { value: 0 }, uCamDir: { value: new THREE.Vector3() }, uTime: { value: 0 },
  };
  const m = new THREE.ShaderMaterial({
    uniforms, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
    vertexShader: /* glsl */`
      attribute float size; uniform vec3 uCam; uniform vec3 uOff; uniform float uPx; uniform float uTime; uniform vec3 uCamDir; uniform float uTorch;
      varying float vA; varying float vT;
      const float B = ${B.toFixed(1)};
      void main(){
        vec3 p = mod(position + uOff - uCam + B * 0.5, B) - B * 0.5;
        p += vec3(sin(uTime * 0.4 + position.y), sin(uTime * 0.3 + position.x) * 0.5, cos(uTime * 0.35 + position.z)) * 0.08;
        vec3 wp = uCam + p;
        vec4 mv = viewMatrix * vec4(wp, 1.0);
        gl_Position = projectionMatrix * mv;
        float d = -mv.z;
        gl_PointSize = clamp(size * uPx * 0.012 / max(d, 0.1), 0.6, 5.0);
        vA = smoothstep(B * 0.5, B * 0.15, length(p)) * smoothstep(0.15, 0.6, d) * step(wp.y, -0.3);
        float c = dot(normalize(p), uCamDir);
        vT = uTorch * smoothstep(0.93, 0.98, c) * smoothstep(12.0, 1.0, d) * 4.0;
      }`,
    fragmentShader: /* glsl */`
      uniform vec3 uColor; varying float vA; varying float vT;
      void main(){ float r = length(gl_PointCoord - 0.5); float a = smoothstep(0.5, 0.1, r) * vA; gl_FragColor = vec4((uColor + vec3(1.0, 0.95, 0.85) * vT) * a, a); }`,
  });
  const pts = new THREE.Points(g, m);
  pts.frustumCulled = false;
  pts.renderOrder = 5;
  scene.add(pts);
  return { pts, uniforms };
}

// ---------------------------------------------------------------------------
// Kabarcıklar: Boyle genişlemesi, sarmal yükselme dinamiği, yassılaşma/dalgalanma ve su altı iç yansıma görünümü
export class Bubbles {
  constructor(scene) {
    this.N = 1200;
    this.pos = new Float32Array(this.N * 3);
    this.size = new Float32Array(this.N);
    this.seed = new Float32Array(this.N);
    this.flat = new Float32Array(this.N);
    this.fade = new Float32Array(this.N);
    this.vel = new Float32Array(this.N * 3);
    this.r0 = new Float32Array(this.N);
    this.P0 = new Float32Array(this.N);
    this.age = new Float32Array(this.N);
    this.wobFreq = new Float32Array(this.N);
    this.wobPhase = new Float32Array(this.N);
    this.alive = new Uint8Array(this.N);
    this.cursor = 0;
    const g = new THREE.BufferGeometry();
    this.posAttr = new THREE.BufferAttribute(this.pos, 3).setUsage(THREE.DynamicDrawUsage);
    this.sizeAttr = new THREE.BufferAttribute(this.size, 1).setUsage(THREE.DynamicDrawUsage);
    this.seedAttr = new THREE.BufferAttribute(this.seed, 1).setUsage(THREE.DynamicDrawUsage);
    this.flatAttr = new THREE.BufferAttribute(this.flat, 1).setUsage(THREE.DynamicDrawUsage);
    this.fadeAttr = new THREE.BufferAttribute(this.fade, 1).setUsage(THREE.DynamicDrawUsage);
    g.setAttribute('position', this.posAttr);
    g.setAttribute('size', this.sizeAttr);
    g.setAttribute('aSeed', this.seedAttr);
    g.setAttribute('aFlat', this.flatAttr);
    g.setAttribute('aFade', this.fadeAttr);
    this.uniforms = {
      uPx: { value: 600 },
      uTime: { value: 0 },
      uColor: { value: new THREE.Color(0.7, 0.88, 0.95) },
    };
    const m = new THREE.ShaderMaterial({
      uniforms: this.uniforms, transparent: true, depthWrite: false,
      vertexShader: /* glsl */`
        attribute float size; attribute float aSeed; attribute float aFlat; attribute float aFade;
        uniform float uPx;
        varying float vA; varying float vSeed; varying float vFlat; varying float vPx;
        void main(){
          vec4 mv = modelViewMatrix * vec4(position, 1.0);
          gl_Position = projectionMatrix * mv;
          float d = max(-mv.z, 0.05);
          float px = clamp(size * 2.5 * uPx / d, 0.0, 96.0);
          gl_PointSize = size > 0.0 ? max(px, 1.6) : 0.0;
          vPx = px;
          vSeed = aSeed;
          vFlat = aFlat;
          vA = size > 0.0 ? aFade * 0.84 * smoothstep(32.0, 4.5, d) * smoothstep(0.10, 0.28, d) : 0.0;
        }`,
      fragmentShader: /* glsl */`
        uniform vec3 uColor; uniform float uTime;
        varying float vA; varying float vSeed; varying float vFlat; varying float vPx;
        void main(){
          if (vA <= 0.004) discard;
          vec2 p = (gl_PointCoord - 0.5) * 2.25;
          // Küçük kabarcıklar parlak inci noktalar; orta/büyük kabarcıklar yassılaşıp dalgalanan gümüş hava cepleri
          float big = smoothstep(3.5, 11.0, vPx);
          float squash = 1.0 + vFlat * 0.42 * big;
          vec2 q = vec2(p.x / (1.0 + vFlat * 0.14 * big), p.y * squash);
          // Büyük kabarcığın alt kısmı hafif yassı (mantar başlığı / mercek profili)
          if (q.y > 0.0) q.y *= 1.0 + 0.18 * vFlat * big;
          float ang = atan(q.y, q.x);
          float wob = (sin(ang * 2.0 + uTime * 5.2 + vSeed * 6.28) * 0.055
                    + sin(ang * 3.0 - uTime * 3.9 + vSeed * 11.3) * 0.032) * vFlat * big;
          float r = length(q) + wob;
          if (r > 1.0) discard;

          // Yumuşak kenar anti-aliasing
          float aa = max(0.06, 2.2 / max(vPx, 2.0));
          float mask = 1.0 - smoothstep(1.0 - aa, 1.0, r);

          // Mikro kabarcık modu: parlak, hafif gümüşi küre
          float microRim = smoothstep(0.15, 0.9, r);
          float microSpec = smoothstep(0.55, 0.0, length(q - vec2(-0.22, -0.25)));
          vec3 microCol = uColor * (0.85 + 0.45 * microRim) + vec3(0.45, 0.52, 0.56) * microSpec;
          float microA = (0.38 + 0.48 * microRim + 0.45 * microSpec) * mask;

          // Optik büyük kabarcık: tam iç yansıma (TIR) gümüş halka + kırılan koyu iç göbek + üst güneş hilali + alt kostik parıltı
          float fres = pow(clamp(r, 0.0, 1.0), 2.8);
          float outerRim = smoothstep(0.58, 0.93, r) * mask;
          float innerDark = smoothstep(0.18, 0.68, r) * (1.0 - smoothstep(0.72, 0.94, r));

          // Üst güneş hilali (Snell penceresi yansıması)
          vec2 topC = (q - vec2(-0.14, -0.44)) * vec2(0.85, 2.2);
          float topHl = smoothstep(0.48, 0.05, length(topC)) * smoothstep(0.96, 0.55, r);
          // İkinci ufak keskin nokta parıltı
          float pinHl = smoothstep(0.24, 0.02, length(q - vec2(-0.28, -0.34)));
          // Alt kenar iç yansıma hilali
          vec2 botC = (q - vec2(0.08, 0.54)) * vec2(0.75, 2.6);
          float botHl = smoothstep(0.52, 0.08, length(botC)) * smoothstep(0.98, 0.68, r);

          // Gövde rengi: kenarlarda parlak gümüş-turkuaz, içte suyun koyu kırılması
          vec3 darkTint = uColor * 0.24;
          vec3 rimCol = mix(uColor * 1.15, vec3(0.92, 0.98, 1.0), 0.55 + 0.25 * clamp(-q.y, 0.0, 1.0));
          vec3 bigCol = mix(darkTint, rimCol, clamp(fres * 1.1 + outerRim * 0.75, 0.0, 1.0));
          bigCol += vec3(0.95, 0.99, 1.0) * (topHl * 0.75 + pinHl * 0.65);
          bigCol += mix(uColor, vec3(0.8, 0.96, 1.0), 0.45) * botHl * 0.42;
          float bigA = clamp(0.10 + innerDark * 0.22 + outerRim * 0.78 + topHl * 0.65 + pinHl * 0.5 + botHl * 0.35, 0.0, 0.94) * mask;

          vec3 col = mix(microCol, bigCol, big);
          float a = mix(microA, bigA, big) * vA;
          gl_FragColor = vec4(col, a);
        }`,
    });
    this.points = new THREE.Points(g, m);
    this.points.frustumCulled = false;
    this.points.renderOrder = 6;
    scene.add(this.points);
  }

  emit(x, y, z, r, vx = 0, vy = 0, vz = 0) {
    const i = this.cursor; this.cursor = (this.cursor + 1) % this.N;
    this.alive[i] = 1;
    this.pos[i * 3] = x; this.pos[i * 3 + 1] = y; this.pos[i * 3 + 2] = z;
    this.vel[i * 3] = vx; this.vel[i * 3 + 1] = vy; this.vel[i * 3 + 2] = vz;
    this.r0[i] = r;
    this.P0[i] = ambientPressure(-y);
    this.age[i] = 0;
    this.seed[i] = Math.random();
    this.wobFreq[i] = 4.2 + Math.random() * 4.4;
    this.wobPhase[i] = Math.random() * Math.PI * 2;
    this.flat[i] = 0;
    this.fade[i] = 1;
  }

  update(dt, waterLevelFn, current) {
    const dragH = Math.exp(-dt * 2.8);
    const dragV = 1 - Math.exp(-dt * 3.4);
    for (let i = 0; i < this.N; i++) {
      if (!this.alive[i]) { this.size[i] = 0; continue; }
      const i3 = i * 3;
      const y = this.pos[i3 + 1];
      const r = Math.min(0.042, this.r0[i] * Math.cbrt(this.P0[i] / ambientPressure(-y)));
      // Gerçekçi boyut-hız eğrisi: mikro kabarcık ~0.10 m/s, orta ~0.22 m/s, büyük yassı kabarcık ~0.38 m/s
      const vt = r < 0.0025 ? 0.085 + r * 36
        : r < 0.0085 ? 0.175 + (r - 0.0025) * 20
        : Math.min(0.44, 0.295 + (r - 0.0085) * 9.5);
      this.age[i] += dt;
      const a = this.age[i];
      this.vel[i3] *= dragH;
      this.vel[i3 + 2] *= dragH;
      this.vel[i3 + 1] += (vt - this.vel[i3 + 1]) * dragV;
      // Sarmal / zikzak yükselme kararsızlığı (r > 1.5 mm kabarcıklarda)
      const wf = this.wobFreq[i], ph = this.wobPhase[i];
      const wobK = smoothstep(0.0014, 0.006, r);
      const wobAmp = wobK * (0.045 + r * 7.2);
      const wx = Math.sin(a * wf + ph) * wobAmp + Math.sin(a * wf * 0.43 + ph * 2.1) * wobAmp * 0.35;
      const wz = Math.cos(a * wf * 0.82 + ph * 1.3) * wobAmp + Math.cos(a * wf * 0.37 - ph) * wobAmp * 0.35;
      // Büyük kabarcık yassılaşması + periyodik titreşim
      const baseFlat = smoothstep(0.0032, 0.015, r);
      this.flat[i] = clamp(baseFlat * (0.82 + 0.24 * Math.sin(a * wf * 1.35 + ph)), 0, 1);

      this.pos[i3] += (this.vel[i3] + current.x + wx) * dt;
      this.pos[i3 + 1] += this.vel[i3 + 1] * dt;
      this.pos[i3 + 2] += (this.vel[i3 + 2] + current.z + wz) * dt;
      this.size[i] = r;

      // Büyük kabarcıklar yükselirken zaman zaman arkasından mikro uydu kabarcık bırakır
      if (r > 0.011 && a > 0.25 && a < 8 && Math.random() < dt * 0.45) {
        this.emit(this.pos[i3] + (Math.random() - 0.5) * r * 1.5, this.pos[i3 + 1] - r * 1.2, this.pos[i3 + 2] + (Math.random() - 0.5) * r * 1.5,
          0.0012 + Math.random() * 0.0022, (Math.random() - 0.5) * 0.08, 0.04, (Math.random() - 0.5) * 0.08);
      }

      const wl = waterLevelFn(this.pos[i3], this.pos[i3 + 2]);
      const underSurf = wl - this.pos[i3 + 1];
      this.fade[i] = smoothstep(0.0, 0.14, a) * smoothstep(0.02, 0.18, underSurf);
      if (underSurf < 0.02 || a > 120) { this.alive[i] = 0; this.size[i] = 0; this.fade[i] = 0; }
    }
    this.posAttr.needsUpdate = true;
    this.sizeAttr.needsUpdate = true;
    this.seedAttr.needsUpdate = true;
    this.flatAttr.needsUpdate = true;
    this.fadeAttr.needsUpdate = true;
  }
}

// ---------------------------------------------------------------------------
// Tortu (silt) bulutları: dibe yakın fin vuruşları kumu kaldırır
export class Silt {
  constructor(scene) {
    this.N = 500;
    this.pos = new Float32Array(this.N * 3); this.vel = new Float32Array(this.N * 3);
    this.size = new Float32Array(this.N); this.age = new Float32Array(this.N); this.life = new Float32Array(this.N);
    this.alpha = new Float32Array(this.N);
    this.cursor = 0;
    const g = new THREE.BufferGeometry();
    this.posAttr = new THREE.BufferAttribute(this.pos, 3).setUsage(THREE.DynamicDrawUsage);
    this.sizeAttr = new THREE.BufferAttribute(this.size, 1).setUsage(THREE.DynamicDrawUsage);
    this.alphaAttr = new THREE.BufferAttribute(this.alpha, 1).setUsage(THREE.DynamicDrawUsage);
    g.setAttribute('position', this.posAttr); g.setAttribute('size', this.sizeAttr); g.setAttribute('alpha', this.alphaAttr);
    this.uniforms = { uPx: { value: 600 }, uColor: { value: new THREE.Color(0.25, 0.25, 0.2) } };
    const m = new THREE.ShaderMaterial({
      uniforms: this.uniforms, transparent: true, depthWrite: false,
      vertexShader: /* glsl */`
        attribute float size; attribute float alpha; uniform float uPx; varying float vA;
        void main(){ vec4 mv = modelViewMatrix * vec4(position, 1.0); gl_Position = projectionMatrix * mv;
          float d = max(-mv.z, 0.1); gl_PointSize = clamp(size * uPx / d, 0.0, 400.0); vA = alpha * smoothstep(25.0, 5.0, d); }`,
      fragmentShader: /* glsl */`
        uniform vec3 uColor; varying float vA;
        void main(){ float r = length(gl_PointCoord - 0.5) * 2.0; float a = smoothstep(1.0, 0.0, r); a *= a * vA; gl_FragColor = vec4(uColor, a); }`,
    });
    this.points = new THREE.Points(g, m);
    this.points.frustumCulled = false;
    this.points.renderOrder = 4;
    scene.add(this.points);
    this.density = 0;
  }

  emit(x, y, z, strength) {
    const n = Math.ceil(strength * 3);
    for (let k = 0; k < n; k++) {
      const i = this.cursor; this.cursor = (this.cursor + 1) % this.N;
      this.pos[i * 3] = x + (Math.random() - 0.5) * 0.6; this.pos[i * 3 + 1] = y + Math.random() * 0.2; this.pos[i * 3 + 2] = z + (Math.random() - 0.5) * 0.6;
      this.vel[i * 3] = (Math.random() - 0.5) * 0.4; this.vel[i * 3 + 1] = 0.1 + Math.random() * 0.25; this.vel[i * 3 + 2] = (Math.random() - 0.5) * 0.4;
      this.size[i] = 0.25; this.age[i] = 0; this.life[i] = 25 + Math.random() * 25;
    }
  }

  update(dt, current, camPos) {
    let dens = 0;
    for (let i = 0; i < this.N; i++) {
      if (this.life[i] <= 0) { this.alpha[i] = 0; continue; }
      const i3 = i * 3;
      this.age[i] += dt;
      const k = this.age[i] / this.life[i];
      if (k >= 1) { this.life[i] = 0; this.alpha[i] = 0; continue; }
      this.vel[i3] *= 1 - dt * 0.8; this.vel[i3 + 2] *= 1 - dt * 0.8;
      this.vel[i3 + 1] += (-0.015 - this.vel[i3 + 1]) * dt * 0.5;
      this.pos[i3] += (this.vel[i3] + current.x) * dt; this.pos[i3 + 1] += this.vel[i3 + 1] * dt; this.pos[i3 + 2] += (this.vel[i3 + 2] + current.z) * dt;
      this.size[i] = 0.25 + this.age[i] * 0.09;
      this.alpha[i] = 0.32 * smoothstep(0, 0.05, k) * (1 - smoothstep(0.5, 1, k));
      const d = Math.hypot(this.pos[i3] - camPos.x, this.pos[i3 + 1] - camPos.y, this.pos[i3 + 2] - camPos.z);
      if (d < this.size[i] * 1.5) dens += this.alpha[i];
    }
    this.density = dens;
    this.posAttr.needsUpdate = true; this.sizeAttr.needsUpdate = true; this.alphaAttr.needsUpdate = true;
  }
}
