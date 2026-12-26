import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { tuckTrunk, TRUNK_TOP } from '../src/game/assets.js';

test('침엽수: 잎 옆으로 튀어나온 줄기 끝은 맨 위 잎 속으로 들어가고, 아래 줄기와 잎은 그대로', () => {
  const HEIGHT = 3, BASE_Y = -1.4; // 원점이 바닥이 아닌 모델
  const part = (name, h) => {
    const m = new THREE.Mesh(new THREE.CylinderGeometry(0.1, 0.1, h, 6, 4).translate(0, BASE_Y + h / 2, 0), new THREE.MeshStandardMaterial({ name }));
    return m;
  };
  const trunk = part('wood_dark', HEIGHT * 0.92), leaf = part('leaf', HEIGHT), root = new THREE.Group().add(trunk, leaf);
  tuckTrunk(root);
  const y = trunk.geometry.boundingBox;
  assert.ok(Math.abs(y.max.y - (BASE_Y + HEIGHT * TRUNK_TOP)) < 1e-6);
  assert.ok(Math.abs(y.min.y - BASE_Y) < 1e-6);
  leaf.geometry.computeBoundingBox();
  assert.ok(Math.abs(leaf.geometry.boundingBox.max.y - (BASE_Y + HEIGHT)) < 1e-6);
});
