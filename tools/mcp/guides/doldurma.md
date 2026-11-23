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
  - `rubble`: kaya eteğine.
  - `pinna`: Posidonia içine seyrek.
  - Kumda seyrek `rock`: 0.03–0.2/100 m².
  - `algae`: sığ kayalığa.
- **Kalıntılar:**
  - Antik alanlar: `column`, `anchor`, `amphora` (`place_objects`).
  - Batık: `ribs` ya da `wreck`.
- **Büyük yapılar** (`place_objects`; `rotation_deg` yönlerini belirler):
  - `wallrock`: kaya duvarı, ~10 m.
  - `arch`: kaya kemeri.
  - `tunnel`: içinden geçilen tünel ya da mağara.
  - `wreck`: ~12 m tekne batığı.
  - `pier`: iskele kazıkları.
  - `mooring`: şamandıra bloğu.
  - `platform`: eğitim platformu.
- **Çizgi boyunca dizme ve düzeltme:**
  - `place_along_line`: amfora sırası, kaya hattı.
  - `transform_objects`: kaymış bir grubu düzeltir.
- **Tropik:** `coral_mix` ya da `reef_mix`, kayaya 3–5/100 m².
- Toplam nesne sayısını 15 000'in altında tut. Tipik bir dalış noktası için 800–2000 yeterli.

## Su (`set_water`) ve bilgi (`set_info`)

- **Akdeniz yazı:** `mediterranean`, görüş 25–40 m, yüzey 24–27 °C, dip 17–22 °C, termoklin 12–20 m.
- **Kaş / Ege:** `aegean`, görüş 35–45 m. `set_info rock_tone:"light"` (açık kireçtaşı).
- **Kıyı ya da liman:** `coastal` / `murky`, görüş 6–15 m.
- **Tropik:** `tropical`, görüş 25–40 m, 26–29 °C.
- **Akıntı:** `current_heading` akıntının **aktığı** pusula yönüdür.
- **Açıklama:** `set_info description` dalışın kısa tarifidir: tekneden nereye, hangi derinlikte, nasıl dönülür. Oyunda menüde görünür.

## Tekne ve rota

- **Tekne** (`set_boat`):
  - Dalış alanının yakınında, en az 3–5 m suda olsun.
  - Çizimde yeri varsa oraya koy.
  - Baş yönü şamandıraya ya da açığa baksın.
- **Rota** (`set_route`):
  - Dönüm noktaları belirgin işaretlerin yanında olsun, her birine `note` ve `depth` ver.
  - Ayaklar 15–90 m, dönüş varsa `loop:true`.
  - Oyunda dalgıç rotayı R tableti ve pusulayla izler. Dalış sonunda her noktanın 5 m içinden geçip geçmediği puanlanır.
  - Resif ya da kayaların arasından geçen noktalar `rock_cluster keep_clear` ile açık tutulmalı.

## Bitiş

1. `validate_map`: uyarıları düzelt.
2. `render_preview mode:"layers"`: varsa `compare:{ref}` ekle. `save_path:"maps/<id>-onizleme.png"` ile kaydet.
3. Kullanıcıya önizlemeyi göster ve kalan belirsizlikleri söyle.
4. Haritanın yerini söyle: oyunda **Dalış Noktaları**, editörde **Dosya → Haritalarım**. Oyun açıksa sayfa yenilenmeli.
