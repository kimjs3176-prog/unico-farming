import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import * as THREE from 'three';
import { Scenery } from '../src/game/scenery.js';
import { horizonMix, skyConvert, starRise } from '../src/game/sim/tod.js';

const DAY = 1, SUNSET = 0.6, NIGHT = 0;
/** 하늘 색만 계산하는 가벼운 Scenery (장면을 만들지 않음). 그림자용 해는 밤에도 지평선 바로 아래에 머묾 */
function skyAt(daylight, world = {}, cloud = 0) {
  const V = (x) => ({ value: x }), C = () => V(new THREE.Color());
  const s = Object.assign(Object.create(Scenery.prototype), {
    windUniform: V(0), windStrength: V(0), waterUniform: V(0),
    t: 0, world, clouds: [], cloudMats: [], sky: new THREE.Object3D(),
    skyUniforms: { top: C(), horizon: C(), bottom: C(), sunDir: V(new THREE.Vector3()), sunColor: C(), glow: C(), dusk: V(0), night: V(0), conv: V(0), day: V(0), cloudy: V(0), time: V(0) },
  });
  s.update(0.016, daylight, new THREE.Vector3(40, daylight > 0.6 ? 70 : -4, 35), { cloud, precip: 0, fog: 0, wind: 0 });
  return s.skyUniforms;
}

test('한밤: 노을 분홍이 남지 않고 별이 다 떠 있으며 하늘이 남색', () => {
  const u = skyAt(NIGHT);
  assert.equal(u.dusk.value, 0);
  assert.equal(u.night.value, 1);
  assert.ok(u.horizon.value.b > u.horizon.value.r * 2, '파랑이 빨강보다 뚜렷이 큼');
  assert.equal(u.conv.value, 1);
});

test('한낮: 별이 없고 하늘 색 변환도 없음 (낮 하늘은 그대로)', () => {
  const u = skyAt(DAY);
  assert.equal(u.night.value, 0);
  assert.equal(u.conv.value, 0);
});

test('안개와 하늘의 지평선 섞기: 밤 0 → 해 질 녘 노을 1 → 낮 1, 별은 해가 진 뒤에 뜸', () => {
  assert.deepEqual({ ...horizonMix(NIGHT) }, { dusk: 0, day: 0 });
  assert.deepEqual({ ...horizonMix(SUNSET) }, { dusk: 1, day: 0 });
  assert.deepEqual({ ...horizonMix(DAY) }, { dusk: 1, day: 1 });
  assert.equal(starRise(SUNSET), 0);
  assert.ok(starRise(0.1) > 0 && starRise(0.1) < 0.5);
  assert.ok(skyConvert(SUNSET) > 0.5);
  assert.equal(skyConvert(DAY, 0.2), 0, '구름 조금인 낮은 그대로');
  assert.equal(skyConvert(DAY, 0.9), 1, '비 오는 낮은 회색 하늘');
});

test('구름 낀 한낮: 밝기가 낮아져도 하늘이 노을빛으로 물들지 않음', () => {
  const OVERCAST_DAY = 0.65;
  const u = skyAt(OVERCAST_DAY, { clearDay: DAY }, 0.9);
  assert.ok(u.horizon.value.b >= u.horizon.value.r, '지평선이 주황이 아님');
  assert.ok(u.top.value.b > u.top.value.r);
});

test('뭉게구름: 한낮엔 흰색(day 1), 노을·밤엔 하늘빛을 따름(day 0), 덩이 수는 정수라 한 바퀴 이음새가 없음', () => {
  assert.equal(skyAt(DAY).day.value, 1);
  assert.equal(skyAt(SUNSET).day.value, 0);
  assert.equal(skyAt(NIGHT).day.value, 0);
  const calls = [...readFileSync(new URL('../src/game/scenery.js', import.meta.url), 'utf8').matchAll(/= puff\(d, ([\d.]+),/g)];
  assert.ok(calls.length >= 2);
  for (const [, n] of calls) assert.ok(Number.isInteger(Number(n)), n);
});
