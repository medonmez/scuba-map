// Dalış brifingi saf matematiği: rota izi, kümülatif mesafe, kesit profili ve kamera pozu.
// DOM / Three.js bağımsızdır; hem Brifing Turu hem Brifing Kartı hem testler kullanır.
import * as M from '../maps/core.js';

const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const lerp = (a, b, t) => a + (b - a) * t;

/**
 * Haritanın rotasından brifing izi üretir.
 * Rota yoksa ya da 2'den az noktalıysa null döner.
 */
export function buildBriefingTrack(map) {
  const R = map?.route;
  if (!R?.pts || R.pts.length < 2) return null;
  const legs = M.routeLegs(map, R);
  if (!legs.length) return null;

  const stops = [];
  const segments = [];
  let cum = 0;

  const stopLabel = (p, idx, isReturn) => {
    if (isReturn) return p.n ? `${p.n} (dönüş)` : 'Başlangıca dönüş';
    if (p.n) return p.n;
    return idx === 0 ? (map.entry ? 'Kıyı girişi' : map.drop ? 'Bırakma noktası' : 'Tekne') : `${idx + 1}. nokta`;
  };

  const first = legs[0].a;
  stops.push({
    idx: 0,
    num: 1,
    isReturn: false,
    x: first.x,
    z: first.z,
    depth: M.routeDepth(map, first),
    note: stopLabel(first, 0, false),
    cumDist: 0,
  });

  for (let k = 0; k < legs.length; k++) {
    const leg = legs[k];
    const s0 = cum;
    const s1 = cum + leg.dist;
    cum = s1;
    const isReturn = !!R.loop && k === legs.length - 1;
    const toIdx = k + 1;
    stops.push({
      idx: toIdx,
      num: isReturn ? 1 : toIdx + 1,
      isReturn,
      x: leg.b.x,
      z: leg.b.z,
      depth: M.routeDepth(map, leg.b),
      note: stopLabel(leg.b, toIdx, isReturn),
      cumDist: s1,
    });
    segments.push({
      i: leg.i,
      a: leg.a,
      b: leg.b,
      s0,
      s1,
      dist: leg.dist,
      brg: leg.brg,
      d0: leg.d0,
      d1: leg.d1,
      fromStop: k,
      toStop: toIdx,
      isReturn,
    });
  }

  const totalDist = cum;
  const estMinutes = Math.max(1, Math.round(totalDist / 12));

  // Rota boyunca kesintisiz derinlik profili (~180 nokta)
  const profile = [];
  const sampleCount = clamp(Math.round(totalDist / 1.5), 48, 240);
  const SH = M.surfaceSampler(map);   // kaya tepeleri dahil
  for (let k = 0; k <= sampleCount; k++) {
    const s = (k / sampleCount) * totalDist;
    const pos = pointAtDist(segments, s);
    profile.push({ s, x: pos.x, z: pos.z, depth: Math.max(0, -SH(pos.x, pos.z)) });
  }

  let maxDepth = 0;
  for (const p of profile) if (p.depth > maxDepth) maxDepth = p.depth;
  // Çizilecek kesit yumuşatılır (kaya tepeleri tırtık yapmasın); en derin nokta ham kesitten
  const smoothed = M.smoothProfile(profile, 5);

  return {
    legs,
    stops,
    segments,
    totalDist,
    estMinutes,
    maxDepth,
    loop: !!R.loop,
    profile: smoothed,
  };
}

function segmentAt(segments, s) {
  for (let k = 0; k < segments.length; k++) {
    if (s <= segments[k].s1 || k === segments.length - 1) return segments[k];
  }
  return segments[0];
}

export function pointAtDist(segments, dist) {
  const seg = segmentAt(segments, Math.max(0, dist));
  const t = seg.dist > 1e-4 ? clamp((dist - seg.s0) / seg.dist, 0, 1) : 0;
  return {
    x: lerp(seg.a.x, seg.b.x, t),
    z: lerp(seg.a.z, seg.b.z, t),
    seg,
    t,
  };
}

/**
 * Verilen kümülatif mesafede kamera konumunu, bakış açılarını, aktif durağı ve ayak bilgisini döndürür.
 */
export function sampleBriefingPose(track, dist, map) {
  const s = clamp(dist, 0, track.totalDist);
  const cur = pointAtDist(track.segments, s);
  const lookAhead = Math.min(track.totalDist, s + 9);
  let target = pointAtDist(track.segments, lookAhead);
  if (Math.hypot(target.x - cur.x, target.z - cur.z) < 0.25) {
    // Rotanın en sonunda bir önceki yönü koru
    const prev = pointAtDist(track.segments, Math.max(0, s - 3));
    target = { x: cur.x + (cur.x - prev.x) * 3, z: cur.z + (cur.z - prev.z) * 3 };
  }

  const dx = target.x - cur.x;
  const dz = target.z - cur.z;
  const horiz = Math.hypot(dx, dz);
  const yaw = horiz > 1e-4 ? Math.atan2(-dx, -dz) : 0;

  const ground = M.surfaceHeight(map, cur.x, cur.z);   // kayanın içinden geçmesin
  const depth = Math.max(0, -ground);
  // Su altı gözü: zeminin ~2.2 m üstünde, yüzeyin en az 0.7 m altında (sığda zemine çarpmaz)
  const eyeY = ground > -1.1 ? Math.min(-0.45, ground + 0.65) : Math.min(-0.8, ground + 2.2);
  const lookGround = M.surfaceHeight(map, target.x, target.z);
  const lookY = lookGround > -1.1 ? Math.min(-0.5, lookGround + 0.5) : Math.min(-0.9, lookGround + 1.4);
  const pitch = clamp(Math.atan2(lookY - eyeY, Math.max(3, horiz)), -0.58, 0.32);

  // Aktif durak: bir durağa 4 m'den yakınsa o durak; değilse mevcut ayağın başlangıcı
  let activeStop = cur.seg.fromStop;
  let nearestD = Infinity;
  for (let k = 0; k < track.stops.length; k++) {
    const d = Math.abs(track.stops[k].cumDist - s);
    if (d < nearestD) { nearestD = d; if (d <= 4.5) activeStop = k; }
  }

  const seg = cur.seg;
  return {
    s,
    progress: track.totalDist > 0 ? s / track.totalDist : 0,
    x: cur.x,
    z: cur.z,
    ground,
    depth,
    eyeY,
    yaw,
    pitch,
    activeStop,
    stop: track.stops[activeStop],
    leg: {
      i: seg.i,
      brg: seg.brg,
      dist: seg.dist,
      remaining: Math.max(0, seg.s1 - s),
      toNote: track.stops[seg.toStop].note,
      toDepth: track.stops[seg.toStop].depth,
      isReturn: seg.isReturn,
    },
  };
}

/** Duraklara yaklaşırken kamerayı yumuşakça yavaşlatır (0.45..1.0) */
export function briefingSpeedFactor(track, dist) {
  let minD = Infinity;
  for (const st of track.stops) {
    const d = Math.abs(st.cumDist - dist);
    if (d < minD) minD = d;
  }
  if (minD >= 6) return 1;
  const u = minD / 6;
  return 0.45 + 0.55 * (u * u * (3 - 2 * u));
}
