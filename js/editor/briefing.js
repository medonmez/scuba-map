// Çift bakışlı otomatik dalış brifingi turu: Su altı gözü (Doğal) ↔ Üstten takip (Derinlik).
// Oynat/duraklat, durak atla, 1×/2× hız, tıklanabilir durak çubuğu ve geçici etrafa bakma.
import * as THREE from 'three';
import * as M from '../maps/core.js';
import { viewPoint } from '../device.js';
import { $, esc, clamp, ICON, ico } from './constants.js';
import { buildBriefingTrack, sampleBriefingPose, briefingSpeedFactor } from './briefing-math.js';

const BASE_SPEED = 5.5; // m/sn (1×)

function shortestAngle(a, b) {
  let d = (b - a) % (Math.PI * 2);
  if (d > Math.PI) d -= Math.PI * 2;
  if (d < -Math.PI) d += Math.PI * 2;
  return d;
}

export function createBriefingTour(ctx) {
  const { camera, canvas } = ctx;
  let active = false;
  let track = null;
  let dist = 0;
  let playing = true;
  let speed = 1;
  let mode = 'underwater'; // 'underwater' | 'overview'
  let saved = null;
  let lastStop = -1;
  let uiStamp = 0;

  // Kamera yumuşatma & kullanıcının geçici etrafa bakması
  let curYaw = 0, curPitch = -0.1;
  let lookOffYaw = 0, lookOffPitch = 0;
  let lookDrag = null;
  let snapNext = true;
  const targetPos = new THREE.Vector3();
  const focusPos = new THREE.Vector3();
  const desiredPos = new THREE.Vector3();

  function getEl() { return $('#edBrief', ctx.getRoot()); }

  function renderShell() {
    const el = getEl();
    if (!el || !track) return;
    const stopsHtml = track.stops.map((st, i) =>
      `<button class="ed-br-dot${i === 0 ? ' on' : ''}" data-br-stop="${i}" title="${st.isReturn ? '↩' : st.num}. ${esc(st.note)} (${st.depth.toFixed(1)} m)"><span>${st.isReturn ? '↩' : st.num}</span></button>`
    ).join('');
    el.innerHTML = `
      <div class="ed-br-head">
        <span class="ed-br-badge" id="edBrBadge">1 / ${track.stops.length}</span>
        <div class="ed-br-title">
          <b id="edBrNote"></b>
          <small id="edBrSub"></small>
        </div>
        <div class="ed-br-metrics">
          <span class="ed-br-m" title="Zemin derinliği"><small>Derinlik</small><b id="edBrDepth">—</b></span>
          <span class="ed-br-m" title="Sonraki ayak pusula ve kalan mesafe"><small>Sonraki ayak</small><b id="edBrLeg">—</b></span>
        </div>
      </div>
      <div class="ed-br-track">
        <div class="ed-br-bar"><i id="edBrFill"></i></div>
        <div class="ed-br-stops" id="edBrStops">${stopsHtml}</div>
      </div>
      <div class="ed-br-ctrls">
        <div class="ed-br-grp">
          <button class="ed-ico" data-br="prev" title="Önceki durak (←)" aria-label="Önceki durak">${ico(ICON.back)}</button>
          <button class="ed-go ed-br-play" data-br="play" id="edBrPlay" title="Oynat / Duraklat (Boşluk)"></button>
          <button class="ed-ico" data-br="next" title="Sonraki durak (→)" aria-label="Sonraki durak">${ico(ICON.arrow)}</button>
          <button class="ed-btn" data-br="speed" id="edBrSpeed" title="Tur hızı">1×</button>
        </div>
        <div class="ed-br-grp">
          <div class="ed-seg ed-br-mode" role="group" aria-label="Brifing bakışı">
            <button data-br="mode-underwater" class="on" title="Dalgıç gözüyle su altı bakışı">Su altı</button>
            <button data-br="mode-overview" title="Derinlik haritasında üstten takip">Üstten</button>
          </div>
          <button class="ed-btn" data-br="card" title="Tek sayfa brifing kartı (PNG / PDF)">${ico(ICON.briefCard)}<span>Kart</span></button>
          <button class="ed-btn" data-br="exit" title="Brifing turundan çık (Esc)">${ico(ICON.close)}<span>Çık</span></button>
        </div>
      </div>`;
    updateControlsUi();
  }

  function updateControlsUi() {
    const el = getEl();
    if (!el) return;
    const playBtn = $('#edBrPlay', el);
    if (playBtn) {
      playBtn.innerHTML = playing
        ? `${ico(ICON.pause)}<span>Duraklat</span>`
        : `${ico(ICON.play)}<span>${dist >= (track?.totalDist || 0) - 0.5 ? 'Baştan' : 'Oynat'}</span>`;
    }
    const spBtn = $('#edBrSpeed', el);
    if (spBtn) spBtn.textContent = `${speed}×`;
    el.querySelector('[data-br="mode-underwater"]')?.classList.toggle('on', mode === 'underwater');
    el.querySelector('[data-br="mode-overview"]')?.classList.toggle('on', mode === 'overview');
  }

  function updatePoseUi(pose, force = false) {
    const el = getEl();
    if (!el || !track) return;
    const fill = $('#edBrFill', el);
    if (fill) fill.style.width = `${(pose.progress * 100).toFixed(2)}%`;

    const now = performance.now();
    if (!force && pose.activeStop === lastStop && now - uiStamp < 120) return;
    uiStamp = now;

    const st = pose.stop;
    $('#edBrBadge', el).textContent = `${pose.activeStop + 1} / ${track.stops.length}`;
    $('#edBrNote', el).textContent = st.note;
    $('#edBrSub', el).textContent = `${Math.round(pose.s)} / ${Math.round(track.totalDist)} m · ~${track.estMinutes} dk`;
    $('#edBrDepth', el).textContent = `${pose.depth.toFixed(1)} m`;
    const leg = pose.leg;
    $('#edBrLeg', el).textContent = pose.s >= track.totalDist - 0.5
      ? 'Rota sonu'
      : `${String(Math.round(leg.brg)).padStart(3, '0')}° ${M.compassName(leg.brg)} · ${Math.max(0, Math.round(leg.remaining))} m`;

    if (pose.activeStop !== lastStop) {
      lastStop = pose.activeStop;
      el.querySelectorAll('.ed-br-dot').forEach((b, i) => {
        b.classList.toggle('on', i === pose.activeStop);
        b.classList.toggle('done', i < pose.activeStop);
      });
    }
  }

  function applyMode(newMode) {
    mode = newMode;
    lookOffYaw = 0; lookOffPitch = 0;
    snapNext = true;
    ctx.setView(mode === 'underwater' ? 'natural' : 'depth');
    ctx.applyView();
    camera.rotation.order = mode === 'underwater' ? 'YXZ' : 'XYZ';
    updateControlsUi();
  }

  function jumpStop(idx) {
    if (!track) return;
    const i = clamp(idx, 0, track.stops.length - 1);
    dist = track.stops[i].cumDist;
    lookOffYaw = 0; lookOffPitch = 0;
    snapNext = true;
    const pose = sampleBriefingPose(track, dist, ctx.getMap());
    updatePoseUi(pose, true);
    updateControlsUi();
  }

  function stepStop(dir) {
    if (!track) return;
    // Geri basınca mevcut durağın >3 m ilerisindeysek önce kendi durağının başına dön
    const curPose = sampleBriefingPose(track, dist, ctx.getMap());
    if (dir < 0 && dist - track.stops[curPose.activeStop].cumDist > 3) {
      return jumpStop(curPose.activeStop);
    }
    jumpStop(curPose.activeStop + dir);
  }

  function togglePlay() {
    if (!track) return;
    if (!playing && dist >= track.totalDist - 0.5) {
      dist = 0;
      snapNext = true;
    }
    playing = !playing;
    updateControlsUi();
  }

  function onPointerDown(e) {
    if (!active) return;
    if (e.pointerType === 'touch' || e.button === 2 || e.button === 0) {
      lookDrag = { id: e.pointerId, ...viewPoint(e) };
      try { canvas.setPointerCapture(e.pointerId); } catch { /* yapay olay */ }
      e.stopImmediatePropagation();
      e.preventDefault();
    }
  }
  function onPointerMove(e) {
    if (!active || !lookDrag || e.pointerId !== lookDrag.id) return;
    const { x, y } = viewPoint(e), dx = x - lookDrag.x, dy = y - lookDrag.y;
    lookDrag.x = x; lookDrag.y = y;
    lookOffYaw = clamp(lookOffYaw - dx * 0.005, -2.2, 2.2);
    lookOffPitch = clamp(lookOffPitch - dy * 0.004, -0.7, 0.7);
    e.stopImmediatePropagation();
  }
  function onPointerUp(e) {
    if (!active || !lookDrag || e.pointerId !== lookDrag.id) return;
    lookDrag = null;
    e.stopImmediatePropagation();
  }

  function onPanelClick(e) {
    const stopBtn = e.target.closest('[data-br-stop]');
    if (stopBtn) { e.stopPropagation(); jumpStop(+stopBtn.dataset.brStop); return; }
    const actBtn = e.target.closest('[data-br]');
    if (!actBtn) return;
    e.stopPropagation();
    const a = actBtn.dataset.br;
    if (a === 'play') togglePlay();
    else if (a === 'prev') stepStop(-1);
    else if (a === 'next') stepStop(1);
    else if (a === 'speed') { speed = speed === 1 ? 2 : 1; updateControlsUi(); }
    else if (a === 'mode-underwater') applyMode('underwater');
    else if (a === 'mode-overview') applyMode('overview');
    else if (a === 'card') { playing = false; updateControlsUi(); ctx.openBriefingCard(); }
    else if (a === 'exit') stop();
  }

  function bindDom() {
    const el = getEl();
    if (el && !el.dataset.bound) {
      el.dataset.bound = '1';
      el.addEventListener('click', onPanelClick);
    }
  }

  function start(initialMode = 'underwater') {
    const map = ctx.getMap();
    if (!map) return false;
    const t = buildBriefingTrack(map);
    if (!t) {
      ctx.toast('Bu haritada dalış rotası yok — Dalış rotası (J) ile nokta ekle ya da Brifing Kartı çıkar', 'bad');
      return false;
    }
    if (active) stop();
    ctx.exitModesBeforeBriefing();
    track = t;
    dist = 0;
    playing = true;
    speed = 1;
    lastStop = -1;
    lookOffYaw = 0; lookOffPitch = 0; lookDrag = null;
    snapNext = true;

    const controls = ctx.getControls();
    saved = {
      pos: camera.position.clone(),
      target: controls ? controls.target.clone() : new THREE.Vector3(),
      view: ctx.getView(),
      mini: ctx.brush.mini,
      routeLayer: ctx.layers.route,
    };

    active = true;
    if (!ctx.layers.route) { ctx.layers.route = true; ctx.applyLayers(); }
    ctx.brush.mini = true;
    ctx.setControlsEnabled(false);

    const root = ctx.getRoot();
    bindDom();
    root.classList.add('ed-briefing');
    getEl()?.classList.remove('hidden');
    renderShell();
    applyMode(initialMode);
    ctx.updateNavUi();
    ctx.miniDirty(true);

    canvas.addEventListener('pointerdown', onPointerDown, true);
    canvas.addEventListener('pointermove', onPointerMove, true);
    canvas.addEventListener('pointerup', onPointerUp, true);
    canvas.addEventListener('pointercancel', onPointerUp, true);

    const pose = sampleBriefingPose(track, 0, map);
    updatePoseUi(pose, true);
    ctx.toast(`Brifing turu · ${track.stops.length} durak · ${Math.round(track.totalDist)} m`);
    return true;
  }

  function stop() {
    if (!active) return;
    active = false;
    lookDrag = null;
    canvas.removeEventListener('pointerdown', onPointerDown, true);
    canvas.removeEventListener('pointermove', onPointerMove, true);
    canvas.removeEventListener('pointerup', onPointerUp, true);
    canvas.removeEventListener('pointercancel', onPointerUp, true);

    const root = ctx.getRoot();
    root?.classList.remove('ed-briefing');
    getEl()?.classList.add('hidden');

    if (saved) {
      const controls = ctx.getControls();
      camera.rotation.order = 'XYZ';
      camera.position.copy(saved.pos);
      if (controls) { controls.target.copy(saved.target); controls.enabled = true; controls.update(); }
      ctx.brush.mini = saved.mini;
      ctx.layers.route = saved.routeLayer;
      ctx.applyLayers();
      ctx.setView(saved.view);
      ctx.applyView();
      saved = null;
    }
    track = null;
    ctx.updateNavUi();
  }

  function update(dt) {
    if (!active || !track) return false;
    const map = ctx.getMap(), world = ctx.getWorld();
    if (!map || !world) { stop(); return false; }

    if (playing) {
      const factor = briefingSpeedFactor(track, dist);
      dist += BASE_SPEED * speed * factor * Math.min(dt, 0.08);
      if (dist >= track.totalDist) {
        dist = track.totalDist;
        playing = false;
        updateControlsUi();
      }
    }

    // Kullanıcı bakmayı bıraktıysa ofseti yumuşakça sıfırla
    if (!lookDrag && (Math.abs(lookOffYaw) > 0.001 || Math.abs(lookOffPitch) > 0.001)) {
      const k = Math.exp(-dt * 2.4);
      lookOffYaw *= k;
      lookOffPitch *= k;
    }

    const pose = sampleBriefingPose(track, dist, map);
    const groundY = world.surfaceAt(pose.x, pose.z);
    const safeEyeY = groundY > -1.1 ? Math.min(-0.45, groundY + 0.65) : Math.min(-0.8, groundY + 2.2);

    if (mode === 'underwater') {
      desiredPos.set(pose.x, safeEyeY, pose.z);
      const wantYaw = pose.yaw + lookOffYaw;
      const wantPitch = clamp(pose.pitch + lookOffPitch, -1.25, 1.1);
      if (snapNext) {
        camera.position.copy(desiredPos);
        curYaw = wantYaw;
        curPitch = wantPitch;
        snapNext = false;
      } else {
        const a = 1 - Math.exp(-dt * 6.5);
        camera.position.lerp(desiredPos, a);
        curYaw += shortestAngle(curYaw, wantYaw) * (1 - Math.exp(-dt * 5.0));
        curPitch += (wantPitch - curPitch) * (1 - Math.exp(-dt * 5.0));
      }
      // Zeminin altına hiç girmesin
      const cg = world.surfaceAt(camera.position.x, camera.position.z);
      if (camera.position.y < cg + 0.55) camera.position.y = cg + 0.55;
      if (camera.position.y > -0.45) camera.position.y = -0.45;
      camera.rotation.order = 'YXZ';
      camera.rotation.set(curPitch, curYaw, 0);
      focusPos.set(pose.x, groundY, pose.z);
    } else {
      // Üstten takip: kuzey yukarı, hafif eğimli kuş bakışı
      const span = clamp(map.size * 0.28, 34, 68);
      const rot = lookOffYaw;
      desiredPos.set(pose.x + Math.sin(rot) * span * 0.62, Math.max(12, groundY + span * 0.95), pose.z + Math.cos(rot) * span * 0.62);
      targetPos.set(pose.x, groundY, pose.z);
      if (snapNext) {
        camera.position.copy(desiredPos);
        focusPos.copy(targetPos);
        snapNext = false;
      } else {
        const a = 1 - Math.exp(-dt * 5.0);
        camera.position.lerp(desiredPos, a);
        focusPos.lerp(targetPos, a);
      }
      camera.rotation.order = 'XYZ';
      camera.lookAt(focusPos);
    }

    updatePoseUi(pose);
    return true;
  }

  function handleKey(e) {
    if (!active) return false;
    if (e.code === 'Escape') { e.preventDefault(); stop(); return true; }
    if (e.code === 'Space') { e.preventDefault(); togglePlay(); return true; }
    if (e.code === 'ArrowRight') { e.preventDefault(); stepStop(1); return true; }
    if (e.code === 'ArrowLeft') { e.preventDefault(); stepStop(-1); return true; }
    if (e.code === 'KeyV' || e.code === 'Tab') { e.preventDefault(); applyMode(mode === 'underwater' ? 'overview' : 'underwater'); return true; }
    return false;
  }

  return {
    start,
    stop,
    update,
    handleKey,
    get active() { return active; },
    get mode() { return mode; },
    get isUnderwater() { return active && mode === 'underwater'; },
    get focus() { return focusPos; },
  };
}
