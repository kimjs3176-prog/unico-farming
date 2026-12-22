// 스마트팜 온실 베드의 토마토 포기 (InstancedMesh 하나 = 그리기 한 번). 온실 모델의 초록 베드 윗면(0.33m)에 심음
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

export const BED_TOP = 0.33;
export const HOUSE_Z = [-3.2, 0, 3.2]; // 온실 세 동의 가운데 줄 (모델 좌표)
export const ROW_Z = [-0.6, 0, 0.6];   // 한 동에 베드 세 줄
const HALF_X = 3.4, STEP = 0.48;
const FILM_R = 1.4; // 둥근 비닐 지붕 반지름

/** 포기 자리: [{x, z, s(크기), r(돌림)}] — 고정 순서라 늘 같은 모양. 가장자리 줄은 비닐에 닿지 않게 낮게 */
export function bedSpots() {
  const out = [];
  let k = 7;
  const rnd = () => (k = (k * 16807) % 2147483647) / 2147483647;
  for (const h of HOUSE_Z) for (const r of ROW_Z) {
    for (let x = -HALF_X; x <= HALF_X + 1e-6; x += STEP) out.push({ x: x + (rnd() - 0.5) * 0.12, z: h + r + (rnd() - 0.5) * 0.06, s: (r ? 0.82 : 1) * (0.88 + rnd() * 0.24), r: rnd() * Math.PI * 2 });
  }
  return out;
}

/** 한 포기: 줄기 + 잎 덩이 셋 + 토마토 넷 (빨강·주황·풋열매) */
export function plantGeometry() {
  const parts = [], c = new THREE.Color();
  const put = (geo, hex, x, y, z) => {
    const g = geo.index ? geo.toNonIndexed() : geo;
    g.deleteAttribute('uv');
    g.translate(x, y, z);
    c.setHex(hex);
    const n = g.attributes.position.count, a = new Float32Array(n * 3);
    for (let i = 0; i < n; i++) a.set([c.r, c.g, c.b], i * 3);
    g.setAttribute('color', new THREE.BufferAttribute(a, 3));
    parts.push(g);
  };
  const leaf = (r, sy) => new THREE.IcosahedronGeometry(r, 0).scale(1, sy, 1);
  put(new THREE.CylinderGeometry(0.018, 0.024, 0.62, 4, 1, true), 0x6f9a3c, 0, 0.31, 0);
  put(leaf(0.2, 0.62), 0x4f9a3a, 0.02, 0.17, 0);
  put(leaf(0.17, 0.66), 0x62b045, -0.03, 0.37, 0.02);
  put(leaf(0.12, 0.8), 0x7cc653, 0.02, 0.56, -0.01);
  for (const [hex, x, y, z] of [[0xe8452f, 0.16, 0.2, 0.09], [0xe8452f, -0.14, 0.27, 0.12], [0xf08a2e, 0.1, 0.39, -0.12], [0xa9c94a, -0.1, 0.46, -0.08]]) put(new THREE.OctahedronGeometry(0.055, 1), hex, x, y, z);
  const geo = mergeGeometries(parts);
  geo.computeVertexNormals();
  return geo;
}

/** 비닐 지붕 높이 (한 동 가운데 줄에서 z 만큼 떨어진 곳) */
export const filmHeight = (z) => Math.sqrt(Math.max(0, FILM_R * FILM_R - z * z));

export function bedPlants(at) {
  const spots = bedSpots();
  const im = new THREE.InstancedMesh(plantGeometry(), new THREE.MeshLambertMaterial({ vertexColors: true }), spots.length);
  const m = new THREE.Matrix4(), q = new THREE.Quaternion(), p = new THREE.Vector3(), s = new THREE.Vector3(), up = new THREE.Vector3(0, 1, 0);
  spots.forEach((o, i) => im.setMatrixAt(i, m.compose(p.set(o.x, BED_TOP - 0.03, o.z), q.setFromAxisAngle(up, o.r), s.setScalar(o.s))));
  im.position.set(at.x, 0, at.z);
  im.computeBoundingSphere();
  im.receiveShadow = true;
  im.name = 'bedPlants';
  return im;
}
