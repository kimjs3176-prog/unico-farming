// 하루 빛 세기: 맑은 낮엔 해가 채움 빛보다 충분히 세야 그림자가 보임 (12-06 그림자가 안 보이던 버그)
import test from 'node:test';
import assert from 'node:assert/strict';
import { lightLevels } from '../src/game/sim/light_levels.js';

/** 맑은 낮: 해 ÷ (하늘빛 + 환경광 + 역광) 이 이 값 이상이어야 그림자 진 땅이 눈에 띄게 어두움 (예전 1.10 → 그림자 7%) */
const SUN_FILL_MIN = 1.4;
const ratio = (l) => l.sun / (l.hemi + l.env + l.rim);
// 고치기 전 식 (흐린 날·밤은 이 값과 같아야 함)
const old = ({ daylight, overcast = 0, rainK = 0, nightK = 0, flash = 0 }) => ({
  sun: (0.15 + daylight * 2.2) * (1 - overcast * 0.8) * (1 - 0.35 * rainK),
  hemi: 0.1 + daylight * 1.0 + nightK * 0.06 + flash * 2.5,
  env: 0.06 + daylight * 0.28,
  rim: 0.25 + daylight * 0.45,
});

test('맑은 한낮: 해가 채움 빛의 1.4배 이상이라 그림자가 보임', () => {
  const l = lightLevels({ daylight: 1, overcast: 0 });
  assert.ok(ratio(l) >= SUN_FILL_MIN, `해/채움 ${ratio(l).toFixed(2)}`);
});

test('맑은 한낮: 전체 빛(해+채움)은 예전보다 많이 줄지 않음 (90% 이상)', () => {
  const sum = (l) => l.sun + l.hemi + l.env + l.rim;
  const r = sum(lightLevels({ daylight: 1 })) / sum(old({ daylight: 1 }));
  assert.ok(r >= 0.9 && r <= 1.1, `전체 빛 비율 ${r.toFixed(3)}`);
});

test('완전히 흐린 날과 밤은 예전 빛 세기 그대로', () => {
  for (const s of [{ daylight: 0.65, overcast: 1 }, { daylight: 0, nightK: 1 }, { daylight: 0.65, overcast: 1, rainK: 1, flash: 0.5 }]) {
    const a = lightLevels(s), b = old(s);
    for (const k of ['sun', 'hemi', 'env', 'rim']) assert.ok(Math.abs(a[k] - b[k]) < 1e-9, `${JSON.stringify(s)} ${k}: ${a[k]} ≠ ${b[k]}`);
  }
});

test('out 객체를 넘기면 그 객체를 채워 돌려줌 (매 프레임 새 객체 없음)', () => {
  const out = {};
  assert.equal(lightLevels({ daylight: 0.5 }, out), out);
  assert.equal(typeof out.sun, 'number');
});
