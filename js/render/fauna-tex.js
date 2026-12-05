// Prosedürel Canvas2D deniz canlısı dokuları (harici resim dosyası gerektirmez, tür başına tek kez üretilir).
// UV eşlemesi: u = 0 (burun/ön) → 1 (kuyruk/arka), v = 0 (sırt/üst) → 1 (karın/alt)
// Vatoz / kaplumbağa / ahtapot üst görünümlerinde u = 0..1 (ön→arka), v = 0..1 (merkez→kenar).
import * as THREE from 'three';
import { ALL_SPECIES } from './species.js';

const CACHE = new Map();

function hash(n) {
  const x = Math.sin(n * 127.1 + 311.7) * 43758.5453;
  return x - Math.floor(x);
}

function drawScales(ctx, W, H, alpha = 0.09) {
  ctx.save();
  ctx.strokeStyle = `rgba(255,255,255,${alpha})`;
  ctx.lineWidth = 0.9;
  const rx = 7, ry = 6;
  for (let row = 1; row < H / ry; row++) {
    const off = (row % 2) * (rx * 0.5);
    for (let col = 2; col < W / rx - 2; col++) {
      const cx = col * rx + off, cy = row * ry;
      ctx.beginPath();
      ctx.arc(cx, cy, rx * 0.52, -Math.PI * 0.42, Math.PI * 0.42);
      ctx.stroke();
    }
  }
  ctx.restore();
}

function drawGillAndEye(ctx, W, H, eyeCol, eyeSize = 0.065, eyeX = 0.14, eyeY = 0.40) {
  // Solungaç kapağı yayı
  ctx.save();
  ctx.strokeStyle = 'rgba(10,14,20,0.34)';
  ctx.lineWidth = 2.2;
  ctx.beginPath();
  ctx.arc(W * (eyeX + 0.06), H * 0.52, H * 0.30, -0.75, 0.85);
  ctx.stroke();

  // Göz (iris + bebek + parlak nokta)
  const ex = W * eyeX, ey = H * eyeY, er = H * eyeSize;
  ctx.fillStyle = 'rgba(0,0,0,0.35)';
  ctx.beginPath(); ctx.arc(ex, ey, er * 1.18, 0, Math.PI * 2); ctx.fill();
  ctx.fillStyle = eyeCol || '#d8c474';
  ctx.beginPath(); ctx.arc(ex, ey, er, 0, Math.PI * 2); ctx.fill();
  ctx.fillStyle = '#090b0f';
  ctx.beginPath(); ctx.arc(ex, ey, er * 0.56, 0, Math.PI * 2); ctx.fill();
  ctx.fillStyle = 'rgba(255,255,255,0.82)';
  ctx.beginPath(); ctx.arc(ex - er * 0.24, ey - er * 0.24, er * 0.22, 0, Math.PI * 2); ctx.fill();
  ctx.restore();
}

function paintSpecies(ctx, W, H, sp) {
  const tx = sp.tex;
  // 1. Temel sırt→yan→karın geçişi (countershading)
  const g = ctx.createLinearGradient(0, 0, 0, H);
  g.addColorStop(0.0, tx.back);
  g.addColorStop(0.28, tx.back);
  g.addColorStop(0.56, tx.mid);
  g.addColorStop(0.86, tx.belly);
  g.addColorStop(1.0, tx.belly);
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, W, H);

  // Hafif yan çizgi parlaması
  const sheen = ctx.createLinearGradient(0, H * 0.3, 0, H * 0.72);
  sheen.addColorStop(0, 'rgba(255,255,255,0)');
  sheen.addColorStop(0.5, 'rgba(255,255,255,0.14)');
  sheen.addColorStop(1, 'rgba(255,255,255,0)');
  ctx.fillStyle = sheen;
  ctx.fillRect(0, H * 0.3, W, H * 0.42);

  // 2. Türe özgü karakteristik desenler
  const pat = tx.pattern;
  if (pat === 'chromis') {
    // Koyu pullar + üstte ince mavi parlama (yavru/erişkin dokusu)
    drawScales(ctx, W, H, 0.11);
    ctx.fillStyle = 'rgba(54,132,235,0.22)';
    ctx.fillRect(0, 0, W, H * 0.26);
    drawGillAndEye(ctx, W, H, tx.eye, 0.08, 0.16, 0.42);
  } else if (pat === 'karagoz') {
    // Ense siyah bandı + kuyruk sapında kalın siyah halka
    drawScales(ctx, W, H, 0.12);
    ctx.fillStyle = tx.accent;
    ctx.fillRect(W * 0.22, 0, W * 0.095, H * 0.76);
    ctx.fillRect(W * 0.77, H * 0.08, W * 0.11, H * 0.84);
    // Hafif altın ince yatay izler
    ctx.fillStyle = 'rgba(220,196,110,0.18)';
    for (let k = 0; k < 5; k++) ctx.fillRect(W * 0.32, H * (0.3 + k * 0.08), W * 0.44, 2);
    drawGillAndEye(ctx, W, H, tx.eye, 0.072, 0.14, 0.40);
  } else if (pat === 'sargoz') {
    drawScales(ctx, W, H, 0.12);
    ctx.fillStyle = 'rgba(30,38,48,0.48)';
    for (let k = 0; k < 6; k++) ctx.fillRect(W * (0.28 + k * 0.08), 0, W * 0.025, H * 0.66);
    // Kuyruk sapında belirgin siyah benek
    ctx.fillStyle = '#12151a';
    ctx.beginPath(); ctx.ellipse(W * 0.82, H * 0.46, W * 0.045, H * 0.22, 0, 0, Math.PI * 2); ctx.fill();
    drawGillAndEye(ctx, W, H, tx.eye, 0.07, 0.14, 0.40);
  } else if (pat === 'sarpa') {
    drawScales(ctx, W, H, 0.10);
    // 10-11 altın-sarı yatay şerit
    ctx.fillStyle = tx.accent;
    for (let k = 0; k < 9; k++) {
      const y = H * (0.16 + k * 0.072);
      ctx.fillRect(W * 0.18, y, W * 0.72, 3.2);
    }
    drawGillAndEye(ctx, W, H, tx.eye, 0.07, 0.14, 0.42);
  } else if (pat === 'kupa') {
    drawScales(ctx, W, H, 0.09);
    ctx.fillStyle = 'rgba(218,200,112,0.38)';
    for (let k = 0; k < 4; k++) ctx.fillRect(W * 0.2, H * (0.34 + k * 0.08), W * 0.68, 2.2);
    drawGillAndEye(ctx, W, H, tx.eye, 0.095, 0.15, 0.42);
  } else if (pat === 'gelin') {
    // Turuncu zikzak yan şerit + solungaç arkası koyu mavi nokta
    ctx.strokeStyle = tx.accent;
    ctx.lineWidth = H * 0.11;
    ctx.lineJoin = 'round';
    ctx.beginPath();
    ctx.moveTo(W * 0.16, H * 0.48);
    for (let k = 0; k <= 14; k++) {
      const x = W * (0.18 + (k / 14) * 0.74);
      const y = H * (0.48 + (k % 2 ? -0.08 : 0.08));
      ctx.lineTo(x, y);
    }
    ctx.stroke();
    ctx.fillStyle = '#182b5c';
    ctx.beginPath(); ctx.ellipse(W * 0.30, H * 0.56, W * 0.032, H * 0.09, 0, 0, Math.PI * 2); ctx.fill();
    drawGillAndEye(ctx, W, H, tx.eye, 0.068, 0.13, 0.38);
  } else if (pat === 'gun') {
    // Mavi-kırmızı dikey süs bantları (göğüs arkası parlak mavi şerit)
    ctx.fillStyle = tx.accent2;
    ctx.fillRect(W * 0.28, H * 0.1, W * 0.06, H * 0.78);
    ctx.fillStyle = tx.accent;
    for (let k = 0; k < 9; k++) ctx.fillRect(W * (0.38 + k * 0.055), H * 0.08, W * 0.022, H * 0.62);
    // Kafa üstü mavi kıvrımlar
    ctx.strokeStyle = tx.accent2;
    ctx.lineWidth = 3;
    ctx.beginPath(); ctx.moveTo(W * 0.05, H * 0.35); ctx.quadraticCurveTo(W * 0.16, H * 0.55, W * 0.25, H * 0.45); ctx.stroke();
    drawGillAndEye(ctx, W, H, tx.eye, 0.072, 0.13, 0.38);
  } else if (pat === 'kardinal') {
    drawScales(ctx, W, H, 0.08);
    drawGillAndEye(ctx, W, H, '#221414', 0.115, 0.17, 0.44);
    // Gözden geçen ikonik çift beyaz çizgi
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(W * 0.10, H * 0.36, W * 0.14, 2.5);
    ctx.fillRect(W * 0.10, H * 0.51, W * 0.14, 2.5);
  } else if (pat === 'mottle') {
    drawScales(ctx, W, H, 0.08);
    for (let k = 0; k < 65; k++) {
      ctx.fillStyle = k % 2 ? 'rgba(38,35,20,0.34)' : 'rgba(215,210,165,0.22)';
      ctx.beginPath();
      ctx.ellipse(W * (0.15 + hash(k * 3) * 0.75), H * (0.1 + hash(k * 7) * 0.72), 6 + hash(k) * 10, 4 + hash(k * 5) * 6, 0, 0, Math.PI * 2);
      ctx.fill();
    }
    drawGillAndEye(ctx, W, H, tx.eye, 0.075, 0.14, 0.40);
  } else if (pat === 'balon') {
    // Gümüş parlak yan şerit + koyu benekli zeytin sırt
    const sg = ctx.createLinearGradient(0, H * 0.44, 0, H * 0.72);
    sg.addColorStop(0, '#c0cfd8'); sg.addColorStop(0.5, '#f5fafd'); sg.addColorStop(1, '#d8e3e8');
    ctx.fillStyle = sg;
    ctx.fillRect(0, H * 0.46, W, H * 0.24);
    ctx.fillStyle = tx.accent;
    for (let k = 0; k < 70; k++) {
      const bx = W * (0.08 + hash(k * 11) * 0.84);
      const by = H * (0.04 + hash(k * 17) * 0.38);
      ctx.beginPath(); ctx.arc(bx, by, 2.2 + hash(k * 5) * 3.5, 0, Math.PI * 2); ctx.fill();
    }
    drawGillAndEye(ctx, W, H, tx.eye, 0.078, 0.15, 0.38);
  } else if (pat === 'lionfish') {
    // Keskin bordo-kahve & krem dikey zebra bantları
    ctx.fillStyle = tx.accent;
    ctx.fillRect(0, 0, W, H);
    for (let k = 0; k < 11; k++) {
      ctx.fillStyle = k % 2 === 0 ? tx.back : tx.mid;
      const x = W * (0.04 + k * 0.088);
      ctx.fillRect(x, 0, W * (k % 2 === 0 ? 0.048 : 0.03), H);
    }
    // Göz üstü koyu bant
    ctx.fillStyle = '#3d0e0b';
    ctx.fillRect(W * 0.11, 0, W * 0.055, H);
    drawGillAndEye(ctx, W, H, tx.eye, 0.08, 0.14, 0.38);
  } else if (pat === 'kulah') {
    // İnce mavi benek/çizgi sırası + gümüş yan
    ctx.fillStyle = tx.accent;
    for (let k = 0; k < 22; k++) {
      ctx.beginPath();
      ctx.ellipse(W * (0.18 + k * 0.036), H * 0.32, 3, 1.8, 0, 0, Math.PI * 2);
      ctx.fill();
    }
    drawGillAndEye(ctx, W, H, tx.eye, 0.072, 0.24, 0.42);
  } else if (pat === 'iskaroz') {
    drawScales(ctx, W, H, 0.15);
    // Kırmızı gövdede gri ense eyeri + kuyruk sapında parlak sarı leke
    ctx.fillStyle = tx.accent2;
    ctx.beginPath(); ctx.ellipse(W * 0.34, H * 0.36, W * 0.14, H * 0.32, -0.2, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = tx.accent;
    ctx.beginPath(); ctx.ellipse(W * 0.78, H * 0.42, W * 0.09, H * 0.22, 0, 0, Math.PI * 2); ctx.fill();
    drawGillAndEye(ctx, W, H, tx.eye, 0.075, 0.14, 0.38);
  } else if (pat === 'barakuda') {
    drawScales(ctx, W, H, 0.08);
    // Sırtta 16 koyu dikey çubuk
    ctx.fillStyle = 'rgba(28,42,56,0.58)';
    for (let k = 0; k < 16; k++) ctx.fillRect(W * (0.20 + k * 0.045), 0, W * 0.018, H * 0.44);
    drawGillAndEye(ctx, W, H, tx.eye, 0.08, 0.14, 0.40);
  } else if (pat === 'akya') {
    drawScales(ctx, W, H, 0.08);
    // Gözden enseye uzanan koyu çapraz şerit + sarı yan çizgi
    ctx.strokeStyle = tx.accent2;
    ctx.lineWidth = 8;
    ctx.beginPath(); ctx.moveTo(W * 0.07, H * 0.50); ctx.lineTo(W * 0.25, H * 0.12); ctx.stroke();
    ctx.fillStyle = 'rgba(208,168,58,0.45)';
    ctx.fillRect(W * 0.18, H * 0.42, W * 0.72, H * 0.10);
    drawGillAndEye(ctx, W, H, tx.eye, 0.072, 0.13, 0.40);
  } else if (pat === 'orfoz') {
    drawScales(ctx, W, H, 0.10);
    // Zeytin-kahve gövdede karakteristik krem-sarı mermer lekeler
    for (let k = 0; k < 55; k++) {
      ctx.fillStyle = k % 3 === 0 ? 'rgba(235,222,162,0.52)' : 'rgba(182,162,102,0.34)';
      ctx.beginPath();
      ctx.ellipse(W * (0.16 + hash(k * 9) * 0.74), H * (0.14 + hash(k * 13) * 0.64), 5 + hash(k * 2) * 11, 4 + hash(k * 4) * 7, hash(k) * 2, 0, Math.PI * 2);
      ctx.fill();
    }
    // Yanakta iki koyu eğik çizgi
    ctx.strokeStyle = 'rgba(24,20,12,0.45)';
    ctx.lineWidth = 3;
    ctx.beginPath(); ctx.moveTo(W * 0.12, H * 0.56); ctx.lineTo(W * 0.24, H * 0.72); ctx.stroke();
    drawGillAndEye(ctx, W, H, tx.eye, 0.068, 0.13, 0.36);
  } else if (pat === 'moray') {
    // Koyu kahve üstünde sarı leopar/çiçek ağı (Muraena helena)
    for (let k = 0; k < 110; k++) {
      const bx = W * hash(k * 7 + 1), by = H * hash(k * 13 + 3);
      const r = 3.5 + hash(k * 5) * 6.5;
      ctx.fillStyle = tx.accent;
      ctx.beginPath(); ctx.ellipse(bx, by, r * 1.25, r * 0.85, hash(k) * 3, 0, Math.PI * 2); ctx.fill();
      ctx.fillStyle = tx.back;
      ctx.beginPath(); ctx.arc(bx, by, r * 0.42, 0, Math.PI * 2); ctx.fill();
    }
    drawGillAndEye(ctx, W, H, tx.eye, 0.09, 0.075, 0.36);
  } else if (pat === 'octopus') {
    // Benekli, dokulu ahtapot derisi
    for (let k = 0; k < 120; k++) {
      ctx.fillStyle = k % 2 ? 'rgba(65,34,24,0.34)' : 'rgba(225,195,168,0.28)';
      ctx.beginPath();
      ctx.ellipse(W * hash(k * 5 + 2), H * hash(k * 11 + 1), 3 + hash(k * 3) * 9, 2.5 + hash(k * 7) * 6, hash(k) * 3, 0, Math.PI * 2);
      ctx.fill();
    }
  } else if (pat === 'scorpion') {
    // Kırmızı-turuncu-kahve kamufle lekeleri + koyu benekler
    for (let k = 0; k < 85; k++) {
      ctx.fillStyle = k % 3 === 0 ? 'rgba(62,20,14,0.48)' : k % 3 === 1 ? 'rgba(240,140,86,0.36)' : 'rgba(235,215,170,0.22)';
      ctx.beginPath();
      ctx.ellipse(W * hash(k * 7 + 3), H * hash(k * 11 + 5), 4 + hash(k * 2) * 10, 3 + hash(k * 5) * 7, hash(k) * 3, 0, Math.PI * 2);
      ctx.fill();
    }
    drawGillAndEye(ctx, W, H, tx.eye, 0.085, 0.15, 0.34);
  } else if (pat === 'ray') {
    // Kum-kahve üst yüzeyde yumuşak benekli doku
    for (let k = 0; k < 90; k++) {
      ctx.fillStyle = k % 2 ? 'rgba(56,48,34,0.25)' : 'rgba(182,168,136,0.22)';
      ctx.beginPath();
      ctx.arc(W * hash(k * 3 + 1), H * hash(k * 9 + 2), 3 + hash(k * 7) * 8, 0, Math.PI * 2);
      ctx.fill();
    }
  } else if (pat === 'lobster') {
    // Bölümlü kırmızı-kahve kabuk + sarı sırt benekleri
    ctx.strokeStyle = 'rgba(42,12,6,0.5)';
    ctx.lineWidth = 3;
    for (let k = 1; k < 7; k++) {
      ctx.beginPath(); ctx.moveTo(W * (0.28 + k * 0.095), 0); ctx.lineTo(W * (0.28 + k * 0.095), H); ctx.stroke();
    }
    ctx.fillStyle = tx.accent;
    for (let k = 0; k < 18; k++) {
      ctx.beginPath(); ctx.arc(W * (0.12 + hash(k * 5) * 0.78), H * (0.22 + hash(k * 9) * 0.56), 3.2, 0, Math.PI * 2); ctx.fill();
    }
  } else if (pat === 'squid') {
    // Yarı saydam krem-pembe manto + kromatofor noktacıkları
    for (let k = 0; k < 110; k++) {
      ctx.fillStyle = k % 2 ? 'rgba(168,68,84,0.34)' : 'rgba(255,240,235,0.26)';
      ctx.beginPath(); ctx.arc(W * hash(k * 5 + 1), H * hash(k * 7 + 3), 1.5 + hash(k * 3) * 3.2, 0, Math.PI * 2); ctx.fill();
    }
  } else if (pat === 'turtle') {
    // Caretta altıgen kabuk plakaları (scutes)
    ctx.strokeStyle = tx.accent;
    ctx.lineWidth = 4;
    const cols = 5, rows = 4, cw = W / cols, ch = H / rows;
    for (let r = 0; r <= rows; r++) for (let c = 0; c <= cols; c++) {
      const cx = (c + (r % 2) * 0.5) * cw, cy = r * ch;
      ctx.fillStyle = (r + c) % 2 ? 'rgba(122,88,44,0.42)' : 'rgba(84,60,30,0.42)';
      ctx.beginPath();
      for (let s = 0; s < 6; s++) {
        const a = (s / 6) * Math.PI * 2;
        const px = cx + Math.cos(a) * cw * 0.52, py = cy + Math.sin(a) * ch * 0.56;
        if (s === 0) ctx.moveTo(px, py); else ctx.lineTo(px, py);
      }
      ctx.closePath(); ctx.fill(); ctx.stroke();
    }
  } else {
    drawScales(ctx, W, H, 0.1);
    drawGillAndEye(ctx, W, H, tx.eye);
  }
}

/** Tür kimliğine göre önbellekli CanvasTexture döndürür. */
export function speciesTexture(id) {
  if (CACHE.has(id)) return CACHE.get(id);
  const sp = ALL_SPECIES[id];
  if (!sp || typeof document === 'undefined') return null;
  const W = 256, H = 128;
  const cv = document.createElement('canvas');
  cv.width = W; cv.height = H;
  const ctx = cv.getContext('2d');
  paintSpecies(ctx, W, H, sp);
  const tex = new THREE.CanvasTexture(cv);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.ClampToEdgeWrapping;
  tex.wrapT = THREE.ClampToEdgeWrapping;
  tex.anisotropy = 4;
  tex.needsUpdate = true;
  CACHE.set(id, tex);
  return tex;
}
