import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

// 전망대의 장소별 색. 장식은 입력·카메라·충돌과 무관한 고정 메시.
export const LOOKOUT_COLORS = { sunrise: 0xd85c4d, wind: 0x2a8c87, meadow: 0x9356a2, west: 0x467cab };
const flags = new Map();
const material = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.88, side: THREE.DoubleSide });
const color = (geo, hex) => {
  const c = new THREE.Color(hex), n = geo.attributes.position.count;
  const rgb = new Float32Array(n * 3);
  for (let i = 0; i < rgb.length; i += 3) rgb.set([c.r, c.g, c.b], i);
  geo.setAttribute('color', new THREE.BufferAttribute(rgb, 3));
  return geo;
};
const box = (w, h, d, x, y, z, c) => color(new THREE.BoxGeometry(w, h, d).toNonIndexed().translate(x, y, z), c);
function pennantGeometry(ink) {
  if (flags.has(ink)) return flags.get(ink);
  const shape = new THREE.Shape();
  shape.moveTo(0, 0.44); shape.lineTo(0.92, 0.44); shape.lineTo(0.74, 0.21); shape.lineTo(0.92, 0); shape.lineTo(0, 0);
  const cloth = color(new THREE.ShapeGeometry(shape).toNonIndexed().translate(0.035, 1.44, 0), ink);
  const stripe = (z) => box(0.63, 0.055, 0.016, 0.35, 1.79, z, 0xffdeb1);
  const parts = [
    cloth, stripe(-0.008), stripe(0.008),
    box(0.087, 1.91, 0.087, 0, 0.94, 0, 0x79563d),
    box(0.17, 0.08, 0.17, 0, 0.06, 0, 0xc3a081),
    color(new THREE.OctahedronGeometry(0.092).translate(0, 1.94, 0), 0xffc673),
  ];
  const geo = mergeGeometries(parts);
  parts.forEach(p => p.dispose());
  flags.set(ink, geo);
  return geo;
}

export function lookoutPennant(id) {
  const m = new THREE.Mesh(pennantGeometry(LOOKOUT_COLORS[id] ?? LOOKOUT_COLORS.west), material);
  m.name = '전망대 풍경 깃발';
  return m;
}
