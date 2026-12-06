// 밤 가로등 색: 밤 화면 색 보정(푸른 색조·낮은 채도)이 가로등 불빛까지 푸르스름한 흰빛으로 바꾸던 버그 (12-06)
import test from 'node:test';
import assert from 'node:assert/strict';
import { gradePost } from '../src/game/surface.js';
import { timeOfDay, nightKeep } from '../src/game/sim/tod.js';

/** 밤 가로등 불빛(밝은 주황)이 보정 뒤에도 따뜻해야 함: 빨강 ÷ 파랑 이 이 값 이상 */
const LAMP_WARM_MIN = 1.5;
/** 어두운 밤 땅·하늘은 그대로 푸르게: 파랑 ÷ 빨강 이 이 값 이상 */
const NIGHT_BLUE_MIN = 1.2;

function nightUniforms() {
  const tod = timeOfDay(1 / 24); // 새벽 1시
  return { contrast: 1.07, saturation: tod.sat, warmth: tod.warmth, tint: tod.tint, keep: nightKeep(tod) };
}

test('밤: 밝은 주황 가로등 불빛은 색 보정 뒤에도 따뜻한 주황으로 남음', () => {
  const lamp = gradePost([1.0, 0.78, 0.5], nightUniforms());
  const warm = lamp[0] / lamp[2];
  assert.ok(warm >= LAMP_WARM_MIN, `가로등 빨강/파랑 ${warm.toFixed(2)} (${lamp.map((v) => v.toFixed(2))})`);
});

test('밤: 어두운 땅·하늘은 예전처럼 푸른 밤빛', () => {
  const ground = gradePost([0.12, 0.14, 0.16], nightUniforms());
  assert.ok(ground[2] / ground[0] >= NIGHT_BLUE_MIN, `땅 파랑/빨강 ${(ground[2] / ground[0]).toFixed(2)}`);
});

test('낮·노을: 불빛 지키기가 꺼져 색 보정 결과는 예전 식과 같음', () => {
  const tod = timeOfDay(12 / 24);
  assert.equal(nightKeep(tod), 0, '낮엔 불빛 지키기 없음');
  assert.equal(nightKeep(timeOfDay(18 / 24)), 0, '노을에도 없음 (노을 주황 색조는 밝은 곳까지 그대로)');
  const u = { contrast: 1.07, saturation: tod.sat, warmth: tod.warmth, tint: tod.tint };
  assert.deepEqual(gradePost([0.9, 0.85, 0.7], { ...u, keep: nightKeep(tod) }), gradePost([0.9, 0.85, 0.7], u));
});
