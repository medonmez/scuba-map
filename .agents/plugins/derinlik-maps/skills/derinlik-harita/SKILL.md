---
name: derinlik-harita
description: Scuba Map / Scuba Sim dalış simülasyonu için dalış haritası oluşturur veya düzenler. Kullanıcı bir uydu görüntüsü, dalış merkezi çizimi, batimetri/izobat haritası ya da bölge tarifi verip "bu bölgenin haritasını oyunda yap" dediğinde, ya da maps/ klasöründeki bir haritada zemin, resif, Posidonia, kaya, su, kırpma/genişletme, rota değişikliği istediğinde kullan. derinlik-maps MCP araçlarıyla çalışır.
---

# Scuba Map haritası yapma

Bütün iş akışı ve tarifler **derinlik-maps MCP sunucusunun içindedir**; bu skill yalnızca oraya yönlendirir. Böylece bilgi tek yerde durur ve her MCP istemcisinde aynı şekilde çalışır.

1. Önce `guide` aracını `topic: "genel"` ile çağır.
2. Sonra duruma göre ilgili rehberi oku:
   - `uydu-cizim`: uydu görüntüsü + dalış merkezi çizimi + bilinen derinliklerle gerçek bir nokta.
   - `izobat`: tek bir batimetri ya da deniz haritası.
   - `resif`: banko, kaya tarlası, Posidonia, kıyı.
   - `doldurma`: örtü, nesneler, su, tekne, rota, bitiş.
3. Görüntülerle çalışırken onları `maps/kaynak/` klasörüne kopyala ve `register_image` ile kaydet. Bundan sonra koordinatları `units: "ref:<ad>"` ile doğrudan görüntü pikseli olarak ver.
4. Kaynaklar çelişirse varsayım yapma; kullanıcıya seçenekli sorular sor (`ask_question`).

Haritaları elle yazma; her zaman MCP araçlarını kullan.

MCP araçları görünmüyorsa ya da `guide` aracı yoksa plugin'in etkin olduğunu kontrol et ve gerekirse MCP bağlantısını yenile. O zamana kadar rehberleri doğrudan `tools/mcp/guides/*.md` dosyalarından okuyabilirsin.
