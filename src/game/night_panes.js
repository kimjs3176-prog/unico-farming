// 밤 창문 불빛: 외양간 창·다락문과 돌 풍차 창. 한 메시라 그리기는 밤에만 한 번 (낮엔 숨김)
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

/** 가장 어두울 때의 불빛 진하기 (0~1), 이보다 밝은 때(nightK)는 숨김 */
export const PANE_GLOW = 0.95, PANE_FROM = 0.02;
const WARM = 0xffb765;
/** 외양간 모델 좌표(메시 -1~1)에서 불빛 판: [가운데 x, y, z, 너비, 높이, y 회전]. 벽 안쪽에 두어 뚫린 창으로만 보임 */
const BARN_PANES = [
  [0.78, -0.24, 0, 1.6, 0.36, Math.PI / 2], [-0.78, -0.24, 0, 1.6, 0.36, -Math.PI / 2],
  [0, 0.235, 0.9, 0.38, 0.31, 0],
];

/** 합칠 수 있게 위치·법선만 남김 (법선이 없으면 높음 품질의 구석 어둠 계산이 그 자리를 까맣게 칠함) */
const strip = (g) => { const o = g.index ? g.toNonIndexed() : g.clone(); for (const k of Object.keys(o.attributes)) if (k !== 'position' && k !== 'normal') o.deleteAttribute(k); return o; };

/** 놓인 건물에서 불빛 판을 만듦 (없는 모델은 건너뜀). 만들 것이 없으면 null */
export function nightPanes({ barn = null, mill = null } = {}) {
  const geos = [];
  const first = (o, f) => { let r = null; o?.updateMatrixWorld(true); o?.traverse((m) => { if (!r && m.isMesh && f(m)) r = m; }); return r; };
  const b = first(barn, () => true);
  if (b) for (const [x, y, z, w, h, ry] of BARN_PANES) geos.push(strip(new THREE.PlaneGeometry(w, h).rotateY(ry).translate(x, y, z)).applyMatrix4(b.matrixWorld));
  const p = first(mill, (m) => m.material?.name === 'iron_dark'); // 풍차 창유리
  if (p) geos.push(strip(p.geometry).applyMatrix4(p.matrixWorld));
  if (!geos.length) return null;
  const mat = new THREE.MeshBasicMaterial({ color: WARM, transparent: true, opacity: 0, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 });
  const mesh = new THREE.Mesh(mergeGeometries(geos, false), mat);
  mesh.name = 'nightPanes';
  mesh.visible = false;
  mesh.setNight = (k) => { mesh.visible = k > PANE_FROM; mat.opacity = k * PANE_GLOW; };
  return mesh;
}
