// 시간대별 빛 세기 (world.js 가 매 프레임 부름). 화면 없이 시험할 수 있게 three.js 를 쓰지 않음
//
// 낮 빛의 균형: 고르게 비추는 빛(반구광·주변광)은 줄이고 해(방향광)를 키움, 간접광은 하늘 환경맵(sky_env.js)
// → 몸에 밝은 쪽·어두운 쪽이 생겨 입체감이 남 (2026-12-05 Babylon.js 비교에서 음영이 더 좋아 보인 이유가 이것)
// 화면 평균 밝기는 예전과 비슷하게 맞춤 (높음, 맑음, 화면 가운데): 한낮 158←163 · 아침 133←146 · 저녁 88←90 · 밤 41←41
// 비 오는 날: 95←104 · 84←92 · 69←63 · 42←41

/** 세기 = night + daylight^pow × day (pow 가 1보다 작으면 해가 낮을 때도 빨리 밝아짐) */
export const LIGHT = {
  sun: { night: 0.15, day: 3.2 }, // 예전 2.2
  hemi: { night: 0.1, day: 0.45, pow: 0.5, nightBoost: 0.06 }, // 예전 1.0 (pow 1)
  env: { night: 0.12, day: 0.4, pow: 0.5 }, // 예전 0.06 + 0.28 (방 조명 환경맵)
  rim: { night: 0.25, day: 0.25 }, // 예전 0.45
  amb: { night: 0.03, day: 0 }, // 예전 0.12
};

/** 한낮에 고른 빛(반구광 + 주변광)이 해의 몇 배인가: 작을수록 음영이 또렷함 */
export const fillRatio = (lv) => (lv.hemi + lv.amb) / lv.sun;

/**
 * @param o.daylight 0 밤 ~ 1 한낮 · o.nightK 0 낮 ~ 1 밤 · o.overcast 구름 0~1 · o.rainK 비 0~1 · o.flash 번개 0~
 * @returns { sun, hemi, env, rim, amb } 세기
 */
export function lightLevels({ daylight = 1, nightK = 0, overcast = 0, rainK = 0, flash = 0 } = {}) {
  const at = (k) => LIGHT[k].night + Math.pow(daylight, LIGHT[k].pow ?? 1) * LIGHT[k].day;
  return {
    sun: at('sun') * (1 - overcast * 0.8) * (1 - 0.35 * rainK),
    hemi: at('hemi') + nightK * LIGHT.hemi.nightBoost + flash * 2.5,
    env: at('env'),
    rim: at('rim'),
    amb: at('amb'),
  };
}
