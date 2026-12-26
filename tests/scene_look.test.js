// 풍경 고침: 논 벼 화면 밖 판정 · 건물 등급 겉모습 · 방 안 카메라
import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { readFileSync } from 'node:fs';

globalThis.document ||= { addEventListener() {}, createElement: () => ({ getContext: () => null, style: {} }) };
globalThis.window ||= { addEventListener() {} };

test('벼를 원점에 둔 채 한 번 그린 뒤 자리를 놓아도, 화면 밖 판정 공이 논을 감쌈', async () => {
  const { RiceView } = await import('../src/game/view/rice_view.js');
  const { LAYOUT } = await import('../src/game/world.js');
  const { RiceSim } = await import('../src/game/sim/rice.js');
  const P = LAYOUT.paddy, n = P.cols * P.rows, C = 200;
  const im = () => { const m = new THREE.InstancedMesh(new THREE.SphereGeometry(0.1), new THREE.MeshBasicMaterial(), C * n); m.computeBoundingSphere(); return m; };
  const v = Object.assign(Object.create(RiceView.prototype), { sim: new RiceSim(n), riceMesh: im(), panicleMesh: im(), weedMesh: im() });
  const soilMat = { dry: new THREE.Color(), tilled: new THREE.Color() };
  v.paddies = Array.from({ length: n }, (_, i) => ({
    x: P.x0 + 2 + (i % P.cols) * (P.size + P.bund), z: P.z0 + 2 + Math.floor(i / P.cols) * (P.size + P.bund), soil: { material: { color: new THREE.Color() } }, soilMat,
    jitter: Array.from({ length: C }, () => [0, 0, 0, 1]), weeds: Array.from({ length: 5 }, () => [0, 0]),
  }));
  v.refresh();
  for (const m of [v.riceMesh, v.panicleMesh, v.weedMesh]) for (const p of v.paddies) assert.ok(m.boundingSphere.containsPoint(new THREE.Vector3(p.x, 0.1, p.z)));
});

test('등급 설명대로: 방앗간 ★2 새로 칠한 날개·★3 금빛 날개, 온실 ★2 화단·★3 풍향계', async () => {
  const { tierLook } = await import('../src/game/view/town_view.js');
  const mill = new THREE.Group();
  for (let k = 0; k < 4; k++) { const b = new THREE.Mesh(new THREE.BoxGeometry(1, 1, 1), new THREE.MeshBasicMaterial()); b.name = 'panel'; mill.add(b); }
  const cols = (t) => { tierLook('mill', mill, t); return new Set(mill.children.map((b) => b.material.color.getHex())); };
  assert.equal(cols(1).size, 1);
  assert.equal(cols(2).size, 2);
  assert.deepEqual([...cols(3)], [0xfac03e]);
  const g = new THREE.Group(), size = (t) => { tierLook('glasshouse', g, t); let n = 0; g.traverse((o) => { if (o.isMesh) n++; }); return n; };
  assert.equal(size(1), 0);
  const two = size(2);
  assert.ok(two > 0 && size(3) > two);
  assert.equal(size(3), size(3), '다시 맞춰도 겹쳐 붙지 않음');
});

test('방 안에서는 카메라가 방 가운데 쪽을 보고, 나오면 유니코를 봄', async () => {
  const { FollowCamera } = await import('../src/game/camera.js');
  const cam = new FollowCamera(new THREE.PerspectiveCamera(50, 1), {}), pos = new THREE.Vector3(3, 0, 0);
  cam.room = { x: 0, z: 0, k: 0.8 };
  cam.update(0.016, null, pos);
  assert.ok(Math.abs(cam.look.x - 0.6) < 1e-6);
  cam.room = null;
  cam.update(0.016, null, pos);
  assert.ok(Math.abs(cam.look.x - 3) < 1e-6);
});

test('소품들이 재질 하나를 함께 써도 나무색 셰이더는 한 번만 붙음 (눈 셰이더를 덮어쓰지 않게)', () => {
  assert.match(readFileSync(new URL('../src/game/assets.js', import.meta.url), 'utf8'), /'hexagons_medieval' && !m\.userData\.enhanced/);
});
