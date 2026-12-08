# Scuba Map haritası: genel kurallar

Haritalar `maps/<id>.json` dosyalarıdır. Uygulama (Scuba Map) harita editörü olarak açılır; haritalar başlangıç ekranında listelenir; başlangıç ekranındaki **Simülasyona git → Dalış Noktaları**'nda (Scuba Sim) dalınır, editördeki **Dalışı dene** de açık haritayı doğrudan dener. Dosyayı elle yazma. Her zaman bu MCP'nin araçlarını kullan; kodlama, doğrulama ve kayıt onlarda.

## Resmî haritalar ve Çalışmalarım

- **Resmî** (`official: true`): bölgenin (Kaş / Bodrum / İbrice) sabit haritası. Editörde kilitlidir; üzerine kaydetmek ana şifre ister, değişiklikler "Kopyasını kaydet" ile Çalışmalarım'a alınır.
- **Çalışmalarım** (bayrak yok): kopyalar ve yeni haritalar. Bölge alanı yalnız bilgi amaçlıdır.
- MCP dosyaya doğrudan yazar, şifre sormaz. Bu yüzden resmî bir haritayı değiştirmeden önce kullanıcıya onayını al.
- `create_map` haritayı Çalışmalarım'da açar. Gerçek bir dalış noktası bölge haritası olarak bitince `set_info official:true` ver; kullanıcı aksini istemedikçe bölgeyi de (`region`) doldur.

## Koordinatlar ve birimler

- Metre cinsinden, harita merkezi orijin. **+x doğu, +z güney**, yani kuzey yukarıda.
- Derinlikler **pozitif metre**. Kara için negatif değer ver (−3 = suyun 3 m üstünde kara).
- Harita kare, kenarı 60–500 m. Ölçek gerçek metre; tipik bir dalış alanı 200–400 m. Sonradan `resize_map` ile kırpılıp genişletilebilir.
- Her araçta `units` seçilebilir. Uzunluklar (yarıçap, genişlik, aralık) da aynı birimde verilir.
  - `m` (varsayılan): metre.
  - `norm`: haritanın 0..1 karesi (u sağa, v aşağı).
  - `ref:<ad>`: `register_image` ile kaydedilmiş bir görüntünün **pikseli**. Görüntüden çalışırken en kolayı budur. Döndürülmüş ya da ölçeksiz bir çizimde bile nokta doğru yere düşer. Açılar da çevrilir: `rock_cluster` / `set_boat` yönleri görüntüde, üstten saat yönünde ölçülür.

## Hangi rehber ne zaman

- **`uydu-cizim`**: Gerçek bir dalış noktası için birden çok kaynak var (uydu görüntüsü, dalış merkezi çizimi, bilinen derinlikler, uygulama ekran görüntüsü). En sık durum budur.
- **`izobat`**: Elde eş derinlik eğrili tek bir batimetri ya da deniz haritası var.
- **`resif`**: Kaya kümesi, banko, kaya tarlası, Posidonia ve kıyı kurulumu. Hangi kaynakla çalışırsan çalış buna bak.
- **`doldurma`**: Zemin örtüsü, nesneler, su, tekne, rota ve bitiş kontrolü.

## Araçlar, iş sırasına göre

1. **Kurulum:** `create_map`, `resize_map`, `register_image`
2. **Okuma ve ölçme:** `image_spots`, `get_map` (grid), `render_preview` (`compare` ile görüntüyle karşılaştırma)
3. **Zemin:**
   - `set_terrain_from_contours`: izobat ve nokta derinliklerinden bütün zemin.
   - `bend_terrain`: bilinen derinliklere yerel bükme.
   - `sculpt`: fırça işlemleri ve `ramp`.
   - `carve_line`: kanal ya da sırt.
   - `level_terrain`: tabana ya da tavana getirme.
   - `rock_cluster`: banko ya da resif.
4. **Örtü ve nesneler:** `paint_layer`, `scatter_objects`, `place_objects`, `place_along_line`, `transform_objects`, `clear_objects`
5. **Ortam:** `set_water`, `set_boat`, kıyıdan başlayan dalışta `set_entry`, başka yerde biten (bırakma/alma) dalışta `set_drop`, `set_route`, `set_life`, `set_info`
6. **Bitiş:** `validate_map`, `render_preview` (`save_path: "maps/<id>-onizleme.png"`)

## Tuzaklar

- **Kullanıcıya sor.** Kaynaklar çelişiyorsa ya da bir şey görüntüden çıkmıyorsa varsayım yapma; seçenekli kısa sorular sor. Örnekler `uydu-cizim` rehberinde.
- **Yerel düzeltme, yeniden üretme değil.** `set_terrain_from_contours` bütün zemini yeniden üretir. Sonradan yapılan kaya tümsekleri ve düzeltmeler silinir; bu yüzden onu en başta bir kez çalıştır. Sonraki düzeltmeleri `bend_terrain`, `level_terrain` ya da `sculpt` ile yap.
- **`sculpt flatten` iki yöne çalışır.** Kayaları da düzler. Kayalar arasını sığlaştırmak için `level_terrain mode:"raise"` kullan.
- **Eski sunucu.** Araç listesi (yeni araçlar, nesne türleri) istemci yeniden başlatılana kadar eski kalır. Çekirdek (`core.js`) değişikliklerini sunucu kendiliğinden yükler, ama istemcide görünmeyen bir aracı çağıramazsın. Böyle bir durumda kullanıcıya istemciyi yeniden başlatmasını söyle.
- **Geri alma yok.** Araçların geri alması yoktur. Büyük bir değişiklikten önce harita dosyasının yedeğini almayı öner.
- **Oyunda kontrol.** Bitince haritayı editörde açtır: başlangıç ekranındaki kart ya da **Dosya → Haritalar**. Sonra H tuşuyla dalgıç gözü, J ile rota kontrolü yapılır. Resmî harita `main` dalına gönderildiğinde statik paket 384×384 kart önizlemesini (`maps/thumbs/<id>.png`) ve delta PWA önbellek özetini kendiliğinden üretir.
