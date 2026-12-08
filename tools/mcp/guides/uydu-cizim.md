# Gerçek dalış noktası: uydu + çizim (+ bilinen derinlikler)

Amaç noktayı 1:1 kurmak: dalgıç orayı dalıştan önce 3B görüp rotasını prova edebilsin. Kaynaklar farklı şeylerde güvenilirdir:

| Kaynak | Güvenilir olduğu | Güvenilmez olduğu |
|---|---|---|
| Uydu görüntüsü (ölçek çubuklu) | Mesafe, konum, kıyı ve kara biçimi, koyu lekeler (kaya, resif, Posidonia), sığlık (renk) | Derinlik (15–20 m'den sonra renk doygunlaşır), kaya/Posidonia ayrımı |
| Dalış merkezi çizimi | Derinlik rakamları, kaya mı kum mu, kayaların sırası ve biçimi, rota, tekne ve şamandıra | Ölçek ve mesafe (sanatsal), yön (çoğu kez döndürülmüş) |
| Dalgıcın bildiği derinlikler | Tek tek noktalar ("kayanın dibi 18 m") | Konum |

**Kural:** Konum ve mesafe uydudan, derinlik ve zemin türü çizimden alınır. Çeliştikleri yerde kullanıcıya sorulur.

## 1. Görüntüleri incele ve kaydet

0. **Görüntüleri kopyala.** Kullanıcının gönderdiği görüntüleri `maps/kaynak/<id>-uydu.<uzantı>` ve `maps/kaynak/<id>-cizim.<uzantı>` olarak projeye kopyala. Geçici sohbet dosyaları kaybolur; kopyalanan görüntüler sonraki düzenlemelerde de `ref:` birimiyle kullanılabilir.
1. **Uydu.** Ölçek çubuğunu bul; iki ucunun pikselini ve uzunluğunu oku (ör. 20 m çubuk ≈ 88 px). Kuzey oku yoksa kuzey yukarıdır.
2. **Harita boyutu.** Uydu görüntüsünün kapsadığı alan + çizimin taştığı derin kenarlar (genelde kuzey/açık deniz tarafına 40–60 m). Bunu 10'un katına yuvarla. Önemli yerler kenara 30 m'den yakın kalmasın.
3. `create_map` ile haritayı aç: `template:"flat"`, `populate:false`, `depth` = ortalama derinlik.
4. `register_image` ile uyduyu kaydet:
   - Parametreler: `name:"uydu"`, `scale_bar:{from,to,meters}`, `north_deg:0`.
   - `anchor` olarak uydunun merkezini haritada istediğin yere koy. Örneğin derin taraf geniş kalsın diye merkezi biraz güneye kaydır: `anchor:{px:[w/2,h/2], world:[0,10]}`.
5. **Çizim.** Pusula gülünü oku; kuzey nereye bakıyor? (Örnek: E yukarıda, N solda ise `north_deg` 270.)
   - 3–5 ortak nokta seç: resif merkezi, ada ya da kaya, burun ucu, Posidonia lekesi, iskele.
   - `register_image` ile kaydet: `name:"cizim"`, `control_points:[{px:[çizim u,v], ref:"uydu", ref_px:[uydu u,v], name:"resif"}, ...]`.
   - Sonuçtaki artıklar **5–8 m** çıkıyorsa çizim için normaldir. Daha büyük bir artık yanlış eşleşmiş nokta demektir; o noktayı düzelt ya da çıkar.
5b. **Çizim katmanlı bir SVG ise (Inkscape) önce onu oku; görüntüden okumaktan çok daha doğrudur.**
   - Katman adlarına bak (`inkscape:label`): izobatlar ("4m", "6m"…), kara, beton, mendirek, falez, su altı kayalar, Posidonia, heykel, rota çoğu zaman ayrı katmandır. İzobat ve rota `path`'leri doğrudan koordinattır: `transform`'ları zincirleyip mm → piksel çevir (`viewBox` genişliği → render genişliği).
   - Kaya, Posidonia gibi **görüntü dokulu** katmanların kutuları kırpılmış büyük karolardır; merkezleri yanıltır. Her katmanı tek başına, şeffaf arka planla render et (diğer katmanları `<style>#id{display:none}</style>` ile gizle; başsız Chromium `--default-background-color=00000000 --screenshot`) ve alfa maskesinden bileşenleri, dış hatları çıkar.
   - Gizli bir altlık görüntü (ör. "apple maps") varsa çizim onun üstüne çizilmiştir: kontrol noktalarını o görüntüden okuyup çizim pikseline çevirmek eşlemeyi 1 m'ye indirir. Altlığın döndürülmüş olabileceğini unutma; kuzeyi ölçek çubuklu uydu görüntüsünden ya da OSM kıyı çizgisinden doğrula.
   - Büyük gömülü SVG'leri (100+ MB) Quick Look açamaz; başsız Chromium'la PNG'ye çevir.
6. `image_spots` ile uydudaki lekeleri ölç:
   - Koyu lekeler: `ref:"uydu", kind:"dark"`.
   - Kara: `kind:"bright"`.
   - Harita düğmelerini, yazıları ve ölçek çubuğunu `ignore` dikdörtgenleriyle dışarıda bırak. Bunlar sahte leke üretir.
   - Lekelerin merkez ve çapını not et. Hangi lekenin ne olduğunu çizimle eşle (resif mi, Posidonia mı, kaya tarlası mı). Emin değilsen sor.

## 2. Kullanıcıya sor (kaynaklar çelişince)

Kısa, seçenekli sorular sor ve önerdiğin seçeneği işaretle. Tipik sorular:

- **Boyut çelişkisi:** "Uydudaki karaltı ~32 m, çizimdeki kaya kümesi ~60 m. Hangisi?" Genelde iyi cevap: uydudaki leke ana gövdedir, derinde görünmeyen dağınık bloklar ekleyince ~1.4 katı olur.
- **Kayaların arası:** İçinden geçilen derin yarık mı, sığ geçitler mi, tek parça mı?
- **Posidonia:** Yalnız koyu leke mi, yoksa çevresinde seyrelen çayır da var mı? Kayalar çayırın içinde mi?
- **Kıyı:** Alçak kaya (2–4 m), orta (6–8 m) ya da falez (12–20 m)?
- **Başlangıç:** Dalış tekneden mi (kıyıya ya da şamandıraya bağlı, başı hangi yöne) yoksa kıyıdan mı (plaj, iskele)? Kıyıdansa `set_entry`; tekne dalgıcı bir yerde bırakıp başka yerde alıyorsa `set_drop`.
- Çizimde oyunda karşılığı olmayan bir şey varsa (heykel, özel yapı): yeni nesne mi eklensin, yakın bir nesneyle mi temsil edilsin?
- Orta bölgedeki koyu lekeler belirsizse: kaya mı, Posidonia mı?

## 3. Zemin (izobatlar)

1. Çizimdeki derinlik rakamlarını ve görünen eş derinlik bantlarını izobat çizgilerine çevir.
   - Koordinatları doğrudan çizim pikseli olarak ver: `set_terrain_from_contours units:"ref:cizim"`.
   - Çizimin kapsamadığı kenarlara çizgileri düz uzat. Uydudaki su rengi yardımcı olur: turkuaz ≈ 3–8 m, camgöbeği ≈ 8–15 m, lacivert ≥ 18 m.
2. Kara ve adaları uydudan al (`image_spots kind:"bright"` hattı ya da elle). Her biri için kapalı eğriler:
   - Kıyı çizgisi `depth:0`.
   - 2–3 m içeride `−h/2`, 5–8 m içeride `−h` (h = kıyı yüksekliği).
   - Dışarıda 3–5 m'de `3` ve `5` m eğrileri. Dik kıyı için bunları yakın tut.
3. Çizimdeki derinlik rakamlarını `spots` olarak ekle.
4. Resif rakamlarını (kaya tepeleri ve yanları) **ekleme**. Onlar `rock_cluster` ile gelir.
5. `render_preview compare:{ref:"uydu"}` ile kontrol et:
   - Kıyı, sığlık sınırı ve lekeler örtüşmeli.
   - Fark büyükse ilgili izobatı düzeltip zemini yeniden üret. Bu adım resif ve düzeltmelerden **önce** yapılmalı.

## 4. Resif, kayalar, Posidonia, kıyı

`resif` rehberine bak. Kayaları çizimden tek tek oku, konumlarını ise uydudaki lekeye göre ayarla:

- Çizimdeki kümenin merkezi uydudaki leke merkezinden kayıksa kaya koordinatlarını kaydır.
- Boyut sorusunun cevabına göre kümeyi merkez etrafında ölçekle (ör. ×0.72).
- Bu hesap için kayaları önce `units:"ref:cizim"` ile okuyup dünya metresine çevirmek gerekebilir.
- Kayma 5 m'den küçükse doğrudan `ref:cizim` ile ver.

## 5. Rota, tekne, su

- **Çizimdeki kesikli rota:** `set_route units:"ref:cizim"` ile koy.
  - Dönüm noktalarını belirgin yerlere yerleştir: resif köşesi, kayalar arası geçit, Posidonia, kaya tarlası ucu. Her birine not ver. Noktanın derinliği zeminden hesaplanır.
  - Ayaklar 25–90 m olsun. Dönüş varsa `loop:true`.
  - Resif ölçeklendiyse ya da kaydırıldıysa resifteki noktaları da aynı şekilde kaydır.
- **Tekne ve şamandıra:** Çizimdeki yerlerine koy (`set_boat units:"ref:cizim"`, `place_objects type:"mooring"`). Dalış kıyıdan başlıyorsa tekne yerine `set_entry` (çizimdeki başlangıç işaretine, ≥ 1 m suya).
- **Çizimdeki küçük kayalar** çoğu kez abartılı simgelerdir: gerçek boyut için çizimdekinin yaklaşık yarısını al ve kullanıcıya sor.
- **Su ve ortam:** `doldurma` rehberindeki gibi. Kaş/Ege için `rock_tone:"light"`, `aegean`, görüş 35–45 m.

## 6. Kontrol

1. `render_preview mode:"layers" compare:{ref:"uydu"}` yan yana; `compare:{ref:"cizim", mode:"blend"}` üst üste.
2. `get_map` ile önemli noktalarda derinlik oku: resif tabanı ve tepesi, Posidonia, tekne, şamandıra.
3. `validate_map`, ardından önizlemeyi kaydet: `save_path:"maps/<id>-onizleme.png"`.
4. Kullanıcıya şunu söyle:
   - Neyi hangi kaynaktan aldığını.
   - Kalan belirsizlikleri ve iki kaynak arasındaki kalan sapmayı (m).
   - Haritayı editörde dalgıç gözüyle (H) kontrol etmesini.
