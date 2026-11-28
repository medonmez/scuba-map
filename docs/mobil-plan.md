# Mobil uygulama planı (telefon + tablet)

Amaç: Scuba Map telefon ve tablette ana ekrana eklenmiş bir uygulama (PWA) olarak açılsın. Mobilde odak haritayı **görmek** (kaydırma, yakınlaşma, üstten ve su altından bakma); tüm editör araçları yine dokunmaya uyarlanmış olarak kullanılabilir. Simülasyon mobilde yok.

## Alınan kararlar

| Konu | Karar |
| --- | --- |
| Tarayıcıda açılırsa | Tam ekran kurulum perdesi; site arkada kullanılamaz. iOS: Paylaş → Ana Ekrana Ekle adımları. Android: "Uygulamayı yükle" düğmesi (`beforeinstallprompt`). |
| Perde nerede | Yalnız HTTPS'te (canlı site). Yerel sunucuda (http, LAN) perde yok, mobil arayüz tarayıcıda açılır. |
| Mobil sayılan cihaz | iPhone, iPad (klavye/trackpad bağlı olsa da), Android telefon ve tablet. Dokunmatik Windows dizüstü masaüstü sayılır. |
| Simülasyon | Mobilde yok: "Simülasyona git" ve "Dalışı dene" gizli, simülasyon menüsü hiç yüklenmez. |
| Düzenleme | Tüm araçlar açık, kayıt mümkün. |
| Kamera jestleri | Araç seçili değilken: 1 parmak kaydır, 2 parmak sıkıştır = yakınlaş, çevir = döndür, birlikte yukarı/aşağı = eğim. Araç seçiliyken: 1 parmak aracı kullanır, 2 parmak kaydır + yakınlaş + döndür; eğim için üstten-bak düğmesi ve eğim kaydırıcısı. |
| Su altı bakışı | Sol altta sanal joystick, sağda alçal/yüksel düğmeleri, ekranın geri kalanında sürükleyerek bakma. |
| Paneller | Sol araç şeridi (yalnız simgeler) ve sağ ayar paneli kayan çekmece. Varsayılan kapalı, haritaya dokununca kapanır; tablette sağ panel sabitlenebilir. |
| Üst çubuk (mobil) | Her zaman görünen: Görünüm (Derinlik/Net/Doğal), su altı bakışı + üstten bak, geri al/yinele, Kaydet. Gerisi ⋯ menüsünde (kontur aralığı, ortala, uçuş, mini harita, katmanlar, ara, geçmiş, Dosya). En solda logo yerine ‹ (haritayı kapat). |
| Ekran yönü | Başlangıç ekranı dik ya da yatay. Harita açıkken dik tutulursa "Cihazı çevir" perdesi (iOS yön kilidine izin vermez). |
| Çevrimdışı | Tam çevrimdışı: service worker uygulamayı, Three.js'i, yazı tiplerini ve resmî haritaları önbelleğe alır; yeni sürümde "Güncelleme var" bildirimi. |
| Kişisel haritalar | Şimdilik dosyayla: .json indir / Dosyalar'dan yükle, mobilde Paylaş menüsüyle gönder. Bulut senkronu sonraki aşama. |
| Performans | Mobilde varsayılan "Orta", kare hızı düşerse kendini kısar; Düşük/Orta/Yüksek seçilebilir. |

## Aşamalar (her biri ayrı commit, sonunda kullanıcıya gösterilir)

### 1. PWA temeli
- `manifest.webmanifest`: ad Scuba Map, `display: standalone`, `orientation: any`, tema rengi, ikonlar (192, 512, maskable) ve iOS için 180 px `apple-touch-icon` PNG (logodan üretilir).
- Three.js r160 (`three.module.js` + `OrbitControls`, `BufferGeometryUtils`) depoya `vendor/three/` altına alınır, import map yerelden yükler. Yazı tipleri (Barlow, Barlow Condensed, Inter) woff2 olarak `vendor/fonts/` altına. Masaüstü de bunları kullanır, CDN bağımlılığı kalkar.
- `sw.js`: uygulama kabuğu cache-first, `maps/index.json` ve harita dosyaları network-first + önbellek yedeği. Önbellek adı sürüme bağlı (`build-static` commit kimliğini yazar). Yeni sürüm bekliyorsa toast: "Güncelleme var · Yenile".
- `navigator.storage.persist()` ile kalıcı depolama istenir.
- Kurulum perdesi: `isMobile` (UA iPhone/iPad/Android ya da `MacIntel` + `maxTouchPoints > 1`) ve `!standalone` (`display-mode: standalone` / `navigator.standalone`) ve `https:` ise.
- `build-static` ve `tests/static-build.test.mjs` yeni dosyaları (manifest, sw, ikonlar, vendor) içerecek şekilde güncellenir.

### 2. Mobil kabuk
- `<html class="is-mobile">`; `viewport-fit=cover`, safe-area boşlukları (çentik), sayfa yakınlaştırma ve çekip-yenileme kapalı (`touch-action`, `overscroll-behavior`).
- Simülasyon gizlenir ve `main.js` mobilde sim menüsünü kurmaz.
- Üst çubuk + ⋯ menüsü, sol/sağ çekmeceler, dik ekran perdesi.
- Dokunma hedefleri en az 40 px; kaydırıcılar ve menüler buna göre büyür.

### 3. Dokunma
- Kamera: `OrbitControls` dokunma eşlemesi (`touches`) + eğim jesti; araç seçiliyken tek parmağı araca veren kendi işaretçi takibimiz.
- Klavye/fareye bağlı şeyler için karşılıklar:
  - Enter (iğne/kontur/dizi uygula) → yüzen "Uygula / İptal" düğmeleri.
  - Alt+tık (iğne sil, derinlik hedefle) → uzun basma.
  - Shift+tık (seçime ekle) → paneldeki "Çoklu seçim" anahtarı.
  - Fırça boyutu `[ ]` → panelde kaydırıcı.
  - İmleç altındaki nokta bilgisi → parmağın bıraktığı nokta.
- Su altı bakışı joystick'i.
- Mobil gezinme rehberi: aynı açılış penceresi, klavye yerine jest çizimleriyle.

### 4. Performans
- Kalite profilleri: piksel oranı tavanı, Posidonia kabuk katmanı (16 → 8), balık sayısı, post-proses ayrıntısı.
- Kare hızı ölçümüyle otomatik kısma; Ayarlar'da Düşük/Orta/Yüksek.

## Test
- Tarayıcı panelinde mobil öykünme (375×812, 812×375, tablet) ile yerleşim ve tek dokunuş.
- Çok parmaklı jestler öykünmede güvenilmez: jest matematiği birim testiyle, gerçek his kullanıcının iPhone/Android cihazında canlı sitede.
- Kurulum ve çevrimdışı akışı yalnız canlı sitede (HTTPS) denenebilir.

## Bilinen kısıtlar
- iOS'ta ana ekran uygulamasının depolaması Safari'den ayrıdır; kurulumdan önce Safari'de kaydedilen bir şey uygulamaya geçmez (perde zaten tarayıcı kullanımını engelliyor).
- iOS ekran yönünü kilitlemeye izin vermez; bu yüzden dik ekranda perde gösteriliyor.
- Android'de yükle düğmesi yalnız Chrome tabanlı tarayıcılarda çıkar; diğerlerinde menüden "Ana ekrana ekle" talimatı gösterilir.
