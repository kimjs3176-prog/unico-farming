import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { LAYOUT, World } from '../src/game/world.js';
import { heightAt } from '../src/game/terrain.js';
import { KoatView } from '../src/game/view/koat_view.js';
import { greenhouseDisplay, seedDisplay, tractorDisplayBase } from '../src/game/view/koat_exhibit.js';

const stats = (model) => {
  let meshes = 0, tris = 0, shadowCasters = 0;
  model.traverse((node) => {
    if (!node.isMesh) return;
    meshes++;
    tris += (node.geometry.index?.count ?? node.geometry.attributes.position.count) / 3;
    shadowCasters += +node.castShadow;
  });
  return { meshes, tris, shadowCasters };
};

test('KOAT exhibit geometry stays small and uses at most one opaque draw per object', () => {
  for (const [make, maxDraws, maxTris] of [[seedDisplay, 1, 700], [greenhouseDisplay, 2, 700], [tractorDisplayBase, 1, 150]]) {
    const model = make(), { meshes, tris, shadowCasters } = stats(model);
    assert.equal(meshes, maxDraws, model.name);
    assert.ok(tris > 0 && tris < maxTris, `${model.name}: ${tris} triangles`);
    assert.equal(shadowCasters, 0, model.name);
    const bb = new THREE.Box3().setFromObject(model);
    assert.ok(Math.abs(bb.min.y) < 1e-6 && bb.max.y <= 1.15, model.name);
  }
  const film = greenhouseDisplay().getObjectByName('KOAT_GreenhouseFilm');
  assert.equal(film.material.transparent, true);
  assert.equal(film.material.depthWrite, false);
  assert.equal(film.material.forceSinglePass, true);
});

test('KOAT exhibits are placed beside the booth corridor and register no collision', () => {
  const displayName = { seed: 'KOAT_SeedTrays', smart: 'KOAT_MiniGreenhouse', machine: 'KOAT_TractorPlinth' };
  for (const b of LAYOUT.koat.booths.filter(({ id }) => displayName[id])) {
    const fwd = new THREE.Vector3(Math.sin(b.rot), 0, Math.cos(b.rot));
    const side = new THREE.Vector3(fwd.z, 0, -fwd.x);
    const scene = new THREE.Scene(), placed = [];
    const world = {
      scene, staticObjs: [], aoSpots: [], obstacles: [], boxes: [], placed: [],
      placeModel: World.prototype.placeModel, // 진짜 규칙 (땅 높이·배치 기록)
      place(name, x, z, rot, scale, opts) {
        // Approximate the extents of the existing model. Verify opts passed to real World.place.
        const mesh = new THREE.Mesh(new THREE.BoxGeometry(2.2, 2.7, 4.45)); mesh.name = name;
        mesh.position.set(x, 0, z); mesh.rotation.y = rot; mesh.scale.setScalar(scale);
        scene.add(mesh); placed.push({ name, opts, mesh });
        return mesh;
      },
    };
    const view = { game: { world } };
    KoatView.prototype.props.call(view, b.id, b, fwd);
    const display = scene.getObjectByName(displayName[b.id]);
    assert.ok(display, b.id);
    const checkClear = (mesh) => {
      const bb = new THREE.Box3().setFromObject(mesh);
      const sideOffsets = [bb.min.x, bb.max.x].flatMap((x) => [bb.min.z, bb.max.z].map((z) =>
        side.dot(new THREE.Vector3(x - b.x, 0, z - b.z)),
      ));
      assert.ok(Math.min(...sideOffsets) >= 0.85, `${b.id} leaves the booth approach strip empty`);
    };
    checkClear(display);
    assert.ok(placed.every(({ opts }) => opts.collide === false));
    assert.ok(world.placed.some((p) => p.name === displayName[b.id]), `${b.id}: 배치 점검 목록에 전시물이 있음`);
    if (b.id === 'machine') {
      assert.equal(placed[0]?.name, 'tractor');
      assert.ok(placed[0].mesh.position.y > display.position.y);
      checkClear(placed[0].mesh);
    } else if (b.id === 'smart') {
      assert.equal(view.drone?.name, 'drone', 'moving drone remains at the smart booth');
    }
  }
});

test('코드로 만든 전시물도 소품과 같은 땅 높이 규칙으로 놓이고 배치 점검·바닥 그늘에 기록됨 (12-12)', () => {
  const world = { scene: new THREE.Scene(), staticObjs: [], aoSpots: [], obstacles: [], boxes: [] };
  // 언덕(땅 높이 > 0)과 낮은 땅(≤ 0) 한 곳씩 찾기
  let hill = null, low = null;
  for (let x = -120; x <= 120 && !(hill && low); x += 3) for (let z = -120; z <= 120; z += 3) {
    const y = heightAt(x, z);
    if (!hill && y > 0.5) hill = [x, z, y];
    if (!low && y < -0.05) low = [x, z, y];
  }
  assert.ok(hill, '언덕 자리');
  const a = World.prototype.placeModel.call(world, seedDisplay(), hill[0], hill[1], 0, 1, { collide: false, dynamic: true });
  assert.ok(Math.abs(a.position.y - (hill[2] - 0.08)) < 1e-9, `언덕: ${a.position.y} (땅 ${hill[2]})`);
  if (low) {
    const c = World.prototype.placeModel.call(world, seedDisplay(), low[0], low[1], 0, 1, { collide: false, dynamic: true });
    assert.equal(c.position.y, 0, '낮은 땅에서는 0 (소품과 같음)');
  }
  assert.equal(world.placed.length, low ? 2 : 1);
  assert.equal(world.placed[0].name, 'KOAT_SeedTrays');
  assert.equal(world.obstacles.length + world.boxes.length, 0, '충돌 없음');
  assert.equal(world.staticObjs.length, 0, 'dynamic → 정적 병합 안 함');
});
