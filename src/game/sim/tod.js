/**
 * 시간대별 빛 색 (렌더링 무관, 테스트: tests/tod.test.js)
 * 하루를 몇 개의 기준 시각으로 나누고 그 사이를 부드럽게 이음 → 해 색이 한순간에 바뀌지 않음
 *  - sun: 햇빛(밤엔 달빛) 색, tint: 화면 전체 색 보정(곱), warmth: 밝은 곳 따뜻함, sat: 채도
 *  - 밤은 달빛: 푸르게 기울이고 채도를 낮춰 풀이 청록빛으로 (저사양은 world.js 의 조명 색이 같은 일을 함)
 *  - 새벽 분홍빛 → 아침 금빛 → 한낮 맑은 흰빛 → 오후 노란빛 → 노을 주황 → 해질녘 보랏빛 → 밤 푸른빛
 */
const K = [
  // [시, 햇빛 색, 색 보정 rgb, 따뜻함, 채도]
  [0, 0x8ea6ff, [0.78, 0.86, 1.12], -0.02, 0.78],
  [4.5, 0x8ea6ff, [0.78, 0.86, 1.12], -0.02, 0.78],
  [5.6, 0xff9a78, [1.07, 0.95, 0.96], 0.07, 1.04],
  [7.3, 0xffd7a0, [1.05, 1.0, 0.95], 0.06, 1.12],
  [10, 0xfff3e0, [1.0, 1.0, 1.0], 0.035, 1.12],
  [15, 0xfff1dc, [1.0, 1.0, 0.99], 0.04, 1.12],
  [16.8, 0xffd9a8, [1.04, 0.99, 0.95], 0.06, 1.14],
  [18.0, 0xff8a52, [1.1, 0.94, 0.9], 0.1, 1.16],
  [19.2, 0xc58ad8, [0.98, 0.9, 1.04], 0.02, 1.02],
  [20.5, 0x8ea6ff, [0.78, 0.86, 1.12], -0.02, 0.78],
  [24, 0x8ea6ff, [0.78, 0.86, 1.12], -0.02, 0.78],
];
const rgb = (h) => [(h >> 16) & 255, (h >> 8) & 255, h & 255].map((v) => v / 255);
const KS = K.map((k) => rgb(k[1])); // 햇빛 색은 미리 rgb 로 (매 프레임 배열을 새로 만들지 않게)
const lerp = (a, b, t) => a + (b - a) * t;
const smooth = (t) => t * t * (3 - 2 * t);

/**
 * time: 하루 중 위치 0..1 → { sun:[r,g,b], tint:[r,g,b], warmth, sat }
 * out 을 넘기면 그 객체를 채워 돌려줌 (매 프레임 호출용). 안 넘기면 호출마다 새 객체
 */
export function timeOfDay(time, out = { sun: [0, 0, 0], tint: [0, 0, 0], warmth: 0, sat: 0 }) {
  const h = (((time % 1) + 1) % 1) * 24;
  let i = 0;
  while (i < K.length - 2 && h >= K[i + 1][0]) i++;
  const a = K[i], b = K[i + 1], t = smooth((h - a[0]) / (b[0] - a[0] || 1));
  const sa = KS[i], sb = KS[i + 1];
  for (let k = 0; k < 3; k++) {
    out.sun[k] = lerp(sa[k], sb[k], t);
    out.tint[k] = lerp(a[2][k], b[2][k], t);
  }
  out.warmth = lerp(a[3], b[3], t);
  out.sat = lerp(a[4], b[4], t);
  return out;
}

/** 밤 정도 0(낮)~1(밤): 해 밝기(daylight 0..1)로. 0.55 이상이면 정확히 0 → 낮 화면은 그대로 */
export function nightFactor(daylight) {
  const t = Math.min(1, Math.max(0, (daylight - 0.05) / 0.5));
  return 1 - t * t * (3 - 2 * t);
}

/** 밤 불빛을 지킬 정도 0~1 (후처리 색 보정 keep): 시간대 채도가 낮을수록 (밤 0.78 → 1, 낮·노을 1 이상 → 0) */
export function nightKeep(tod) {
  return Math.max(0, Math.min(1, (1 - tod.sat) / 0.2));
}

/** 먼 산 밝기·안개: { lit: 낮 1 ~ 밤 0.14, wx: 안개색에 묻히는 양 0~0.95 } (같은 객체를 다시 채움) */
const RIDGE = { lit: 1, wx: 0 };
export function ridgeLook(daylight, weather, out = RIDGE) {
  const k = Math.min(1, Math.max(0, daylight / 0.6));
  out.lit = 0.14 + 0.86 * smooth(k);
  const f = 1 - Math.min(1, Math.max(0, weather?.fog || 0));
  out.wx = Math.min(0.95, 1 - f * f * f); // 비(0.4)에도 가까운 언덕(안개 끝 거리)만큼은 묻히게
  return out;
}

/** 지평선(하늘 돔·안개)의 색 섞기: 밤 → 노을(dusk 0~1) → 낮(day 0~1). 하늘과 안개가 같은 값을 써야 땅 끝이 드러나지 않음 */
const HORIZON = { dusk: 0, day: 0 }, DUSK_AT = 0.6;
export function horizonMix(daylight, out = HORIZON) {
  out.dusk = Math.min(1, Math.max(0, daylight / DUSK_AT));
  out.day = Math.min(1, Math.max(0, (daylight - DUSK_AT) / (1 - DUSK_AT)));
  return out;
}

/** 하늘·먼 산 색을 출력 색으로 바꾸는 양: 밤·노을·흐린 날 1, 맑은 한낮 0 (맑은 낮 하늘빛은 지금 그대로) */
const band = (v, from, to) => smooth(Math.min(1, Math.max(0, (v - from) / (to - from))));
export const skyConvert = (daylight, cloud = 0) => Math.max(1 - band(daylight, 0.5, 0.9), band(cloud, 0.4, 0.75));

/** 후처리로 그리는 품질에서 맑은 낮 하늘·먼 산을 파랗게 살리는 양 (0~1) */
export const CLEAR_BLUE = 0.6;

/** 별·달이 뜬 정도: 해가 막 졌을 때 0 → 캄캄할 때 1 */
const STARS_FROM = 0.2;
export const starRise = (daylight) => { const k = Math.min(1, Math.max(0, 1 - daylight / STARS_FROM)); return k * k; };
