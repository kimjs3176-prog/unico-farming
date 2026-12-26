// 스마트팜 온실 토마토: 베드 위에 있고 비닐을 뚫지 않으며 가벼움
import test from 'node:test';
import assert from 'node:assert/strict';
import { bedSpots, plantGeometry, filmHeight, bedPlants, BED_TOP, HOUSE_Z, ROW_Z } from '../src/game/view/greenhouse_plants.js';

const BED_HALF_X = 3.7, BED_HALF_Z = 0.17, MAX_TRIS = 60000;

test('온실 토마토: 모든 포기가 베드 위에 있고 비닐 지붕 아래에 들어감', () => {
  const g = plantGeometry();
  g.computeBoundingBox();
  const top = g.boundingBox.max.y, spots = bedSpots();
  assert.ok(spots.length > HOUSE_Z.length * ROW_Z.length * 10, '줄마다 넉넉히');
  for (const s of spots) {
    assert.ok(Math.abs(s.x) < BED_HALF_X);
    const h = HOUSE_Z.reduce((a, b) => (Math.abs(b - s.z) < Math.abs(a - s.z) ? b : a)), off = s.z - h;
    assert.ok(ROW_Z.some((r) => Math.abs(r - off) < BED_HALF_Z), `줄 ${off}`);
    assert.ok(BED_TOP + top * s.s < filmHeight(off), `높이 ${(BED_TOP + top * s.s).toFixed(2)} / ${filmHeight(off).toFixed(2)}`);
  }
});

test('온실 토마토: 한 번에 그리고 삼각형이 적으며, 만들 때마다 같은 자리', () => {
  const im = bedPlants({ x: 0, z: 0 });
  assert.ok(im.isInstancedMesh);
  assert.ok(im.count * im.geometry.attributes.position.count / 3 < MAX_TRIS);
  assert.deepEqual(bedSpots(), bedSpots());
});
