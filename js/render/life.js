// Türkiye deniz yaşamı (bölgesel/mevsimsel sürüler, yerleşik/bölgeci canlılar, gece ekolojisi, biyolüminesans)
// ve su altı parçacıkları (deniz karı, kabarcık, tortu).
import * as THREE from 'three';
import { mulberry32, smoothstep, clamp } from '../util/noise.js';
import { patchMaterial } from './water.js';
import { Q } from '../quality.js';
import { ambientPressure } from '../config.js';
import { layerAt, dropOf } from '../maps/core.js';
import { SCHOOL_SPECIES, RESIDENTS, ALL_SPECIES, PREDATORS, PREY, buildEcosystemPlan } from './species.js';
import { speciesGeometry, turtleParts } from './fauna-geo.js';
import { speciesTexture } from './fauna-tex.js';

// ---------------------------------------------------------------------------
// Tür materyali önbelleği (su altı soğurma + prosedürel Canvas2D doku + GPU hareket yaması)
const MAT_CACHE = new Map();

export function speciesMaterial(id, animated = true) {
  const key = `${id}:${animated ? 1 : 0}`;
  if (MAT_CACHE.has(key)) return MAT_CACHE.get(key);
  const sp = ALL_SPECIES[id];
  if (!sp) return null;
  const tex = speciesTexture(id);
  const base = new THREE.MeshStandardMaterial({
    map: tex || null,
    vertexColors: true,
    roughness: sp.shape === 'squid' ? 0.32 : sp.shape === 'lobster' ? 0.38 : sp.shape === 'turtle' ? 0.56 : 0.44,
    metalness: sp.shape === 'fish' && !sp.invasive ? 0.08 : 0.02,
    side: THREE.DoubleSide,
  });
  let opts = {};
  if (animated) {
    if (sp.shape === 'ray') opts = { ray: sp.wiggle };
    else if (sp.shape === 'moray') opts = { moray: sp.wiggle };
    else if (sp.shape === 'octopus' || sp.shape === 'lobster') opts = { sway: 0.04 };
    else if (sp.shape !== 'turtle') opts = { fish: sp.wiggle };
  }
  const m = patchMaterial(base, opts);
  MAT_CACHE.set(key, m);
  return m;
}

// ---------------------------------------------------------------------------
// Sürü balıkları (InstancedMesh: tür başına 1 draw call, gece/gündüz + fener tepkisi)
class School {
  constructor(scene, sp, cfg, rnd) {
    this.spec = sp; this.cfg = cfg; this.rnd = rnd;
    const n = cfg.count;
    const geo = speciesGeometry(sp.id);
    const m = speciesMaterial(sp.id, true);
    this.geoNear = geo;
    this.geoFar = speciesGeometry(sp.id, true);   // 16 m ötesinde seyrek ağ
    this.mesh = new THREE.InstancedMesh(geo, m, n);
    this.mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    // Sınır küresi her karede bireylerin gerçek yayılımından güncellenir: kamera ve gölge kamerası dışındaki sürü çizilmez
    this.mesh.frustumCulled = true;
    this.mesh.boundingSphere = new THREE.Sphere(cfg.home.clone(), cfg.spread * 1.6 + cfg.range + 3);
    this.mesh.castShadow = sp.size > 0.28;
    this.mesh.userData.layer = 'life';
    scene.add(this.mesh);

    this.pos = new Float32Array(n * 3);
    this.vel = new Float32Array(n * 3);
    this.off = new Float32Array(n * 3);
    this.scale = new Float32Array(n);
    this.sleepSeed = new Float32Array(n);
    const c = new THREE.Color();
    this.center = new THREE.Vector3().copy(cfg.home);
    this.cvel = new THREE.Vector3();
    this.phase = rnd() * 100;
    for (let i = 0; i < n; i++) {
      const u = rnd() * 2 - 1, a = rnd() * Math.PI * 2, rr = Math.cbrt(rnd());
      const s = Math.sqrt(1 - u * u);
      this.off[i * 3] = s * Math.cos(a) * rr;
      this.off[i * 3 + 1] = u * rr * 0.48;
      this.off[i * 3 + 2] = s * Math.sin(a) * rr;
      this.pos[i * 3] = cfg.home.x + this.off[i * 3] * cfg.spread;
      this.pos[i * 3 + 1] = cfg.home.y + this.off[i * 3 + 1] * cfg.spread;
      this.pos[i * 3 + 2] = cfg.home.z + this.off[i * 3 + 2] * cfg.spread;
      this.vel[i * 3] = (rnd() - 0.5) * 0.3;
      this.vel[i * 3 + 2] = (rnd() - 0.5) * 0.3;
      this.sleepSeed[i] = rnd();
      // Papaz yavruları: ~%18 küçük, elektrik mavisi parlak ton
      const juv = sp.id === 'papaz' && i % 6 === 0;
      this.scale[i] = sp.size * (juv ? 0.62 + rnd() * 0.18 : 0.82 + rnd() * 0.36);
      const v = 0.9 + rnd() * 0.18;
      if (juv) this.mesh.setColorAt(i, c.setRGB(0.5 * v, 0.95 * v, 1.4 * v));   // >1.4 fener altında beyaza patlar
      else this.mesh.setColorAt(i, c.setRGB(v, v, v));
    }
    this.m4 = new THREE.Matrix4();
    this.tmp = new THREE.Vector3();
    this.zero = new THREE.Vector3();
    this.up = new THREE.Vector3(0, 1, 0);
    this.hunt = null;          // avcı sürü: { prey: School, t } — hedef sürünün merkezine dalar
    this.threats = [];         // av sürü: bu karedeki avcı merkezleri [{ x, y, z, r }]
    this.minDiverDist = Infinity;
    this.sleeping = false;
    // LOD: görüş (sis) sınırının ötesindeki sürü uyur (merkez gezinir, bireyler hesaplanmaz/çizilmez);
    // uzaklaştıkça yalnız ilk `active` birey güncellenip çizilir (Q.fishFar)
    this.dormant = false;
    this.active = n;
    this.radius = cfg.spread * 1.6 + 2;
  }

  /** Uykudan dönen ya da yeniden görünen bireyleri sürü düzenine yerleştir (sis içinde, fark edilmez) */
  _snap(from, to, spread) {
    const P = this.pos, V = this.vel, O = this.off, c = this.center;
    for (let i = from; i < to; i++) {
      const i3 = i * 3;
      P[i3] = c.x + O[i3] * spread; P[i3 + 1] = c.y + O[i3 + 1] * spread; P[i3 + 2] = c.z + O[i3 + 2] * spread;
      V[i3] = this.cvel.x; V[i3 + 1] = 0; V[i3 + 2] = this.cvel.z;
    }
  }

  dispose() {
    this.mesh.removeFromParent();
    this.mesh.dispose();
  }

  /** Bakış konisindeki en yakın görünür birey (tür tanıma): { dist } ya da null */
  nearestInCone(cam, dir, maxD, minCos) {
    if (!this.mesh.visible || this.dormant) return null;
    const P = this.pos;
    let best = null;
    for (let i = 0; i < this.active; i++) {
      if (this.sleeping && this.spec.active === 'day' && this.sleepSeed[i] < 0.55) continue;
      const i3 = i * 3;
      const ex = P[i3] - cam.x, ey = P[i3 + 1] - cam.y, ez = P[i3 + 2] - cam.z;
      const d = Math.hypot(ex, ey, ez);
      if (d > maxD || d < 0.3 || (best && d >= best.dist)) continue;
      // Küçük balıkta koni biraz daha geniş: ekranda kapladığı alan küçüktür
      if ((ex * dir.x + ey * dir.y + ez * dir.z) / d < minCos - this.spec.size * 0.02) continue;
      best = { dist: d };
    }
    return best;
  }

  update(dt, t, diver, heightAt, env) {
    const cfg = this.cfg, sp = this.spec;
    const night = !!env.night;
    const sleeping = (sp.active === 'day' && night) || (sp.active === 'night' && !night);
    this.sleeping = sleeping;
    // Kalamar gündüz açık suda nadirdir (sürüyü tamamen gizle); kardinal gündüz kayaya siner
    if (sp.id === 'kalamar' && !night) {
      this.mesh.visible = false;
      return;
    }
    this.mesh.visible = true;

    const actMul = sleeping ? 0.32 : 1.0;
    const rangeNow = cfg.range * (sleeping ? 0.35 : 1.0);
    const spreadNow = cfg.spread * (sleeping ? 0.65 : 1.0);

    // Sürü merkezi: ev noktası çevresinde gezinir (gece kalamarları fener konisinin kenarına merakla yaklaşır)
    const w = t * cfg.wander * actMul + this.phase;
    let tx = cfg.home.x + Math.sin(w) * rangeNow + Math.sin(w * 2.3) * rangeNow * 0.3;
    let tz = cfg.home.z + Math.cos(w * 0.8) * rangeNow;
    let ty = cfg.home.y + Math.sin(w * 1.7) * rangeNow * 0.15;

    if (sp.id === 'kalamar' && night && env.torchOn && env.camDir) {
      const distD = Math.hypot(this.center.x - diver.pos.x, this.center.z - diver.pos.z);
      if (distD < 26) {
        const orbitA = t * 0.32 + this.phase;
        tx = diver.pos.x + env.camDir.x * 5.0 + Math.cos(orbitA) * 2.4;
        tz = diver.pos.z + env.camDir.z * 5.0 + Math.sin(orbitA) * 2.4;
        ty = Math.min(-1.8, diver.pos.y + 0.3 + Math.sin(orbitA * 1.3) * 0.7);
      }
    } else if (cfg.orbit) {
      const a = t * cfg.orbit * actMul + this.phase;
      tx = cfg.home.x + Math.cos(a) * rangeNow;
      tz = cfg.home.z + Math.sin(a) * rangeNow;
    }
    // Merak: uzun süre sakin, yavaş yüzen dalgıca meraklı türler yanaşır (akya kabarcıklarının çevresinde döner)
    const calm = env.calm || 0;
    if (!sleeping && calm > 0 && sp.curious) {
      const cdx = this.center.x - diver.pos.x, cdz = this.center.z - diver.pos.z;
      const cd = Math.hypot(cdx, cdz);
      if (cd < 16) {
        let ax, az, ay;
        if (sp.id === 'akya') {
          const oa = t * 0.22 + this.phase;
          ax = diver.pos.x + Math.cos(oa) * 4.2; az = diver.pos.z + Math.sin(oa) * 4.2; ay = diver.pos.y + 1.2;
        } else {
          const keep = 2.6 + spreadNow * 0.5;
          ax = diver.pos.x + (cdx / (cd + 1e-4)) * keep; az = diver.pos.z + (cdz / (cd + 1e-4)) * keep; ay = diver.pos.y;
        }
        const k = calm * sp.curious * (1 - cd / 16);
        tx += (ax - tx) * k; tz += (az - tz) * k; ty += (ay - ty) * k * 0.6;
      }
    }
    // Av: avcı sürü hedef sürünün merkezine (biraz önüne) dalar
    if (this.hunt) {
      const pc = this.hunt.prey.center, pv = this.hunt.prey.cvel;
      tx = pc.x + pv.x * 1.5; ty = pc.y; tz = pc.z + pv.z * 1.5;
    }
    this.tmp.set(tx, ty, tz);

    let gh = heightAt(this.tmp.x, this.tmp.z);
    for (let k = 0; k < 4 && gh > -2.2; k++) {
      this.tmp.x = (this.tmp.x + cfg.home.x) / 2;
      this.tmp.z = (this.tmp.z + cfg.home.z) / 2;
      gh = heightAt(this.tmp.x, this.tmp.z);
    }
    const minAbove = sleeping ? Math.min(0.45, sp.ground[0]) : sp.ground[0] + spreadNow * 0.35;
    this.tmp.y = Math.min(-1.5, sleeping ? gh + minAbove + 0.3 : Math.max(this.tmp.y, gh + minAbove));

    // Dalgıçtan kaçınma (aslan balığı ve kalamar çok daha cesurdur)
    const bold = sp.shape === 'lionfish' || sp.id === 'kalamar';
    const dxc = this.center.x - diver.pos.x, dyc = this.center.y - diver.pos.y, dzc = this.center.z - diver.pos.z;
    const dc = Math.hypot(dxc, dyc, dzc) + 1e-4;
    // Sert palet (kick) sürüyü uzaktan ürkütür; sakin dalgıç yakına kadar sokulabilir
    const avoidR = bold ? 1.8 : (spreadNow + 2 + diver.speed * 5.5 + (diver.kick ? 3.5 : 0)) * (1 - 0.45 * calm * (sp.curious ? 1 : 0.4));
    if (dc < avoidR) {
      const k = (1 - dc / avoidR) * (bold ? 1.1 : 2.8);
      this.tmp.x += (dxc / dc) * k * spreadNow;
      this.tmp.z += (dzc / dc) * k * spreadNow;
    }
    // Avcıdan kaçış: sürü merkezi avcının uzağına kayar (bireyler aşağıda ayrıca dağılır)
    for (const th of this.threats) {
      const tdx = this.center.x - th.x, tdz = this.center.z - th.z, tdy = this.center.y - th.y;
      const td = Math.hypot(tdx, tdy, tdz) + 1e-4;
      if (td < th.r * 1.6) { const k = (1 - td / (th.r * 1.6)) * 2.2; this.tmp.x += (tdx / td) * k * spreadNow; this.tmp.z += (tdz / td) * k * spreadNow; }
    }
    this.cvel.set(this.tmp.x - this.center.x, this.tmp.y - this.center.y, this.tmp.z - this.center.z).multiplyScalar(0.25);
    const cs = this.cvel.length();
    const maxCs = sp.speed[1] * (this.hunt ? 1.25 : 0.55) * actMul;
    if (cs > maxCs && cs > 1e-4) this.cvel.multiplyScalar(maxCs / cs);
    this.center.addScaledVector(this.cvel, dt);

    // LOD (env.viewFar: kameranın görüş mesafesi; verilmezse sürü hep tam güncellenir)
    const cam = env.cam || diver.pos;
    const viewFar = env.viewFar ?? Infinity;
    const distC = this.center.distanceTo(cam);
    if (distC - this.radius > viewFar + 4) {
      this.dormant = true;
      this.mesh.visible = false;
      this.minDiverDist = distC - this.radius;
      return;
    }
    let active = cfg.count;
    if (Number.isFinite(viewFar) && Q.fishFar < 1) {
      const f = clamp((distC - viewFar * 0.35) / (viewFar * 0.6), 0, 1);
      active = Math.max(1, Math.ceil(cfg.count * (1 - (1 - Q.fishFar) * f)));
    }
    if (this.dormant) this._snap(0, active, spreadNow);
    else if (active > this.active) this._snap(this.active, active, spreadNow);
    this.dormant = false;
    this.active = active;
    this.mesh.count = active;
    const geo = distC - this.radius > 16 ? this.geoFar : this.geoNear;
    if (this.mesh.geometry !== geo) this.mesh.geometry = geo;

    const n = active, P = this.pos, V = this.vel, O = this.off;
    const threatR = bold ? (1.1 + diver.speed * 1.5) : (1.3 + diver.speed * 4.8 + sp.size * 1.4 + (diver.kick ? 1.2 : 0));
    const torchStartle = night && env.torchOn && env.camDir && sp.size < 0.28 && sp.id !== 'kalamar';
    const threats = this.threats;
    let minEd = Infinity, maxR2 = 0;
    const ccx = this.center.x, ccy = this.center.y, ccz = this.center.z;

    for (let i = 0; i < n; i++) {
      // Gece uyuyan gündüz sürülerinin %55'i kayalara saklanır (ölçek 0)
      if (sleeping && sp.active === 'day' && this.sleepSeed[i] < 0.55) {
        this.m4.makeScale(0, 0, 0);
        this.mesh.setMatrixAt(i, this.m4);
        continue;
      }
      const i3 = i * 3;
      const px = P[i3], py = P[i3 + 1], pz = P[i3 + 2];
      const wob = Math.sin(t * 0.35 + i) * 0.25;
      const gx = this.center.x + (O[i3] + wob) * spreadNow - px;
      const gy = this.center.y + O[i3 + 1] * spreadNow - py;
      const gz = this.center.z + (O[i3 + 2] - wob) * spreadNow - pz;
      const gl = Math.hypot(gx, gy, gz) + 1e-4;
      const cruise = Math.min(sp.speed[1] * 0.65 * actMul, sp.speed[0] * actMul + gl * 0.45);
      let dx = (gx / gl) * cruise + this.cvel.x * 0.8;
      let dy = (gy / gl) * cruise * 0.6;
      let dz = (gz / gl) * cruise + this.cvel.z * 0.8;

      // Dalgıç kaçışı
      const ex = px - diver.pos.x, ey = py - diver.pos.y, ez = pz - diver.pos.z;
      const ed = Math.hypot(ex, ey, ez);
      if (ed < minEd) minEd = ed;
      if (ed < threatR) {
        const k = (1 - ed / threatR) * sp.speed[1] * (bold ? 1.2 : 2.5) / (ed + 0.12);
        dx += ex * k; dy += ey * k * 0.6; dz += ez * k;
      }
      // Avcı dalışı: yakındaki bireyler her yöne saçılır, sonra sürü yeniden toplanır
      let fleeing = ed < threatR;
      for (const th of threats) {
        const fx = px - th.x, fy = py - th.y, fz = pz - th.z;
        const fd = Math.hypot(fx, fy, fz);
        if (fd < th.r) {
          const k = (1 - fd / th.r) * sp.speed[1] * 3.0 / (fd + 0.2);
          dx += fx * k; dy += fy * k * 0.5; dz += fz * k;
          fleeing = true;
        }
      }
      // Gece parlak fener konisinde küçük balıkların hafif yana sıçraması
      if (torchStartle && ed < 6.5 && ed > 0.4) {
        const dot = (ex * env.camDir.x + ey * env.camDir.y + ez * env.camDir.z) / ed;
        if (dot > 0.94) {
          const sx = -env.camDir.z, sz = env.camDir.x;
          const sgn = (i % 2 ? 1 : -1) * sp.speed[1] * 1.1;
          dx += sx * sgn; dz += sz * sgn;
        }
      }

      // Zemin ve yüzey sınırı
      const h = heightAt(px, pz);
      const floor = Math.min(h + (sleeping ? 0.25 : sp.ground[0]), (h - 1.2) / 2);
      if (py < floor) dy += (floor - py) * 2.2;
      if (py > -1.2) dy -= (py + 1.2) * 2.2;
      if (h > -1.4) { dx += (this.center.x - px) * 0.9; dz += (this.center.z - pz) * 0.9; }

      const turn = Math.min(1, dt * (fleeing ? 5 : 1.7));
      V[i3] += (dx - V[i3]) * turn;
      V[i3 + 1] += (dy - V[i3 + 1]) * turn;
      V[i3 + 2] += (dz - V[i3 + 2]) * turn;
      let s = Math.hypot(V[i3], V[i3 + 1], V[i3 + 2]);
      const mx = sp.speed[1] * (fleeing ? 2.0 : actMul) * (this.hunt ? 1.6 : 1);
      if (s > mx && s > 1e-4) { V[i3] *= mx / s; V[i3 + 1] *= mx / s; V[i3 + 2] *= mx / s; s = mx; }
      if (s < 0.03) { V[i3] += 0.03; }
      P[i3] += V[i3] * dt;
      P[i3 + 1] = Math.min(-0.5, P[i3 + 1] + V[i3 + 1] * dt);
      P[i3 + 2] += V[i3 + 2] * dt;
      const rx = P[i3] - ccx, ry = P[i3 + 1] - ccy, rz = P[i3 + 2] - ccz;
      const r2 = rx * rx + ry * ry + rz * rz;
      if (r2 > maxR2) maxR2 = r2;

      this.tmp.set(V[i3], V[i3 + 1] * 0.45, V[i3 + 2]);
      this.m4.lookAt(this.tmp, this.zero, this.up);
      const sc = this.scale[i];
      const e = this.m4.elements;
      e[0] *= sc; e[1] *= sc; e[2] *= sc;
      e[4] *= sc; e[5] *= sc; e[6] *= sc;
      e[8] *= sc; e[9] *= sc; e[10] *= sc;
      e[12] = P[i3]; e[13] = P[i3 + 1]; e[14] = P[i3 + 2];
      this.mesh.setMatrixAt(i, this.m4);
    }
    this.mesh.instanceMatrix.needsUpdate = true;
    this.minDiverDist = minEd;
    // Sınır küresi: en uzak birey + balık boyu + bir karelik kayma payı
    this.radius = Math.sqrt(maxR2) + sp.size + 0.6;
    this.mesh.boundingSphere.center.copy(this.center);
    this.mesh.boundingSphere.radius = this.radius;
  }
}

// ---------------------------------------------------------------------------
// Yerleşik / Bölgeci Canlılar (Editörde yerleştirilen veya otomatik bölgesel aktörler)
// Orfoz, Müren, Ahtapot, Aslan balığı, İskorpit, Dikenli Vatoz, Böcek, Caretta caretta
class ResidentActor {
  constructor(scene, sp, { x, z, rot = 0, scale = 1, placed = false }, heightAt, rnd) {
    this.sp = sp;
    this.placed = placed;
    this.scale = sp.size * scale;
    this.home = new THREE.Vector3(x, heightAt(x, z) + sp.groundOff * scale, z);
    this.homeRot = rot;
    this.pos = this.home.clone();
    this.vel = new THREE.Vector3(Math.sin(rot) * 0.08, 0, Math.cos(rot) * 0.08);
    this.yaw = rot;
    this.phase = rnd() * Math.PI * 2;
    this.rnd = rnd;
    this.stateTimer = 0;
    this.dartTarget = null;
    this.gliding = false;
    this.siltDone = false;

    this.g = new THREE.Group();
    this.g.userData.layer = 'life';

    if (sp.shape === 'turtle') {
      this._buildTurtle(sp);
    } else {
      const mesh = new THREE.Mesh(speciesGeometry(sp.id), speciesMaterial(sp.id, true));
      mesh.castShadow = this.scale > 0.35;
      mesh.receiveShadow = true;
      this.g.add(mesh);
      this.bodyMesh = mesh;
    }

    this.g.scale.setScalar(this.scale);
    this.g.position.copy(this.pos);
    this.g.rotation.y = this.yaw;
    scene.add(this.g);
  }

  _buildTurtle(sp) {
    const { body, fins } = turtleParts();
    const mat = speciesMaterial(sp.id, false);
    const mesh = new THREE.Mesh(body, mat);
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    this.g.add(mesh);
    this.fl = fins.map(({ geo, side, x, y, z }) => {
      const fin = new THREE.Mesh(geo, mat);
      fin.position.set(x, y, z);
      fin.scale.x = side;
      this.g.add(fin);
      return fin;
    });
  }

  dispose() {
    this.g.removeFromParent();
  }

  update(dt, t, diver, heightAt, env) {
    const sp = this.sp;
    const night = !!env.night;
    const dxD = diver.pos.x - this.pos.x, dyD = diver.pos.y - this.pos.y, dzD = diver.pos.z - this.pos.z;
    const dDist = Math.hypot(dxD, dyD, dzD);
    this.diverDist = dDist;
    // LOD: görüş (sis) sınırının çok ötesindeki canlı donar ve çizilmez (yerinde bekler)
    const dormant = dDist > (env.viewFar ?? Infinity) + 8;
    if (this.g.visible === dormant) this.g.visible = !dormant;
    if (dormant) return;
    const gh = heightAt(this.pos.x, this.pos.z);
    // Dalgıcın kaldırdığı tortu yuvanın yakınına çökerse dip canlıları ürker (müren yarığa çekilir, iskorpit sıçrar...)
    const silted = !!env.silt?.near?.(this.pos.x, this.pos.z, 3.2);
    if (silted) this.hideT = 9;
    this.hideT = Math.max(0, (this.hideT || 0) - dt);

    if (sp.behavior === 'turtle') {
      // Menüde yerleştirildiği alanın yakınında dolaşır.
      const R = env.preview && this.placed ? 2.5 : sp.patrolR;
      const a = t * 0.024 + this.phase;
      const tx = this.home.x + Math.sin(a) * R;
      const tz = this.home.z + Math.sin(a * 1.65) * R * 0.58;
      const th = heightAt(tx, tz);
      const tgt = new THREE.Vector3(th > -3 ? this.home.x : tx, th > -3 ? this.home.y : Math.min(-1.5, th + 2.3), th > -3 ? this.home.z : tz);
      const d = tgt.sub(this.pos);
      // Kaplumbağa 3 m'den yakına gelen dalgıçtan uzaklaşır (sert palette daha erken)
      const fleeR = 3.4 + diver.speed * 4 + (diver.kick ? 1.5 : 0);
      const fleeing = dDist < fleeR;
      if (fleeing) d.normalize().add(new THREE.Vector3(-dxD, -dyD * 0.3, -dzD).normalize().multiplyScalar(2.2));
      d.normalize().multiplyScalar(fleeing ? 0.62 : night ? 0.16 : 0.34);
      this.vel.lerp(d, Math.min(1, dt * 0.55));
      this.pos.addScaledVector(this.vel, dt);
      const curH = heightAt(this.pos.x, this.pos.z);
      if (this.pos.y < curH + 1.1) this.pos.y += (curH + 1.1 - this.pos.y) * dt * 2;
      this.pos.y = Math.min(this.pos.y, -0.9);
      this.g.position.copy(this.pos);
      this.g.lookAt(this.pos.x + this.vel.x, this.pos.y + this.vel.y * 0.5, this.pos.z + this.vel.z);
      const fSpd = fleeing ? 2.4 : night ? 0.85 : 1.45;
      const s = Math.sin(t * fSpd + this.phase);
      this.fl[0].rotation.z = s * 0.58; this.fl[1].rotation.z = -s * 0.58;
      this.fl[0].rotation.y = Math.cos(t * fSpd + this.phase) * 0.28; this.fl[1].rotation.y = -Math.cos(t * fSpd + this.phase) * 0.28;
      this.fl[2].rotation.z = s * 0.2; this.fl[3].rotation.z = -s * 0.2;
      return;
    }

    if (sp.behavior === 'den') {
      // Müren & Böcek: gündüz yuvasında bekleyip gözler; gece dışarı çıkıp gezinir!
      const activeOut = night && this.hideT <= 0;
      if (!activeOut) {
        // Ürkünce yarığın içine (baktığı yönün tersine, biraz aşağı) çekilir
        const hide = this.hideT > 0 ? 1 : 0;
        const homeY = Math.min(-0.6, heightAt(this.home.x, this.home.z) + sp.groundOff) - hide * 0.14;
        const bx = this.home.x - Math.sin(this.homeRot) * 0.45 * hide, bz = this.home.z - Math.cos(this.homeRot) * 0.45 * hide;
        this.pos.lerp(new THREE.Vector3(bx, homeY, bz), Math.min(1, dt * (hide ? 3 : 1.5)));
        // Dalgıç yaklaşınca başını hafifçe ona çevirir
        let targetYaw = this.homeRot + Math.sin(t * 0.5 + this.phase) * 0.14;
        if (dDist < 4.5 && !this.hideT) targetYaw = Math.atan2(dxD, dzD);
        this.yaw += Math.atan2(Math.sin(targetYaw - this.yaw), Math.cos(targetYaw - this.yaw)) * Math.min(1, dt * 2.2);
        this.g.position.copy(this.pos);
        // Mürenin hafif nefes/çene kıpırtısı
        this.g.position.y += Math.sin(t * 2.2 + this.phase) * 0.015;
        this.g.rotation.set(0, this.yaw, 0);
        return;
      }
      // Gece aktif devriye
      const a = t * (sp.id === 'muren' ? 0.14 : 0.07) + this.phase;
      const tx = this.home.x + Math.sin(a) * sp.patrolR;
      const tz = this.home.z + Math.cos(a * 0.78) * sp.patrolR * 0.85;
      const th = heightAt(tx, tz);
      const ty = Math.min(-0.8, th + (sp.id === 'muren' ? 0.42 : 0.1));
      this._steerTo(tx, ty, tz, dt, sp.speed[1] * 0.6, sp.id === 'muren' ? 0.35 : 0.1);
      return;
    }

    if (sp.behavior === 'ambush') {
      // İskorpit: kaya üzerinde hareketsiz pusuda yatar; 1.6 m içine girince kısa bir hamleyle sıçrayıp yeniden konar
      this.stateTimer = Math.max(0, this.stateTimer - dt);
      if ((dDist < 1.65 || this.hideT > 8.5) && this.stateTimer <= 0) {
        const ang = Math.atan2(-dxD, -dzD) + (this.rnd() - 0.5) * 0.9;
        const hop = 1.6 + this.rnd() * 1.0;
        let nx = this.pos.x + Math.sin(ang) * hop, nz = this.pos.z + Math.cos(ang) * hop;
        // Yuvasından 4 m'den fazla uzaklaşma
        if (Math.hypot(nx - this.home.x, nz - this.home.z) > 4.2) {
          nx = this.home.x + (this.rnd() - 0.5) * 2.2;
          nz = this.home.z + (this.rnd() - 0.5) * 2.2;
        }
        if (heightAt(nx, nz) < -1.2) {
          this.dartTarget = new THREE.Vector3(nx, heightAt(nx, nz) + sp.groundOff, nz);
          this.stateTimer = 4.5;
        }
      }
      if (this.dartTarget) {
        const to = this.dartTarget.clone().sub(this.pos);
        const dist = to.length();
        if (dist < 0.12) {
          this.pos.copy(this.dartTarget);
          this.dartTarget = null;
        } else {
          to.normalize().multiplyScalar(Math.min(dist / Math.max(dt, 0.01), sp.speed[1]));
          this.pos.addScaledVector(to, dt);
          this.pos.y = Math.max(heightAt(this.pos.x, this.pos.z) + sp.groundOff, this.pos.y + Math.sin(Math.min(1, dist) * Math.PI) * 0.18 * dt);
          this.yaw = Math.atan2(to.x, to.z);
        }
      } else {
        this.pos.y = Math.min(-0.6, gh + sp.groundOff);
      }
      this.g.position.copy(this.pos);
      this.g.rotation.set(0, this.yaw, 0);
      return;
    }

    if (sp.behavior === 'glide') {
      // Dikenli vatoz: kumda dinlenir; dalgıç yaklaşınca veya gece zarifçe havalanıp daire çizer
      const trigger = dDist < 4.8 || this.hideT > 0 || (night && Math.sin(t * 0.08 + this.phase) > 0.1);
      if (trigger && !this.gliding) {
        this.gliding = true;
        this.stateTimer = 14 + this.rnd() * 8;
        if (!this.siltDone && env.silt) {
          env.silt.emit(this.pos.x, gh + 0.12, this.pos.z, 2.2);
          this.siltDone = true;
        }
      }
      if (this.gliding) {
        this.stateTimer -= dt;
        const a = t * 0.13 + this.phase;
        const tx = this.home.x + Math.cos(a) * sp.patrolR;
        const tz = this.home.z + Math.sin(a) * sp.patrolR * 0.78;
        const ty = Math.min(-1.2, heightAt(tx, tz) + 1.05);
        this._steerTo(tx, ty, tz, dt, sp.speed[1] * 0.78, 0.8);
        if (this.stateTimer <= 0 && dDist > 6.5) { this.gliding = false; this.siltDone = false; }
      } else {
        const ty = Math.min(-0.7, gh + sp.groundOff);
        this.pos.y += (ty - this.pos.y) * Math.min(1, dt * 1.5);
        this.g.position.copy(this.pos);
        this.g.rotation.set(0, this.yaw, 0);
      }
      return;
    }

    if (sp.behavior === 'crawl') {
      // Ahtapot: gündüz kaya dibinde çömelir, gece açıkta kollarını sürüyerek gezer
      if (!night || this.hideT > 0) {
        const ty = Math.min(-0.6, heightAt(this.home.x, this.home.z) + sp.groundOff);
        this.pos.lerp(new THREE.Vector3(this.home.x, ty, this.home.z), Math.min(1, dt * 1.2));
        const crouch = this.hideT > 0 ? 0.7 : dDist < 3.0 ? 0.86 : 1.0;
        this.g.scale.set(this.scale * (2 - crouch), this.scale * crouch, this.scale * (2 - crouch));
        this.g.position.copy(this.pos);
        this.g.rotation.set(0, this.homeRot + Math.sin(t * 0.4 + this.phase) * 0.1, 0);
        return;
      }
      this.g.scale.setScalar(this.scale);
      const a = t * 0.11 + this.phase;
      const tx = this.home.x + Math.sin(a) * sp.patrolR;
      const tz = this.home.z + Math.cos(a * 0.82) * sp.patrolR;
      const ty = Math.min(-0.8, heightAt(tx, tz) + sp.groundOff + 0.08);
      this._steerTo(tx, ty, tz, dt, sp.speed[1] * 0.55, 0.12);
      return;
    }

    if (sp.behavior === 'hover') {
      // Aslan balığı: duvar/kaya kenarında neredeyse asılı durur, dalgıçtan pek korkmaz
      const r = sp.patrolR * (night ? 1.45 : 0.75);
      const a = t * (night ? 0.11 : 0.055) + this.phase;
      const tx = this.home.x + Math.sin(a) * r;
      const tz = this.home.z + Math.cos(a * 0.7) * r;
      const ty = Math.min(-1.2, heightAt(tx, tz) + sp.groundOff + Math.sin(t * 0.6 + this.phase) * 0.25);
      this._steerTo(tx, ty, tz, dt, sp.speed[1] * (night ? 0.8 : 0.5), 0.45);
      return;
    }

    // Orfoz ('patrol'): kayasının çevresinde devriye, sakin dalgıcı merakla izler, hızlı harekette yuvasına siner
    const scared = dDist < 1.9 + diver.speed * 3.5 + (diver.kick ? 1.5 : 0) || this.hideT > 0;
    if (night) {
      const ty = Math.min(-0.9, heightAt(this.home.x, this.home.z) + 0.35);
      this._steerTo(this.home.x, ty, this.home.z, dt, sp.speed[0], 0.25);
      return;
    }
    if (scared) {
      const ty = Math.min(-1.0, heightAt(this.home.x, this.home.z) + 0.45);
      this._steerTo(this.home.x, ty, this.home.z, dt, sp.speed[1], 0.35);
      return;
    }
    const a = t * 0.12 + this.phase;
    let tx = this.home.x + Math.sin(a) * sp.patrolR;
    let tz = this.home.z + Math.cos(a * 0.85) * sp.patrolR;
    // Sakin dalgıç 2.5–6 m mesafedeyse hafifçe yönelip merakla izler
    if (dDist > 2.6 && dDist < 6.5 && diver.speed < 0.45) {
      tx = this.pos.x + dxD * 0.15;
      tz = this.pos.z + dzD * 0.15;
    }
    const ty = Math.min(-1.2, heightAt(tx, tz) + sp.groundOff + Math.sin(t * 0.5 + this.phase) * 0.2);
    this._steerTo(tx, ty, tz, dt, sp.speed[1] * 0.52, 0.4);
  }

  _steerTo(tx, ty, tz, dt, maxSpd, minAbove) {
    const gx = tx - this.pos.x, gy = ty - this.pos.y, gz = tz - this.pos.z;
    const d = Math.hypot(gx, gy, gz) + 1e-4;
    const spd = Math.min(maxSpd, d * 0.55);
    const desX = (gx / d) * spd, desY = (gy / d) * spd * 0.65, desZ = (gz / d) * spd;
    const turn = Math.min(1, dt * 1.8);
    this.vel.x += (desX - this.vel.x) * turn;
    this.vel.y += (desY - this.vel.y) * turn;
    this.vel.z += (desZ - this.vel.z) * turn;
    this.pos.addScaledVector(this.vel, dt);
    this.pos.y = Math.min(-0.6, Math.max(this.pos.y, this.home.y - 8));
    if (Math.hypot(this.vel.x, this.vel.z) > 0.025) {
      const targetYaw = Math.atan2(this.vel.x, this.vel.z);
      this.yaw += Math.atan2(Math.sin(targetYaw - this.yaw), Math.cos(targetYaw - this.yaw)) * Math.min(1, dt * 3.0);
    }
    this.g.position.copy(this.pos);
    const pitch = clamp(-Math.atan2(this.vel.y, Math.hypot(this.vel.x, this.vel.z) + 0.15), -0.35, 0.35);
    this.g.rotation.set(pitch, this.yaw, 0);
  }
}

// ---------------------------------------------------------------------------
// Habitat eşlemeli nokta seçici + Ekosistem kurucusu
export function buildLife(siteKey, scene, world) {
  const rnd = mulberry32(99 + siteKey.length * 37 + (world.map?.seed || 0));
  const H = world.surfaceAt || world.heightAt;   // kaya tepeleri dahil: balık ve dip canlıları kayanın içine girmez
  const R = world.rockAt;
  const map = world.map;
  const plan = buildEcosystemPlan(map);

  // Habitat aday havuzları (kayalık/nesne, Posidonia çayırı, kumluk, açık su)
  const rockPts = [], grassPts = [], sandPts = [], openPts = [];
  for (const o of map.objects) {
    if (RESIDENTS[o.t] || o.t === 'grass') continue;
    const d = -H(o.x, o.z);
    if (d >= 3.0) rockPts.push([o.x, o.z, d]);
  }
  const lim = map.size / 2 - 2;
  const addCandidate = (x, z) => {
    if (Math.abs(x) > lim || Math.abs(z) > lim) return;
    const d = -H(x, z);
    if (d < 2.5) return;
    const rk = R(x, z);
    const sg = layerAt(map, 'seagrass', x, z);
    if (sg > 0.35) grassPts.push([x, z, d]);
    if (rk > 0.45) rockPts.push([x, z, d]);
    else if (sg < 0.25) sandPts.push([x, z, d]);
    if (d >= 5.5) openPts.push([x, z, d]);
  };
  const mh = map.size * 0.44;
  for (let k = 0; k < 220; k++) addCandidate((rnd() * 2 - 1) * mh, (rnd() * 2 - 1) * mh);

  // Dalış hattı: rotası olan haritada sürüler ve otomatik canlılar rotanın yakınına yerleşir,
  // büyük haritada kimsenin geçmediği açıklarda kaybolmazlar. Hat = başlangıç → rota → (drop-off ise) alma teknesi.
  const line = [];
  if (map.route?.pts?.length) {
    const st = map.entry || dropOf(map) || map.boat;
    if (st) line.push([st.x, st.z]);
    for (const p of map.route.pts) line.push([p.x, p.z]);
    if (dropOf(map) && map.boat) line.push([map.boat.x, map.boat.z]);
  }
  const ROUTE_CORRIDOR = 16;   // m; sürünün kendi gezinme yarıçapı (≤ 18 m) bunun üstüne eklenir
  const routeDist = (x, z) => {
    if (line.length === 1) return Math.hypot(x - line[0][0], z - line[0][1]);
    let best = Infinity;
    for (let i = 1; i < line.length; i++) {
      const [ax, az] = line[i - 1], [bx, bz] = line[i];
      const vx = bx - ax, vz = bz - az, L2 = vx * vx + vz * vz;
      const t = L2 ? clamp(((x - ax) * vx + (z - az) * vz) / L2, 0, 1) : 0;
      best = Math.min(best, Math.hypot(x - ax - vx * t, z - az - vz * t));
    }
    return best;
  };
  if (line.length) {
    // Koridorun içinden ek aday noktalar (segment uzunluğuyla orantılı)
    const segs = [];
    let total = 0;
    for (let i = 1; i < line.length; i++) { const L = Math.hypot(line[i][0] - line[i - 1][0], line[i][1] - line[i - 1][1]); total += L; segs.push([i, total]); }
    for (let k = 0; k < 180; k++) {
      let x, z;
      if (total > 0) {
        const u = rnd() * total, [i] = segs.find((sg) => sg[1] >= u) || segs[segs.length - 1];
        const t = rnd(), [ax, az] = line[i - 1], [bx, bz] = line[i];
        const L = Math.hypot(bx - ax, bz - az) || 1, off = (rnd() * 2 - 1) * ROUTE_CORRIDOR;
        x = ax + (bx - ax) * t - ((bz - az) / L) * off;
        z = az + (bz - az) * t + ((bx - ax) / L) * off;
      } else {
        const a = rnd() * Math.PI * 2, r = Math.sqrt(rnd()) * ROUTE_CORRIDOR;
        x = line[0][0] + Math.cos(a) * r; z = line[0][1] + Math.sin(a) * r;
      }
      addCandidate(x, z);
    }
  }

  const pickPoint = (habitat, depthRange) => {
    const [dMin, dMax] = depthRange || [3, 35];
    const pool = habitat === 'seagrass' && grassPts.length ? grassPts
      : habitat === 'sand' && sandPts.length ? sandPts
      : habitat === 'open' && openPts.length ? openPts
      : rockPts.length ? rockPts : openPts;
    if (pool.length) {
      const inBand = pool.filter((p) => p[2] >= dMin && p[2] <= dMax);
      let src = inBand.length ? inBand : pool;
      if (line.length) {
        // Çoğunlukla dalış hattına yakın bir nokta; arada bir de daha uzakta bir sürü kalsın
        const near = src.filter((q) => routeDist(q[0], q[1]) <= ROUTE_CORRIDOR);
        if (near.length && rnd() < 0.9) src = near;
      }
      const p = src[Math.floor(rnd() * src.length)];
      return [p[0], p[1]];
    }
    for (let k = 0; k < 30; k++) {
      const x = (rnd() - 0.5) * map.size * 0.6, z = (rnd() - 0.5) * map.size * 0.6;
      if (H(x, z) < -3) return [x, z];
    }
    return [0, 0];
  };

  // 1. Sürüler (bölge + mevsim + kalite çarpanı)
  const schools = [];
  for (const item of plan.schools) {
    const sp = SCHOOL_SPECIES[item.species];
    if (!sp) continue;
    const count = Math.max(1, Math.round(item.count * Q.fish));
    const [x, z] = pickPoint(item.habitat, item.depth);
    const y = Math.min(-1.5, H(x, z) + item.above);
    schools.push(new School(scene, sp, {
      count,
      home: new THREE.Vector3(x, y, z),
      spread: item.spread,
      range: item.range,
      wander: item.wander,
      orbit: item.orbit,
    }, rnd));
  }

  // 2. Yerleşik / bölgeci canlılar (hem haritada elle yerleştirilenler hem otomatik bölge türleri)
  // Ayrı ebeveyn grup: editörün applyLayers taramasından etkilenmeden simülasyon/editör geçişini yönetir.
  const residentsGroup = new THREE.Group();
  scene.add(residentsGroup);
  let residents = [];
  let residentsVisible = true;
  const buildResidents = () => {
    for (const r of residents) r.dispose();
    residents = [];
    const lrnd = mulberry32(411 + (map.seed || 1));
    for (const o of map.objects) {
      const sp = RESIDENTS[o.t];
      if (!sp) continue;
      residents.push(new ResidentActor(residentsGroup, sp, { x: o.x, z: o.z, rot: o.r || 0, scale: o.s || 1, placed: true }, H, lrnd));
    }
    // Otomatik bireyler: elle seçilen listedeki adet ya da bölgeye yakışan tipik türler (Caretta dahil)
    // (plan her seferinde yeniden üretilir: editörde elle konan canlılar değişmiş olabilir)
    for (const ar of buildEcosystemPlan(map).autoResidents) {
      const sp = RESIDENTS[ar.species];
      if (!sp) continue;
      for (let k = 0; k < ar.count; k++) {
        const [x, z] = pickPoint(ar.habitat, ar.depth);
        const scale = sp.id === 'caretta' ? 0.9 + lrnd() * 0.2 : 0.85 + lrnd() * 0.35;
        residents.push(new ResidentActor(residentsGroup, sp, { x, z, rot: lrnd() * Math.PI * 2, scale, placed: false }, H, lrnd));
      }
    }
    residentsGroup.visible = residentsVisible;
  };
  buildResidents();

  // Dalgıç sakinliği: yavaş ve palet çırpmadan geçen süre (0–1); meraklı türler buna göre yanaşır
  let calmT = 0;
  // Avcı–av: ara sıra bir barakuda/akya sürüsü yakındaki küçük balık sürüsüne dalar
  let huntCd = 25 + rnd() * 30;
  const events = [];
  const warned = new Map();
  const emit = (key, data) => { const now = performance.now(); if (now - (warned.get(key) || -1e9) < 9000) return; warned.set(key, now); events.push({ key, ...data }); };

  function updateHunts(dt, diver) {
    for (const s of schools) s.threats.length = 0;
    for (const s of schools) {
      if (!s.hunt) continue;
      s.hunt.t -= dt;
      const prey = s.hunt.prey;
      if (s.hunt.t <= 0 || s.sleeping || !prey.mesh.visible) { s.hunt = null; continue; }
      prey.threats.push({ x: s.center.x, y: s.center.y, z: s.center.z, r: 3.2 + s.cfg.spread * 0.6 });
    }
    huntCd -= dt;
    if (huntCd > 0) return;
    huntCd = 45 + rnd() * 50;
    const near = (sc) => Math.hypot(sc.center.x - diver.pos.x, sc.center.z - diver.pos.z) < 45;
    const preds = schools.filter((sc) => PREDATORS.includes(sc.spec.id) && !sc.sleeping && !sc.hunt && sc.mesh.visible && near(sc));
    for (const pr of preds) {
      let best = null, bd = 32;
      for (const sc of schools) {
        if (!PREY.includes(sc.spec.id) || sc.sleeping || !sc.mesh.visible) continue;
        const d = pr.center.distanceTo(sc.center);
        if (d < bd) { bd = d; best = sc; }
      }
      if (best) { pr.hunt = { prey: best, t: 7 + rnd() * 4 }; return; }
    }
  }

  return {
    ecosystem: plan.eco,
    setResidentsVisible(v) {
      residentsVisible = !!v;
      residentsGroup.visible = residentsVisible;
    },
    rebuildResidents: buildResidents,
    /** Hata ayıklama / test: window.__sim.life.debug */
    debug: { schools, get residents() { return residents; }, forceHunt() { huntCd = 0; } },
    /** Dalışta biriken olaylar (yakınlık uyarıları): main.js her karede boşaltır */
    drainEvents() { return events.splice(0); },
    /**
     * Bakış konisindeki en yakın canlı (tür tanıma): { id, dist } ya da null.
     * minCos: koninin yarı açısının kosinüsü; maxD: en uzak mesafe (m).
     */
    spot(cam, dir, maxD = 6, minCos = 0.965) {
      let best = null;
      for (const s of schools) {
        const r = s.nearestInCone(cam, dir, maxD, minCos);
        if (r && (!best || r.dist < best.dist)) best = { id: s.spec.id, dist: r.dist };
      }
      if (residentsVisible) {
        for (const a of residents) {
          const ex = a.pos.x - cam.x, ey = a.pos.y - cam.y, ez = a.pos.z - cam.z;
          const d = Math.hypot(ex, ey, ez);
          if (d > maxD || d < 0.3 || (best && d >= best.dist)) continue;
          // İri canlıda koni geniş: yakından bakınca ekranın büyük kısmını kaplar
          if ((ex * dir.x + ey * dir.y + ez * dir.z) / d < minCos - Math.min(0.08, a.scale * 0.05 / d)) continue;
          best = { id: a.sp.id, dist: d };
        }
      }
      return best;
    },
    update(dt, t, diver, env = {}) {
      calmT = diver.speed < 0.3 && !diver.kick ? Math.min(6, calmT + dt) : Math.max(0, calmT - dt * 3);
      env.calm = Math.max(0, (calmT - 2) / 4);
      updateHunts(dt, diver);
      for (const s of schools) s.update(dt, t, diver, H, env);
      if (residentsVisible) {
        for (const r of residents) r.update(dt, t, diver, H, env);
      }
      if (!env.dive) return;
      // Yakınlık uyarıları (yalnız dalışta; puanı etkilemez)
      for (const r of residents) {
        if (r.sp.id === 'caretta' && r.diverDist < 3) emit('caretta', { id: 'caretta' });
        else if (r.sp.invasive && r.diverDist < 1.3) emit('venom:' + r.sp.id, { id: r.sp.id });
        else if (r.sp.id === 'iskorpit' && r.diverDist < 1.1) emit('venom:iskorpit', { id: 'iskorpit' });
      }
      for (const s of schools) {
        if ((s.spec.id === 'balon' || s.spec.id === 'aslan_gezici' || s.spec.id === 'sokar') && s.minDiverDist < 1.3) emit('venom:' + s.spec.id, { id: s.spec.id });
      }
    },
  };
}

// ---------------------------------------------------------------------------
// Gece Biyolüminesansı (Noctiluca scintillans): karanlıkta hareket/paletle parlayan elektrik-mavi planktonlar
export class Biolum {
  constructor(scene) {
    this.N = 700;
    this.pos = new Float32Array(this.N * 3);
    this.vel = new Float32Array(this.N * 3);
    this.age = new Float32Array(this.N);
    this.life = new Float32Array(this.N);
    this.size = new Float32Array(this.N);
    this.alpha = new Float32Array(this.N);
    this.cursor = 0;
    const g = new THREE.BufferGeometry();
    this.posAttr = new THREE.BufferAttribute(this.pos, 3).setUsage(THREE.DynamicDrawUsage);
    this.sizeAttr = new THREE.BufferAttribute(this.size, 1).setUsage(THREE.DynamicDrawUsage);
    this.alphaAttr = new THREE.BufferAttribute(this.alpha, 1).setUsage(THREE.DynamicDrawUsage);
    g.setAttribute('position', this.posAttr);
    g.setAttribute('size', this.sizeAttr);
    g.setAttribute('alpha', this.alphaAttr);
    this.uniforms = {
      uPx: { value: 600 },
      uTorch: { value: 0 },
      uStrength: { value: 1 },
    };
    const m = new THREE.ShaderMaterial({
      uniforms: this.uniforms, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
      vertexShader: /* glsl */`
        attribute float size; attribute float alpha;
        uniform float uPx; uniform float uTorch; uniform float uStrength;
        varying float vA;
        void main() {
          vec4 mv = modelViewMatrix * vec4(position, 1.0);
          gl_Position = projectionMatrix * mv;
          float d = max(-mv.z, 0.12);
          gl_PointSize = alpha > 0.002 ? clamp(size * uPx * 0.022 / d, 1.2, 16.0) : 0.0;
          // Fener açıkken göz kamaşması nedeniyle soluklaşır; fener kapanınca parlak elektrik mavisi parlar
          float dim = mix(1.0, 0.14, clamp(uTorch, 0.0, 1.0));
          vA = alpha * dim * uStrength * smoothstep(14.0, 1.8, d) * smoothstep(0.12, 0.45, d);
        }`,
      fragmentShader: /* glsl */`
        varying float vA;
        void main() {
          if (vA <= 0.004) discard;
          float r = length(gl_PointCoord - 0.5) * 2.0;
          if (r > 1.0) discard;
          float core = smoothstep(0.65, 0.0, r);
          float halo = pow(1.0 - r, 2.2);
          vec3 col = mix(vec3(0.08, 0.62, 1.0), vec3(0.55, 0.96, 1.0), core);
          gl_FragColor = vec4(col * (halo * 0.9 + core * 0.85) * vA, halo * vA);
        }`,
    });
    this.points = new THREE.Points(g, m);
    this.points.frustumCulled = false;
    this.points.renderOrder = 7;
    this.points.visible = false;
    scene.add(this.points);
  }

  emit(x, y, z, count = 4, spread = 0.7) {
    for (let k = 0; k < count; k++) {
      const i = this.cursor; this.cursor = (this.cursor + 1) % this.N;
      this.pos[i * 3] = x + (Math.random() - 0.5) * spread;
      this.pos[i * 3 + 1] = Math.min(-0.4, y + (Math.random() - 0.5) * spread * 0.7);
      this.pos[i * 3 + 2] = z + (Math.random() - 0.5) * spread;
      this.vel[i * 3] = (Math.random() - 0.5) * 0.16;
      this.vel[i * 3 + 1] = (Math.random() - 0.5) * 0.08;
      this.vel[i * 3 + 2] = (Math.random() - 0.5) * 0.16;
      this.age[i] = 0;
      this.life[i] = 1.4 + Math.random() * 1.9;
      this.size[i] = 0.6 + Math.random() * 1.4;
      this.alpha[i] = 0;
    }
  }

  update(dt, active, current) {
    this.points.visible = !!active;
    if (!active) return;
    for (let i = 0; i < this.N; i++) {
      if (this.life[i] <= 0) { this.alpha[i] = 0; continue; }
      const i3 = i * 3;
      this.age[i] += dt;
      const k = this.age[i] / this.life[i];
      if (k >= 1) { this.life[i] = 0; this.alpha[i] = 0; continue; }
      this.vel[i3] *= Math.exp(-dt * 1.6);
      this.vel[i3 + 1] *= Math.exp(-dt * 1.6);
      this.vel[i3 + 2] *= Math.exp(-dt * 1.6);
      this.pos[i3] += (this.vel[i3] + current.x * 0.5) * dt;
      this.pos[i3 + 1] += this.vel[i3 + 1] * dt;
      this.pos[i3 + 2] += (this.vel[i3 + 2] + current.z * 0.5) * dt;
      // Hızlı parlayıp yumuşak sönen biyolüminesans eğrisi
      this.alpha[i] = smoothstep(0, 0.08, k) * Math.pow(1 - k, 1.7);
    }
    this.posAttr.needsUpdate = true;
    this.sizeAttr.needsUpdate = true;
    this.alphaAttr.needsUpdate = true;
  }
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
          float big = smoothstep(3.5, 11.0, vPx);
          float squash = 1.0 + vFlat * 0.42 * big;
          vec2 q = vec2(p.x / (1.0 + vFlat * 0.14 * big), p.y * squash);
          if (q.y > 0.0) q.y *= 1.0 + 0.18 * vFlat * big;
          float ang = atan(q.y, q.x);
          float wob = (sin(ang * 2.0 + uTime * 5.2 + vSeed * 6.28) * 0.055
                    + sin(ang * 3.0 - uTime * 3.9 + vSeed * 11.3) * 0.032) * vFlat * big;
          float r = length(q) + wob;
          if (r > 1.0) discard;
          float aa = max(0.06, 2.2 / max(vPx, 2.0));
          float mask = 1.0 - smoothstep(1.0 - aa, 1.0, r);
          float microRim = smoothstep(0.15, 0.9, r);
          float microSpec = smoothstep(0.55, 0.0, length(q - vec2(-0.22, -0.25)));
          vec3 microCol = uColor * (0.85 + 0.45 * microRim) + vec3(0.45, 0.52, 0.56) * microSpec;
          float microA = (0.38 + 0.48 * microRim + 0.45 * microSpec) * mask;
          float fres = pow(clamp(r, 0.0, 1.0), 2.8);
          float outerRim = smoothstep(0.58, 0.93, r) * mask;
          float innerDark = smoothstep(0.18, 0.68, r) * (1.0 - smoothstep(0.72, 0.94, r));
          vec2 topC = (q - vec2(-0.14, -0.44)) * vec2(0.85, 2.2);
          float topHl = smoothstep(0.48, 0.05, length(topC)) * smoothstep(0.96, 0.55, r);
          float pinHl = smoothstep(0.24, 0.02, length(q - vec2(-0.28, -0.34)));
          vec2 botC = (q - vec2(0.08, 0.54)) * vec2(0.75, 2.6);
          float botHl = smoothstep(0.52, 0.08, length(botC)) * smoothstep(0.98, 0.68, r);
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
      const vt = r < 0.0025 ? 0.085 + r * 36
        : r < 0.0085 ? 0.175 + (r - 0.0025) * 20
        : Math.min(0.44, 0.295 + (r - 0.0085) * 9.5);
      this.age[i] += dt;
      const a = this.age[i];
      this.vel[i3] *= dragH;
      this.vel[i3 + 2] *= dragH;
      this.vel[i3 + 1] += (vt - this.vel[i3 + 1]) * dragV;
      const wf = this.wobFreq[i], ph = this.wobPhase[i];
      const wobK = smoothstep(0.0014, 0.006, r);
      const wobAmp = wobK * (0.045 + r * 7.2);
      const wx = Math.sin(a * wf + ph) * wobAmp + Math.sin(a * wf * 0.43 + ph * 2.1) * wobAmp * 0.35;
      const wz = Math.cos(a * wf * 0.82 + ph * 1.3) * wobAmp + Math.cos(a * wf * 0.37 - ph) * wobAmp * 0.35;
      const baseFlat = smoothstep(0.0032, 0.015, r);
      this.flat[i] = clamp(baseFlat * (0.82 + 0.24 * Math.sin(a * wf * 1.35 + ph)), 0, 1);

      this.pos[i3] += (this.vel[i3] + current.x + wx) * dt;
      this.pos[i3 + 1] += this.vel[i3 + 1] * dt;
      this.pos[i3 + 2] += (this.vel[i3 + 2] + current.z + wz) * dt;
      this.size[i] = r;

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
    this.recent = [];
    const g = new THREE.BufferGeometry();
    this.posAttr = new THREE.BufferAttribute(this.pos, 3).setUsage(THREE.DynamicDrawUsage);
    this.sizeAttr = new THREE.BufferAttribute(this.size, 1).setUsage(THREE.DynamicDrawUsage);
    this.alphaAttr = new THREE.BufferAttribute(this.alpha, 1).setUsage(THREE.DynamicDrawUsage);
    g.setAttribute('position', this.posAttr); g.setAttribute('size', this.sizeAttr); g.setAttribute('alpha', this.alphaAttr);
    // uAmb: ortam ışığı çarpanı (gündüz 1, gece ~0) · uTorch/uCamDir: fener konisi (kar parçacıklarıyla aynı koni)
    this.uniforms = {
      uPx: { value: 600 }, uColor: { value: new THREE.Color(0.25, 0.25, 0.2) },
      uAmb: { value: 1 }, uTorch: { value: 0 }, uCamDir: { value: new THREE.Vector3(0, 0, -1) },
    };
    const m = new THREE.ShaderMaterial({
      uniforms: this.uniforms, transparent: true, depthWrite: false,
      vertexShader: /* glsl */`
        attribute float size; attribute float alpha; uniform float uPx; uniform float uTorch; uniform vec3 uCamDir;
        varying float vA; varying float vT;
        void main(){ vec4 mv = modelViewMatrix * vec4(position, 1.0); gl_Position = projectionMatrix * mv;
          float d = max(-mv.z, 0.1); gl_PointSize = clamp(size * uPx / d, 0.0, 400.0); vA = alpha * smoothstep(25.0, 5.0, d);
          vec3 rel = (modelMatrix * vec4(position, 1.0)).xyz - cameraPosition;
          float c = dot(normalize(rel), uCamDir);
          vT = uTorch * smoothstep(0.88, 0.97, c) * smoothstep(14.0, 1.5, length(rel)); }`,
      fragmentShader: /* glsl */`
        uniform vec3 uColor; uniform float uAmb; varying float vA; varying float vT;
        void main(){ float r = length(gl_PointCoord - 0.5) * 2.0; float a = smoothstep(1.0, 0.0, r); a *= a * vA;
          vec3 col = uColor * uAmb + vec3(0.62, 0.6, 0.54) * vT;
          gl_FragColor = vec4(col, a * clamp(uAmb + vT * 1.4, 0.18, 1.0)); }`,
    });
    this.points = new THREE.Points(g, m);
    this.points.frustumCulled = false;
    this.points.renderOrder = 4;
    scene.add(this.points);
    this.density = 0;
  }

  /** Son ~age sn içinde (x, z) çevresinde r m içinde tortu kalktı mı (dip canlılarının ürkmesi için) */
  near(x, z, r, age = 6) {
    const now = performance.now() / 1000;
    for (const e of this.recent) if (now - e.t < age && Math.hypot(e.x - x, e.z - z) < r) return true;
    return false;
  }

  emit(x, y, z, strength) {
    const now = performance.now() / 1000;
    const last = this.recent[this.recent.length - 1];
    if (!last || now - last.t > 0.25 || Math.hypot(last.x - x, last.z - z) > 0.8) {
      this.recent.push({ x, z, t: now });
      if (this.recent.length > 24) this.recent.shift();
    }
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
