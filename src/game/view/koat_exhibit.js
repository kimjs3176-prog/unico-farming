// 저비용 KOAT 전시 소품: 한 재질에 정점 색을 굽고, 온실 비닐만 따로 그린다.
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

const PAINT = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.78 });
const FILM = new THREE.MeshStandardMaterial({
  color: 0xb9e6db, opacity: 0.36, roughness: 0.35, transparent: true,
  depthWrite: false, side: THREE.DoubleSide, forceSinglePass: true,
});
const SOIL = 0x685044;

const hull = (parts, name) => {
  for (const [geometry, hex] of parts) {
    const count = geometry.getAttribute('position').count;
    const { r, g, b } = new THREE.Color(hex);
    const colors = new Float32Array(count * 3);
    for (let i = 0; i < count; i++) colors.set([r, g, b], i * 3);
    geometry.setAttribute('color', new THREE.BufferAttribute(colors, 3));
  }
  const merged = mergeGeometries(parts.map(([geometry]) => geometry));
  for (const [geometry] of parts) geometry.dispose();
  const mesh = new THREE.Mesh(merged, PAINT);
  mesh.name = name;
  return mesh;
};

const box = (parts, c, w, h, d, x, y, z) => parts.push([new THREE.BoxGeometry(w, h, d).translate(x, y, z), c]);
const leaf = (parts, c, x, y, z, r, tilt) => parts.push([
  new THREE.OctahedronGeometry(r).scale(1, 0.38, 0.66).rotateZ(tilt).translate(x, y, z), c,
]);

// Octahedra are inherently non-indexed; normalize all shapes before merging.
const bake = (parts, name) => hull(parts.map(([g, c]) => {
  if (!g.index) return [g, c];
  const nonIndexed = g.toNonIndexed(); g.dispose();
  return [nonIndexed, c];
}), name);

export function seedDisplay() {
  const parts = [];
  const feet = 0x94644f, tray = 0xcb8757, edge = 0xe9b67c;
  box(parts, tray, 1.34, .13, .78, 0, .43, 0);
  for (const x of [-.52, .52]) for (const z of [-.27, .27]) box(parts, feet, .09, .38, .09, x, .19, z);
  for (const z of [-.37, .37]) box(parts, edge, 1.34, .07, .06, 0, .52, z);
  for (const x of [-.64, 0, .64]) box(parts, edge, .06, .07, .7, x, .52, 0);
  for (const x of [-.49, -.32, -.15, .15, .32, .49]) for (const z of [-.21, .16]) {
    const tall = x > 0, top = tall ? .68 : .6;
    box(parts, SOIL, .12, .075, .17, x, .52, z);
    box(parts, 0x6b8849, .022, top - .535, .025, x, (.535 + top) / 2, z);
    leaf(parts, tall ? 0x537d52 : 0x82a74b, x - .035, top, z, tall ? .066 : .053, -.5);
    leaf(parts, tall ? 0x94b96b : 0xb4be55, x + .038, top + .015, z, tall ? .07 : .055, .42);
  }
  box(parts, 0xedddaa, .32, .08, .022, 0, .43, .398);
  return bake(parts, 'KOAT_SeedTrays');
}

const ARCH = [[-.57, .18], [-.57, .62], [-.45, .88], [-.24, 1.04], [0, 1.09], [.24, 1.04], [.45, .88], [.57, .62], [.57, .18]];

export function greenhouseDisplay() {
  const parts = [], frame = 0x62998b;
  box(parts, 0xc69b73, 1.27, .15, 1.08, 0, .075, 0);
  for (const z of [-.48, 0, .48]) {
    const curve = new THREE.CatmullRomCurve3(ARCH.map(([x, y]) => new THREE.Vector3(x, y, z)));
    parts.push([new THREE.TubeGeometry(curve, 14, .031, 5), frame]);
  }
  box(parts, frame, .065, .06, 1.02, 0, 1.09, 0);
  for (const x of [-.56, .56]) box(parts, frame, .06, .055, 1.02, x, .36, 0);
  for (const x of [-.27, .27]) {
    box(parts, SOIL, .28, .13, .87, x, .22, 0);
    for (const z of [-.35, -.12, .12, .35]) {
      leaf(parts, 0x53935c, x - .043, .33, z, .102, -.48);
      leaf(parts, 0x91b762, x + .044, .36, z, .11, .48);
    }
  }
  // Open ends keep the planted rows visible; one low-poly wrap, no new texture.
  const vertices = [], indices = [];
  for (let i = 0; i < ARCH.length; i++) {
    const [x, y] = ARCH[i], n = 2 * i;
    vertices.push(x, y - .008, -.476, x, y - .008, .476);
    if (i) indices.push(n - 2, n - 1, n, n - 1, n + 1, n);
  }
  const cover = new THREE.BufferGeometry();
  cover.setAttribute('position', new THREE.Float32BufferAttribute(vertices, 3));
  cover.setIndex(indices); cover.computeVertexNormals();
  const film = new THREE.Mesh(cover, FILM);
  film.name = 'KOAT_GreenhouseFilm';
  const group = new THREE.Group();
  group.name = 'KOAT_MiniGreenhouse';
  group.add(bake(parts, 'KOAT_GreenhouseFrame'), film);
  return group;
}

export function tractorDisplayBase() {
  const parts = [];
  box(parts, 0x9d765f, 1.14, .1, 1.98, 0, .05, 0);
  box(parts, 0xd1ac83, 1.1, .025, 1.94, 0, .109, 0);
  for (const x of [-.515, .515]) for (const z of [-.73, -.24, .24, .73]) box(parts, 0xf7d67d, .038, .015, .17, x, .127, z);
  return bake(parts, 'KOAT_TractorPlinth');
}
