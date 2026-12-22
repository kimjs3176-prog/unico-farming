import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { soilGlow, enhanceMaterial, SURF } from '../src/game/surface.js';
import { SOIL_NIGHT } from '../src/game/world.js';

const compile = (m) => {
  const sh = { uniforms: {}, vertexShader: THREE.ShaderLib.standard.vertexShader, fragmentShader: THREE.ShaderLib.standard.fragmentShader };
  m.onBeforeCompile(sh, null);
  return sh;
};

test('밤의 밭: 이랑·큰 밭 칸·수레 흙은 자기 색으로 조금 밝아지고, 모두 같은 밤 값을 함께 씀', () => {
  const plain = soilGlow(new THREE.MeshStandardMaterial({ color: 0x8a5a3c }));
  const detailed = enhanceMaterial(new THREE.MeshStandardMaterial({ name: 'soil', color: 0x8a5a3c }), 'soil');
  for (const m of [plain, detailed]) {
    const sh = compile(m);
    assert.equal(sh.uniforms.uSoilNight, SURF.soilNight);
    assert.match(sh.fragmentShader, /totalEmissiveRadiance \+= diffuseColor\.rgb \* uSoilNight/);
  }
  assert.equal(SURF.soilNight.value, 0, '낮(시작값)에는 더하지 않음');
});

test('밤 흙 밝기: 보이되 낮처럼 밝지는 않음', () => {
  const READABLE = 0.1, DAYLIKE = 0.4;
  assert.ok(SOIL_NIGHT >= READABLE && SOIL_NIGHT < DAYLIKE);
});

test('흙이 아닌 재질(나무)은 밤에 밝히지 않음', () => {
  const sh = compile(enhanceMaterial(new THREE.MeshStandardMaterial({ name: 'wood' }), 'wood'));
  assert.doesNotMatch(sh.fragmentShader, /uSoilNight/);
});
