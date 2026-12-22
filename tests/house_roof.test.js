// 내 집 지붕: 박공벽이 지붕을 뚫지 않고 양옆을 막음
import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { roof } from '../src/game/view/home_view.js';

test('지붕 박공벽: 어느 꼭짓점도 지붕 비탈 위로 나오지 않고, 양옆 다락이 막혀 있음', () => {
  const W = 3, D = 2.6, Y = 2.12, RISE = 1.1, SLAB = 0.09, EAVE = 0.25;
  const g = roof(W, D, Y, RISE);
  g.updateMatrixWorld(true);
  const half = D / 2 + EAVE, v = new THREE.Vector3();
  const gables = g.children.filter((m) => m.geometry.type === 'ShapeGeometry');
  assert.equal(gables.length, 2);
  for (const m of gables) {
    const p = m.geometry.attributes.position;
    for (let i = 0; i < p.count; i++) {
      v.fromBufferAttribute(p, i).applyMatrix4(m.matrixWorld);
      const slope = Y + RISE * (1 - Math.abs(v.z) / half);
      assert.ok(v.y <= slope + SLAB, `z ${v.z.toFixed(2)} 높이 ${v.y.toFixed(2)} > 지붕 ${slope.toFixed(2)}`);
      assert.ok(Math.abs(Math.abs(v.x) - W / 2) < 0.01, '옆벽 자리');
    }
  }
});

test('집 창유리: 벽과 같은 시야 구멍 셰이더를 씀 (집 앞에 서면 유리만 남아 나를 가리지 않게)', async () => {
  const { houseGlass } = await import('../src/game/view/home_view.js');
  assert.ok(houseGlass().userData.enhanced);
});
