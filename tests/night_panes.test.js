import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { nightPanes, PANE_GLOW } from '../src/game/night_panes.js';

const barn = () => new THREE.Mesh(new THREE.BoxGeometry(2, 2, 2), new THREE.MeshStandardMaterial());

test('밤 창문: 낮에는 숨기고, 어두워질수록 진하게 켜짐 (메시 하나)', () => {
  const p = nightPanes({ barn: barn() });
  assert.ok(p.isMesh);
  assert.ok(p.geometry.attributes.normal, '법선이 없으면 높음 품질에서 까맣게 보임');
  p.setNight(0);
  assert.equal(p.visible, false);
  p.setNight(0.5);
  const half = p.material.opacity;
  p.setNight(1);
  assert.equal(p.visible, true);
  assert.ok(half < p.material.opacity);
  assert.equal(p.material.opacity, PANE_GLOW);
});

test('밤 창문: 불빛 판이 외양간 벽 안쪽에 있음 (벽 밖으로 새지 않게)', () => {
  const p = nightPanes({ barn: barn() });
  p.geometry.computeBoundingBox();
  const b = p.geometry.boundingBox;
  assert.ok(b.max.x < 0.85 && b.min.x > -0.85 && b.max.z < 0.94);
});

test('밤 창문: 건물 모델이 없으면 아무것도 만들지 않음', () => {
  assert.equal(nightPanes({}), null);
  assert.equal(nightPanes({ mill: barn() }), null); // 창유리 재질이 없는 모델
});
