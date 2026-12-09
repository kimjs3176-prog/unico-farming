// 낚시터 도착 장면: 보행 판정과 분리된, 얇은 목재와 밝은 끝단만 그린다.
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

export const DOCK_DECK_Y = 0.08;
const BOARD_TONES = [0xb48759, 0xc29767, 0xb98e64, 0xac805b, 0xc99e70, 0xbe9060];
const OAK = 0x805f46;
const TRIM = 0xd0a16c;
const INLAY = 0xf0d29b;

// 부두가 넓어지는 자리의 예전 직사각형 겹침은 제거한다. 아래 z 구간의 갈대·연잎
// 난수는 예전 판자 배치와 같은 수만큼 읽어 기존 물가를 그대로 둔다.
export function lakeDockBoards(pier, rnd) {
  const [walkway, platform] = pier;
  const tones = pier.map(({ z0, z1 }) => {
    const samples = [];
    for (let z = z0 + 0.15; z < z1 - 0.1; z += 0.3) samples.push(rnd());
    return samples;
  });
  return [walkway, platform].flatMap((r, i) => {
    const end = i ? r.z1 : Math.min(r.z1, platform.z0);
    const count = Math.ceil((end - r.z0) / 0.3 - 1e-6);
    const pitch = (end - r.z0) / count;
    return Array.from({ length: count }, (_, j) => ({
      x0: r.x0 + 0.025, x1: r.x1 - 0.025, z0: r.z0 + pitch * j + 0.011,
      z1: r.z0 + pitch * (j + 1) - 0.011,
      tone: BOARD_TONES[(j + Math.floor((tones[i][j % tones[i].length] ?? 0) * BOARD_TONES.length)) % BOARD_TONES.length],
    }));
  });
}

const box = (w, h, d, x, y, z) => new THREE.BoxGeometry(w, h, d).translate(x, y, z);

// 기존 밝은/어두운 목재 묶음과 거칠기를 맞춘다. 목재 색과 장식은 한 재질의 정점 색이다.
function batch(parts, name, roughness) {
  for (const [g, hex] of parts) {
    const n = g.getAttribute('position').count;
    const { r, g: green, b } = new THREE.Color(hex);
    const colors = new Float32Array(3 * n);
    for (let i = 0; i < n; i++) colors.set([r, green, b], i * 3);
    g.setAttribute('color', new THREE.BufferAttribute(colors, 3));
  }
  const geometry = mergeGeometries(parts.map(([g]) => g));
  for (const [g] of parts) g.dispose();
  const mesh = new THREE.Mesh(geometry, new THREE.MeshStandardMaterial({ vertexColors: true, roughness }));
  mesh.name = name;
  return mesh;
}

export function lakeDockArt(pier, rnd) {
  const [walkway, platform] = pier, top = DOCK_DECK_Y;
  const deck = lakeDockBoards(pier, rnd).map(({ x0, x1, z0, z1, tone }) => [
    box(x1 - x0, 0.066, z1 - z0, (x0 + x1) / 2, top - 0.033, (z0 + z1) / 2), tone,
  ]);
  const frame = [];
  for (const [i, r] of pier.entries()) {
    const end = i ? r.z1 : Math.min(r.z1, platform.z0);
    for (const x of [r.x0 + 0.075, r.x1 - 0.075]) {
      frame.push([box(.15, .13, end - r.z0, x, top - .082, (end + r.z0) / 2), OAK]);
      // 판자보다 몇 mm만 올라온 넓은 마감재: 낮은 품질에서도 끝단이 선명하다.
      deck.push([box(.115, .043, end - r.z0, x, top - .015, (end + r.z0) / 2), TRIM]);
      for (let z = r.z0 + (i ? 0.1 : 1.6); z <= end; z += 2) {
        frame.push([new THREE.CylinderGeometry(.069, .085, .70, 8).translate(x, .098, z), OAK]);
        deck.push([new THREE.CylinderGeometry(.086, .078, .05, 8).translate(x, .450, z), TRIM]);
      }
    }
  }
  // 넓은 낚시 자리의 양 끝에 넓은 ㄱ자 상감: 난간처럼 길을 막지 않는다.
  for (const sx of [-1, 1]) {
    const x = sx < 0 ? platform.x0 + .16 : platform.x1 - .16;
    const z = platform.z1 - .15, y = top + .002;
    deck.push([box(.12, .012, .405, x, y, z - .2575), INLAY]);
    deck.push([box(.45, .012, .11, x - sx * .165, y, z), INLAY]);
  }
  // 땅에서 데크로 올라서는 첫 판을 가로지르는 따뜻한 밝은 목재.
  const x = (walkway.x0 + walkway.x1) / 2;
  deck.push([box(walkway.x1 - walkway.x0 - .28, .014, .15, x, top + .003, walkway.z0 + .15), INLAY]);
  const model = new THREE.Group();
  model.name = 'LakeDock';
  model.add(batch(deck, 'LakeDockPlanks', 0.85), batch(frame, 'LakeDockSupports', 0.9));
  return model;
}
