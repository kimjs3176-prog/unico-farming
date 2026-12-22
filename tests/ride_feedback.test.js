import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { FreeField, Vehicle, RIDE_SPECS, resolvedWheelSpin } from '../src/game/sim/tractor.js';
import { RideView, RIDES, makeFurrowGeometry, rideStatus, PLOW_COIN, UNPLOWED, PLOWED } from '../src/game/view/ride_view.js';

test('바퀴: 바위에서는 멈추고, 벽을 스칠 땐 주행 방향으로 굴러간 만큼만 회전', () => {
  assert.equal(resolvedWheelSpin(6, 6.2, 0, 0.2, 0.1, 0), 6);
  assert.equal(resolvedWheelSpin(6, 6.2, 0, 0.2, 0.1, 0.1), 6.1);
  assert.equal(resolvedWheelSpin(6, 5.8, 0, -0.2, 0, -0.2), 5.8);
});

test('자전거는 잔속도에서도 제동 후 완전히 멈췄다가 후진하고, 떼면 전환 대기가 풀림', () => {
  const v = new Vehicle(0, 0, 0, RIDE_SPECS.bike);
  v.speed = 0.04;
  v.step(1 / 60, -1, 0);
  assert.equal(v.speed, 0);
  assert.equal(v.z, 0);
  assert.equal(v.shiftWaiting, true);
  v.step(1 / 60, 0, 0);
  assert.equal(v.shiftWaiting, false);
  for (let i = 0; i < 20; i++) v.step(1 / 60, -1, 0);
  assert.equal(v.speed, 0);
  for (let i = 0; i < 6; i++) v.step(1 / 60, -1, 0);
  assert.ok(v.speed < -0.05);
});

test('운전 안내: 트랙터·자전거·카트 모두 제동과 후진을 구분하고 바위 안내를 우선', () => {
  for (const ride of RIDES) {
    const status = (v, more = {}) => rideStatus({ ride, v, touch: true, ...more });
    assert.match(status({ speed: 1, braking: true }), /제동 중/);
    assert.match(status({ speed: 0, shiftWaiting: true }), /방향 전환 대기/);
    assert.match(status({ speed: -1 }), /후진 중/);
    assert.match(status({ speed: 0 }, { rock: true }), /바위 막힘/);
  }
});

test('흙고랑에는 위를 향한 면만 있으며, 주행 방향을 따르고 재성장 시 사라짐', () => {
  const geo = makeFurrowGeometry(2);
  assert.equal(geo.attributes.position.count, 36);
  for (let i = 0; i < 36; i++) assert.ok(geo.attributes.normal.getY(i) > 0);
  const view = Object.create(RideView.prototype);
  view.field = new FreeField(2, 1, 2, 6, 14);
  view._furrowMatrix = new THREE.Matrix4();
  const matrix = new THREE.Matrix4();
  view.furrows = { setMatrixAt: (i, m) => { assert.equal(i, 1); matrix.copy(m); } };
  view._setFurrow(1, Math.PI / 2);
  assert.ok(Math.abs(new THREE.Vector3(0, 0, 1).transformDirection(matrix).x) > 0.99);
  assert.deepEqual(new THREE.Vector3().setFromMatrixPosition(matrix).toArray(), [9, 0.034, 15]);
  view._setFurrow(1, null);
  assert.deepEqual(new THREE.Vector3().setFromMatrixScale(matrix).toArray(), [0, 0, 0]);
});

test('바위로 거부된 이동은 보상이나 고랑을 만들지 않고 유효한 밭만 한 번 갈림', () => {
  const view = Object.create(RideView.prototype);
  let coins = 0, furrows = 0;
  Object.assign(view, {
    field: new FreeField(2, 6, 2, 0, 0, [[0, 3]]),
    plowDown: true, t: 1,
    cells: { setColorAt() {}, instanceColor: {} },
    furrows: { instanceMatrix: {} },
    game: { audio: { play() {} }, ui: { toast() {} }, fx: { burst() {} }, economy: { earn: n => { coins += n; } }, onEvent() {} },
  });
  view._setFurrow = () => { furrows++; };
  const input = { justPressed: () => false };
  const v = new Vehicle(1, 5.1, 0);
  v.speed = 2;
  assert.equal(view._plow(input, v), true);
  assert.equal(coins, 0);
  assert.equal(furrows, 0);
  v.x = 3; v.speed = 2;
  assert.equal(view._plow(input, v), false);
  assert.equal(view._plow(input, v), false);
  assert.equal(coins, PLOW_COIN);
  assert.equal(furrows, 1);
});

test('트랙터 밭: 칸 색이 재질 색과 겹쳐 곱해지지 않고, 갈면 더 짙어짐', () => {
  const make = RideView.prototype._make;
  RideView.prototype._make = () => null; // 탈것 모델 없이 밭만
  try {
    const world = { scene: new THREE.Scene() };
    const view = new RideView({ world, assets: { clone: () => new THREE.Group() }, player: {} });
    assert.equal(view.cellMat.color.getHexString(), 'ffffff', '재질은 흰색이어야 칸 색 그대로 보임');
    const seen = new THREE.Color();
    view.cells.getColorAt(0, seen);
    assert.equal(seen.getHexString(), UNPLOWED.getHexString());
    assert.ok(UNPLOWED.r > PLOWED.r && UNPLOWED.g > PLOWED.g, '간 흙이 더 짙음');
  } finally { RideView.prototype._make = make; }
});
