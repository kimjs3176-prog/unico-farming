// 구운 음영: 땅 음영 그림(C++ 로 구움)을 쓸지 말지와, 나무 묶음에 구워 넣은 정점 음영(Blender 로 구움)
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { NodeIO } from '@gltf-transform/core';
import { ALL_EXTENSIONS } from '@gltf-transform/extensions';
import { MeshoptDecoder } from 'meshoptimizer';
import { aoKeyStart, aoKeyAdd, aoKeyText, groundAoUsable, AO_MOVERS } from '../src/game/sim/ground_ao.js';
import { GROUND_AO } from '../src/game/ground_ao_meta.js';

/** 그림 파일 크기 상한 (KB): 첫 접속 때 한 번 받는 파일이라 작게 유지 */
const MAX_PNG_KB = 260;
/** 정점 음영을 구운 뒤 나무 묶음 파일 크기 상한 (KB) */
const MAX_NATURE_KB = 720;
/** 건물·소품 정점 밝기 평균의 하한: 이보다 어두우면 벽 전체가 칙칙해 보임 (처음 구웠을 때 0.68 → 본청 흰 벽이 회색이 됐음) */
const BUILDING_MEAN_MIN = 0.8;
const BUILDINGS = ['q_farm', 'k_props', 'market', 'koat_hq', 'booth', 'dock', 'thresher'];
/** 줄기·바위 정점 밝기 평균의 범위: 너무 밝으면 굽지 않은 것, 너무 어두우면 전체가 칙칙해짐 */
const TRUNK_MEAN = [0.55, 0.97];

const key = (items) => items.reduce((k, it) => aoKeyAdd(k, ...it), aoKeyStart());
const farm = [['barn', 20, -13, 0, 1], ['tree_1', -30, -20, 1.2, 0.9]];
const image = {};

test('같은 배치로 열쇠를 만들면 → 언제나 같은 열쇠', () => {
  assert.equal(aoKeyText(key(farm)), aoKeyText(key(farm)));
  assert.match(aoKeyText(key(farm)), /^[0-9a-f]{8}$/);
});

test('건물을 1m 옮기거나 돌리거나 키우면 → 열쇠가 달라짐', () => {
  const base = aoKeyText(key(farm));
  assert.notEqual(aoKeyText(key([['barn', 21, -13, 0, 1], farm[1]])), base);
  assert.notEqual(aoKeyText(key([['barn', 20, -13, 0.5, 1], farm[1]])), base);
  assert.notEqual(aoKeyText(key([['barn', 20, -13, 0, 1.2], farm[1]])), base);
  assert.notEqual(aoKeyText(key([['silo', 20, -13, 0, 1], farm[1]])), base);
});

test('자리가 1cm 만 달라지면 → 열쇠는 그대로 (계산 오차로 그림이 꺼지지 않게)', () => {
  assert.equal(aoKeyText(key([['barn', 20.01, -13, 0, 1], farm[1]])), aoKeyText(key(farm)));
});

test('구울 때와 배치가 같고 그림이 받아졌으면 → 구운 그림을 씀', () => {
  const k = key(farm);
  assert.equal(groundAoUsable({ key: aoKeyText(k), extent: 132 }, k, image), true);
});

test('배치가 바뀌었는데 다시 굽지 않았으면 → 구운 그림을 쓰지 않음 (둥근 얼룩으로 대신)', () => {
  const baked = { key: aoKeyText(key(farm)), extent: 132 };
  assert.equal(groundAoUsable(baked, key([...farm, ['shed', 5, 5, 0, 1]]), image), false);
});

test('그림을 못 받았거나 구운 기록이 없으면 → 구운 그림을 쓰지 않음', () => {
  const k = key(farm);
  assert.equal(groundAoUsable({ key: aoKeyText(k), extent: 132 }, k, null), false);
  assert.equal(groundAoUsable(null, k, image), false);
  assert.equal(groundAoUsable({ key: '', extent: 132 }, k, image), false);
  assert.equal(groundAoUsable({ key: aoKeyText(k), extent: 0 }, k, image), false);
});

test('트랙터·드론·닭처럼 움직이는 것은 → 굽는 음영에서 빠짐', () => {
  for (const name of ['tractor', 'drone', 'hen']) assert.ok(AO_MOVERS.has(name), name);
  assert.equal(AO_MOVERS.has('barn'), false);
});

test('저장소의 땅 음영 그림은 → 기록된 크기와 같고, 투명도가 있는 PNG 이며, 용량 상한 안', () => {
  const buf = fs.readFileSync('public/textures/ground_ao.png');
  assert.equal(buf.toString('latin1', 1, 4), 'PNG');
  assert.equal(buf.readUInt32BE(16), GROUND_AO.size);
  assert.equal(buf.readUInt32BE(20), GROUND_AO.size);
  assert.equal(buf[25], 6, '색 방식 6 = RGBA');
  assert.ok(buf.length <= MAX_PNG_KB * 1024, `${(buf.length / 1024).toFixed(0)}KB`);
  assert.match(GROUND_AO.key, /^[0-9a-f]{8}$/);
  assert.ok(GROUND_AO.extent > 0 && GROUND_AO.casters > 0 && GROUND_AO.triangles > 0);
});

test('나무 묶음 모델은 → 줄기·바위까지 정점 음영이 구워져 있고, 꽃잎·열매는 그대로, 용량 상한 안', async () => {
  await MeshoptDecoder.ready;
  const io = new NodeIO().registerExtensions(ALL_EXTENSIONS).registerDependencies({ 'meshopt.decoder': MeshoptDecoder });
  const file = 'public/models/q_nature.glb';
  const root = (await io.read(file)).getRoot();
  assert.ok(root.getExtras().vertexAo, '구웠다는 표시');
  let sum = 0, n = 0;
  for (const mesh of root.listMeshes()) for (const prim of mesh.listPrimitives()) {
    const name = prim.getMaterial().getName(), col = prim.getAttribute('COLOR_0');
    if (/^(petal|berry|lily|mushroom|cream)/.test(name)) { assert.equal(col, null, `${mesh.getName()} ${name}`); continue; }
    assert.ok(col, `${mesh.getName()} ${name} 에 정점 색이 없음`);
    if (!/^(wood|stone|birch)/.test(name)) continue;
    const a = col.getArray();
    for (let i = 0; i < a.length; i++) sum += a[i] / 255;
    n += a.length;
  }
  const mean = sum / n;
  assert.ok(mean >= TRUNK_MEAN[0] && mean <= TRUNK_MEAN[1], `줄기·바위 평균 밝기 ${mean.toFixed(3)}`);
  assert.ok(fs.statSync(file).size <= MAX_NATURE_KB * 1024, `${(fs.statSync(file).size / 1024).toFixed(0)}KB`);
});

test('건물·소품 모델은 → 정점 음영이 구워져 있되, 벽 전체가 칙칙해지지 않을 만큼 밝음', async () => {
  await MeshoptDecoder.ready;
  const io = new NodeIO().registerExtensions(ALL_EXTENSIONS).registerDependencies({ 'meshopt.decoder': MeshoptDecoder });
  for (const name of BUILDINGS) {
    const root = (await io.read(`public/models/${name}.glb`)).getRoot();
    assert.ok(root.getExtras().vertexAo, `${name}: 구웠다는 표시`);
    let sum = 0, n = 0, darkest = 255;
    for (const mesh of root.listMeshes()) for (const prim of mesh.listPrimitives()) {
      const col = prim.getAttribute('COLOR_0');
      if (!col) continue;
      const a = col.getArray();
      for (let i = 0; i < a.length; i++) { sum += a[i] / 255; darkest = Math.min(darkest, a[i]); }
      n += a.length;
    }
    assert.ok(n > 0, `${name}: 정점 색 없음`);
    assert.ok(sum / n >= BUILDING_MEAN_MIN, `${name}: 평균 밝기 ${(sum / n).toFixed(3)}`);
    assert.ok(darkest < 250, `${name}: 어두워진 곳이 없음`);
  }
});
