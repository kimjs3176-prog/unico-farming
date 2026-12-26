// 상호작용 동작과 효과의 박자 맞춤: 닿는 순간에 신호, 끊겨도 첫 효과는 남음, 물줄기는 손에서 (src/game/action_beats.js, unico.js playAction)
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import * as THREE from 'three';
import { ACTION_BEATS, beatsPassed, beatWave } from '../src/game/action_beats.js';
import { FX } from '../src/game/fx.js';
import { SURF } from '../src/game/surface.js';

globalThis.fetch = async (url) => {
  const b = readFileSync(new URL(`../public/models/${url}`, import.meta.url));
  return { ok: true, arrayBuffer: async () => b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength) };
};
const ctx2d = new Proxy({ createRadialGradient: () => ({ addColorStop() {} }), measureText: () => ({ width: 60 }) }, { get: (t, k) => (k in t ? t[k] : () => {}) });
globalThis.document ??= { createElement: () => ({ width: 0, height: 0, getContext: () => ctx2d }) };
const { Unico, loadUnicoMesh } = await import('../src/game/unico.js');
await loadUnicoMesh('unico_biped.bin', 'biped');
await loadUnicoMesh('unico_biped_lod.bin', 'biped_lod');

const FPS = 60, DT = 1 / FPS;
const cam = new THREE.PerspectiveCamera(); cam.position.set(0, 1, 5);
const make = () => { const u = new Unico(null, { rig: 'biped' }); u.labelAlways = true; u.nextBlink = 99; return u; };
const run = (u, sec) => { for (let i = 0; i < Math.round(sec * FPS); i++) u.update(DT, cam); };

test('박자 표: 처음 순간 전에는 0, 간격마다 하나씩, 물주기는 끝나기 전에 물이 멎음', () => {
  assert.equal(beatsPassed('brush', 0.11), 0);
  assert.equal(beatsPassed('brush', 0.12), 1);
  assert.equal(beatsPassed('brush', 0.12 + 0.38 * 2), 3);
  assert.equal(beatsPassed('plant', 5), ACTION_BEATS.plant.at.length);
  assert.equal(beatsPassed('constructor', 5), 0, '표에 없는 이름');
  const D = 1.4, total = beatsPassed('water', D, 0);
  assert.equal(total, beatsPassed('water', D - ACTION_BEATS.water.tail, ACTION_BEATS.water.tail), '마지막 0.25초엔 새 물줄기 없음');
  for (const k of ['scatter', 'brush', 'pet', 'push']) assert.ok(Math.abs(beatWave(k, ACTION_BEATS[k].first) - 1) < 1e-9, `${k}: 박자 순간에 자세가 가장 앞`);
});

test('동작마다 표에 적힌 순간에 순서대로 신호가 오고, 끝난 뒤에는 오지 않음', () => {
  for (const [name, dur, want] of [['plant', 1.05, [0.3, 0.62, 0.86]], ['brush', 1.2, [0.12, 0.5, 0.88]], ['net', 0.8, [0.34]], ['hoe', 1.25, [0.4, 1.0]]]) {
    const u = make(), got = [];
    u.playAction(name, dur, (n) => got.push([n, u.actionT]));
    run(u, 2.5);
    assert.deepEqual(got.map((g) => g[0]), want.map((_, i) => i), name);
    got.forEach(([, t], i) => assert.ok(t >= want[i] - 1e-6 && t < want[i] + 2 * DT, `${name} ${i}번째 ${t.toFixed(3)}초`));
  }
});

test('첫 박자 전에 다른 동작으로 끊기면 첫 효과를 한 번만 내고, 박자를 지난 뒤 끊기면 더 내지 않음', () => {
  for (const cut of [(u) => u.playAction('wave', 1), (u) => u.clearAction()]) {
    const u = make(), early = [], late = [];
    u.playAction('water', 1.4, (n) => early.push(n));
    run(u, 0.1); cut(u); run(u, 2);
    assert.deepEqual(early, [0]);
    u.playAction('plant', 1.05, (n) => late.push(n));
    run(u, 0.4); cut(u); run(u, 2);
    assert.deepEqual(late, [0]);
  }
});

test('물주기: 물뿌리개 꼭지가 몸 앞에 있고, 기울이면 들고 있을 때보다 낮아짐', () => {
  const u = make(), at = new THREE.Vector3();
  u.playAction('water', 1.4);
  run(u, 0.2);
  u.handPoint(at); const y0 = at.y;
  run(u, 0.4);
  u.handPoint(at);
  const dx = at.x - u.position.x, dz = at.z - u.position.z, front = dx * Math.sin(u.yaw) + dz * Math.cos(u.yaw);
  assert.ok(front > 0.3, `앞쪽 ${front.toFixed(2)}m`);
  assert.ok(at.y > 0.1 && at.y < y0, `꼭지 높이 ${y0.toFixed(2)} → ${at.y.toFixed(2)}`);
});

test('던진 알갱이: 손에서 떠나 목표 둘레에 떨어지고, 다 쓰면 풀로 돌아감', () => {
  const save = SURF.seeCam.value.clone();
  SURF.seeCam.value.set(0, 3, 5);
  try {
    const fx = new FX(new THREE.Scene(), 'high'), from = new THREE.Vector3(0, 1, 0), SPREAD = 0.3;
    fx.toss(from, 2, 0.2, 1, { n: 6, spread: SPREAD, time: 0.3, color: 0xffcc00 });
    assert.equal(fx.live, 6);
    for (const it of fx.items) assert.ok(it.obj.position.distanceTo(from) < 1e-9, '손에서 시작');
    const last = new Map();
    for (let i = 0; i < 240 && fx.items.length; i++) { for (const it of fx.items) last.set(it, it.obj.position.clone()); fx.update(1 / 240); }
    for (const p of last.values()) assert.ok(Math.abs(p.x - 2) < SPREAD + 0.1 && Math.abs(p.z - 1) < SPREAD + 0.1 && Math.abs(p.y - 0.2) < 0.15, `떨어진 곳 ${p.toArray().map((v) => v.toFixed(2))}`);
    assert.equal(fx.live, 0);
  } finally { SURF.seeCam.value.copy(save); }
});
