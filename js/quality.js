// Görüntü kalitesi profilleri (Düşük / Orta / Yüksek). Masaüstünde Ayarlar › Görüntü kalitesi (prefs.quality),
// telefon/tablette ⋯ › Görüntü kalitesi (prefs.mquality, varsayılan Orta; kare hızı düşerse kendiliğinden kısılır).
// Piksel oranı ve gölge anında uygulanır; Posidonia katmanı ve balık sayısı sahne kurulurken okunur (world.js, life.js).
// Bu modül DOM'a dokunmaz (Node testlerinde de içe aktarılabilir).
const PROFILES = {
  desktop: {
    low: { px: 0.7, shadow: 1024, shells: 10, fish: 0.6, fishFar: 0.5, shafts: 20 },
    med: { px: 1, shadow: 2048, shells: 16, fish: 1, fishFar: 0.8, shafts: 24 },
    high: { px: 1.5, shadow: 2048, shells: 16, fish: 1, fishFar: 1, shafts: 28 },
  },
  mobile: {
    low: { px: 1, shadow: 0, shells: 6, fish: 0.4, fishFar: 0.3, shafts: 10 },
    med: { px: 1.5, shadow: 1024, shells: 10, fish: 0.7, fishFar: 0.45, shafts: 14 },
    high: { px: 2, shadow: 2048, shells: 16, fish: 1, fishFar: 0.65, shafts: 20 },
  },
};
export const QUALITY_TIERS = ['low', 'med', 'high'];
export const QUALITY_LABELS = { low: 'Düşük', med: 'Orta', high: 'Yüksek' };
/** Etkin profil: px piksel oranı tavanı, shadow gölge haritası (0: gölge yok), shells Posidonia katmanı, fish balık çarpanı,
 *  fishFar görüş sınırındaki sürüde kalan birey oranı (yakında tam sayı, uzaklaştıkça seyrelir; js/render/life.js),
 *  shafts su altı ışık hüzmesi adımı (yarım çözünürlükte, en fazla 32; az adımda ince desen ortalamaya söner). */
export const Q = { tier: 'high', mobile: false, ...PROFILES.desktop.high };
export function setQuality(tier, mobile = Q.mobile) {
  const set = PROFILES[mobile ? 'mobile' : 'desktop'];
  const t = set[tier] ? tier : 'med';
  return Object.assign(Q, set[t], { tier: t, mobile });
}
export const qualityPixelRatio = (dpr = 1) => Math.min(dpr, Q.px);
