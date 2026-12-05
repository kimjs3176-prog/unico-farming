// 시간대별 빛 세기 (src/game/lighting.js)
import test from 'node:test';
import assert from 'node:assert/strict';
import { lightLevels, fillRatio, LIGHT } from '../src/game/lighting.js';
import { skyEnvColor, SKY_ENV } from '../src/game/sky_env.js';

/** 예전 한낮 고른 빛 비율 (반구광 1.1 + 주변광 0.15) / 해 2.35 ≈ 0.53 → 절반 아래로 */
const FILL_RATIO_MAX = 0.25;
/** 예전 밤 값 (폰에서 읽히는 밝기): 해 0.15 · 반구광 0.16 */
const OLD_NIGHT = { sun: 0.15, hemi: 0.16 };

test('한낮: 고른 빛(반구광+주변광)이 해의 1/4 아래 → 밝은 쪽·어두운 쪽이 생김', () => {
  const lv = lightLevels({ daylight: 1 });
  assert.ok(fillRatio(lv) < FILL_RATIO_MAX, `비율 ${fillRatio(lv).toFixed(3)}`);
  assert.equal(lv.amb, LIGHT.amb.night, '한낮에도 흰 주변광은 밤 바탕값만');
});

test('밤: 해·반구광은 예전 값 그대로 (폰에서 읽히게), 환경광은 조금 더', () => {
  const lv = lightLevels({ daylight: 0, nightK: 1 });
  assert.equal(lv.sun, OLD_NIGHT.sun);
  assert.ok(Math.abs(lv.hemi - OLD_NIGHT.hemi) < 1e-9, `반구광 ${lv.hemi}`);
  assert.equal(lv.env, LIGHT.env.night);
});

test('해가 낮을 때(daylight 0.3): 반구광·환경광은 제곱근 곡선이라 한낮 몫의 절반 넘게', () => {
  const lv = lightLevels({ daylight: 0.3 });
  const share = (lv.hemi - LIGHT.hemi.night) / LIGHT.hemi.day;
  assert.ok(share > 0.5, `반구광 몫 ${share.toFixed(2)}`);
});

test('구름·비는 해만 줄이고, 번개는 반구광을 번쩍', () => {
  const clear = lightLevels({ daylight: 1 }), rain = lightLevels({ daylight: 1, overcast: 1, rainK: 1 });
  assert.ok(Math.abs(rain.sun - clear.sun * 0.2 * 0.65) < 1e-9, `비 해 ${rain.sun}`);
  assert.equal(rain.hemi, clear.hemi);
  assert.equal(lightLevels({ daylight: 1, flash: 1 }).hemi, clear.hemi + 2.5);
});

test('하늘 환경맵: 위는 파랗고, 지평선이 가장 밝고, 아래는 어두운 풀빛', () => {
  const lum = ([r, g, b]) => 0.2126 * r + 0.7152 * g + 0.0722 * b;
  assert.deepEqual(skyEnvColor(1).map((v) => +v.toFixed(6)), SKY_ENV.zenith);
  assert.deepEqual(skyEnvColor(0), SKY_ENV.horizon);
  assert.deepEqual(skyEnvColor(-1).map((v) => +v.toFixed(6)), SKY_ENV.ground);
  const up = skyEnvColor(1);
  assert.ok(up[2] > up[0], '위는 파랑');
  assert.ok(lum(skyEnvColor(0)) > lum(up) && lum(up) > lum(skyEnvColor(-1)) * 2, '지평선 > 위 > 아래');
});
