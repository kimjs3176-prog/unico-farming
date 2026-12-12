import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

// 장터 차양에 매단 전구. 전선과 전구를 한 메시로 묶고 계절이 바뀔 때만 색을 교체한다.
const PALETTES = [
  [0xff93ad, 0xffe4ac, 0xfffaf0],
  [0x55e2d6, 0xffdd68, 0xf4ffff],
  [0xff8844, 0xffcc59, 0xffecd0],
  [0x95deff, 0xfffbec, 0xff7364],
];
export function marketLights({ x, z }) {
  const parts = [], bulbs = [];
  const cable = new THREE.CatmullRomCurve3(Array.from({ length: 17 }, (_, i) =>
    new THREE.Vector3((i - 8) * 0.18, 2.43 - 0.22 * Math.abs(Math.sin(i * Math.PI / 8)), 1.01)
  ));
  // 차양 양 끝과 가운데에 고정한 두 개의 곡선
  parts.push(new THREE.TubeGeometry(cable, 32, 0.015, 4, false));
  for (let i = 1; i < 16; i += 2) {
    const p = cable.points[i];
    parts.push(new THREE.CylinderGeometry(0.038, 0.048, 0.09, 6).translate(p.x, p.y - 0.04, p.z));
    const bulb = new THREE.SphereGeometry(0.086, 8, 6).scale(1, 1.18, 1).translate(p.x, p.y - 0.16, p.z);
    bulbs.push(bulb);
  }
  const first = parts.reduce((n, g) => n + g.attributes.position.count, 0);
  const count = bulbs[0].attributes.position.count;
  const geometry = mergeGeometries(parts.concat(bulbs));
  const colors = new THREE.BufferAttribute(new Float32Array(geometry.attributes.position.count * 3), 3);
  geometry.setAttribute('color', colors);
  const mesh = new THREE.Mesh(geometry, new THREE.MeshBasicMaterial({ vertexColors: true }));
  mesh.position.set(x, 0, z);
  mesh.name = 'MarketLights';
  let season = -1;
  return { mesh, update(index, dusk) {
    if (index !== season) {
      season = index;
      const c = new THREE.Color(0x563c30);
      for (let i = 0; i < colors.count; i++) {
        if (i >= first && (i - first) % count === 0) c.setHex(PALETTES[index][((i - first) / count) % 3]);
        colors.setXYZ(i, c.r, c.g, c.b);
      }
      colors.needsUpdate = true;
    }
    mesh.material.color.setScalar(0.85 + 1.15 * dusk);
  } };
}
