// Su optiği: malzeme yaması (derinliğe bağlı spektral ışık kaybı + kostikler),
// gökyüzü, dalgalı yüzey (Snell penceresi), ve tam ekran post-proses (saçılma, ışık huzmeleri, maske).
import * as THREE from 'three';
import { WAVE_SET, G } from '../config.js';

// Tüm yamalanmış malzemelerin paylaştığı uniform'lar
// Güneş gölgesi yükseklik dokusu (core.js sunShadowHeights): yüklenene kadar 1×1 boş doku, uwShXf.w = 0
const SHADOW_EMPTY = new THREE.DataTexture(new Uint16Array([0]), 1, 1, THREE.RedFormat, THREE.HalfFloatType);
SHADOW_EMPTY.needsUpdate = true;
export const UW = {
  uwK: { value: new THREE.Vector3(0.36, 0.055, 0.024) },
  uwTime: { value: 0 },
  uwCausticStr: { value: 1 },
  uwSunRefr: { value: new THREE.Vector3(0, -1, 0) },
  uwSway: { value: 0 },
  // xy: dünya xz → doku ofseti, z: ölçek, w: 1 = gölge dokusu etkin
  uwShTex: { value: SHADOW_EMPTY },
  uwShXf: { value: new THREE.Vector4(0, 0, 1, 0) },
  // Tekne gölgeleri (dalış teknesi + uzaktaki tekne): x, z, yön (rad), ölçek; ölçek 0 = yok
  uwBoats: { value: [new THREE.Vector4(), new THREE.Vector4()] },
};

/** Tekne gölgesini günceller (world.update her karede çağırır). i: 0 dalış teknesi, 1 uzaktaki tekne */
export function setBoatShadow(i, obj, yaw) {
  const v = UW.uwBoats.value[i];
  if (!obj || !obj.visible) { v.w = 0; return; }
  v.set(obj.position.x, obj.position.z, yaw, obj.scale.x);
}

// Teknenin güneş gölgesi: noktadan güneşe (kırılmış) doğru yüzeye çıkılır, yüzeydeki nokta tekne izdüşümüne
// düşüyorsa güneş ışığı kesilir. Gövde biçimi world.js hullSection ile aynı (kıçta 2,2–2,3 m, başa doğru daralır).
// Yarı gölge derinlikle genişler (ileri saçılma kenarı yumuşatır). Teknenin kendi gövdesini (y > -1 m) karartmaz.
const BOAT_SHADOW_GLSL = /* glsl */`
uniform vec4 uwBoats[2];
float uwBoatLit(vec3 w, vec3 sr) {
  float d = -w.y;
  if (d < 1.0) return 1.0;
  vec2 s = w.xz + sr.xz * (d / min(sr.y, -0.2));
  float pen = 0.3 + 0.07 * d;
  float lit = 1.0;
  for (int i = 0; i < 2; i++) {
    vec4 b = uwBoats[i];
    if (b.w <= 0.0) continue;
    vec2 q = s - b.xy;
    float c = cos(b.z), sn = sin(b.z);
    vec2 l = vec2(q.x * c - q.y * sn, q.x * sn + q.y * c) / b.w;
    float t = clamp((l.x + 7.4) / 15.2, 0.0, 1.0);
    float B = t < 0.5 ? 2.2 + 0.2 * t : 2.3 * sqrt(max(0.0, 1.0 - pow((t - 0.5) / 0.5, 1.8)));
    float sd = max(abs(l.y) - B, max(-7.4 - l.x, l.x - 7.8)) * b.w;
    lit = min(lit, smoothstep(-pen, pen, sd));
  }
  return mix(1.0, lit, smoothstep(1.0, 1.6, d));
}
`;

/**
 * Gölge yükseklik haritasını (core.js sunShadowHeights) GPU'ya yükler ve zemin ışığına, kostiklere ve
 * ışık huzmelerine bağlar. sh = null gölgeyi kapatır (editör: arazi her an değişebilir).
 */
let shadowTex = null;
export function setSunShadow(sh) {
  if (shadowTex) { shadowTex.dispose(); shadowTex = null; }
  if (!sh) { UW.uwShTex.value = SHADOW_EMPTY; UW.uwShXf.value.w = 0; return; }
  const { n, size, h } = sh, half = new Uint16Array(n * n);
  for (let i = 0; i < half.length; i++) half[i] = THREE.DataUtils.toHalfFloat(Math.max(-60000, h[i]));
  shadowTex = new THREE.DataTexture(half, n, n, THREE.RedFormat, THREE.HalfFloatType);
  shadowTex.magFilter = shadowTex.minFilter = THREE.LinearFilter;
  shadowTex.wrapS = shadowTex.wrapT = THREE.ClampToEdgeWrapping;
  shadowTex.generateMipmaps = false;
  shadowTex.needsUpdate = true;
  const cell = size / (n - 1), off = size / 2 + cell / 2;   // ızgara düğümü i, doku hücresi i'nin merkezinde
  UW.uwShTex.value = shadowTex;
  UW.uwShXf.value.set(off, off, 1 / (cell * n), 1);
}

const UW_COMMON = /* glsl */`
uniform vec3 uwK;
uniform float uwTime;
uniform float uwCausticStr;
uniform vec3 uwSunRefr;
uniform sampler2D uwShTex; uniform vec4 uwShXf;
${BOAT_SHADOW_GLSL}
// Arazi + tekne gölgesi: 1 güneş görüyor, 0 adanın/resifin/teknenin gölgesinde (yalnız su altında; yarı gölge ±0,5 m)
float uwSunLit(vec3 w) {
  if (w.y >= 0.0) return 1.0;
  float bl = uwBoatLit(w, uwSunRefr);
  if (uwShXf.w < 0.5) return bl;
  vec2 uv = (w.xz + uwShXf.xy) * uwShXf.z;
  if (uv.x < 0.0 || uv.y < 0.0 || uv.x > 1.0 || uv.y > 1.0) return bl;
  float S = texture2D(uwShTex, uv).r;
  return smoothstep(S - 0.5, S + 0.5, w.y) * bl;
}
float uwHash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
float uwVN(vec2 p) {
  vec2 i = floor(p), f = fract(p);
  vec2 u = f * f * (3.0 - 2.0 * f);
  return mix(mix(uwHash(i), uwHash(i + vec2(1, 0)), u.x), mix(uwHash(i + vec2(0, 1)), uwHash(i + vec2(1, 1)), u.x), u.y);
}
float uwCaus(vec2 p, float t) {
  vec2 i = p;
  float c = 0.0;
  for (int n = 0; n < 4; n++) {
    float tt = t * (1.0 - 3.5 / float(n + 2));
    i = p + vec2(cos(tt - i.x) + sin(tt + i.y), sin(tt - i.y) + cos(tt + i.x));
    c += 1.0 / length(vec2(p.x / (sin(i.x + tt) / 0.006), p.y / (cos(i.y + tt) / 0.006)));
  }
  c /= 4.0;
  c = 1.17 - pow(c, 1.4);
  return pow(abs(c), 8.0);
}
`;

const DIR_LINE = /getDirectionalLightInfo\(\s*directionalLight\s*,\s*directLight\s*\);/;
let patchedBegin = null;
// Fener / nokta ışıkları için sonlu kaynak çekirdeği: 1/(d^decay + UW_LIGHT_CORE).
// Saf 1/d^decay yakında sonsuza gider; feneri 0,5 m'deki balığa tutunca renkler beyaza patlıyordu.
// Çekirdek yakın alanı sınırlar (d→0'da en fazla 1/UW_LIGHT_CORE); şiddet main.js'de buna göre ayarlı.
export const UW_LIGHT_CORE = 2.5;
let patchedPars = null;
function getPatchedPars() {
  if (patchedPars) return patchedPars;
  const src = THREE.ShaderChunk.lights_pars_begin;
  const FALL = 'float distanceFalloff = 1.0 / max( pow( lightDistance, decayExponent ), 0.01 );';
  if (!src.includes(FALL)) console.warn('Işık parçası beklenen biçimde değil; fener yakın alan sınırı devre dışı.');
  patchedPars = src.replace(FALL, `float distanceFalloff = 1.0 / ( pow( lightDistance, decayExponent ) + ${UW_LIGHT_CORE.toFixed(2)} );`);
  return patchedPars;
}

function getPatchedBegin() {
  if (patchedBegin) return patchedBegin;
  const src = THREE.ShaderChunk.lights_fragment_begin;
  if (!DIR_LINE.test(src)) console.warn('Işık parçası beklenen biçimde değil; su altı ışık kaybı devre dışı.');
  patchedBegin = /* glsl */`
  vec3 uwWorld = cameraPosition + transpose(mat3(viewMatrix)) * (-vViewPosition);
  float uwD = max(0.0, -uwWorld.y);
  vec3 uwDown = exp(-uwK * uwD);
  float uwLit = uwSunLit(uwWorld);
  vec2 uwCp = uwWorld.xz + uwSunRefr.xz * (uwD / min(uwSunRefr.y, -0.2));
  float uwCs = uwCausticStr * exp(-uwD * 0.055) * smoothstep(0.0, 0.6, uwD);
  float uwC = uwCs * uwLit > 0.002 ? min(uwCaus(uwCp * 1.1, uwTime * 0.6), 1.6) : 0.0;   // su üstünde, gölgede ve çok derinde hesaplanmaz
  vec3 uwDirect = uwDown * (1.0 - 0.2 * uwCs + uwC * uwCs * 1.5) * uwLit;
  vec3 uwAmb = exp(-uwK * uwD * 0.92);
  ` + src.replace(DIR_LINE, '$&\n\t\tdirectLight.color *= uwDirect;');
  return patchedBegin;
}

/**
 * Bir MeshStandardMaterial'ı su altı aydınlatmasına bağlar.
 * opts.sway: >0 ise yumuşak mercan/yelpaze salınımı (yerel y'ye bağlı)
 * opts.fish: yüzgeç/kuyruk dalgalanması (instanced)
 * opts.fade: [yakın, uzak] m — instanced nesnenin salınımı kameradan uzaklaştıkça söner
 *   (piksel altındaki ince yapraklar kıpırdayıp parıldamaz; görünüm aynı kalır)
 */
export function patchMaterial(mat, opts = {}) {
  const prev = mat.onBeforeCompile;
  const surf = opts.ground || opts.surface || opts.shell;
  mat.onBeforeCompile = (shader, r) => {
    if (prev) prev(shader, r);
    Object.assign(shader.uniforms, UW);
    if (surf) patchSurface(shader, opts);
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', '#include <common>\n' + UW_COMMON + (surf ? SURF_COMMON : ''))
      .replace('#include <lights_pars_begin>', getPatchedPars())
      .replace('#include <lights_fragment_begin>', getPatchedBegin())
      .replace('#include <lights_fragment_end>', '#if defined( RE_IndirectDiffuse )\n irradiance *= uwAmb;\n#endif\n#include <lights_fragment_end>');
    if (opts.detail) {
      shader.fragmentShader = shader.fragmentShader.replace('#include <color_fragment>', `#include <color_fragment>
      {
        vec3 dw = cameraPosition + transpose(mat3(viewMatrix)) * (-vViewPosition);
        vec2 dp = dw.xz + dw.y * 0.37;
        #ifndef FLAT_SHADED
          vec3 dnrm = transpose(mat3(viewMatrix)) * normalize(vNormal);
          dp = mix(vec2(dw.x + dw.z * 0.7, dw.y + dw.z * 0.3), dw.xz, smoothstep(0.35, 0.75, abs(dnrm.y)));
        #endif
        float dn = uwVN(dp * 0.9) * 0.45 + uwVN(dp * 3.7) * 0.3 + uwVN(dp * 11.0 + dw.y) * 0.25;
        diffuseColor.rgb *= 0.68 + 0.64 * dn;
      }`);
    }
    if (opts.sway || opts.fish || opts.ray || opts.moray || opts.fade) {
      shader.vertexShader = shader.vertexShader
        .replace('#include <common>', '#include <common>\nuniform float uwTime;')
        .replace('#include <begin_vertex>', `#include <begin_vertex>
        #ifdef USE_INSTANCING
          vec3 uwIp = instanceMatrix[3].xyz;
        #else
          vec3 uwIp = modelMatrix[3].xyz;
        #endif
        float uwPh = uwIp.x * 0.73 + uwIp.z * 1.31 + uwIp.y * 0.37;
        ${opts.fade ? `
          vec3 uwWp = (modelMatrix * vec4(uwIp, 1.0)).xyz;
          float uwSw = 1.0 - smoothstep(${opts.fade[0].toFixed(1)}, ${opts.fade[1].toFixed(1)}, distance(uwWp, cameraPosition));
        ` : ''}
        ${opts.sway ? `
          ${opts.fade ? 'if (uwSw > 0.0) {' : ''}
          float uwH = max(position.y, 0.0);
          float uwSwK = ${opts.fade ? 'uwSw' : '1.0'} * uwH * uwH;
          transformed.x += sin(uwTime * 0.9 + uwPh) * ${opts.sway.toFixed(3)} * uwSwK;
          transformed.z += cos(uwTime * 0.7 + uwPh * 1.3) * ${(opts.sway * 0.6).toFixed(3)} * uwSwK;
          ${opts.fade ? '}' : ''}
        ` : ''}
        ${opts.fish ? `
          float uwTail = clamp(0.35 - position.z, 0.0, 1.4);
          transformed.x += sin(uwTime * ${opts.fish.toFixed(2)} + uwPh * 5.0 - position.z * 4.5) * 0.105 * uwTail * uwTail;
        ` : ''}
        ${opts.ray ? `
          float uwWing = smoothstep(0.08, 0.44, abs(position.x));
          transformed.y += sin(uwTime * ${opts.ray.toFixed(2)} + uwPh * 4.0 - position.z * 5.5) * 0.095 * uwWing;
        ` : ''}
        ${opts.moray ? `
          float uwBody = clamp(0.45 - position.z, 0.0, 1.1);
          transformed.x += sin(uwTime * ${opts.moray.toFixed(2)} + uwPh * 4.0 - position.z * 6.5) * 0.085 * uwBody;
        ` : ''}`);
    }
  };
  mat.customProgramCacheKey = () => 'uw' + (opts.sway || 0) + '_' + (opts.fish || 0) + '_' + (opts.ray || 0) + '_' + (opts.moray || 0) + '_' + (opts.fade || '') + (opts.detail ? 'd' : '')
    + (opts.ground ? 'G' : '') + (opts.surface ? 'S' : '') + (opts.shell ? 'H' : '');
  return mat;
}

// ----------------------------------------------------------------------------
// Prosedürel yüzeyler: üç yönlü (triplanar) albedo + normal haritası
const SURF_COMMON = /* glsl */`
varying vec3 vGW;
varying vec3 vGN;
// Üç yönlü örnekleme: ağırlığı sıfır olan izdüşüm okunmaz (düz zeminde 3 doku okuması yerine 1).
// sfBlend küçük ağırlıkları (<%2) sıfırlayıp yeniden normalize eder; geçiş sürekli kalır.
vec4 sfTri(sampler2D t, vec3 p, vec3 w) {
  vec4 c = vec4(0.0);
  if (w.x > 0.0) c += texture2D(t, p.zy) * w.x;
  if (w.y > 0.0) c += texture2D(t, p.xz) * w.y;
  if (w.z > 0.0) c += texture2D(t, p.xy) * w.z;
  return c;
}
vec3 sfTriN(sampler2D t, vec3 p, vec3 n, vec3 w, float k) {
  vec3 r = vec3(0.0);
  if (w.x > 0.0) { vec3 tx = texture2D(t, p.zy).xyz * 2.0 - 1.0; tx.xy *= k; tx = vec3(tx.xy + n.zy, abs(tx.z) * n.x); r += tx.zyx * w.x; }
  if (w.y > 0.0) { vec3 ty = texture2D(t, p.xz).xyz * 2.0 - 1.0; ty.xy *= k; ty = vec3(ty.xy + n.xz, abs(ty.z) * n.y); r += ty.xzy * w.y; }
  if (w.z > 0.0) { vec3 tz = texture2D(t, p.xy).xyz * 2.0 - 1.0; tz.xy *= k; tz = vec3(tz.xy + n.xy, abs(tz.z) * n.z); r += tz.xyz * w.z; }
  return normalize(r);
}
vec3 sfBlend(vec3 n, float p) {
  vec3 b = pow(abs(n), vec3(p)); b /= dot(b, vec3(1.0));
  b = max(b - 0.02, 0.0);
  return b / dot(b, vec3(1.0));
}
`;
const SURF_VERTEX = /* glsl */`
  {
    vec4 gw4 = vec4(transformed, 1.0); vec3 gn3 = objectNormal;
    #ifdef USE_INSTANCING
      gw4 = instanceMatrix * gw4; gn3 = mat3(instanceMatrix) * gn3;
    #endif
    vGW = (modelMatrix * gw4).xyz; vGN = normalize(mat3(modelMatrix) * gn3);
  }
`;

// Zemin: kum ve kaya dokuları; geçiş kaya ağırlığı + doku yüksekliğine göre (kaya tümsekleri kumdan çıkar)
const GROUND_COLOR = /* glsl */`
  vec3 gN0 = normalize(vGN);
  vec3 gBw = sfBlend(gN0, 6.0);
  vec3 gPS = vGW * sfSandS, gPR = vGW * sfRockS;
  float gMac = uwVN(vGW.xz * 0.045) * 0.65 + uwVN(vGW.xz * 0.13 + 7.0) * 0.35;
  vec2 gRot = mat2(0.5, -0.866, 0.866, 0.5) * (vGW.xz * sfSandS * 0.71) + 0.37;
  float gSw = smoothstep(0.4, 0.6, gMac);
  vec4 gSA = vec4(0.0);
  if (vGRock < 0.73) {
    if (gBw.x > 0.0) gSA += texture2D(sfSandA, gPS.zy) * gBw.x;
    if (gBw.y > 0.0) {
      vec4 gSy0 = gSw < 1.0 ? texture2D(sfSandA, gPS.xz) : vec4(0.0);
      vec4 gSy1 = gSw > 0.0 ? texture2D(sfSandA, gRot) : vec4(0.0);
      gSA += mix(gSy0, gSy1, gSw) * gBw.y;
    }
    if (gBw.z > 0.0) gSA += texture2D(sfSandA, gPS.xy) * gBw.z;
  }
  // Ağırlık karışımında kaya, vGRock < 0,21'de hiç kazanamaz; kum da vGRock > 0,73'te (doku alfası en fazla 1).
  // Kazanamayan tarafın dokuları okunmaz: saf kum ya da saf kaya zeminde 6 doku okuması daha az.
  vec4 gRA = vGRock > 0.21 ? mix(sfTri(sfRockA, gPR, gBw), sfTri(sfRockA, gPR * 0.43 + 0.21, gBw), 0.35) : vec4(0.0);
  float gA1 = vGRock * 1.7 + gRA.a * 0.75, gA2 = (1.0 - vGRock) * 1.7 + gSA.a * 0.55;
  float gMa = max(gA1, gA2) - 0.22;
  float gB1 = max(gA1 - gMa, 0.0), gB2 = max(gA2 - gMa, 0.0);
  float gRockW = gB1 / (gB1 + gB2 + 1e-4);
  vec3 gAlb = mix(gSA.rgb, gRA.rgb, gRockW) * 1.6;
  diffuseColor.rgb *= mix(vColor, vGCol2, gRockW) * gAlb * (0.9 + 0.2 * gMac);
`;
const GROUND_NORMAL = /* glsl */`
  {
    vec3 gSy = gN0;
    if (gBw.y > 0.0 && gRockW < 1.0) {
      vec3 gNS = gSw < 1.0 ? texture2D(sfSandN, gPS.xz).xyz * 2.0 - 1.0 : vec3(0.0, 0.0, 1.0);
      vec3 gNS2 = gSw > 0.0 ? texture2D(sfSandN, gRot).xyz * 2.0 - 1.0 : vec3(0.0, 0.0, 1.0);
      gNS2.xy = mat2(0.5, 0.866, -0.866, 0.5) * gNS2.xy;
      gNS = mix(gNS, gNS2, gSw);
      gSy = normalize(vec3(gNS.x * 1.1 + gN0.x, abs(gNS.z) * gN0.y, gNS.y * 1.1 + gN0.z));
    }
    vec3 gNR = gRockW > 0.0 ? sfTriN(sfRockN, gPR, gN0, gBw, 1.5) : gN0;
    vec3 gNW = normalize(mix(mix(gN0, gSy, gBw.y), gNR, gRockW));
    normal = normalize((viewMatrix * vec4(gNW, 0.0)).xyz);
  }
`;
// Nesne yüzeyi: tek doku; isteğe bağlı üstte alg/kireçli kırmızı yosun örtüsü
const OBJ_COLOR = /* glsl */`
  vec3 oN0 = normalize(vGN) * (gl_FrontFacing ? 1.0 : -1.0);
  vec3 oBw = sfBlend(oN0, 4.0);
  vec3 oP = vGW * sfS;
  vec4 oA = sfTri(sfA, oP, oBw);
  diffuseColor.rgb *= mix(vec3(1.0), oA.rgb * 1.6, sfAmt);
  if (sfCover > 0.0) {
    float oUp = smoothstep(0.2, 0.8, oN0.y);
    float oCn = uwVN(vGW.xz * 1.3 + vGW.y) * 0.6 + uwVN(vGW.xz * 4.1 + 3.0) * 0.4;
    float oCov = oUp * smoothstep(0.5, 0.7, oCn + (oA.a - 0.5) * 0.5) * sfCover;
    vec3 oCc = mix(vec3(0.2, 0.25, 0.11), vec3(0.42, 0.28, 0.29), smoothstep(0.45, 0.75, uwVN(vGW.xz * 0.6 + 11.0)));
    diffuseColor.rgb = mix(diffuseColor.rgb, oCc * (0.7 + 0.5 * oA.r), oCov * 0.7);
  }
`;
const OBJ_NORMAL = /* glsl */`
  normal = normalize((viewMatrix * vec4(sfTriN(sfN, oP, oN0, oBw, sfK), 0.0)).xyz);
`;

// Posidonia halısı: zemin kopyası katmanlar (shell); her katmanda yaprak kesitleri, uçlar akıntıyla eğilir
const SHELL_VERTEX = /* glsl */`
  vec3 shBase = (modelMatrix * vec4(transformed, 1.0)).xyz;
  vShB = shBase.xz;
  float shK = shH * (0.4 + 0.6 * shGr);
  transformed += objectNormal * shK * shLayer;
  // Uzakta salınım söner: kıpırdayan katman zeminle derinlik çakışması yapıp titrer
  float shMove = 1.0 - smoothstep(25.0, 60.0, distance(shBase, cameraPosition));
  float shS = sin(uwTime * 0.8 + shBase.x * 0.31 + shBase.z * 0.17) * shMove, shC = cos(uwTime * 0.6 + shBase.z * 0.27 - shBase.x * 0.11) * shMove;
  transformed.xz += vec2(0.3 + 0.12 * shS, 0.12 + 0.1 * shC) * shLayer * shLayer * shK;
  vShL = shLayer; vShG = shGr;
`;
const SHELL_MASK = /* glsl */`
  vec2 shQ = vShB * shDens;
  vec2 shId = floor(shQ), shF = fract(shQ);
  float shPx = max(length(dFdx(shQ)), length(dFdy(shQ)));
  float shTone = 0.6, shVar = 0.5;
  if (shPx < 0.45) {
    float shHit = 0.0;
    for (int k = 0; k < 2; k++) {
      vec2 o = vec2(float(k) * 13.1, float(k) * 7.7);
      float h1 = uwHash(shId + o), h2 = uwHash(shId + o + 3.3), h3 = uwHash(shId + o + 9.1), h4 = uwHash(shId + o + 5.7), h5 = uwHash(shId + o + 1.9);
      if (h5 > vShG * 1.25 - 0.03) continue;
      float L = vShL / (0.45 + 0.55 * h4);
      if (L > 1.0) continue;
      vec2 d = shF - vec2(0.2 + 0.6 * h1, 0.2 + 0.6 * h2);
      float an = h3 * 6.2832; vec2 dv = vec2(cos(an), sin(an));
      float al = dot(d, dv), ac = dot(d, vec2(-dv.y, dv.x)), wd = mix(0.12, 0.05, L);
      if (al * al / 0.1 + ac * ac / (wd * wd) < 1.0) { shHit = 1.0; shTone = L; shVar = h1; }
    }
    if (shHit < 0.5) discard;
  } else {
    // Uzak görünüm eskisiyle aynı: piksel boyu benekler, aralarından zemin görünür. Tek fark: benek deseni ekrana değil
    // haritaya sabit (kamera kayınca desen kaymaz). Benek boyu piksel boyunu izler; iki ölçek arasında benek başına geçilir.
    if (vShL > 0.07) discard;
    float shLv = log2(max(shPx / shDens, 1e-5) / 0.01);
    float shL0 = floor(shLv);
    vec2 shI0 = floor(vShB / (0.01 * exp2(shL0))), shI1 = floor(vShB / (0.02 * exp2(shL0)));
    bool shUp = uwHash(shI0 * 0.37 + 11.0 + shL0) < shLv - shL0;
    float shH = shUp ? uwHash(shI1 + (shL0 + 1.0) * 17.3) : uwHash(shI0 + shL0 * 17.3);
    // Çayır zeminin üstünde bir örtü: beneklerin bir kısmı boş kalır, aralarından alttaki kum/kaya görünür
    if (shH > vShG * 0.6) discard;
  }
`;
const SHELL_COLOR = /* glsl */`
  vec3 shCol = mix(vec3(0.06, 0.11, 0.04), vec3(0.17, 0.28, 0.1), smoothstep(0.0, 0.55, shTone));
  shCol = mix(shCol, vec3(0.38, 0.36, 0.18), smoothstep(0.72, 1.0, shTone) * 0.8);
  diffuseColor.rgb = shCol * (0.5 + 0.5 * sqrt(vShL)) * (0.8 + 0.4 * shVar);
`;

function patchSurface(shader, opts) {
  const V = shader.vertexShader, F = shader.fragmentShader;
  let vDecl = 'varying vec3 vGW;\nvarying vec3 vGN;\n', vBegin = '', fDecl = '', fColor = '', fNormal = '', fStart = '';
  if (opts.ground) {
    const s = opts.ground;
    Object.assign(shader.uniforms, { sfSandA: { value: s.sand.a }, sfSandN: { value: s.sand.n }, sfRockA: { value: s.rock.a }, sfRockN: { value: s.rock.n }, sfSandS: { value: s.sandScale }, sfRockS: { value: s.rockScale } });
    vDecl += 'attribute float gRock;\nattribute vec3 gCol2;\nvarying float vGRock;\nvarying vec3 vGCol2;\n';
    vBegin = 'vGRock = gRock; vGCol2 = gCol2;';
    fDecl = 'uniform sampler2D sfSandA, sfSandN, sfRockA, sfRockN;\nuniform float sfSandS, sfRockS;\nvarying float vGRock;\nvarying vec3 vGCol2;\n';
    fColor = GROUND_COLOR; fNormal = GROUND_NORMAL;
  } else if (opts.surface) {
    const s = opts.surface;
    Object.assign(shader.uniforms, { sfA: { value: s.tex.a }, sfN: { value: s.tex.n }, sfS: { value: s.scale }, sfK: { value: s.normal ?? 1 }, sfAmt: { value: s.amount ?? 1 }, sfCover: { value: s.cover ?? 0 } });
    fDecl = 'uniform sampler2D sfA, sfN;\nuniform float sfS, sfK, sfAmt, sfCover;\n';
    fColor = OBJ_COLOR; fNormal = OBJ_NORMAL;
  } else if (opts.shell) {
    const s = opts.shell;
    Object.assign(shader.uniforms, { shH: { value: s.height }, shDens: { value: s.density } });
    vDecl += 'attribute float shGr;\nattribute float shLayer;\nuniform float shH;\nuniform float uwTime;\nvarying float vShL;\nvarying float vShG;\nvarying vec2 vShB;\n';
    vBegin = SHELL_VERTEX;
    fDecl = 'uniform float shDens;\nvarying float vShL;\nvarying float vShG;\nvarying vec2 vShB;\n';
    fStart = SHELL_MASK; fColor = SHELL_COLOR;
  }
  shader.vertexShader = V
    .replace('#include <common>', '#include <common>\n' + vDecl)
    .replace('#include <begin_vertex>', '#include <begin_vertex>\n' + vBegin)
    .replace('#include <project_vertex>', SURF_VERTEX + '\n#include <project_vertex>');
  shader.fragmentShader = F
    .replace('#include <common>', '#include <common>\n' + fDecl)
    .replace('#include <clipping_planes_fragment>', '#include <clipping_planes_fragment>\n' + fStart)
    // zemin rengini kendisi kurar (iki köşe rengi arasında); diğerleri köşe/örnek rengini korur
    .replace('#include <color_fragment>', (opts.ground ? '' : '#include <color_fragment>\n') + fColor)
    .replace('#include <normal_fragment_maps>', '#include <normal_fragment_maps>\n' + fNormal);
}

// ----------------------------------------------------------------------------
// Gökyüzü
export const SKY_GLSL = /* glsl */`
uniform vec3 uSunDir;
uniform float uNight;
float skHash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
float skNoise(vec2 p) {
  vec2 i = floor(p), f = fract(p);
  vec2 u = f * f * (3.0 - 2.0 * f);
  return mix(mix(skHash(i), skHash(i + vec2(1, 0)), u.x), mix(skHash(i + vec2(0, 1)), skHash(i + vec2(1, 1)), u.x), u.y);
}
vec3 skyColor(vec3 d) {
  float y = max(d.y, 0.0);
  vec3 zen = vec3(0.11, 0.28, 0.66);
  vec3 hor = vec3(0.62, 0.76, 0.90);
  vec3 c = mix(hor, zen, pow(y, 0.5));
  float s = max(dot(d, uSunDir), 0.0);
  c += vec3(1.0, 0.86, 0.62) * (pow(s, 6.0) * 0.18 + pow(s, 60.0) * 0.5);
  if (d.y > 0.0) {
    vec2 uv = d.xz / (d.y + 0.12) * 1.6;
    float n = skNoise(uv) * 0.5 + skNoise(uv * 2.1 + 3.0) * 0.3 + skNoise(uv * 4.3) * 0.2;
    float cl = smoothstep(0.55, 0.85, n) * smoothstep(0.0, 0.25, d.y);
    c = mix(c, vec3(0.95, 0.96, 1.0) * (0.85 + 0.4 * s), cl * 0.8);
  }
  c += vec3(1.0, 0.95, 0.85) * smoothstep(0.99955, 0.9998, s) * 30.0;
  vec3 day = c * 1.5;
  if (uNight <= 0.001) return day;

  vec3 nHor = vec3(0.016, 0.03, 0.06);
  vec3 nZen = vec3(0.004, 0.009, 0.024);
  vec3 nc = mix(nHor, nZen, pow(y, 0.55));
  nc += vec3(0.5, 0.65, 0.9) * (pow(s, 14.0) * 0.12 + pow(s, 140.0) * 0.45);
  nc += vec3(0.9, 0.95, 1.0) * smoothstep(0.99945, 0.99975, s) * 4.2;
  if (d.y > 0.03) {
    vec2 suv = vec2(atan(d.x, d.z) * 58.0, asin(clamp(d.y, 0.0, 1.0)) * 58.0);
    vec2 sid = floor(suv), sf = fract(suv) - 0.5;
    float sh = skHash(sid);
    if (sh > 0.986) {
      vec2 jitter = vec2(skHash(sid + 13.7), skHash(sid + 29.1)) - 0.5;
      float st = smoothstep(0.22, 0.02, length(sf - jitter * 0.55)) * smoothstep(0.03, 0.22, d.y);
      float bright = 0.45 + 0.95 * fract(sh * 97.3);
      nc += mix(vec3(0.75, 0.86, 1.0), vec3(1.0, 0.94, 0.82), fract(sh * 31.1)) * st * bright;
    }
  }
  return mix(day, nc, uNight);
}
`;

export function createSky(sunDir) {
  const mat = new THREE.ShaderMaterial({
    uniforms: { uSunDir: { value: sunDir }, uNight: { value: 0 } },
    vertexShader: `varying vec3 vDir; void main(){ vDir = normalize(position); vec4 p = projectionMatrix * modelViewMatrix * vec4(position,1.0); gl_Position = p.xyww; }`,
    fragmentShader: SKY_GLSL + `varying vec3 vDir; void main(){ gl_FragColor = vec4(skyColor(normalize(vDir)), 1.0); }`,
    side: THREE.BackSide, depthWrite: false,
  });
  const m = new THREE.Mesh(new THREE.SphereGeometry(2000, 32, 16), mat);
  m.frustumCulled = false;
  m.renderOrder = -10;
  return m;
}

// ----------------------------------------------------------------------------
// Su yüzeyi
export function createSurface(sunDir, waveScale, seg = 260) {
  const waves = WAVE_SET.map(([a, l, dx, dz, ph]) => {
    const k = (2 * Math.PI) / l;
    return { a: new THREE.Vector4(a * waveScale, k, dx, dz), b: new THREE.Vector2(Math.sqrt(G * k), ph) };
  });
  const uniforms = {
    uTime: { value: 0 },
    uSunDir: { value: sunDir },
    uNight: { value: 0 },
    uUnder: { value: 0 },
    uDeep: { value: new THREE.Color(0.02, 0.12, 0.2) },
    uUpColor: { value: new THREE.Color(0.05, 0.2, 0.3) },
    uWa: { value: waves.map((w) => w.a) },
    uWb: { value: waves.map((w) => w.b) },
  };
  const mat = new THREE.ShaderMaterial({
    uniforms,
    side: THREE.DoubleSide,
    vertexShader: /* glsl */`
      uniform float uTime; uniform vec4 uWa[4]; uniform vec2 uWb[4];
      varying vec3 vWorld; varying vec3 vN;
      void main(){
        vec4 wp = modelMatrix * vec4(position, 1.0);
        float wFade = 1.0 - smoothstep(260.0, 900.0, length(wp.xz - cameraPosition.xz));
        float h = 0.0, dx = 0.0, dz = 0.0;
        for (int i = 0; i < 4; i++) {
          vec4 w = uWa[i];
          float ph = w.y * (w.z * wp.x + w.w * wp.z) - uWb[i].x * uTime + uWb[i].y;
          h += w.x * sin(ph);
          float c = w.x * w.y * cos(ph);
          dx += c * w.z; dz += c * w.w;
        }
        wp.y += h * wFade;
        vN = normalize(vec3(-dx * wFade, 1.0, -dz * wFade));
        vWorld = wp.xyz;
        gl_Position = projectionMatrix * viewMatrix * wp;
      }`,
    fragmentShader: SKY_GLSL + /* glsl */`
      uniform float uTime; uniform float uUnder; uniform vec3 uDeep; uniform vec3 uUpColor;
      varying vec3 vWorld; varying vec3 vN;
      vec2 ripple(vec2 p) {
        float t = uTime;
        vec2 g = vec2(0.0);
        g += vec2(cos(p.x * 2.3 + t * 1.9 + sin(p.y * 1.7)), cos(p.y * 2.1 - t * 1.6)) * 0.05;
        g += vec2(cos(p.x * 5.1 - p.y * 3.3 + t * 3.1), cos(p.y * 4.7 + p.x * 2.9 - t * 2.7)) * 0.03;
        g += vec2(cos(p.x * 11.0 + p.y * 7.0 + t * 4.3), cos(p.y * 12.0 - p.x * 6.0 + t * 3.9)) * 0.015;
        return g;
      }
      void main(){
        float dist = length(cameraPosition - vWorld);
        vec2 rp = ripple(vWorld.xz) * exp(-dist * 0.02);
        vec3 N = normalize(vN + vec3(rp.x, 0.0, rp.y));
        vec3 V = normalize(cameraPosition - vWorld);
        vec3 col;
        if (gl_FrontFacing) {
          float cosi = clamp(dot(N, V), 0.0, 1.0);
          float F = 0.02 + 0.98 * pow(1.0 - cosi, 5.0);
          vec3 R = reflect(-V, N); R.y = abs(R.y);
          vec3 refl = skyColor(R);
          vec3 body = uUpColor * (0.6 + 0.4 * cosi);
          float spec = pow(max(dot(R, uSunDir), 0.0), 900.0) * mix(80.0, 6.0, uNight) + pow(max(dot(R, uSunDir), 0.0), 120.0) * mix(1.5, 0.28, uNight);
          vec3 specCol = mix(vec3(1.0, 0.95, 0.85), vec3(0.7, 0.82, 1.0), uNight);
          col = mix(body, refl, F) + specCol * spec;
        } else {
          vec3 D = -V;                    // kameradan yukarı
          vec3 T = refract(D, -N, 1.333); // havaya kırılma
          if (dot(T, T) < 0.001) {
            col = uDeep;                  // tam iç yansıma: aşağıdaki suyu yansıtır
          } else {
            float cosi = dot(D, N);
            float edge = smoothstep(0.655, 0.72, cosi);
            vec3 sky = skyColor(normalize(T));
            float sun = pow(max(dot(normalize(T), uSunDir), 0.0), 200.0) * mix(40.0, 3.0, uNight);
            col = mix(uDeep * 1.4, sky * 1.2 + sun, edge);
            col += vec3(0.5, 0.8, 1.0) * (1.0 - smoothstep(0.0, 0.05, abs(cosi - 0.67))) * mix(0.5, 0.06, uNight);
          }
        }
        gl_FragColor = vec4(col, 1.0);
      }`,
  });
  // Kademeli su yüzeyi: merkezde (±140 m) sık dalga ızgarası, dışta ufka (±2400 m) kadar kesintisiz deniz.
  // Mobilde daha seyrek ızgara (seg 160): iç bölge payı büyür, hücre ~2,2 m kalır (en kısa geometrik dalga 7,5 m).
  const SEG = seg, IN = seg >= 260 ? 0.65 : 0.8;
  const geo = new THREE.PlaneGeometry(2, 2, SEG, SEG);
  geo.rotateX(-Math.PI / 2);
  const pos = geo.attributes.position;
  const mapCoord = (t) => {
    const s = Math.sign(t), a = Math.abs(t);
    if (a <= IN) return s * (a / IN) * 140;
    const u = (a - IN) / (1 - IN);
    return s * (140 + 220 * u + 2040 * u * u * u);
  };
  for (let i = 0; i < pos.count; i++) {
    pos.setX(i, mapCoord(pos.getX(i)));
    pos.setZ(i, mapCoord(pos.getZ(i)));
  }
  pos.needsUpdate = true;
  geo.computeBoundingSphere();
  const mesh = new THREE.Mesh(geo, mat);
  mesh.frustumCulled = false;
  mesh.userData.follow = (cam, focus = null) => {
    const p = focus || cam.position;
    mesh.position.x = Math.round(p.x / 1.5) * 1.5;
    mesh.position.z = Math.round(p.z / 1.5) * 1.5;
  };
  return { mesh, uniforms };
}

// ----------------------------------------------------------------------------
// Post-proses
// 256² döşenen kafes gürültüsü (her texel bağımsız rastgele değer; tekrar ~800 m'de)
let NOISE_TEX = null;
function noiseTexture() {
  if (NOISE_TEX) return NOISE_TEX;
  const n = 256, d = new Uint8Array(n * n * 4);
  let h = 0x9e3779b9;
  for (let i = 0; i < n * n; i++) {
    h = Math.imul(h ^ (h >>> 16), 0x85ebca6b); h = Math.imul(h ^ (h >>> 13), 0xc2b2ae35); h ^= h >>> 16; h = (h + 0x6d2b79f5) | 0;
    d[i * 4] = d[i * 4 + 1] = d[i * 4 + 2] = (h >>> 24); d[i * 4 + 3] = 255;
  }
  const t = new THREE.DataTexture(d, n, n, THREE.RGBAFormat);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.magFilter = t.minFilter = THREE.LinearFilter;
  t.generateMipmaps = false;
  t.needsUpdate = true;
  return (NOISE_TEX = t);
}

export class PostFX {
  constructor(renderer) {
    this.renderer = renderer;
    const size = renderer.getDrawingBufferSize(new THREE.Vector2());
    this.rt = new THREE.WebGLRenderTarget(size.x, size.y, {
      type: THREE.HalfFloatType,
      depthTexture: new THREE.DepthTexture(size.x, size.y, THREE.UnsignedIntType),
    });
    this.uniforms = {
      tColor: { value: this.rt.texture },
      tDepth: { value: this.rt.depthTexture },
      tNoise: { value: noiseTexture() },
      uProjInv: { value: new THREE.Matrix4() },
      uViewInv: { value: new THREE.Matrix4() },
      uCamPos: { value: new THREE.Vector3() },
      uUnder: { value: 0 },
      uK: { value: new THREE.Vector3(0.36, 0.055, 0.024) },
      uShaftSteps: { value: 14 },
      uB: { value: 0.05 },
      // Görüş saçılması (core.js waterOptics): x = s, y = 1/V → kontrast exp(−k·r − s·(r/V)²)
      uScat: { value: new THREE.Vector2(3.4, 1 / 15) },
      // Işık huzmeleri: yarım çözünürlükte ayrı geçişte hesaplanır (rgb huzme ışığı, a güneş gören pay)
      tShaft: { value: null },
      uShaftTexel: { value: new THREE.Vector2(1 / 512, 1 / 512) },
      uFastPost: { value: 0 },
      uwShTex: UW.uwShTex,
      uwShXf: UW.uwShXf,
      uwBoats: UW.uwBoats,
      uSunRefr: { value: new THREE.Vector3(0, -1, 0) },
      uSunE: { value: new THREE.Vector3(1, 1, 1) },
      uTime: { value: 0 },
      uExposure: { value: 1 },
      uShafts: { value: 1 },
      uTorch: { value: 0 },
      uPain: { value: 0 },
      uNarc: { value: 0 },
      uVertigo: { value: 0 },
      uRes: { value: new THREE.Vector2(size.x, size.y) },
      uMask: { value: 1 },
      uDark: { value: 0 },
      uSplash: { value: 0 },
      uHaze: { value: new THREE.Color(0.62, 0.76, 0.9) },
      uHazeStr: { value: 1 },
      uWB: { value: new THREE.Vector3(1, 1, 1) },
      // Maske
      uFog: { value: 0 },
      uWet: { value: 0 },
      // Lens: Bodycam tarzı balık gözü (0 = düz) ve dikey yarı-FOV tanjantı
      uFish: { value: 0.75 },
      uTanHalf: { value: 0.7 },
      // Su çizgisi (dalga seti yüzeyle aynı)
      uSurfMode: { value: 0 },
      uWaveT: { value: 0 },
      uWa: { value: [0, 1, 2, 3].map(() => new THREE.Vector4()) },
      uWb: { value: [0, 1, 2, 3].map(() => new THREE.Vector2()) },
    };
    const VERT = `varying vec2 vUv; void main(){ vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }`;
    this.material = new THREE.ShaderMaterial({
      uniforms: this.uniforms,
      depthTest: false, depthWrite: false,
      vertexShader: VERT,
      fragmentShader: POST_FRAG,
    });
    this.scene = new THREE.Scene();
    this.cam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
    const q = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), this.material);
    q.frustumCulled = false;
    this.scene.add(q);
    // Işık huzmesi geçişi: ekranın yarı çözünürlüğünde (derinlikte lineer HDR değerler çok küçük olduğundan
    // RGBA8 kuantalama basamakları yaratır; HalfFloatType şarttır), ana geçişte yumuşatılarak eklenir.
    // Dörtte bir piksel sayısıyla daha sık adım atılır; adım deseni ekrana sabit (karede değişmez) olduğundan
    // kafa dönerken huzmeler titremez.
    this.shaftRT = new THREE.WebGLRenderTarget(Math.max(1, size.x >> 1), Math.max(1, size.y >> 1), {
      type: THREE.HalfFloatType, depthBuffer: false,
      magFilter: THREE.LinearFilter, minFilter: THREE.LinearFilter,
    });
    this.uniforms.tShaft.value = this.shaftRT.texture;
    this.uniforms.uShaftTexel.value.set(1 / this.shaftRT.width, 1 / this.shaftRT.height);
    this.shaftMat = new THREE.ShaderMaterial({
      uniforms: this.uniforms,
      depthTest: false, depthWrite: false,
      vertexShader: VERT,
      fragmentShader: SHAFT_FRAG,
    });
    this.shaftScene = new THREE.Scene();
    const sq = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), this.shaftMat);
    sq.frustumCulled = false;
    this.shaftScene.add(sq);
  }

  setWaves(scale) {
    WAVE_SET.forEach(([a, l, dx, dz, ph], i) => {
      const k = (2 * Math.PI) / l;
      this.uniforms.uWa.value[i].set(a * scale, k, dx, dz);
      this.uniforms.uWb.value[i].set(Math.sqrt(G * k), ph);
    });
  }

  setSize(w, h) {
    this.rt.setSize(w, h);
    this.shaftRT.setSize(Math.max(1, w >> 1), Math.max(1, h >> 1));
    this.uniforms.uShaftTexel.value.set(1 / this.shaftRT.width, 1 / this.shaftRT.height);
    this.uniforms.uRes.value.set(w, h);
  }

  render(scene, camera) {
    const u = this.uniforms;
    u.uProjInv.value.copy(camera.projectionMatrixInverse);
    u.uViewInv.value.copy(camera.matrixWorld);
    u.uCamPos.value.copy(camera.position);
    u.uTanHalf.value = Math.tan((camera.fov * Math.PI) / 360);
    this.renderer.setRenderTarget(this.rt);
    this.renderer.render(scene, camera);
    if (u.uShafts.value > 0 && (u.uUnder.value > 0.5 || u.uSurfMode.value > 0.5)) {
      this.renderer.setRenderTarget(this.shaftRT);
      this.renderer.render(this.shaftScene, this.cam);
    }
    this.renderer.setRenderTarget(null);
    this.renderer.render(this.scene, this.cam);
  }
}

const POST_FRAG = /* glsl */`
precision highp float;
uniform sampler2D tColor; uniform highp sampler2D tDepth;
uniform mat4 uProjInv; uniform mat4 uViewInv;
uniform vec3 uCamPos; uniform float uUnder;
uniform vec3 uK; uniform float uB; uniform vec3 uSunRefr; uniform vec3 uSunE;
uniform float uTime; uniform float uExposure; uniform float uShafts; uniform float uTorch;
uniform float uPain; uniform float uNarc; uniform float uVertigo; uniform vec2 uRes;
uniform float uMask; uniform float uDark; uniform float uSplash; uniform vec3 uHaze; uniform float uHazeStr; uniform vec3 uWB;
uniform float uFog; uniform float uWet; uniform float uFish; uniform float uTanHalf;
uniform float uSurfMode; uniform float uWaveT; uniform vec4 uWa[4]; uniform vec2 uWb[4];
uniform vec2 uScat; uniform sampler2D tShaft; uniform vec2 uShaftTexel; uniform float uFastPost;
varying vec2 vUv;

float hash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
// Piksel koordinatı için sinüssüz hash: sin() büyük argümanda (ekran koordinatları) hassasiyet kaybedip
// gren/dither'da dikey çizgiler oluşturuyordu (aydınlık kayalarda belirgin).
float phash(vec2 p) { vec3 p3 = fract(vec3(p.xyx) * 0.1031); p3 += dot(p3, p3.yzx + 33.33); return fract((p3.x + p3.y) * p3.z); }
float vnoise(vec2 p) {
  vec2 i = floor(p), f = fract(p);
  vec2 u = f * f * (3.0 - 2.0 * f);
  return mix(mix(hash(i), hash(i + vec2(1, 0)), u.x), mix(hash(i + vec2(0, 1)), hash(i + vec2(1, 1)), u.x), u.y);
}

vec3 aces(vec3 x) {
  const float a = 2.51, b = 0.03, c = 2.43, d = 0.59, e = 0.14;
  return clamp((x * (a * x + b)) / (x * (c * x + d) + e), 0.0, 1.0);
}
vec3 toSRGB(vec3 c) {
  return mix(c * 12.92, 1.055 * pow(c, vec3(1.0 / 2.4)) - 0.055, step(0.0031308, c));
}

// lit: bakış ışını boyunca suyun güneş gören payı (arazi gölgesinde güneşe doğru parlama söner)
vec3 inscatter(float d, vec3 dir, float lit) {
  vec3 ext = uK + uB;
  vec3 alb = uB / ext;
  vec3 E = uSunE * exp(-uK * max(d, 0.0));
  float mu = max(dot(dir, -uSunRefr), 0.0);
  float phase = 0.45 + (1.3 * pow(mu, 4.0) + 0.9 * pow(mu, 24.0)) * mix(0.25, 1.0, lit);
  float up = 0.55 + 0.45 * dir.y;
  return 2.2 * alb * E * phase * up;   // 2.2: sığda parlak, derinde koyu su rengi (derinlik hissinin ana ipucu)
}

float waveH(vec2 p) {
  float h = 0.0;
  for (int i = 0; i < 4; i++) {
    vec4 w = uWa[i];
    h += w.x * sin(w.y * (w.z * p.x + w.w * p.y) - uWb[i].x * uWaveT + uWb[i].y);
  }
  return h;
}

// Camdaki damlalar: (kırılma ofseti xy, maske z)
vec3 dropLayer(vec2 uv, float aspect, float scale, float seed) {
  vec2 p = uv * vec2(aspect, 1.0) * scale;
  float colId = floor(p.x);
  float sp = hash(vec2(colId, seed));
  p.y += uTime * 0.05 * scale * step(0.7, sp) * (0.4 + sp);   // bazı sütunlarda damla aşağı kayar
  vec2 id = floor(p);
  vec2 f = fract(p) - 0.5;
  float h = hash(id + seed);
  if (h > uWet * 0.32) return vec3(0.0);
  vec2 c = (vec2(hash(id + seed + 1.7), hash(id + seed + 3.1)) - 0.5) * 0.5;
  float r = 0.1 + 0.22 * hash(id + seed + 5.3);
  vec2 d = f - c; d.y *= 1.2;
  float m = smoothstep(r, r * 0.7, length(d));
  return vec3(-d / r * m, m);
}

void main() {
  float aspect = uRes.x / uRes.y;
  vec2 q0 = (vUv - 0.5) * vec2(aspect, 1.0);
  // Ekran köşesine göre normalize yarıçap (0 merkez, 1 köşe)
  float rc = 0.5 * sqrt(aspect * aspect + 1.0);
  float rn = length(q0) / rc;

  // Balık gözü: geniş açılı görüntüyü eşit-mesafe projeksiyonuna doğru büker.
  // Köşeler yerinde kalır, merkez büyür, kenarlar sıkışır (Bodycam tarzı).
  vec2 uv = vUv;
  if (uFish > 0.0) {
    float thM = atan(uTanHalf * rc / 0.5);
    float rs = tan(rn * thM) / tan(thM);
    float fk = mix(1.0, rs / max(rn, 1e-4), uFish);
    uv = 0.5 + (vUv - 0.5) * fk;
  }

  if (uVertigo > 0.0 || uNarc > 0.0) {
    vec2 c = uv - 0.5;
    // Baş dönmesi: merkezden uzaklaştıkça artan girdap + nefes gibi yaklaşıp uzaklaşan görüntü
    float a = uVertigo * (sin(uTime * 0.8) * 0.05 + sin(uTime * 1.6 + length(c) * 7.0) * 0.03 * length(c) * 2.0)
      + sin(uTime * 0.37 + length(c) * 6.0) * 0.006 * uNarc;
    float zoom = 1.0 - 0.01 * uNarc - uVertigo * (0.035 + 0.025 * sin(uTime * 0.9));
    uv = 0.5 + mat2(cos(a), -sin(a), sin(a), cos(a)) * c * zoom;
  }

  // Piksel başına su içi/dışı: camdaki noktanın dalga yüzeyine göre konumu
  bool under = uUnder > 0.5;
  float wline = 0.0;
  if (uSurfMode > 0.5) {
    vec4 nn = uProjInv * vec4(uv * 2.0 - 1.0, -1.0, 1.0); nn /= nn.w;
    vec3 np = (uViewInv * nn).xyz;
    float dd = np.y - waveH(np.xz);
    under = dd < 0.0;
    float fw = max(fwidth(dd), 1e-5);
    wline = 1.0 - smoothstep(0.0, 5.0 * fw, abs(dd));
    uv.y += wline * 0.01 * (0.6 + 0.4 * sin(vUv.x * 37.0 + uTime * 2.3));
  }

  // Havadayken camdaki su damlaları
  float dropM = 0.0;
  if (!under && uWet > 0.001 && uMask > 0.0) {
    vec3 d1 = dropLayer(vUv, aspect, 7.0, 1.0);
    vec3 d2 = dropLayer(vUv, aspect, 13.0, 7.0);
    uv += d1.xy * 0.03 + d2.xy * 0.016;
    dropM = max(d1.z, d2.z);
  }

  // Kromatik sapma: lens kenarı, narkoz, damla
  float ca = 0.016 * rn * rn * uFish + 0.006 * uNarc + dropM * 0.006;
  vec2 cd = uv - 0.5;
  vec3 col = texture2D(tColor, uv).rgb;
  if (ca > 0.0) {
    col.r = texture2D(tColor, uv + cd * ca).r;
    col.b = texture2D(tColor, uv - cd * ca).b;
  }
  // Baş dönmesinde çift görme: kayan hayalet görüntü
  if (uVertigo > 0.0) {
    vec2 gh = vec2(sin(uTime * 0.53), cos(uTime * 0.71)) * 0.018 * uVertigo;
    col = mix(col, texture2D(tColor, uv + gh).rgb, 0.38 * uVertigo);
  }

  float depth = texture2D(tDepth, uv).r;
  vec4 ndc = vec4(uv * 2.0 - 1.0, depth * 2.0 - 1.0, 1.0);
  vec4 vp = uProjInv * ndc; vp /= vp.w;
  float r = depth >= 0.999999 ? 1e4 : length(vp.xyz);

  if (under) {
    vec3 wp = (uViewInv * vp).xyz;
    vec3 dir = normalize(wp - uCamPos);
    vec3 ext = uK + uB;
    float camD = max(0.0, -uCamPos.y);
    float rr = min(r, 600.0);
    // Görüş: soğurma (renk) + mesafeyle hızla büyüyen saçılma (core.js waterOptics ile aynı model)
    float sc = uScat.x * (rr * uScat.y) * (rr * uScat.y);
    // Su yüzeyi (Snell penceresi) koyu bir nesne değil, parlak bir ışık kaynağıdır: ileri saçılan ışığı
    // göze ulaşmaya devam eder, yalnız soğurma ve yana saçılma söndürür (görüş sınırının ötesinde de parlar).
    // Yalnız gerçekten dalga yüzeyindeki pikseller: eski "y > -0,8 m" eşiği kıyıda yükselen kumu da ışık kaynağı
    // sayıp sığda (son yarım metre) sissiz, parlak bir şerit çiziyordu. Tolerans uzakta derinlik hassasiyeti için büyür.
    float wSurf = waveH(wp.xz) * (1.0 - smoothstep(260.0, 900.0, length(wp.xz - uCamPos.xz)));
    if (dir.y > 0.05 && wp.y > wSurf - 0.12 - rr * 0.004) sc = uB * rr;
    vec3 T = exp(-uK * rr - sc);
    // İleri saçılma uzaktaki ayrıntıyı yumuşatır (mesafe ipucu): yalnız kayma görünür olunca (bl > 0.10) çalışır
    float bl = 1.0 - exp(-sc);
    if (bl > 0.10 && uFastPost < 1.5) {
      vec2 px = bl / uRes;
      vec2 o1 = vec2(2.2, 1.4) * px;
      if (uFastPost > 0.5) {
        vec3 b2 = texture2D(tColor, uv + o1).rgb + texture2D(tColor, uv - o1).rgb;
        col = mix(col, b2 * 0.5, 0.7 * bl);
      } else {
        vec2 o2 = vec2(-1.4, 2.2) * px;
        vec3 b4 = texture2D(tColor, uv + o1).rgb + texture2D(tColor, uv - o1).rgb
                + texture2D(tColor, uv + o2).rgb + texture2D(tColor, uv - o2).rgb;
        col = mix(col, b4 * 0.25, 0.8 * bl);
      }
    }
    vec4 sh = vec4(0.0, 0.0, 0.0, 1.0);
    if (uShafts > 0.0) {
      vec2 st = uShaftTexel;
      if (uFastPost > 0.5) {
        // Mobil: 2 karşıt çift doğrusal okuma (donanım süzgeciyle 2×2 yarım piksel harmanlar)
        sh = 0.5 * (texture2D(tShaft, uv + st * vec2(0.5, 0.25)) + texture2D(tShaft, uv - st * vec2(0.5, 0.25)));
      } else {
        // Masaüstü: 4 çift doğrusal okuma ≈ 4×4 yarım piksel yumuşatma
        sh = 0.25 * (texture2D(tShaft, uv + st * vec2(0.75, 0.25)) + texture2D(tShaft, uv + st * vec2(-0.25, 0.75))
                   + texture2D(tShaft, uv + st * vec2(-0.75, -0.25)) + texture2D(tShaft, uv + st * vec2(0.25, -0.75)));
      }
    }
    float reff = min(rr, 1.2 / ext.g);
    float dEff = max(0.0, camD - dir.y * reff * 0.5);
    col = col * T + inscatter(dEff, dir, sh.a) * (1.0 - T);
    col += sh.rgb;
    if (uTorch > 0.0) {
      vec2 tb = (uv - vec2(0.515, 0.485)) * vec2(aspect, 1.0);
      float cone = exp(-dot(tb, tb) * 14.0);
      float scatterDist = 1.0 - exp(-min(rr, 16.0) * (0.09 + uB * 2.4));
      col += vec3(0.75, 0.86, 0.95) * cone * scatterDist * (0.035 + uB * 1.35) * uTorch;
    }
    col *= uWB;
  } else {
    if (r < 1e4 && uHazeStr > 0.0) col = mix(col, uHaze * 1.5, (1.0 - exp(-r * 0.00035)) * uHazeStr);
  }

  col *= uExposure;

  if (uSplash > 0.0) {
    float n = vnoise(uv * vec2(aspect, 1.0) * 9.0 + uTime * 3.0) * vnoise(uv * 23.0 - uTime * 5.0);
    col = mix(col, vec3(0.75, 0.88, 0.95) * 1.2, clamp(uSplash * (0.4 + n * 1.2), 0.0, 1.0));
  }

  col = aces(col);

  // Damla kenarı: karanlık halka + üst-sol parlama
  if (dropM > 0.0) {
    col *= 1.0 - smoothstep(0.05, 0.5, dropM) * (1.0 - smoothstep(0.5, 0.95, dropM)) * 0.22;
    col += vec3(0.025) * dropM;
  }

  // Su çizgisi: menisküs parlaması
  col = mix(col, vec3(0.82, 0.93, 1.0), wline * 0.45);

  // Buğu: maskede, kenarlardan içeri hafif
  if (uMask > 0.0 && uFog > 0.0) {
    float fogM = uFog * smoothstep(0.45, 1.0, rn) * (0.7 + 0.3 * vnoise(q0 * 9.0 + 3.0));
    float lum = dot(col, vec3(0.299, 0.587, 0.114));
    col = mix(col, vec3(lum) * 0.85 + vec3(0.14, 0.17, 0.19), clamp(fogM, 0.0, 0.6));
  }

  // Dalış maskesi çerçevesi: köşelerde ve altta (hafif burun cebi eğrisiyle) abartısız, odak dışı silikon kenar + ince cam parıltısı
  if (uMask > 0.0) {
    vec2 mp = vUv * 2.0 - 1.0;
    // Alt ortada çok hafif, yumuşak burun cebi kıvrımı (görüşü daraltmadan maske hissi)
    float nose = 0.082 * exp(-mp.x * mp.x * 13.5) * smoothstep(-0.15, -1.0, mp.y);
    vec2 bp = vec2(abs(mp.x), mp.y - nose);
    vec2 halfBox = vec2(0.985, 0.975);
    float rad = 0.28;
    vec2 dq = vec2(bp.x, abs(bp.y)) - (halfBox - rad);
    float dMask = length(max(dq, 0.0)) + min(max(dq.x, dq.y), 0.0) - rad;
    // Odak dışı yumuşak silikon kenar gölgesi (köşelerde ve alt çizgide)
    float skirtSoft = smoothstep(-0.145, 0.095, dMask);
    float skirtDeep = smoothstep(-0.015, 0.135, dMask);
    // İnce temperli cam kenar parıltısı (yalnız geçiş bandında çok hafif)
    float rimGlow = exp(-pow((dMask + 0.048) / 0.030, 2.0)) * (0.35 + 0.65 * clamp(dot(col, vec3(0.3, 0.6, 0.1)) * 2.4, 0.0, 1.0));
    col += vec3(0.014, 0.028, 0.036) * rimGlow * uMask;
    col *= 1.0 - (skirtSoft * 0.56 + skirtDeep * 0.36) * uMask;
  }

  // Vinyet: genel kenar kararması (narkozda tünel görüşü)
  float vig = pow(smoothstep(0.42, 1.0, rn * (1.0 + uNarc * 0.5 + uVertigo * 0.35)), 1.65);
  col *= 1.0 - vig * (0.28 + uMask * 0.14 + uNarc * 0.28);

  // Hafif film greni
  col += (phash(gl_FragCoord.xy + fract(uTime * 7.3) * 113.0) - 0.5) * 0.03 * (0.4 + col);

  if (uPain > 0.0) {
    float pulse = 0.6 + 0.4 * sin(uTime * 7.0);
    col = mix(col, vec3(0.55, 0.02, 0.02), smoothstep(0.25, 0.75, length(q0)) * uPain * pulse * 0.8);
  }
  col *= 1.0 - uDark;

  col = toSRGB(col);
  col += (phash(gl_FragCoord.xy + 0.5 + fract(uTime * 13.0) * 61.0) - 0.5) / 255.0 * 1.5;
  gl_FragColor = vec4(col, 1.0);
}
`;

// Su altı ışık huzmeleri (yarım çözünürlük). Görüş ışını boyunca güneş ışığının su tarafından kameraya
// saçılması toplanır; desen yüzeydeki kırılmış ışık desenidir (güneş yönünde uzayan sütunlar).
// Titremeye karşı: (1) adımlar kameraya yakın sıklaşır (ışığın çoğu yakından gelir), (2) adım deseni ekrana
// sabittir, karede değişmez, (3) adım deseni aşan uzaklıkta gürültünün ince katmanı ortalamasına söner
// (adım arası deseni atlayınca rastgele parlayıp sönmez), (4) ana geçişte yumuşatılır.
// Arazi gölgesindeki su (uwSunLit) huzme üretmez; a kanalı ışının güneş gören payı.
const SHAFT_FRAG = /* glsl */`
precision highp float;
uniform highp sampler2D tDepth; uniform sampler2D tNoise;
uniform mat4 uProjInv; uniform mat4 uViewInv; uniform vec3 uCamPos;
uniform vec3 uK; uniform float uB; uniform vec2 uScat; uniform vec3 uSunRefr; uniform vec3 uSunE;
uniform float uTime; uniform float uShafts; uniform float uShaftSteps;
uniform sampler2D uwShTex; uniform vec4 uwShXf;
${BOAT_SHADOW_GLSL}
varying vec2 vUv;

float ign(vec2 p) { return fract(52.9829189 * fract(dot(p, vec2(0.06711056, 0.00583715)))); }
float tnoise(vec2 p) {
  vec2 i = floor(p), f = fract(p);
  return texture2D(tNoise, (i + f * f * (3.0 - 2.0 * f) + 0.5) / 256.0).r;
}
// fp: bir adımda desen düzleminde katedilen yol (m). Desen ayrıntısı adımdan küçükse ortalamasına söner.
float shaftNoise(vec2 p, float fp, vec2 nt1, vec2 nt2) {
  if (fp >= 3.5) return 0.12;
  float b1 = smoothstep(1.2, 3.5, fp);
  float n1 = tnoise(p * 0.32 + nt1);
  float n2 = fp >= 1.3 ? 0.5 : mix(tnoise(p * 0.8 - nt2), 0.5, smoothstep(0.45, 1.3, fp));
  return mix(smoothstep(0.5, 0.95, n1 * 0.65 + n2 * 0.35), 0.12, b1);
}
float sunLit(vec3 w) {
  if (w.y >= 0.0) return 1.0;
  float bl = uwBoatLit(w, uSunRefr);
  if (uwShXf.w < 0.5) return bl;
  vec2 uv = (w.xz + uwShXf.xy) * uwShXf.z;
  if (uv.x < 0.0 || uv.y < 0.0 || uv.x > 1.0 || uv.y > 1.0) return bl;
  float S = texture2D(uwShTex, uv).r;
  return smoothstep(S - 0.5, S + 0.5, w.y) * bl;
}

void main() {
  float depth = texture2D(tDepth, vUv).r;
  vec4 vp = uProjInv * vec4(vUv * 2.0 - 1.0, depth * 2.0 - 1.0, 1.0); vp /= vp.w;
  float r = depth >= 0.999999 ? 1e4 : length(vp.xyz);
  vec3 dir = normalize((uViewInv * vec4(vp.xyz, 1.0)).xyz - uCamPos);
  // Görüş sınırının ötesinde ışık neredeyse sıfır: adımları görünür su sütununa yoğunlaştır
  float tMax = min(min(r, 32.0), 1.35 / max(uScat.y, 1e-3));
  float sy = min(uSunRefr.y, -0.2);
  // Işın 1 m ilerlerken desen düzleminde (yüzeye güneş yönünde izdüşüm) ne kadar kayar
  float flow = length(dir.xz - uSunRefr.xz * (dir.y / sy));
  float j = ign(gl_FragCoord.xy);
  vec2 nt1 = vec2(uTime * 0.05, uTime * 0.035), nt2 = vec2(uTime * 0.07, -uTime * 0.04);
  float invSteps = 1.0 / uShaftSteps;
  vec3 acc = vec3(0.0);
  float litW = 0.0, wSum = 0.0;
  for (int i = 0; i < 32; i++) {
    if (float(i) >= uShaftSteps) break;
    float x = (float(i) + j) * invSteps;
    // x^1.5 dağılımı: kameraya yakın sık adımlar; iki pow() yerine tek sqrt()
    float sx = sqrt(x);
    float t = tMax * x * sx;
    float dt = tMax * 1.5 * sx * invSteps;
    vec3 p = uCamPos + dir * t;
    float d = -p.y;
    if (d > 0.0) {
      float q = t * uScat.y;
      float sc = uScat.x * q * q;
      float lit = sunLit(p);
      if (lit > 0.001) {
        vec3 tr = exp(-uK * (d + t) - sc);   // güneşten noktaya (d) + noktadan kameraya (t)
        vec2 e = p.xz + uSunRefr.xz * (d / sy);
        acc += tr * (shaftNoise(e, flow * dt, nt1, nt2) * lit) * dt;
        litW += tr.g * lit * dt; wSum += tr.g * dt;
      } else {
        wSum += exp(-uK.g * (d + t) - sc) * dt;
      }
    }
  }
  float mu = max(dot(dir, -uSunRefr), 0.0);
  vec3 col = acc * uB * uSunE * (0.25 + 2.2 * pow(mu, 6.0)) * uShafts * 2.2;
  gl_FragColor = vec4(col, wSum > 1e-3 ? litW / wSum : 1.0);
}
`;
