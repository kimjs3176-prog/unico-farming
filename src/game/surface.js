import * as THREE from 'three';

/**
 * 재질 고도화 (vendored skill threejs-aaa-graphics-builder: "공유 재질 역할 + 절차적 디테일·마모")
 * 텍스처/UV 없이 셰이더에서 월드 좌표 3D 노이즈로 재질별 디테일을 입힌다.
 *  wood: 나뭇결·판자 얼룩 / roof: 기와 줄 / paint: 칠 바램·아랫단 때 / stone: 얼룩·틈 / foliage: 잎 덩어리·윗면 햇빛
 *  soil: 흙 알갱이 / hay: 짚 결 / metal: 결 / fur: 털 결 / 공통: 지면 가까이 접지 어둠(가짜 AO)
 */
/** 모든 재질이 공유하는 시간·바람 (main 루프에서 갱신) */
export const SURF = {
  time: { value: 0 }, wind: { value: 0.15 }, snow: { value: 0 }, soilNight: { value: 0 }, /* 밤에 흙(밭·길)을 자기 색으로 밝히는 양 */
  wet: { value: 0 }, // 비에 젖음 0..1 (world.update 가 날씨 따라 천천히: 약 20초에 젖고 80초에 마름)
  floor: { value: 0 }, // 바닥 높이 (실내처럼 땅속 방에서는 그 방바닥 → 발치 접지 음영 기준)
  // 시야 구멍: 카메라와 캐릭터 사이를 가리는 물체를 캐릭터 둘레만 점묘로 투명하게 (카메라를 당기지 않음)
  // 구멍은 카메라 끝이 뾰족한 원뿔: 캐릭터 깊이에서 반지름 seeR(m) → 화면에서는 캐릭터 둘레만 둥글게 (곁의 울타리·가로등은 그대로)
  seeCam: { value: new THREE.Vector3(0, 50, 0) }, seeTarget: { value: new THREE.Vector3() }, seeOn: { value: 1 }, seeR: { value: 1.8 },
  nearOn: { value: 1 }, // 카메라 코앞 비우기 (NEAR_FADE). 대화·컷신 구도는 일부러 가까이 찍으므로 끔 (cutscene.js)
  talkFill: { value: 0 }, // 밤 대화·컷신에서 캐릭터를 살짝 밝히는 보조 빛 0..1 (cutscene.js 가 섞임 × 밤 정도로 넣음)
  // 계절 잎 색 (view/season_view.js 가 계절마다 채움): 나무마다 a/b 반반, 활엽수 일부는 red/red2(녹슨 색)
  leafA: { value: new THREE.Color(0x3f9a35) }, leafB: { value: new THREE.Color(0x3f9a35) }, leafR: { value: new THREE.Color(0x3f9a35) }, leafR2: { value: new THREE.Color(0x3f9a35) },
  leafAmt: { value: new THREE.Vector4() }, // [활엽수, 단풍나무, 침엽수, 덤불]
  wither: { value: 0 }, // 한해살이 풀·꽃이 마른 정도 (가을 조금, 겨울 많이)
  blossom: { value: 0 }, bloomA: { value: new THREE.Color(0xf27fae) }, bloomB: { value: new THREE.Color(0xffb6d2) },
};

/**
 * 젖음 값 한 걸음: 젖을 때는 빠르게(약 20초), 마를 때는 천천히(약 80초) (순수 계산 → tests/wet.test.js)
 */
export function easeWet(cur, target, dt) {
  const rate = target > cur ? 0.05 : 0.0125;
  const step = Math.min(1, Math.max(0, dt) * rate * 3);
  return cur + (target - cur) * step;
}

/** 시야 구멍 가운데를 따라가기 점(머리 높이 1.1m)보다 이만큼 낮춤 → 몸 가운데 */
export const SEE_DROP = 0.4;
/** 구멍 모양: 화면 아래쪽(발치)으로 이만큼 길쭉하게 (발 둘레 땅이 보이게), 가장자리 점묘 띠는 반지름의 edge~1 사이만 */
export const SEE_SHAPE = { down: 1.3, edge: 0.88 };

/** 카메라 코앞(m)의 물체·주민은 점묘로 비움: a 보다 가까우면 다 비우고 b 부터는 그대로 (가장 가까이 당긴 카메라도 내 캐릭터와 4m) */
export const NEAR_FADE = { a: 1.6, b: 2.6 };
/** 머리(높이 1.1m)가 카메라와 이보다 가까운 캐릭터는 통째로 숨김 (눈처럼 점묘가 안 되는 부품만 공중에 남지 않게). 살짝 여유를 둬 경계에서 깜빡이지 않음 */
export const NEAR_HIDE = { d: 2.1, slack: 0.15, head: 1.1 };
export const nearHidden = (dist, was) => dist < NEAR_HIDE.d + (was ? NEAR_HIDE.slack : 0);

/**
 * 시야 구멍 비침 정도 0..1 (셰이더와 같은 식, 1 이면 완전히 비어 보임)
 * cam·tgt: 카메라·따라가기 점, r: 캐릭터 깊이에서의 구멍 반지름
 */
export function seeFade(p, cam, tgt, r = SURF.seeR.value) {
  if (p.y <= 0.35) return 0;
  const sx = tgt.x - cam.x, sy = tgt.y - SEE_DROP - cam.y, sz = tgt.z - cam.z, L = Math.hypot(sx, sy, sz);
  if (L < 1e-3) return 0;
  const rx = p.x - cam.x, ry = p.y - cam.y, rz = p.z - cam.z;
  const st = (rx * sx + ry * sy + rz * sz) / L;
  if (st <= 0 || st >= L - 0.4) return 0;
  const k = st / L, sR = r * k;
  // 축에서 벗어난 만큼: 화면 위쪽 성분이 음수(아래)면 SEE_SHAPE.down 으로 나눠 아래로 길쭉하게
  const ox = rx - sx * k, oy = ry - sy * k, oz = rz - sz * k;
  const dx = sx / L, dy = sy / L, dz = sz / L;
  let ux = -dy * dx, uy = 1 - dy * dy, uz = -dy * dz; // 세상 위(0,1,0)에서 시선 성분을 뺀 화면 위쪽
  const ul = Math.hypot(ux, uy, uz) || 1; ux /= ul; uy /= ul; uz /= ul;
  const ov = ox * ux + oy * uy + oz * uz, sq = ov < 0 ? ov / SEE_SHAPE.down : ov;
  const sr = Math.hypot(ox - ux * ov + ux * sq, oy - uy * ov + uy * sq, oz - uz * ov + uz * sq);
  const ss = (a, b, x) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
  return (1 - ss(sR * SEE_SHAPE.edge, sR, sr)) * (1 - ss(L - 0.9, L - 0.4, st));
}

/** 계절 잎 역할 (셰이더 번호): 0 없음(작물·실내 등은 물들지 않음). herb·petal = 화단·물가 풀의 잎과 꽃: 가을·겨울에 시듦. plain = 버드나무·자작나무: 활엽수처럼 물들지만 봄 꽃송이는 없음 */
export const LEAF_ROLE = { none: 0, canopy: 1, autumnal: 2, conifer: 3, shrub: 4, orchard: 5, herb: 6, petal: 7, plain: 8 };
/** 모델 이름 → 계절 잎 역할 (재질 이름이 아니라 모델로: 소나무와 활엽수가 'leaf' 재질을 같이 씀) */
export function seasonRole(model = '') {
  if (/^fruit_tree$/.test(model)) return LEAF_ROLE.orchard;
  if (/^tree(_\d)?$/.test(model)) return LEAF_ROLE.canopy;
  if (/^(birch|willow)_\d$/.test(model)) return LEAF_ROLE.plain;
  if (/^autumn_\d$/.test(model)) return LEAF_ROLE.autumnal;
  if (/^pine(_\d)?$/.test(model)) return LEAF_ROLE.conifer;
  if (/^(bush(_\d)?|berrybush_\d)$/.test(model)) return LEAF_ROLE.shrub;
  if (/^(planter|flowers(_q)?|lilypad|plant_\d|grass_q\d?|mossrock_\d|(log|stump)_moss)$/.test(model)) return LEAF_ROLE.herb;
  return LEAF_ROLE.none;
}
/** 정적 병합용 잎 값: 역할 + 0.5 × 나무마다 난수 (셰이더가 floor/fract 로 나눔 → 나무 하나가 한 색) */
export function leafAttrValue(role, x, z) {
  const h = Math.sin(Math.floor(x * 2) * 12.9898 + Math.floor(z * 2) * 78.233) * 43758.5453;
  return role + 0.5 * (h - Math.floor(h)) * 0.999;
}

/**
 * 노이즈 세밀도: 옥타브 수 (기본 4, 저사양 2). 셰이더를 만들 때 읽으므로 첫 렌더 전에 한 번만 정함
 * (게임 중에 품질을 바꿔도 재질 수십 개를 다시 컴파일하지 않도록 다음 접속부터 적용)
 */
export const SURF_DETAIL = { oct: 4 };
export function setSurfaceDetail(low) { SURF_DETAIL.oct = low ? 2 : 4; }
/** 빠진 옥타브의 평균(0.5 × 진폭 합)을 더해 밝기·얼룩 면적·눈 덮임 비율이 4옥타브와 같게 */
export function fbmCompensation(oct) { let a = 0.5, s = 0; for (let i = 0; i < 4; i++) { if (i >= oct) s += a * 0.5; a *= 0.5; } return s; }

const noise = (oct) => /* glsl */ `
#define SURF_OCT ${oct}
#define SURF_FBM_COMP ${fbmCompensation(oct).toFixed(5)}
varying vec3 vSW; varying vec3 vSN;
float sh31(vec3 p){ p = fract(p * 0.3183099 + 0.1); p *= 17.0; return fract(p.x * p.y * p.z * (p.x + p.y + p.z)); }
float svn(vec3 x){ vec3 i = floor(x), f = fract(x); f = f * f * (3.0 - 2.0 * f);
  return mix(mix(mix(sh31(i), sh31(i + vec3(1,0,0)), f.x), mix(sh31(i + vec3(0,1,0)), sh31(i + vec3(1,1,0)), f.x), f.y),
             mix(mix(sh31(i + vec3(0,0,1)), sh31(i + vec3(1,0,1)), f.x), mix(sh31(i + vec3(0,1,1)), sh31(i + vec3(1,1,1)), f.x), f.y), f.z); }
float sfbm(vec3 p){ float a = 0.5, s = 0.0; for (int i = 0; i < SURF_OCT; i++) { s += a * svn(p); p *= 2.03; a *= 0.5; } return s + SURF_FBM_COMP; }
`;

const KIND_CODE = {
  wood: `float k = 0.8 + 0.3 * sfbm(vSW * 5.0) + 0.07 * sin((vSW.x + vSW.z) * 38.0 + sfbm(vSW * 2.5) * 9.0);`,
  roof: `float rows = smoothstep(0.0, 0.09, fract(vSW.y * 6.5 + svn(vSW * 3.0) * 0.15));
         float k = mix(0.7, 1.0, rows) * (0.86 + 0.24 * sfbm(vSW * 4.0));`,
  paint: `float k = (0.9 + 0.17 * sfbm(vSW * 3.5)) * mix(0.8, 1.0, smoothstep(0.0, 0.7, vSW.y));`,
  stone: `float k = 0.68 + 0.52 * sfbm(vSW * 5.5);`,
  foliage: `float f = sfbm(vSW * 2.3);
            float k = 0.66 + 0.58 * f;
            LEAF_SEASON
            diffuseColor.rgb = mix(diffuseColor.rgb, diffuseColor.rgb * vec3(1.15, 1.1, 0.78), smoothstep(0.2, 1.0, vSN.y) * 0.45 * warmW);`,
  soil: `float k = 0.74 + 0.46 * sfbm(vSW * 9.0);`,
  hay: `float k = 0.8 + 0.36 * sfbm(vSW * vec3(26.0, 3.0, 26.0));`,
  metal: `float k = 0.9 + 0.14 * sfbm(vSW * vec3(1.5, 30.0, 1.5));`,
  fur: `float k = 0.93 + 0.1 * sfbm(vSW * 14.0);`,
  base: `float k = 0.94 + 0.1 * sfbm(vSW * 3.0);`,
};

export function kindOf(name = '') {
  const n = name.toLowerCase();
  if (/roof/.test(n)) return 'roof';
  if (/wood|plank|crate|bench|drum|wheel_wood/.test(n)) return 'wood';
  if (/barn_red|cream|mail|shirt|awning|paint|lamp_iron/.test(n)) return 'paint';
  if (/stone|rock/.test(n)) return 'stone';
  if (/grass|pine|orchard|leaf|bush|canopy|cabbage/.test(n)) return 'foliage';
  if (/soil/.test(n)) return 'soil';
  if (/hay|straw|burlap/.test(n)) return 'hay';
  if (/steel|iron|tire|hub|solar/.test(n)) return 'metal';
  if (/^white|cow_spot|sheep|udder/.test(n)) return 'fur';
  return 'base';
}

/**
 * 재질별 물리 기반(PBR) 기준값 (NVIDIA SimReady OmniPBR 참조, 스타일라이즈드 화풍 보정)
 *  - rough: 기본 거칠기 / metal: 금속성
 *  - rVar: 표면 결(surfK)에 따른 거칠기 변조 폭 (어두운 틈은 거칠고 밝은 결은 매끈)
 *  - bump: 화면 공간 미분(dFdx/dFdy) 미세 요철 세기 (저사양 SURF_DETAIL.oct <= 2 에서는 생략)
 */
export const PBR_PRESET = {
  wood:    { rough: 0.76, metal: 0.0,  rVar: 0.24, bump: 0.24 },
  roof:    { rough: 0.68, metal: 0.04, rVar: 0.26, bump: 0.34 },
  paint:   { rough: 0.66, metal: 0.02, rVar: 0.20, bump: 0.10 },
  stone:   { rough: 0.84, metal: 0.02, rVar: 0.30, bump: 0.30 },
  foliage: { rough: 0.80, metal: 0.0,  rVar: 0.16, bump: 0.14 },
  soil:    { rough: 0.90, metal: 0.0,  rVar: 0.18, bump: 0.22 },
  hay:     { rough: 0.86, metal: 0.0,  rVar: 0.18, bump: 0.26 },
  metal:   { rough: 0.42, metal: 0.35, rVar: 0.44, bump: 0.14 },
  fur:     { rough: 0.78, metal: 0.0,  rVar: 0.0,  bump: 0.0  },
  base:    { rough: 0.76, metal: 0.0,  rVar: 0.14, bump: 0.06 },
};

/** 재질 종류에 맞춰 거칠기·금속성을 물리 기준값으로 보정 (부드러운 목장 동물은 기존 0.6 유지) */
export function calibratePbrMaterial(m, kind = kindOf(m?.name), { soft = false } = {}) {
  if (!m) return m;
  if (soft) {
    m.roughness = 0.6;
    m.metalness = 0;
    return m;
  }
  const p = PBR_PRESET[kind] || PBR_PRESET.base;
  m.roughness = p.rough;
  m.metalness = p.metal;
  return m;
}

/**
 * 계절 잎 색 (foliage 이고 역할이 있을 때만 끼움)
 *  - 밝기를 지키며 계절 색으로 (너무 어두워지지 않게 하한 0.8: 노랑이 올리브색이 되지 않게)
 *  - 활엽수 30% 는 red, 그중 절반은 red2 (가을: 빨강·녹슨 색)
 *  - 봄 꽃송이: 과수원(약 절반) + 활엽수 30%(약 1/4)에 잘게 흩어진 분홍 송이
 *  - 눈 쌓임 배율: 활엽수 1.6, 침엽수 1.2
 */
/** 꽃송이 칸 수(1m 당): 송이 지름 약 20cm */
const BLOOM_SCALE = '4.6';
const LEAF_SEASON = `
  float lr = vLeaf.x, tid = vLeaf.y;
  float isOrc = step(4.5, lr) * step(lr, 5.5), isPet = step(6.5, lr) * step(lr, 7.5), isHrb = step(5.5, lr) * step(lr, 7.5), isPla = step(7.5, lr);
  float isCan = step(0.5, lr) * step(lr, 1.5) + isOrc + isPla;
  float isAut = step(1.5, lr) * step(lr, 2.5), isCon = step(2.5, lr) * step(lr, 3.5), isShr = step(3.5, lr) * step(lr, 4.5);
  float lamt = dot(uLeafAmt, vec4(isCan, isAut, isCon, isShr));
  if (lamt > 0.001) {
    float llum = dot(diffuseColor.rgb, vec3(0.2126, 0.7152, 0.0722));
    float redT = step(0.7, tid) * isCan * (1.0 - isOrc);
    vec3 lt = mix(mix(uLeafA, uLeafB, step(0.5, tid)), mix(uLeafR, uLeafR2, step(0.85, tid)), redT);
    lt *= mix(clamp(llum / max(dot(lt, vec3(0.2126, 0.7152, 0.0722)), 1e-3), 0.8, 1.5), 1.1, uSurfSnow); // 눈 쌓인 잎은 원래 밝기 대신 눈처럼 밝게
    diffuseColor.rgb = mix(diffuseColor.rgb, lt, lamt);
  }
  if (uBlossom > 0.001) {
    // 꽃송이: 칸마다 동그란 송이 하나 (중심까지 거리). 노이즈 경계는 지도 등고선 같은 띠로 보여서 쓰지 않음
    // 흔들리기 전 자리(vBW)로 → 바람이 불어도 꽃이 잎에 붙어 있음
    vec3 bp = vBW * ${BLOOM_SCALE}, bi = floor(bp - 0.5);
    float bd = 9.0, bh = 0.0;
    for (int n = 0; n < 8; n++) {
      vec3 bc3 = bi + vec3(float(n & 1), float((n >> 1) & 1), float(n >> 2));
      float h1 = sh31(bc3), h2 = fract(h1 * 57.31), h3 = fract(h1 * 113.7);
      vec3 bo = bc3 + 0.5 + (vec3(h1, h2, h3) - 0.5) * 0.5 - bp;
      float d2 = dot(bo, bo) / mix(0.55, 1.0, h3); // 송이마다 크기가 조금씩 다름
      if (d2 < bd) { bd = d2; bh = h2; }
    }
    float bt = mix(0.5, 0.9, isOrc); // 송이가 핀 칸의 비율: 과수원은 가득, 활엽수는 듬성
    float bl = uBlossom * max(isOrc, isCan * (1.0 - isPla) * step(tid, 0.3)) * step(fract(bh * 7.13), bt) * (1.0 - smoothstep(0.34, 0.46, bd + (f - 0.5) * 0.25)) * smoothstep(-0.45, 0.2, vSN.y);
    vec3 bc = mix(uBloomA, uBloomB, bh) * mix(1.12, 0.9, smoothstep(0.0, 0.4, bd)); // 송이마다 한 색, 가운데가 밝음
    diffuseColor.rgb = mix(diffuseColor.rgb, bc, bl);
    totalEmissiveRadiance += bc * 0.08 * bl; // 안개·흐림에 잿빛이 되지 않게 살짝 스스로 밝게
  }
  if (uWither * isHrb > 0.001) { // 가을·겨울: 밝기를 지키며 마른 짚색, 꽃은 더 어두운 마른 꽃대
    float wlum = dot(diffuseColor.rgb, vec3(0.2126, 0.7152, 0.0722));
    vec3 straw = vec3(0.479, 0.323, 0.133) * clamp(wlum / 0.34, 0.35, 1.1) * mix(1.0, 0.6, isPet);
    float isLeafy = smoothstep(-0.02, 0.06, diffuseColor.g - diffuseColor.r) * (1.0 - isPet);
    float box = step(diffuseColor.g * 1.5, diffuseColor.r) * (1.0 - smoothstep(0.45, 0.6, diffuseColor.r)); // 화분 나무 상자(어두운 갈색)는 그대로
    diffuseColor.rgb = mix(diffuseColor.rgb, straw, mix(clamp(uWither * 1.6 - 0.54, 0.0, 1.0), uWither, isLeafy) * (1.0 - box)); // 꽃은 잎보다 늦게 바램 (가을 0.6 → 0.42, 겨울 0.9 → 0.9)
  }
  k = mix(k, 0.95 + 0.1 * f, isPet); // 꽃잎은 잎 얼룩·누런 윗면 없이 제 색
  warmW = 1.0 - isPet;
  snowW = 1.0 + 0.6 * isCan + 0.2 * isCon;`;

/** 셰이더를 붙인 재질 (userData 표시는 clone 에 복사되지만 onBeforeCompile 은 안 따라가므로 인스턴스로 셈) */
const ENHANCED = new WeakSet();

/** 재질을 복사해 색 등을 바꿀 때: 원본에 붙어 있던 디테일·시야 구멍 셰이더를 복사본에도 다시 붙임 */
export function cloneMaterial(m) {
  const c = m.clone();
  if (m.userData?.enhanced) enhanceMaterial(c, m.userData.enhanced, m.userData.enhOpts || {});
  return c;
}

/** 나무(통나무·상자·울타리)는 흙보다 약하게 */
export const WOOD_NIGHT = 0.6;
const soilGlowGlsl = (k) => `#include <emissivemap_fragment>\n totalEmissiveRadiance += diffuseColor.rgb * uSoilNight${k === 1 ? '' : ` * ${k.toFixed(2)}`};`;
export const addSoilGlow = (sh, k = 1) => {
  sh.uniforms.uSoilNight = SURF.soilNight;
  sh.fragmentShader = 'uniform float uSoilNight;\n' + sh.fragmentShader.replace('#include <emissivemap_fragment>', soilGlowGlsl(k));
};
/** 디테일 없이 그리는 밭 흙(이랑·큰 밭 칸)에 밤 밝기만 더함 (칸마다 다른 색을 그대로 밝힘) */
export function soilGlow(m, k = 1) {
  m.onBeforeCompile = (sh) => addSoilGlow(sh, k);
  m.customProgramCacheKey = () => `soil-glow-${k}`;
  return m;
}

/** 재질에 디테일 셰이더 주입 (한 재질에 한 번) */
export function enhanceMaterial(m, kind = kindOf(m.name), { contact = true, rim = 0, spots = 0 } = {}) {
  if (!m || ENHANCED.has(m) || m.transparent || !m.isMeshStandardMaterial) return m;
  ENHANCED.add(m);
  m.userData.enhanced = kind;
  m.userData.enhOpts = { contact, rim, spots };
  const prev = m.onBeforeCompile;
  m.onBeforeCompile = (sh, r) => {
    prev?.call(m, sh, r);
    sh.uniforms.uSurfTime = SURF.time;
    sh.uniforms.uSurfWind = SURF.wind;
    sh.uniforms.uSurfSnow = SURF.snow;
    sh.uniforms.uSurfWet = SURF.wet;
    sh.uniforms.uSeeCam = SURF.seeCam;
    sh.uniforms.uSeeTarget = SURF.seeTarget;
    sh.uniforms.uSeeOn = SURF.seeOn;
    sh.uniforms.uSeeR = SURF.seeR;
    sh.uniforms.uNearOn = SURF.nearOn;
    sh.uniforms.uSurfFloor = SURF.floor;
    // 재질마다 다른 값(접지 그늘·테두리 빛·얼룩)은 유니폼으로 → 같은 종류 재질이 셰이더 하나를 함께 씀 (셰이더 수·첫 로딩 시간 줄임)
    sh.uniforms.uContact = { value: contact ? 1 : 0 };
    sh.uniforms.uRim = { value: rim };
    if (kind === 'fur') sh.uniforms.uTalkFill = SURF.talkFill;
    sh.uniforms.uSpots = { value: spots };
    const leafAttr = !!m.userData.leafAttr, role = m.userData.leafRole || 0, leaf = kind === 'foliage' && (leafAttr || role > 0);
    if (leaf) {
      Object.assign(sh.uniforms, { uLeafRole: { value: role }, uLeafA: SURF.leafA, uLeafB: SURF.leafB, uLeafR: SURF.leafR, uLeafR2: SURF.leafR2, uLeafAmt: SURF.leafAmt, uWither: SURF.wither, uBlossom: SURF.blossom, uBloomA: SURF.bloomA, uBloomB: SURF.bloomB });
    }
    let vs = 'varying vec3 vSW; varying vec3 vSN; varying vec3 vOP; uniform float uSurfTime; uniform float uSurfWind;\n' + sh.vertexShader;
    if (leaf) {
      // 잎 역할·나무 난수: 합친 숲은 정점 속성(aLeaf), 따로 그리는 나무는 재질 역할 + 나무 위치 난수
      vs = (leafAttr ? '#define USE_LEAF_ATTR\nattribute float aLeaf;\n' : 'uniform float uLeafRole;\n') + 'varying vec2 vLeaf; varying vec3 vBW;\n' + vs.replace('#include <begin_vertex>', `#include <begin_vertex>
        #ifdef USE_LEAF_ATTR
          vLeaf = vec2(floor(aLeaf + 0.001), fract(aLeaf) * 2.0);
        #else
          vec4 lc = modelMatrix * vec4(0.0, 0.0, 0.0, 1.0);
          #ifdef USE_INSTANCING
            lc = modelMatrix * instanceMatrix * vec4(0.0, 0.0, 0.0, 1.0);
          #endif
          vLeaf = vec2(uLeafRole, fract(sin(dot(floor(lc.xz * 2.0), vec2(12.9898, 78.233))) * 43758.5453));
        #endif`);
    }
    if (kind === 'foliage') {
      // 나무 잎: 바람에 흔들림 (높을수록 크게)
      vs = vs.replace('#include <begin_vertex>', `#include <begin_vertex>
        vec4 fw = modelMatrix * vec4(transformed, 1.0);
        #ifdef USE_INSTANCING
          fw = modelMatrix * instanceMatrix * vec4(transformed, 1.0);
        #endif
        float lift = max(0.0, fw.y - 0.9);
        float sway = (sin(uSurfTime * 1.3 + fw.x * 0.35 + fw.z * 0.27) + 0.5 * sin(uSurfTime * 2.9 + fw.x * 1.1)) * (0.025 + uSurfWind * 0.08) * lift;
        transformed.x += sway; transformed.z += sway * 0.6;`);
    }
    sh.vertexShader = vs.replace('#include <project_vertex>', `#include <project_vertex>
      vec4 sw4 = vec4(transformed, 1.0);
      #ifdef USE_INSTANCING
        sw4 = instanceMatrix * sw4;
      #endif
      vSW = (modelMatrix * sw4).xyz;${leaf ? `
      vec4 bw4 = vec4(position, 1.0); // 바람에 흔들리기 전 자리 (꽃송이 무늬)
      #ifdef USE_INSTANCING
        bw4 = instanceMatrix * bw4;
      #endif
      vBW = (modelMatrix * bw4).xyz;` : ''}
      vOP = position; // 바인드 포즈 기준 좌표: 뼈대 애니메이션에도 무늬가 몸에 붙어 다님
      vSN = normalize(mat3(modelMatrix) * objectNormal);`);
    const leafHead = leaf ? 'varying vec2 vLeaf; varying vec3 vBW; uniform vec3 uLeafA; uniform vec3 uLeafB; uniform vec3 uLeafR; uniform vec3 uLeafR2; uniform vec4 uLeafAmt; uniform float uWither; uniform float uBlossom; uniform vec3 uBloomA; uniform vec3 uBloomB;\n' : '';
    const pbr = PBR_PRESET[kind] || PBR_PRESET.base;
    sh.fragmentShader = 'varying vec3 vOP; uniform float uNearOn; uniform float uContact; uniform float uRim; uniform float uSpots; uniform float uSurfSnow; uniform float uSurfWet; uniform float uSurfFloor; uniform vec3 uSeeCam; uniform vec3 uSeeTarget; uniform float uSeeOn; uniform float uSeeR;\n' + leafHead + noise(SURF_DETAIL.oct) + sh.fragmentShader.replace('#include <color_fragment>', `#include <color_fragment>
      float snowW = 1.0, warmW = 1.0, snowCov = 0.0;
      if (uNearOn > 0.5) { // 카메라 코앞에 선 주민·나무가 화면을 통째로 가리지 않게
        float nd = smoothstep(${NEAR_FADE.a.toFixed(2)}, ${NEAR_FADE.b.toFixed(2)}, distance(vSW, uSeeCam));
        if (nd < 1.0 && nd <= fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(0.06711056, 0.00583715))))) discard;
      }
      ${kind !== 'fur' ? `// 시야 구멍: 카메라→캐릭터(몸 가운데, 따라가기 점보다 ${SEE_DROP}m 아래) 원뿔 안 조각을 버림. 안쪽은 다 비우고 가장자리만 얇게 점묘
      if (uSeeOn > 0.5 && vSW.y > 0.35) {
        vec3 seeT = uSeeTarget - vec3(0.0, ${SEE_DROP.toFixed(2)}, 0.0);
        vec3 seg = seeT - uSeeCam; float segL = length(seg); vec3 sd = seg / max(segL, 1e-3);
        float st = dot(vSW - uSeeCam, sd);
        if (st > 0.0 && st < segL - 0.4) {
          vec3 so = vSW - (uSeeCam + sd * st);
          vec3 su = normalize(vec3(0.0, 1.0, 0.0) - sd * sd.y + vec3(0.0, 1e-4, 0.0)); // 화면 위쪽
          float sv = dot(so, su);
          float sr = length(so - su * (sv - (sv < 0.0 ? sv / ${SEE_SHAPE.down.toFixed(2)} : sv))); // 아래(발치)로 길쭉한 구멍
          float sR = uSeeR * st / segL;
          float seeFade = (1.0 - smoothstep(sR * ${SEE_SHAPE.edge.toFixed(2)}, sR, sr)) * (1.0 - smoothstep(segL - 0.9, segL - 0.4, st));
          float ign = fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(0.06711056, 0.00583715))));
          if (seeFade > ign) discard;
          // 남은 가장자리 조각은 크림빛으로 살짝: 일부러 낸 창처럼 보이게
          if (seeFade > 0.02) diffuseColor.rgb = mix(diffuseColor.rgb, vec3(1.0, 0.95, 0.84), 0.55);
        }
      }` : ''}
      ${(KIND_CODE[kind] || KIND_CODE.base).replace('LEAF_SEASON', leaf ? LEAF_SEASON : '')}
      float surfK = k;
      ${kind === 'fur' ? `if (uSpots > 0.0) { // 얼룩 (젖소 등): 유니폼 분기라 얼룩 없는 털은 노이즈를 계산하지 않음
        float spt = smoothstep(0.5, 0.53, sfbm(vOP * uSpots + vec3(3.7, 1.3, 8.1)));
        #ifdef USE_COLOR
          spt *= step(0.8, vColor.r) * step(0.8, vColor.g) * step(vColor.b, 0.95); // 흰 몸통에만 (눈·주둥이·발굽 제외)
        #endif
        diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.045, 0.04, 0.04), spt);
      }` : ''}
      ${kind !== 'fur' ? `// 눈 오는 날: 위를 향한 면에 서서히 눈이 쌓임 (눈이 없으면 노이즈 계산을 건너뜀, 유니폼 분기라 모든 조각이 같은 길)
      if (uSurfSnow > 0.001) {
        snowCov = min(1.0, uSurfSnow * snowW * smoothstep(0.45, 0.85, vSN.y) * smoothstep(0.25, 0.6, sfbm(vSW * 1.7) + uSurfSnow * 0.35 * snowW));
        diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.92, 0.95, 1.0), snowCov);
      }` : ''}
      float wetW = 0.0;
      ${kind !== 'fur' ? `// 비 오는 날: 젖어서 어둡고 매끈하게 (윗면일수록 많이, 땅속 실내 방은 그대로)
      if (uSurfWet > 0.001) {
        wetW = uSurfWet * mix(0.35, 1.0, smoothstep(0.3, 0.85, vSN.y)) * step(-50.0, vSW.y) * ${kind === 'foliage' ? '0.45' : kind === 'metal' ? '0.6' : '1.0'};
        vec3 wc = diffuseColor.rgb * vec3(0.97, 0.99, 1.03);
        float wl = dot(wc, vec3(0.2126, 0.7152, 0.0722));
        wc = mix(vec3(wl), wc, 1.12) * 0.8; // 젖은 면: 어둡고 살짝 진하게
        diffuseColor.rgb = mix(diffuseColor.rgb, max(wc, 0.0), wetW);
      }` : ''}
      k *= mix(1.0, mix(0.62, 1.0, smoothstep(0.0, 0.32, vSW.y - uSurfFloor)), uContact);
      diffuseColor.rgb *= k;`);
    if (kind !== 'fur') {
      sh.fragmentShader = sh.fragmentShader.replace('#include <roughnessmap_fragment>', `#include <roughnessmap_fragment>
      ${pbr.rVar > 0 ? `roughnessFactor = clamp(roughnessFactor * (1.0 + ${(pbr.rVar * 0.55).toFixed(3)} - ${pbr.rVar.toFixed(3)} * clamp(surfK, 0.5, 1.35)), 0.14, 0.98);` : ''}
      if (snowCov > 0.001) roughnessFactor = mix(roughnessFactor, 0.46, snowCov * 0.75);
      roughnessFactor *= 1.0 - 0.4 * wetW;`);
      if (pbr.bump > 0 && SURF_DETAIL.oct > 2) {
        // 화면 공간 미분(dFdx/dFdy)으로 기존 surfK 결을 미세 법선 요철로 변환 (추가 노이즈·텍스처 비용 0)
        sh.fragmentShader = sh.fragmentShader.replace('#include <normal_fragment_maps>', `#include <normal_fragment_maps>
      {
        vec3 dPdx = -dFdx(vViewPosition);
        vec3 dPdy = -dFdy(vViewPosition);
        vec3 r1 = cross(dPdy, normal);
        vec3 r2 = cross(normal, dPdx);
        float det = dot(dPdx, r1);
        if (abs(det) > 1e-6) {
          float dkx = clamp(dFdx(surfK), -0.35, 0.35);
          float dky = clamp(dFdy(surfK), -0.35, 0.35);
          vec3 sGrad = sign(det) * (dkx * r1 + dky * r2);
          float bScale = ${pbr.bump.toFixed(3)} * (1.0 - snowCov * 0.7) * (1.0 - wetW * 0.35);
          normal = normalize(abs(det) * normal - bScale * sGrad);
        }
      }`);
      }
    }
    if (kind === 'soil' || kind === 'wood') { // 밤: 푸른 달빛이 갈색을 거의 비추지 못해 밭·통나무가 까맣던 것
      addSoilGlow(sh, kind === 'wood' ? WOOD_NIGHT : 1);
    }
    if (kind === 'foliage') { // 잎 가장자리 햇빛 투과광 (역광·측광에서 풍성한 입체감, 눈 덮인 잎은 약화)
      sh.fragmentShader = sh.fragmentShader.replace('#include <emissivemap_fragment>', `#include <emissivemap_fragment>
        {
          float leafFres = pow(1.0 - clamp(dot(normalize(vNormal), normalize(vViewPosition)), 0.0, 1.0), 2.5);
          totalEmissiveRadiance += diffuseColor.rgb * vec3(0.14, 0.16, 0.08) * leafFres * smoothstep(-0.2, 0.7, vSN.y) * (1.0 - snowCov);
        }`);
    }
    if (kind === 'fur' || rim > 0) { // 테두리 빛: 털(동물)만 셰이더에 넣고 세기는 유니폼 (재질마다 셰이더를 나누지 않음)
      sh.fragmentShader = sh.fragmentShader.replace('#include <emissivemap_fragment>', `#include <emissivemap_fragment>
        if (uRim > 0.0) {
          float fres = pow(1.0 - clamp(dot(normalize(vNormal), normalize(vViewPosition)), 0.0, 1.0), 3.0);
          totalEmissiveRadiance += vec3(1.0, 0.97, 0.9) * fres * uRim;
        }${kind === 'fur' ? `
        totalEmissiveRadiance += (diffuseColor.rgb * 0.3 + vec3(0.018, 0.016, 0.014)) * uTalkFill; // 밤 대화: 어두운 털도 표정이 보이게` : ''}`);
      if (kind === 'fur') sh.fragmentShader = 'uniform float uTalkFill;\n' + sh.fragmentShader;
    }
  };
  m.customProgramCacheKey = () => `surf-${kind}${kind !== 'fur' && rim > 0 ? '-rim' : ''}-${SURF_DETAIL.oct}` + (kind === 'foliage' ? (m.userData.leafAttr ? '-la' : m.userData.leafRole ? '-leaf' : '') : ''); // 역할은 유니폼 → 역할마다 셰이더를 따로 만들지 않음
  m.needsUpdate = true;
  return m;
}

/**
 * 밤 불빛 지키기 (12-06): 밤 색 보정(푸른 색조·낮은 채도)이 가로등 주황 불빛까지 푸르스름한 흰빛으로 바꾸던 것
 *  → 밝기 lo~hi 인 곳은 keep(밤 정도)만큼 색조를 빼고 채도·따뜻함을 낮처럼. 어두운 땅·하늘은 그대로 푸름
 */
export const GRADE_KEEP = { lo: 0.4, hi: 0.75, sat: 1.3, warmth: 0.07 };

/** 후처리 색 보정 (대비·채도·하이라이트 따뜻하게·그림자 살짝 차갑게) */
export const ColorGradeShader = {
  uniforms: { tDiffuse: { value: null }, contrast: { value: 1.07 }, saturation: { value: 1.12 }, warmth: { value: 0.035 }, tint: { value: new THREE.Vector3(1, 1, 1) }, keep: { value: 0 } },
  vertexShader: `varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`,
  fragmentShader: `uniform sampler2D tDiffuse; uniform float contrast, saturation, warmth, keep; uniform vec3 tint; varying vec2 vUv;
    void main(){
      vec3 c = texture2D(tDiffuse, vUv).rgb;
      c = (c - 0.5) * contrast + 0.5;
      float l = dot(c, vec3(0.2126, 0.7152, 0.0722));
      float h = keep * smoothstep(${GRADE_KEEP.lo.toFixed(2)}, ${GRADE_KEEP.hi.toFixed(2)}, l); // 밤 불빛: 밤 색조를 덜 받음
      c = mix(vec3(l), c, mix(saturation, ${GRADE_KEEP.sat.toFixed(2)}, h));
      float w = mix(warmth, ${GRADE_KEEP.warmth.toFixed(3)}, h);
      c += vec3(w, w * 0.45, -w * 0.6) * smoothstep(0.45, 1.0, l);
      c += vec3(-0.012, 0.0, 0.022) * (1.0 - smoothstep(0.0, 0.35, l));
      c *= mix(tint, vec3(1.0), h); // 시간대 색 (sim/tod.js: 아침 금빛·노을 주황·밤 푸른빛)
      gl_FragColor = vec4(clamp(c, 0.0, 1.0), 1.0);
    }`,
};

/** 시험용: ColorGradeShader 와 같은 식 (화면 색 0~1 → 0~1). u = { contrast, saturation, warmth, tint:[r,g,b], keep } */
export function gradePost([r, g, b], u) {
  const sm = (a, z, x) => { const t = Math.min(1, Math.max(0, (x - a) / (z - a))); return t * t * (3 - 2 * t); };
  const mix = (a, z, t) => a + (z - a) * t;
  let c = [r, g, b].map((v) => (v - 0.5) * u.contrast + 0.5);
  const l = 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2];
  const h = (u.keep || 0) * sm(GRADE_KEEP.lo, GRADE_KEEP.hi, l);
  const S = mix(u.saturation, GRADE_KEEP.sat, h), W = mix(u.warmth, GRADE_KEEP.warmth, h);
  c = c.map((v) => l + (v - l) * S);
  const w = sm(0.45, 1, l), k = 1 - sm(0, 0.35, l);
  c = [c[0] + W * w - 0.012 * k, c[1] + W * 0.45 * w, c[2] - W * 0.6 * w + 0.022 * k];
  return c.map((v, i) => Math.min(1, Math.max(0, v * mix(u.tint[i], 1, h))));
}
