# Tek görüntüden harita: izobat / batimetri / deniz haritası

1. **Görüntüyü oku.**
   - Yönü (kuzey oku), ölçek çubuğunu, eş derinlik eğrilerinin değerlerini, kıyı çizgisini ve sondaj rakamlarını bul.
   - Kuzey yukarı değilse dönüşüm `register_image` ile otomatik yapılır.
2. **Boyutu seç.**
   - Ölçek çubuğundan alanın gerçek genişliğini hesapla.
   - 400 m'yi aşıyorsa ilginç bölümü seç ve bunu kullanıcıya söyle.
3. **Haritayı aç.**
   - `create_map`: `template:"flat"`, `populate:false`, `size`, anlamlı bir `id` (ör. `kas-limani`), `name`, `kind` ve `description`.
   - `register_image name:"harita"`: `scale_bar`, `north_deg`, `anchor` ver. Böylece aşağıdaki tüm koordinatları görüntü pikseli olarak yazabilirsin (`units:"ref:harita"`).
4. **Zemini kur:** `set_terrain_from_contours units:"ref:harita"`.
   - Her izobatı eğri boyunca 8–30 nokta olarak ver; dönemeçlerde daha sık.
   - Kıyı çizgisi `depth:0`. Karanın içine −2…−4 derinlikli bir eğri ekle.
   - Ada ve sığlıklar için `closed:true`.
   - Sondaj rakamlarını `spots` olarak ekle. Zemini asıl eğriler belirler; tek noktalar küçük tümsek ya da çukur yapar.
   - Görüntünün dışındaki derin suyu belirlemek için en dışa bir derin eğri ekle.
5. **Kontrol ve düzeltme.**
   - `render_preview compare:{ref:"harita"}` ile yan yana karşılaştır: kıyı biçimi, eğri aralıkları, sığlıklar.
   - Büyük hatada eğriyi düzeltip 4. adımı tekrarla.
   - Yerel düzeltmeler:
     - `bend_terrain pins/lines`: bilinen derinlikler.
     - `sculpt`: raise, lower, smooth, ramp.
     - `carve_line`: kanal ya da sırt.
     - `level_terrain`: tabana ya da tavana getirme.
6. **Zemin örtüsü, nesneler, su, tekne, rota:** `doldurma` rehberi. Kaya kümeleri ve Posidonia için `resif` rehberi.

## Gri tonlu DEM görüntüsü

Görüntü bir yükseklik haritasıysa (açık = sığ) `set_terrain_from_image` kullan: `min_depth` ve `max_depth` ver, görüntü tüm haritaya yayılır. Renkli batimetri haritalarında bunu kullanma; eğrileri izle.
