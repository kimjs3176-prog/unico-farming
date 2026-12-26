// 캐릭터 모델링 품질 개선 회귀 테스트: 메시 크리즈 AO, 주민 종별 홍채 그라데이션 눈
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import * as THREE from 'three';
import { creaseAO, colorAttribute, parseUnicoBin, unicoDecoderReady } from '../src/game/unico_mesh.js';
import { SPECIES, SPECIES_IDS } from '../src/game/species.js';

test('creaseAO: 볼록한 구는 1.0 유지, 오목한 V자 주름 바닥은 어둡게([0.78, 1.0])', () => {
  // 볼록 구
  const sphere = new THREE.SphereGeometry(0.4, 16, 12);
  const sAo = creaseAO(sphere);
  assert.equal(sAo.length, sphere.attributes.position.count);
  for (let i = 0; i < sAo.length; i++) assert.ok(sAo[i] >= 0.99, `볼록 정점 ${i}: ${sAo[i]}`);

  // 오목한 V자 골짜기 (중앙 정점이 양옆보다 아래, 법선은 +Y)
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute([
    0, 0, 0,        // 0: 골짜기 중심
    -0.02, 0.015, 0, // 1
    0.02, 0.015, 0,  // 2
    0, 0.015, 0.02,  // 3
  ], 3));
  geo.setAttribute('normal', new THREE.Float32BufferAttribute([
    0, 1, 0,
    0, 1, 0,
    0, 1, 0,
    0, 1, 0,
  ], 3));
  geo.setIndex([0, 1, 3, 0, 3, 2]);
  const vAo = creaseAO(geo);
  assert.ok(vAo[0] <= 0.82 && vAo[0] >= 0.779, `오목 골짜기 AO ${vAo[0]}`);
  assert.equal(vAo[1], 1, '가장자리는 어둡지 않음');
});

test('실제 굽힌 캐릭터 메시(unico_biped·villager_fox): creaseAO 가 관절·주름 틈을 잡아내고 범위가 안전함', async () => {
  await unicoDecoderReady;
  for (const file of ['public/models/unico_biped.bin', 'public/models/villager_fox.bin']) {
    const b = fs.readFileSync(new URL(`../${file}`, import.meta.url));
    const parsed = parseUnicoBin(b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength));
    const ao = creaseAO(parsed.geometry);
    let min = Infinity, max = -Infinity;
    for (let i = 0; i < ao.length; i++) {
      assert.ok(Number.isFinite(ao[i]) && ao[i] >= 0.779 && ao[i] <= 1.001, `${file} 정점 ${i}: ${ao[i]}`);
      if (ao[i] < min) min = ao[i];
      if (ao[i] > max) max = ao[i];
    }
    assert.ok(min < 0.92, `${file} 오목 틈 감지 min=${min}`);
    assert.equal(max, 1, `${file} 볼록/평면 max=1`);
  }
});

test('colorAttribute: heroAo + crease 조합 시 오목한 정점이 볼록 정점보다 어둡고 흰 털 밝기 유지', () => {
  const pal = { body: 0xffffff, snout: 0xf7e1ec, mane: 0x30b6aa, maneD: 0x249d92, hoof: 0x2aa79b };
  const w = new Float32Array([1, 0, 0, 0, 0, 1, 0, 0, 0, 0]);
  const normals = new THREE.Float32BufferAttribute([0, 1, 0, 0, 1, 0], 3);
  const crease = new Float32Array([1.0, 0.78]);
  const col = colorAttribute(w, pal, { normals, heroAo: true, crease });
  assert.ok(col.getX(0) > 0.95, `볼록 흰 털 밝기 유지: ${col.getX(0)}`);
  assert.ok(col.getX(1) < col.getX(0) - 0.1, `오목 주름 음영: ${col.getX(1)} vs ${col.getX(0)}`);
});

test('주민 종 눈 설정: 고양이 외 5종 모두 종별 홍채 그라데이션(irisGrad)을 가짐', () => {
  for (const id of SPECIES_IDS) {
    const f = SPECIES[id].face;
    if (id === 'cat') assert.ok(typeof f.iris === 'number', '고양이는 전용 홍채·세로 동공 유지');
    else assert.ok(typeof f.irisGrad === 'number', `${id} 홍채 그라데이션 색 존재`);
  }
});
