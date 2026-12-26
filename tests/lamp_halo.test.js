// 가로등 빛무리·해질녘 블룸: 저녁에만 켜지고, 세기는 0~1 로 묶임
import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { HALO, haloFalloff, createLampHalos, setLampHalo } from '../src/game/lamp_halo.js';

globalThis.innerWidth ??= 1200; globalThis.innerHeight ??= 800;
const { PostFX, GLOW } = await import('../src/game/postfx.js');

test('빛무리 세기는 가운데가 가장 밝고 바깥으로 갈수록 줄어 가장자리에서 0', () => {
  let prev = Infinity;
  for (let r = 0; r <= 1.0001; r += 0.05) { const v = haloFalloff(r); assert.ok(v <= prev, `r=${r.toFixed(2)} ${v} > ${prev}`); prev = v; }
  assert.equal(haloFalloff(1), 0);
  assert.equal(haloFalloff(1.5), 0);
  assert.ok(Math.abs(haloFalloff(0) - 1.0) < 1e-9, `가운데 ${haloFalloff(0)}`);
});

test('가로등이 없으면 빛무리를 만들지 않음', () => {
  assert.equal(createLampHalos([]), null);
  assert.equal(createLampHalos(undefined), null);
  setLampHalo(null, 1); // 없어도 오류 없음
});

test('가로등 3개 → 그리기 한 번(인스턴스 3개), 처음엔 숨김, 그림자 없음', () => {
  const m = createLampHalos([new THREE.Vector3(0, 3, 0), new THREE.Vector3(10, 3, 0), new THREE.Vector3(0, 3, 10)]);
  assert.equal(m.count, 3);
  assert.equal(m.visible, false);
  assert.equal(m.castShadow, false);
  assert.equal(m.material.depthWrite, false);
  assert.equal(m.material.blending, THREE.AdditiveBlending);
  assert.ok(m.boundingSphere.radius >= HALO.size, `경계 ${m.boundingSphere.radius}`);
});

test('해질녘 정도에 따라 켜지고 꺼지며 세기는 0~1 로 묶임', () => {
  const m = createLampHalos([new THREE.Vector3()]);
  setLampHalo(m, 0);
  assert.equal(m.visible, false);
  setLampHalo(m, 0.5);
  assert.equal(m.visible, true);
  assert.ok(Math.abs(m.material.uniforms.uI.value - 0.5 * HALO.gain) < 1e-9);
  setLampHalo(m, 3);
  assert.ok(Math.abs(m.material.uniforms.uI.value - HALO.gain) < 1e-9, `넘침 ${m.material.uniforms.uI.value}`);
  setLampHalo(m, -1);
  assert.equal(m.visible, false);
});

test('블룸: 낮(0)엔 약하고 문턱이 높으며 저녁(1)엔 세지고 문턱이 낮아짐, 블룸이 없으면 아무것도 안 함', () => {
  const fx = Object.create(PostFX.prototype);
  fx.bloom = { strength: 0, threshold: 0 };
  fx.setGlow(0);
  assert.deepEqual([fx.bloom.strength, fx.bloom.threshold], [GLOW.strength[0], GLOW.threshold[0]]);
  fx.setGlow(1);
  assert.deepEqual([fx.bloom.strength, fx.bloom.threshold], [GLOW.strength[1], GLOW.threshold[1]]);
  fx.setGlow(5);
  assert.equal(fx.bloom.strength, GLOW.strength[1]);
  const none = Object.create(PostFX.prototype);
  none.bloom = null;
  none.setGlow(1); // 오류 없음
});

test('기본 발광 세기가 1인 검은 철제 기둥은 빛무리 중심에 포함하지 않는다', async () => {
  const { isLampBulb } = await import('../src/game/lamp_halo.js');
  const pole = new THREE.Mesh(new THREE.CylinderGeometry(), new THREE.MeshStandardMaterial());
  const bulb = new THREE.Mesh(new THREE.SphereGeometry(), new THREE.MeshStandardMaterial({ emissive: 0xffdd77 }));
  assert.equal(pole.material.emissiveIntensity, 1);
  assert.equal(isLampBulb(pole), false);
  assert.equal(isLampBulb(bulb), true);
  bulb.material.emissiveIntensity = 0;
  assert.equal(isLampBulb(bulb), false);
});

test('직접 놓은 가로등: 해질녘에만 바닥 빛이 켜지고, 비탈에서도 땅에 묻히지 않음', async () => {
  const { createLampPools, setLampPools, poolPose, POOL } = await import('../src/game/lamp_halo.js');
  const SLOPE = 0.2, slope = (x) => x * SLOPE;
  const pose = poolPose(3, 5, slope);
  // 판 위의 점들이 모두 땅보다 위
  for (const [u, v] of [[0, 0], [1, 0], [-1, 0], [0, 1], [0, -1]]) {
    const p = new THREE.Vector3((u * POOL.size) / 2, (v * POOL.size) / 2, 0).applyQuaternion(pose.quaternion).add(pose.position);
    assert.ok(p.y > slope(p.x), `${u},${v}`);
  }
  assert.equal(createLampPools([]), null);
  const mesh = createLampPools([pose]);
  setLampPools(mesh, 0); assert.equal(mesh.visible, false);
  setLampPools(mesh, 1); assert.equal(mesh.visible, true);
  assert.equal(mesh.material.opacity, POOL.max);
});

test('가로등 모델의 전구 자리를 찾고, 전구가 없으면 null', async () => {
  const { lampHeadOf } = await import('../src/game/lamp_halo.js');
  const lamp = new THREE.Group(), pole = new THREE.Mesh(new THREE.BoxGeometry(0.1, 3, 0.1), new THREE.MeshStandardMaterial());
  const bulb = new THREE.Mesh(new THREE.SphereGeometry(0.2), new THREE.MeshStandardMaterial({ emissive: 0xffdd77 }));
  bulb.position.y = 3; lamp.add(pole);
  assert.equal(lampHeadOf(lamp), null);
  lamp.add(bulb); lamp.position.set(4, 1, -2);
  assert.ok(lampHeadOf(lamp).distanceTo(new THREE.Vector3(4, 4, -2)) < 0.01);
});
