#!/usr/bin/env node
// Derinlik harita MCP sunucusu (stdio, bağımlılıksız). Agent'ların dalış haritalarını oluşturup düzenlemesi için.
// Haritalar <proje>/maps/<id>.json dosyalarıdır; oyun ve editör aynı dosyaları kullanır.
// Çalıştırma: node tools/mcp/derinlik-maps.mjs   (Claude Code bunu proje kökündeki .mcp.json ile başlatır)
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { encodePNG, decodePNGGray } from './png.mjs';
import * as REF from './refs.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const MAPS_DIR = path.join(ROOT, 'maps');
const GUIDES_DIR = path.join(path.dirname(fileURLToPath(import.meta.url)), 'guides');
fs.mkdirSync(MAPS_DIR, { recursive: true });

// Rehberler: guides/*.md. Araç (guide), kaynak (derinlik://rehber/<id>) ve hazır istem (prompts) olarak sunulur.
const GUIDE_TOPICS = [
  { id: 'genel', title: 'Genel kurallar, birimler, araçlar, tuzaklar', when: 'her harita işinden önce' },
  { id: 'uydu-cizim', title: 'Gerçek dalış noktası: uydu + çizim + bilinen derinlikler', when: 'birden çok kaynaktan (uydu görüntüsü, dalış merkezi çizimi) harita kurarken' },
  { id: 'izobat', title: 'Tek batimetri / izobat / deniz haritasından', when: 'eş derinlik eğrili tek bir görüntü varken' },
  { id: 'resif', title: 'Resif (banko), kaya tarlası, Posidonia, kıyı tarifleri', when: 'kaya kümesi, Posidonia, kara kurarken' },
  { id: 'doldurma', title: 'Zemin örtüsü, nesneler, su, tekne, rota, bitiş', when: 'zemin bittikten sonra' },
];
function guideText(id) {
  const g = GUIDE_TOPICS.find((t) => t.id === id);
  if (!g) throw new Error(`Bilinmeyen rehber: ${id}. Konular: ${GUIDE_TOPICS.map((t) => t.id).join(', ')}`);
  return fs.readFileSync(path.join(GUIDES_DIR, `${id}.md`), 'utf8');
}
const PROMPTS = [
  {
    name: 'harita-uydu-cizim', description: 'Gerçek bir dalış noktasını uydu görüntüsü + dalış merkezi çizimi (+ bilinen derinlikler) ile 1:1 kur.',
    arguments: [{ name: 'id', description: 'Harita kimliği (ör. kas-oasis)', required: true }, { name: 'gorseller', description: 'Görüntü dosya yolları ve ne oldukları', required: false }, { name: 'notlar', description: 'Bilinen derinlikler, tekne yeri, dalış rotası', required: false }],
    topics: ['genel', 'uydu-cizim', 'resif', 'doldurma'],
    task: (a) => `Görev: "${a.id}" kimlikli dalış noktası haritasını yukarıdaki rehberlere göre kur. Kaynaklar: ${a.gorseller || '(kullanıcıya sor)'}. Notlar: ${a.notlar || '-'}. Başlamadan önce görüntüleri incele ve çelişen noktalar için kullanıcıya seçenekli sorular sor.`,
  },
  {
    name: 'harita-izobat', description: 'Tek bir batimetri / izobat / deniz haritası görüntüsünden harita kur.',
    arguments: [{ name: 'id', description: 'Harita kimliği', required: true }, { name: 'gorsel', description: 'Görüntü dosya yolu', required: false }],
    topics: ['genel', 'izobat', 'resif', 'doldurma'],
    task: (a) => `Görev: "${a.id}" haritasını ${a.gorsel || 'verilen görüntü'} üzerinden yukarıdaki rehberlere göre kur.`,
  },
];

// Çekirdek (js/maps/core.js) dosya değişince yeniden yüklenir: sunucu yeniden başlatılmadan editördeki
// yeni alanlar (rota, yapılar...) korunur. Yeni araç tanımları için yine de istemciyi yeniden başlatmak gerekir.
const CORE = path.join(ROOT, 'js/maps/core.js');
let M = await import(pathToFileURL(CORE).href), coreStamp = fs.statSync(CORE).mtimeMs;
const SPECIES = path.join(ROOT, 'js/render/species.js');
let SP = await import(pathToFileURL(SPECIES).href), speciesStamp = fs.statSync(SPECIES).mtimeMs;
async function freshCore() {
  const t = fs.statSync(CORE).mtimeMs;
  if (t !== coreStamp) { M = await import(pathToFileURL(CORE).href + '?v=' + t); coreStamp = t; }
  const ts = fs.statSync(SPECIES).mtimeMs;
  if (ts !== speciesStamp) { SP = await import(pathToFileURL(SPECIES).href + '?v=' + ts); speciesStamp = ts; }
}

// ------------------------------------------------------------------ dosya işlemleri
const fileOf = (id) => {
  if (!M.ID_RE.test(id || '')) throw new Error(`Geçersiz harita kimliği "${id}". Küçük harf, rakam, - ve _ (ör. "kas-limani").`);
  return path.join(MAPS_DIR, `${id}.json`);
};
const safeSavePath = (raw) => {
  const resolved = path.resolve(ROOT, raw);
  const rel = path.relative(ROOT, resolved);
  if (!rel || rel.startsWith('..') || path.isAbsolute(rel)) throw new Error('save_path proje klasörü içinde olmalı.');
  return resolved;
};
function load(id) {
  const f = fileOf(id);
  if (!fs.existsSync(f)) throw new Error(`Harita bulunamadı: ${id}. list_maps ile mevcutları gör ya da create_map ile oluştur.`);
  return M.decode(JSON.parse(fs.readFileSync(f, 'utf8')));
}
function store(m) {
  const f = fileOf(m.id), tmp = f + '.tmp';
  fs.writeFileSync(tmp, JSON.stringify(M.encode(m)));
  fs.renameSync(tmp, f);
}

// Koordinat birimi: 'm' (metre, merkez orijin, +x doğu, +z güney), 'norm' (0..1 harita karesi: u sağ, v aşağı)
// ya da 'ref:<ad>' (register_image ile kaydedilmiş görüntünün pikseli: u sağa, v aşağı)
function refOf(m, units) {
  const name = units.slice(4), r = REF.loadRefs(MAPS_DIR, m.id)[name];
  if (!r) throw new Error(`Referans görüntü yok: "${name}". Önce register_image ile kaydet (kayıtlılar: ${Object.keys(REF.loadRefs(MAPS_DIR, m.id)).join(', ') || 'yok'}).`);
  return r;
}
const isRef = (u) => typeof u === 'string' && u.startsWith('ref:');
const P = (m, units, [a, b]) => (units === 'norm' ? M.fromNorm(m, a, b) : isRef(units) ? REF.pxToWorld(refOf(m, units).t, a, b) : [a, b]);
/** Uzunluk (yarıçap, genişlik, aralık) birim çevirisi */
const L = (m, units, v) => (v === undefined ? v : units === 'norm' ? v * m.size : isRef(units) ? v * REF.mPerPx(refOf(m, units).t) : v);
/** Yön vektörü (dx, dz) birim çevirisi: referansta dönüş de uygulanır */
function V(m, units, [dx, dz]) {
  if (units === 'norm') return [dx * m.size, dz * m.size];
  if (isRef(units)) { const t = refOf(m, units).t; return [t.a * dx - t.b * dz, t.b * dx + t.a * dz]; }
  return [dx, dz];
}
/** Pusula açısı: referans biriminde görüntüdeki (üstten saat yönü) açı pusulaya çevrilir */
const A = (m, units, d) => (d === undefined ? d : isRef(units) ? REF.imageAngleToCompass(refOf(m, units).t, d) : d);
function region(m, units, r) {
  if (!r) return undefined;
  if (units !== 'norm' && !isRef(units)) return r;
  if (r.circle) { const [x, z] = P(m, units, [r.circle.x, r.circle.z]); return { circle: { x, z, r: L(m, units, r.circle.r) } }; }
  if (r.rect) { const [x0, z0] = P(m, units, [r.rect.x0, r.rect.z0]); const [x1, z1] = P(m, units, [r.rect.x1, r.rect.z1]); return { rect: { x0, z0, x1, z1 } }; }
  if (r.polygon) return { polygon: r.polygon.map((p) => P(m, units, p)) };
  return r;
}

function summary(m, gridN = 0) {
  const st = M.stats(m), v = M.validate(m);
  const lines = [
    `Harita "${m.name}" (id: ${m.id}) — bölge: ${M.regionLabel(m.region)} · ${m.official ? 'RESMÎ (editörde kilitli, ana şifreyle kaydedilir)' : 'Çalışmalarım'} · tür: ${m.kind}`,
    `Boyut: ${m.size} × ${m.size} m, ızgara ${m.res}² (hücre ${(m.size / (m.res - 1)).toFixed(2)} m). x: ${-m.size / 2}..${m.size / 2} (batı→doğu), z: ${-m.size / 2}..${m.size / 2} (kuzey→güney).`,
    `Derinlik: ${st.minDepth} – ${st.maxDepth} m (ortalama ${st.meanDepth}). Kara: %${st.landPct}. Kaya zemin: %${st.rockPct}. Posidonia: %${st.seagrassPct}. Kum: ${M.SAND_TONES[m.terrain.sandTone || 'default']} (varsayılan)${(() => { if (!m.sand) return ''; const c = [0, 0, 0, 0, 0]; for (const v of m.sand) c[v]++; const t = m.sand.length; return c.slice(1).some((n) => n) ? '; boyalı: ' + M.SAND_IDS.map((id, i) => c[i + 1] ? `${id} %${Math.round(c[i + 1] / t * 100)}` : '').filter(Boolean).join(', ') : ''; })()}.`,
    `Nesneler (${st.objectTotal}): ${Object.entries(st.objects).map(([k, n]) => `${k} ${n}`).join(', ') || 'yok'}`,
    `Kayaları yamaca oturt: ${m.terrain.rocksFollowSlope === true ? 'açık' : 'kapalı'}`,
    `Su: ${JSON.stringify(m.water)}`,
    m.entry
      ? `Kıyı girişi: x ${m.entry.x}, z ${m.entry.z}, yön ${m.entry.heading}° (${(-M.baseHeight(m, m.entry.x, m.entry.z)).toFixed(1)} m su)${(() => { const s = M.entryStand(m); return s ? `; hazırlık karada x ${s.x.toFixed(1)}, z ${s.z.toFixed(1)}` : '; arkasında kara yok'; })()}. Tekne kullanılmaz. Uzak süs teknesi: ${M.hasFarBoat(m) ? 'var' : 'yok'}. Yaşam: ${JSON.stringify(m.life)}`
      : `${M.dropOf(m) ? (() => { const d = m.drop, P = M.boatPath(m, d, m.boat); return `Drop-off: bırakma x ${d.x}, z ${d.z}, baş ${d.heading}° (${(-M.baseHeight(m, d.x, d.z)).toFixed(1)} m su); tekne yolu ${P ? `${M.pathLength(P).toFixed(0)} m` : 'YOK'}. Alma noktası (tekne)`; })() : 'Tekne'}: x ${m.boat.x}, z ${m.boat.z}, baş yönü ${M.yawToHeading(m.boat.yaw)}° (pusula). Uzak süs teknesi: ${M.hasFarBoat(m) ? 'var' : 'yok'}. Yaşam: ${JSON.stringify(m.life)}`,
    m.route?.pts?.length ? `Rota (${m.route.pts.length} nokta${m.route.loop ? ', kapalı' : ''}): ${M.routeLegs(m).map((l) => `${l.i}) ${Math.round(l.brg)}° ${l.dist.toFixed(0)} m · zemin ${l.d1.toFixed(1)} m${l.b.n ? ` "${l.b.n}"` : ''}`).join(' · ') || 'tek nokta'}` : 'Rota: yok.',
    v.issues.length ? `Uyarılar: ${v.issues.join(' | ')}` : 'Doğrulama: sorun yok.',
  ];
  const refs = REF.loadRefs(MAPS_DIR, m.id);
  if (Object.keys(refs).length) lines.push(`Referans görüntüler (units "ref:<ad>"): ${Object.keys(refs).join(', ')}`);
  if (gridN > 1) {
    lines.push(`Derinlik örneklemi (${gridN}×${gridN}, satırlar kuzeyden güneye, sütunlar batıdan doğuya, metre):`);
    for (let j = 0; j < gridN; j++) {
      const row = [];
      for (let i = 0; i < gridN; i++) {
        const x = ((i + 0.5) / gridN - 0.5) * m.size, z = ((j + 0.5) / gridN - 0.5) * m.size;
        row.push((-M.baseHeight(m, x, z)).toFixed(1).padStart(5));
      }
      lines.push(row.join(' '));
    }
  }
  return lines.join('\n');
}

// ------------------------------------------------------------------ araç tanımları
const num = (d) => ({ type: 'number', description: d });
const str = (d) => ({ type: 'string', description: d });
const pt = { type: 'array', items: { type: 'number' }, minItems: 2, maxItems: 2 };
const UNITS = { type: 'string', description: "Koordinat birimi: 'm' metre (merkez orijin, +x doğu, +z güney; varsayılan), 'norm' 0..1 harita karesi (u sağa, v aşağı; üst = kuzey) ya da 'ref:<ad>' register_image ile kaydedilmiş görüntünün pikseli (u sağa, v aşağı; döndürülmüş/ölçeksiz görüntüde de doğru yere düşer). Uzunluklar (yarıçap, genişlik) de aynı birimde." };
const REGION = {
  type: 'object', description: 'İsteğe bağlı bölge; verilmezse tüm harita. Tam olarak birini ver: circle {x,z,r} | rect {x0,z0,x1,z1} | polygon [[x,z],...]',
  properties: { circle: { type: 'object', properties: { x: { type: 'number' }, z: { type: 'number' }, r: { type: 'number' } } }, rect: { type: 'object', properties: { x0: { type: 'number' }, z0: { type: 'number' }, x1: { type: 'number' }, z1: { type: 'number' } } }, polygon: { type: 'array', items: pt } },
};
const ID = str('Harita kimliği (maps/<id>.json)');
const buildTools = () => { const OBJ_TYPES = Object.keys(M.OBJECTS); return [
  {
    name: 'guide',
    description: 'Harita yapma rehberleri (markdown). Bir görüntüden ya da gerçek bir dalış noktasından harita kurmadan ÖNCE ilgili rehberi oku. Konular: ' + GUIDE_TOPICS.map((g) => `${g.id} (${g.title})`).join(', ') + '.',
    inputSchema: { type: 'object', properties: { topic: { type: 'string', enum: GUIDE_TOPICS.map((g) => g.id), description: 'Verilmezse konu listesi döner.' } } },
  },
  { name: 'list_maps', description: 'Kayıtlı dalış haritalarını listeler.', inputSchema: { type: 'object', properties: {} } },
  {
    name: 'get_map', description: 'Bir haritanın özeti: boyut, derinlik aralığı, katman kapsamı, nesne sayıları, su ve tekne ayarları, doğrulama uyarıları. grid ile kaba derinlik tablosu da döner.',
    inputSchema: { type: 'object', required: ['id'], properties: { id: ID, grid: num('Derinlik tablosu çözünürlüğü (ör. 12). 0 = yok.') } },
  },
  {
    name: 'create_map', description: `Yeni harita oluşturur ve kaydeder. Şablonlar: ${Object.entries(M.TEMPLATES).map(([k, v]) => `${k} (${v})`).join(', ')}. Bir görüntüden harita yapılacaksa template "flat" ve populate=false ile başla, sonra set_terrain_from_contours kullan.`,
    inputSchema: {
      type: 'object', required: ['id', 'name'], properties: {
        id: ID, name: str('Görünen ad'), size: num(`Kenar uzunluğu metre (${M.MIN_SIZE}–${M.MAX_SIZE}, varsayılan 200). Gerçek bölgeyi ölçekli kurarken bölgenin gerçek genişliğini kullan.`),
        depth: num('Şablonun temel derinliği (m, varsayılan 14)'), template: { type: 'string', enum: Object.keys(M.TEMPLATES) },
        populate: { type: 'boolean', description: 'Şablona göre başlangıç mercan/çayır ekle (varsayılan true)' },
        description: str('Kısa açıklama (menüde görünür)'), kind: str('Tür etiketi, ör. "Koy", "Resif", "Kıyı"'), overwrite: { type: 'boolean' },
        region: { type: 'string', enum: Object.keys(M.REGIONS), description: `Dalış bölgesi: ${Object.entries(M.REGIONS).map(([k, v]) => `${k}=${v}`).join(', ')}. Menüde ve editörde bu bölgenin altında görünür.` },
      },
    },
  },
  {
    name: 'set_terrain_from_contours',
    description: 'Zemini eş derinlik (izobat) eğrilerinden ve nokta derinliklerinden üretir. Eğri hücreleri sabitlenir, aradaki alan harmonik interpolasyonla düzgünce doldurulur. Batimetri haritası / izobat görüntüsünden harita kurmanın ana yolu: görüntüdeki her eğriyi nokta dizisi olarak (units "norm" ile görüntü koordinatında) ver. Kıyı çizgisi için depth 0, kara için negatif derinlik (ör. -2 = 2 m kara) kullan. Kapalı eğriler (ada, sığlık) için closed true.',
    inputSchema: {
      type: 'object', required: ['id'], properties: {
        id: ID, units: UNITS,
        contours: { type: 'array', items: { type: 'object', required: ['depth', 'points'], properties: { depth: num('Derinlik (m, pozitif)'), points: { type: 'array', items: pt }, closed: { type: 'boolean' } } } },
        spots: { type: 'array', items: { type: 'array', items: { type: 'number' }, minItems: 3, maxItems: 3 }, description: 'Nokta derinlikleri [[x, z, derinlik], ...] (haritadaki sondaj rakamları)' },
        smooth: num('Sonradan yumuşatma geçişi (0–6, varsayılan 2)'), region: REGION,
      },
    },
  },
  {
    name: 'set_terrain_from_image',
    description: 'Gri tonlu bir yükseklik/derinlik görüntüsünden (PNG, DEM benzeri) zemin üretir. Görüntü tüm haritaya yayılır (üst = kuzey). Renkli batimetri haritaları için bunun yerine set_terrain_from_contours kullan.',
    inputSchema: { type: 'object', required: ['id', 'image_path', 'min_depth', 'max_depth'], properties: { id: ID, image_path: str('PNG dosya yolu (mutlak ya da proje köküne göreli)'), min_depth: num('En sığ derinlik (m)'), max_depth: num('En derin derinlik (m)'), bright_is_shallow: { type: 'boolean', description: 'Açık renk sığ mı (varsayılan true)' }, smooth: num('Yumuşatma geçişi (varsayılan 1)') } },
  },
  {
    name: 'sculpt', description: 'Fırça işlemleri dizisi: raise/lower (amount metre), smooth/flatten (amount 0..1 karışım; flatten için target_depth), noise (amount metre pürüz), ramp (x,z → x2,z2 arasında radius genişliğinde düzgün eğim; from_depth → to_depth, amount 0..1 güç).',
    inputSchema: {
      type: 'object', required: ['id', 'ops'], properties: {
        id: ID, units: UNITS,
        ops: { type: 'array', items: { type: 'object', required: ['op', 'x', 'z', 'radius'], properties: { op: { type: 'string', enum: ['raise', 'lower', 'smooth', 'flatten', 'noise', 'ramp'] }, x: { type: 'number' }, z: { type: 'number' }, x2: num('ramp: bitiş x'), z2: num('ramp: bitiş z'), from_depth: num('ramp: başlangıç derinliği (m)'), to_depth: num('ramp: bitiş derinliği (m)'), radius: num('Yarıçap (metre; norm biriminde harita boyunun oranı)'), amount: { type: 'number' }, target_depth: { type: 'number' }, falloff: num('0..1 kenar yumuşaklığı (varsayılan 0.5)') } } },
      },
    },
  },
  {
    name: 'bend_terrain',
    description: 'Mevcut zemini derinlik iğnelerinden ve eş derinlik çizgilerinden geçecek şekilde büker; set_terrain_from_contours\'un aksine yereldir ve zeminin biçimini (kayalar, dalgalanma) korur. Dalgıcın bildiği derinlikler ("bu kayanın dibi 18 m") ya da sonradan düzeltilecek tek tük izobatlar için kullan. Birden çok işaret verilirse aradaki zemin derinlikler arasında yumuşakça akışır; tek işaret radius kadar etkiler. Editördeki Derinlik iğnesi / Eş derinlik çizgisi araçlarıyla aynıdır.',
    inputSchema: {
      type: 'object', required: ['id'], properties: {
        id: ID, units: UNITS,
        pins: { type: 'array', items: { type: 'array', items: { type: 'number' }, minItems: 3, maxItems: 3 }, description: 'Derinlik iğneleri [[x, z, derinlik], ...]' },
        lines: { type: 'array', items: { type: 'object', required: ['depth', 'points'], properties: { depth: num('Derinlik (m)'), points: { type: 'array', items: pt }, closed: { type: 'boolean' } } }, description: 'Eş derinlik çizgileri' },
        radius: num('Tek başına kalan işaretin etki yarıçapı (m; norm biriminde harita boyunun oranı). Varsayılan 25.'),
        falloff: num('0..1 kenar yumuşaklığı (varsayılan 0.6)'),
      },
    },
  },
  {
    name: 'carve_line',
    description: 'Bir çizgi boyunca kanal oyar ya da sırt yükseltir (mevcut eğimi koruyarak ekler/çıkarır): dere yatağı, kum oluğu, kaya sırtı, resif kenarı, set. Editördeki Sırt / kanal aracıyla aynıdır.',
    inputSchema: {
      type: 'object', required: ['id', 'points'], properties: {
        id: ID, units: UNITS, points: { type: 'array', items: pt, description: 'Çizginin noktaları (en az 2; yumuşak eğriye çevrilir)' },
        mode: { type: 'string', enum: ['channel', 'ridge'], description: 'channel: oy, ridge: yükselt (varsayılan channel)' },
        width: num('Toplam genişlik (m; norm biriminde harita boyunun oranı). Varsayılan 8.'),
        height: num('Kanal derinliği / sırt yüksekliği (m, varsayılan 3)'),
        profile: { type: 'string', enum: ['u', 'v', 'wall'], description: 'Kesit: u (düz taban), v (sivri), wall (dik duvarlı). Varsayılan u.' },
        closed: { type: 'boolean' },
      },
    },
  },
  {
    name: 'place_along_line',
    description: `Bir çizgi boyunca nesne dizer: amfora sırası, kaya hattı, resif kenarı, iskele boyu. type bir nesne türü ya da karışım olabilir. Büyük yapılar (${M.STRUCTURES.join(', ')}) da dizilebilir.`,
    inputSchema: {
      type: 'object', required: ['id', 'points', 'type'], properties: {
        id: ID, units: UNITS, points: { type: 'array', items: pt, description: 'Çizgi noktaları (en az 2; yumuşak eğriye çevrilir)' },
        type: { type: 'string', enum: [...OBJ_TYPES, ...Object.keys(M.MIXES)] }, spacing: num('Aralık (m, varsayılan 2.5)'), jitter: num('Çizgiden rastgele sapma (m, varsayılan 0.3)'),
        align: { type: 'boolean', description: 'Nesneler çizgi yönüne döner (varsayılan true)' }, scale_min: { type: 'number' }, scale_max: { type: 'number' }, closed: { type: 'boolean' }, seed: { type: 'number' },
      },
    },
  },
  {
    name: 'transform_objects',
    description: 'Bölgedeki (ve/veya türdeki) nesneleri taşır (dx, dz metre), ağırlık merkezi ya da pivot etrafında döndürür (rotate_deg, pusula yönünde saat yönü +) ve ölçekler (scale_mul). Yanlış yere konmuş bir grubu kaydırmak ya da bir yapıyı çevirmek için.',
    inputSchema: {
      type: 'object', required: ['id'], properties: {
        id: ID, units: UNITS, region: REGION, types: { type: 'array', items: { type: 'string', enum: OBJ_TYPES } },
        dx: num('Doğuya kaydırma (m; norm biriminde harita boyunun oranı)'), dz: num('Güneye kaydırma (m)'), dy: num('Yukarı kaldırma (m; nesnenin lift değerine eklenir, negatif indirir)'), rotate_deg: num('Döndürme (derece)'), scale_mul: num('Ölçek çarpanı'),
        pivot: { ...pt, description: 'İsteğe bağlı dönme merkezi [x, z]' },
      },
    },
  },
  {
    name: 'paint_layer',
    description: 'Zemin katmanını boyar: "rock" (kayalık zemin; mercan/yosun için) ya da "seagrass" (Posidonia çayırı; genelde kumda 3–35 m). Kurallar birleşir: bölge, derinlik aralığı, eğim aralığı, noise ile doğal düzensiz kenar.',
    inputSchema: {
      type: 'object', required: ['id', 'layer'], properties: {
        id: ID, units: UNITS, layer: { type: 'string', enum: M.LAYERS }, value: num('0..1 (0 = sil)'), region: REGION,
        min_depth: { type: 'number' }, max_depth: { type: 'number' }, min_slope: num('derece'), max_slope: num('derece'),
        noise: num('0..1 düzensizlik'), feather: num('Kenar yumuşaklığı (m)'), mode: { type: 'string', enum: ['set', 'max', 'min'] },
      },
    },
  },
  {
    name: 'paint_sand',
    description: `Kum türünü bölgesel boyar (rengi değiştirir; dalgıcın kaldırdığı tortu da altındaki kumun rengini alır). Türler: ${Object.entries(M.SAND_TONES).map(([k, v]) => `${k} = ${v}`).join(', ')}; "map" boyamayı siler, haritanın varsayılan tonuna (set_info sand_tone) döner. Kenar noise ile kumlanarak karışır. Örn. derin çamurlu çukur: type "dark", min_depth 25.`,
    inputSchema: {
      type: 'object', required: ['id', 'type'], properties: {
        id: ID, units: UNITS, type: { type: 'string', enum: [...M.SAND_IDS, 'map'] }, region: REGION,
        min_depth: { type: 'number' }, max_depth: { type: 'number' },
        noise: num('0..1 kenar düzensizliği (varsayılan 0.3)'), feather: num('Kenar geçişi (m, varsayılan 2)'), seed: { type: 'number' },
      },
    },
  },
  {
    name: 'scatter_objects',
    description: `Nesneleri kurallara göre dağıtır. Türler: ${OBJ_TYPES.join(', ')}; karışımlar: ${Object.keys(M.MIXES).join(', ')}. count ya da density (100 m² başına adet) ver. on: any | rock | sand | seagrass.`,
    inputSchema: {
      type: 'object', required: ['id', 'type'], properties: {
        id: ID, units: UNITS, type: { type: 'string', enum: [...OBJ_TYPES, ...Object.keys(M.MIXES)] }, count: { type: 'number' }, density: { type: 'number' },
        region: REGION, min_depth: { type: 'number' }, max_depth: { type: 'number' }, on: { type: 'string', enum: ['any', 'rock', 'sand', 'seagrass'] },
        min_slope: { type: 'number' }, max_slope: { type: 'number' }, scale_min: { type: 'number' }, scale_max: { type: 'number' },
        clump: num('0..1 kümelenme (varsayılan 0.4)'), spacing: num('Nesneler arası en az mesafe (m)'), seed: { type: 'number' },
      },
    },
  },
  {
    name: 'place_objects', description: `Belirli konumlara tek tek nesne koyar (ör. bir amfora alanı, belirgin bir kaya). Büyük yapılar: ${M.STRUCTURES.map((k) => `${k} (${M.OBJECTS[k].label})`).join(', ')}; rotation_deg yapının yönünü belirler (kaya duvarı/batık uzun ekseni rotation 0'da doğu-batı; tünel ve doğal geçitten geçiş yönü rotation 0'da kuzey-güney). İskele kazıkları ve şamandıra ipi su yüzüne kadar kendiliğinden uzanır.`,
    inputSchema: { type: 'object', required: ['id', 'objects'], properties: { id: ID, units: UNITS, objects: { type: 'array', items: { type: 'object', required: ['type', 'x', 'z'], properties: { type: { type: 'string', enum: OBJ_TYPES }, x: { type: 'number' }, z: { type: 'number' }, rotation_deg: { type: 'number' }, scale: { type: 'number' }, pitch_deg: num('Dakota: pozitif değer burnu yükseltir'), roll_deg: num('Dakota: pozitif değer yerel +z kanadını alçaltır'), lift: num('Yükseklik (m): 0 zemine/kayaya oturur; pozitif havaya kaldırır (havadaki kaya orada durur, altından geçilebilir; iki kayanın üstüne yassı kaya koyarak doğal geçit kurmak için), negatif gömer. Kaya üstüne koymak için alttakinin tepe yüksekliği kadar ver.') } } } } },
  },
  {
    name: 'clear_objects', description: 'Nesneleri siler (türe ve/veya bölgeye göre). Parametresiz çağrı tüm nesneleri siler.',
    inputSchema: { type: 'object', required: ['id'], properties: { id: ID, units: UNITS, types: { type: 'array', items: { type: 'string', enum: OBJ_TYPES } }, region: REGION } },
  },
  {
    name: 'resize_map',
    description: `Harita sınırlarını kırpar ya da genişletir (60–${M.MAX_SIZE} m). Yeni kare harita merkezi eski koordinatlarda (offset_x, offset_z) olur; zemin, kaya/Posidonia katmanları, nesneler, tekne/kıyı girişi ve rota yeni sınıra taşınır (prosedürel doku kayması olmaz).`,
    inputSchema: {
      type: 'object', required: ['id', 'size'], properties: {
        id: ID, units: UNITS,
        size: num(`Yeni kare kenar uzunluğu metre (${M.MIN_SIZE}–${M.MAX_SIZE})`),
        offset_x: num('Yeni merkezin doğuya (+x) kayması (m; varsayılan 0)'),
        offset_z: num('Yeni merkezin güneye (+z) kayması (m; varsayılan 0)'),
      },
    },
  },
  {
    name: 'set_water', description: `Su ve ortam: preset (${Object.entries(M.WATER_PRESETS).map(([k, v]) => `${k}=${v.label}`).join(', ')}), visibility (görüş m, 3–60: büyük nesnenin kaybolduğu mesafe; suyun rengini değil yalnız pusu belirler, renk preset'ten), temp/temp_deep (°C), thermocline (m), current_speed (m/s), current_heading (akıntının aktığı pusula yönü, derece), surge (0..1), waves (0..2), sun_date ("YYYY-AA-GG") + sun_time ("SS:DD", Türkiye TSİ — güneş yüksekliği ve yönünü bölgeye göre otomatik hesaplar), ya da elle sun_elev / sun_az (derece), particles (0..2).`,
    inputSchema: { type: 'object', required: ['id'], properties: { id: ID, preset: { type: 'string', enum: Object.keys(M.WATER_PRESETS) }, visibility: { type: 'number' }, temp: { type: 'number' }, temp_deep: { type: 'number' }, thermocline: { type: 'number' }, current_speed: { type: 'number' }, current_heading: { type: 'number' }, surge: { type: 'number' }, waves: { type: 'number' }, sun_date: str('Türkiye tarihi YYYY-AA-GG (ör. 2026-07-15)'), sun_time: str('Türkiye saati SS:DD TSİ (ör. 11:30)'), sun_elev: { type: 'number' }, sun_az: { type: 'number' }, particles: { type: 'number' } } },
  },
  {
    name: 'set_route',
    description: 'Navigasyon prova rotası: dönüm noktaları sırayla. Oyunda dalgıç teknede ve suda R ile dalış tabletini açıp her ayağın pusula yönünü/mesafesini okur; rota çizgisi dalışta görünmez, dalış sonunda izlenen yol rotayla karşılaştırılıp puanlanır (nokta 5 m içinden geçilmeli). start_at_boat true ise ilk nokta tekne olur. points boş verilirse rota silinir. Belirgin işaretlerin (kaya, batık, şamandıra) yanından geçen, 15–60 m ayaklı rotalar iyi bir alıştırmadır.',
    inputSchema: {
      type: 'object', required: ['id', 'points'], properties: {
        id: ID, units: UNITS,
        points: { type: 'array', description: 'Derinlik, noktanın altındaki zeminden hesaplanır.', items: { type: 'object', required: ['x', 'z'], properties: { x: { type: 'number' }, z: { type: 'number' }, note: str('Kısa not: "büyük kaya", "ipe dön"') } } },
        loop: { type: 'boolean', description: 'Son noktadan başlangıca dönülür' }, start_at_boat: { type: 'boolean', description: 'İlk nokta olarak tekne konumunu (kıyı girişi varsa giriş noktasını) ekle (varsayılan true)' },
      },
    },
  },
  {
    name: 'set_boat', description: 'Dalış teknesinin konumu ve baş yönü (pusula derecesi). Altında en az 2.5 m su olmalı. Drop-off haritasında bu, teknenin dalgıcı beklediği alma noktasıdır.',
    inputSchema: { type: 'object', required: ['id', 'x', 'z'], properties: { id: ID, units: UNITS, x: { type: 'number' }, z: { type: 'number' }, heading_deg: { type: 'number' } } },
  },
  {
    name: 'set_entry', description: 'Kıyı girişi: dalış tekne yerine kıyıdan başlar. (x, z) suya girilen nokta (en az 1 m su; plajın/kayalığın hemen önü), heading_deg açık denize bakan pusula yönü. Oyuncu hazırlığı bu noktanın arkasında karada ayakta yapar, Enter ile girişte yüzeyde suya girer; tekne gizlenir ve dalış sonu çıkış mesafesi girişe göre ölçülür. remove:true kıyı girişini kaldırır (tekneye döner).',
    inputSchema: { type: 'object', required: ['id'], properties: { id: ID, units: UNITS, x: { type: 'number' }, z: { type: 'number' }, heading_deg: num('Açık denize bakış yönü (pusula derecesi; ref biriminde görüntü açısı)'), remove: { type: 'boolean' } } },
  },
  {
    name: 'set_drop', description: 'Drop-off (bırakma) dalışı: tekne dalgıcı (x, z) noktasında bırakır (ör. resif tepesindeki şamandıra), heading_deg teknenin orada baş yönü. Hazırlık teknede bu noktada yapılır, dalgıç kıçtan suya atlar; inişe geçince (≥ 3 m ve 15 sn, en geç 60 sn) tekne motorla set_boat konumuna (alma noktası) gider ve orada rölantide bekler. Tekne kara/sığlığı (< 2.5 m) dolanan bir yol izler; yol yoksa doğrulama uyarır. Motor sesi gaza göre değişir, su altında pervane vızıltısı uzaktan duyulur. Dalış sonu çıkış mesafesi alma noktasına göre ölçülür; set_route start_at_boat ile rota bırakma noktasından başlar. Kıyı girişini kaldırır. remove:true drop-off\'u kaldırır (klasik tekne dalışı).',
    inputSchema: { type: 'object', required: ['id'], properties: { id: ID, units: UNITS, x: { type: 'number' }, z: { type: 'number' }, heading_deg: num('Bırakırken teknenin baş yönü (pusula derecesi; ref biriminde görüntü açısı)'), remove: { type: 'boolean' } } },
  },
  {
    name: 'set_info', description: 'Ad, tür, açıklama, bölge, resmî harita bayrağı (official), zemin ayrıntısı (detail 0..2), kaya tonu (rock_tone), kayaları yamaca oturtma (rocks_follow_slope), haritanın varsayılan kum tonu (sand_tone; bölgesel kum için paint_sand), uzakta demirli süs teknesi (far_boat). Canlı ayarları için set_life.',
    inputSchema: { type: 'object', required: ['id'], properties: { id: ID, region: { type: 'string', description: `Dalış bölgesi: ${Object.keys(M.REGIONS).join(', ')}; boş metin bölgeyi kaldırır` }, name: { type: 'string' }, kind: { type: 'string' }, description: { type: 'string' }, detail: { type: 'number' }, rock_tone: { type: 'string', enum: Object.keys(M.ROCK_TONES) }, rocks_follow_slope: { type: 'boolean', description: 'Kaya, iri kaya, yassı kaya ve kaya duvarlarını eğimli zemine yatırıp kısmen gömer.' }, sand_tone: { type: 'string', enum: M.SAND_IDS, description: `Varsayılan kum: ${Object.entries(M.SAND_TONES).map(([k, v]) => `${k} = ${v}`).join(', ')}` }, far_boat: { type: 'boolean', description: 'Uzakta demirli süs teknesi (atmosfer; çarpışmasız). Varsayılan: tekneli haritada var, kıyı girişli haritada yok.' }, official: { type: 'boolean', description: 'Resmî harita: bölgenin sabit setine girer, editörde kilitlenir (üzerine kaydetmek ana şifre ister). false: Çalışmalarım. Kullanıcı istemedikçe değiştirme; gerçek bir dalış noktası bölge haritası olarak bitince true yapılır.' } } },
  },
  {
    name: 'set_life',
    description: 'Canlı ayarları (editördeki Canlılar aracı). Parametresiz çağrı mevcut listeyi ve bölge/mevsim önerisini gösterir. species verilmezse harita otomatiktir (bölge + mevsim önerisi). species verilince harita elle listeye geçer: ilk seferde öneri kopyalanır, verilen türler üstüne yazılır. Sürü türleri seviye alır (0 yok, 1 az, 2 normal, 3 çok); yerleşikler (orfoz, muren, ahtapot, aslan, iskorpit, vatoz, bocek, caretta) haritaya elle konanlara EK otomatik birey sayısı alır (0–5). Elle konan yerleşikler (place_objects) her zaman görünür. reset:true öneriye döndürür.',
    inputSchema: { type: 'object', required: ['id'], properties: {
      id: ID,
      ecosystem: { type: 'string', enum: ['auto', 'kas', 'bodrum', 'ibrice'], description: 'Öneri profili (varsayılan auto: haritanın bölgesine göre)' },
      fish: num('Sürü yoğunluğu çarpanı (0..3, varsayılan 1)'),
      biolum: num('Gece biyolüminesans yoğunluğu (0..2)'),
      species: { type: 'object', description: 'Tür id → seviye/adet, ör. {"papaz":3, "balon":0, "caretta":1}. Geçerli id\'ler parametresiz çağrıda listelenir.', additionalProperties: { type: 'integer', minimum: 0, maximum: 5 } },
      reset: { type: 'boolean', description: 'Elle listeyi sil, bölge/mevsim önerisine dön' },
    } },
  },
  {
    name: 'render_preview',
    description: 'Haritanın üstten görüntüsü (PNG): derinlik renkleri, eş derinlik çizgileri, tepe gölgesi, kaya (kahve) ve Posidonia (yeşil) katmanları, nesneler (renkli noktalar), tekne (beyaz, kırmızı baş), 20 m ızgara. Kaynak görüntüyle karşılaştırıp düzeltmek için kullan.',
    inputSchema: { type: 'object', required: ['id'], properties: { id: ID, compare: { type: 'object', description: 'Kayıtlı referans görüntüyle karşılaştır: {ref, mode: "side" (yan yana, varsayılan) | "blend" (üst üste), opacity 0..1}. Görüntü haritanın koordinatlarına oturtularak çizilir; konum/ölçek hataları doğrudan görünür.', properties: { ref: { type: 'string' }, mode: { type: 'string', enum: ['side', 'blend'] }, opacity: { type: 'number' } } }, size: num('Piksel (128–1024, varsayılan 512)'), mode: { type: 'string', enum: ['depth', 'layers'], description: 'layers: kaya, Posidonia ve kum türü renkleri belirgin' }, contour_step: num('Eş derinlik aralığı (m, varsayılan 3)'), save_path: str('İsteğe bağlı: PNG\'yi bu yola da kaydet') } },
  },
  { name: 'validate_map', description: 'Oynanabilirlik kontrolü (tekne derinliği, aşırı derinlik, nesne sayısı...).', inputSchema: { type: 'object', required: ['id'], properties: { id: ID } } },
  {
    name: 'register_image',
    description: 'Bir referans görüntüyü (uydu, dalış merkezi çizimi, batimetri, ekran görüntüsü; PNG/JPEG/WebP) haritaya kaydeder ve pikselini dünya metresine eşler. Sonra tüm araçlarda units:"ref:<ad>" ile doğrudan o görüntünün piksel koordinatları kullanılır (döndürülmüş, ölçeksiz çizimler dahil). Eşleme yolları: (1) m_per_px ya da scale_bar + north_deg + anchor (ölçek çubuğu olan uydu görüntüsü); (2) control_points: en az 2 ortak nokta; her nokta görüntü pikselini [x,z] metreye ya da daha önce kaydedilmiş başka bir görüntünün pikseline bağlar (çizimi uyduya oturtmak için). Sonuç: ölçek, kuzeyin yönü, görüntünün harita üstündeki köşeleri ve kontrol noktası artıkları (m). remove:true kaydı siler.',
    inputSchema: {
      type: 'object', required: ['id', 'name'], properties: {
        id: ID, name: str('Kısa ad, ör. "uydu", "cizim"'), image_path: str('Görüntü dosyası (mutlak ya da proje köküne göreli)'),
        m_per_px: num('Ölçek: piksel başına metre'),
        scale_bar: { type: 'object', description: 'Ölçek çubuğu: iki uç piksel ve gerçek uzunluk', properties: { from: pt, to: pt, meters: { type: 'number' } } },
        north_deg: num('Kuzeyin görüntüdeki yönü, görüntünün üstünden saat yönünde derece (0 = kuzey yukarı, 90 = sağ, 270 = sol). Varsayılan 0.'),
        anchor: { type: 'object', description: 'Ölçekle eşlemede sabit nokta: görüntü pikseli px ↔ dünya world [x,z] m. Verilmezse görüntü merkezi harita merkezine konur.', properties: { px: pt, world: pt } },
        control_points: {
          type: 'array', description: 'Ortak noktalar (en az 2; 3–5 önerilir): {px:[u,v], world:[x,z]} ya da {px:[u,v], ref:"uydu", ref_px:[u,v]}. Adı not için.',
          items: { type: 'object', required: ['px'], properties: { px: pt, world: pt, ref: { type: 'string' }, ref_px: pt, name: { type: 'string' } } },
        },
        remove: { type: 'boolean' },
      },
    },
  },
  {
    name: 'image_spots',
    description: 'Kayıtlı bir referans görüntüde çevresine göre koyu (kaya, resif, Posidonia) ya da açık (kum, kara) lekeleri bulur; her lekenin dünya merkezi, çapı, gücü ve 16 noktalı dış hattı (paint_layer / contour için hazır) ile kaba bir ASCII haritası döner. Uydu görüntüsündeki karaltıları ölçmek için.',
    inputSchema: {
      type: 'object', required: ['id', 'ref'], properties: {
        id: ID, ref: str('register_image adı'), kind: { type: 'string', enum: ['dark', 'bright'], description: 'Varsayılan dark' },
        background_m: num('Arka plan ölçeği (m): aranan en büyük lekenin en az 2 katı olmalı; bundan geniş renk değişimi (derinleşme) yok sayılır. Varsayılan 60. Büyük resif için 80–100, küçük kayalar için 25–40.'),
        sensitivity: num('0.3–3 (varsayılan 1; büyük = daha soluk lekeler de)'), min_size_m: num('En küçük leke çapı (m, varsayılan 6)'),
        max_results: num('Varsayılan 12'),
        ignore: { type: 'array', items: { type: 'array', items: { type: 'number' }, minItems: 4, maxItems: 4 }, description: 'Yok sayılacak piksel dikdörtgenleri [u0,v0,u1,v1] (harita düğmeleri, yazılar, ölçek çubuğu)' },
      },
    },
  },
  {
    name: 'level_terrain',
    description: 'Bölgedeki zemini bir derinliğe getirir. mode "raise" yalnız yükseltir (taban: kayalar arası geçitleri sığlaştırır, tümsekleri alçaltmaz), "lower" yalnız alçaltır (tavan), "set" ikisi de. sculpt/flatten\'ın aksine bölge çokgen olabilir ve kayaları ezmez.',
    inputSchema: {
      type: 'object', required: ['id', 'region', 'depth'], properties: {
        id: ID, units: UNITS, region: REGION, depth: num('Hedef derinlik (m)'), mode: { type: 'string', enum: ['raise', 'lower', 'set'] },
        feather: num('Kenar geçişi (m, varsayılan 3)'), noise: num('Doğal pürüz (m, varsayılan 0.3)'), strength: num('0..1 (varsayılan 1)'),
      },
    },
  },
  {
    name: 'rock_cluster',
    description: 'Kaya kümesi / banko (resif) kurar: her kaya için zemin tümseği ve üstüne iri kaya(lar), kümenin altını floor_depth\'e yükseltir (kayalar arası sığ geçitler), keep_clear çizgisi boyunca kayaları iterek yüzülecek geçidi açık tutar, kaya zeminini boyar. Kayaları çizimden tek tek oku (merkez, uzunluk, en, uzun eksen yönü, tepe derinliği). Dönüş: kaya tepe derinlikleri ve itilen kaya sayısı.',
    inputSchema: {
      type: 'object', required: ['id', 'rocks'], properties: {
        id: ID, units: UNITS,
        rocks: {
          type: 'array', items: {
            type: 'object', required: ['x', 'z'], properties: {
              x: { type: 'number' }, z: { type: 'number' }, length: num('Uzun kenar (m; ref biriminde piksel)'), width: num('Kısa kenar (varsayılan length×0.7)'),
              rotation_deg: num('Uzun eksenin yönü: pusula derecesi (ref biriminde görüntüde üstten saat yönü)'), top_depth: num('Kaya tepesinin derinliği (m)'),
            },
          },
        },
        floor_depth: num('Kayaların arası ve çevresi en fazla bu derinlikte olur (yalnız yükseltir). Verilmezse zemin olduğu gibi kalır.'),
        pad: num('Tabanın kayalardan taşma payı (m, varsayılan 4)'), feather: num('Taban kenar geçişi (m, varsayılan 4)'),
        keep_clear: { type: 'object', description: 'Açık tutulacak geçit: {points:[[x,z],...], width (m, varsayılan 3)}', properties: { points: { type: 'array', items: pt }, width: { type: 'number' } } },
        paint_rock: { type: 'boolean', description: 'Kaya zeminini boya (varsayılan true)' }, seed: { type: 'number' },
      },
    },
  },
]; };

// ------------------------------------------------------------------ araç gövdeleri
const text = (t) => ({ content: [{ type: 'text', text: t }] });
const opt = (v, d) => (v === undefined || v === null ? d : v);

const HANDLERS = {
  list_maps() {
    const out = [];
    for (const f of fs.readdirSync(MAPS_DIR).sort()) {
      if (!f.endsWith('.json') || f.endsWith('.refs.json')) continue;
      try { const j = JSON.parse(fs.readFileSync(path.join(MAPS_DIR, f), 'utf8')); if (j.format === M.FORMAT) out.push({ r: !j.official ? 'calisma' : M.REGIONS[j.region] ? j.region : '', t: `  ${j.id} — ${j.name} (${j.kind}, ${j.size} m${j.official ? ', resmî' : `, bölge ${M.regionLabel(j.region)}`}, ${j.updated || ''})` }); } catch { /* bozuk */ }
    }
    if (!out.length) return text('Henüz harita yok. create_map ile başla.');
    const lines = [];
    for (const r of [...Object.keys(M.REGIONS), '', 'calisma']) {
      const g = out.filter((o) => o.r === r);
      if (g.length || (r && r !== 'calisma')) lines.push(`${M.regionLabel(r || null)} (${g.length})`, ...g.map((o) => o.t));
    }
    return text(lines.join('\n'));
  },
  get_map: ({ id, grid }) => text(summary(load(id), Math.min(32, grid || 0))),
  create_map(a) {
    if (fs.existsSync(fileOf(a.id)) && !a.overwrite) throw new Error(`"${a.id}" zaten var. overwrite: true ver ya da başka kimlik seç.`);
    const m = M.createMap({ id: a.id, name: a.name, size: a.size || 200, depth: a.depth ?? 14, template: a.template || 'flat', populate: a.populate ?? true, description: a.description || '', kind: a.kind || 'Özel', region: a.region || null });
    store(m);
    return text(`Oluşturuldu: maps/${m.id}.json\n` + summary(m));
  },
  set_terrain_from_contours(a) {
    const m = load(a.id);
    const contours = (a.contours || []).map((c) => ({ depth: c.depth, closed: !!c.closed, points: c.points.map((p) => P(m, a.units, p)) }));
    const spots = (a.spots || []).map(([x, z, d]) => [...P(m, a.units, [x, z]), d]);
    const r = M.applyContours(m, { contours, spots, smooth: opt(a.smooth, 2), region: region(m, a.units, a.region) });
    store(m);
    return text(`Zemin ${contours.length} eğri ve ${spots.length} noktadan üretildi (${r.fixedCells} sabit hücre).\n` + summary(m, 8));
  },
  set_terrain_from_image(a) {
    const m = load(a.id);
    const p = path.isAbsolute(a.image_path) ? a.image_path : path.join(ROOT, a.image_path);
    const img = decodePNGGray(fs.readFileSync(p));
    M.applyGrayImage(m, { ...img, minDepth: a.min_depth, maxDepth: a.max_depth, brightIsShallow: a.bright_is_shallow ?? true, smooth: opt(a.smooth, 1) });
    store(m);
    return text(`Zemin ${img.width}×${img.height} görüntüden üretildi.\n` + summary(m, 8));
  },
  sculpt(a) {
    const m = load(a.id);
    for (const o of a.ops) {
      const [x, z] = P(m, a.units, [o.x, o.z]);
      const radius = L(m, a.units, o.radius);
      const amt = opt(o.amount, o.op === 'smooth' || o.op === 'flatten' ? 0.8 : 1);
      if (o.op === 'ramp') {
        if (o.x2 === undefined || o.z2 === undefined) throw new Error('ramp için x2 ve z2 gerekli');
        const [x2, z2] = P(m, a.units, [o.x2, o.z2]);
        M.ramp(m, { x0: x, z0: z, h0: -opt(o.from_depth, 5), x1: x2, z1: z2, h1: -opt(o.to_depth, 20), width: radius, falloff: opt(o.falloff, 0.5), strength: Math.min(1, opt(o.amount, 1)) });
        continue;
      }
      if (o.op === 'smooth') for (let k = 0; k < Math.max(1, Math.round(amt * 4)); k++) M.brush(m, { op: 'smooth', x, z, radius, strength: 1, falloff: opt(o.falloff, 0.5) });
      else M.brush(m, { op: o.op, x, z, radius, strength: amt, target: o.target_depth !== undefined ? -o.target_depth : 0, falloff: opt(o.falloff, 0.5) });
    }
    store(m);
    return text(`${a.ops.length} fırça işlemi uygulandı.\n` + summary(m));
  },
  bend_terrain(a) {
    const m = load(a.id);
    const len = (v) => L(m, a.units, v);
    const anchors = [
      ...(a.pins || []).map(([x, z, d]) => ({ points: [P(m, a.units, [x, z])], depth: d })),
      ...(a.lines || []).map((l) => ({ points: l.points.map((p) => P(m, a.units, p)), depth: l.depth, closed: !!l.closed })),
    ];
    if (!anchors.length) throw new Error('En az bir iğne (pins) ya da çizgi (lines) ver.');
    M.bendTerrain(m, { anchors, radius: len(opt(a.radius, 25)), falloff: opt(a.falloff, 0.6) });
    store(m);
    const chk = anchors.map((an) => { const [x, z] = an.points[0]; return `${an.depth} m → ${(-M.baseHeight(m, x, z)).toFixed(1)} m`; });
    return text(`${anchors.length} işaret uygulandı (hedef → sonuç, ilk noktada): ${chk.join(', ')}\n` + summary(m));
  },
  carve_line(a) {
    const m = load(a.id);
    const len = (v) => L(m, a.units, v);
    if (!a.points || a.points.length < 2) throw new Error('En az iki nokta gerekli.');
    M.carveLine(m, { points: a.points.map((p) => P(m, a.units, p)), closed: !!a.closed, width: len(opt(a.width, 8)), height: opt(a.height, 3), mode: a.mode || 'channel', profile: a.profile || 'u' });
    store(m);
    return text(`${a.mode === 'ridge' ? 'Sırt' : 'Kanal'} uygulandı.\n` + summary(m));
  },
  place_along_line(a) {
    const m = load(a.id);
    const len = (v) => L(m, a.units, v);
    const scale = a.scale_min !== undefined || a.scale_max !== undefined ? [opt(a.scale_min, a.scale_max), opt(a.scale_max, a.scale_min)] : undefined;
    const n = M.placeAlongLine(m, { points: a.points.map((p) => P(m, a.units, p)), type: a.type, spacing: len(opt(a.spacing, 2.5)), jitter: len(opt(a.jitter, 0.3)), align: opt(a.align, true), scale, closed: !!a.closed, seed: a.seed });
    store(m);
    return text(`${n} nesne dizildi (${a.type}).\n` + summary(m));
  },
  transform_objects(a) {
    const m = load(a.id);
    const len = (v) => L(m, a.units, v);
    const n = M.transformObjects(m, { types: a.types, region: region(m, a.units, a.region), ...(([dx, dz]) => ({ dx, dz }))(V(m, a.units, [opt(a.dx, 0), opt(a.dz, 0)])), dy: opt(a.dy, 0), rotateDeg: opt(a.rotate_deg, 0), scaleMul: opt(a.scale_mul, 1), pivot: a.pivot ? P(m, a.units, a.pivot) : undefined });
    store(m);
    return text(`${n} nesne dönüştürüldü.\n` + summary(m));
  },
  paint_layer(a) {
    const m = load(a.id);
    const n = M.paintRule(m, a.layer, { value: opt(a.value, 1), region: region(m, a.units, a.region), minDepth: opt(a.min_depth, -Infinity), maxDepth: opt(a.max_depth, Infinity), minSlope: opt(a.min_slope, 0), maxSlope: opt(a.max_slope, 90), noise: opt(a.noise, 0), feather: opt(a.feather, 2), mode: a.mode || 'set' });
    store(m);
    return text(`${a.layer} katmanı ${n} hücrede güncellendi.\n` + summary(m));
  },
  paint_sand(a) {
    const m = load(a.id);
    const n = M.paintSand(m, { type: a.type, region: region(m, a.units, a.region), minDepth: opt(a.min_depth, -Infinity), maxDepth: opt(a.max_depth, Infinity), noise: opt(a.noise, 0.3), feather: opt(a.feather, 2), seed: opt(a.seed, 5) });
    store(m);
    return text(`Kum (${a.type}) ${n} hücrede boyandı.\n` + summary(m));
  },
  scatter_objects(a) {
    const m = load(a.id);
    const scale = a.scale_min !== undefined && a.scale_max !== undefined ? [a.scale_min, a.scale_max] : undefined;
    const n = M.scatter(m, { type: a.type, count: a.count, density: a.density, region: region(m, a.units, a.region), minDepth: opt(a.min_depth, -Infinity), maxDepth: opt(a.max_depth, Infinity), on: a.on || 'any', minSlope: opt(a.min_slope, 0), maxSlope: opt(a.max_slope, 90), scale, clump: opt(a.clump, 0.4), spacing: opt(a.spacing, 0), seed: a.seed });
    store(m);
    return text(`${n} nesne yerleştirildi (${a.type}).${n === 0 ? ' Hiç uygun yer bulunamadı: bölge/derinlik/zemin kurallarını gevşet.' : ''}\n` + summary(m));
  },
  place_objects(a) {
    const m = load(a.id);
    let n = 0;
    const radians = Math.PI / 180;
    for (const o of a.objects) {
      const [x, z] = P(m, a.units, [o.x, o.z]);
      const yaw = (o.rotation_deg ?? Math.random() * 360) * radians;
      const tilt = {
        pitch: Number.isFinite(o.pitch_deg) ? o.pitch_deg * radians : 0,
        roll: Number.isFinite(o.roll_deg) ? o.roll_deg * radians : 0,
      };
      if (M.addObject(m, o.type, x, z, yaw, o.scale ?? 1, { ...tilt, lift: o.lift })) n++;
    }
    store(m);
    return text(`${n}/${a.objects.length} nesne yerleştirildi (harita dışındakiler atlandı).`);
  },
  clear_objects(a) {
    const m = load(a.id);
    const n = M.clearObjects(m, { types: a.types, region: region(m, a.units, a.region) });
    store(m);
    return text(`${n} nesne silindi. Kalan: ${m.objects.length}.`);
  },
  resize_map(a) {
    const m = load(a.id);
    const [offsetX, offsetZ] = V(m, a.units, [opt(a.offset_x, 0), opt(a.offset_z, 0)]);
    const r = M.resizeMap(m, { size: a.size, offsetX, offsetZ });
    store(m);
    const refs = REF.loadRefs(MAPS_DIR, m.id);
    const refWarn = Object.keys(refs).length && (r.offsetX || r.offsetZ)
      ? '\nNot: Kayıtlı referans görüntülerin dünya ofseti eski merkeze göredir; gerekirse register_image ile yeniden hizala.' : '';
    return text(`Harita yeniden boyutlandırıldı: ${r.oldSize} → ${r.newSize} m (kayma dx ${r.offsetX} m, dz ${r.offsetZ} m, kırpılan nesne ${r.removedObjects}).${refWarn}\n` + summary(m));
  },
  set_water(a) {
    const m = load(a.id), w = m.water;
    const map = { preset: 'preset', visibility: 'visibility', temp: 'temp', temp_deep: 'tempDeep', thermocline: 'thermocline', surge: 'surge', waves: 'waves', sun_elev: 'sunElev', sun_az: 'sunAz', particles: 'particles' };
    for (const [k, v] of Object.entries(map)) if (a[k] !== undefined) w[v] = a[k];
    if (a.sun_date !== undefined || a.sun_time !== undefined) {
      w.sunDate = a.sun_date || w.sunDate || '2026-07-15';
      w.sunTime = a.sun_time || w.sunTime || '11:30';
      const sol = M.solarPositionTurkey(w.sunDate, w.sunTime, m.region);
      if (a.sun_elev === undefined) w.sunElev = sol.elev;
      if (a.sun_az === undefined) w.sunAz = sol.az;
    }
    if (a.current_speed !== undefined) w.current.speed = a.current_speed;
    if (a.current_heading !== undefined) w.current.heading = a.current_heading;
    if (!M.WATER_PRESETS[w.preset]) throw new Error('Bilinmeyen su tipi');
    store(m);
    return text('Su ayarları: ' + JSON.stringify(w));
  },
  set_route(a) {
    const m = load(a.id);
    const pts = (a.points || []).map((p) => { const [x, z] = P(m, a.units, [p.x, p.z]); return { x, z, n: p.note }; });
    const dr = M.dropOf(m);
    if (pts.length && opt(a.start_at_boat, true)) pts.unshift(m.entry ? { x: m.entry.x, z: m.entry.z, n: 'Giriş' } : dr ? { x: dr.x, z: dr.z, n: 'Bırakma' } : { x: m.boat.x, z: m.boat.z, n: 'Tekne' });
    m.route = M.cleanRoute({ pts, loop: !!a.loop });
    store(m);
    return text((m.route ? `Rota kaydedildi.` : 'Rota silindi.') + '\n' + summary(m));
  },
  set_boat(a) {
    const m = load(a.id);
    const [x, z] = P(m, a.units, [a.x, a.z]);
    const d = -M.baseHeight(m, x, z);
    if (d < 2.5) throw new Error(`Bu noktada derinlik ${d.toFixed(1)} m; tekne için en az 2.5 m gerekli.`);
    m.boat.x = +x.toFixed(1); m.boat.z = +z.toFixed(1);
    if (a.heading_deg !== undefined) m.boat.yaw = ((90 - A(m, a.units, a.heading_deg)) * Math.PI) / 180;
    store(m);
    return text(`Tekne x ${m.boat.x}, z ${m.boat.z} (${d.toFixed(1)} m su).`);
  },
  set_entry(a) {
    const m = load(a.id);
    if (!a.remove) m.drop = null;
    if (a.remove) { m.entry = null; store(m); return text('Kıyı girişi kaldırıldı; dalış tekneden başlar.\n' + summary(m)); }
    if (a.x === undefined || a.z === undefined) throw new Error('x ve z gerekli (ya da remove:true).');
    const [x, z] = P(m, a.units, [a.x, a.z]);
    const d = -M.baseHeight(m, x, z);
    if (d < 1) throw new Error(`Bu noktada derinlik ${d.toFixed(1)} m; giriş için en az 1 m su gerekli (biraz açığa al).`);
    const heading = a.heading_deg !== undefined ? A(m, a.units, a.heading_deg) : (m.entry?.heading ?? 90);
    m.entry = M.cleanEntry({ x, z, heading });
    store(m);
    const st = M.entryStand(m);
    return text(`Kıyı girişi x ${m.entry.x}, z ${m.entry.z}, yön ${m.entry.heading}° (${d.toFixed(1)} m su). ` + (st ? `Hazırlık noktası karada x ${st.x.toFixed(1)}, z ${st.z.toFixed(1)} (girişe ${st.dist.toFixed(0)} m).` : 'Arkasında 40 m içinde kara yok; hazırlık suda yapılır.') + '\n' + summary(m));
  },
  set_drop(a) {
    const m = load(a.id);
    if (a.remove) { m.drop = null; store(m); return text('Drop-off kaldırıldı; dalış teknenin bulunduğu yerden başlar ve biter.\n' + summary(m)); }
    if (a.x === undefined || a.z === undefined) throw new Error('x ve z gerekli (ya da remove:true).');
    const [x, z] = P(m, a.units, [a.x, a.z]);
    const d = -M.baseHeight(m, x, z);
    if (d < 2.5) throw new Error(`Bu noktada derinlik ${d.toFixed(1)} m; tekne için en az 2.5 m gerekli.`);
    const heading = a.heading_deg !== undefined ? A(m, a.units, a.heading_deg) : (m.drop?.heading ?? M.yawToHeading(m.boat.yaw));
    m.entry = null;
    m.drop = M.cleanEntry({ x, z, heading });
    store(m);
    const Pth = M.boatPath(m, m.drop, m.boat);
    return text(`Bırakma noktası x ${m.drop.x}, z ${m.drop.z}, baş ${m.drop.heading}° (${d.toFixed(1)} m su). ` + (Pth ? `Tekne alma noktasına (x ${m.boat.x}, z ${m.boat.z}) ${M.pathLength(Pth).toFixed(0)} m${Pth.length > 2 ? `, ${Pth.length - 2} dönüşle` : ' düz'} gider.` : 'UYARI: alma noktasına derin sudan yol yok.') + ' Rotayı bırakma noktasından başlatmak için set_route\'u yeniden çağır.\n' + summary(m));
  },
  set_life(a) {
    const m = load(a.id);
    const L = m.life;
    let changed = false;
    if (a.ecosystem !== undefined) { if (!SP.ECOSYSTEMS[a.ecosystem]) throw new Error(`Bilinmeyen ekosistem: ${a.ecosystem}`); L.ecosystem = a.ecosystem; changed = true; }
    if (a.fish !== undefined) { L.fish = Math.max(0, Math.min(3, +a.fish)); changed = true; }
    if (a.biolum !== undefined) { L.biolum = Math.max(0, Math.min(2, +a.biolum)); changed = true; }
    if (a.reset) { delete L.species; delete L.turtle; delete L.invasives; changed = true; }
    if (a.species && Object.keys(a.species).length) {
      const bad = Object.keys(a.species).filter((k) => !SP.ALL_SPECIES[k]);
      if (bad.length) throw new Error(`Bilinmeyen tür: ${bad.join(', ')}. Sürü: ${Object.keys(SP.SCHOOL_SPECIES).join(', ')}. Yerleşik: ${SP.RESIDENT_IDS.join(', ')}`);
      if (!L.species) { L.species = SP.suggestSpecies(m); delete L.turtle; delete L.invasives; }
      Object.assign(L.species, a.species);
      L.species = SP.cleanSpeciesSel(L.species);
      changed = true;
    }
    if (changed) store(m);
    const sug = SP.suggestSpecies(m), cur = L.species ? SP.cleanSpeciesSel(L.species) : sug;
    const lv = (v) => SP.SCHOOL_LEVELS[v]?.label || v;
    const placed = {};
    for (const o of m.objects) if (SP.RESIDENTS[o.t]) placed[o.t] = (placed[o.t] || 0) + 1;
    const eco = SP.resolveEcosystem(m);
    const lines = [
      `Mod: ${L.species ? 'elle liste' : 'otomatik (bölge + mevsim önerisi)'} · profil ${L.ecosystem || 'auto'} → ${eco.region}, mevsim ${eco.season} (sıcaklık katsayısı ${eco.warmth}) · sürü yoğunluğu ${L.fish ?? 1} · biyolüminesans ${L.biolum ?? 1}`,
      'Sürüler (seviye; öneri):',
      ...Object.values(SP.SCHOOL_SPECIES).map((sp) => `  ${sp.id} (${sp.name}${sp.invasive ? ', istilacı' : ''}): ${lv(cur[sp.id])}${cur[sp.id] !== sug[sp.id] ? ` — öneri ${lv(sug[sp.id])}` : ''}`),
      'Yerleşikler (otomatik adet + elle konan; öneri):',
      ...Object.values(SP.RESIDENTS).map((sp) => `  ${sp.id} (${sp.name}${sp.invasive ? ', istilacı' : ''}): ${cur[sp.id]} otomatik + ${placed[sp.id] || 0} elle${cur[sp.id] !== sug[sp.id] ? ` — öneri ${sug[sp.id]}` : ''}`),
    ];
    return text(lines.join('\n'));
  },
  set_info(a) {
    const m = load(a.id);
    for (const k of ['name', 'kind', 'description']) if (a[k] !== undefined) m[k] = String(a[k]).slice(0, k === 'description' ? 400 : 48);
    if (a.region !== undefined) {
      if (a.region && !M.REGIONS[a.region]) throw new Error(`Bilinmeyen bölge: ${a.region}. Geçerli: ${Object.keys(M.REGIONS).join(', ')}`);
      m.region = a.region || null;
      if (m.water?.sunDate || m.water?.sunTime) {
        const sol = M.solarPositionTurkey(m.water.sunDate || '2026-07-15', m.water.sunTime || '11:30', m.region);
        m.water.sunElev = sol.elev;
        m.water.sunAz = sol.az;
      }
    }
    if (a.detail !== undefined) m.terrain.detail = a.detail;
    if (a.rock_tone !== undefined) m.terrain.rockTone = a.rock_tone;
    if (a.rocks_follow_slope !== undefined) m.terrain.rocksFollowSlope = a.rocks_follow_slope === true;
    if (a.sand_tone !== undefined) {
      if (!M.SAND_IDS.includes(a.sand_tone)) throw new Error(`Bilinmeyen kum tonu: ${a.sand_tone} (${M.SAND_IDS.join(', ')})`);
      m.terrain.sandTone = a.sand_tone;
    }
    if (a.far_boat !== undefined) m.farBoat = !!a.far_boat;
    if (a.official !== undefined) m.official = !!a.official;
    store(m);
    return text(summary(m));
  },
  render_preview(a) {
    const m = load(a.id);
    const size = Math.max(128, Math.min(1024, a.size || 512));
    const img = M.previewRGBA(m, { size, mode: a.mode || 'depth', contourStep: a.contour_step });
    let W = img.width, H = img.height, data = img.data, note = '';
    if (a.compare?.ref) {
      const r = REF.loadRefs(MAPS_DIR, m.id)[a.compare.ref];
      if (!r) throw new Error(`Referans görüntü yok: "${a.compare.ref}". register_image ile kaydet.`);
      const ref = REF.imageOf(r), side = (a.compare.mode || 'side') === 'side', op = Math.max(0, Math.min(1, a.compare.opacity ?? 0.5));
      const out = new Uint8ClampedArray((side ? 2 * W : W) * H * 4), OW = side ? 2 * W : W;
      for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
        const wx = ((x + 0.5) / W - 0.5) * m.size, wz = ((y + 0.5) / H - 0.5) * m.size, o = (y * W + x) * 4;
        const c = REF.sampleRef(r, ref, wx, wz);
        if (side) {
          const oo = (y * OW + x) * 4, or = (y * OW + W + x) * 4;
          for (let k = 0; k < 4; k++) out[oo + k] = data[o + k];
          const grid = Math.abs(((wx % 20) + 20) % 20) < m.size / W || Math.abs(((wz % 20) + 20) % 20) < m.size / H;
          const base = c || [24, 32, 44];
          for (let k = 0; k < 3; k++) out[or + k] = grid ? base[k] * 0.6 + 255 * 0.4 : base[k];
          out[or + 3] = 255;
        } else {
          for (let k = 0; k < 3; k++) out[o + k] = c ? data[o + k] * (1 - op) + c[k] * op : data[o + k];
          out[o + 3] = 255;
        }
      }
      if (side) for (let y = 0; y < H; y++) for (const x of [W - 1, W]) { const o = (y * OW + x) * 4; out[o] = out[o + 1] = out[o + 2] = 255; out[o + 3] = 255; }
      data = out; W = OW;
      note = side ? `Sağda "${a.compare.ref}" haritanın koordinatlarına oturtulmuş hali (20 m ızgara). ` : `"${a.compare.ref}" %${Math.round(op * 100)} saydamlıkla üstte. `;
    }
    const png = encodePNG(W, H, data);
    if (a.save_path) fs.writeFileSync(safeSavePath(a.save_path), png);
    return {
      content: [
        { type: 'image', data: png.toString('base64'), mimeType: 'image/png' },
        { type: 'text', text: note + `Üst = kuzey (z = ${-m.size / 2}), sol = batı (x = ${-m.size / 2}); 1 piksel = ${(m.size / size).toFixed(2)} m. İnce beyaz ızgara 20 m, kalın çizgiler x=0 ve z=0. Eş derinlik aralığı ${img.contourStep} m (her 5. koyu). Renk: açık turkuaz sığ → lacivert derin; bej kara; kahve kaya; yeşil Posidonia; turuncu kesikli çizgi rota.\n` + summary(m) },
      ],
    };
  },
  guide({ topic }) {
    if (!topic) return text('Rehberler:\n' + GUIDE_TOPICS.map((g) => `- ${g.id}: ${g.title} — ${g.when}`).join('\n'));
    return text(guideText(topic));
  },
  register_image(a) {
    const m = load(a.id), refs = REF.loadRefs(MAPS_DIR, m.id);
    if (!/^[a-z0-9_-]{1,32}$/i.test(a.name || '')) throw new Error('name: harf, rakam, - ve _ (en çok 32).');
    if (a.remove) { delete refs[a.name]; REF.saveRefs(MAPS_DIR, m.id, refs); return text(`"${a.name}" silindi.`); }
    const prev = refs[a.name];
    const file = a.image_path ? (path.isAbsolute(a.image_path) ? a.image_path : path.join(ROOT, a.image_path)) : prev?.path;
    if (!file || !fs.existsSync(file)) throw new Error(`Görüntü bulunamadı: ${a.image_path || '(image_path verilmedi)'}`);
    const img = REF.imageOf({ path: file });
    let t, rms, resid = [];
    if (a.control_points?.length) {
      const pairs = a.control_points.map((c, i) => {
        let w = c.world;
        if (!w && c.ref) {
          const o = refs[c.ref];
          if (!o) throw new Error(`Kontrol noktası ${i + 1}: "${c.ref}" kayıtlı değil.`);
          w = REF.pxToWorld(o.t, ...c.ref_px);
        }
        if (!w) throw new Error(`Kontrol noktası ${i + 1}: world ya da ref+ref_px gerekli.`);
        return [c.px[0], c.px[1], w[0], w[1], c.name || `#${i + 1}`];
      });
      t = REF.fitSimilarity(pairs);
      let se = 0;
      resid = pairs.map(([u, v, x, z, nm]) => { const [px, pz] = REF.pxToWorld(t, u, v), e = Math.hypot(px - x, pz - z); se += e * e; return `${nm} ${e.toFixed(1)} m`; });
      rms = Math.sqrt(se / pairs.length);
    } else {
      let mpp = a.m_per_px;
      if (!mpp && a.scale_bar) mpp = a.scale_bar.meters / Math.hypot(a.scale_bar.to[0] - a.scale_bar.from[0], a.scale_bar.to[1] - a.scale_bar.from[1]);
      if (!mpp) throw new Error('Ölçek gerekli: m_per_px, scale_bar ya da control_points ver.');
      t = REF.fromScale({ mpp, north: a.north_deg ?? 0, anchorPx: a.anchor?.px ?? [img.width / 2, img.height / 2], anchorWorld: a.anchor?.world ?? [0, 0] });
    }
    const r = { path: file, width: img.width, height: img.height, t, ...(rms !== undefined ? { rms } : {}) };
    refs[a.name] = r;
    REF.saveRefs(MAPS_DIR, m.id, refs);
    return text(`Kaydedildi: ${REF.describe(a.name, r, m.size)}` + (resid.length ? `\nKontrol noktası artıkları: ${resid.join(', ')}` : '') +
      `\nArtık bu görüntünün pikselleriyle çalışabilirsin: units "ref:${a.name}". render_preview compare:{ref:"${a.name}"} ile karşılaştır.`);
  },
  image_spots(a) {
    const m = load(a.id), r = REF.loadRefs(MAPS_DIR, m.id)[a.ref];
    if (!r) throw new Error(`Referans görüntü yok: "${a.ref}".`);
    const res = REF.findSpots(r, REF.imageOf(r), { kind: a.kind || 'dark', backgroundM: opt(a.background_m, 60), sensitivity: opt(a.sensitivity, 1), minSizeM: opt(a.min_size_m, 6), max: opt(a.max_results, 12), ignore: a.ignore || [] });
    const lines = res.blobs.map((b) => `${b.label}) merkez [${b.cx}, ${b.cz}] m (piksel ${b.u},${b.v}) · çap ~${b.diam} m · alan ${b.area} m² · güç ${b.strength}\n   hat: ${JSON.stringify(b.outline)}`);
    return text(`${a.kind === 'bright' ? 'Açık' : 'Koyu'} leke: ${res.total} bulundu, en belirgin ${res.blobs.length} tanesi (eşik ${res.thr}, hücre ${res.cellM.toFixed(2)} m):\n${lines.join('\n') || '(yok: sensitivity artır ya da background_m büyüt)'}` +
      `\n\nASCII (görüntü yönünde; harf = leke, #/+/- = belirginlik, · = yok sayılan):\n${res.ascii}`);
  },
  level_terrain(a) {
    const m = load(a.id);
    const n = M.levelTerrain(m, { region: region(m, a.units, a.region), depth: a.depth, mode: a.mode || 'raise', feather: L(m, a.units, opt(a.feather, 3)), noise: opt(a.noise, 0.3), strength: opt(a.strength, 1) });
    store(m);
    return text(`${n} hücre değişti (${a.mode || 'raise'} → ${a.depth} m).\n` + summary(m));
  },
  rock_cluster(a) {
    const m = load(a.id);
    const rocks = a.rocks.map((r) => { const [x, z] = P(m, a.units, [r.x, r.z]); return { x, z, length: L(m, a.units, r.length), width: L(m, a.units, r.width), rotation_deg: A(m, a.units, r.rotation_deg), top_depth: r.top_depth }; });
    const keepClear = a.keep_clear?.points?.length >= 2 ? { points: a.keep_clear.points.map((p) => P(m, a.units, p)), width: opt(a.keep_clear.width, 3) } : undefined;
    const res = M.rockCluster(m, { rocks, floorDepth: a.floor_depth, pad: opt(a.pad, 4), feather: opt(a.feather, 4), keepClear, paintRock: opt(a.paint_rock, true), seed: opt(a.seed, 9) });
    store(m);
    let clear = '';
    if (keepClear) {
      const pts = M.smoothPolyline(keepClear.points, false, 2);
      const ds = pts.map(([x, z]) => -M.baseHeight(m, x, z));
      clear = `\nGeçit boyunca zemin: ${Math.min(...ds).toFixed(1)}–${Math.max(...ds).toFixed(1)} m.`;
    }
    return text(`${res.rocks} kaya, ${res.boulders} iri kaya; taban ${res.floorCells} hücrede yükseldi; geçit için ${res.moved} kaya itildi.${clear}\nKaya tepeleri (yaklaşık): ${res.tops.map((t) => `[${t.x},${t.z}] ${t.top} m`).join(', ')}\n` + summary(m));
  },
  validate_map({ id }) { const v = M.validate(load(id)); return text(v.ok ? 'Sorun yok.\n' + JSON.stringify(v.stats) : 'Uyarılar:\n- ' + v.issues.join('\n- ')); },
};

// ------------------------------------------------------------------ JSON-RPC (stdio, satır satır)
const INSTRUCTIONS = `Scuba Map / Scuba Sim dalış haritası oluşturma ve düzenleme araçları. Haritalar <proje>/maps/<id>.json; editörün başlangıç ekranında ve Scuba Sim menüsünde "Dalış Noktaları" altında görünür.
Koordinatlar metre, harita merkezi orijin, +x doğu, +z güney (kuzey yukarı); derinlikler pozitif metre. Görüntüden çalışırken register_image ile görüntüyü kaydet ve units:"ref:<ad>" ile doğrudan görüntü pikseli kullan.
Bir görüntüden ya da gerçek bir dalış noktasından harita kurmadan ÖNCE guide aracıyla rehberi oku: "genel", sonra duruma göre "uydu-cizim" (uydu + dalış merkezi çizimi), "izobat" (tek batimetri haritası), "resif" (kaya kümesi, Posidonia, kıyı), "doldurma" (örtü, nesneler, su, tekne, rota). Kaynaklar çelişirse varsayım yapma, kullanıcıya seçenekli sor.`;

function send(obj) { process.stdout.write(JSON.stringify(obj) + '\n'); }

async function handle(msg) {
  const { id, method, params } = msg;
  if (method === 'initialize') return send({ jsonrpc: '2.0', id, result: { protocolVersion: params?.protocolVersion || '2025-06-18', capabilities: { tools: {}, prompts: {}, resources: {} }, serverInfo: { name: 'derinlik-maps', version: '1.2.0' }, instructions: INSTRUCTIONS } });
  if (method === 'ping') return send({ jsonrpc: '2.0', id, result: {} });
  if (method === 'resources/list') return send({ jsonrpc: '2.0', id, result: { resources: GUIDE_TOPICS.map((g) => ({ uri: `derinlik://rehber/${g.id}`, name: g.id, title: g.title, description: `Ne zaman: ${g.when}`, mimeType: 'text/markdown' })) } });
  if (method === 'resources/templates/list') return send({ jsonrpc: '2.0', id, result: { resourceTemplates: [] } });
  if (method === 'resources/read') {
    const gid = String(params?.uri || '').replace('derinlik://rehber/', '');
    try { return send({ jsonrpc: '2.0', id, result: { contents: [{ uri: params.uri, mimeType: 'text/markdown', text: guideText(gid) }] } }); }
    catch (e) { return send({ jsonrpc: '2.0', id, error: { code: -32002, message: e.message } }); }
  }
  if (method === 'prompts/list') return send({ jsonrpc: '2.0', id, result: { prompts: PROMPTS.map(({ name, description, arguments: args }) => ({ name, description, arguments: args })) } });
  if (method === 'prompts/get') {
    const pr = PROMPTS.find((q) => q.name === params?.name);
    if (!pr) return send({ jsonrpc: '2.0', id, error: { code: -32602, message: `Bilinmeyen istem: ${params?.name}` } });
    const args = params.arguments || {};
    const body = pr.topics.map((t) => guideText(t)).join('\n\n---\n\n') + '\n\n---\n\n' + pr.task(args);
    return send({ jsonrpc: '2.0', id, result: { description: pr.description, messages: [{ role: 'user', content: { type: 'text', text: body } }] } });
  }
  if (method === 'tools/list') { await freshCore(); return send({ jsonrpc: '2.0', id, result: { tools: buildTools() } }); }
  if (method === 'tools/call') {
    const h = HANDLERS[params?.name];
    if (!h) return send({ jsonrpc: '2.0', id, error: { code: -32602, message: `Bilinmeyen araç: ${params?.name}` } });
    try { await freshCore(); return send({ jsonrpc: '2.0', id, result: await h(params.arguments || {}) }); }
    catch (e) { return send({ jsonrpc: '2.0', id, result: { content: [{ type: 'text', text: 'Hata: ' + e.message }], isError: true } }); }
  }
  if (id !== undefined && id !== null && !String(method).startsWith('notifications/')) send({ jsonrpc: '2.0', id, error: { code: -32601, message: `Yöntem yok: ${method}` } });
}

let buf = '';
process.stdin.setEncoding('utf8');
process.stdin.on('data', (d) => {
  buf += d;
  let i;
  while ((i = buf.indexOf('\n')) >= 0) {
    const line = buf.slice(0, i).trim(); buf = buf.slice(i + 1);
    if (!line) continue;
    let msg; try { msg = JSON.parse(line); } catch { send({ jsonrpc: '2.0', id: null, error: { code: -32700, message: 'JSON ayrıştırılamadı' } }); continue; }
    Promise.resolve(handle(msg)).catch((e) => send({ jsonrpc: '2.0', id: msg.id ?? null, error: { code: -32603, message: e.message } }));
  }
});
