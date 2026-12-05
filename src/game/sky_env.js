// 하늘 환경맵용 장면: 위는 파란 하늘, 지평선은 밝게, 아래는 풀빛 반사광 (PMREM 으로 구워 scene.environment 로 씀)
// 예전 RoomEnvironment(실내 방 조명)를 바꿈: 바깥 농장에 맞는 위에서 오는 빛 → 몸 위쪽은 밝고 아래쪽은 어두움
// 받을 파일 없음 (코드로 만듦). 세기·밤낮은 scene.environmentIntensity 가 맡음
import * as THREE from 'three';

/** 높이(y: -1 아래 ~ 1 위)별 하늘빛 [r, g, b] (선형, 1 넘을 수 있음) */
export const SKY_ENV = {
  zenith: [0.42, 0.62, 1.0],
  horizon: [1.35, 1.32, 1.25],
  ground: [0.26, 0.32, 0.18],
};

export function skyEnvColor(y) {
  const { zenith, horizon, ground } = SKY_ENV;
  if (y >= 0) { const t = Math.pow(y, 0.6); return horizon.map((h, i) => h + (zenith[i] - h) * t); }
  const t = Math.min(1, -y * 3); // 지평선 아래는 금방 땅빛
  return horizon.map((h, i) => h + (ground[i] - h) * t);
}

export class SkyEnvironment extends THREE.Scene {
  constructor() {
    super();
    const geo = new THREE.SphereGeometry(10, 32, 16);
    const pos = geo.attributes.position, col = new Float32Array(pos.count * 3);
    for (let i = 0; i < pos.count; i++) col.set(skyEnvColor(pos.getY(i) / 10), i * 3);
    geo.setAttribute('color', new THREE.BufferAttribute(col, 3));
    this.add(new THREE.Mesh(geo, new THREE.MeshBasicMaterial({ vertexColors: true, side: THREE.BackSide })));
  }

  dispose() { this.traverse((o) => { o.geometry?.dispose(); o.material?.dispose(); }); }
}
