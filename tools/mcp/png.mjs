// Bağımlılıksız PNG kodlama/çözme (Node zlib). Yalnız taramasız (non-interlaced) 8/16 bit PNG okunur.
import zlib from 'node:zlib';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { execFileSync } from 'node:child_process';

const CRC = new Uint32Array(256).map((_, n) => { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; return c >>> 0; });
function crc32(buf) { let c = 0xffffffff; for (const b of buf) c = CRC[(c ^ b) & 0xff] ^ (c >>> 8); return (c ^ 0xffffffff) >>> 0; }
function chunk(type, data) {
  const len = Buffer.alloc(4); len.writeUInt32BE(data.length);
  const td = Buffer.concat([Buffer.from(type, 'ascii'), data]);
  const crc = Buffer.alloc(4); crc.writeUInt32BE(crc32(td));
  return Buffer.concat([len, td, crc]);
}

/** RGBA (Uint8 / Uint8Clamped) → PNG Buffer */
export function encodePNG(width, height, rgba) {
  const raw = Buffer.alloc((width * 4 + 1) * height);
  for (let y = 0; y < height; y++) {
    raw[y * (width * 4 + 1)] = 0;
    Buffer.from(rgba.buffer, rgba.byteOffset + y * width * 4, width * 4).copy(raw, y * (width * 4 + 1) + 1);
  }
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(width, 0); ihdr.writeUInt32BE(height, 4);
  ihdr[8] = 8; ihdr[9] = 6; ihdr[10] = 0; ihdr[11] = 0; ihdr[12] = 0;
  return Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), chunk('IHDR', ihdr), chunk('IDAT', zlib.deflateSync(raw, { level: 6 })), chunk('IEND', Buffer.alloc(0))]);
}

/** PNG Buffer → { width, height, rgba: Uint8ClampedArray } */
export function decodePNG(buf) {
  if (buf.readUInt32BE(0) !== 0x89504e47) throw new Error('PNG değil (JPEG ise önce PNG\'ye çevir: sips -s format png girdi.jpg --out cikti.png)');
  let p = 8, width = 0, height = 0, depth = 8, ctype = 0, interlace = 0, plte = null;
  const idat = [];
  while (p < buf.length) {
    const len = buf.readUInt32BE(p), type = buf.toString('ascii', p + 4, p + 8), data = buf.subarray(p + 8, p + 8 + len);
    if (type === 'IHDR') { width = data.readUInt32BE(0); height = data.readUInt32BE(4); depth = data[8]; ctype = data[9]; interlace = data[12]; }
    else if (type === 'PLTE') plte = data;
    else if (type === 'IDAT') idat.push(data);
    else if (type === 'IEND') break;
    p += 12 + len;
  }
  if (interlace) throw new Error('Taramalı (interlaced) PNG desteklenmiyor; görüntüyü yeniden kaydet.');
  if (depth !== 8 && depth !== 16) throw new Error(`${depth} bit PNG desteklenmiyor (8 ya da 16 bit olmalı).`);
  const ch = { 0: 1, 2: 3, 3: 1, 4: 2, 6: 4 }[ctype];
  if (!ch) throw new Error('Bilinmeyen PNG renk tipi.');
  const bps = depth / 8, bpp = ch * bps, stride = width * bpp;
  const raw = zlib.inflateSync(Buffer.concat(idat));
  const out = Buffer.alloc(stride * height);
  for (let y = 0; y < height; y++) {
    const f = raw[y * (stride + 1)], src = y * (stride + 1) + 1, dst = y * stride;
    for (let x = 0; x < stride; x++) {
      const a = x >= bpp ? out[dst + x - bpp] : 0, b = y ? out[dst - stride + x] : 0, c = x >= bpp && y ? out[dst - stride + x - bpp] : 0;
      let v = raw[src + x];
      if (f === 1) v += a; else if (f === 2) v += b; else if (f === 3) v += (a + b) >> 1;
      else if (f === 4) { const pp = a + b - c, pa = Math.abs(pp - a), pb = Math.abs(pp - b), pc = Math.abs(pp - c); v += pa <= pb && pa <= pc ? a : pb <= pc ? b : c; }
      out[dst + x] = v & 0xff;
    }
  }
  const rgba = new Uint8ClampedArray(width * height * 4);
  for (let i = 0; i < width * height; i++) {
    const o = i * bpp, s = (k) => out[o + k * bps];
    let r, g, b, a = 255;
    if (ctype === 0 || ctype === 4) { r = g = b = s(0); if (ctype === 4) a = s(1); }
    else if (ctype === 3) { const idx = out[o]; r = plte[idx * 3]; g = plte[idx * 3 + 1]; b = plte[idx * 3 + 2]; }
    else { r = s(0); g = s(1); b = s(2); if (ctype === 6) a = s(3); }
    rgba[i * 4] = r; rgba[i * 4 + 1] = g; rgba[i * 4 + 2] = b; rgba[i * 4 + 3] = a;
  }
  return { width, height, rgba };
}

/** PNG Buffer → { width, height, gray: Float32Array (0..1 parlaklık) } */
export function decodePNGGray(buf) {
  const { width, height, rgba } = decodePNG(buf);
  const gray = new Float32Array(width * height);
  for (let i = 0; i < width * height; i++) gray[i] = (0.299 * rgba[i * 4] + 0.587 * rgba[i * 4 + 1] + 0.114 * rgba[i * 4 + 2]) / 255;
  return { width, height, gray };
}

/**
 * Herhangi bir görüntü dosyasını (PNG, JPEG, WebP, HEIC...) RGBA olarak okur. PNG doğrudan çözülür;
 * diğerleri önce macOS sips ya da ffmpeg ile geçici PNG'ye çevrilir.
 */
export function readImageRGBA(file) {
  const buf = fs.readFileSync(file);
  if (buf.length > 8 && buf.readUInt32BE(0) === 0x89504e47) {
    try { return decodePNG(buf); } catch (e) { if (!/interlaced|bit PNG/.test(e.message)) throw e; }
  }
  const tmp = path.join(os.tmpdir(), `derinlik-img-${process.pid}-${Date.now()}.png`);
  const tries = [['sips', ['-s', 'format', 'png', file, '--out', tmp]], ['ffmpeg', ['-y', '-loglevel', 'error', '-i', file, '-pix_fmt', 'rgba', tmp]]];
  for (const [cmd, args] of tries) {
    try {
      execFileSync(cmd, args, { stdio: 'ignore', timeout: 60000 });
      if (fs.existsSync(tmp)) { try { return decodePNG(fs.readFileSync(tmp)); } catch { /* sips 16 bit/interlace: sıradakini dene */ } finally { fs.rmSync(tmp, { force: true }); } }
    } catch { /* araç yok */ }
  }
  throw new Error(`Görüntü okunamadı: ${file}. PNG'ye çevirip tekrar dene (sips ya da ffmpeg bulunamadı).`);
}
