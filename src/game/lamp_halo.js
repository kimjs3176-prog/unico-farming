// 가로등 빛무리: 해질녘·밤에 등 머리 둘레가 따뜻하게 번져 보이게 (블룸이 없는 낮음·보통 단계에서도)
//  가로등 전부를 사각형 하나씩 카메라 쪽으로 세운 InstancedMesh 한 덩어리 → 그리기 1번, 실제 광원·그림자 없음
import * as THREE from 'three';

/** 빛무리 지름(m)·색·카메라 쪽으로 당기는 거리(등 머리 유리에 묻히지 않게)·세기 */
export const HALO = { size: 1.9, color: 0xff8a3a, pull: 0.35, gain: 1.25 }; // gain: 가장 셀 때 세기 (진한 주황은 어두워 보여 조금 키움)

/** 가운데에서 바깥으로 갈수록 세기 (0~1, r: 가운데 0 ~ 가장자리 1) — 셰이더와 같은 식 (테스트용) */
export function haloFalloff(r) {
  const t = Math.max(0, 1 - r);
  return t * t * 0.55 + Math.pow(t, 8) * 0.45;
}

const vert = /* glsl */`
  uniform float uSize;
  uniform float uPull;
  varying vec2 vUv;
  void main() {
    vUv = position.xy * 2.0; // -1..1
    vec4 mv = modelViewMatrix * instanceMatrix * vec4(0.0, 0.0, 0.0, 1.0);
    mv.xy += position.xy * uSize;
    mv.xyz += normalize(-mv.xyz) * uPull;
    gl_Position = projectionMatrix * mv;
  }`;

const frag = /* glsl */`
  uniform vec3 uColor;
  uniform float uI;
  varying vec2 vUv;
  void main() {
    float t = max(0.0, 1.0 - length(vUv));
    float a = t * t * 0.55 + pow(t, 8.0) * 0.45;
    gl_FragColor = vec4(uColor * a * uI, 1.0);
    #include <tonemapping_fragment>
    #include <colorspace_fragment>
  }`;

/**
 * heads: 등 머리 자리(Vector3 배열) → 빛무리 메시 (장면에 넣어 씀). 없으면 null
 *  setLampHalo(mesh, k): k = 해질녘 정도 0~1 (0 이면 그리지 않음)
 */
export function createLampHalos(heads) {
  if (!heads?.length) return null;
  const geo = new THREE.PlaneGeometry(1, 1);
  const mat = new THREE.ShaderMaterial({
    uniforms: { uSize: { value: HALO.size }, uPull: { value: HALO.pull }, uColor: { value: new THREE.Color(HALO.color) }, uI: { value: 0 } },
    vertexShader: vert, fragmentShader: frag,
    transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, fog: false,
  });
  const mesh = new THREE.InstancedMesh(geo, mat, heads.length);
  const m = new THREE.Matrix4();
  heads.forEach((p, i) => mesh.setMatrixAt(i, m.makeTranslation(p.x, p.y, p.z)));
  mesh.instanceMatrix.needsUpdate = true;
  mesh.computeBoundingSphere(); // 인스턴스 자리 전체를 덮는 경계 (화면 밖 가로등만 있으면 그리지 않음)
  if (mesh.boundingSphere) mesh.boundingSphere.radius += HALO.size;
  mesh.frustumCulled = true;
  mesh.renderOrder = 2; // 빛 웅덩이(1) 다음
  mesh.castShadow = mesh.receiveShadow = false;
  mesh.name = 'lampHalos';
  mesh.visible = false;
  return mesh;
}

/** 놓인 등 모델의 머리(전구 한가운데) 자리. 전구를 못 찾으면 null */
export function lampHeadOf(obj) {
  obj.updateMatrixWorld(true);
  const box = new THREE.Box3();
  obj.traverse((o) => { if (isLampBulb(o)) box.expandByObject(o); });
  return box.isEmpty() ? null : box.getCenter(new THREE.Vector3());
}

/** 바닥 불빛 고임의 지름(m)·가장 밝을 때 진하기 (마을 가로등과 같게) */
export const POOL = { size: 6.5, color: 0xff8f3c, max: 0.42 };
const FLAT = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(1, 0, 0), -Math.PI / 2), ONE = new THREE.Vector3(1, 1, 1);
/** (x, z) 에서 비탈에 맞춘 고임의 자리·기울기 (둘레 네 점의 높이로 구함, 볼록한 땅에도 묻히지 않게 조금 띄움) */
export function poolPose(x, z, heightAt, r = POOL.size * 0.35) {
  const e = heightAt(x + r, z), w = heightAt(x - r, z), s = heightAt(x, z + r), n = heightAt(x, z - r), c = heightAt(x, z);
  const up = new THREE.Vector3((w - e) / (2 * r), 1, (n - s) / (2 * r)).normalize();
  const quaternion = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), up).multiply(FLAT);
  return { position: new THREE.Vector3(x, Math.max(c, (e + w + n + s) / 4) + 0.03 + Math.abs((e + w + n + s) / 4 - c) * 0.5, z), quaternion };
}
/** 바닥 불빛 고임 여러 개를 그리기 1번에 (poses: poolPose 배열). 없으면 null */
export function createLampPools(spots, map = null) {
  if (!spots?.length) return null;
  const mat = new THREE.MeshBasicMaterial({ map, color: POOL.color, transparent: true, opacity: 0, blending: THREE.AdditiveBlending, depthWrite: false, fog: false });
  const mesh = new THREE.InstancedMesh(new THREE.PlaneGeometry(POOL.size, POOL.size), mat, spots.length), m = new THREE.Matrix4();
  spots.forEach((p, i) => mesh.setMatrixAt(i, m.compose(p.position, p.quaternion, ONE)));
  mesh.computeBoundingSphere();
  mesh.renderOrder = 1;
  mesh.name = 'lampPools';
  mesh.visible = false;
  return mesh;
}
export function setLampPools(mesh, k) {
  if (!mesh) return;
  mesh.visible = k > 0.02;
  mesh.material.opacity = k * POOL.max;
}

export function setLampHalo(mesh, k) {
  if (!mesh) return;
  const v = Math.max(0, Math.min(1, k));
  mesh.material.uniforms.uI.value = v * HALO.gain;
  mesh.visible = v > 0.02;
}

// 표준 재질은 빛을 내지 않는 기둥도 emissiveIntensity 기본값이 1이다.
// 검은 발광색까지 경계에 포함하면 빛무리가 전구와 바닥 사이에 맺힌다.
export function isLampBulb(o) {
  return o.isMesh && o.material.emissiveIntensity > 0 && o.material.emissive.getHex() !== 0;
}
