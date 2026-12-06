# Mobil uygulama planı (telefon + tablet)

Amaç: Scuba Map telefon ve tablette ana ekrana eklenmiş bir uygulama (PWA) olarak açılsın. Mobilde odak haritayı **görmek** (kaydırma, yakınlaşma, üstten ve su altından bakma); tüm editör araçları yine dokunmaya uyarlanmış olarak kullanılabilir. Simülasyon da mobilde var: ana ekrandan açılır, yalnız yatay ekranda oynanır (aşağıda "Mobil simülasyon").

## Alınan kararlar

| Konu | Karar |
| --- | --- |
| Tarayıcıda açılırsa | Tam ekran kurulum perdesi; site arkada kullanılamaz. iOS: Paylaş → Ana Ekrana Ekle adımları. Android: "Uygulamayı yükle" düğmesi (`beforeinstallprompt`). |
| Perde nerede | Telefon ve tablet tarayıcılarında kurulum ekranı çıkar. Masaüstü tarayıcısı uygulamayı doğrudan açar. |
| Mobil sayılan cihaz | iPhone, iPad (klavye/trackpad bağlı olsa da), Android telefon ve tablet. Dokunmatik Windows dizüstü masaüstü sayılır. |
| Simülasyon | Ana ekrandaki "Simülasyona git" ile açılır. Harita içindeki "Dalışı dene" mobilde yok (üst çubuk kalabalıklaşmasın). Ayrıntılar aşağıda. |
| Düzenleme | Tüm araçlar açık, kayıt mümkün. |
| Kamera jestleri | Araç seçili değilken: 1 parmak kaydır, 2 parmak sıkıştır = yakınlaş, çevir = döndür, birlikte yukarı/aşağı = eğim. Araç seçiliyken: 1 parmak aracı kullanır, 2 parmak kaydır + yakınlaş + döndür; eğim için üstten-bak düğmesi ve eğim kaydırıcısı. |
| Su altı bakışı | Sol altta sanal joystick, sağda alçal/yüksel düğmeleri, ekranın geri kalanında sürükleyerek bakma. |
| Paneller | Sol araç şeridi (yalnız simgeler) ve sağ ayar paneli kayan çekmece. Varsayılan kapalı, haritaya dokununca kapanır; tablette sağ panel sabitlenebilir. |
| Üst çubuk (mobil) | Her zaman görünen: Görünüm (Derinlik/Net/Doğal), su altı bakışı + üstten bak, geri al/yinele, Kaydet. Gerisi ⋯ menüsünde (kontur aralığı, ortala, uçuş, mini harita, katmanlar, ara, geçmiş, Dosya). En solda logo yerine ‹ (haritayı kapat). |
| Ekran yönü | Başlangıç ekranı dikey, açık harita yatay. Sistem yönü değiştirilemezse uygulama kendi görünümünü döndürür ve dokunma koordinatlarını buna uyarlar. |
| Çevrimdışı | Tam çevrimdışı: service worker uygulamayı, Three.js'i, yazı tiplerini ve resmî haritaları önbelleğe alır; yeni sürümde "Güncelleme var" bildirimi. |
| Kişisel haritalar | Şimdilik dosyayla: .json indir / Dosyalar'dan yükle, mobilde Paylaş menüsüyle gönder. Bulut senkronu sonraki aşama. |
| Performans | Mobilde varsayılan "Orta", kare hızı düşerse kendini kısar; Düşük/Orta/Yüksek seçilebilir. |

## Aşamalar (her biri ayrı commit, sonunda kullanıcıya gösterilir)

### 1. PWA temeli
- `manifest.webmanifest`: ad Scuba Map, `display: standalone`, `orientation: any`, tema rengi, ikonlar (192, 512, maskable) ve iOS için 180 px `apple-touch-icon` PNG (logodan üretilir).
- Three.js r160 (`three.module.js` + `OrbitControls`, `BufferGeometryUtils`) depoya `vendor/three/` altına alınır, import map yerelden yükler. Yazı tipleri (Barlow, Barlow Condensed, Inter) woff2 olarak `vendor/fonts/` altına. Masaüstü de bunları kullanır, CDN bağımlılığı kalkar.
- `sw.js`: uygulama kabuğu cache-first, `maps/index.json` ve harita dosyaları network-first + önbellek yedeği. Önbellek adı sürüme bağlı (`build-static` commit kimliğini yazar). Yeni sürüm bekliyorsa toast: "Güncelleme var · Yenile".
- `navigator.storage.persist()` ile kalıcı depolama istenir.
- Kurulum ekranı, telefon ve tablet uygulama penceresi dışında algılandığında gösterilir. iPad'in masaüstü kullanıcı aracısında dokunma sayısı, Chromium'da cihaz ipuçları da kullanılır.
- `build-static` ve `tests/static-build.test.mjs` yeni dosyaları (manifest, sw, ikonlar, vendor) içerecek şekilde güncellenir.

### 2. Mobil kabuk
- `<html class="is-mobile">`; `viewport-fit=cover`, safe-area boşlukları (çentik), sayfa yakınlaştırma ve çekip-yenileme kapalı (`touch-action`, `overscroll-behavior`).
- Simülasyon (ilk aşamada) gizlenir; sonradan eklendi, bkz. "Mobil simülasyon".
- Üst çubuk + ⋯ menüsü, sol/sağ çekmeceler ve haritaya geçişte yatay görünüm.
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
- Sistem yönü kilitlenemezse uygulama kendi görünümünü döndürür. iOS web uygulaması tarayıcı çubukları olmadan açılır ve güvenli alanları gözetir. Web titreşim API’si iOS’ta desteklenmez.
- Android'de yükle düğmesi yalnız Chrome tabanlı tarayıcılarda çıkar; diğerlerinde menüden "Ana ekrana ekle" talimatı gösterilir.

## Mobil simülasyon

Amaç: Derinlik simülasyonu telefonda ve tablette dokunmatik kontrollerle, yatay ekranda oynanabilsin. Fizik, görüntü ve değerlendirme masaüstüyle aynı; yalnız girdi ve arayüz değişir.

### Kararlar

| Konu | Karar |
| --- | --- |
| Giriş | Ana ekranın "Başlat" bölümünün başında "Simülasyona git". Komut paletinde de var. Harita içinde simülasyon düğmesi yok. Android'de tam ekran istenir. |
| Ekran yönü | Yatay; başlangıç ekranına dönünce dikey. Önce sistem yönü istenir, gerektiğinde uygulama görünümü döndürülür. |
| Yüzme | Sol altta sabit joystick: ileri/geri ve yana. Ölü bölge %15, ara değerler hafif vuruş. Güçlü vuruş sağ altta ayrı, basılı tutulan "Güçlü" düğmesi (Shift). |
| Bakış | Kontrol olmayan her yerde tek parmak sürükleme (editördeki su altı bakışıyla aynı yön). Ayarlar'da "Bakış hassasiyeti" ve "Dikey eksen". |
| Yüzerlilik | Sağ altta basılı tutulan "BC Şişir" ve "BC Boşalt" (Q / E). Yüksel/alçal kısayolu yok, fizik gerçekçi kalır (Mert'in seçimi). |
| Kulak | Sağ altta "Eşitle" (V); kulak uyarısında sarı, ağrıda kırmızı yanıp söner. |
| Dalış bilgisayarı | "Bilgisayar" düğmesi bileği kaldırır/indirir (G kilidi). Bilek kalkıkken ‹ ▲ ▼ › düğmeleri: sayfa / satır ve ayar (ok tuşları). |
| Bağlamsal eylem | Alt ortada büyük düğme: teknede "Suya atla" / kıyıda "Suya gir", yüzeyde bitirilebilirken "Dalışı bitir" (Enter). Suya girmeden dalış bilgisayarına en az 1,5 sn bakmak zorunlu (masaüstünde de); o zamana kadar düğme yok ve Bilgisayar düğmesi yanıp söner. |
| Çoklu dokunma | Anlık düğmeler `click` yerine `pointerup` ile çalışır: tarayıcı başka bir parmak ekrandayken `click` üretmediği için joystick basılıyken de Eşitle, fener, harita, tablet çalışır. |
| Küçük düğmeler | Sağ üstte: zaman hızlandırma (basılı tut, T), mini harita (M), dalış tableti (R, rota varsa), fener (F), duraklat (Esc). |
| HUD | Durum kümesi (derinlik, BC, hava, kulak) sol üstte, mini harita altında; komut balonu alt ortada, klavye harfleri gizli. Dalış tableti sağdaki düğme kümesinin solunda, tam boy; uzun rota parmakla kaydırılır, bilek kalkınca gizlenir. |
| Menüler | Satırlara dokunulur, ‹ › düğmeleri büyük; klavye ipuçları gizli; ekipman, ayarlar ve kontrollerde "‹ Geri"; uzun paneller kaydırılır; dalış noktasında yatay kaydırma noktayı değiştirir. Kontroller ekranı dokunmatik karşılıkları anlatır. Değerlendirme kaydırılır, düğmeler altta sabit. |
| Titreşim | Mercana çarpma, bilgisayar alarmı, kulak ağrısı başlangıcı, kulak zarı yırtılması ve hava bitmesinde (Android; iOS desteklemez). |
| Jiroskop | Şimdilik yok (Mert'in seçimi; sonra Ayarlar'da isteğe bağlı eklenebilir). |
| Performans | Mobil kalite profili (prefs.mquality) simülasyonda da geçerli; kare hızı ~60'ta sınırlı, düşük kare hızında kalite bir kademe kısılır, gölge haritası seyrek güncellenir. Su altı görüş sınırı ve LOD'lar aynen çalışır. Kostik görünümüne dokunulmaz. |

### Uygulama
- `js/ui/touch.js`: dokunmatik katman (joystick, bakış, düğmeler); basılı düğmeler `main.js`'in `keys` kümesine yazar, böylece fizik ve istemler klavyeyle aynı yoldan çalışır.
- `main.js`: işaretçi kilidi mobilde yok; `simulate()` joystick'i klavyeyle birleştirir; uygulama yönü, desteklenen cihazlarda titreşim; mobil kare sınırı ve gölge seyreltme tüm durumlarda.
- `menu.js`: mobil etiketler ve mobil kalite ayarı, dalış noktası kaydırma.
- `css/style.css` "MOBİL SİMÜLASYON" bölümü.

### Test
- Playwright, Pixel 7 yatay öykünme: ana ekran → menü → nokta → ekipman → tekne → suya giriş → dalış, bilek, duraklat, ayarlar, kontroller, eski dik ekran perdesi ve değerlendirme.
- Gerçek his (joystick, çok parmak) Mert'in Android telefon ve tabletinde.
