// İki sayfalık dalış brifingi kartı (1920×1080, A4 yatay uyumlu, tamamen çevrimdışı Canvas 2D):
// Sayfa 1: Harita, derinlik kesiti ve rota tablosu · Sayfa 2: Gerçek fotoğraflarla görülebilecek canlılar.
// PNG indir, mobil Web Share API ile paylaş ve @media print ile CSP-uyumlu 2 sayfalık Yazdır/PDF çıktısı üretir.
import * as M from '../maps/core.js';
import { APP_NAME } from '../brand.js';
import { viewPoint } from '../device.js';
import { esc, compass, ICON, ico } from './constants.js';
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
    while (last.length > 3 && g.measureText(`${last}…`).width > maxW) last = last.slice(0, -1).replace(/[.,;:–—\- ]+$/, '');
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

export function renderBriefingCard(map, { theme = 'light' } = {}) {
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
  // Basit kontur rozeti (logo)
  g.save();
  g.translate(pad + 26, pad + 34);
  g.strokeStyle = T.muted; g.lineWidth = 2.4;
  g.beginPath(); g.ellipse(0, 0, 22, 18, -0.25, 0, Math.PI * 2); g.stroke();
  g.strokeStyle = T.accent; g.lineWidth = 2.6;
  g.beginPath(); g.ellipse(1, -1, 13, 10, -0.2, 0, Math.PI * 2); g.stroke();
  g.fillStyle = T.accent; g.beginPath(); g.arc(2, -1, 4, 0, Math.PI * 2); g.fill();
  g.restore();

  g.fillStyle = T.text;
  g.font = '700 38px "Barlow", "Inter", system-ui, sans-serif';
  g.textAlign = 'left'; g.textBaseline = 'alphabetic';
  g.fillText(fitText(g, map.name || map.id, 980), pad + 66, pad + 38);

  const startLabel = map.entry ? 'Kıyı girişi' : 'Tekne dalışı';
  const regionLabel = M.regionLabel(map.region);
  const sub = `${regionLabel}  ·  ${map.kind || 'Dalış noktası'}  ·  ${startLabel}  ·  ${map.size} × ${map.size} m`;
  g.fillStyle = T.muted;
  g.font = '500 19px "Inter", system-ui, sans-serif';
  g.fillText(sub, pad + 66, pad + 68);

  g.textAlign = 'right';
  g.fillStyle = T.accent;
  g.font = '700 18px "Barlow Condensed", "Inter", sans-serif';
  g.fillText(`${APP_NAME.toUpperCase()} · DALIŞ BRİFİNGİ`, W - pad, pad + 32);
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
  const startDepth = map.entry
    ? -M.baseHeight(map, map.entry.x, map.entry.z)
    : -M.baseHeight(map, map.boat.x, map.boat.z);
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

  // 2) Harita açıklaması (varsa)
  if (map.description?.trim()) {
    g.font = '500 15.5px "Inter", sans-serif';
    const descLines = wrapText(g, map.description, rw - 28, 2);
    const descH = 18 + descLines.length * 22;
    g.fillStyle = T.cardAlt; g.strokeStyle = T.border; g.lineWidth = 1;
    roundRect(g, rx, ry, rw, descH, 10); g.fill(); g.stroke();
    g.fillStyle = T.text;
    descLines.forEach((ln, i) => g.fillText(ln, rx + 14, ry + 24 + i * 22));
    ry += descH + 16;
  }

  // 3) Derinlik Kesit Profili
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

/**
 * Sayfa 2: Haritada görülebilecek canlılar kartı (1920×1080, gerçek su altı fotoğraflarıyla).
 */
export async function renderBriefingSpeciesCard(map, { theme = 'light' } = {}) {
  const T = THEMES[theme] || THEMES.light;
  const isLight = theme !== 'dark';
  const W = 1920, H = 1080, pad = 44;
  const cv = document.createElement('canvas');
  cv.width = W; cv.height = H;
  const g = cv.getContext('2d');

  g.fillStyle = T.bg;
  g.fillRect(0, 0, W, H);

  // Beklenen türler: gündüz + yalnızca gece öne çıkanlar (16'dan fazlaysa yerleşik/önemli türleri kaybetmeden seç)
  const ex = expectedSpecies(map);
  const dayIds = new Set(ex.day.map((s) => s.id));
  const allExpected = [
    ...ex.day.map((s) => ({ ...s, nightOnly: false })),
    ...ex.night.filter((s) => !dayIds.has(s.id)).map((s) => ({ ...s, nightOnly: true })),
  ];
  let combined = allExpected;
  if (allExpected.length > 16) {
    // Önce dikkat çekici (koruma, zehirli, yerleşik, gece) türleri garanti et, kalan slotları sürülerle doldur
    const priority = (s) => (s.cautionKind === 'protect' ? 4 : s.kind === 'resident' ? 3 : s.nightOnly ? 2 : s.cautionKind === 'venom' ? 2 : 0);
    const picked = new Set(
      [...allExpected].sort((a, b) => priority(b) - priority(a)).slice(0, 16).map((s) => s.id),
    );
    combined = allExpected.filter((s) => picked.has(s.id)).slice(0, 16);
  }

  const photos = await Promise.all(combined.map((sp) => {
    const list = SPECIES_PHOTOS[sp.id];
    const file = Array.isArray(list) ? list[0]?.file : `images/species/wild/${sp.id}.webp`;
    return loadPhoto(file);
  }));

  // ---------------- ÜST BAŞLIK BANDI ----------------
  const headH = 82;
  g.save();
  g.translate(pad + 26, pad + 34);
  g.strokeStyle = T.muted; g.lineWidth = 2.4;
  g.beginPath(); g.ellipse(0, 0, 22, 18, -0.25, 0, Math.PI * 2); g.stroke();
  g.strokeStyle = T.accent; g.lineWidth = 2.6;
  g.beginPath(); g.ellipse(1, -1, 13, 10, -0.2, 0, Math.PI * 2); g.stroke();
  g.fillStyle = T.accent; g.beginPath(); g.arc(2, -1, 4, 0, Math.PI * 2); g.fill();
  g.restore();

  g.fillStyle = T.text;
  g.font = '700 38px "Barlow", "Inter", system-ui, sans-serif';
  g.textAlign = 'left'; g.textBaseline = 'alphabetic';
  g.fillText(fitText(g, `${map.name || map.id} · Görülebilecek Canlılar`, 1220), pad + 66, pad + 38);

  const eco = resolveEcosystem(map);
  const ecoName = ECOSYSTEMS[eco.region] || M.regionLabel(map.region);
  const subParts = [
    ecoName,
    allExpected.length > combined.length ? `Öne çıkan ${combined.length} / ${allExpected.length} tür` : `${combined.length} beklenen tür`,
    ex.night.length ? `Gece aktif: ${ex.night.length}` : '',
    combined.some((s) => s.invasive) ? 'İstilacı türler işaretli' : '',
  ].filter(Boolean);
  g.fillStyle = T.muted;
  g.font = '500 18px "Inter", system-ui, sans-serif';
  g.fillText(subParts.join('  ·  '), pad + 66, pad + 66);

  g.textAlign = 'right';
  g.fillStyle = T.accent;
  g.font = '700 18px "Barlow Condensed", "Inter", sans-serif';
  g.fillText(`${APP_NAME.toUpperCase()} · SAYFA 2 / 2`, W - pad, pad + 34);
  g.fillStyle = T.muted;
  g.font = '500 14px "Inter", sans-serif';
  g.fillText('Çevrimdışı Dalış Brifing Kartı', W - pad, pad + 58);
  g.textAlign = 'left';

  g.strokeStyle = T.border; g.lineWidth = 1.5;
  g.beginPath(); g.moveTo(pad, pad + headH); g.lineTo(W - pad, pad + headH); g.stroke();

  // ---------------- CANLI KART IZGARASI ----------------
  const topY = pad + headH + 20;
  const footH = 34;
  const gridW = W - pad * 2;
  const gridH = H - topY - pad - footH;

  if (!combined.length) {
    g.fillStyle = T.muted;
    g.font = '500 22px "Inter", sans-serif';
    g.fillText('Bu haritada kayıtlı beklenen tür bulunmuyor.', pad, topY + 60);
  } else {
    const n = combined.length;
    const cols = n <= 6 ? 3 : 4;
    const rows = Math.ceil(n / cols);
    const gap = rows >= 4 ? 14 : 18;
    const cw = (gridW - gap * (cols - 1)) / cols;
    const ch = (gridH - gap * (rows - 1)) / rows;
    const compact = rows >= 4;

    combined.forEach((sp, i) => {
      const col = i % cols, row = Math.floor(i / cols);
      const x = pad + col * (cw + gap);
      const y = topY + row * (ch + gap);

      // Kart gövdesi
      roundRect(g, x, y, cw, ch, 12);
      g.fillStyle = T.card; g.fill();
      g.strokeStyle = T.border; g.lineWidth = 1.25; g.stroke();

      const inner = compact ? 9 : 12;
      const photoH = Math.round(ch * (compact ? 0.55 : 0.57));
      const px = x + inner, py = y + inner, pw = cw - inner * 2;

      const photo = photos[i];
      if (photo) {
        drawCoverImage(g, photo, px, py, pw, photoH, 8);
      } else {
        roundRect(g, px, py, pw, photoH, 8);
        g.fillStyle = T.cardAlt; g.fill();
      }

      // Sağ üst fotoğraf üstü rozetler (Gece / İstilacı / Zehirli / Koruma)
      const badges = [];
      if (sp.nightOnly || sp.active === 'night') badges.push({ t: 'GECE', bg: '#1a2f4b', fg: '#9ce7ff' });
      if (sp.invasive) badges.push({ t: 'İSTİLACI', bg: '#8a4b00', fg: '#ffe0a3' });
      if (sp.cautionKind === 'venom') badges.push({ t: 'ZEHİRLİ', bg: '#8f1f24', fg: '#ffd4d6' });
      else if (sp.cautionKind === 'protect') badges.push({ t: 'KORUMA', bg: '#0f5c3e', fg: '#c8fae2' });
      let bx = px + pw - 8;
      g.font = '700 12px "Barlow Condensed", "Inter", sans-serif';
      for (const b of badges.slice(0, 2)) {
        const tw = g.measureText(b.t).width + 14;
        bx -= tw;
        roundRect(g, bx, py + 7, tw, 20, 5);
        g.fillStyle = b.bg; g.fill();
        g.fillStyle = b.fg; g.textAlign = 'center';
        g.fillText(b.t, bx + tw / 2, py + 21);
        g.textAlign = 'left';
        bx -= 5;
      }

      // Metin bloğu
      const tx = x + inner + 2;
      const tw = cw - inner * 2 - 4;
      let ty = py + photoH + (compact ? 20 : 24);

      g.fillStyle = T.text;
      g.font = `700 ${compact ? 19 : 21}px "Barlow", "Inter", sans-serif`;
      const nameStr = fitText(g, sp.name, tw * 0.58);
      g.fillText(nameStr, tx, ty);

      // Sağda derinlik & ortam
      g.textAlign = 'right';
      g.fillStyle = T.accent;
      g.font = `600 ${compact ? 12.5 : 13.5}px "Inter", sans-serif`;
      const metaR = [sp.habitatLabel, sp.depth ? `${sp.depth[0]}–${sp.depth[1]} m` : ''].filter(Boolean).join(' · ');
      g.fillText(metaR, x + cw - inner - 2, ty - 1);
      g.textAlign = 'left';

      ty += compact ? 16 : 18;
      g.fillStyle = T.muted;
      g.font = `italic 500 ${compact ? 12.5 : 13.5}px "Inter", sans-serif`;
      g.fillText(fitText(g, sp.latin + (sp.sizeCm ? `  ·  ${sp.sizeCm}` : ''), tw), tx, ty);

      ty += compact ? 18 : 21;
      g.fillStyle = isLight ? '#2a4152' : '#c6dae6';
      g.font = `400 ${compact ? 12.5 : 13.5}px "Inter", sans-serif`;
      const lines = wrapText(g, sp.note || sp.detail, tw, compact ? 2 : 3);
      const lh = compact ? 16 : 18;
      for (const ln of lines) {
        if (ty > y + ch - 8) break;
        g.fillText(ln, tx, ty);
        ty += lh;
      }
    });
  }

  // Alt bilgi satırı
  g.fillStyle = T.muted;
  g.font = '500 13px "Inter", sans-serif';
  g.fillText('Doğal fotoğraflar: iNaturalist (CC0 / CC BY / CC BY-SA) · Zehirli ve koruma altındaki türlere dokunmadan, mesafeyi koruyarak gözlemle.', pad, H - pad + 6);

  return cv;
}

function canvasToBlob(cv) {
  return new Promise((res) => cv.toBlob((b) => res(b), 'image/png'));
}

function printDataUrls(urls) {
  document.querySelectorAll('.ed-print-sheet').forEach((n) => n.remove());
  const imgs = urls.map((url, idx) => {
    const img = document.createElement('img');
    img.className = 'ed-print-sheet';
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
      const cur = wrap.querySelector('[data-bcp].on');
      const next = cur?.dataset.bcp === '1' ? '2' : '1';
      wrap.querySelector(`[data-bcp="${next}"]`)?.click();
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
 * İki sayfalık Brifing Kartı önizleme modalını açar (Sayfa 1: Harita & Rota, Sayfa 2: Canlılar).
 * Hem editörden (ctx.modal ile) hem Scuba Sim menüsünden (bağımsız) açılabilir.
 */
export function openBriefingCardModal(map, ctx = {}) {
  if (!map) return;
  let theme = 'light';
  let page = 1;
  const cache = new Map(); // `${page}:${theme}` -> { cv, url }
  const canShareFiles = !!(navigator.share && navigator.canShare);

  async function ensurePage(p, th) {
    const key = `${p}:${th}`;
    if (cache.has(key)) return cache.get(key);
    const cv = p === 1 ? renderBriefingCard(map, { theme: th }) : await renderBriefingSpeciesCard(map, { theme: th });
    const entry = { cv, url: cv.toDataURL('image/png') };
    cache.set(key, entry);
    return entry;
  }

  const first = renderBriefingCard(map, { theme });
  const firstEntry = { cv: first, url: first.toDataURL('image/png') };
  cache.set('1:light', firstEntry);

  const openModal = ctx.modal || openStandaloneModal;
  const notify = (msg, kind) => ctx.toast?.(msg, kind);

  openModal(`
    <div class="ed-bc-head">
      <div><h3>Dalış Brifing Kartı</h3><p>${esc(map.name)} · 2 sayfa · 1920×1080 PNG / A4 yatay PDF</p></div>
      <div class="ed-bc-toggles">
        <div class="ed-seg" id="edBcPage" role="tablist" aria-label="Brifing sayfası">
          <button type="button" data-bcp="1" class="on" role="tab" aria-selected="true">1 · Harita &amp; Rota</button>
          <button type="button" data-bcp="2" role="tab" aria-selected="false">2 · Canlılar</button>
        </div>
        <div class="ed-seg" id="edBcTheme" role="group" aria-label="Kart teması">
          <button type="button" data-bct="light" class="on">Açık</button>
          <button type="button" data-bct="dark">Koyu</button>
        </div>
      </div>
    </div>
    <div class="ed-bc-preview" id="edBcPreview"><img id="edBcImg" src="${firstEntry.url}" alt="${esc(map.name)} brifing kartı"></div>
    <div class="ed-actions ed-bc-acts">
      <button type="button" class="ed-go" data-a="download">${ico(ICON.download)}PNG indir</button>
      ${canShareFiles ? `<button type="button" class="ed-btn" data-a="share">${ico(ICON.share)}Paylaş</button>` : ''}
      <button type="button" class="ed-btn" data-a="print">${ico(ICON.print)}2 Sayfa Yazdır / PDF</button>
      <button type="button" class="ed-btn" data-close>Kapat</button>
    </div>`, (md) => {
    const imgEl = md.querySelector('#edBcImg');
    const previewEl = md.querySelector('#edBcPreview');
    let reqSeq = 0;

    async function refresh() {
      const seq = ++reqSeq;
      md.classList.toggle('ed-bc-light', theme === 'light');
      md.querySelectorAll('[data-bcp]').forEach((b) => {
        const on = +b.dataset.bcp === page;
        b.classList.toggle('on', on);
        b.setAttribute('aria-selected', on ? 'true' : 'false');
      });
      md.querySelectorAll('[data-bct]').forEach((b) => b.classList.toggle('on', b.dataset.bct === theme));
      const entry = await ensurePage(page, theme);
      if (seq !== reqSeq) return;
      imgEl.src = entry.url;
      imgEl.alt = `${map.name} · ${page === 1 ? 'Harita ve rota brifing kartı' : 'Görülebilecek canlılar kartı'}`;
    }

    // 2. sayfayı arka planda hazırla
    ensurePage(2, theme).catch(() => {});

    md.querySelectorAll('[data-bcp]').forEach((b) => {
      b.onclick = () => { const p = +b.dataset.bcp; if (p !== page) { page = p; refresh(); } };
    });
    md.querySelectorAll('[data-bct]').forEach((b) => {
      b.onclick = () => { const th = b.dataset.bct; if (th !== theme) { theme = th; refresh(); } };
    });

    // Mobilde yatay kaydırma ile Sayfa 1 ↔ Sayfa 2 geçişi
    let start = null;
    previewEl.addEventListener('pointerdown', (e) => { if (e.pointerType === 'touch') start = { ...viewPoint(e), id: e.pointerId }; });
    previewEl.addEventListener('pointerup', (e) => {
      if (!start || e.pointerId !== start.id) return;
      const { x, y } = viewPoint(e), dx = x - start.x, dy = y - start.y;
      start = null;
      if (Math.abs(dx) > 48 && Math.abs(dx) > Math.abs(dy) * 1.3) {
        page = page === 1 ? 2 : 1;
        refresh();
      }
    });

    md.querySelector('[data-a="download"]').onclick = async () => {
      const entry = await ensurePage(page, theme);
      const blob = await canvasToBlob(entry.cv);
      const fname = page === 1 ? `${map.id}-brifing.png` : `${map.id}-canlilar.png`;
      const a = document.createElement('a');
      a.href = URL.createObjectURL(blob);
      a.download = fname;
      a.click();
      setTimeout(() => URL.revokeObjectURL(a.href), 1500);
      notify(`${fname} indirildi`, 'good');
    };
    const shareBtn = md.querySelector('[data-a="share"]');
    if (shareBtn) {
      shareBtn.onclick = async () => {
        try {
          const [p1, p2] = await Promise.all([ensurePage(1, theme), ensurePage(2, theme)]);
          const [b1, b2] = await Promise.all([canvasToBlob(p1.cv), canvasToBlob(p2.cv)]);
          const files = [
            new File([b1], `${map.id}-brifing.png`, { type: 'image/png' }),
            new File([b2], `${map.id}-canlilar.png`, { type: 'image/png' }),
          ];
          if (navigator.canShare({ files })) {
            await navigator.share({ title: `${map.name} · Dalış Brifingi`, files });
            return;
          }
        } catch (err) {
          if (err?.name === 'AbortError') return;
        }
        md.querySelector('[data-a="download"]').click();
      };
    }
    md.querySelector('[data-a="print"]').onclick = async () => {
      const [p1, p2] = await Promise.all([ensurePage(1, theme), ensurePage(2, theme)]);
      printDataUrls([p1.url, p2.url]);
    };
  }, 'ed-bc-modal ed-bc-light');
}
