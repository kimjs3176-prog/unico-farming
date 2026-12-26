/**
 * 상호작용 동작의 박자 (순수 계산, 테스트: tests/action_beats.test.js)
 *  - 동작이 실제로 닿는 순간(물이 쏟아짐·씨앗을 놓음·빗이 털에 닿음)을 초로 적어 둠
 *  - 자세(unico.js)와 효과·소리(playAction 의 onBeat)가 같은 표를 읽어 서로 어긋나지 않음
 *  at: 정해진 순간들 / first + every: 처음과 되풀이 간격 / tail: 끝나기 전 이만큼은 새 박자 없음 (도구를 거두는 시간)
 */
export const ACTION_BEATS = {
  water: { first: 0.34, every: 0.12, tail: 0.25 }, // 물뿌리개를 기울인 동안 물줄기
  plant: { at: [0.3, 0.62, 0.86] },                // 씨앗 놓기 → 토닥 → 토닥
  scatter: { first: 0.24, every: 0.5 },            // 한 줌씩 뿌리기
  brush: { first: 0.12, every: 0.38 },             // 솔질 (소리 bristle 과 같은 간격)
  milk: { first: 0.3, every: 0.26, tail: 0.2 },    // 젖 짜기 (왼손·오른손 번갈아)
  shear: { first: 0.2, every: 0.3, tail: 0.15 },   // 양털 깎기 (가위를 다무는 순간)
  pet: { first: 0.3, every: 0.45 },                // 쓰다듬기
  push: { first: 0.22, every: 0.42 },              // 줄기를 미는 순간
  net: { at: [0.34] },                             // 채가 앞으로 내려온 순간
  hoe: { first: 0.4, every: 0.6 },                 // 땅을 찍는 순간
};

/** 동작 시작 뒤 a 초까지 지난 박자 수 (left: 동작이 끝날 때까지 남은 초) */
export function beatsPassed(action, a, left = Infinity) {
  const B = Object.hasOwn(ACTION_BEATS, action) ? ACTION_BEATS[action] : null;
  if (!B) return 0;
  if (B.at) { let n = 0; for (const s of B.at) if (a >= s) n++; return n; }
  const end = B.tail && left < B.tail ? a - (B.tail - left) : a;
  return end < B.first ? 0 : Math.floor((end - B.first) / B.every + 1e-6) + 1;
}

/** 되풀이 동작의 흔들림 -1..1: 박자 순간에 1, 박자 사이 가운데에 -1 */
export function beatWave(action, a) {
  const B = ACTION_BEATS[action];
  return Math.cos(((a - B.first) / B.every) * Math.PI * 2);
}
