import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { LAYOUT, World } from '../src/game/world.js';
import { DOCK_DECK_Y, lakeDockArt, lakeDockBoards } from '../src/game/view/lake_dock_art.js';

const pier = LAYOUT.lake.pier;

test('lake planks form one footprint without double drawing at the wide platform', () => {
  let read = 0, oldRead = 0;
  for (const { z0, z1 } of pier) for (let z = z0 + .15; z < z1 - .1; z += .3) oldRead++;
  const boards = lakeDockBoards(pier, () => ((++read % 19) / 19));
  assert.equal(read, oldRead, 'preserve the random stream for the surrounding shore decorations');
  assert.ok(boards.some(({ z1 }) => z1 < pier[1].z0) && boards.some(({ z0 }) => z0 > pier[1].z0));
  for (let i = 0; i < boards.length; i++) {
    const a = boards[i];
    assert.ok(a.z1 - a.z0 > .2 && a.x1 > a.x0);
    assert.ok(pier.some((r) => r.x0 <= a.x0 && a.x1 <= r.x1 && r.z0 <= a.z0 && a.z1 <= r.z1));
    for (const b of boards.slice(i + 1)) assert.ok(a.z1 <= b.z0, 'no coplanar or stacked deck boards');
  }
});

test('lake dock accents remain inside the dock and use only two textureless draws', () => {
  const dock = lakeDockArt(pier, () => .5), b = new THREE.Box3().setFromObject(dock);
  const [planks, frame] = dock.children;
  assert.equal(dock.children.length, 2);
  assert.deepEqual([planks.material.roughness, frame.material.roughness], [.85, .9], 'same static batch keys as existing wood');
  assert.ok(dock.children.every(({ material }) => material.vertexColors && !material.map && !material.transparent));
  assert.ok(dock.children.reduce((tris, { geometry }) => tris + geometry.index.count / 3, 0) < 1300);
  assert.ok(b.min.x >= pier[1].x0 - .02 && b.max.x <= pier[1].x1 + .02);
  assert.ok(b.min.z >= pier[0].z0 - 1e-5 && b.max.z <= pier[1].z1 + 1e-5);
  assert.ok(b.max.y <= .476, 'existing low mooring posts, no tall rail clipping or blocking the fishing view');
  const colors = planks.geometry.getAttribute('color'), coords = planks.geometry.getAttribute('position');
  const cream = new THREE.Color(0xf0d29b), m = new THREE.Box3();
  for (let i = 0; i < colors.count; i++) {
    if (Math.abs(colors.getX(i) - cream.r) < 1e-6 && Math.abs(colors.getY(i) - cream.g) < 1e-6 && Math.abs(colors.getZ(i) - cream.b) < 1e-6) {
      m.expandByPoint(new THREE.Vector3().fromBufferAttribute(coords, i));
    }
  }
  assert.ok(!m.isEmpty() && m.min.z < pier[0].z0 + .15 && m.max.z > pier[1].z1 - .15, 'inlaid entrance and far corners');
  assert.ok(m.max.y <= DOCK_DECK_Y + .011, 'visual markers are not bulky obstacles');
});

test('real lake scene registers artwork in its static batch without changing obstacles', () => {
  const world = {
    scene: new THREE.Scene(), staticObjs: [], obstacles: [{ x: 2, z: 4, r: .5 }], boxes: [],
    _shoreDress() {},
  };
  World.prototype._lake.call(world, false, () => .5);
  assert.ok(world.staticObjs.includes(world.scene.getObjectByName('LakeDock')));
  // 매어 둔 나룻배(헤엄쳐 뚫고 지나가지 않게)만 막고, 물가 장식은 아무것도 막지 않음
  const BOAT_LEN = 1.5, [first, ...boat] = world.obstacles;
  assert.deepEqual(first, { x: 2, z: 4, r: .5 });
  assert.equal(boat.length, 3);
  for (const o of boat) assert.ok(Math.hypot(o.x - boat[1].x, o.z - boat[1].z) <= BOAT_LEN && o.r < 0.62);
  assert.deepEqual(world.boxes, []);
});
