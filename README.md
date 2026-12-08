# Scuba Map

Gerçek dalış noktalarının 1:1 haritalarını kuran bir **harita editörü**. Haritalar aynı uygulamadaki **Derinlik** dalış simülasyonunda denenir: birinci şahıs, fizik ağırlıklı bir scuba dalışı. Tekneden ya da kıyıdan suya girer, dalışı inişten yüzeye kadar kesintisiz yaşarsın.

> Uygulama adı (Scuba Map) çalışma adıdır; `js/brand.js` dosyasından değişir.

## Kurulum ve çalıştırma

Gerekenler: **Python 3** (sunucu, ek paket yok), WebGL2 destekleyen güncel bir tarayıcı (Three.js r160 ve yazı tipleri `vendor/` altında, internet gerekmez). MCP için ayrıca **Node.js 18+**.

```bash
git clone https://github.com/medonmez/scuba-map.git
cd scuba-map
./start.sh
```

Depo özeldir: klonlamadan önce o bilgisayarda GitHub'a giriş yap (`gh auth login`) ya da `gh repo clone medonmez/scuba-map` kullan.

`./start.sh` sunucuyu başlatır ve tarayıcıda <http://localhost:8123> adresini açar. Port doluysa sıradaki boş portu kullanır. Durdurmak için Ctrl+C.

Başka yollar:

- **macOS:** Finder'da `start.command` dosyasına çift tıkla. İlk seferde macOS onay isteyebilir: sağ tık → Aç.
- **Windows:** `start.bat` dosyasına çift tıkla.
- **Elle:** `python3 tools/serve.py [port] [--open] [--host 0.0.0.0]` ya da `npm start`.

ES modülleri `file://` üzerinden yüklenmez; `index.html` dosyasını doğrudan açma, sunucuyu kullan. Sunucu ayrıca haritaları `maps/` klasörüne kaydeder. Sunucu yoksa (statik barındırma) haritalar tarayıcıya kaydedilir.

### Statik yayın

`main` dalına gelen güncellemelerde GitHub Actions testleri çalıştırır ve statik paketi [maps.busas.app](https://maps.busas.app/) için `busas-maps` Cloudflare Pages projesine yükler. Resmî listeyi güncellemek için `maps/` altındaki `official` işaretli haritayı commit edip `main` dalına gönder. Kişisel haritalar ziyaretçinin tarayıcısında saklanır.

Canlı site bir PWA'dır: service worker uygulama kabuğunu ve önizlemeleri ayrı, resmî haritaları ise **delta önbelleğinde** (güncellemede yalnız değişen harita iner) saklar; internetsiz de açılır ve yeni sürümde "Yeni sürüm hazır · Yenile" bildirimi çıkar. Kişisel haritalar, taslaklar ve referans görüntüler tarayıcıda **IndexedDB** (`js/storage.js`) içinde tutulur. Statik derleme Cloudflare Pages için katı CSP (`_headers`) üretir. Telefon ve tablette site yalnız ana ekrana eklenmiş uygulama olarak çalışır; tarayıcıda açılırsa kurulum talimatı gösterilir (`?kurulum` ile önizlenebilir). Mobil başlangıç ekranı dikey, editör ve simülasyon yatay açılır. Tür Koleksiyonu, keşfedilen türlerin bilgilerini, oyundan çekilen su altı görüntülerini ve atıflı gerçek fotoğrafları çevrimdışı gösterir. Teknik belgeler: [`docs/mimari.md`](docs/mimari.md), [`docs/mobil-plan.md`](docs/mobil-plan.md), ajan rehberi: [`AGENTS.md`](AGENTS.md).

`npm run build:static` web uygulamasını ve resmî haritaları yerelde geçici bir klasöre hazırlar. Otomatik yayın GitHub Actions'taki `CLOUDFLARE_ACCOUNT_ID` ve `CLOUDFLARE_API_TOKEN` gizli değerlerini kullanır.

## Uygulamanın düzeni

- Uygulama **harita editörüyle** açılır. Harita açık değilken ortada **başlangıç ekranı** görünür:
  - **Başlat:** Yeni harita, Harita aç, Bilgisayardan yükle.
  - **Son açılanlar.**
  - **Resmî haritalar** bölgelere göre (Kaş, Bodrum, İbrice) ve **Çalışmalarım**, derinlik önizlemeli kartlarla.
  - Haritalarda **arama** kutusu. Karta sağ tık ya da **⋯** düğmesi: Aç, Kopyasını oluştur, Bilgisayara indir, Sil.
  - Kaydedilmemiş bir **taslak** varsa üstte "Geri yükle" şeridi çıkar.
- Başlangıç ekranının sağ üstündeki **Simülasyona git**, Derinlik dalış simülasyonunun menüsünü açar: Dalışa Başla, Dalış Noktaları, Ayarlar, Kontroller. Oradan **Harita Editörüne Dön** ya da **Esc** ile geri dönülür.
- Harita açıkken üst çubuk:
  - En solda **Dalışı dene**, en sağda **Haritayı kapat**.
  - Haritalar her açılışta **Derinlik** görünümünde başlar: renk bantları, eş derinlik çizgileri ve ızgara. Net ve Doğal görünümlere üst çubuktan ya da Tab ile geçilir.
- **Komut paleti (Ctrl/⌘+K):** araç, eylem, görünüm, katman ya da harita adı yazıp Enter.
- **Kısayollar (?):** tüm klavye kısayollarını gösteren pencere. Alt çubuktaki "Kısayollar" da açar.
- **Taslak kurtarma:** kaydedilmemiş değişiklikler 5 sn'de bir tarayıcıya yedeklenir. Sayfa kapanır ya da çökerse başlangıç ekranı taslağı geri yüklemeyi önerir.

### Resmî haritalar ve Çalışmalarım

- **Resmî haritalar** (`"official": true`) bölgelerin sabit setidir ve kilitlidir.
  - Üst çubukta adın altında **Resmî** rozeti görünür.
  - **Kaydet**'e basınca iki seçenek sunulur: **ana şifreyle** üzerine yaz ya da **Kopyasını kaydet** ile ayrı bir harita olarak Çalışmalarım'a al.
  - Şifre bir kez doğru girilince oturum boyunca hatırlanır (rozet: "kilit açık"). Rozete tıklayınca yeniden kilitlenir.
  - Resmî bir haritayı silmek de ana şifre ister.
- **Çalışmalarım**: kopyalar, yeni haritalar ve bilgisayardan yüklenen dosyalar. Bunlar serbestçe kaydedilir.
  - **Dosya → Resmî haritalara ekle** (ana şifre) bir çalışmayı seçilen bölgenin resmî haritası yapar.
- Kilidi sunucu uygular: şifresiz yazma ve silme istekleri 403 alır.
  - Şifre kodda düz metin olarak durmaz (SHA-256 özeti, `js/brand.js` ve `tools/serve.py`).
  - Sunucu tarafında `DERINLIK_MAP_PASSWORD` ortam değişkeniyle değiştirilebilir. Tarayıcı yedeği için `js/brand.js` dosyasındaki özeti de güncelle.
  - Bu kilit kazara üzerine yazmayı önler; güvenlik sınırı değildir. Dosyalara erişimi olan herkes onları değiştirebilir.

## Kontroller

| Tuş | İşlev |
| --- | --- |
| Fare | Bakış ve gövde yönü (tıklayınca imleç kilitlenir) |
| W / S | Fin vuruşu ileri / geri vuruş (ileri giderken frenler) |
| A / D | Yana el sculling |
| Shift | Güçlü fin vuruşu (efor ve tüketim artar) |
| Q / E | BC şişir / boşalt (basılı tut) |
| V | Kulak eşitle (Valsalva) |
| F | Dalış feneri |
| G | Kolu kaldır: bilek bilgisayarı ve SPG (basılı tut; kısa dokunuş kilitler/indirir) |
| ↑ ↓ / tekerlek | Kol kalkıkken: bilgisayar ekranları (teknede: ayar satırları) |
| ← → | Kol kalkıkken: teknede ayar değeri; pusula ekranında → rota kaydet, ← sil |
| T | Zamanı ×6 hızlandır (basılı, yavaşken — emniyet beklemesi için) |
| R | Dalış tableti (rotalı haritalarda) |
| M | Mini harita (kuzey yukarı; rota gösterilmez). Ayarlar'dan da açılıp kapanır, varsayılan kapalı |
| Enter | Suya gir / yüzeyde dalışı bitir |
| Esc | Duraklat menüsü |

## Arayüz

- Dalış noktaları **bölgelere** ayrılır: Kaş, Bodrum, İbrice (resmî haritalar) ve Çalışmalarım. Nokta seçiminde ↑↓ bölge, ←→ nokta değiştirir. Haritanın bölgesi editörde Bilgi panelinden (I) ya da MCP'de `set_info region` ile seçilir.
- Simülasyonun canlı su altı arka planlı bir menüsü var (başlangıç ekranında **Simülasyona git**): **Dalışa Başla → Dalış noktası → Ekipman → Tekne**. Ekipman ekranında **Zaman** seçeneğiyle **Gündüz** veya **Gece (fenerle)** dalışı seçilebilir; arkadaki 3B sahne anında gece/gündüz moduna geçer. Menüler ok tuşları, Enter/Esc, fare ya da mobilde dokunmayla gezilir. Ayarlar, ekipman ve bilgisayar tercihleri tarayıcıda saklanır.
- **Gece dalışı ve biyolüminesans:** Gece modunda gökyüzü yıldızlı ve ay ışıklıdır; tekne kıçında güverte lambası ve su altı dönüş işaret feneri yanar, dalgıç feneri (`F`) otomatik açılır ve suda hacimsel ışık hüzmesi oluşturur. Gündüz balıkları kayalara çekilirken gece türleri (*müren, ahtapot, kardinal, aslan balığı, böcek, kalamar*) aktifleşir. Fener kapatıldığında (`F`), palet vuruşu ve hareketle suda elektrik camgöbeği-mavi **biyolüminesans** planktonları parlar.
- **Suya giriş kontrolü:** Teknede veya kıyıda suya girmeden önce dalış bilgisayarına (`G`) bakıp gaz/GF ayarlarını kontrol etmek zorunludur.
- Sol altta yalnız derinlik silik olarak hep görünür; belirgin iniş/çıkışta üstünde dikey hız, emniyet beklemesinde geri sayım, NDL azalınca ya da dekoda kısa bir satır belirir.
- BC göstergesi (yelek, doluluk, akış okları ve denge noktası) yalnız **Q/E** kullanılırken; hava göstergesi suya girişte, her 50 bar düşüşte ve rezervde; kulak göstergesi basınç farkı oluşunca ya da **V**'ye basınca belirir.
- **Dalış bilgisayarı** (Bühlmann ZHL-16C + GF) dört ekranlıdır: **Ana** (derinlik, dk:sn dalış süresi, NDL/emniyet/deko, çıkış hızı yayı, maks/sıcaklık/pO₂), **Pusula** (sayısal yön, kaydedilebilir rota ve ters rota, sapma), **Deko** (GF99, SurfGF, tavan, TTS, 16 dokunun yük grafiği) ve **Profil** (derinlik–zaman grafiği, maks/ort/süre/su sıcaklığı).
- Teknede kol kalkınca **Dalış Ayarı** açılır: O₂ %, GF düşük/yüksek, pO₂ sınırı (MOD gösterilir), emniyet beklemesi (kapalı/3/5 dk), derinlik alarmı, tuzlu/tatlı su. Doku modeli bu ayarlarla çalışır; O₂ ayarı tüpteki gazdan yüksekse bilgisayar iyimser hesaplar ve değerlendirmede ceza alırsın. Ayarlar saklanır.
- Dalış bilgisayarı ve SPG bilekte/eldedir; **G** basılıyken kol görüşe kalkar (durum kümesi o sırada söner). Alarmlar bip ile gelir, kritik alarmda bilgisayar titreşir.
- Gerektiğinde ekranın altında tek satırlık, tuş simgeli bir komut belirir (örn. `V Eşitle`, `E Yavaşla`, `G Bilgisayar`). Önemli olaylar üstte kısa bir bantla geçer. İpuçları Ayarlar'dan kapatılabilir.
- Lens: Bodycam tarzı geniş açı + balık gözü bükmesi (merkez doğal, kenarlar sıkışık), kenara doğru kromatik sapma, belirgin köşe kararması ve hafif gren. Maskede ayrıca kenardan hafif buğu, yüzeyde camdaki damlalar ve maske yarı sudayken su çizgisi.
- **Yüzerlilik yardımı** (Ayarlar, varsayılan açık): nötre yakınken (±2 kg) dikey kaymayı akciğer hacmiyle en fazla ±1.2 kg sönümler — deneyimli dalgıcın bilinçsiz nefes ayarı gibi. BC'nin yerini tutmaz; kapatınca tam gerçekçi davranış.

## Harita editörü

Haritalar `maps/<id>.json` olarak kaydedilir ve simülasyonun **Dalış Noktaları** listesine eklenir. Sunucu yoksa tarayıcıya kaydedilir.

- **Üst çubuk:**
  - **Dalışı dene**, harita adı ve altında Resmî / Çalışmalarım rozeti.
  - Görünüm (Derinlik / Net / Doğal, Tab ile geçilir), üstten bak (**T**), ortala (**F**), uçuş (**G**), su altı bakışı (**H**), **Brifing turu**, **Brifing kartı**, mini harita (**N**).
  - **Dalış brifingi turu ve kartı:** Rotalı haritalarda tek tıkla rota boyunca otomatik **Su altı ↔ Üstten** brifing turu (durak atlama, 1×/2× hız, etrafa bakma) ve çevrimdışı 1920×1080 **Brifing Kartı** (Açık/Koyu tema, PNG indir, mobil paylaşım, A4 yatay PDF yazdırma).
  - **Katmanlar:** nesneleri, Posidonia'yı, balıkları, su yüzeyini, rotayı ve referans görüntüyü göz simgesiyle geçici gizler. Yalnız editörü etkiler.
  - **Ara** (komut paleti), geri al / yinele ve **Geçmiş**: adımlar adlarıyla listelenir, birine tıklayınca oraya dönülür.
  - **Dosya** menüsü, **Kaydet** (kaydedilmemiş değişiklik varsa turuncu yanar; resmî haritada kilit simgesi) ve **Haritayı kapat**.
- **Alt çubuk:** kamera derinliği, imlecin altındaki nokta, aracın ipucu, sunucu bağlantısı, harita dosyası ve kayıt durumu.
- **Ölçek çubuğu:** görüntünün sağ altında, kamera uzaklığına göre metre ölçeği.
- **Dosya menüsü:**
  - Yeni harita ve Haritalar (resmî haritalar bölgelere göre ve Çalışmalarım; aç / sil).
  - Kopyasını kaydet (yeni adla Çalışmalarım'a), Resmî haritalara ekle.
  - Bilgisayara indir / Bilgisayardan yükle (`.json`; yedek ve paylaşım için).
  - Görüntü ya da `.json` dosyasını pencereye sürükleyip bırakmak da olur.
- **Kamera:** Sağ tık döndürür, orta tık / WASD kaydırır, tekerlek yakınlaştırır. Kamera zeminin altına inmez. Sol üstteki pusula kuzeyi gösterir. Alt çubuğun solunda kameranın derinliği ve dibe uzaklığı görünür.
  - **Uçuş (G):** oyun gibi serbest kamera. Sağ tık basılıyken etrafa bak, WASD ile bakılan yöne ilerle, Q/E alçal/yüksel, Shift hızlı, tekerlek ileri/geri. Hız yüksekliğe göre ayarlanır; uçarken araçlar (fırça, yerleştirme) kullanılabilir.
  - **Su altı bakışı (H):** imlecin altındaki noktaya dalgıç gözüyle iner; oyundaki ışık, renk, sis ve geniş açılı maske görünümüyle etrafa bakıp yavaşça yüzebilirsin (WASD, Q/E, sağ tık). Dalışı dene'ye girmeden bir noktanın gerçekte nasıl görüneceğini kontrol etmek için. H ya da Esc önceki kameraya döner.
  - **Mini harita (N):** sol altta derinlik renkli üstten görünüm; kamera konumu ve bakış yönü işaretlidir. Tıkla ya da sürükle: kamera oraya gider.
- **Zemin:** Yükselt (1), Alçalt (2), Yumuşat (3; büyük fırça geniş tepeleri de düzler), **Düzle** (4), **Eğim** (5), Pürüzlendir (6).
  - **Düzle** varsayılan olarak fırçaya ilk bastığın noktanın derinliğine düzler; **Sabit derinlik** seçilirse paneldeki derinliğe. **Alt+tık** bir noktanın derinliğini hedef alır. Sarı halka hedef seviyeyi gösterir.
  - **Eğim** başlangıçtan bitişe sürüklenir; iki nokta arasında düzgün şev oluşturur. Uç derinlikleri zeminden alınır ya da elle girilir.
- **Derinlik:** gerçek bir bölgeyi bilinen derinliklere oturtmak için.
  - **Derinlik iğnesi (P):** haritaya tıkla, derinliği yaz ("bu kayanın dibi 18 m"). İğneler birikir; **Enter** hepsini birlikte uygular. Zemin iğnelerden geçecek şekilde bükülür, mevcut biçim korunur. Birden çok iğne varsa aradaki zemin derinlikler arasında akışır; tek iğne **Etki yarıçapı** kadar etkiler. İğneye tık: derinliği değiştir, Alt+tık: sil.
  - **Eş derinlik çizgisi (C):** referans görüntüdeki izobatı nokta nokta tıkla, Enter ile bitirip derinliğini yaz (ilk noktaya tıklamak çizgiyi kapatır). Çizgiler ve iğneler birlikte uygulanır. ⌫ son noktayı siler, Esc iptal eder.
  - **Sırt / kanal (K):** nokta nokta çizgi çiz, Enter: çizgi boyunca kanal oyar ya da sırt yükseltir. Genişlik, derinlik/yükseklik ve kesit (U, V, dik duvar) ayarlanır; mevcut eğim korunur.
  - Üçü de tek seferliktir: uygulanınca zemine işlenir, Ctrl+Z ile geri alınır.
- **Zemin örtüsü:** Kaya zemin (7), Kum (8), **Posidonia** (9), Çayır sil (0). Kum dalgacıklı ve taneli, kaya tümsekli ve çatlaklı dokuyla çizilir; geçiş kaya tümseklerinin kumdan çıktığı biçimde olur. Posidonia %100 yoğunlukta kesintisiz bir halı oluşturur.
- **Nesne:** **Seç ve düzenle** (V), Yerleştir (Q), **Dizi** (L), Dağıt (E), Nesne sil (R).
  - **Seç ve düzenle:** nesneye tık: seç; Shift+tık: seçime ekle/çıkar; boş yerden sürükle: kutuyla çoklu seçim; seçili nesneyi sürükle: taşı (zemine oturur). `,` `.` döndürür (Shift ile 5°), `-` `=` boyutlandırır, Del siler, Ctrl+C / Ctrl+V (imlecin olduğu yere) / Ctrl+D çoğaltır, Ctrl+A hepsini seçer. Tek nesnede yön ve boyut çubukları; panelden seçimin türü değiştirilebilir.
  - **Dizi:** nokta nokta çizgi çiz, Enter: seçili nesne (ya da karışım) çizgi boyunca aralık, düzensizlik ve yön ayarıyla dizilir.
  - Kaya: kaya, iri kaya, yassı kaya (kırık yüzlü, üstü alg/kırmızı yosun örtülü, her türün birkaç biçim çeşidi var).
  - Mercan ve sünger: dallı, masa ve beyin mercanı, deniz yelpazesi, yumuşak mercan, fıçı sünger.
  - Canlı (dip): pina (dev midye), deniz kestanesi, deniz yıldızı, deniz şakayığı, tüp kurdu, deniz hıyarı; yosun öbeği, uzun yosun.
  - **Balık & Canlı (yerleşik / bölgeci):** orfoz, müren, ahtapot, aslan balığı (istilacı), iskorpit, dikenli vatoz, böcek (ıstakoz), *Caretta caretta*. Editörde sabit seçilip taşınabilir, yön ve boyutu ayarlanabilir; dalışta kendi yuvası/bölgesi çevresinde gerçek davranışlarıyla canlanır.
  - Kalıntı: amfora, eski çapa, sütun parçası, ahşap batık iskeleti.
  - Yapı: kaya duvarı, kaya kemeri ve tünel/mağara (içinden yüzülebilir), tekne batığı, **C-47 Dakota uçak batığı parçaları** (motor, kokpit/kanat, arka gövde/kuyruk — boyuna eğim ve yana yatış destekli), iskele ayakları (kazıklar su yüzüne uzanır, üstte tabliye), şamandıra bağlama bloğu (ip ve turuncu şamandıra yüzeye çıkar), eğitim platformu, su altı heykeli (kaide üstünde şahlanmış at). Yapılar eğimde en alçak taban noktasına oturur ve birden çok çarpışma küresiyle katıdır.
  - Hazır karışımlar: mercan, resif, Akdeniz kayalığı, Akdeniz canlıları, **Kaş / Bodrum / Saros canlıları**, kaya döküntüsü.
- **Sahne:** Başlangıç (B: **tekne** ya da **kıyı girişi**), **Dalış rotası** (J), Su (U: su tipi, görüş, ısılar, termoklin, akıntı, dalga, **Türkiye saatine göre güneş tarih/saat**, parçacık), Harita (I: bilgiler, kaya tonu, **ekosistem profili**, balık yoğunluğu, **istilacı türler**, kaplumbağa, **gece biyolüminesans**, uzakta demirli süs teknesi, oynanabilirlik denetimi).
- **Kıyı girişi (B → Kıyı girişi):** dalış tekne yerine kıyıdan başlar. Tıkla: suya girilen noktayı taşı (en az 1 m su), sürükle: açık denize bakış yönü. Oyunda hazırlık bu noktanın arkasında karada ayakta yapılır, **Enter** ile girişte yüzeyde suya girilir; tekne gizlenir, dalış sonunda çıkış mesafesi girişe göre ölçülür.
- **Dalış rotası (J):** navigasyon provası için dönüm noktaları. Tıkla: nokta ekle (ilk tıkta tekne ya da kıyı girişi başlangıç olur), noktayı sürükle: taşı, Alt+tık ya da ⌫: sil. Araya nokta eklemek için çizgiye tıkla ya da panelde ilgili ayağın **+** düğmesini kullan. Kapalı rotada dönüş ayağına da nokta eklenebilir. Her noktaya not yazılabilir. Harita ve tablet noktanın konumundaki zemin derinliğini gösterir.
  - Oyunda rota çizgisi görünmez. Teknede plan tableti açık gelir; suda **R** tableti açıp kapatır, yön için bilek pusulası (G) kullanılır.
  - Dalış sonunda **Navigasyon** bölümü: planlanan rota ile izlediğin yol harita üstünde üst üste çizilir; her nokta sırayla 5 m içinden geçildiyse ulaşılmış sayılır, rotadan ortalama/en fazla sapma ve yüzeye çıktığın yerin tekneye (kıyı girişli haritada girişe) uzaklığı puanlanır. Rotalı haritalarda navigasyon puanı genel notun %20'sidir.
- **Yardımcı:** **Ölç** (M) iki nokta arasında mesafe, pusula yönü, derinlik farkı, eğim ve zemin kesiti grafiği verir. **Referans** (O) bir uydu görüntüsünü, deniz haritasını ya da izobat çizimini zeminin üstüne yansıtır; genişlik, konum, dönüş ve saydamlık ayarlanır (IndexedDB'de harita başına hatırlanır). **Kırp / Genişlet** (Y) harita sınırlarını sürükleyerek veya kenar düğmeleriyle kare koruyarak daraltır/genişletir.
- **Ayar çubukları:** Çubuğun herhangi bir yerine basıp sürükle; **Shift** basılıyken ince ayar yapar. Değere tıklayınca sayı yazılabilir; odaktayken ok tuşları adım adım değiştirir.
- **Fırça boyutu:** **[ ]** ya da **Shift+tekerlek**. **Geri al / yinele:** Ctrl+Z / Ctrl+Shift+Z. **Kaydet:** Ctrl+S. Araç ve fırça ayarları tarayıcıda hatırlanır.
- **Dalışı dene** doğrudan başlangıç noktasından (tekne ya da kıyı) başlatır; duraklatma menüsündeki **Editöre Dön** geri getirir.
- Silinen haritalar `maps/.trash/` klasörüne taşınır, kalıcı olarak silinmez.

## Agent ile harita (MCP)

`tools/mcp/derinlik-maps.mjs` bağımlılıksız bir MCP sunucusudur (yalnız Node.js 18+, `npm install` gerekmez). Depoyla birlikte gelir.

**Claude Code** için kurulum gerekmez. Depoyu klonladıktan sonra Claude Code'u proje klasöründe aç:

- Kökteki `.mcp.json` sunucuyu tanıtır. İlk açışta "derinlik-maps" sunucusunu onaylaman yeter.
- `.claude/skills/derinlik-harita` becerisi de depoyla gelir.
- Çalıştığını görmek için `/mcp` komutunu kullan.

**Claude Desktop** ya da başka bir MCP istemcisi için yapılandırmaya şunu ekle; yolu kendi klon yolunla değiştir:

```json
{ "mcpServers": { "derinlik-maps": { "command": "node", "args": ["/tam/yol/scuba-map/tools/mcp/derinlik-maps.mjs"] } } }
```

Sunucu haritaları kendi klasöründeki `maps/` dizinine yazar. Elle denemek için `npm run mcp` stdio üzerinden konuşur.

MCP dosyalara doğrudan yazar, ana şifre sormaz. `create_map` haritayı Çalışmalarım'da açar; `set_info official:true` haritayı resmî yapar.

**Harita yapma bilgisi sunucunun içindedir** (`tools/mcp/guides/*.md`). Her MCP istemcisi bu rehberlere üç yoldan ulaşır:

- `guide` aracı: agent harita kurmadan önce bunu çağırır.
- Kaynaklar: `derinlik://rehber/<konu>`.
- Hazır istemler: `harita-uydu-cizim` ve `harita-izobat`. Claude Code'da `/mcp__derinlik-maps__harita-uydu-cizim` olarak çağrılır.

Rehber konuları:

- `genel`: birimler, araçlar, tuzaklar.
- `uydu-cizim`: uydu görüntüsü + dalış merkezi çizimiyle gerçek bir noktayı 1:1 kurma.
- `izobat`: tek bir batimetri haritasından kurma.
- `resif`: banko, kaya tarlası, Posidonia, kıyı.
- `doldurma`: örtü, nesneler, su, tekne, rota.

Rehberler düz markdown'dır; değiştirmek için sunucuyu yeniden başlatmak gerekmez.

Referans görüntülerle çalışmak için:

- `register_image`: uydu görüntüsünü ölçek çubuğuyla, döndürülmüş bir çizimi ortak noktalarla haritaya eşler. Eşleme `maps/<id>.refs.json` dosyasında, görüntüler `maps/kaynak/` klasöründe saklanır.
- Bundan sonra her araçta `units: "ref:<ad>"` ile doğrudan görüntü pikseli verilebilir.
- `image_spots`: uydudaki karaltıları (resif, Posidonia, kaya tarlası) ve açık lekeleri (kara) bulup dünya koordinatı, çap ve dış hat olarak verir.
- `render_preview compare`: haritayı görüntüyle yan yana ya da üst üste gösterir.

Zemin ve resif için:

- `level_terrain`: bir bölgeyi kayaları ezmeden tabana ya da tavana getirir.
- `rock_cluster`: kayaları tek tek çizimden okuyarak banko kurar. Kaya tümsekleri, iri kayalar, sığ geçitler ve rotanın geçtiği yolu açık tutma bu araçla yapılır.

Araçlar: `guide`, `list_maps`, `get_map`, `create_map`, `register_image`, `image_spots`, `set_terrain_from_contours`, `set_terrain_from_image` (gri tonlu görüntü), `sculpt` (fırçalar ve `ramp`), `bend_terrain` (derinlik iğneleri / eş derinlik çizgileriyle yerel bükme), `carve_line` (kanal / sırt), `level_terrain`, `rock_cluster`, `place_along_line`, `transform_objects`, `set_route` (dalış rotası), `paint_layer`, `scatter_objects`, `place_objects`, `clear_objects`, `set_water`, `set_boat`, `set_entry` (kıyı girişi), `set_info`, `render_preview`, `validate_map`.

Sunucu `js/maps/core.js` değişince onu kendiliğinden yeniden yükler. Yeni araçların istemcide görünmesi için ise istemciyi (Claude Code) yeniden başlatmak gerekir.

`maps/oasis-banko.json` (Kaş), `maps/bodrum-pacoz.json` (Bodrum · Dakota), `maps/bodrum-kargi.json` (Bodrum · Kargı Adası), `maps/ibrice-cehennem.json` (İbrice) ve `maps/ibrice-cennet.json` (İbrice) bu araçlarla kurulmuş resmî dalış noktalarıdır. Harita biçimi ve ortak mantık `js/maps/core.js` dosyasındadır; oyun, editör ve MCP sunucusu aynı kodu kullanır.

## Modelin özü

- **Yüzerlilik** (`js/physics/diver.js`): vücut, akciğer hacmi, neopren sıkışması (Boyle), BC gazı (ortam basıncında hacim, aşırı basınç valfi), tüp gazının kütlesi, kurşunun hacmi. Nötr denge kararsızdır: derinleşince sıkışır ve batarsın, yükselince genleşir ve hızlanırsın.
- **Hareket**: gövde eksenine göre anizotropik karesel + doğrusal sürükleme, ritmik fin itişi (normal ~0.75 m/s, güçlü ~1.2 m/s), vuruş bırakılınca kısa süzülme, akıntı ve sığda dalga hareketi (surge). Baş eğimi ±12°'ye kadar yüzme yönünü değiştirmez; resife bakarken istemeden dalmazsın.
- **Nefes ve gaz** (`breathing.js`): nefes döngüsü akciğer hacmini değiştirir; tüketim = SAC × ortam basıncı. Efor, soğuk ve stres SAC'ı artırır. Tüp basıncı ortam basıncına yaklaşınca regülatör zorlaşır ve sonunda nefes veremez.
- **Kulaklar** (`ears.js`): orta kulak basıncı inişte manuel eşitlenir; fark büyürse eşitleme kilitlenir, daha da büyürse zar yırtılır. Çıkışta pasif tahliye.
- **Dekompresyon** (`deco.js`): Bühlmann ZHL-16C + gradient factor (varsayılan 40/85, bilgisayardan ayarlanır). NDL, tavan, deko durak planı, TTS, GF99, SurfGF ve doku yükleri.
- **Dalış bilgisayarı** (`js/computer.js`): 4 sn kayan pencereyle çıkış hızı (limit 10 m/dk), 3–6 m'de 3 dk emniyet beklemesi, ppO₂, alarmlar, profil kaydı.
- **Dokular ve deniz yaşamı** (`js/render/surfaces.js`, `props.js`, `species.js`, `fauna-tex.js`, `fauna-geo.js`, `life.js`): kum, kaya, mercan/sünger dokuları ile **24 Türkiye deniz canlısının** (16 sürü/gezici + 8 yerleşik; yerel ve istilacı Lessepsiyen türler) 3B anatomileri ve 256×128 Canvas2D dokuları tamamen kodla üretilir (harici dosya indirmez). Bölgeye (`kas`, `bodrum`, `ibrice`), mevsime ve gece/gündüz durumuna göre doğal ekosistem ve gece biyolüminesansı çalışır.
- **Su optiği** (`js/render/water.js`): malzemelerde derinliğe bağlı spektral ışık kaybı ve kostikler; post-proseste görüş yolu boyunca Beer–Lambert soğurma ve saçılma, hacimsel ışık huzmeleri, gözün kısmi beyaz dengesi, maske çerçevesi, Snell penceresi ve tam iç yansımalı yüzey.
- **Ses** (`js/audio.js`): tamamen WebAudio ile sentezlenir — regülatör, egzoz kabarcıkları, BC, kulak, alarm, resif çıtırtısı, tekne motoru.

## Testler

```bash
npm test
```

`tests/*.test.mjs` altındaki 9 test dosyasını (24 test) çalıştırır: Bühlmann/fizik gerçekçilik aralıkları, Türkiye tür/ekosistem kataloğu, brifing rotası matematiği, Dakota batığı ve rota derinliği, çoklu dokunma jestleri, IndexedDB depolama/göçü, MCP sunucusu ve statik PWA paketi / `serve.py` güvenlik kontrolleri.

## Hata ayıklama

Tarayıcı konsolunda `__sim` nesnesi var: `__sim.openEditor()`, `__sim.editor`, `__sim.teleport(derinlik, yaw, pitch, x, z)`, `__sim.look(yaw, pitch)`, `__sim.cam = { p: [x,y,z], l: [x,y,z] }` (serbest kamera, `null` ile kapanır), `__sim.bench()`, `__sim.diver`, `__sim.comp`.
