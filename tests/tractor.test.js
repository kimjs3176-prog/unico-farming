import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { World } from '../src/game/world.js';
import { Vehicle, RIDE_SPECS, rideGrip } from '../src/game/sim/tractor.js';

/** 장애물 판정만 쓰는 가짜 월드 (렌더링·에셋 없이) */
const fakeWorld = (obstacles) => ({ waters: [], boxes: [], obstacles, resolveCollision: World.prototype.resolveCollision });

test('운전 중인 트랙터(반지름 0 장애물)는 자기 자신에게 튕겨 나가지 않음 — 급발진 방지', () => {
  const v = new Vehicle(28.5, 17, -Math.PI / 2);
  const self = { x: v.x, z: v.z, r: 0 };
  const w = fakeWorld([self]);
  let maxJump = 0;
  for (let i = 0; i < 120; i++) {
    const px = v.x, pz = v.z;
    v.step(1 / 60, 1, 0);
    const next = new THREE.Vector3(v.x, 0, v.z);
    w.resolveCollision(next, 1.4);
    v.x = next.x; v.z = next.z;
    self.x = v.x; self.z = v.z;
    maxJump = Math.max(maxJump, Math.hypot(v.x - px, v.z - pz));
  }
  // 한 프레임 이동은 최고 속도(5.5m/s) × 1/60 ≈ 0.09m 를 넘지 않아야 함
  assert.ok(maxJump < 0.1, `한 프레임에 ${maxJump.toFixed(2)}m 튐`);
});

test('트랙터 출발은 부드러움: 0.3초 안에 0.5m/s 미만, 2초 뒤 3m/s 이상', () => {
  const v = new Vehicle(0, 0, 0);
  for (let t = 0; t < 0.3; t += 1 / 60) v.step(1 / 60, 1, 0);
  assert.ok(v.speed < 0.5, `0.3초에 ${v.speed.toFixed(2)}`);
  for (let t = 0.3; t < 2; t += 1 / 60) v.step(1 / 60, 1, 0);
  assert.ok(v.speed > 3, `2초에 ${v.speed.toFixed(2)}`);
});

test('켜진 장애물(반지름 > 0)은 여전히 밀어냄', () => {
  const w = fakeWorld([{ x: 0, z: 0, r: 1 }]);
  const n = new THREE.Vector3(0.5, 0, 0);
  w.resolveCollision(n, 0.5);
  assert.ok(Math.hypot(n.x, n.z) >= 1.5 - 1e-6);
});

test('트랙터·카트: 반대 페달은 바로 브레이크, 정지 후 계속 누를 때만 후진', () => {
  for (const spec of [RIDE_SPECS.tractor, RIDE_SPECS.cart]) {
    const v = new Vehicle(0, 0, 0, spec), dt = 1 / 60;
    for (let i = 0; i < 180; i++) v.step(dt, 1, 0);
    const before = v.speed;
    v.step(dt, -1, 0);
    assert.equal(v.braking, true);
    assert.equal(v.pedal, 0);
    assert.ok(v.speed < before);
    for (let j = 0; j < 90 && v.speed > 0; j++) v.step(dt, -1, 0);
    assert.equal(v.speed, 0);
    for (let j = 0; j < 10; j++) v.step(dt, -1, 0);
    assert.equal(v.speed, 0, '정지 직후 후진하지 않음');
    for (let j = 0; j < 45; j++) v.step(dt, -1, 0);
    assert.ok(v.speed < -0.25, '계속 누르면 부드럽게 후진');
    v.resetDrive();
    assert.deepEqual([v.speed, v.steer, v.pedal, v.braking], [0, 0, 0, false]);
  }
});

test('자전거: 페달에서 손 브레이크로 바꾸면 페달 힘이 즉시 끊어짐', () => {
  const v = new Vehicle(0, 0, 0, RIDE_SPECS.bike);
  for (let i = 0; i < 110; i++) v.step(1 / 60, 1, 0.4);
  const crank = v.crank, speed = v.speed;
  v.step(1 / 60, -1, 0);
  assert.ok(v.speed < speed && v.braking);
  assert.equal(v.pedal, 0);
  assert.equal(v.pushing, false);
  assert.equal(v.crank, crank);
  assert.notEqual(v.lean, 0);
  v.resetDrive();
  assert.equal(v.lean, 0);
  assert.equal(v.crank, 0);
});

test('조향·가속 유지 후 손을 떼면 부드럽게 복귀하고 화면 주사율 차이가 작음', () => {
  const run = (spec, hz) => {
    const v = new Vehicle(0, 0, 0, spec);
    for (let i = 0; i < hz * 2; i++) v.step(1 / hz, 1, 1);
    const turned = v.steer;
    for (let i = 0; i < hz / 2; i++) v.step(1 / hz, 0, 0);
    assert.ok(Math.abs(v.steer) < Math.abs(turned) * 0.1);
    return v;
  };
  for (const spec of Object.values(RIDE_SPECS)) {
    const low = run(spec, 30), high = run(spec, 120);
    assert.ok(Math.abs(low.speed - high.speed) < 0.2);
    assert.ok(Math.abs(low.heading - high.heading) < 0.09);
  }
});

test('충돌 해소로 단지 옆으로 밀렸다면 전진 속도를 이어 가지 않음', () => {
  assert.equal(rideGrip(0, 0.15, 0.1, 0), 0);
  assert.equal(rideGrip(0, 0.15, 0.12, 0.075), 0.5);
  assert.equal(rideGrip(0, 0.15, 0.15, -0.022), 0);
  assert.equal(rideGrip(0, 0.15, 0.015, 0.25), 1);
});
