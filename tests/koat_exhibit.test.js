import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { LAYOUT } from '../src/game/world.js';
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
      scene,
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
    if (b.id === 'machine') {
      assert.equal(placed[0]?.name, 'tractor');
      assert.ok(placed[0].mesh.position.y > display.position.y);
      checkClear(placed[0].mesh);
    } else if (b.id === 'smart') {
      assert.equal(view.drone?.name, 'drone', 'moving drone remains at the smart booth');
    }
  }
});
