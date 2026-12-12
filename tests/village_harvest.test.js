import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { marketLights } from '../src/game/view/market_lights.js';
import { NPCs } from '../src/game/view/npcs.js';

test('장터 전선과 전구는 한 메시, 사계절 색이 다르고 황혼에는 색 버퍼를 재전송하지 않는다', () => {
  const lights = marketLights({ x: 0, z: -10 });
  const { geometry, material } = lights.mesh;
  assert.equal(geometry.groups.length, 0);
  assert.equal(geometry.attributes.position.count, geometry.attributes.color.count);
  const colors = geometry.attributes.color, palette = new Set();
  for (let i = 0; i < 4; i++) {
    lights.update(i, 0);
    palette.add(colors.array.slice(-3).join());
    const day = material.color.r, version = colors.version;
    lights.update(i, 1);
    assert.ok(material.color.r > day);
    assert.equal(colors.version, version);
  }
  assert.equal(palette.size, 4);
});

test('수확 축하에는 가장 가까운 한 주민만 참여하고 대화·잠·이동·우산·일과는 지킨다', () => {
  const npcs = Object.create(NPCs.prototype), seen = [];
  npcs.game = { dialogue: { active: true } };
  const actor = (x, state = {}) => {
    const group = new THREE.Group();
    group.position.x = x;
    return { u: { group, playAction: name => seen.push([x, name]) }, ...state };
  };
  npcs.list = [actor(1, { dozing: true }), actor(2, { route: {} }), actor(3, { umb: true }), actor(4), actor(8), actor(5)];
  npcs.list[3].u.action = 'count';
  const pos = new THREE.Vector3();
  npcs.celebrateHarvest(pos, true);
  assert.equal(seen.length, 0);
  npcs.game.dialogue.active = false;
  npcs.celebrateHarvest(pos, true);
  npcs.celebrateHarvest(pos, false);
  assert.deepEqual(seen, [[5, 'glad']]);
  npcs.harvestCooldown = 0;
  npcs.celebrateHarvest(pos, false);
  assert.deepEqual(seen.at(-1), [5, 'nod']);
  npcs.harvestCooldown = 0;
  npcs.celebrateHarvest(pos.set(20, 0, 20), true);
  assert.equal(seen.length, 2);
});
