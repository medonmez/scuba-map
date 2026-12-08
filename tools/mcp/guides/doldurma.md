# Zemin örtüsü, nesneler, su, tekne, rota ve bitiş

## Zemin örtüsü (`paint_layer`)

- **Kaya:**
  - Kıyı şeridi: `max_depth: 2–3.5`.
  - Burunlar ve dik yamaçlar: `min_slope: 10–15`.
  - Görüntüdeki kayalık alanlar: `region` çokgeni.
  - Kenarlar için `noise: 0.4–0.7` ve `feather: 3–15`.
- **Posidonia** (Akdeniz/Ege):
  - Kumlu zeminde 5–25 m (en fazla 35 m), `noise: 0.6–0.8`, `value: 0.9`.
  - Kayalık alanları sonradan `value: 0` ile temizle.
  - Uydudaki koyu lekeler için `resif` rehberindeki tarifi kullan.

## Nesneler

- **Akdeniz:**
  - `med_mix` (kaya, yosun, sünger, yelpaze, kestane): kayalık zemine 0.3–1.5/100 m².
  - `med_life` (kestane, yıldız, şakayık, tüp kurdu, hıyar, pina): 0.04–1/100 m².
  - **Yerleşik deniz canlıları** (`place_objects` veya bölgesel karışımlar `kas_fauna`, `bodrum_fauna`, `saros_fauna`): `orfoz`, `muren`, `ahtapot`, `aslan` (istilacı), `iskorpit`, `vatoz` (kumluk), `bocek` (Saros/derin kaya), `caretta`. Editörde sabit konumda seçilebilir; dalışta kendi yuvası/bölgesi çevresinde canlanır (müren/ahtapot/böcek gece açığa çıkar).
  - `rubble`: kaya eteğine.
  - Yamacın üzerinde boşluk bırakan `rock`, `boulder`, `slab` ve `wallrock` için `set_info rocks_follow_slope:true` kullan. Harita bazındaki bu ayar kayaları eğime yatırıp kısmen gömer. Editörde **Harita → Zemin görünümü → Kayaları yamaca oturt** anahtarı aynı ayarı değiştirir.
  - `pinna`: Posidonia içine seyrek.
  - Kumda seyrek `rock`: 0.03–0.2/100 m².
  - `algae`: sığ kayalığa.
- **Kalıntılar:**
  - Antik alanlar: `column`, `anchor`, `amphora` (`place_objects`).
  - Batık: `ribs` ya da `wreck`.
- **Büyük yapılar** (`place_objects`; `rotation_deg` yönlerini belirler):
  - `wallrock`: kaya duvarı, ~10 m.
  - `arch`: kaya kemeri.
  - `tunnel`: içinden geçilen tünel ya da mağara (düzgün yarım silindir kabuk).
  - `passage`: doğal geçit; iki düzensiz kaya bloğu arasındaki yarık, üstü yaslanmış iri bir kaya kapağıyla kapalı, uçları açık. İç açıklık ~2.8 m geniş, ~2.6 m yüksek, ~10 m uzun. Resifin kaya yamacında doğal bir "içinden geçilen kaya" için `tunnel` yerine bunu kullan; `rotation_deg` 0'da geçiş yönü kuzey-güneydir (tünel gibi); 90 doğu-batı.
  - `wreck`: ~12 m tekne batığı.
  - `dakota_wing`, `dakota_tail`, `dakota_engine`: C-47 Dakota uçak batığı parçaları (`pitch_deg` burnu yükseltir, `roll_deg` yana yatırır).
  - `pier`: iskele kazıkları.
  - `mooring`: şamandıra bloğu.
  - `platform`: eğitim platformu.
  - `statue`: su altı heykeli (beton kaide üstünde şaha kalkmış at, ~2.6 m). `rotation_deg` 0'da at doğuya bakar; 90 kuzey, 180 batı.
- **Dikey konum (`lift`, m):** `place_objects` ile her nesneye verilir, `transform_objects dy` ile değiştirilir. 0 zemine (ya da altındaki kayanın tepesine) oturur; pozitif havaya kaldırır, nesne orada durur. Havadaki kayanın altından yüzülebilir: çarpışma tabanı ve tavanı ayrı hesaplar. Doğal bir geçit için iki iri kayayı (boulder/wallrock) 3–4 m arayla koy, üstlerine büyük ölçekli bir yassı kaya (`slab`, scale 2.5–4) yanların tepesine denk gelecek `lift` ile yerleştir. Negatif değer gömer. Editörde Seç aracında Alt+sürükle, PageUp/PageDown ya da Yükseklik kaydırıcısı.
- **Çizgi boyunca dizme ve düzeltme:**
  - `place_along_line`: amfora sırası, kaya hattı.
  - `transform_objects`: kaymış bir grubu düzeltir.
- **Tropik:** `coral_mix` ya da `reef_mix`, kayaya 3–5/100 m².
- Toplam nesne sayısını 15 000'in altında tut. Tipik bir dalış noktası için 800–2000 yeterli.

## Canlılar (`set_life`)

- Editördeki **Canlılar** aracının (Sahne grubu, `Z`) karşılığıdır. Parametresiz `set_life id:"…"` mevcut listeyi ve bölge/mevsim önerisini gösterir.
- **Varsayılan otomatiktir:** türler bölgeye (`ecosystem` ya da haritanın `region`'ı) ve mevsime (`set_water sun_date` + su sıcaklığı) göre seçilir. Gerçek nokta için önce bölge ve tarihi doğru ver, öneri çoğu zaman yeterlidir.
- **Elle liste:** `species:{"papaz":3, "balon":0}` ilk seferde öneriyi kopyalar, verilenleri üstüne yazar. Sürü türleri seviye alır (0 yok, 1 az, 2 normal, 3 çok). Yerleşikler (`orfoz`, `muren`, `ahtapot`, `aslan`, `iskorpit`, `vatoz`, `bocek`, `caretta`) haritaya elle konanlara **ek** otomatik birey sayısı alır (0–5). `reset:true` öneriye döner.
- Bilinen bir yuva varsa (ör. "orfoz şu kayanın altında") yerleşiği `place_objects` ile o konuma koy; elle konan birey tür kapalı olsa da görünür. Otomatik bireyler türün sevdiği zemin ve derinlikte rastgele yer alır.
- **Yerleşim:** Rotası olan haritada sürüler ve otomatik canlılar dalış hattının (başlangıç → rota → drop-off'ta alma teknesi) yaklaşık 16 m yakınına kurulur; rotası olmayan haritada tüm haritaya dağılır. Büyük haritada canlıları istediğin yerde görmek için rotayı o yerlerden geçir.
- `fish` (0–3) tüm sürülerin balık sayısı çarpanı, `biolum` (0–2) gece plankton parıltısıdır. Eski `turtle` / `invasives` bayrakları kalktı: Caretta ve istilacılar artık listede tür olarak açılıp kapanır.

## Su (`set_water`) ve bilgi (`set_info`)

- **Görüş ve su tipi ayrı şeylerdir.** `visibility` dalgıcın söylediği görüştür: büyük, koyu bir nesne (duvar, dalgıç) tam bu mesafede suyun içinde kaybolur, yakın mesafe net kalır, uzak ayrıntı hafif bulanıklaşır. Suyun rengini ve derinlikte kararmayı yalnız `preset` belirler; görüşü düşürmek suyu yeşillendirmez, yalnız pusu artırır. Gerçek noktanın bilinen görüşünü olduğu gibi yaz, telafi için büyütme.
- **Güneş gölgesi:** Ada, burun ve resif duvarı güneşi kesiyorsa arkasındaki su ve zemin gölgede kalır, ışık huzmesi oluşmaz (`sun_date`/`sun_time` ile alçak kış güneşinde belirgin). Yalnız arazi (heightmap) gölge yapar; kaya nesnelerinin gölgesi dalgıcın çevresinde gerçek zamanlı çizilir.
- **Akdeniz yazı:** `mediterranean`, görüş 25–40 m, yüzey 24–27 °C, dip 17–22 °C, termoklin 12–20 m.
- **Kaş / Ege:** `aegean`, görüş 35–45 m. `set_info rock_tone:"light"` (açık kireçtaşı).
- **Kuzey Ege / Saros (İbrice):** `saros` (mavi-yeşil), görüş 18–25 m, yüzey 20–23 °C, dip 15–17 °C. `rock_tone:"algae"` (yosunlu, yeşilimsi kaya). Kumluk sığda su açık camgöbeği, kayalıkta yeşile döner.
- **Kayalık zemin:** Kaya nesnelerinin yoğun olduğu bant çoğu zaman kaya zemindir. Nesneleri koymak yetmez; o bandın dış hattını (nesnelerin çevresine ~9 m pay) `paint_layer rock` ile boya, kumlu giriş gibi bölgeleri dışarıda bırak. Emin değilsen hangi bölümün kum, hangisinin kaya olduğunu sor.
- **Kum rengi:** Haritanın varsayılan kumunu `set_info sand_tone` ile seç: `default` (Ege, sarımsı), `white` (mercan/Maldiv kumu, tropik), `dark` (çamurlu; liman, derin çukur, nehir ağzı), `volcanic` (gri-siyah). Bölgesel farklar için `paint_sand` (bölge ve/veya derinlik aralığı, kenar `noise` ile karışır; `type:"map"` boyamayı siler). Örn. sığ kumsal açık, 30 m altı koyu: `paint_sand type:"dark" min_depth:30`. Tortu bulutu altındaki kumun rengini alır. `render_preview mode:"layers"` kum türünü gösterir.
- **Kaya yüzeyi:** Kaya nesneleri (`rock`, `boulder`, `slab`, `wallrock`) katıdır: rota derinlikleri, profil ve editör ölçümü kayanın tepesinden ölçülür, canlılar ve mercanlar kayanın üstüne oturur. Rota noktasını büyük bir kayanın üstüne koyarsan derinlik sığ görünür.
- **Kıyı ya da liman:** `coastal` / `murky`, görüş 6–15 m.
- **Tropik:** `tropical`, görüş 25–40 m, 26–29 °C.
- **Güneş (Türkiye · TSİ):** `sun_date` (`YYYY-AA-GG`, ör. `2026-07-15`) ve `sun_time` (`SS:DD`, ör. `11:30`) vererek haritanın bölgesine göre güneş yüksekliğini ve pusula yönünü otomatik hesaplatabilirsin (istersen elle `sun_elev`/`sun_az` de geçerlidir).
- **Akıntı:** `current_heading` akıntının **aktığı** pusula yönüdür.
- **Açıklama:** `set_info description` dalışın kısa tarifidir: tekneden nereye, hangi derinlikte, nasıl dönülür. Oyunda menüde görünür.

## Başlangıç (tekne, kıyı girişi ya da drop-off) ve rota

- **Kıyı girişi** (`set_entry`): Dalış kıyıdan başlıyorsa (çizimde plajda başlangıç karesi, iskele, merdiven) tekne yerine bunu kullan.
  - `x, z` suya girilen nokta: plajın ya da kayalığın hemen önü, **en az 1 m su**. Çizimdeki başlangıç işaretine koy.
  - `heading_deg` açık denize, rotanın ilk ayağına bakan yön.
  - Oyuncu hazırlığı bu noktanın arkasında karada ayakta yapar (araç bulduğu noktayı ve mesafeyi söyler); Enter ile girişte yüzeyde suya girer. Tekne gizlenir, dalış sonunda çıkış mesafesi girişe göre ölçülür.
  - Rota `start_at_boat` ile giriş noktasından başlar. `remove:true` tekneye döndürür.
- **Drop-off** (`set_drop`): Dalış bir noktada başlayıp başka bir yerde bitiyorsa (ör. resif tepesindeki şamandırada suya atlanır, tekne dalgıcı adanın arkasında alır). Kıyı girişiyle birlikte kullanılmaz.
  - `x, z` bırakma noktası (en az 2.5 m su), `heading_deg` teknenin orada baş yönü. `set_boat` alma noktasıdır.
  - Oyuncu hazırlığı bırakma noktasındaki teknede yapar ve kıçtan atlar. Dalgıç inişe geçince (≥ 3 m ve 15 sn, en geç 60 sn) tekne motorla alma noktasına gider, kara ve sığlığı (< 2.5 m) dolanır, varınca rölantide bekler. Motor sesi gaza göre değişir; su altında pervane vızıltısı uzaktan duyulur.
  - Önce `set_boat` (alma), sonra `set_drop`, en son `set_route` (start_at_boat rotayı bırakma noktasından başlatır; son nokta tekne olsun). Araç tekne yolunun uzunluğunu söyler; yol yoksa noktaları açığa al.
  - Çıkış mesafesi alma noktasına göre ölçülür. `remove:true` klasik tekne dalışına döndürür.
- **Uzakta demirli süs teknesi:** Atmosfer için, çarpışmasız. Tekneli haritada varsayılan açık, kıyı girişli haritada kapalı. `set_info far_boat:false` ile kapat (kullanıcı bölgede tekne istemiyorsa).
- **Tekne** (`set_boat`):
  - Dalış alanının yakınında, en az 3–5 m suda olsun.
  - Çizimde yeri varsa oraya koy.
  - Baş yönü şamandıraya ya da açığa baksın.
- **Rota** (`set_route`):
  - Dönüm noktaları belirgin işaretlerin yanında olsun. Her birine `note` ver. Harita ve tablet zemin derinliğini gösterir.
  - Ayaklar 15–90 m, dönüş varsa `loop:true`.
  - Oyunda dalgıç rotayı R tableti ve pusulayla izler. Dalış sonunda her noktanın 5 m içinden geçip geçmediği puanlanır.
  - Resif ya da kayaların arasından geçen noktalar `rock_cluster keep_clear` ile açık tutulmalı.

## Bitiş

1. `validate_map`: uyarıları düzelt.
2. `render_preview mode:"layers"`: varsa `compare:{ref}` ekle. `save_path:"maps/<id>-onizleme.png"` ile kaydet.
3. Kullanıcıya önizlemeyi göster ve kalan belirsizlikleri söyle.
4. Bölge haritası olarak bittiyse `set_info official:true region:"…"` ile resmî yap. Haritanın yerini söyle: editörün başlangıç ekranında (resmîyse bölgesinin altında, değilse Çalışmalarım'da) ve **Simülasyona git → Dalış Noktaları**'nda. Uygulama açıksa sayfa yenilenmeli.
