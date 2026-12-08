// İki sayfalık dalış brifingi kartı (1920×1080, A4 yatay uyumlu, tamamen çevrimdışı Canvas 2D):
// Sayfa 1: Harita, derinlik kesiti ve rota tablosu · Sayfa 2: Gerçek fotoğraflarla görülebilecek canlılar.
// PNG indir, mobil Web Share API ile paylaş ve @media print ile CSP-uyumlu 2 sayfalık Yazdır/PDF çıktısı üretir.
import * as M from '../maps/core.js';
import { APP_NAME } from '../brand.js';
import { viewPoint } from '../device.js';
import { esc, compass, ICON, ico, LOGO_PATHS } from './constants.js';
import { buildBriefingTrack } from './briefing-math.js';
import { expectedSpecies, ECOSYSTEMS, resolveEcosystem } from '../render/species.js';
import { SPECIES_PHOTOS } from '../ui/species-photos.js';

const THEMES = {
  light: {
    bg: '#f4f7fa',
    card: '#ffffff',
    cardAlt: '#eef3f7',
    border: '#cdd9e3',
    text: '#0e2230',
    muted: '#4d6577',
    accent: '#0b7ea8',
    accentSoft: 'rgba(11,126,168,0.12)',
    route: '#e37010',
    safety: 'rgba(38,168,110,0.13)',
    seaTop: 'rgba(20,145,185,0.22)',
    seaBot: 'rgba(12,62,115,0.34)',
    seabed: '#c9b892',
    seabedLine: '#9e7c2e',
    grid: 'rgba(14,34,48,0.09)',
    zebra: '#f7fafc',
  },
  dark: {
    bg: '#0c151d',
    card: '#12202c',
    cardAlt: '#172938',
    border: '#243c4f',
    text: '#eef5f9',
    muted: '#8ea8b8',
    accent: '#5fe0f0',
    accentSoft: 'rgba(95,224,240,0.12)',
    route: '#ff9d3d',
    safety: 'rgba(102,232,168,0.11)',
    seaTop: 'rgba(95,224,240,0.22)',
    seaBot: 'rgba(18,58,112,0.42)',
    seabed: '#7c7054',
    seabedLine: '#ffd34d',
    grid: 'rgba(255,255,255,0.08)',
    zebra: 'rgba(255,255,255,0.03)',
  },
};

function drawAppLogo(g, x, y, size, T) {
  const s = size / 24;
  g.save();
  g.translate(x, y);
  g.scale(s, s);
  g.lineCap = 'round';
  g.lineJoin = 'round';
  g.lineWidth = 1.7;
  g.strokeStyle = T.muted;
  g.globalAlpha = 0.52;
  g.stroke(new Path2D(LOGO_PATHS[0]));
  g.globalAlpha = 0.85;
  g.stroke(new Path2D(LOGO_PATHS[1]));
  g.globalAlpha = 1;
  g.strokeStyle = T.accent;
  g.lineWidth = 1.85;
  g.stroke(new Path2D(LOGO_PATHS[2]));
  g.restore();
}

function roundRect(g, x, y, w, h, r) {
  g.beginPath();
  g.moveTo(x + r, y);
  g.arcTo(x + w, y, x + w, y + h, r);
  g.arcTo(x + w, y + h, x, y + h, r);
  g.arcTo(x, y + h, x, y, r);
  g.arcTo(x, y, x + w, y, r);
  g.closePath();
}

function wrapText(g, text, maxW, maxLines = 2) {
  const words = String(text || '').trim().split(/\s+/).filter(Boolean);
  if (!words.length) return [];
  const lines = [];
  let line = '', overflow = false;
  for (let i = 0; i < words.length; i++) {
    const w = words[i];
    const test = line ? `${line} ${w}` : w;
    if (g.measureText(test).width <= maxW) {
      line = test;
    } else if (lines.length < maxLines - 1) {
      if (line) lines.push(line);
      line = w;
    } else {
      overflow = true;
      break;
    }
  }
  if (line && lines.length < maxLines) lines.push(line);
  if (overflow && lines.length) {
    let last = lines[lines.length - 1].replace(/[.,;:–—\- ]+$/, '');
    while (last.length > 3 && g.measureText(`${last}…`).width > maxW) {
      const cut = last.replace(/\s+\S*$/, '');
      last = (cut && cut.length < last.length ? cut : last.slice(0, -1)).replace(/[.,;:–—\- ]+$/, '');
    }
    lines[lines.length - 1] = `${last}…`;
  }
  return lines;
}

function fitText(g, text, maxW) {
  let s = String(text || '');
  if (g.measureText(s).width <= maxW) return s;
  while (s.length > 2 && g.measureText(`${s}…`).width > maxW) s = s.slice(0, -1);
  return `${s}…`;
}

/**
 * Verilen harita için 1920×1080 tek sayfa brifing kartı Canvas'ı üretir.
 */
/** Kesitte s mesafesindeki derinlik (doğrusal ara değer) */
function depthAtS(prof, s) {
  if (!prof.length) return 0;
  let i = 1;
  while (i < prof.length - 1 && prof[i].s < s) i++;
  const a = prof[i - 1], b = prof[i], t = b.s > a.s ? Math.min(1, Math.max(0, (s - a.s) / (b.s - a.s))) : 0;
  return a.depth + (b.depth - a.depth) * t;
}

export function renderBriefingCard(map, { theme = 'light', totalPages = 1 } = {}) {
  const T = THEMES[theme] || THEMES.light;
  const W = 1920, H = 1080;
  const cv = document.createElement('canvas');
  cv.width = W; cv.height = H;
  const g = cv.getContext('2d');

  const st = M.stats(map);
  const track = buildBriefingTrack(map);
  const w = { ...M.WATER_DEFAULTS, ...(map.water || {}) };
  const pad = 44;

  // Arka plan
  g.fillStyle = T.bg;
  g.fillRect(0, 0, W, H);

  // ---------------- ÜST BAŞLIK BANDI ----------------
  const headH = 82;
  drawAppLogo(g, pad, pad + 8, 54, T);

  g.fillStyle = T.text;
  g.font = '700 38px "Barlow", "Inter", system-ui, sans-serif';
  g.textAlign = 'left'; g.textBaseline = 'alphabetic';
  g.fillText(fitText(g, map.name || map.id, 980), pad + 66, pad + 38);

  const startLabel = map.entry ? 'Kıyı girişi' : M.dropOf(map) ? 'Drop-off dalışı' : 'Tekne dalışı';
  const regionLabel = M.regionLabel(map.region);
  const sub = `${regionLabel}  ·  ${map.kind || 'Dalış noktası'}  ·  ${startLabel}  ·  ${map.size} × ${map.size} m`;
  g.fillStyle = T.muted;
  g.font = '500 19px "Inter", system-ui, sans-serif';
  g.fillText(sub, pad + 66, pad + 68);

  g.textAlign = 'right';
  g.fillStyle = T.accent;
  g.font = '700 18px "Barlow Condensed", "Inter", sans-serif';
  g.fillText(`${APP_NAME.toUpperCase()} · ${totalPages > 1 ? `SAYFA 1 / ${totalPages}` : 'DALIŞ BRİFİNGİ'}`, W - pad, pad + 32);
  g.fillStyle = T.muted;
  g.font = '500 16px "Inter", system-ui, sans-serif';
  g.fillText(new Date().toLocaleDateString('tr-TR', { dateStyle: 'long' }), W - pad, pad + 60);
  g.textAlign = 'left';

  // Ayırıcı çizgi
  g.strokeStyle = T.border; g.lineWidth = 1.5;
  g.beginPath(); g.moveTo(pad, pad + headH); g.lineTo(W - pad, pad + headH); g.stroke();

  // ---------------- SOL PANEL: HARİTA (888×888) ----------------
  const mapX = pad, mapY = pad + headH + 22, mapS = H - mapY - pad;
  const mapImg = M.previewRGBA(map, { size: 900, mode: 'depth', contourStep: 2, grid: 50, objects: true, route: true, boat: true });
  const off = document.createElement('canvas');
  off.width = mapImg.width; off.height = mapImg.height;
  off.getContext('2d').putImageData(new ImageData(mapImg.data, mapImg.width, mapImg.height), 0, 0);

  g.save();
  roundRect(g, mapX, mapY, mapS, mapS, 14);
  g.clip();
  g.drawImage(off, mapX, mapY, mapS, mapS);

  // Harita içi rota numara rozetleri
  const toPx = (x, z) => [mapX + (x / map.size + 0.5) * mapS, mapY + (z / map.size + 0.5) * mapS];
  if (map.route?.pts?.length) {
    g.textAlign = 'center'; g.textBaseline = 'middle';
    g.font = '700 15px "Barlow Condensed", "Inter", sans-serif';
    map.route.pts.forEach((p, idx) => {
      const [px, py] = toPx(p.x, p.z);
      g.fillStyle = '#111a22';
      g.beginPath(); g.arc(px, py, 13.5, 0, Math.PI * 2); g.fill();
      g.fillStyle = idx === 0 ? '#5fe0f0' : '#ff9d3d';
      g.beginPath(); g.arc(px, py, 11, 0, Math.PI * 2); g.fill();
      g.fillStyle = '#0b141c';
      g.fillText(String(idx + 1), px, py + 0.5);
    });
  }

  // Kuzey oku (sağ üst)
  g.save();
  g.translate(mapX + mapS - 44, mapY + 46);
  g.fillStyle = 'rgba(8,18,26,0.78)';
  roundRect(g, -26, -28, 52, 56, 10); g.fill();
  g.fillStyle = '#ffffff';
  g.beginPath(); g.moveTo(0, -18); g.lineTo(8, 2); g.lineTo(0, -2); g.lineTo(-8, 2); g.closePath(); g.fill();
  g.font = '700 15px "Barlow Condensed", sans-serif'; g.textAlign = 'center'; g.textBaseline = 'alphabetic';
  g.fillText('K', 0, 21);
  g.restore();

  // Ölçek çubuğu (sol alt)
  const scaleM = map.size >= 300 ? 50 : map.size >= 140 ? 25 : 20;
  const scalePx = (scaleM / map.size) * mapS;
  g.fillStyle = 'rgba(8,18,26,0.78)';
  roundRect(g, mapX + 16, mapY + mapS - 54, Math.max(108, scalePx + 28), 38, 8); g.fill();
  g.fillStyle = '#ffffff';
  g.fillRect(mapX + 30, mapY + mapS - 27, scalePx, 4);
  g.font = '700 14px "Barlow Condensed", sans-serif'; g.textAlign = 'left'; g.textBaseline = 'alphabetic';
  g.fillText(`${scaleM} m`, mapX + 30, mapY + mapS - 34);

  // Derinlik renk lejantı (sağ alt)
  const legW = 248, legH = 54, legX = mapX + mapS - legW - 16, legY = mapY + mapS - legH - 16;
  g.fillStyle = 'rgba(8,18,26,0.82)';
  roundRect(g, legX, legY, legW, legH, 8); g.fill();
  const grad = g.createLinearGradient(legX + 12, 0, legX + legW - 12, 0);
  grad.addColorStop(0, '#59d9cc');
  grad.addColorStop(0.32, '#1280bf');
  grad.addColorStop(0.68, '#083380');
  grad.addColorStop(1, '#030d2e');
  g.fillStyle = grad;
  roundRect(g, legX + 12, legY + 12, legW - 24, 11, 4); g.fill();
  g.fillStyle = '#d7e6ef'; g.font = '600 12px "Inter", sans-serif'; g.textAlign = 'left';
  g.fillText('0 m', legX + 12, legY + 41);
  g.textAlign = 'center'; g.fillText('15 m', legX + legW * 0.45, legY + 41);
  g.textAlign = 'right'; g.fillText('35+ m', legX + legW - 12, legY + 41);
  g.textAlign = 'left';
  g.restore();

  // Harita dış çerçevesi
  g.strokeStyle = T.border; g.lineWidth = 2;
  roundRect(g, mapX, mapY, mapS, mapS, 14); g.stroke();

  // ---------------- SAĞ PANEL ----------------
  const rx = mapX + mapS + 32;
  const rw = W - pad - rx;
  let ry = mapY;

  // 1) 6 ortam & özet kutusu (3×2)
  const curSpd = w.current?.speed || 0;
  const curHdg = w.current?.heading ?? 90;
  const startPt = map.entry || M.dropOf(map) || map.boat;
  const startDepth = -M.baseHeight(map, startPt.x, startPt.z);
  const cards = [
    ['DERİNLİK', `${Math.max(0, Math.round(st.minDepth))} – ${Math.round(st.maxDepth)} m`, `Ort. ${st.meanDepth.toFixed(1)} m`],
    ['ROTA', track ? `${Math.round(track.totalDist)} m` : 'Rota yok', track ? `~${track.estMinutes} dk · ${track.legs.length} ayak${track.loop ? ' (kapalı)' : ''}` : 'Serbest keşif'],
    ['GÖRÜŞ', `${Math.round(w.visibility)} m`, M.WATER_PRESETS[w.preset]?.label || 'Akdeniz'],
    ['SU SICAKLIĞI', `${w.temp}°C`, w.tempDeep && w.tempDeep !== w.temp ? `Dip ${w.tempDeep}°C (${w.thermocline} m)` : 'Termoklin yok'],
    ['AKINTI', curSpd > 0.03 ? `${curSpd.toFixed(2)} m/s` : 'Sakin', curSpd > 0.03 ? `${Math.round(curHdg)}° ${compass(curHdg)} yönüne` : `Dalga ${Number(w.waves ?? 0.8).toFixed(1)}`],
    ['BAŞLANGIÇ', startLabel, `${Math.max(0, startDepth).toFixed(1)} m su · ${st.objectTotal} nesne`],
  ];
  const cols = 3, gap = 14, cw = (rw - gap * (cols - 1)) / cols, ch = 78;
  cards.forEach(([k, val, hint], idx) => {
    const cx = rx + (idx % cols) * (cw + gap);
    const cy = ry + Math.floor(idx / cols) * (ch + gap);
    g.fillStyle = T.card; g.strokeStyle = T.border; g.lineWidth = 1.2;
    roundRect(g, cx, cy, cw, ch, 10); g.fill(); g.stroke();
    g.fillStyle = T.muted; g.font = '700 12px "Barlow Condensed", "Inter", sans-serif';
    g.fillText(k, cx + 14, cy + 22);
    g.fillStyle = T.text; g.font = '700 22px "Barlow", "Inter", sans-serif';
    g.fillText(fitText(g, val, cw - 28), cx + 14, cy + 49);
    g.fillStyle = T.muted; g.font = '500 13px "Inter", sans-serif';
    g.fillText(fitText(g, hint, cw - 28), cx + 14, cy + 68);
  });
  ry += ch * 2 + gap + 18;

  // 2) Derinlik Kesit Profili
  const profH = 184;
  g.fillStyle = T.card; g.strokeStyle = T.border; g.lineWidth = 1.2;
  roundRect(g, rx, ry, rw, profH, 12); g.fill(); g.stroke();
  g.fillStyle = T.muted; g.font = '700 13px "Barlow Condensed", "Inter", sans-serif';
  g.fillText(track ? 'ROTA BOYUNCA DERİNLİK KESİTİ' : 'MERKEZ DERİNLİK KESİTİ (BATI → DOĞU)', rx + 16, ry + 22);

  const profPts = track
    ? track.profile
    : M.smoothProfile(M.profile(map, -map.size * 0.48, 0, map.size * 0.48, 0, 120), 5).map((p) => ({ s: p.s, depth: Math.max(0, p.depth) }));
  const totalS = Math.max(1, profPts[profPts.length - 1]?.s || 1);
  let maxD = 10;
  for (const p of profPts) if (p.depth > maxD) maxD = p.depth;
  maxD = Math.ceil((maxD + 2) / 5) * 5;

  const px0 = rx + 52, px1 = rx + rw - 18, py0 = ry + 34, py1 = ry + profH - 26;
  const X = (s) => px0 + (s / totalS) * (px1 - px0);
  const Y = (d) => py0 + (d / maxD) * (py1 - py0);

  // Emniyet beklemesi bandı (3-6 m)
  g.fillStyle = T.safety;
  g.fillRect(px0, Y(3), px1 - px0, Y(Math.min(6, maxD)) - Y(3));

  // Derinlik ızgarası
  const dStep = maxD > 35 ? 10 : 5;
  g.font = '600 12px "Barlow Condensed", sans-serif'; g.textAlign = 'right'; g.textBaseline = 'middle';
  for (let d = 0; d <= maxD; d += dStep) {
    g.strokeStyle = T.grid; g.lineWidth = 1;
    g.beginPath(); g.moveTo(px0, Y(d)); g.lineTo(px1, Y(d)); g.stroke();
    g.fillStyle = T.muted; g.fillText(`${d} m`, px0 - 8, Y(d));
  }

  // Su sütunu + zemin dolgusu
  const seaGrad = g.createLinearGradient(0, py0, 0, py1);
  seaGrad.addColorStop(0, T.seaTop); seaGrad.addColorStop(1, T.seaBot);
  g.beginPath(); g.moveTo(X(0), Y(0));
  for (const p of profPts) g.lineTo(X(p.s), Y(p.depth));
  g.lineTo(X(totalS), Y(0)); g.closePath();
  g.fillStyle = seaGrad; g.fill();

  g.beginPath(); g.moveTo(X(0), py1);
  for (const p of profPts) g.lineTo(X(p.s), Y(p.depth));
  g.lineTo(X(totalS), py1); g.closePath();
  g.fillStyle = T.seabed; g.fill();

  g.beginPath();
  profPts.forEach((p, i) => (i ? g.lineTo(X(p.s), Y(p.depth)) : g.moveTo(X(p.s), Y(p.depth))));
  g.strokeStyle = T.seabedLine; g.lineWidth = 2.4; g.stroke();

  // Durak işaretleri
  if (track) {
    g.textAlign = 'center'; g.textBaseline = 'alphabetic';
    g.font = '700 11.5px "Barlow Condensed", sans-serif';
    let lastLabelX = -1e9;
    for (const stop of track.stops) {
      // Nokta yumuşatılmış eğriye oturur (ham derinlik kaya tepesinde eğriden sapabilir)
      const sx = X(stop.cumDist), sy = Y(depthAtS(profPts, stop.cumDist));
      g.strokeStyle = T.route; g.lineWidth = 1;
      g.beginPath(); g.moveTo(sx, py0 + 2); g.lineTo(sx, sy); g.stroke();
      g.fillStyle = T.route;
      g.beginPath(); g.arc(sx, sy, 3.5, 0, Math.PI * 2); g.fill();
      if (sx - lastLabelX >= 18) {
        g.fillStyle = T.text;
        g.fillText(stop.isReturn ? '↩' : String(stop.num), sx, py1 + 16);
        lastLabelX = sx;
      }
    }
  } else {
    g.textAlign = 'center'; g.textBaseline = 'alphabetic'; g.fillStyle = T.muted;
    g.font = '600 12px "Inter", sans-serif';
    g.fillText('0 m', px0, py1 + 16);
    g.fillText(`${Math.round(totalS / 2)} m`, (px0 + px1) / 2, py1 + 16);
    g.fillText(`${Math.round(totalS)} m`, px1 - 12, py1 + 16);
  }
  g.textAlign = 'left'; g.textBaseline = 'alphabetic';
  ry += profH + 18;

  // 4) Rota Ayakları Tablosu (veya rotasız haritada zemin/doğrulama özeti)
  // 3) Beklenen canlılar (bölge + mevsim önerisi ya da haritanın elle canlı listesi)
  {
    const ex = expectedSpecies(map);
    const names = (l, n) => l.slice(0, n).map((x) => x.name + (x.invasive ? '*' : '')).join(', ');
    const nightOnly = ex.night.filter((x) => !ex.day.some((y) => y.id === x.id));
    const anyInv = [...ex.day, ...ex.night].some((x) => x.invasive);
    g.font = '500 15px "Inter", sans-serif';
    // Gündüz ve gece ayrı satır: biri uzun olunca diğeri kesilmesin
    const lines = [];
    if (ex.day.length) lines.push(...wrapText(g, `Gündüz: ${names(ex.day, 9)}`, rw - 28, 1));
    if (nightOnly.length) lines.push(...wrapText(g, `Gece öne çıkar: ${names(nightOnly, 5)}`, rw - 28, 1));
    if (!lines.length) lines.push('Bu haritada canlı kapalı.');
    const bh = 40 + lines.length * 21;
    g.fillStyle = T.cardAlt; g.strokeStyle = T.border; g.lineWidth = 1;
    roundRect(g, rx, ry, rw, bh, 10); g.fill(); g.stroke();
    g.fillStyle = T.muted; g.font = '700 12px "Barlow Condensed", "Inter", sans-serif';
    g.fillText(anyInv ? 'BEKLENEN CANLILAR  ·  * İSTİLACI, DOKUNMA' : 'BEKLENEN CANLILAR', rx + 14, ry + 21);
    g.fillStyle = T.text; g.font = '500 15px "Inter", sans-serif';
    lines.forEach((ln, i) => g.fillText(ln, rx + 14, ry + 43 + i * 21));
    ry += bh + 16;
  }

  const tblH = H - pad - ry;
  g.fillStyle = T.card; g.strokeStyle = T.border; g.lineWidth = 1.2;
  roundRect(g, rx, ry, rw, tblH, 12); g.fill(); g.stroke();

  if (track) {
    g.fillStyle = T.muted; g.font = '700 13px "Barlow Condensed", "Inter", sans-serif';
    g.fillText(`DALIŞ PLANI · ${track.legs.length} AYAK · TOPLAM ${Math.round(track.totalDist)} M`, rx + 16, ry + 24);

    // Sütun başlıkları
    const headY = ry + 48;
    const cNum = rx + 20, cBrg = rx + 62, cDist = rx + 168, cDep = rx + 252, cNote = rx + 340;
    g.fillStyle = T.muted; g.font = '700 13px "Barlow Condensed", "Inter", sans-serif';
    g.fillText('#', cNum, headY);
    g.fillText('PUSULA', cBrg, headY);
    g.fillText('MESAFE', cDist, headY);
    g.fillText('DERİNLİK', cDep, headY);
    g.fillText('DURAK NOTU', cNote, headY);
    g.strokeStyle = T.border; g.lineWidth = 1;
    g.beginPath(); g.moveTo(rx + 12, headY + 8); g.lineTo(rx + rw - 12, headY + 8); g.stroke();

    const availH = tblH - 66;
    const rows = track.segments;
    const rowH = Math.min(30, Math.max(18, Math.floor(availH / Math.max(1, rows.length))));
    const fontSize = rowH >= 26 ? 15 : rowH >= 21 ? 13.5 : 12;

    rows.forEach((seg, idx) => {
      const y0 = headY + 12 + idx * rowH;
      if (y0 + rowH > ry + tblH - 4) return;
      if (idx % 2 === 1) {
        g.fillStyle = T.zebra;
        g.fillRect(rx + 8, y0, rw - 16, rowH);
      }
      const cy = y0 + rowH * 0.68;
      g.font = `700 ${fontSize}px "Barlow Condensed", "Inter", sans-serif`;
      g.fillStyle = seg.isReturn ? T.accent : T.route;
      g.fillText(seg.isReturn ? '↩' : String(seg.i), cNum, cy);

      g.fillStyle = T.text;
      g.fillText(`${String(Math.round(seg.brg)).padStart(3, '0')}° ${M.compassName(seg.brg)}`, cBrg, cy);
      g.font = `600 ${fontSize}px "Inter", sans-serif`;
      g.fillText(`${Math.round(seg.dist)} m`, cDist, cy);
      g.fillStyle = T.accent;
      g.fillText(`${seg.d1.toFixed(1)} m`, cDep, cy);

      g.fillStyle = T.text;
      g.font = `500 ${fontSize}px "Inter", sans-serif`;
      const stopNote = track.stops[seg.toStop]?.note || '';
      g.fillText(fitText(g, stopNote, rx + rw - cNote - 18), cNote, cy);
    });
  } else {
    g.fillStyle = T.muted; g.font = '700 13px "Barlow Condensed", "Inter", sans-serif';
    g.fillText('ZEMİN VE SAHA ÖZETİ', rx + 16, ry + 26);
    g.font = '500 16px "Inter", sans-serif'; g.fillStyle = T.text;
    const v = M.validate(map);
    const items = [
      `Zemin örtüsü: Kaya %${st.rockPct} · Posidonia %${st.seagrassPct} · Kara %${st.landPct}`,
      `Toplam nesne: ${st.objectTotal} (${Object.entries(st.objects).sort((a, b) => b[1] - a[1]).slice(0, 5).map(([k, n]) => `${M.OBJECTS[k]?.label || k} ${n}`).join(', ') || 'yok'})`,
      `Güneş: ${w.sunElev}° yükseklik · ${w.sunAz}° ${compass(w.sunAz)}${w.sunDate ? ` (${w.sunDate} ${w.sunTime || ''})` : ''}`,
      v.issues.length ? `Uyarılar: ${v.issues.join(' · ')}` : 'Oynanabilirlik denetimi: sorun yok.',
      'Not: Bu haritada kayıtlı dalış rotası yok. Editörde Dalış rotası (J) aracıyla rota ekleyerek adım adım plan tablosu oluşturabilirsin.',
    ];
    let iy = ry + 60;
    for (const line of items) {
      const wrapped = wrapText(g, line, rw - 36, 2);
      for (const ln of wrapped) { g.fillText(ln, rx + 18, iy); iy += 26; }
      iy += 10;
    }
  }

  return cv;
}

const IMG_CACHE = new Map();
function loadPhoto(src) {
  if (!src) return Promise.resolve(null);
  if (IMG_CACHE.has(src)) return IMG_CACHE.get(src);
  const p = new Promise((resolve) => {
    const img = new Image();
    img.decoding = 'async';
    img.onload = () => resolve(img);
    img.onerror = () => resolve(null);
    img.src = src;
  });
  IMG_CACHE.set(src, p);
  return p;
}

function drawCoverImage(g, img, x, y, w, h, r = 10) {
  g.save();
  roundRect(g, x, y, w, h, r);
  g.clip();
  const ir = img.naturalWidth / img.naturalHeight;
  const br = w / h;
  let sx = 0, sy = 0, sw = img.naturalWidth, sh = img.naturalHeight;
  if (ir > br) { sw = sh * br; sx = (img.naturalWidth - sw) / 2; }
  else { sh = sw / br; sy = (img.naturalHeight - sh) / 2; }
  g.drawImage(img, sx, sy, sw, sh, x, y, w, h);
  g.restore();
}

const SPECIES_PER_PAGE = 8;

/** Haritadaki tüm beklenen canlıları (gündüz + yalnızca gece öne çıkanlar) tek listede toplar. */
export function collectBriefingSpecies(map) {
  const ex = expectedSpecies(map);
  const dayIds = new Set(ex.day.map((s) => s.id));
  return [
    ...ex.day.map((s) => ({ ...s, nightOnly: false })),
    ...ex.night.filter((s) => !dayIds.has(s.id)).map((s) => ({ ...s, nightOnly: true })),
  ];
}

/**
 * Canlılar sayfası (1920×1080, sayfa başına en fazla 8 canlı · 4×2 büyük kartlar).
 * Gerçek su altı fotoğrafları ve simülasyon tür kartına yakın zengin bilgi sunar.
 */
export async function renderBriefingSpeciesCard(map, { theme = 'light', speciesPage = 0, totalPages = 2, allSpecies = null } = {}) {
  const T = THEMES[theme] || THEMES.light;
  const isLight = theme !== 'dark';
  const W = 1920, H = 1080, pad = 44;
  const cv = document.createElement('canvas');
  cv.width = W; cv.height = H;
  const g = cv.getContext('2d');

  g.fillStyle = T.bg;
  g.fillRect(0, 0, W, H);

  const list = allSpecies || collectBriefingSpecies(map);
  const start = speciesPage * SPECIES_PER_PAGE;
  const pageItems = list.slice(start, start + SPECIES_PER_PAGE);
  const pageNum = speciesPage + 2;

  const photos = await Promise.all(pageItems.map((sp) => {
    const p = SPECIES_PHOTOS[sp.id];
    const file = Array.isArray(p) ? p[0]?.file : `images/species/wild/${sp.id}.webp`;
    return loadPhoto(file);
  }));

  // ---------------- ÜST BAŞLIK BANDI (sade) ----------------
  const headH = 78;
  drawAppLogo(g, pad, pad + 6, 54, T);

  g.fillStyle = T.text;
  g.font = '700 38px "Barlow", "Inter", system-ui, sans-serif';
  g.textAlign = 'left'; g.textBaseline = 'alphabetic';
  g.fillText(fitText(g, `${map.name || map.id} · Görülebilecek Canlılar`, 1320), pad + 66, pad + 36);

  const eco = resolveEcosystem(map);
  const ecoName = ECOSYSTEMS[eco.region] || M.regionLabel(map.region);
  g.fillStyle = T.muted;
  g.font = '500 18px "Inter", system-ui, sans-serif';
  g.fillText(ecoName, pad + 66, pad + 63);

  g.textAlign = 'right';
  g.fillStyle = T.accent;
  g.font = '700 18px "Barlow Condensed", "Inter", sans-serif';
  g.fillText(`${APP_NAME.toUpperCase()} · SAYFA ${pageNum} / ${totalPages}`, W - pad, pad + 32);
  g.fillStyle = T.muted;
  g.font = '500 14.5px "Inter", sans-serif';
  g.fillText('Dalış Brifing Kartı', W - pad, pad + 56);
  g.textAlign = 'left';

  g.strokeStyle = T.border; g.lineWidth = 1.5;
  g.beginPath(); g.moveTo(pad, pad + headH); g.lineTo(W - pad, pad + headH); g.stroke();

  // ---------------- CANLI KART IZGARASI (4×2 · büyük, net kartlar) ----------------
  const topY = pad + headH + 20;
  const footH = 30;
  const gridW = W - pad * 2;
  const gridH = H - topY - pad - footH;

  if (!pageItems.length) {
    g.fillStyle = T.muted;
    g.font = '500 22px "Inter", sans-serif';
    g.fillText('Bu haritada kayıtlı beklenen tür bulunmuyor.', pad, topY + 60);
  } else {
    const cols = pageItems.length <= 3 ? pageItems.length : pageItems.length <= 6 ? 3 : 4;
    const rows = Math.ceil(pageItems.length / cols);
    const gap = 18;
    const cw = (gridW - gap * (cols - 1)) / cols;
    const ch = (gridH - gap * (rows - 1)) / rows;

    pageItems.forEach((sp, i) => {
      const col = i % cols, row = Math.floor(i / cols);
      const x = pad + col * (cw + gap);
      const y = topY + row * (ch + gap);

      // Kart gövdesi
      roundRect(g, x, y, cw, ch, 14);
      g.fillStyle = T.card; g.fill();
      g.strokeStyle = T.border; g.lineWidth = 1.3; g.stroke();

      const inner = 12;
      const tx = x + inner + 2;
      const tw = cw - inner * 2 - 4;
      const hasCaution = !!sp.caution;

      // Uzun açıklamalarda "..." kesilmesi olmaması için metni ölçüp gerekirse fotoğraf yüksekliğini ve puntayı hafifçe uyarla
      const descText = sp.detail || sp.note || '';
      const measureFit = (photoRatio, descPx, descLh, cautPx, cautLh) => {
        const pH = Math.round(ch * photoRatio);
        let cLines = [], cH = 0;
        if (hasCaution) {
          g.font = `600 ${cautPx}px "Inter", sans-serif`;
          cLines = wrapText(g, sp.caution, tw - 18, 3);
          cH = 10 + cLines.length * cautLh;
        }
        const metaH = 26 + 18 + 11 + 22 + 16 + (sp.seas ? 18 : 0);
        const startY = y + inner + pH + metaH;
        const limitY = y + ch - inner - (hasCaution ? cH + 6 : 2);
        const maxLines = Math.max(2, Math.floor((limitY - startY + descLh * 0.85) / descLh));
        g.font = `400 ${descPx}px "Inter", sans-serif`;
        const allLines = wrapText(g, descText, tw, 12);
        return { pH, cLines, cH, descPx, descLh, cautPx, cautLh, maxLines, lines: allLines, fits: allLines.length <= maxLines };
      };
      const baseRatio = rows === 1 ? 0.46 : 0.45;
      const tries = [
        [baseRatio, 13, 17.5, 12, 15.5],
        [baseRatio - 0.04, 12.6, 16.5, 11.6, 14.8],
        [baseRatio - 0.07, 12, 15.6, 11.2, 14.2],
        [baseRatio - 0.10, 11.5, 14.8, 11, 13.8],
      ];
      let fit = null;
      for (const t of tries) {
        const cand = measureFit(...t);
        fit = cand;
        if (cand.fits) break;
      }

      const photoH = fit.pH;
      const px = x + inner, py = y + inner, pw = cw - inner * 2;

      const photo = photos[i];
      if (photo) {
        drawCoverImage(g, photo, px, py, pw, photoH, 9);
      } else {
        roundRect(g, px, py, pw, photoH, 9);
        g.fillStyle = T.cardAlt; g.fill();
      }

      // Sağ üst fotoğraf üstü rozetler
      const badges = [];
      if (sp.nightOnly || sp.active === 'night') badges.push({ t: 'GECE', bg: '#162d47', fg: '#9ce7ff' });
      if (sp.invasive) badges.push({ t: 'İSTİLACI', bg: '#8a4b00', fg: '#ffe0a3' });
      if (sp.cautionKind === 'venom') badges.push({ t: 'ZEHİRLİ', bg: '#8f1f24', fg: '#ffd4d6' });
      else if (sp.cautionKind === 'protect') badges.push({ t: 'KORUMA', bg: '#0f5c3e', fg: '#c8fae2' });
      let bx = px + pw - 8;
      g.font = '700 12.5px "Barlow Condensed", "Inter", sans-serif';
      for (const b of badges.slice(0, 3)) {
        const bw = g.measureText(b.t).width + 14;
        bx -= bw;
        roundRect(g, bx, py + 8, bw, 22, 5);
        g.fillStyle = b.bg; g.fill();
        g.fillStyle = b.fg; g.textAlign = 'center';
        g.fillText(b.t, bx + bw / 2, py + 23);
        g.textAlign = 'left';
        bx -= 6;
      }

      // Metin alanı
      let ty = py + photoH + 26;

      // 1) Tür adı + Latince
      g.fillStyle = T.text;
      g.font = '700 22px "Barlow", "Inter", sans-serif';
      g.fillText(fitText(g, sp.name, tw), tx, ty);

      ty += 18;
      g.fillStyle = T.accent;
      g.font = 'italic 500 13.5px "Inter", sans-serif';
      g.fillText(fitText(g, sp.latin || '', tw), tx, ty);

      // 2) Bilgi hapları (Ortam · Derinlik · Boy · Aktiflik)
      ty += 11;
      const facts = [
        sp.habitatLabel,
        sp.depth ? `${sp.depth[0]}–${sp.depth[1]} m` : '',
        sp.sizeCm || '',
        sp.activeLabel || '',
      ].filter(Boolean);
      let fx = tx;
      const pillH = 22;
      g.font = '600 11.5px "Inter", sans-serif';
      for (const f of facts) {
        const fw = g.measureText(f).width + 14;
        if (fx + fw > tx + tw + 1) break;
        roundRect(g, fx, ty, fw, pillH, 6);
        g.fillStyle = T.cardAlt; g.fill();
        g.strokeStyle = T.border; g.lineWidth = 1; g.stroke();
        g.fillStyle = isLight ? '#203b4d' : '#cfe3ee';
        g.fillText(f, fx + 7, ty + 15);
        fx += fw + 6;
      }
      ty += pillH + 16;

      // 3) Denizler (Türkiye dağılımı)
      if (sp.seas) {
        g.fillStyle = T.muted;
        g.font = '600 12px "Inter", sans-serif';
        g.fillText(fitText(g, `Denizler: ${sp.seas}`, tw), tx, ty);
        ty += 18;
      }

      // 4) Zengin saha rehberi açıklaması (kesilmeden tam metin)
      g.fillStyle = isLight ? '#233b4a' : '#cde0eb';
      g.font = `400 ${fit.descPx}px "Inter", sans-serif`;
      const descLines = fit.fits ? fit.lines : wrapText(g, descText, tw, fit.maxLines);
      for (const ln of descLines) {
        g.fillText(ln, tx, ty);
        ty += fit.descLh;
      }

      // 5) Zehirli / Koruma uyarı bandı (simülasyon tür kartıyla tutarlı)
      if (hasCaution && fit.cLines.length) {
        const cy = y + ch - inner - fit.cH;
        const isVenom = sp.cautionKind === 'venom';
        roundRect(g, tx, cy, tw, fit.cH, 6);
        g.fillStyle = isVenom
          ? (isLight ? 'rgba(185, 38, 44, 0.10)' : 'rgba(255, 93, 93, 0.14)')
          : (isLight ? 'rgba(16, 128, 86, 0.10)' : 'rgba(102, 232, 168, 0.12)');
        g.fill();
        g.fillStyle = isVenom ? '#c62828' : '#128558';
        roundRect(g, tx, cy, 4, fit.cH, 2); g.fill();
        g.fillStyle = isVenom ? (isLight ? '#7c1a1e' : '#ffd2d2') : (isLight ? '#0d5338' : '#caf5e0');
        g.font = `600 ${fit.cautPx}px "Inter", sans-serif`;
        fit.cLines.forEach((ln, idx) => g.fillText(ln, tx + 11, cy + fit.cautLh + idx * fit.cautLh));
      }
    });
  }

  // Alt bilgi satırı
  g.fillStyle = T.muted;
  g.font = '500 12.5px "Inter", sans-serif';
  g.fillText('Doğal fotoğraflar: iNaturalist (CC0 / CC BY / CC BY-SA)', pad, H - pad + 6);

  return cv;
}

function canvasToBlob(cv) {
  return new Promise((res) => cv.toBlob((b) => res(b), 'image/png'));
}

function dataUrlToBytes(dataUrl) {
  const b64 = dataUrl.slice(dataUrl.indexOf(',') + 1);
  const bin = atob(b64);
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out;
}

/**
 * Sıfır bağımlılıkla, her sayfası tam A4 yatay (297×210 mm) olan çok sayfalı PDF üretir.
 * Tarayıcıların dikey A4'e sıkıştırma sorununu kökten çözer; çevrimdışı ve CSP uyumludur.
 */
export function buildLandscapePdf(canvases, { theme = 'light' } = {}) {
  const enc = new TextEncoder();
  const pw = 841.89, ph = 595.28; // A4 yatay (pt)
  const bg = theme === 'dark' ? '0.047 0.082 0.114' : '0.957 0.969 0.980';
  const chunks = [];
  let len = 0;
  const push = (v) => {
    const u = typeof v === 'string' ? enc.encode(v) : v;
    chunks.push(u);
    len += u.length;
  };
  push('%PDF-1.4\n');
  push(new Uint8Array([0x25, 0xE2, 0xE3, 0xCF, 0xD3, 0x0A]));

  const n = canvases.length;
  const offsets = new Array(3 + n * 3);
  const kidRefs = [];
  for (let i = 0; i < n; i++) kidRefs.push(`${3 + i * 3} 0 R`);

  offsets[1] = len;
  push('1 0 obj\n<< /Type /Catalog /Pages 2 0 R >>\nendobj\n');
  offsets[2] = len;
  push(`2 0 obj\n<< /Type /Pages /Kids [${kidRefs.join(' ')}] /Count ${n} >>\nendobj\n`);

  for (let i = 0; i < n; i++) {
    const cv = canvases[i];
    const pId = 3 + i * 3, cId = pId + 1, imgId = pId + 2;
    const jpg = dataUrlToBytes(cv.toDataURL('image/jpeg', 0.93));
    const iw = cv.width || 1920, ih = cv.height || 1080;
    const scale = Math.min(pw / iw, ph / ih);
    const dw = iw * scale, dh = ih * scale;
    const dx = (pw - dw) / 2, dy = (ph - dh) / 2;
    const streamStr = `q ${bg} rg 0 0 ${pw.toFixed(2)} ${ph.toFixed(2)} re f ${dw.toFixed(2)} 0 0 ${dh.toFixed(2)} ${dx.toFixed(2)} ${dy.toFixed(2)} cm /Im0 Do Q\n`;

    offsets[pId] = len;
    push(`${pId} 0 obj\n<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${pw.toFixed(2)} ${ph.toFixed(2)}] /Resources << /XObject << /Im0 ${imgId} 0 R >> >> /Contents ${cId} 0 R >>\nendobj\n`);
    offsets[cId] = len;
    push(`${cId} 0 obj\n<< /Length ${streamStr.length} >>\nstream\n${streamStr}endstream\nendobj\n`);
    offsets[imgId] = len;
    push(`${imgId} 0 obj\n<< /Type /XObject /Subtype /Image /Width ${iw} /Height ${ih} /ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /DCTDecode /Length ${jpg.length} >>\nstream\n`);
    push(jpg);
    push('\nendstream\nendobj\n');
  }

  const xrefAt = len;
  const totalObjs = 3 + n * 3;
  push(`xref\n0 ${totalObjs}\n0000000000 65535 f \n`);
  for (let id = 1; id < totalObjs; id++) {
    push(`${String(offsets[id]).padStart(10, '0')} 00000 n \n`);
  }
  push(`trailer\n<< /Size ${totalObjs} /Root 1 0 R >>\nstartxref\n${xrefAt}\n%%EOF\n`);

  const out = new Uint8Array(len);
  let pos = 0;
  for (const c of chunks) { out.set(c, pos); pos += c.length; }
  return new Blob([out], { type: 'application/pdf' });
}

function downloadBlob(blob, filename) {
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = filename;
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 2000);
}

function printDataUrls(urls, theme = 'light') {
  document.querySelectorAll('.ed-print-sheet').forEach((n) => n.remove());
  const bg = theme === 'dark' ? '#0c151d' : '#f4f7fa';
  const imgs = urls.map((url, idx) => {
    const img = document.createElement('img');
    img.className = 'ed-print-sheet';
    img.style.backgroundColor = bg;
    img.alt = `Dalış Brifing Kartı · Sayfa ${idx + 1}`;
    img.src = url;
    return img;
  });
  const cleanup = () => { imgs.forEach((n) => n.remove()); window.removeEventListener('afterprint', cleanup); };
  window.addEventListener('afterprint', cleanup);
  Promise.all(imgs.map((img) => new Promise((res) => { if (img.complete) res(); else { img.onload = res; img.onerror = res; } }))).then(() => {
    window.print();
    setTimeout(cleanup, 15000);
  });
  imgs.forEach((img) => document.body.appendChild(img));
}

function openStandaloneModal(html, bind, cls = '') {
  const wrap = document.createElement('div');
  wrap.className = 'ed-modal ed-bc-standalone';
  wrap.innerHTML = `<div class="ed-dialog ${cls}" role="dialog" aria-modal="true">${html}</div>`;
  const close = () => {
    window.removeEventListener('keydown', onKey, true);
    wrap.remove();
  };
  const onKey = (e) => {
    if (e.code === 'Escape') { e.preventDefault(); e.stopImmediatePropagation(); close(); }
    else if (e.code === 'ArrowLeft' || e.code === 'ArrowRight') {
      e.preventDefault(); e.stopImmediatePropagation();
      const btns = [...wrap.querySelectorAll('[data-bcp]')];
      if (btns.length < 2) return;
      const curIdx = btns.findIndex((b) => b.classList.contains('on'));
      const d = e.code === 'ArrowRight' ? 1 : -1;
      const next = btns[(curIdx + d + btns.length) % btns.length];
      next?.click();
    }
  };
  wrap.addEventListener('click', (e) => { if (e.target === wrap) close(); });
  wrap.querySelectorAll('[data-close]').forEach((b) => (b.onclick = close));
  window.addEventListener('keydown', onKey, true);
  document.body.appendChild(wrap);
  bind?.(wrap.firstElementChild, close);
  return close;
}

/**
 * Çok sayfalı Brifing Kartı önizleme modalını açar (Sayfa 1: Harita & Rota, Sayfa 2..N: Canlılar).
 * Tek kompakt üst çubuk, maksimum kart alanı, yakınlaştır/gezin (çift dokunma + pinch) ve gerçek yatay A4 PDF.
 */
export function openBriefingCardModal(mapOrLoader, ctx = {}) {
  if (!mapOrLoader) return;
  const isLoader = typeof mapOrLoader.load === 'function';
  const initialName = mapOrLoader.name || 'Dalış Brifing Kartı';
  let map = isLoader ? null : mapOrLoader;
  let allSpecies = map ? collectBriefingSpecies(map) : [];
  let totalPages = map ? 1 + Math.max(1, Math.ceil(allSpecies.length / SPECIES_PER_PAGE)) : 2;
  let theme = 'light';
  let page = 1;
  let zoom = 1, panX = 0, panY = 0;
  const cache = new Map(); // `${page}:${theme}` -> { cv, url }
  const canShareFiles = !!(navigator.share && navigator.canShare);

  async function ensurePage(p, th) {
    const key = `${p}:${th}`;
    if (cache.has(key)) return cache.get(key);
    const cv = p === 1
      ? renderBriefingCard(map, { theme: th, totalPages })
      : await renderBriefingSpeciesCard(map, { theme: th, speciesPage: p - 2, totalPages, allSpecies });
    const entry = { cv, url: cv.toDataURL('image/png') };
    cache.set(key, entry);
    return entry;
  }

  const openModal = ctx.modal || openStandaloneModal;
  // Editör dışında (menüden) açıldığında editörün bildirimi görünmez: kartın kendi bildirimi kullanılır
  let localToast = null;
  const notify = (msg, kind) => (ctx.toast ? ctx.toast(msg, kind) : localToast?.(msg, kind));

  openModal(`
    <div class="ed-bc-bar">
      <div class="ed-seg ed-bc-pages" id="edBcPage" role="tablist" aria-label="Brifing sayfası"></div>
      <div class="ed-bc-tools">
        <div class="ed-seg" id="edBcTheme" role="group" aria-label="Kart teması">
          <button type="button" data-bct="light" class="on">Açık</button>
          <button type="button" data-bct="dark">Koyu</button>
        </div>
        <button type="button" class="ed-btn ed-bc-zoombtn" id="edBcZoom" title="Yakınlaştır / sıfırla (çift dokunma)" aria-label="Yakınlaştır">1×</button>
        <button type="button" class="ed-go ed-bc-act" data-a="pdf" title="Tüm sayfaları yatay A4 PDF olarak indir" disabled>${ico(ICON.download)}<span>PDF</span></button>
        <button type="button" class="ed-btn ed-bc-act" data-a="png" title="Bu sayfayı PNG olarak indir" disabled><span>PNG</span></button>
        ${canShareFiles ? `<button type="button" class="ed-btn ed-bc-ico" data-a="share" title="PDF paylaş" aria-label="PDF paylaş" disabled>${ico(ICON.share)}</button>` : ''}
        <button type="button" class="ed-btn ed-bc-ico ed-bc-printbtn" data-a="print" title="Yazdır (A4 yatay)" aria-label="Yazdır" disabled>${ico(ICON.print)}</button>
        <button type="button" class="ed-btn ed-bc-ico ed-bc-close" data-close title="Kapat (Esc)" aria-label="Kapat">×</button>
      </div>
    </div>
    <div class="ed-bc-preview" id="edBcPreview">
      <div class="ed-bc-loading" id="edBcLoading"><span class="ed-spin" aria-hidden="true"></span><span id="edBcLoadTxt">Brifing kartı hazırlanıyor…</span></div>
      <img id="edBcImg" class="hidden" alt="${esc(initialName)} brifing kartı" draggable="false">
      <button type="button" class="ed-bc-nav l hidden" id="edBcPrev" aria-label="Önceki sayfa">‹</button>
      <button type="button" class="ed-bc-nav r hidden" id="edBcNext" aria-label="Sonraki sayfa">›</button>
      <div class="ed-bc-toast" id="edBcToast" role="status" aria-live="polite"></div>
    </div>`, (md, close) => {
    const imgEl = md.querySelector('#edBcImg');
    const loadEl = md.querySelector('#edBcLoading');
    const loadTxt = md.querySelector('#edBcLoadTxt');
    const pageBar = md.querySelector('#edBcPage');
    const previewEl = md.querySelector('#edBcPreview');
    const zoomBtn = md.querySelector('#edBcZoom');
    const prevBtn = md.querySelector('#edBcPrev');
    const nextBtn = md.querySelector('#edBcNext');
    const pdfBtn = md.querySelector('[data-a="pdf"]');
    const pngBtn = md.querySelector('[data-a="png"]');
    const shareBtn = md.querySelector('[data-a="share"]');
    const printBtn = md.querySelector('[data-a="print"]');
    let reqSeq = 0;
    const toastEl = md.querySelector('#edBcToast');
    let toastTm = 0;
    localToast = (msg, kind = '') => {
      toastEl.textContent = msg;
      toastEl.className = `ed-bc-toast on ${kind}`;
      clearTimeout(toastTm);
      toastTm = setTimeout(() => (toastEl.className = 'ed-bc-toast'), 3200);
    };

    function applyZoom() {
      const box = previewEl.getBoundingClientRect();
      const maxX = Math.max(0, (box.width * (zoom - 1)) / 2);
      const maxY = Math.max(0, (box.height * (zoom - 1)) / 2);
      panX = Math.max(-maxX, Math.min(maxX, panX));
      panY = Math.max(-maxY, Math.min(maxY, panY));
      imgEl.style.transform = zoom > 1.01 ? `translate(${panX.toFixed(1)}px, ${panY.toFixed(1)}px) scale(${zoom.toFixed(3)})` : '';
      previewEl.classList.toggle('zoomed', zoom > 1.01);
      zoomBtn.textContent = zoom > 1.01 ? `${zoom.toFixed(1).replace('.0', '')}×` : '1×';
      zoomBtn.classList.toggle('on', zoom > 1.01);
    }
    function resetZoom() { zoom = 1; panX = 0; panY = 0; applyZoom(); }
    function toggleZoom() {
      if (zoom > 1.05) resetZoom();
      else { zoom = 2.2; panX = 0; panY = 0; applyZoom(); }
    }

    function setLoading(on, msg = 'Brifing kartı hazırlanıyor…') {
      loadTxt.textContent = msg;
      loadEl.classList.toggle('hidden', !on);
    }

    function stepPage(d) {
      if (!map || totalPages < 2) return;
      page = ((page - 1 + d + totalPages) % totalPages) + 1;
      resetZoom();
      refresh();
    }

    function renderPageTabs() {
      const spPages = totalPages - 1;
      const html = [];
      html.push(`<button type="button" data-bcp="1" class="${page === 1 ? 'on' : ''}" role="tab" aria-selected="${page === 1}">1·Harita</button>`);
      for (let i = 0; i < spPages; i++) {
        const p = i + 2;
        const lbl = spPages === 1 ? '2·Canlılar' : (i === 0 ? `${p}·Canlılar` : `${p}`);
        html.push(`<button type="button" data-bcp="${p}" class="${page === p ? 'on' : ''}" role="tab" aria-selected="${page === p}" title="Canlılar (${i + 1} / ${spPages})">${lbl}</button>`);
      }
      pageBar.innerHTML = html.join('');
      pageBar.querySelectorAll('[data-bcp]').forEach((b) => {
        b.onclick = () => { const p = +b.dataset.bcp; if (p !== page) { page = p; resetZoom(); refresh(); } };
      });
      const multi = totalPages > 1;
      prevBtn.classList.toggle('hidden', !multi);
      nextBtn.classList.toggle('hidden', !multi);
    }

    async function refresh() {
      if (!map) return;
      const seq = ++reqSeq;
      md.classList.toggle('ed-bc-light', theme === 'light');
      pageBar.querySelectorAll('[data-bcp]').forEach((b) => {
        const on = +b.dataset.bcp === page;
        b.classList.toggle('on', on);
        b.setAttribute('aria-selected', on ? 'true' : 'false');
      });
      md.querySelectorAll('[data-bct]').forEach((b) => b.classList.toggle('on', b.dataset.bct === theme));
      const key = `${page}:${theme}`;
      if (!cache.has(key)) {
        setLoading(true, page === 1 ? 'Harita sayfası hazırlanıyor…' : `Canlılar sayfası hazırlanıyor (${page - 1} / ${totalPages - 1})…`);
        await new Promise((r) => requestAnimationFrame(r));
        if (seq !== reqSeq) return;
      }
      const entry = await ensurePage(page, theme);
      if (seq !== reqSeq) return;
      imgEl.src = entry.url;
      imgEl.classList.remove('hidden');
      imgEl.alt = `${map.name} · ${page === 1 ? 'Harita ve rota brifing kartı' : `Görülebilecek canlılar (${page - 1}/${totalPages - 1})`}`;
      setLoading(false);
    }

    md.querySelectorAll('[data-bct]').forEach((b) => {
      b.onclick = () => { const th = b.dataset.bct; if (th !== theme) { theme = th; refresh(); } };
    });
    zoomBtn.onclick = toggleZoom;
    prevBtn.onclick = () => stepPage(-1);
    nextBtn.onclick = () => stepPage(1);

    // Yakınlaştır (çift tık / pinch / tekerlek), gezin (yakınken sürükle) ve sayfa değiştir (1×'te yatay kaydır)
    const ptrs = new Map();
    // Çift dokunma pointerup ile (yalnız dokunmatik), çift tık dblclick ile algılanır; ikisi birden
    // çalışırsa yakınlaştırma açılıp hemen geri kapanır.
    let swipeStart = null, panStart = null, pinchStart = null, lastTap = 0, touchToggleAt = 0;
    const tapToggle = () => {
      const now = performance.now();
      if (now - lastTap < 300) { lastTap = 0; touchToggleAt = now; toggleZoom(); }
      else lastTap = now;
    };
    previewEl.addEventListener('pointerdown', (e) => {
      if (e.target.closest('button')) return;
      const p = viewPoint(e);
      ptrs.set(e.pointerId, p);
      try { previewEl.setPointerCapture(e.pointerId); } catch { /* yok */ }
      if (ptrs.size === 2) {
        const [a, b] = [...ptrs.values()];
        pinchStart = { dist: Math.max(12, Math.hypot(a.x - b.x, a.y - b.y)), zoom };
        swipeStart = null; panStart = null;
      } else if (ptrs.size === 1) {
        if (zoom > 1.01) panStart = { id: e.pointerId, x: p.x, y: p.y, px: panX, py: panY };
        else if (e.pointerType === 'touch') swipeStart = { id: e.pointerId, x: p.x, y: p.y };
      }
    });
    previewEl.addEventListener('pointermove', (e) => {
      if (!ptrs.has(e.pointerId)) return;
      const p = viewPoint(e);
      ptrs.set(e.pointerId, p);
      if (pinchStart && ptrs.size === 2) {
        const [a, b] = [...ptrs.values()];
        const dist = Math.max(12, Math.hypot(a.x - b.x, a.y - b.y));
        zoom = Math.max(1, Math.min(3.2, pinchStart.zoom * (dist / pinchStart.dist)));
        applyZoom();
      } else if (panStart && panStart.id === e.pointerId) {
        panX = panStart.px + (p.x - panStart.x);
        panY = panStart.py + (p.y - panStart.y);
        applyZoom();
      }
    });
    const endPtr = (e) => {
      const p = viewPoint(e);
      ptrs.delete(e.pointerId);
      if (ptrs.size < 2) pinchStart = null;
      if (panStart && panStart.id === e.pointerId) {
        const moved = Math.hypot(p.x - panStart.x, p.y - panStart.y);
        panStart = null;
        if (moved < 8 && e.pointerType === 'touch') tapToggle();
        return;
      }
      if (swipeStart && swipeStart.id === e.pointerId) {
        const dx = p.x - swipeStart.x, dy = p.y - swipeStart.y;
        swipeStart = null;
        if (Math.abs(dx) > 48 && Math.abs(dx) > Math.abs(dy) * 1.3) {
          stepPage(dx < 0 ? 1 : -1);
          return;
        }
        if (Math.hypot(dx, dy) < 10) tapToggle();
      }
    };
    previewEl.addEventListener('pointerup', endPtr);
    previewEl.addEventListener('pointercancel', endPtr);
    previewEl.addEventListener('dblclick', (e) => {
      if (e.target.closest('button') || performance.now() - touchToggleAt < 600) return;
      toggleZoom();
    });
    previewEl.addEventListener('wheel', (e) => {
      e.preventDefault();
      zoom = Math.max(1, Math.min(3.2, zoom * (e.deltaY < 0 ? 1.15 : 1 / 1.15)));
      if (zoom < 1.03) { zoom = 1; panX = 0; panY = 0; }
      applyZoom();
    }, { passive: false });

    pdfBtn.onclick = async () => {
      if (!map) return;
      setLoading(true, `${totalPages} sayfa yatay A4 PDF hazırlanıyor…`);
      try {
        const pages = await Promise.all(Array.from({ length: totalPages }, (_, i) => ensurePage(i + 1, theme)));
        const blob = buildLandscapePdf(pages.map((p) => p.cv), { theme });
        const fname = `${map.id}-brifing.pdf`;
        downloadBlob(blob, fname);
        notify(`${fname} indirildi (${totalPages} sayfa yatay A4)`, 'good');
      } catch (err) {
        notify(err?.message || 'PDF hazırlanamadı', 'bad');
      } finally {
        setLoading(false);
      }
    };
    pngBtn.onclick = async () => {
      if (!map) return;
      try {
        const entry = await ensurePage(page, theme);
        const blob = await canvasToBlob(entry.cv);
        const fname = page === 1 ? `${map.id}-brifing.png` : `${map.id}-canlilar-${page - 1}.png`;
        downloadBlob(blob, fname);
        notify(`${fname} indirildi`, 'good');
      } catch (err) {
        notify(err?.message || 'PNG hazırlanamadı', 'bad');
      }
    };
    if (shareBtn) {
      shareBtn.onclick = async () => {
        if (!map) return;
        setLoading(true, `${totalPages} sayfa PDF paylaşım için hazırlanıyor…`);
        try {
          const pages = await Promise.all(Array.from({ length: totalPages }, (_, i) => ensurePage(i + 1, theme)));
          const pdfBlob = buildLandscapePdf(pages.map((p) => p.cv), { theme });
          const pdfFile = new File([pdfBlob], `${map.id}-brifing.pdf`, { type: 'application/pdf' });
          setLoading(false);
          if (navigator.canShare({ files: [pdfFile] })) {
            await navigator.share({ title: `${map.name} · Dalış Brifingi`, files: [pdfFile] });
            return;
          }
        } catch (err) {
          setLoading(false);
          if (err?.name === 'AbortError') return;
        }
        pdfBtn.click();
      };
    }
    printBtn.onclick = async () => {
      if (!map) return;
      setLoading(true, `${totalPages} sayfa yazdırma için hazırlanıyor…`);
      try {
        const pages = await Promise.all(Array.from({ length: totalPages }, (_, i) => ensurePage(i + 1, theme)));
        setLoading(false);
        printDataUrls(pages.map((p) => p.url), theme);
      } catch (err) {
        setLoading(false);
        notify(err?.message || 'Yazdırma hazırlanamadı', 'bad');
      }
    };

    // Başlat: yükleniyor ekranı hemen boyansın, ardından harita (gerekirse) ve Sayfa 1 çizilsin
    (async () => {
      await new Promise((r) => requestAnimationFrame(r));
      try {
        if (isLoader) {
          map = await mapOrLoader.load();
          if (!map) { close?.(); return; }
        }
        allSpecies = collectBriefingSpecies(map);
        totalPages = 1 + Math.max(1, Math.ceil(allSpecies.length / SPECIES_PER_PAGE));
        pdfBtn.disabled = false;
        pngBtn.disabled = false;
        if (shareBtn) shareBtn.disabled = false;
        printBtn.disabled = false;
        renderPageTabs();
        await refresh();
        if (totalPages >= 2) ensurePage(2, theme).catch(() => {});
      } catch (err) {
        const msg = err?.message || 'Brifing kartı hazırlanamadı';
        if (ctx.toast) { ctx.toast(msg, 'bad'); close?.(); return; }
        // Menüden açıldı: pencere sessizce kapanmasın, hata yükleme alanında kalsın
        setLoading(true, msg);
        loadEl.classList.add('err');
        loadEl.querySelector('.ed-spin')?.remove();
      }
    })();
  }, 'ed-bc-modal ed-bc-light');
}
