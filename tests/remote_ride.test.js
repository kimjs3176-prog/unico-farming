// 다른 사람의 탈것 · 저장되는 성장 부스트 · 비 오는 날의 꿀
import test from 'node:test';
import assert from 'node:assert/strict';
import { encodeLook, decodeLook, COSTUME } from '../src/game/sim/costume.js';
import { TITLES } from '../src/game/sim/titles.js';
import { sanitizeLook } from '../server/rooms.js';
import { SmartFarmView } from '../src/game/view/smartfarm_view.js';
import { Bees } from '../src/game/view/bees.js';

const longest = (a) => a.reduce((x, y) => (x.length >= y.length ? x : y));

test('탄 탈것이 모습에 실려 서버를 거쳐도 그대로 오고, 가장 긴 모습도 48자에서 잘리지 않음', () => {
  for (const ride of ['tractor', 'bike', 'cart']) assert.equal(decodeLook(sanitizeLook(encodeLook({ ride }))).ride, ride);
  const big = encodeLook({ costume: longest(Object.keys(COSTUME)), hat: 'helmet', scarf: 'green', goggles: true, title: longest(TITLES.map((t) => t.id)), ride: 'tractor' });
  assert.equal(sanitizeLook(big), big);
  assert.equal(decodeLook(big).ride, 'tractor');
});

test('안 탔거나 이상한 탈것 값이면 예전 모습과 같음', () => {
  assert.equal(encodeLook({ ride: null }), '-.-.-.0.1');
  assert.equal(encodeLook({ ride: 'toString' }), '-.-.-.0.1');
  for (const x of ['x', '__proto__', 'constructor']) assert.equal(decodeLook(`-.-.-.0.1.-.${x}`).ride, undefined);
});

const smart = (o = {}) => Object.assign(Object.create(SmartFarmView.prototype), { t: 0, boostUntil: 0 }, o);
test('성장 부스트는 저장했다가 불러와도 남은 시간만큼 이어짐', () => {
  const saved = JSON.parse(JSON.stringify(smart({ t: 50, boostUntil: 130, boostMult: 2 }).toJSON()));
  const v = smart({ t: 3 });
  v.load(saved);
  assert.deepEqual([v.boostLeft, v.boostMult], [80, 2]);
});

test('부스트가 없거나 저장 값이 이상하면 켜지지 않고, 너무 큰 값은 한도까지만', () => {
  assert.equal(smart({ t: 9, boostUntil: 5 }).toJSON(), undefined);
  for (const bad of [undefined, null, {}, { left: 'x', mult: 2 }]) { const v = smart(); v.load(bad); assert.equal(v.boostLeft, 0); }
  const v = smart(); v.load({ left: 1e9, mult: 99 });
  assert.deepEqual([v.boostLeft, v.boostMult], [120, 2]);
});

function bees(weatherKind, daylight) {
  return Object.assign(Object.create(Bees.prototype), {
    game: { world: { daylight, weatherKind }, audio: { play() {} } }, t: 0, pos: new Float32Array(24),
    points: { geometry: { attributes: { position: {} } } }, hives: [{ x: 0, z: 0, honey: 0, label: { position: {} } }],
  });
}
const fill = (w, d) => { const b = bees(w, d); for (let i = 0; i < 60; i++) b.update(1, { x: 99, z: 99 }); return b.hives[0].honey; };
test('비·눈 오는 낮에도 꿀이 맑은 날의 절반 빠르기로 모이고, 밤에는 쉼', () => {
  const clear = fill('clear', 1);
  for (const w of ['rain', 'storm', 'snow']) assert.ok(Math.abs(fill(w, 1) - clear / 2) < 1e-9, w);
  assert.equal(fill('clear', 0), 0);
});

test('다른 사람의 자전거: 바라보는 쪽으로 가면 바퀴가 앞으로, 반대면 뒤로 구르고, 내리면 원래 모습으로', async () => {
  globalThis.document ||= { addEventListener() {}, createElement: () => ({ getContext: () => null }) };
  const THREE = await import('three');
  const { RemoteRide } = await import('../src/game/view/remote_ride.js');
  const scene = new THREE.Scene(), u = { group: new THREE.Group(), yaw: 0, facing: 0, moving: true };
  const r = new RemoteRide({ world: { scene } }, u, 'bike');
  r.pose(0.1, 4);
  assert.ok(r.spin > 0);
  const s = r.spin;
  r.pose(0.1, -2);
  assert.ok(r.spin < s);
  assert.equal(u.moving, false, '걷지 않고 앉아 감');
  assert.ok(u.floorY > 0.5 && u.group.scale.x < 1);
  assert.ok(r.model.position.z > u.group.position.z, '안장은 차체 가운데보다 뒤');
  r.dispose();
  assert.deepEqual([scene.children.length, u.floorY, u.group.scale.x, u.pedalPhase], [0, null, 1, null]);
});

test('다른 사람이 앞으로 가면 앞(+), 뒤로 가면 뒤(-) 빠르기를 탈것에 넘김', async () => {
  globalThis.window ||= { addEventListener() {} };
  const { Net } = await import('../src/game/net.js');
  for (const [z, sign] of [[2, 1], [-2, -1]]) {
    const got = [], unico = { group: { position: { x: 0, z: 0 } }, yaw: 0, update() {} };
    const n = Object.assign(Object.create(Net.prototype), { game: { world: { inSwimWater: () => false }, followCam: {} }, remote: new Map([[1, { unico, target: { x: 0, z }, ride: { pose: (dt, v) => got.push(v) } }]]) });
    Object.defineProperty(n, 'connected', { value: false });
    n.update(0.05);
    assert.equal(Math.sign(got[0]), sign);
  }
});
