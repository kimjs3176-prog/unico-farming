// 그리기 횟수·끊김 줄이기: 탈것 부품 묶기 · 그림 미리 올리기 · 집 셰이더 미리 준비
import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';

globalThis.document ||= { addEventListener() {}, createElement: () => ({ getContext: () => null, style: {} }) };
globalThis.window ||= { addEventListener() {} };
const { makeBike, makeCart } = await import('../src/game/view/ride_models.js');
const { GameGfx } = await import('../src/game/game_gfx.js');

const CART_DRAWS = 9, BIKE_DRAWS = 8;
const meshes = (g) => { const l = []; g.traverse((o) => { if (o.isMesh) l.push(o); }); return l; };
const names = (g) => { const l = []; g.traverse((o) => { if (/^(Wheel|Steer|Bell)/.test(o.name)) l.push(o.name); }); return l.sort(); };

test('카트·자전거는 부품을 묶어 그리기 횟수가 적고, 바퀴·조향·종은 따로 남음', () => {
  const cart = makeCart(), bike = makeBike();
  assert.ok(meshes(cart).length <= CART_DRAWS, `카트 ${meshes(cart).length}`);
  assert.ok(meshes(bike).length <= BIKE_DRAWS, `자전거 ${meshes(bike).length}`);
  assert.deepEqual(names(cart), ['SteerL', 'SteerR', 'SteerWheel', 'WheelBL', 'WheelBR', 'WheelFL', 'WheelFR']);
  assert.deepEqual(names(bike), ['Bell', 'SteerF', 'WheelB', 'WheelF']);
  for (const m of [...meshes(cart), ...meshes(bike)]) assert.ok(m.castShadow);
});

test('바퀴 그림은 바퀴 묶음 안에 남아 함께 구름', () => {
  for (const g of [makeCart(), makeBike()]) g.traverse((o) => { if (/^Wheel/.test(o.name)) assert.ok(meshes(o).length >= 1, o.name); });
});

test('보이는 물체의 그림만 한 번씩 쉬는 동안 올림', async () => {
  const tex = () => { const t = new THREE.Texture({ width: 2, height: 2 }); t.needsUpdate = true; return t; };
  const scene = new THREE.Scene(), a = tex(), hidden = tex(), add = (map, visible = true) => { const m = new THREE.Mesh(new THREE.BoxGeometry(), new THREE.MeshBasicMaterial({ map })); m.visible = visible; scene.add(m); };
  add(a); add(a); add(hidden, false); add(null);
  const up = [], jobs = [];
  globalThis.requestIdleCallback = (f) => jobs.push(f);
  GameGfx.uploadTextures.call({ renderer: { initTexture: (t) => up.push(t) }, world: { scene } });
  assert.equal(up.length, 0, '바로 하지 않음');
  while (jobs.length) jobs.shift()();
  delete globalThis.requestIdleCallback;
  assert.deepEqual(up, [a]);
});

test('집 셰이더 준비는 창·대화가 열려 있으면 미루고, 조용하면 한 번 함', () => {
  let n = 0;
  const g = { _warmedDeferred: true, ui: { panel: {} }, home: { _warmRoom: () => n++ } }, real = globalThis.setTimeout, wait = [];
  globalThis.setTimeout = (f) => wait.push(f);
  g.warmHome = GameGfx.warmHome;
  try { g.warmHome(); assert.equal(n, 0); g.ui.panel = null; wait.shift()(); } finally { globalThis.setTimeout = real; }
  assert.equal(n, 1);
});
