import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import {
  PBR_PRESET,
  calibratePbrMaterial,
  enhanceMaterial,
  setSurfaceDetail,
} from '../src/game/surface.js';

function compileMock(kind, opts) {
  const m = enhanceMaterial(new THREE.MeshStandardMaterial({ name: kind }), kind, opts);
  const sh = {
    uniforms: {},
    vertexShader: '#include <begin_vertex>\n#include <project_vertex>',
    fragmentShader: [
      'void main(){',
      '#include <color_fragment>',
      '#include <roughnessmap_fragment>',
      '#include <normal_fragment_maps>',
      '#include <emissivemap_fragment>',
      '}',
    ].join('\n'),
  };
  m.onBeforeCompile(sh, null);
  return sh;
}

test('PBR_PRESET: 모든 재질 종류가 물리적으로 유효한 거칠기·금속성 범위를 가짐', () => {
  const kinds = ['wood', 'roof', 'paint', 'stone', 'foliage', 'soil', 'hay', 'metal', 'fur', 'base'];
  for (const k of kinds) {
    const p = PBR_PRESET[k];
    assert.ok(p, `${k} 프리셋 존재`);
    assert.ok(p.rough > 0 && p.rough <= 1, `${k} rough=${p.rough}`);
    assert.ok(p.metal >= 0 && p.metal < 1, `${k} metal=${p.metal}`);
    assert.ok(p.rVar >= 0 && p.rVar <= 0.6, `${k} rVar=${p.rVar}`);
    assert.ok(p.bump >= 0 && p.bump <= 0.5, `${k} bump=${p.bump}`);
  }
  assert.ok(PBR_PRESET.metal.metal > PBR_PRESET.wood.metal, '금속이 나무보다 금속성이 높음');
  assert.ok(PBR_PRESET.metal.rough < PBR_PRESET.stone.rough, '금속이 돌보다 매끈함');
  assert.equal(PBR_PRESET.fur.bump, 0, '털은 미세 요철 법선을 끔');
});

test('calibratePbrMaterial: 재질 종류별 기준값을 적용하고 부드러운 동물(soft)은 0.6을 유지함', () => {
  const iron = calibratePbrMaterial(new THREE.MeshStandardMaterial({ name: 'lamp_steel' }));
  assert.equal(iron.roughness, PBR_PRESET.metal.rough);
  assert.equal(iron.metalness, PBR_PRESET.metal.metal);

  const roof = calibratePbrMaterial(new THREE.MeshStandardMaterial({ name: 'barn_roof' }));
  assert.equal(roof.roughness, PBR_PRESET.roof.rough);
  assert.equal(roof.metalness, PBR_PRESET.roof.metal);

  const softCow = calibratePbrMaterial(new THREE.MeshStandardMaterial({ name: 'Main' }), 'fur', { soft: true });
  assert.equal(softCow.roughness, 0.6);
  assert.equal(softCow.metalness, 0);
});

test('절차적 PBR 셰이더: 고품질에서 거칠기 변조·눈 거칠기·미세 법선 요철(dFdx/dFdy)을 주입함', () => {
  setSurfaceDetail(false);
  const sh = compileMock('roof');
  const fs = sh.fragmentShader;
  assert.match(fs, /float surfK = k;/);
  assert.match(fs, /clamp\(surfK, 0\.5, 1\.35\)/);
  assert.match(fs, /if \(snowCov > 0\.001\) roughnessFactor = mix\(roughnessFactor, 0\.46, snowCov \* 0\.75\);/);
  assert.match(fs, /dFdx\(vViewPosition\)/);
  assert.match(fs, /dFdx\(surfK\)/);
  assert.ok(fs.indexOf('float surfK = k;') < fs.indexOf('dFdx(surfK)'), 'surfK 선언 후 법선 미분에 사용');
});

test('절차적 PBR 셰이더: 저사양 모드(oct=2)와 털(fur) 재질은 미세 법선 요철을 생략함', () => {
  try {
    setSurfaceDetail(true);
    const lowWood = compileMock('wood');
    assert.doesNotMatch(lowWood.fragmentShader, /dFdx\(surfK\)/, '저사양은 dFdx 요철 생략');
    assert.match(lowWood.fragmentShader, /clamp\(surfK, 0\.5, 1\.35\)/, '저사양도 거칠기 변조는 유지');

    setSurfaceDetail(false);
    const fur = compileMock('fur', { contact: false, rim: 0.3 });
    assert.doesNotMatch(fur.fragmentShader, /dFdx\(surfK\)/, '털은 미세 요철 없음');
    assert.doesNotMatch(fur.fragmentShader, /clamp\(surfK, 0\.5, 1\.35\)/, '털은 거칠기 변조 없음');
  } finally {
    setSurfaceDetail(false);
  }
});

test('절차적 PBR 셰이더: 잎(foliage)은 눈 덮임에 연동되는 햇빛 투과광(leafFres)을 가짐', () => {
  setSurfaceDetail(false);
  const sh = compileMock('foliage');
  assert.match(sh.fragmentShader, /float leafFres = pow/);
  assert.match(sh.fragmentShader, /\(1\.0 - snowCov\)/);
});
