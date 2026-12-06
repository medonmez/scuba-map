# Teknik Mimari ve Harita Formatı (`Scuba Map` / `Derinlik`)

Bu belge, projeye yeni katılan geliştiriciler ve kodlama ajanları için modül yapısını, veri akışını, `derinlik-map` dosya biçimini ve yaygın değiştirme kurallarını özetler. Ajan kuralları ve komutlar için kökteki [`AGENTS.md`](../AGENTS.md) dosyasına bakın.

---

## 1. Üst Düzey Veri Akışı

Uygulama derleyicisiz (bundler'sız) saf ES modülleriyle çalışır. Üç tüketici — **simülasyon**, **harita editörü** ve **MCP sunucusu** — aynı çekirdek harita motorunu (`js/maps/core.js`) paylaşır:

```mermaid
flowchart TD
  M["maps/*.json · IndexedDB (js/storage.js)"] --> C["js/maps/core.js<br/>encode/decode · arazi · rota · OBJECTS"]
  C --> W["js/render/world.js<br/>Arazi · LOD · Posidonia · yapılar · editör canlıları"]
  C --> L["js/render/life.js<br/>Sürüler · ResidentActor · Biolum · kabarcık/tortu"]
  S["js/render/species.js<br/>24 Türkiye türü · bölge/mevsim"] --> T["fauna-tex.js + fauna-geo.js"]
  T --> L
  T --> W
  W --> MAIN["js/main.js<br/>Durum makinesi · ışık (gündüz/gece) · oyun döngüsü"]
  L --> MAIN
  P["js/physics/* + computer.js"] --> MAIN
  ED["js/editor/*<br/>editör · paneller · brifing turu/kartı · dokunma"] --> MAIN
  C --> MCP["tools/mcp/derinlik-maps.mjs<br/>Claude/Codex harita üretim sunucusu"]
```

### Durum Makinesi (`js/main.js`)
- `editor` → Harita editörü (varsayılan başlangıç; ışık her zaman gündüzdür, `isNight() === false`).
- `menu` → Simülasyon ana menüsü, dalış noktası seçimi, ekipman (Gündüz/Gece canlı 3B arka plan önizlemeli).
- `boat` → Tekne kıçında veya kıyı girişi karasında hazırlık (suya girmeden bilgisayar kontrolü zorunludur).
- `dive` → Birinci şahıs su altı simülasyonu.
- `debrief` → Dalış sonrası puanlama, profil ve navigasyon izi karşılaştırması.

---

## 2. Harita Dosya Biçimi (`derinlik-map`, Sürüm 1)

Haritalar `maps/<id>.json` olarak saklanır ve `js/maps/core.js` içindeki `encode(m)` / `decode(j)` ile okunup yazılır.

- **Koordinat sistemi:** Metre, harita merkezi `(0, 0)`. `+x` doğu, `+z` güney (`-z` kuzey / pusula 0°).
- **Yükseklik (`heights`):** Deniz seviyesi `0`; su altı negatif (ör. 18 m derinlik = `-18.0`), kara pozitif. `Int16Array` (santimetre, `×100`) → Base64.
- **Zemin katmanları (`rock`, `seagrass`):** `0..1` yoğunluk, `Uint8Array` (`×255`) → Base64.

```json
{
  "format": "derinlik-map",
  "version": 1,
  "id": "oasis-banko",
  "name": "Oasis Banko",
  "kind": "Banko",
  "description": "…",
  "region": "kas",
  "official": true,
  "size": 260,
  "res": 209,
  "seed": 42,
  "terrain": { "detail": 1, "rockTone": "light", "noiseOx": 0, "noiseOz": 0 },
  "water": {
    "preset": "aegean", "visibility": 35, "temp": 26, "tempDeep": 20, "thermocline": 16,
    "current": { "speed": 0.08, "heading": 120 }, "surge": 0.25, "waves": 0.6,
    "sunElev": 64, "sunAz": 148, "sunDate": "2026-07-15", "sunTime": "11:30", "particles": 0.8
  },
  "boat": { "x": -90.7, "z": 90.7, "yaw": 0.4 },
  "entry": null,
  "farBoat": true,
  "life": { "fish": 2.2, "ecosystem": "kas", "biolum": 1.3, "species": { "papaz": 3, "balon": 0, "caretta": 1 } },
  "route": { "pts": [{ "x": -90.7, "z": 90.7, "n": "Tekne" }], "loop": true },
  "heights": "<base64 Int16>",
  "rock": "<base64 Uint8>",
  "seagrass": "<base64 Uint8>",
  "objects": [
    ["boulder", -76.2, -62.5, 1.4, 2.8],
    ["dakota_wing", 68.05, 8.41, 0.2, 1.0, 0.08, -0.15],
    ["orfoz", -85, -60, 1.2, 1.3]
  ]
}
```

- `objects` dizisi kompakt dizi biçimindedir: `[tür, x, z, rotY, ölçek]` (eğimli yapılarda isteğe bağlı `pitch, roll`).
- `entry` varsa (`{ x, z, heading }`), dalış tekne yerine kıyıdan başlar; hazırlık noktası (`entryStand`) girişin arkasındaki karada otomatik bulunur.

---

## 3. Türkiye Deniz Canlıları & Gündüz/Gece Mimarisi

- **Katalog (`js/render/species.js`):** DOM ve Three.js bağımsız saf veri modülü.
  - **16 sürü/gezici tür:** `papaz`, `karagoz`, `sargoz`, `sarpa`, `kupa`, `gelin`, `gun`, `kardinal`, `sokar` (istilacı), `balon` (istilacı), `aslan_gezici` (istilacı), `kulah` (istilacı), `iskaroz`, `barakuda`, `akya`, `kalamar`.
  - **8 editörden yerleştirilebilir yerleşik tür (`OBJECTS` altında `creature: true`):** `orfoz`, `muren`, `ahtapot`, `aslan` (istilacı), `iskorpit`, `vatoz`, `bocek`, `caretta`.
  - `resolveEcosystem(map)` ve `buildEcosystemPlan(map)` bölge (`kas` / `bodrum` / `ibrice`) ve ay/sıcaklık (mevsim) ile otomatik sürü ve eksik bölgeci canlı planını üretir.
  - `life.species` varsa (editörde **Canlılar** aracı, MCP'de `set_life`) plan bu elle listeden gelir: sürüler 0–3 seviye (`SCHOOL_LEVELS`), yerleşikler elle konanlara ek 0–5 otomatik birey. Yoksa `suggestSpecies(map)` önerisi kullanılır. Eski `turtle` / `invasives` bayrakları yalnız otomatik modda okunur.
- **Görsel üretim (`fauna-tex.js` + `fauna-geo.js`):** Tür başına bir kez üretilen 256×128 Canvas2D doku önbelleği + loft kesitli balık/yüzgeç ve özel anatomi geometrileri.
- **Editör ↔ Simülasyon geçişi (kritik kural):**
  - Editördeki `applyLayers()` fonksiyonu sahnedeki `userData.layer` taşıyan tüm düğümlerin görünürlüğünü üzerine yazar.
  - Bu yüzden editörde seçilebilen statik canlılar `world.js` içinde `userData.layer`'sız `creatureStatics` grubunda, simülasyondaki hareketli canlılar ise `life.js` içinde `userData.layer`'sız `residentsGroup` grubunda tutulur.
  - `main.js` içindeki `applyLighting()`, `state === 'editor'` durumuna göre bu iki üst grubu karşılıklı açıp kapatır.
- **Gece ve Biyolüminesans:** `water.js` gökyüzünde (`uNight`), yüzeyde ve post-FX fener konisinde (`uTorch`) gece geçişini yönetir. `Biolum` parçacık sistemi gece dalışında hareket/paletle elektrik-mavi plankton parıltısı üretir; fener açıkken soluklaşır, `F` ile fener kapatıldığında tam parlaklığa çıkar.

---

## 4. Depolama, Statik Yayın ve Güvenlik

- **Yerel geliştirme (`tools/serve.py`):**
  - Haritalar doğrudan `maps/<id>.json` dosyasına yazılır; `official: true` haritalarda `X-Map-Password` başlığı istenir.
  - Gizli dizinler (`.git`, `.env`, `.trash` vb.) ve `maps/kaynak/` HTTP isteklerine kapatılmıştır.
- **Statik PWA yayını (`tools/build-static.mjs` + `sw.js`):**
  - `index.html` içine `data-hosting="static"` yazar, `js/brand.js` içindeki `MASTER_SHA256`'yı `null` yapar.
  - Yalnız `official: true` haritaları kopyalar, her biri için `maps/thumbs/<id>.png` (384×384) ve hafif `maps/index.json` kataloğunu üretir.
  - Cloudflare Pages `_headers` dosyasına katı CSP (`default-src 'self'`, importmap için otomatik `sha256-...` hash) yazar.
  - `sw.js` iki ayrı önbellek yönetir: uygulama kabuğu (`scuba-map-app-<hash>`) ve resmî haritalar için delta önbelleği (`scuba-map-maps-v1`, yalnız değişen harita iner).
- **Tarayıcı depolaması (`js/storage.js`):** Ziyaretçinin kişisel haritaları, taslakları, referans görüntüleri ve önizleme önbelleği IndexedDB (`derinlik-db`) içinde saklanır; eski `localStorage` verileri açılışta tek seferlik taşınır.

---

## 5. Geliştirici Kontrol Listeleri

### Yeni yerleştirilebilir nesne veya canlı eklerken
1. `js/maps/core.js`: `OBJECTS` tanımı, `OBJ_COLORS` rengi (gerekirse `MIXES` güncellemesi).
2. Görsel geometri & materyal: statik nesne ise `js/render/props.js` + `world.js`; hareketli yerleşik canlı ise `species.js` + `fauna-tex.js` + `fauna-geo.js` + `life.js` + `world.js`.
3. `tools/mcp/guides/doldurma.md` (ve gerekirse `tools/mcp/derinlik-maps.mjs`).
4. `tests/` altında kodlama/çözme testi + `npm test`.

### `patchMaterial` içine yeni shader seçeneği eklerken
1. `js/render/water.js`: vertex/fragment yaması + `mat.customProgramCacheKey()` içine yeni anahtarın eklenmesi (aksi halde Three.js farklı programları karıştırır).

### Yeni resmî harita eklerken / güncellerken
1. Haritayı `maps/<id>.json` olarak kaydet (`official: true`, geçerli `region`).
2. `npm test` ile `static-build` ve doğrulamayı çalıştır.
3. `main` dalına pushla → GitHub Actions testleri koşar, statik paketi oluşturur ve Cloudflare Pages (`busas-maps`) üzerine yayınlar.
