/**
 * 하루 빛 세기 (렌더링 무관, 테스트: tests/light_levels.test.js)
 *  해(그림자를 만드는 빛)와 채움 빛(하늘빛·환경광·역광)의 세기를 낮 밝기·구름·비·밤 정도로 정함
 *  맑은 낮 그림자 대비 (12-06): 채움 빛이 해보다 커서 그림자 진 땅이 밝은 땅보다 7% 어두울 뿐이라 그림자가 안 보였음
 *   → 맑은 낮일수록 채움 빛을 줄이고 해를 키움 (그림자 땅 ≈ 25~30% 어둡게, 전체 밝기는 약 5% 만 줄어듦). 흐린 날·밤은 그대로
 */

/** 맑은 낮 빛 배율 (그림자가 보이게: 해는 키우고 채움 빛은 줄임) — 낮·맑음 정도만큼 적용 */
export const DAY_SHADOW = { sun: 1.5, hemi: 0.5, env: 0.55, rim: 0.45 };

/**
 * { daylight 0~1, overcast 0~1, rainK 0~1, nightK 0~1, flash(번개) } → { sun, hemi, env, rim }
 * out 을 넘기면 그 객체를 채워 돌려줌 (매 프레임 호출용)
 */
export function lightLevels({ daylight, overcast = 0, rainK = 0, nightK = 0, flash = 0 }, out = {}) {
  const shK = daylight * (1 - overcast); // 맑은 낮 정도
  const mul = (k) => 1 + (k - 1) * shK;
  out.sun = (0.15 + daylight * 2.2) * (1 - overcast * 0.8) * (1 - 0.35 * rainK) * mul(DAY_SHADOW.sun);
  out.hemi = (0.1 + daylight * 1.0 + nightK * 0.06 + flash * 2.5) * mul(DAY_SHADOW.hemi); // 밤에도 폰 화면에서 읽히게 조금 밝게
  out.env = (0.06 + daylight * 0.28) * mul(DAY_SHADOW.env); // 환경광도 밤에는 줄임
  out.rim = (0.25 + daylight * 0.45) * mul(DAY_SHADOW.rim);
  return out;
}
