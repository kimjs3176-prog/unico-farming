import test from 'node:test';
import assert from 'node:assert/strict';
import { townGlow, townGlowNow, townPool, TOWN_LIGHTS } from '../src/game/view/town_view.js';

test('새 마을: 낮에는 등·유리·바닥 빛이 꺼지고 밤이 깊을수록 밝아짐', () => {
  townGlow(0);
  assert.deepEqual(townGlowNow(), { lamp: 0, glass: 0, pool: 0 });
  townGlow(0.5); const half = townGlowNow();
  townGlow(1); const full = townGlowNow();
  for (const k of ['lamp', 'glass', 'pool']) assert.ok(half[k] > 0 && full[k] > half[k], k);
  townGlow(0);
});

test('새 마을: 불이 있는 건물만 바닥 빛이 있고, 정자는 돌바닥에도, 빛 판에는 법선이 있음', () => {
  assert.equal(townPool('tank'), null);
  for (const t of Object.keys(TOWN_LIGHTS)) {
    const p = townPool(t);
    assert.equal(p.children.length, t === 'pavilion' ? 2 : 1, t);
    for (const m of p.children) assert.ok(m.geometry.getAttribute('normal'), t);
  }
});
