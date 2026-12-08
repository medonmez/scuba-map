// Editör sağ ayar paneli, ölçüm ve kesit grafiği, katmanlar/geçmiş pencereleri, komut paleti ve kısayollar.
import * as M from '../maps/core.js';
import { isMobile, viewPoint, viewRect } from '../device.js';
import { SCHOOL_SPECIES, RESIDENTS, SCHOOL_LEVELS, RESIDENT_MAX, suggestSpecies, cleanSpeciesSel } from '../render/species.js';
import {
  $, esc, clamp, trLow, MOD, ICON, ico, TOOLS, ALL_TOOLS, toolDef,
  SCULPT, PAINT, ANCHOR_TOOLS, MIX_LABELS, LAYERS, CONTOUR_PRESETS,
  hintFor, compass, FMT, sl, chips, toggle, sec, note,
} from './constants.js';

export function createPanels(ctx) {
  function objPicker(withMixes, setType = false) {
    const groups = {};
    for (const [k, o] of Object.entries(M.OBJECTS)) (groups[o.group] ||= []).push([k, o.label]);
    if (withMixes) groups['Hazır karışım'] = Object.keys(M.MIXES).map((k) => [k, MIX_LABELS[k] || k]);
    const sel = ctx.sel;
    const cur = setType && sel.size ? new Set([...sel].map((o) => o.t)) : null;
    return `<div class="ed-objs">${Object.entries(groups).map(([g, items]) => `<span>${g}</span>${items.map(([k, l]) =>
      `<button ${setType ? 'data-settype' : 'data-obj'}="${k}" class="${(cur ? cur.has(k) : ctx.brush.objType === k) ? 'on' : ''}">${l}</button>`).join('')}`).join('')}</div>`;
  }

  // Canlılar aracı: genel ayarlar + sürü türleri (seviye) + yerleşik türler (otomatik adet + elle konanlar)
  function lifePanel(map) {
    const L = map.life, manual = !!L.species;
    const sug = suggestSpecies(map);
    const cur = manual ? cleanSpeciesSel(L.species) : sug;
    const placed = {};
    map.objects.forEach((o, i) => { if (RESIDENTS[o.t]) (placed[o.t] ||= []).push([o, i]); });
    const name = (sp, extra = '') => `<span class="ed-sp-nm"><b>${esc(sp.name)}</b>${sp.invasive ? '<em class="ed-sp-inv">istilacı</em>' : ''}${sp.active === 'night' ? '<em class="ed-sp-ngt">gece</em>' : ''}<small>${esc(sp.latin)}${extra}</small></span>`;
    const dimTitle = 'Bu bölge ve mevsimde pek görülmez; yine de açabilirsin';

    let h = sec('Genel')
      + `<div class="ed-lbl">Ekosistem profili</div>` + chips('ecosystem', [['auto', 'Otomatik', 'Haritanın bölgesine göre'], ['kas', 'Kaş', 'Akdeniz · sıcak su & yoğun istilacı'], ['bodrum', 'Bodrum', 'Ege · resif, batık ve pelajik'], ['ibrice', 'İbrice', 'Saros · Kuzey Ege, böcek & kalamar']], L.ecosystem || 'auto', 2)
      + sl('fish', 'Sürü yoğunluğu', 0, 3, 0.1, L.fish, 'Tüm sürülerin balık sayısı çarpanı')
      + sl('biolum', 'Gece biyolüminesans', 0, 2, 0.1, L.biolum ?? 1, 'Gece dalışında fener kapalıyken parlayan plankton yoğunluğu')
      + (manual
        ? note('<b>Elle düzenlendi.</b> Yalnız aşağıda açık olan türler gelir; bölge ya da tarih değişse de liste değişmez.', 'ok')
          + `<button class="ed-wide" data-act="lifeReset">Öneriye dön</button>`
        : note('<b>Otomatik.</b> Liste bölge ve mevsime göre öneriliyor (tarih ve su sıcaklığı <b>Su</b> aracından). Bir türü değiştirdiğin anda harita kendi listesini saklar.'));

    const schools = Object.values(SCHOOL_SPECIES);
    h += sec(`Sürüler · ${schools.filter((sp) => cur[sp.id] > 0).length}/${schools.length}`);
    for (const sp of schools) {
      const v = cur[sp.id], on = v > 0;
      h += `<div class="ed-sp${sug[sp.id] ? '' : ' dim'}"${sug[sp.id] ? '' : ` title="${dimTitle}"`}>`
        + toggle(`sptg:${sp.id}`, name(sp), on)
        + (on ? chips(`splv:${sp.id}`, SCHOOL_LEVELS.slice(1).map((l) => [l.v, l.label]), v, 3) : '')
        + `</div>`;
    }

    const res = Object.values(RESIDENTS);
    h += sec(`Yerleşikler · ${res.filter((sp) => cur[sp.id] > 0 || placed[sp.id]).length}/${res.length}`);
    for (const sp of res) {
      const v = cur[sp.id], pl = placed[sp.id] || [];
      h += `<div class="ed-sp${sug[sp.id] || pl.length ? '' : ' dim'}"${sug[sp.id] || pl.length ? '' : ` title="${dimTitle}"`}>`
        + `<div class="ed-sp-hd">${name(sp)}<span class="ed-sp-sum${v + pl.length ? ' on' : ''}">${v + pl.length ? `${v + pl.length} birey` : 'yok'}</span></div>`
        + `<div class="ed-sp-row"><span>Otomatik birey</span><span class="ed-sp-step">`
        + `<button class="ed-btn" data-act="lifeStep" data-id="${sp.id}" data-d="-1" ${v > 0 ? '' : 'disabled'} aria-label="Azalt">−</button><b>${v}</b>`
        + `<button class="ed-btn" data-act="lifeStep" data-id="${sp.id}" data-d="1" ${v < RESIDENT_MAX ? '' : 'disabled'} aria-label="Artır">+</button></span></div>`
        + `<div class="ed-sp-row"><span>Elle konan: <b>${pl.length}</b></span><button class="ed-btn" data-act="lifePlace" data-id="${sp.id}" title="Yerleştir aracını bu türle aç">Yerleştir</button></div>`
        + (pl.length ? `<div class="ed-sp-locs">${pl.map(([o, i]) => `<button data-act="lifeFocus" data-oi="${i}" title="Kamerayı bu bireye götür ve seç">x ${o.x.toFixed(0)} · z ${o.z.toFixed(0)} · ${(-M.baseHeight(map, o.x, o.z)).toFixed(0)} m</button>`).join('')}</div>` : '')
        + `</div>`;
    }
    h += note('Elle konan bireyler tür kapalı olsa da dalışta görünür. Otomatik bireyler türün sevdiği zemin ve derinlikte rastgele yer alır.');
    return h;
  }

  function panelHtml() {
    const tool = ctx.getTool(), map = ctx.getMap(), brush = ctx.brush, ref = ctx.refImg.ref;
    const anchors = ctx.getAnchors(), draft = ctx.getDraft(), sel = ctx.sel, clip = ctx.getClip();
    const wpSel = ctx.getWpSel(), cropCfg = ctx.cropCfg, layers = ctx.layers;
    const t = toolDef(tool);
    let h = `<header class="ed-ph">${ico(t.icon)}<h3>${t.label}</h3>${t.key ? `<kbd>${t.key}</kbd>` : ''}</header><p class="ed-desc">${t.desc}</p>`;
    const brushBlock = () => sec('Fırça') + sl('radius', 'Boyut', 1, 40, 1, brush.radius, 'Fırça yarıçapı · [ ] ya da Shift+tekerlek')
      + sl('strength', 'Güç', 0.05, 1, 0.05, brush.strength, 'Ne kadar hızlı etki eder')
      + sl('falloff', 'Kenar yumuşaklığı', 0, 1, 0.05, brush.falloff, '0: sert kenar, 100: kenara doğru yumuşak geçiş');
    if (SCULPT.includes(tool) || PAINT.includes(tool)) {
      h += brushBlock();
      if (tool === 'flatten') {
        h += sec('Hedef derinlik') + chips('flatMode', [['pick', 'Tıklanan nokta', 'Fırçaya ilk bastığın noktanın derinliği'], ['fixed', 'Sabit derinlik', 'Aşağıda seçtiğin derinlik']], brush.flatMode);
        h += brush.flatMode === 'fixed'
          ? sl('target', 'Derinlik', -2, 60, 0.5, brush.target) + note('Sarı halka hedef seviyeyi gösterir. <b>Alt + tık</b>: haritadaki bir noktanın derinliğini hedef al.')
          : note('Fırçaya ilk bastığın noktanın derinliği hedef olur; sürükledikçe çevre o seviyeye gelir. Sarı halka hedef seviyeyi gösterir. Yalnız pürüzleri gidermek için <b>Yumuşat</b> daha uygundur.');
      }
      if (tool === 'smooth') h += note('Büyük fırça geniş tepeleri, küçük fırça ince basamakları yumuşatır.');
      if (tool === 'noise') h += note('Kumluk için düşük güç, kayalık için yüksek güç ve küçük fırça dene.');
      if (tool === 'p-sandtype') {
        h += sec('Kum türü') + chips('sandType', [...M.SAND_IDS.map((id, k) => [k + 1, M.SAND_TONES[id].replace(/ \(.*\)/, ''), M.SAND_TONES[id]]), [0, 'Varsayılan', `Haritanın varsayılan kumuna dön (${M.SAND_TONES[M.sandIdOf(map, 0)]})`]], brush.sandType, 3);
        h += note('Kenarlar doğal, düzensiz boyanır; üst üste geçtikçe dolar. Haritanın varsayılan kumu <b>Harita › Zemin görünümü › Kum tonu</b> ile seçilir.');
      }
    } else if (tool === 'ramp') {
      h += sec('Şerit') + sl('radius', 'Yarı genişlik', 1, 40, 1, brush.radius, 'Eğimin çizgiden her iki yana genişliği')
        + sl('falloff', 'Kenar yumuşaklığı', 0, 1, 0.05, brush.falloff) + sl('rampStrength', 'Güç', 0.1, 1, 0.05, brush.rampStrength, '100: tam uygular, düşük değer mevcut zeminle karıştırır');
      h += sec('Uç derinlikleri') + chips('rampMode', [['terrain', 'Zeminden al', 'Başlangıç ve bitiş noktasındaki mevcut derinlik'], ['manual', 'Elle gir', 'Derinlikleri aşağıdan seç']], brush.rampMode);
      if (brush.rampMode === 'manual') h += sl('rampFrom', 'Başlangıç', -2, 60, 0.5, brush.rampFrom) + sl('rampTo', 'Bitiş', -2, 60, 0.5, brush.rampTo);
      h += note('Sürüklerken sarı çizgi zemini, yeşil çizgi oluşacak eğimi gösterir. Bırakınca uygulanır; Ctrl+Z ile geri alınır.');
    } else if (ANCHOR_TOOLS.includes(tool)) {
      if (tool === 'contour' && draft) h += note(`<b>Çiziliyor: ${draft.pts.length} nokta.</b> Enter ile bitir ve derinliğini yaz · ⌫ son noktayı siler · Esc iptal.`, 'ok');
      h += sec('Etki') + sl('bendRadius', 'Etki yarıçapı', 5, 150, 1, brush.bendRadius, 'Tek başına kalan bir iğnenin ya da çizginin zemini etkilediği uzaklık. Birden çok işaret varsa her biri en az komşusuna kadar etki eder.')
        + sl('falloff', 'Kenar yumuşaklığı', 0, 1, 0.05, brush.falloff, '0: geniş düz alan, 100: yumuşak tepe/çukur');
      h += sec(`Bekleyen işaretler (${anchors.length})`);
      if (!anchors.length) h += note(tool === 'pin'
        ? 'Haritaya tıkla, derinliği yaz. İstediğin kadar iğne biriktir; <b>Enter</b> ya da aşağıdaki düğme hepsini birlikte uygular.'
        : 'Referans görüntüdeki izobatı nokta nokta tıkla. Enter ile çizgiyi bitirip derinliğini yaz. Birkaç çizgi ve iğneyi birlikte uygula.');
      else {
        h += `<ul class="ed-anchors">${anchors.map((a, i) => `<li><i class="${a.points.length > 1 ? 'ln' : 'pn'}"></i><span>${a.points.length > 1 ? `Çizgi · ${a.points.length} nokta${a.closed ? ' · kapalı' : ''}` : `İğne · x ${a.points[0][0].toFixed(0)} z ${a.points[0][1].toFixed(0)}`}</span>
          <button class="ed-btn" data-act="anEdit" data-i="${i}" title="Derinliği değiştir">${a.depth} m</button><button class="ed-btn danger" data-act="anDel" data-i="${i}" title="Kaldır">×</button></li>`).join('')}</ul>`
          + `<button class="ed-go ed-wide" data-act="anApply">Zemine uygula <kbd>Enter</kbd></button><button class="ed-btn ed-wide" data-act="anClear">Hepsini kaldır</button>`;
      }
      h += note('Uygulama tek seferliktir: işaretler zemine işlenir ve kaybolur, sonra fırçalarla ince ayar yaparsın. Ctrl+Z ile geri alınır.');
    } else if (tool === 'carve') {
      const ch = brush.carveMode === 'channel';
      if (draft) h += note(`<b>Çiziliyor: ${draft.pts.length} nokta.</b> Enter uygular · ⌫ son noktayı siler · Esc iptal.`, 'ok');
      h += sec('Tür') + chips('carveMode', [['channel', 'Kanal', 'Zemini oyar: kanal, oluk, dere yatağı'], ['ridge', 'Sırt', 'Zemini yükseltir: kaya sırtı, set, resif kenarı']], brush.carveMode)
        + sec('Kesit') + sl('carveWidth', 'Genişlik', 1, 80, 0.5, brush.carveWidth, 'Kanalın ya da sırtın kenardan kenara toplam genişliği')
        + sl('carveHeight', ch ? 'Derinlik' : 'Yükseklik', 0.5, 25, 0.5, brush.carveHeight, ch ? 'Mevcut zeminin ne kadar altına oyulur' : 'Mevcut zeminin ne kadar üstüne yükselir')
        + `<div class="ed-lbl">Biçim</div>` + chips('carveProfile', [['u', 'U', 'Düz taban, yuvarlak kenar'], ['v', 'V', 'Sivri taban / sivri tepe'], ['wall', 'Dik duvar', 'Neredeyse dik kenarlar, düz taban/tepe']], brush.carveProfile);
      h += note('Çizgi mevcut eğimi izler: yamaçtan aşağı inen bir kanal da yamaçla birlikte derinleşir. Sarı çizgi merkez, beyaz çizgiler kenarlardır.');
    } else if (tool === 'route') {
      const R = map.route, legs = M.routeLegs(map);
      if (!R?.pts?.length) {
        h += note('Haritaya tıklayarak dönüm noktalarını sırayla koy. İlk tıkta tekne (ya da kıyı girişi) başlangıç noktası olarak eklenir. Her ayak için pusula yönü, mesafe ve derinlik hesaplanır.')
          + note('Dalışta rota çizgisi görünmez: dalgıç teknede ve suda <b>R</b> ile dalış tabletini açıp yönleri okur, pusulayla yüzer. Dalış sonunda izlediği yol rotayla üst üste gösterilir ve puanlanır.');
      } else {
        const total = legs.reduce((a, l) => a + l.dist, 0);
        h += toggle('routeVisible', 'Rotayı haritada göster', layers.route)
          + toggle('routeLoop', 'Başlangıca dön (kapalı rota)', R.loop)
          + sec(`Ayaklar · toplam ${total.toFixed(0)} m · ~${Math.max(1, Math.round(total / 12))} dk`)
          + `<ol class="ed-legs">${legs.map((l) => {
            const returning = l.i === R.pts.length;
            const label = returning ? 'Dönüş ayağına nokta ekle' : `${l.i}. ayağa nokta ekle`;
            return `<li><b${returning ? ' title="Dönüş ayağı"' : ''}>${returning ? '↩' : l.i}</b><span>${Math.round(l.brg).toString().padStart(3, '0')}° ${M.compassName(l.brg)}</span><span>${l.dist.toFixed(0)} m</span><span>${l.d1.toFixed(1)} m</span><button class="ed-btn" data-act="wpInsert" data-i="${l.i}" aria-label="${label}" title="${label}" ${l.dist > 0 && R.pts.length < M.MAX_ROUTE_POINTS ? '' : 'disabled'}>+</button></li>`;
          }).join('')}</ol>`
          + note('Araya nokta eklemek için çizgiye ya da ayağın + düğmesine tıkla. Derinlik zeminden okunur.');
        h += sec(`Noktalar (${R.pts.length})`) + `<ul class="ed-wps">${R.pts.map((p, i) => `<li class="${i === wpSel ? 'on' : ''}"><button data-act="wpPick" data-i="${i}"><b>${i + 1}</b><span>${esc(p.n || (i === 0 ? 'Başlangıç' : 'Nokta'))}</span><em>${M.routeDepth(map, p).toFixed(1)} m</em></button></li>`).join('')}</ul>`;
        const p = R.pts[wpSel];
        if (p) {
          h += sec(`${wpSel + 1}. nokta`) + `<label class="ed-field"><span>Not</span><input data-k="wpNote" value="${esc(p.n || '')}" maxlength="60" placeholder="büyük kaya, çapa, ipe dön…"></label>`
            + `<div class="ed-row4"><button class="ed-btn" data-act="wpUp" ${wpSel ? '' : 'disabled'}>↑ Önce</button><button class="ed-btn" data-act="wpDown" ${wpSel < R.pts.length - 1 ? '' : 'disabled'}>↓ Sonra</button><button class="ed-btn" data-act="wpFocus">Git</button><button class="ed-btn danger" data-act="wpDel">Sil</button></div>`;
        }
        h += `<div class="ed-row4"><button class="ed-btn" data-act="routeRev" title="Rotayı tersine çevir">Ters</button><button class="ed-btn" data-act="routeBoat" title="İlk noktayı tekneye ya da kıyı girişine taşı">Başla</button><span></span><button class="ed-btn danger" data-act="routeClear">Temizle</button></div>`;
      }
    } else if (tool === 'select') {
      const L = [...sel];
      if (isMobile) h += toggle('multiSel', 'Çoklu seçim: dokunuş seçime ekler/çıkarır', brush.multiSel);
      if (!L.length) {
        h += (isMobile ? note('Nesneye dokun ya da boş yerden sürükleyerek kutuyla seç.')
          : note('Nesneye tıkla ya da boş yerden sürükleyerek kutuyla seç. Shift basılıyken tıklamak seçime ekler/çıkarır. <b>Ctrl+A</b> tüm nesneleri seçer.'))
          + (clip ? `<button class="ed-wide" data-act="selPaste">Yapıştır (${clip.length}) <kbd>Ctrl+V</kbd></button>` : '');
      } else {
        const cnt = {};
        for (const o of L) cnt[o.t] = (cnt[o.t] || 0) + 1;
        h += sec(`${L.length} nesne seçili`) + `<p class="ed-selsum">${Object.entries(cnt).map(([k, n]) => `<span>${esc(M.OBJECTS[k]?.label || k)}${n > 1 ? ` ×${n}` : ''}</span>`).join('')}</p>`;
        if (L.length === 1) {
          const o = L[0], tilt = M.OBJECTS[o.t].tilt;
          const azimuth = (tilt ? 90 : 0) - o.r * 180 / Math.PI;
          const deg = ((Math.round(azimuth) % 360) + 360) % 360;
          h += sl('selRot', 'Yön', 0, 359, 1, deg, 'Nesnenin baktığı pusula yönü') + sl('selScale', 'Boyut', 0.1, 8, 0.05, o.s)
            + sl('selLift', 'Yükseklik', M.LIFT_MIN, M.LIFT_MAX, 0.05, o.lift || 0, '0 = zemine oturur; pozitif havaya kaldırır (altından geçilebilir), negatif gömer. Alt+sürükle ya da PageUp/PageDown')
            + `<dl class="ed-stats"><dt>Konum</dt><dd>x ${o.x.toFixed(1)} · z ${o.z.toFixed(1)}</dd><dt>Derinlik</dt><dd>${(-M.baseHeight(map, o.x, o.z)).toFixed(1)} m${o.lift ? ` · nesne ${(-M.baseHeight(map, o.x, o.z) - o.lift).toFixed(1)} m` : ''}</dd></dl>`;
          if (tilt) {
            h += sl('selPitch', 'Boyuna eğim', -90, 90, 1, Math.round((o.pitch || 0) * 180 / Math.PI), 'Pozitif değer burnu yükseltir')
              + sl('selRoll', 'Yana yatış', -90, 90, 1, Math.round((o.roll || 0) * 180 / Math.PI));
          }
        } else {
          h += `<div class="ed-row4"><button class="ed-btn" data-act="selRotL" title="15° sola döndür ( , )">↺ 15°</button><button class="ed-btn" data-act="selRotR" title="15° sağa döndür ( . )">↻ 15°</button><button class="ed-btn" data-act="selSmaller" title="Küçült ( - )">×0.9</button><button class="ed-btn" data-act="selBigger" title="Büyüt ( = )">×1.1</button></div>`;
        }
        h += `<div class="ed-row4"><button class="ed-btn" data-act="selUp" title="Yukarı 0.5 m (PageUp; Shift ile 0.1 m)">▲ 0.5 m</button><button class="ed-btn" data-act="selDown" title="Aşağı 0.5 m (PageDown; Shift ile 0.1 m)">▼ 0.5 m</button><button class="ed-btn" data-act="selGround" title="Zemine oturt (yükseklik 0)">Zemine</button></div>`;
        h += `<div class="ed-row4"><button class="ed-btn" data-act="selDup" title="Ctrl+D">Çoğalt</button><button class="ed-btn" data-act="selCopy" title="Ctrl+C">Kopyala</button><button class="ed-btn" data-act="selPaste" title="Ctrl+V: imlecin olduğu yere" ${clip ? '' : 'disabled'}>Yapıştır</button><button class="ed-btn danger" data-act="selDel" title="Delete">Sil</button></div>`;
        h += sec('Türünü değiştir') + objPicker(false, true);
      }
      h += note('Sürükleyerek taşırken nesneler zemine oturur. <b>Alt (Option) + sürükle</b> dikeyde taşır: havaya kaldırılan kaya orada durur, altından geçilebilir (ör. iki kayanın üstüne yassı kaya koyup geçit yap). Klavye: <b>PageUp</b> <b>PageDown</b> yükseltir/alçaltır (Shift ile 0.1 m), <b>,</b> <b>.</b> döndürür (Shift ile 5°), <b>-</b> <b>=</b> boyutlandırır, <b>Del</b> siler, <b>Esc</b> seçimi bırakır.');
    } else if (tool === 'line') {
      if (draft) h += note(`<b>Çiziliyor: ${draft.pts.length} nokta.</b> Enter dizer · ⌫ son noktayı siler · Esc iptal.`, 'ok');
      h += sec('Nesne') + objPicker(true)
        + sec('Dizi') + sl('lineSpacing', 'Aralık', 0.5, 20, 0.5, brush.lineSpacing, 'İki nesne arası mesafe') + sl('lineJitter', 'Düzensizlik', 0, 5, 0.1, brush.lineJitter, 'Çizgiden yana ve ileri rastgele sapma')
        + sl('scaleMul', 'Boyut çarpanı', 0.4, 2.5, 0.05, brush.scaleMul) + toggle('lineAlign', 'Çizgi yönüne döndür', brush.lineAlign);
      h += note('Sarı noktalar nesnelerin yaklaşık yerini gösterir. Karışım seçersen her noktaya karışımdan bir nesne gelir.');
    } else if (tool === 'place' || tool === 'scatter') {
      h += sec('Nesne') + objPicker(true);
      h += sec('Ayarlar');
      if (tool === 'scatter') h += sl('radius', 'Fırça', 1, 40, 1, brush.radius) + sl('density', 'Yoğunluk', 0.5, 20, 0.5, brush.density)
        + `<div class="ed-lbl">Yalnız şu zemine</div>` + chips('on', [['any', 'Her yer'], ['rock', 'Kaya'], ['sand', 'Kum'], ['seagrass', 'Çayır']], brush.on);
      h += sl('scaleMul', 'Boyut çarpanı', 0.4, 2.5, 0.05, brush.scaleMul);
      h += note(tool === 'place' ? 'Karışım seçiliyse her tıkta karışımdan bir nesne gelir.' : 'Fırça altında, seçili zemin türüne uyan yerlere serpiştirir.');
    } else if (tool === 'erase') {
      h += sec('Fırça') + sl('radius', 'Fırça', 1, 40, 1, brush.radius) + toggle('eraseAll', 'Tüm nesne türleri', brush.eraseAll);
      if (!brush.eraseAll) h += sec('Yalnız bu tür') + objPicker(false);
    } else if (tool === 'boat' && map.entry) {
      const e = map.entry, d = -M.baseHeight(map, e.x, e.z), st = M.entryStand(map);
      h += sec('Başlangıç') + chips('startMode', [['boat', 'Tekne', 'Dalış teknenin kıçından başlar'], ['shore', 'Kıyı girişi', 'Hazırlık karada, suya kıyıdan girilir'], ['drop', 'Drop-off', 'Tekne dalgıcı bir noktada bırakır, dalış sonunda başka yerden alır']], 'shore')
        + sec('Kıyı girişi') + `<dl class="ed-stats"><dt>Konum</dt><dd>x ${e.x.toFixed(1)} · z ${e.z.toFixed(1)}</dd><dt>Su derinliği</dt><dd class="${d < 1 ? 'bad' : ''}">${d.toFixed(1)} m</dd><dt>Hazırlık</dt><dd class="${st ? '' : 'bad'}">${st ? `karada, girişe ${st.dist.toFixed(0)} m` : 'arkada kara yok (suda)'}</dd></dl>`
        + sl('entryHeading', 'Bakış yönü', 0, 359, 1, e.heading)
        + `<button class="ed-wide" data-act="focusBoat">Girişe git</button>`
        + note('Tıkla: suya girilen noktayı taşı (en az 1 m su; plajın ya da kayalığın hemen önü). Sürükle: açık denize bakış yönü. Dalgıç hazırlığı bu noktanın arkasında karada ayakta yapar, Enter ile girişte yüzeyde suya girer. Tekne gizlenir.');
    } else if (tool === 'boat' && M.dropOf(map)) {
      const dr = map.drop, dd = -M.baseHeight(map, dr.x, dr.z), bd = -M.baseHeight(map, map.boat.x, map.boat.z);
      const P = M.boatPath(map, dr, map.boat), len = P ? M.pathLength(P) : 0;
      h += sec('Başlangıç') + chips('startMode', [['boat', 'Tekne', 'Dalış teknenin kıçından başlar'], ['shore', 'Kıyı girişi', 'Hazırlık karada, suya kıyıdan girilir'], ['drop', 'Drop-off', 'Tekne dalgıcı bir noktada bırakır, dalış sonunda başka yerden alır']], 'drop')
        + sec('Taşınan nokta') + chips('dropEdit', [['drop', 'Bırakma', 'Dalgıcın suya atladığı yer (ör. şamandıra)'], ['pick', 'Alma (tekne)', 'Teknenin dalgıcı beklediği yer']], brush.dropEdit)
        + `<dl class="ed-stats"><dt>Bırakma</dt><dd class="${dd < 2.5 ? 'bad' : ''}">x ${dr.x.toFixed(1)} · z ${dr.z.toFixed(1)} · ${dd.toFixed(1)} m</dd><dt>Alma</dt><dd class="${bd < 2.5 ? 'bad' : ''}">x ${map.boat.x.toFixed(1)} · z ${map.boat.z.toFixed(1)} · ${bd.toFixed(1)} m</dd><dt>Tekne yolu</dt><dd class="${P ? '' : 'bad'}">${P ? `${len.toFixed(0)} m${P.length > 2 ? ` · ${P.length - 2} dönüş` : ''}` : 'yok (kara/sığlık)'}</dd></dl>`
        + (brush.dropEdit === 'drop'
          ? sl('dropHeading', 'Bırakırken baş yönü', 0, 359, 1, dr.heading) + `<button class="ed-wide" data-act="focusBoat">Bırakma noktasına git</button>`
          : sl('boatHeading', 'Beklerken baş yönü', 0, 359, 1, M.yawToHeading(map.boat.yaw)) + `<button class="ed-wide" data-act="focusBoat">Tekneye git</button>`)
        + note('Tıkla: seçili noktayı taşı (en az 2.5 m su). Sürükle: baş yönü. Dalgıç teknenin kıçından bırakma noktasında suya atlar; inişe geçince tekne motorla alma noktasına gider ve orada rölantide bekler. Turuncu direk bırakma noktası, tekne alma noktasıdır.');
    } else if (tool === 'boat') {
      const d = -M.baseHeight(map, map.boat.x, map.boat.z);
      h += sec('Başlangıç') + chips('startMode', [['boat', 'Tekne', 'Dalış teknenin kıçından başlar'], ['shore', 'Kıyı girişi', 'Hazırlık karada, suya kıyıdan girilir'], ['drop', 'Drop-off', 'Tekne dalgıcı bir noktada bırakır, dalış sonunda başka yerden alır']], 'boat')
        + sec('Konum') + `<dl class="ed-stats"><dt>Konum</dt><dd>x ${map.boat.x.toFixed(1)} · z ${map.boat.z.toFixed(1)}</dd><dt>Su derinliği</dt><dd class="${d < 2.5 ? 'bad' : ''}">${d.toFixed(1)} m</dd></dl>`
        + sl('boatHeading', 'Baş yönü', 0, 359, 1, Math.round(((90 - map.boat.yaw * 180 / Math.PI) % 360 + 360) % 360))
        + `<button class="ed-wide" data-act="focusBoat">Tekneye git</button>`
        + note('Tekne en az 2.5 m suda olmalı. Dalış teknenin kıçındaki platformdan başlar.');
    } else if (tool === 'pan') {
      h += sec('Hızlı görünüm')
        + `<div class="ed-row4"><button class="ed-btn" data-act="top" title="T">Üstten</button><button class="ed-btn" data-act="frame" title="F">Ortala</button><button class="ed-btn" data-act="focusBoat">Başlangıç</button><button class="ed-btn" data-act="diver" title="H">Su altı</button></div>`
        + note('<b>Sol tık + sürükle:</b> haritayı kaydır.<br><b>Sağ tık + sürükle:</b> kamerayı döndür.<br><b>Tekerlek:</b> yakınlaş / uzaklaş.')
        + note('İpucu: Başka bir araçta çalışırken <b>Boşluk (Space)</b> tuşuna basılı tutarak geçici olarak el aracına geçebilirsin.');
    } else if (tool === 'crop') {
      const half = cropCfg.size / 2, lim = half - 1;
      const outObjs = map.objects.filter((o) => Math.abs(o.x - cropCfg.ox) > lim || Math.abs(o.z - cropCfg.oz) > lim).length;
      const boatOut = map.entry
        ? (Math.abs(map.entry.x - cropCfg.ox) > lim || Math.abs(map.entry.z - cropCfg.oz) > lim)
        : (Math.abs(map.boat.x - cropCfg.ox) > lim || Math.abs(map.boat.z - cropCfg.oz) > lim);
      const changed = cropCfg.size !== map.size || cropCfg.ox !== 0 || cropCfg.oz !== 0;
      const modeLbl = cropCfg.size < map.size ? 'Kırpma' : cropCfg.size > map.size ? 'Genişletme' : 'Kaydırma';
      h += sec('Yeni çerçeve')
        + sl('cropSize', 'Yeni boyut', M.MIN_SIZE, M.MAX_SIZE, 10, cropCfg.size, 'Kare haritanın yeni kenar uzunluğu (m)')
        + sl('cropX', 'Merkez Doğu–Batı', -250, 250, 5, cropCfg.ox, '+ doğuya, - batıya kaydırır')
        + sl('cropZ', 'Merkez Kuzey–Güney', -250, 250, 5, cropCfg.oz, '+ güneye, - kuzeye kaydırır')
        + sec('Kenarlardan hızlı kırp (−20 m)')
        + `<div class="ed-row4"><button class="ed-btn" data-act="cropTrimN" title="Kuzey kenarını 20 m içeri çek">Kuzey</button><button class="ed-btn" data-act="cropTrimS" title="Güney kenarını 20 m içeri çek">Güney</button><button class="ed-btn" data-act="cropTrimW" title="Batı (sol) kenarını 20 m içeri çek">Batı</button><button class="ed-btn" data-act="cropTrimE" title="Doğu (sağ) kenarını 20 m içeri çek">Doğu</button></div>`
        + sec('Kenarlardan hızlı genişlet (+20 m)')
        + `<div class="ed-row4"><button class="ed-btn" data-act="cropExpN" title="Kuzey kenarını 20 m dışa genişlet">Kuzey</button><button class="ed-btn" data-act="cropExpS" title="Güney kenarını 20 m dışa genişlet">Güney</button><button class="ed-btn" data-act="cropExpW" title="Batı (sol) kenarını 20 m dışa genişlet">Batı</button><button class="ed-btn" data-act="cropExpE" title="Doğu (sağ) kenarını 20 m dışa genişlet">Doğu</button></div>`
        + sec('Özet')
        + `<dl class="ed-stats"><dt>Mevcut</dt><dd>${map.size} × ${map.size} m</dd><dt>Yeni (${modeLbl})</dt><dd>${cropCfg.size} × ${cropCfg.size} m</dd><dt>Kırpılacak nesne</dt><dd class="${outObjs ? 'bad' : ''}">${outObjs}</dd></dl>`
        + (boatOut ? note('Başlangıç noktası (tekne / kıyı girişi) çerçevenin dışında kalıyor; uygulandığında yeni sınırın içine çekilir.', 'bad') : '')
        + `<button class="ed-wide ed-go" data-act="cropApply" ${changed ? '' : 'disabled'}>Uygula <kbd>Enter</kbd></button>`
        + `<button class="ed-wide" data-act="cropReset" ${changed ? '' : 'disabled'}>Sıfırla</button>`
        + note('Sarı çerçeve yeni harita sınırını gösterir; harita üzerinde sürükleyerek de kaydırabilirsin. Dışa taşan kenarlar mevcut kıyı/derinlikten yumuşakça uzatılır. <b>Ctrl+Z</b> ile geri alınır.');
    } else if (tool === 'water') {
      const w = map.water;
      const sDate = w.sunDate || '2026-07-15';
      const sTime = w.sunTime || '11:30';
      const sol = M.solarPositionTurkey(sDate, sTime, map.region);
      h += sec('Su') + chips('preset', Object.entries(M.WATER_PRESETS).map(([k, v]) => [k, v.label]), w.preset, 2)
        + sl('visibility', 'Görüş', 3, 60, 1, w.visibility) + sl('particles', 'Askıda parçacık', 0, 2, 0.1, w.particles)
        + sec('Akıntı ve dalga') + sl('speed', 'Akıntı hızı', 0, 0.6, 0.01, w.current.speed) + sl('heading', 'Akıntı yönü', 0, 359, 1, w.current.heading, 'Akıntının aktığı yön (pusula)')
        + sl('surge', 'Dalga itmesi', 0, 1, 0.05, w.surge) + sl('waves', 'Dalga boyu', 0, 2, 0.05, w.waves)
        + sec('Güneş (Türkiye · TSİ)')
        + `<div class="ed-sunrow"><label class="ed-field"><span>Tarih</span><input type="date" data-k="sunDate" value="${esc(sDate)}"></label><label class="ed-field"><span>Saat</span><input type="time" data-k="sunTime" value="${esc(sTime)}"></label></div>`
        + `<div class="ed-row4"><button class="ed-btn" data-act="sunPreset" data-t="09:00">Sabah</button><button class="ed-btn" data-act="sunPreset" data-t="13:00">Öğle</button><button class="ed-btn" data-act="sunPreset" data-t="16:30">İkindi</button><button class="ed-btn" data-act="sunPreset" data-t="18:30">Akşam</button></div>`
        + `<dl class="ed-stats"><dt>Konum</dt><dd>${esc(sol.place)}</dd><dt>Yükseklik</dt><dd>${w.sunElev}°${sol.night ? ' (gece → min 8°)' : ''}</dd><dt>Yön</dt><dd>${w.sunAz}° ${compass(w.sunAz)}</dd></dl>`
        + (sol.night ? note('Seçilen saatte güneş ufkun altında; su altı görünürlüğü için en düşük gün ışığı açısı (8°) kullanılıyor.') : '')
        + note('Su tipi ve görüş anında uygulanır; güneş, dalga ve parçacık değişiklikleri sahneyi bir saniye içinde yeniler.');
    } else if (tool === 'info') {
      const st = M.stats(map), v = M.validate(map);
      h += sec('Bölge') + chips('region', [...Object.entries(M.REGIONS), ['', 'Yok']], map.region || '')
        + note(map.official ? 'Resmî harita: haritalar listesinde ve oyundaki dalış noktası seçiminde bu bölgenin altında görünür.' : 'Çalışmalarım\'da durur; bölge, Resmî haritalara ekle denildiğinde hangi bölgeye gireceğini belirler.')
        + sec('Alan') + `<dl class="ed-stats"><dt>Boyut</dt><dd>${map.size} × ${map.size} m</dd></dl>`
        + `<button class="ed-wide" data-act="openCrop">Haritayı kırp / genişlet… <kbd>Y</kbd></button>`
        + sec('Bilgi') + `<label class="ed-field"><span>Tür</span><input data-k="kind" value="${esc(map.kind)}" maxlength="24" placeholder="Koy, banko, duvar…"></label>
        <label class="ed-field"><span>Açıklama</span><textarea data-k="description" rows="4" maxlength="400" placeholder="Dalış noktaları listesinde görünür">${esc(map.description)}</textarea></label>
        <p class="ed-note">Dosya: <code>maps/${esc(map.id)}.json</code></p>`
        + sec('Zemin görünümü') + `<div class="ed-lbl">Kaya tonu</div>` + chips('rockTone', Object.entries(M.ROCK_TONES).map(([k, l]) => [k, l.replace(/ \(.*\)/, ''), l]), map.terrain.rockTone)
          + `<div class="ed-lbl">Kum tonu</div>` + chips('sandTone', Object.entries(M.SAND_TONES).map(([k, l]) => [k, l.replace(/ \(.*\)/, ''), l]), map.terrain.sandTone || 'default')
        + sl('detail', 'Zemin ayrıntısı', 0, 2, 0.1, map.terrain.detail, 'Kum dalgacıkları ve kaya pürüzü')
        + toggle('rocksFollowSlope', 'Kayaları yamaca oturt', map.terrain.rocksFollowSlope === true)
        + sec('Sahne süsü')
        + toggle('farBoat', 'Uzakta demirli tekne (süs)', M.hasFarBoat(map))
        + sec('Özet') + `<dl class="ed-stats"><dt>Derinlik</dt><dd>${st.minDepth} – ${st.maxDepth} m</dd><dt>Ortalama</dt><dd>${st.meanDepth} m</dd><dt>Kaya</dt><dd>%${st.rockPct}</dd><dt>Posidonia</dt><dd>%${st.seagrassPct}</dd><dt>Nesne</dt><dd>${st.objectTotal}</dd></dl>`
        + (v.issues.length ? `<ul class="ed-issues">${v.issues.map((i) => `<li>${esc(i)}</li>`).join('')}</ul>` : note('Harita oynanabilir görünüyor.', 'ok'));
    } else if (tool === 'life') {
      h += lifePanel(map);
    } else if (tool === 'measure') {
      h += `<div id="edMeasure"></div>`;
    } else if (tool === 'ref') {
      if (!ref.data) {
        h += `<button class="ed-drop" data-act="refLoad">${ico(toolDef('ref').icon)}<b>Görüntü seç…</b><small>ya da görüntüyü pencereye sürükle bırak</small></button>`
          + note('Uydu görüntüsü, deniz haritası ya da izobat çizimi kullanabilirsin. Kuzey yukarıda olmalı. Görüntü haritaya kaydedilmez; bu tarayıcıda bu harita için hatırlanır.');
      } else {
        h += `<div class="ed-refname"><b>${esc(ref.name || 'Görüntü')}</b><span><button class="ed-btn" data-act="refLoad">Değiştir</button><button class="ed-btn danger" data-act="refClear">Kaldır</button></span></div>`
          + toggle('refOn', 'Görünür', ref.on) + sl('refOpacity', 'Saydamlık', 0.05, 1, 0.05, ref.opacity)
          + sec('Yerleşim') + sl('refSize', 'Genişlik', 10, 1000, 1, ref.size, 'Görüntünün gerçek dünyadaki genişliği (m)')
          + sl('refX', 'Doğu–batı', -map.size, map.size, 0.5, ref.x) + sl('refZ', 'Kuzey–güney', -map.size, map.size, 0.5, ref.z, '+ güneye')
          + sl('refRot', 'Dönüş', -180, 180, 0.5, ref.rot)
          + `<button class="ed-wide" data-act="refFit">Haritaya sığdır</button>`
          + note('Ölçeği oturtmak için görüntüde bilinen bir mesafeyi <b>Ölç</b> aracıyla karşılaştır. Üstten görünüm (T) ve Derinlik görünümü en net sonucu verir.');
      }
    }
    return h;
  }

  function renderPanel() {
    const root = ctx.getRoot(), tool = ctx.getTool(), view = ctx.getView();
    const p = $('#edPanel', root);
    root.querySelectorAll('[data-tool]').forEach((b) => b.classList.toggle('on', b.dataset.tool === tool));
    root.querySelectorAll('[data-view]').forEach((b) => b.classList.toggle('on', b.dataset.view === view));
    $('#edHint', root).textContent = hintFor(tool);
    const st = p.scrollTop;
    p.innerHTML = (isMobile ? ctx.touch.mobilePanelHead() : '') + panelHtml();
    if (isMobile) { const t = ALL_TOOLS.find((x) => x.id === tool); $('#edToolTab', root).innerHTML = t ? ico(t.icon) : ''; }
    p.scrollTop = st;
    p.querySelectorAll('.ed-sl').forEach(bindSlider);
    p.querySelectorAll('input[data-k],textarea[data-k]').forEach((el) => el.addEventListener('change', () => ctx.applyValue(el.dataset.k, el.value)));
    if (tool === 'measure') renderMeasure();
  }

  function bindSlider(el) {
    const k = el.dataset.k, min = +el.dataset.min, max = +el.dataset.max, step = +el.dataset.step;
    const fill = el.querySelector('i'), out = el.querySelector('b');
    const dec = (String(step).split('.')[1] || '').length;
    const snap = (v) => +clamp(Math.round((v - min) / step) * step + min, min, max).toFixed(dec);
    let cur = +el.getAttribute('aria-valuenow'), drag = null;
    const show = (v) => {
      fill.style.width = `${clamp((v - min) / (max - min), 0, 1) * 100}%`;
      out.textContent = (FMT[k] || String)(v); el.setAttribute('aria-valuenow', v);
    };
    const set = (v) => { v = snap(v); if (v === cur) return; cur = v; show(v); ctx.applyValue(k, v); };
    el.addEventListener('pointerdown', (e) => {
      if (e.button !== 0 || e.target === out || e.target.tagName === 'INPUT') return;
      e.preventDefault(); el.focus({ preventScroll: true });
      try { el.setPointerCapture(e.pointerId); } catch { /* yapay olay */ }
      const r = viewRect(el), { x } = viewPoint(e);
      drag = { lastX: x, left: r.left, w: r.width, acc: cur };
      if (!e.shiftKey) { drag.acc = min + ((x - r.left) / r.width) * (max - min); set(drag.acc); }
      el.classList.add('drag');
    });
    el.addEventListener('pointermove', (e) => {
      if (!drag) return;
      const { x } = viewPoint(e);
      if (e.shiftKey) drag.acc += ((x - drag.lastX) / drag.w) * (max - min) * 0.15;
      else drag.acc = min + ((x - drag.left) / drag.w) * (max - min);
      drag.lastX = x;
      set(drag.acc);
    });
    const end = () => { drag = null; el.classList.remove('drag'); };
    el.addEventListener('pointerup', end); el.addEventListener('pointercancel', end);
    el.addEventListener('keydown', (e) => {
      const m = e.shiftKey ? 10 : 1;
      const d = { ArrowLeft: -1, ArrowDown: -1, ArrowRight: 1, ArrowUp: 1 }[e.key];
      if (d) { e.preventDefault(); e.stopPropagation(); set(cur + d * step * m); }
      else if (e.key === 'Home') { e.preventDefault(); set(min); }
      else if (e.key === 'End') { e.preventDefault(); set(max); }
      else if (e.key === 'Enter') { e.preventDefault(); out.click(); }
    });
    out.addEventListener('click', () => {
      const inp = document.createElement('input');
      inp.type = 'number'; inp.min = min; inp.max = max; inp.step = step; inp.value = cur;
      out.replaceWith(inp); inp.focus(); inp.select();
      let done = false;
      const finish = (ok) => {
        if (done) return; done = true;
        if (ok && inp.value !== '' && Number.isFinite(+inp.value)) set(+inp.value);
        inp.replaceWith(out); show(cur); el.focus({ preventScroll: true });
      };
      inp.addEventListener('keydown', (e) => { e.stopPropagation(); if (e.key === 'Enter') finish(true); else if (e.key === 'Escape') finish(false); });
      inp.addEventListener('blur', () => finish(true));
    });
  }

  // ------------------------------------------------------------------ ölçüm
  function renderMeasure() {
    const root = ctx.getRoot(), box = $('#edMeasure', root);
    if (!box) return;
    if (!ctx.getMeasure()) {
      box.innerHTML = note('Haritada bir noktadan diğerine sürükle. Mesafe, pusula yönü, iki uçtaki derinlik, eğim ve zemin kesiti burada görünür.')
        + note('Gerçek bir bölgeyi kopyalarken referans görüntüdeki bilinen bir mesafeyi (iskele boyu, iki kaya arası) ölçerek ölçeği doğrula.');
      return;
    }
    box.innerHTML = `${sec('Ölçüm')}<dl class="ed-stats ed-mstats">
        <dt>Mesafe</dt><dd data-m="dist"></dd><dt>Yön</dt><dd data-m="brg"></dd>
        <dt>Başlangıç</dt><dd data-m="d0"></dd><dt>Bitiş</dt><dd data-m="d1"></dd>
        <dt>Fark</dt><dd data-m="dd"></dd><dt>Ortalama eğim</dt><dd data-m="avg"></dd><dt>En dik</dt><dd data-m="max"></dd><dt>En derin</dt><dd data-m="deep"></dd>
      </dl>${sec('Zemin kesiti')}<canvas class="ed-prof" id="edProf"></canvas>
      <button class="ed-wide" data-act="measureClear">Ölçümü temizle</button>`;
    paintMeasure();
  }

  function measureInfo() {
    const { a, b } = ctx.getMeasure(), map = ctx.getMap();
    const dx = b.x - a.x, dz = b.z - a.z, dist = Math.hypot(dx, dz);
    const brg = ((Math.atan2(dx, -dz) * 180 / Math.PI) % 360 + 360) % 360;
    const raw = M.profile(map, a.x, a.z, b.x, b.z, 96);
    // Çizim ve en dik eğim yumuşatılmış kesitten (kaya kenarları 80°'lik sahte sıçrama yapmasın); uçlar ve en derin ham
    const prof = M.smoothProfile(raw, Math.min(4, dist / 24));
    let maxS = 0, deep = -Infinity;
    for (let k = 1; k < prof.length; k++) {
      const ds = prof[k].s - prof[k - 1].s;
      if (ds > 0) maxS = Math.max(maxS, Math.atan(Math.abs(prof[k].depth - prof[k - 1].depth) / ds) * 180 / Math.PI);
    }
    for (const p of raw) deep = Math.max(deep, p.depth);
    const d0 = raw[0].depth, d1 = raw[raw.length - 1].depth;
    return { dist, brg, prof, d0, d1, avg: dist > 0.01 ? Math.atan(Math.abs(d1 - d0) / dist) * 180 / Math.PI : 0, maxS, deep };
  }

  function paintMeasure() {
    const root = ctx.getRoot(), box = $('#edMeasure', root);
    if (!box || !ctx.getMeasure()) return;
    const I = measureInfo();
    const put = (k, v) => { const e = box.querySelector(`[data-m="${k}"]`); if (e) e.textContent = v; };
    put('dist', `${I.dist.toFixed(1)} m`); put('brg', `${I.brg.toFixed(0)}° ${compass(I.brg)}`);
    put('d0', `${I.d0.toFixed(1)} m`); put('d1', `${I.d1.toFixed(1)} m`);
    put('dd', `${I.d1 - I.d0 >= 0 ? '+' : ''}${(I.d1 - I.d0).toFixed(1)} m`);
    put('avg', `${I.avg.toFixed(0)}°`); put('max', `${I.maxS.toFixed(0)}°`); put('deep', `${I.deep.toFixed(1)} m`);
    const cv = $('#edProf', root);
    if (!cv) return;
    const dpr = Math.min(2, window.devicePixelRatio || 1), W = cv.clientWidth, H = cv.clientHeight;
    if (cv.width !== Math.round(W * dpr)) { cv.width = Math.round(W * dpr); cv.height = Math.round(H * dpr); }
    const g = cv.getContext('2d');
    g.setTransform(dpr, 0, 0, dpr, 0, 0);
    g.clearRect(0, 0, W, H);
    const ds = I.prof.map((p) => p.depth);
    let lo = Math.min(0, ...ds), hi = Math.max(...ds);
    const pad = Math.max(1, (hi - lo) * 0.12); lo -= pad * 0.4; hi += pad;
    const L = Math.max(0.01, I.dist), mx = 34, my = 8;
    const X = (s) => mx + (s / L) * (W - mx - 8), Y = (d) => my + ((d - lo) / (hi - lo)) * (H - my - 18);
    const sea = g.createLinearGradient(0, Y(0), 0, H);
    sea.addColorStop(0, 'rgba(70,200,215,.28)'); sea.addColorStop(1, 'rgba(10,40,80,.5)');
    g.fillStyle = sea; g.fillRect(mx, Y(Math.max(0, lo)), W - mx - 8, H - 18 - Y(Math.max(0, lo)));
    const span = hi - lo, stp = span > 40 ? 10 : span > 16 ? 5 : span > 6 ? 2 : 1;
    g.font = '600 10px "Barlow Condensed", sans-serif'; g.fillStyle = 'rgba(200,225,232,.7)'; g.textAlign = 'right'; g.textBaseline = 'middle';
    for (let d = Math.ceil(lo / stp) * stp; d <= hi; d += stp) {
      g.strokeStyle = d === 0 ? 'rgba(255,255,255,.45)' : 'rgba(255,255,255,.08)';
      g.beginPath(); g.moveTo(mx, Y(d)); g.lineTo(W - 8, Y(d)); g.stroke();
      g.fillText(`${d} m`, mx - 4, Y(d));
    }
    g.beginPath(); g.moveTo(X(0), H - 18);
    for (const p of I.prof) g.lineTo(X(p.s), Y(p.depth));
    g.lineTo(X(L), H - 18); g.closePath();
    g.fillStyle = 'rgba(214,196,150,.85)'; g.fill();
    g.beginPath(); I.prof.forEach((p, k) => (k ? g.lineTo(X(p.s), Y(p.depth)) : g.moveTo(X(p.s), Y(p.depth))));
    g.strokeStyle = '#ffd34d'; g.lineWidth = 1.5; g.stroke();
    g.textAlign = 'center'; g.textBaseline = 'alphabetic'; g.fillStyle = 'rgba(200,225,232,.75)';
    g.fillText('0', X(0), H - 4); g.fillText(`${(L / 2).toFixed(0)} m`, X(L / 2), H - 4); g.fillText(`${L.toFixed(0)} m`, X(L) - 8, H - 4);
  }

  // ------------------------------------------------------------------ katmanlar & geçmiş
  function renderLayers() {
    const root = ctx.getRoot(), layers = ctx.layers, ref = ctx.refImg.ref;
    const row = (k, l, d, on) => `<button class="ed-lyr${on ? '' : ' off'}" data-layer="${k}" role="menuitemcheckbox" aria-checked="${on}">${ico(on ? ICON.eye : ICON.eyeOff)}<span><b>${l}</b><small>${d}</small></span></button>`;
    $('#edLayers', root).innerHTML = `<div class="ed-msep first">Katmanlar <small>yalnız editörde</small></div>`
      + LAYERS.map(([k, l, d]) => row(k, l, d, layers[k])).join('')
      + (ref.data ? row('ref', 'Referans görüntü', esc(ref.name || 'Uydu / çizim'), ref.on) : '');
  }

  function renderHistory() {
    const root = ctx.getRoot(), undo = ctx.undo, redo = ctx.redo;
    const n = undo.length, items = [];
    for (let k = n + redo.length; k >= 1; k--) {
      const label = k <= n ? undo[k - 1].label : redo[redo.length - (k - n)].label;
      items.push(`<button class="ed-hi${k === n ? ' cur' : ''}${k > n ? ' fut' : ''}" data-hist="${k}"><i></i>${esc(label || 'Düzenleme')}</button>`);
    }
    items.push(`<button class="ed-hi base${n === 0 ? ' cur' : ''}" data-hist="0"><i></i>${undo.length >= 40 ? 'Saklanan en eski hâl' : 'Açılış'}</button>`);
    $('#edHist', root).innerHTML = `<div class="ed-msep first">Geçmiş <small>${n} adım${redo.length ? ` · ${redo.length} ileri` : ''}</small></div><div class="ed-hlist">${items.join('')}</div>`;
  }

  // ------------------------------------------------------------------ komut paleti
  let palItems = [], palSel = 0;
  function commands() {
    const map = ctx.getMap(), layers = ctx.layers;
    const c = [], add = (g, l, run, k = '') => c.push({ g, l, run, k });
    if (map) {
      add('Dosya', 'Kaydet', () => ctx.save(), `${MOD}S`);
      add('Dosya', 'Kopyasını kaydet…', ctx.saveAsDialog);
      if (!map.official && !ctx.engine.staticHosting) add('Dosya', 'Resmî haritalara ekle…', ctx.publishDialog);
      add('Dosya', 'Bilgisayara indir (.json)', ctx.exportMap);
      add('Dosya', 'Haritayı kapat', () => ctx.confirmLeave(ctx.closeMap));
      if (!isMobile) add('Dalış', 'Dalışı dene', () => ctx.doAct('test'));
      add('Brifing', 'Brifing turu (su altı / üstten)', () => ctx.doAct('briefTour'));
      add('Brifing', 'Brifing kartı (PNG / PDF)', () => ctx.doAct('briefCard'));
      for (const t of ALL_TOOLS) add('Araç', t.label, () => ctx.setTool(t.id), t.key);
      for (const [v, l] of [['depth', 'Derinlik'], ['clear', 'Net'], ['natural', 'Doğal']]) add('Görünüm', l, () => { ctx.setView(v); ctx.applyView(); });
      for (const s of CONTOUR_PRESETS) add('Kontur', `Kontur aralığı: ${s} m`, () => { ctx.setView('depth'); ctx.setContourStep(s); ctx.applyView(); });
      add('Kamera', 'Üstten bak', ctx.topView, 'T'); add('Kamera', 'Haritayı ortala', () => ctx.frameCamera(), 'F');
      add('Kamera', 'Uçuş modu', ctx.toggleFly, 'G'); add('Kamera', 'Su altı bakışı', () => (ctx.isDiverPrev() ? ctx.exitDiver() : ctx.enterDiver()), 'H');
      add('Kamera', 'Mini harita aç/kapat', () => ctx.doAct('mini'), 'N');
      add('Görünüm', 'Performans sayacı aç/kapat', () => ctx.toast(ctx.engine.togglePerf() ? 'Performans sayacı açık' : 'Performans sayacı kapalı'));
      add('Düzen', 'Geri al', () => ctx.doUndo(false), `${MOD}Z`); add('Düzen', 'Yinele', () => ctx.doUndo(true), `${MOD}⇧Z`);
      for (const [k, l] of LAYERS) add('Katman', `${l}: ${layers[k] ? 'gizle' : 'göster'}`, () => ctx.toggleLayer(k));
    }
    add('Dosya', 'Yeni harita…', () => ctx.confirmLeave(ctx.newDialog));
    add('Dosya', 'Haritalar…', () => ctx.confirmLeave(ctx.openDialog));
    add('Dosya', 'Bilgisayardan yükle (.json)…', () => $('#edFile', ctx.getRoot()).click());
    if (!map) add('Dalış', 'Simülasyona git', () => ctx.doAct('menu'));
    add('Yardım', 'Klavye kısayolları', shortcutsDialog, '?');
    if (map) add('Yardım', 'Gezinme rehberi', () => ctx.welcome.showOnboarding(true));
    for (const m of ctx.getMapList()) if (m.id !== map?.id) add('Harita', m.name, () => ctx.openById(m.id), m.official ? M.regionLabel(m.region) : 'Çalışmalarım');
    return c;
  }

  async function openPalette() {
    const root = ctx.getRoot();
    ctx.closeMenu();
    const pal = $('#edPal', root), inp = $('#edPalIn', root);
    pal.classList.remove('hidden'); inp.value = ''; renderPalette(); inp.focus();
    try { ctx.setMapList(await ctx.engine.listMaps()); if (!pal.classList.contains('hidden')) renderPalette(); } catch { /* sunucu yok */ }
  }

  function closePalette() { $('#edPal', ctx.getRoot()).classList.add('hidden'); }

  function renderPalette() {
    const root = ctx.getRoot();
    const q = trLow($('#edPalIn', root).value.trim()).split(/\s+/).filter(Boolean);
    palItems = commands().filter((c) => { const t = trLow(`${c.g} ${c.l} ${c.k}`); return q.every((w) => t.includes(w)); }).slice(0, 14);
    palSel = 0; paintPalette();
  }

  function paintPalette() {
    const root = ctx.getRoot();
    $('#edPalList', root).innerHTML = palItems.length
      ? palItems.map((c, i) => `<li class="${i === palSel ? 'on' : ''}" data-pi="${i}" role="option"><em>${esc(c.g)}</em><b>${esc(c.l)}</b>${c.k ? `<kbd>${esc(c.k)}</kbd>` : ''}</li>`).join('')
      : '<li class="none">Sonuç yok</li>';
    $('#edPalList li.on', root)?.scrollIntoView({ block: 'nearest' });
  }

  function runPalette(i) { const c = palItems[i]; if (!c) return; closePalette(); c.run(); }

  function bindPalette() {
    const root = ctx.getRoot(), inp = $('#edPalIn', root), pal = $('#edPal', root);
    inp.addEventListener('input', renderPalette);
    inp.addEventListener('keydown', (e) => {
      e.stopPropagation();
      if (e.key === 'ArrowDown' || e.key === 'ArrowUp') { e.preventDefault(); palSel = clamp(palSel + (e.key === 'ArrowDown' ? 1 : -1), 0, Math.max(0, palItems.length - 1)); paintPalette(); }
      else if (e.key === 'Enter') { e.preventDefault(); runPalette(palSel); }
      else if (e.key === 'Escape' || ((e.ctrlKey || e.metaKey) && e.code === 'KeyK')) { e.preventDefault(); closePalette(); }
    });
    pal.addEventListener('pointerdown', (e) => { if (e.target === pal) closePalette(); });
    $('#edPalList', root).addEventListener('click', (e) => { const li = e.target.closest('[data-pi]'); if (li) runPalette(+li.dataset.pi); });
    $('#edPalList', root).addEventListener('mousemove', (e) => { const li = e.target.closest('[data-pi]'); if (li && +li.dataset.pi !== palSel) { palSel = +li.dataset.pi; paintPalette(); } });
  }

  // ------------------------------------------------------------------ kısayollar
  function shortcutsDialog() {
    const k = (keys) => keys.split(' ').map((x) => `<kbd>${esc(x)}</kbd>`).join('');
    const rows = (list) => `<dl class="ed-keys-l">${list.map(([a, b]) => `<dt>${k(a)}</dt><dd>${b}</dd>`).join('')}</dl>`;
    const tools = TOOLS.map((g) => `<h4>${g.group}</h4>` + rows(g.items.map((t) => [t.key, t.label]))).join('');
    ctx.modal(`<h3>Klavye kısayolları</h3><div class="ed-keys-g">
      <div>${tools}</div>
      <div><h4>Kamera</h4>${rows([['Boşluk (basılı)', 'Geçici El (Gez) aracı'], ['Sol-tık (El aracı)', 'Haritayı kaydır'], ['Sağ-tık', 'Döndür (basılı sürükle)'], ['Orta-tık W A S D', 'Kaydır'], ['Tekerlek', 'Yakınlaş / uzaklaş'], ['T', 'Üstten bak'], ['F', 'Haritayı ortala'], ['G', 'Uçuş modu'], ['H', 'Su altı bakışı'], ['Q E', 'Uçuşta alçal / yüksel'], ['N', 'Mini harita'], ['Tab', 'Görünüm: Derinlik → Doğal → Net']])}
        <h4>Düzenleme</h4>${rows([[`${MOD}Z`, 'Geri al'], [`${MOD}⇧Z`, 'Yinele'], [`${MOD}S`, 'Kaydet'], ['[ ]', 'Fırça boyutu (Shift+tekerlek de olur)'], ['Alt-tık', 'Düzle: hedef derinliği seç · iğne: sil'], ['Enter', 'Çizgiyi / işaretleri uygula'], ['⌫', 'Son noktayı ya da seçimi sil'], ['Esc', 'İptal / seçimi bırak']])}
        <h4>Seçim</h4>${rows([[`${MOD}C ${MOD}V`, 'Kopyala / yapıştır'], [`${MOD}D`, 'Çoğalt'], [`${MOD}A`, 'Hepsini seç'], [', .', 'Döndür (Shift ile 5°)'], ['- =', 'Küçült / büyüt']])}
        <h4>Genel</h4>${rows([[`${MOD}K`, 'Komut paleti'], [`${MOD}O`, 'Haritalar'], ['?', 'Bu pencere'], ['Boşluk / ← →', 'Brifing turunda oynat / durak atla']])}</div>
    </div><div class="ed-actions"><button class="ed-btn" data-close>Kapat</button></div>`, () => {}, 'wide');
  }

  return { renderPanel, renderMeasure, paintMeasure, renderLayers, renderHistory, openPalette, closePalette, renderPalette, bindPalette, shortcutsDialog };
}
