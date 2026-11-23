# Resif, kaya tarlası, Posidonia ve kıyı tarifleri

Bu adımlar zemin (izobatlar) bittikten **sonra** gelir. Sonradan `set_terrain_from_contours` çalıştırırsan bunlar silinir.

## Banko / resif (kaya kümesi): `rock_cluster`

Çizimdeki her büyük kayayı tek tek oku. `units:"ref:cizim"` ile piksel olarak verebilirsin; uzunluklar da piksel olur.

- `x, z`: kayanın merkezi.
- `length`, `width`: uzun ve kısa kenar. Çizimdeki kaya boyutunu kullan. Resif küçültüldüyse aynı oranla küçült.
- `rotation_deg`: uzun eksenin yönü. Pusulaya göre verilir; `ref` biriminde görüntüdeki açıdır (üstten saat yönü). Kayaların çoğu kümenin uzun eksenine paralel durur.
- `top_depth`: kayanın tepe derinliği. Çizimdeki tepe rakamlarını ("15") kullan. Kalan kayalar için rakamlar arasında geçiş yap; genelde sığ taraf bir uçta toplanır.

Kümenin geneli için:

- `floor_depth`: kayaların arası ve hemen çevresi en çok bu derinlikte olur.
  - "Kayaların arasında çok derinleşmeyen yollar" için: tepe + 3…5 m (tepe 15 m → taban 19–20 m).
  - Derin yarık için: tabanı verme, onun yerine `carve_line profile:"wall"` kullan.
- `keep_clear`: çizimdeki rota kümenin içinden geçiyorsa o yolun noktaları ve `width` 3–4 m. Yoldaki kayalar kenara itilir.
- `pad` 3–4 m: taban kayalardan bu kadar taşar. Ötesinde zemin doğal eğimine döner; kümenin dış etekleri 20–27 m gibi derin kalabilir.

Ardından:

1. Kümenin çevresine dökülmüş taş serp: `scatter_objects type:"rubble" region:{circle}` 0.4–0.6/100 m².
2. Kayaların üstüne yaşam ekle: `med_mix on:"rock"` 1.5/100 m².
3. Tepe derinliğini kontrol et. Sonuçta "Kaya tepeleri" yaklaşık değerdir; iri kaya zeminden ölçeğinin yarısı kadar yükselir.
4. Gerekirse tek tek düzelt: `bend_terrain pins` ya da `level_terrain`.

**Ölçüler:** Tek bir iri kaya (`boulder`) ölçek 1'de yaklaşık 1.5 m en ve 0.5 m yüksekliktedir; ölçek 4 → ~6 m en, ~2 m yükseklik. Yüksek bloklar zemin tümseği ile iri kayanın toplamından oluşur. Çok uzun (10 m üstü) duvar gibi kayalar için `place_objects type:"wallrock"` da kullanılabilir.

## Kaya tarlası / blok alanı

1. Kaya zeminini çokgenle boya: `paint_layer layer:"rock" region:{polygon} value:1 noise:0.4 feather:3`.
2. `scatter_objects type:"boulder" region:{aynı çokgen}`: `count` alanın her 40 m²'si için ~1, `scale_min` 1.8, `scale_max` 3.8, `spacing` 3, `clump` 0.35.
3. Büyük tek bloklar varsa onları `place_objects boulder scale 4–5.5` ile tek tek koy.

## Sığ kayalık düzlük (kıyı platformu)

1. Kaya zeminini boya: `paint_layer rock region:{polygon} value:0.85 noise:0.7 feather:5`.
2. Kaya ve yosun serp:
   - `scatter_objects rock on:"rock" min_depth:0.8 max_depth:16` 0.5/100 m², scale 0.8–2.2.
   - `boulder` 0.06/100 m².
   - `algae` 0.9/100 m².
   - `med_mix` 0.35/100 m².
3. Kıyı şeridi: `paint_layer rock max_depth:3.5`.

## Posidonia

Uydudaki koyu leke yoğun çayırdır. Merkezini ve çapını `image_spots` sonucundan al.

1. Seyrek çevre: `paint_layer seagrass region:{circle r = 2×yarıçap} value:0.4 noise:0.85 feather:8 mode:"max"`.
2. Yoğun halı: `paint_layer seagrass region:{circle r = yarıçap} value:1 noise:0.3 feather:3 mode:"max"`.
3. Pina: `scatter_objects pinna region:{circle} count:6–12`.
4. Çizimde Posidonia içinde kayalar varsa onları `place_objects boulder scale 1.5–3` ile tek tek koy.
5. Kayalık alanlarda çayır olmaz. Gerekirse oralarda `paint_layer seagrass value:0` ile temizle.

## Kara ve ada

- Kıyı yüksekliğini kullanıcıya sor. İzobat eğrileriyle kurulur (`uydu-cizim` 3. adım).
- Kara bej görünür.
- Kıyı kayaları için:
  - `paint_layer rock max_depth:3.5`.
  - `scatter_objects boulder min_depth:0.8 max_depth:5 density:0.2` (ölçek 1.5–3.5).
- Uydudaki küçük kaya adacıkları için küçük kapalı eğri (`depth:0`) ve merkezde `spots [x,z,-1.2]`.

## Şamandıra ve tekne

- **Şamandıra:** `place_objects type:"mooring"` bağlama bloğunu koyar; ip ve şamandıra yüzeye uzanır. Bloğu çizimdeki derinliğe yerleştir.
- **Tekne:** Kıyıya bağlıysa kıyıdan 20–40 m açıkta, en az 3–5 m suda olsun.
