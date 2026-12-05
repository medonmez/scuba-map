# Canlılar Yol Haritası

Son canlı paketinden (16 sürü türü + 9 yerleşik tür) sonra konuşulan iyileştirmeler. Sıra aşağıdaki gibi: önce editör, sonra gece hataları, sonra oyun içi deneyim, en son teknik.

## Faz 1 — Editörde "Canlılar" aracı ✅

**Karar:** Harita panelindeki Canlılar bölümü kalkar; **Sahne** grubuna ayrı bir **Canlılar** aracı eklenir.

### Panel düzeni
1. **Genel** — Ekosistem profili (Otomatik / Kaş / Bodrum / İbrice), genel balık yoğunluğu, gece biyolüminesansı (Harita panelinden taşınır).
2. **Sürüler** — 16 sürü türü listesi. Her satır: ad + Latince ad, istilacı rozeti, aç/kapa, miktar (Az / Normal / Çok). Mevcut bölge/mevsimde önerilmeyen türler soluk gösterilir ama açılabilir.
3. **Yerleşikler** — 9 yerleşik tür (orfoz, müren, ahtapot, aslan, iskorpit, vatoz, böcek, Caretta…). Her satır: aç/kapa, otomatik adet, haritaya elle konmuş adet. Altında elle yerleştirilmiş bireylerin konum listesi; tıklayınca kamera oraya gider ve birey seçilir. "Yerleştir" ile o türle Yerleştir aracı açılır.
4. **Öneriye dön** düğmesi — listeyi bölge/mevsim önerisine sıfırlar.

### Öneri modeli
- Liste açılışta `buildEcosystemPlan` önerisiyle dolu gelir.
- Kullanıcı bir şeyi değiştirdiği anda harita kendi listesini saklar: `map.life.species = { <id>: 0 | 1 | 2 | 3 }` (0 kapalı, 1 az, 2 normal, 3 çok). Yerleşiklerde değer otomatik adettir.
- `map.life.species` yoksa harita eskisi gibi tamamen otomatik çalışır, yani eski haritalar bozulmaz.
- Elle yerleştirilmiş yerleşik birey, tür kapalı olsa da görünür kalır (elle koyulan her zaman kazanır). Kapalı türün otomatik bireyleri üretilmez.

### Kalkanlar ve geçiş
- `life.turtle` ve `life.invasives` anahtarları kalkar. Yüklemede şöyle çevrilir: `turtle:false` → `caretta: 0`, `invasives:false` → tüm istilacılar 0.
- Katman etiketi "Sürüler ve kaplumbağa" yerine "Sürüler ve yerleşik canlılar" olur.

### Eşzamanlama (CLAUDE.md kuralı)
`js/maps/core.js` (şema + doğrulama + geçiş), `tools/mcp/derinlik-maps.mjs` (`set_info` ya da yeni bir `set_life` aracı), `tools/mcp/guides/doldurma.md`, `AGENTS.md` aynı değişiklikte güncellenir. `tests/species.test.mjs` yeni plan mantığıyla genişletilir.

## Faz 2 — Gece dalışı görsel hataları ✅

Çözüm: ışıklara sonlu kaynak çekirdeği (`water.js` `UW_LIGHT_CORE`), fener şiddeti gece 30 / gündüz 20, silt shader'ı ortam ışığı (`uAmb`) ve fener konisine (`uTorch`) bağlandı, papaz yavru rengi 1.4'e indirildi.

1. **Fenerde aşırı parlak canlılar.** Fener ışığının altındaki bazı türler beyaza patlıyor, deseni görünmüyor. Bakılacak yerler: papaz yavrularındaki 1'in üstündeki vertex rengi (`1.85`), gece fener şiddeti (`torch.intensity` 95) ile post-process `uTorch` 1.35'in üst üste binmesi, açık renkli dokular (karagöz, sarpa, balon karnı). Hedef: yakın mesafede ton eşleme ya da tavanlama, desenin korunması.
2. **Karanlıkta beyaz silt.** `Silt` shader'ı ışıktan bağımsız sabit renk (`uColor`) çiziyor, bu yüzden gece fener tutulmasa da kalkan kum beyaz görünüyor. Hedef: siltin rengini ortam ışığıyla çarpmak ve fener konisinin içinde aydınlatmak (kar parçacıklarındaki `uTorch` yaklaşımı).

## Faz 3 — Oyun içi canlı deneyimi ✅

Çözüm: ~6 m içinde ekran ortasındaki canlıya 1,3 sn bakınca kimlik kartı açılır, tür kalıcı koleksiyona (menü → Tür Koleksiyonu) ve dalış sonu "Görülen türler" listesine düşer. Beklenen canlılar brifing kartında ve simülasyonun nokta seçiminde gösterilir. Tepkiler yalnız görseldir (kısa uyarı bandı, puana etkisi yok). Barakuda/akya 45–95 sn arayla av sürüsüne dalar.

1. **Tür tanıma ve dalış sonu listesi.** Bir canlıya bir süre bakınca kimlik kartı açılır: ad, Latince adı, istilacı mı, kısa not. Dalış sonu özetinde "Görülen türler" listesi olur, ileride logbook ya da koleksiyona dönüşebilir. İstilacı türlerde güvenlik notu verilir (balon ve aslan balığına dokunma).
2. **Brifinge "Bu noktada beklenenler".** Plan ve harita listesinden üretilir; gece ve gündüz için ayrı.
3. **Dalgıç davranışına tepki.** Sakin ve iyi trimli dalgıca balıklar yaklaşır, sert paletten kaçar. Caretta'ya fazla yaklaşınca etik uyarı verilir ve kaplumbağa uzaklaşır. Silt, müren ve iskorpit gibi canlıları ürkütür.
4. **Türler arası etkileşim.** Barakuda ya da akya kupa sürüsüne dalar; sürü dağılır, sonra yeniden toplanır.

## Faz 4 — Teknik ✅

Ölçüm (masaüstü, su altı): sürülerin çoğu görüş dışındayken çiziliyordu (~%10–15 kare süresi); asıl çizim çağrısı yükü kaya döşemelerindeydi (Bodrum'da 189 çağrının 139'u).
- **Sürüler:** sis sınırının ötesindeki sürü uyur (merkez gezinir, bireyler hesaplanmaz/çizilmez), sınır küresiyle kadraj dışı elenir, uzaklaştıkça `Q.fishFar` oranına seyrelir (masaüstü 0,5/0,8/1, mobil 0,3/0,45/0,65), 16 m ötesinde seyrek ağlı balık (~304 yerine ~114 üçgen). Canlı CPU'su 0,12 → 0,01–0,06 ms.
- **Yerleşikler:** görüş + 8 m ötesinde donar ve gizlenir.
- **Kayalar (dalışta):** örnek bazlı LOD; her biçim için bir yakın + bir uzak mesh, CPU'da koni (+3 m gölge payı) ve görüş mesafesiyle elenir. Çizim çağrısı Bodrum 193 → 82, İbrice 161 → 83, Oasis 65 → 37; üçgen %30–43 azaldı; görüntü farkı yok. Editör döşemeli çizimi korur.

Eski not:
- Mobilde sürü başına `InstancedMesh` maliyetini ölçmek, uzak sürüleri dondurmak ya da seyreltmek (LOD).
- (Sonra) Ek bölge profilleri ve batık habitatı.
