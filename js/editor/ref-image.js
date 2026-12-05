// Referans görüntü katmanı: uydu görüntüsü / deniz haritası bindirme, dönüştürme ve kalıcı depolama (IndexedDB).
import * as THREE from 'three';
import { storage } from '../storage.js';
import { refMaterial } from './constants.js';

export function createRefImage(ctx) {
  const ref = { data: null, name: '', aspect: 1, opacity: 0.6, size: 200, x: 0, z: 0, rot: 0, on: true };
  const refMat = refMaterial();
  let refMesh = null;

  function detach() {
    refMesh?.removeFromParent();
    refMesh = null;
  }

  function update() {
    const u = refMat.uniforms;
    u.uOp.value = ref.opacity;
    u.uC.value.set(ref.x, ref.z);
    u.uS.value.set(ref.size, ref.size * ref.aspect);
    u.uR.value = ref.rot * Math.PI / 180;
    if (refMesh) refMesh.visible = ref.on;
  }

  function attach() {
    detach();
    const world = ctx.getWorld();
    if (!ref.data || !world) return;
    refMesh = new THREE.Mesh(world.edit.terrain.geometry, refMat);
    refMesh.renderOrder = 5;
    refMesh.frustumCulled = false;
    world.edit.terrain.add(refMesh);
    update();
  }

  function setTexture(img) {
    refMat.uniforms.uTex.value?.dispose();
    const tex = new THREE.Texture(img);
    tex.colorSpace = THREE.SRGBColorSpace;
    tex.anisotropy = 4;
    tex.needsUpdate = true;
    refMat.uniforms.uTex.value = tex;
  }

  function setImage(dataUrl, name, keep = null) {
    return new Promise((res, rej) => {
      const img = new Image();
      img.onload = () => {
        setTexture(img);
        ref.data = dataUrl;
        ref.name = name;
        ref.aspect = img.naturalHeight / img.naturalWidth;
        const map = ctx.getMap();
        Object.assign(ref, keep || { opacity: 0.6, size: map ? map.size : 200, x: 0, z: 0, rot: 0, on: true });
        attach();
        res();
      };
      img.onerror = () => rej(new Error('Görüntü okunamadı'));
      img.src = dataUrl;
    });
  }

  async function loadFile(f) {
    try {
      const bmp = await createImageBitmap(f);
      const s = Math.min(1, 2048 / Math.max(bmp.width, bmp.height));
      const cv = document.createElement('canvas');
      cv.width = Math.round(bmp.width * s);
      cv.height = Math.round(bmp.height * s);
      cv.getContext('2d').drawImage(bmp, 0, 0, cv.width, cv.height);
      await setImage(cv.toDataURL('image/jpeg', 0.86), f.name);
      await persist(true);
      ctx.setToolOnly('ref');
      ctx.savePrefs();
      ctx.renderPanel();
      ctx.toast('Referans görüntü yüklendi — üstten görünüme geçmek için T');
    } catch (err) {
      ctx.toast('Görüntü okunamadı: ' + err.message, 'bad');
    }
  }

  async function persist(withImage) {
    const map = ctx.getMap();
    if (!map) return;
    const id = map.id;
    try {
      if (!ref.data) { await storage.deleteRef(id); return; }
      const prev = withImage ? null : await storage.getRef(id);
      const { data, ...rest } = ref;
      await storage.putRef(id, { ...rest, data: withImage || !prev ? data : prev.data });
    } catch {
      if (withImage) ctx.toast('Görüntü bu oturumda kalacak (tarayıcı belleği yetersiz)');
    }
  }

  function clear() {
    ref.data = null;
    ref.name = '';
    detach();
    refMat.uniforms.uTex.value?.dispose();
    refMat.uniforms.uTex.value = null;
  }

  async function restore() {
    clear();
    const id = ctx.getMap()?.id;
    if (!id) return;
    try {
      const s = await storage.getRef(id);
      if (s?.data && ctx.getMap()?.id === id) {
        const { data, name, id: _id, ...keep } = s;
        await setImage(data, name, keep);
      }
    } catch { /* yok say */ }
    if (ctx.getTool() === 'ref') ctx.renderPanel();
  }

  return { ref, attach, detach, update, setImage, loadFile, persist, clear, restore };
}
