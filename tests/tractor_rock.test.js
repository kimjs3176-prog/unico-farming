// 트랙터 밭 바위: 앞키를 계속 누르고 있어도 바위를 조금씩 밀고 넘어가지 않음 (12-12 검토에서 찾은 버그)
import test from 'node:test';
import assert from 'node:assert/strict';
import { FreeField, Vehicle, rockBlock, ROCK_REACH } from '../src/game/sim/tractor.js';

const CELL = 2.4, ROCK_C = 5, ROCK_R = 5;
const ROCK_Z0 = ROCK_R * CELL; // 바위 칸이 시작하는 z (12m)
/** 앞키를 이만큼(초) 누르고 있어도 막혀 있어야 함 */
const HOLD_SECONDS = 20;

function drive(seconds, throttle = 1) {
  const F = new FreeField(10, 10, CELL, 0, 0, [[ROCK_C, ROCK_R]]);
  const v = new Vehicle((ROCK_C + 0.5) * CELL, 5, 0); // 바위 칸 한가운데 줄, +z 쪽을 봄
  let maxZ = v.z, hits = 0, nudges = 0;
  for (let t = 0; t < seconds; t += 1 / 60) {
    const px = v.x, pz = v.z;
    v.step(1 / 60, throttle, 0);
    const r = rockBlock(F, v);
    if (r) { v.x = px; v.z = pz; if (r === 'hit') hits++; else nudges++; }
    maxZ = Math.max(maxZ, v.z);
  }
  return { maxZ, hits, nudges };
}

test('앞키를 20초 누른 채 바위로 가도 바위 칸 앞에서 멈춰 넘어가지 않음', () => {
  const { maxZ } = drive(HOLD_SECONDS);
  assert.ok(maxZ < ROCK_Z0 - ROCK_REACH + 0.2, `가장 멀리 간 z ${maxZ.toFixed(2)} (바위 칸 시작 ${ROCK_Z0})`);
});

test('처음 세게 부딪힐 때만 쾅(hit) 한 번, 그 뒤 계속 미는 것은 조용히 막힘(nudge)', () => {
  const { hits, nudges } = drive(HOLD_SECONDS);
  assert.equal(hits, 1);
  assert.ok(nudges > 0, `nudge ${nudges}`);
});

test('바위가 없는 쪽이나 서 있을 때는 막지 않음', () => {
  const F = new FreeField(10, 10, CELL, 0, 0, [[ROCK_C, ROCK_R]]);
  const v = new Vehicle((ROCK_C + 0.5) * CELL, ROCK_Z0 - 1, Math.PI); // 바위를 등지고 섬
  assert.equal(rockBlock(F, v), null, '서 있음');
  v.speed = 2;
  assert.equal(rockBlock(F, v), null, '바위 반대쪽으로 감');
  assert.equal(v.speed, 2, '속도 그대로');
  v.speed = -0.5; // 후진 → 뒤(바위 쪽) 검사
  assert.equal(rockBlock(F, v), 'nudge');
  assert.equal(v.speed, 0);
});
