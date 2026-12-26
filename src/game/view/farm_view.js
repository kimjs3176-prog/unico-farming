import * as THREE from 'three';
import { SURF, soilGlow } from '../surface.js';
import { reducedMotion } from '../juice.js';
import { FarmSim } from '../sim/farm.js';
import { LAYOUT } from '../world.js';
import { CROPS } from '../sim/crops.js';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { touchUI } from '../input.js';
import { josa } from '../sim/josa.js';
import { ProduceFactory } from './farm_produce.js';
import { SeedChip } from '../../ui/seed_chip.js';
import { reward, harvestTier, harvestSound } from '../reward.js';

/** 경작지 3D 표현 + 근접 상호작용 */
// 갈지 않은 밭: 거친 흙 (지면 페인트 위에 살짝 진하게)
/** 한 칸 안 세 포기 위치 (삼각형) */
const PLANT_SPOTS = [[-0.42, -0.3], [0.42, -0.3], [0, 0.42]];

/** 잡초 (가늘고 뾰족한 풀 다발) */
const WEED_GEO = (() => {
  const parts = [];
  for (let k = 0; k < 7; k++) {
    const c = new THREE.ConeGeometry(0.045, 0.32 + (k % 3) * 0.08, 4);
    c.rotateZ(((k % 2) - 0.5) * 0.5).rotateY(k * 0.9);
    c.translate(Math.cos(k * 2.1) * 0.12, 0.16, Math.sin(k * 2.1) * 0.12);
    parts.push(c);
  }
  return mergeGeometries(parts);
})();
const FERT_TINT = new THREE.Color(0.78, 0.68, 0.62);
const WEED_MAT = new THREE.MeshStandardMaterial({ color: 0x5e8f2e, roughness: 0.9 });

/** 빈 밭 흙 질감: 갈기 전의 다져진 맨흙 (고랑 없음) — 따뜻한 진한 흙 + 큰 얼룩 + 옅은 자갈 + 다져진 테두리 + 가장자리 풀 몇 포기 */
function soilTexture() {
  if (typeof document === 'undefined') return null;
  const N = 128, c = document.createElement('canvas');
  c.width = c.height = N;
  const g = c.getContext('2d'), img = g.createImageData(N, N);
  let seed = 7;
  const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
  // 큰 얼룩: 8x8 격자 값 노이즈를 부드럽게 보간 (가장자리 이어지게 감쌈)
  const G = 8, cell = Array.from({ length: G * G }, rnd);
  const at = (i, j) => cell[((j + G) % G) * G + ((i + G) % G)];
  const sm = (t) => t * t * (3 - 2 * t);
  const blotch = (u, v) => {
    const x = u * G, y = v * G, i = Math.floor(x), j = Math.floor(y), fx = sm(x - i), fy = sm(y - j);
    const a = at(i, j) + (at(i + 1, j) - at(i, j)) * fx, b = at(i, j + 1) + (at(i + 1, j + 1) - at(i, j + 1)) * fx;
    return a + (b - a) * fy;
  };
  for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
    const u = x / (N - 1), v = y / (N - 1);
    const grain = rnd();
    let shade = 1 + (blotch(u, v) - 0.5) * 0.32 + (grain - 0.5) * 0.08; // 얼룩 ±0.16, 알갱이 ±0.04
    if (grain > 0.98) shade *= 1.14;                                    // 옅은 자갈 (약 2%)
    const edge = Math.min(u, 1 - u, v, 1 - v);                          // 가장자리까지 거리
    const a = Math.min(1, edge / 0.045) ** 1.2;                         // 바깥 6px 만 풀밭으로 녹아듦
    const rim = Math.max(0, 1 - Math.abs(edge - 0.07) / 0.022);         // 안쪽 3~4px 다져진 테두리
    shade *= 1 - 0.28 * Math.min(1, rim * 1.6);
    const i = (y * N + x) * 4;
    img.data[i] = 128 * shade;
    img.data[i + 1] = 98 * shade;
    img.data[i + 2] = 70 * shade;
    img.data[i + 3] = 255 * a;
  }
  // 가장자리 풀 몇 포기 (2~3px 덩이, 테두리 안쪽 가까이)
  for (let k = 0; k < 34; k++) {
    const side = k % 4, along = 0.08 + rnd() * 0.84, inset = 0.03 + rnd() * 0.1;
    const cu = side === 0 ? inset : side === 1 ? 1 - inset : along, cv = side === 2 ? inset : side === 3 ? 1 - inset : along;
    const cx = Math.round(cu * (N - 1)), cy = Math.round(cv * (N - 1)), r = 1 + (rnd() > 0.5 ? 1 : 0);
    for (let dy = -r; dy <= r; dy++) for (let dx = -r; dx <= r; dx++) {
      if (dx * dx + dy * dy > r * r + 0.5 || rnd() < 0.25) continue;
      const px = cx + dx, py = cy + dy;
      if (px < 0 || py < 0 || px >= N || py >= N) continue;
      const i = (py * N + px) * 4, l = 0.85 + rnd() * 0.3;
      img.data[i] = 84 * l; img.data[i + 1] = 132 * l; img.data[i + 2] = 52 * l;
    }
  }
  g.putImageData(img, 0, 0);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 4;
  return t;
}
const EMPTY_MAT = new THREE.MeshStandardMaterial({ color: 0xffffff, map: soilTexture(), roughness: 1, transparent: true, opacity: 0.95, depthWrite: false, emissive: 0xffffff, emissiveIntensity: 0 });
EMPTY_MAT.emissiveMap = EMPTY_MAT.map; // 밤에 빈 칸도 흙빛으로 (SURF.soilNight)

/** 한 장의 텍스처에 물방울·잡초·수확 바구니. 기기별 이모지 글꼴에 의존하지 않는다. */
function badgeTexture() {
  if (typeof document === 'undefined') return null;
  const c = document.createElement('canvas');
  c.width = 192; c.height = 64;
  const x = c.getContext('2d');
  x.lineCap = x.lineJoin = 'round';
  for (const [i, ink] of ['#126ea2', '#456e30', '#a15415'].entries()) {
    x.save(); x.translate(32 + i * 64, 32);
    x.fillStyle = '#fffdf0'; x.strokeStyle = ink; x.lineWidth = 3;
    x.beginPath(); x.arc(0, 0, 28, 0, Math.PI * 2); x.fill(); x.stroke();
    x.lineWidth = 4;
    if (!i) {
      x.fillStyle = '#42caff';
      x.beginPath(); x.moveTo(0,-18); x.bezierCurveTo(-43,29,43,29,0,-18); x.fill(); x.stroke();
      x.strokeStyle = 'white'; x.beginPath(); x.arc(0,5,7,1.9,3.1); x.stroke();
    } else if (i === 1) {
      x.fillStyle = '#91ce46';
      x.beginPath(); x.moveTo(-10,10); x.lineTo(-18,-7); x.lineTo(-6,1);
      x.lineTo(-4,-17); x.lineTo(3,0); x.lineTo(17,-12); x.lineTo(10,10); x.closePath(); x.fill(); x.stroke();
      x.beginPath(); x.moveTo(-16,15); x.lineTo(16,15); x.stroke();
    } else {
      x.beginPath(); x.moveTo(-12,-1); x.lineTo(-5,-14); x.moveTo(12,-1); x.lineTo(5,-14); x.stroke();
      x.fillStyle = '#ffc341';
      x.beginPath(); x.moveTo(-17,-2); x.lineTo(17,-2); x.lineTo(12,14); x.lineTo(-12,14); x.closePath(); x.fill(); x.stroke();
      x.beginPath(); x.moveTo(-4,4); x.lineTo(-4,8); x.moveTo(4,4); x.lineTo(4,8); x.stroke();
    }
    x.restore();
  }
  const map = new THREE.CanvasTexture(c);
  map.colorSpace = THREE.SRGBColorSpace;
  return map;
}

// 흙에 묻히지 않는 모서리 네 개. 모든 칸이 같은 지오메트리와 재질을 공유한다.
const CORNERS = new THREE.ShapeGeometry(Array.from({ length: 4 }, (_, i) => {
  const path = new THREE.Shape();
  path.moveTo(0.66, 1.09);
  path.lineTo(0.66, 1.02);
  path.lineTo(1.02, 1.02);
  path.lineTo(1.02, 0.66);
  path.lineTo(1.09, 0.66);
  path.lineTo(1.09, 1);
  path.quadraticCurveTo(1.09, 1.09, 1, 1.09);
  path.closePath();
  const center = new THREE.Vector2();
  return new THREE.Shape(path.getPoints().map(p => p.rotateAround(center, i * Math.PI / 2)));
}));
const FOCUS = new THREE.MeshBasicMaterial({ color: 0xfffce2, toneMapped: false });

const BADGE_SIZE = 0.5, BADGE_PX = [24, 36];
function badgePoints(tiles) {
  const n = tiles.length, pos = new Float32Array(n * 3), vis = new Float32Array(n), ph = new Float32Array(n);
  tiles.forEach((t, i) => { pos[i * 3] = t.x; pos[i * 3 + 1] = 1.3; pos[i * 3 + 2] = t.z; ph[i] = t.seed; });
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  geo.setAttribute('aVis', new THREE.BufferAttribute(vis, 1));
  geo.setAttribute('aPh', new THREE.BufferAttribute(ph, 1));
  geo.computeBoundingSphere();
  geo.boundingSphere.radius += 1;
  const map = badgeTexture();
  const mat = new THREE.ShaderMaterial({
    uniforms: { map: { value: map }, uTime: { value: 0 }, uVp: { value: 800 }, uDpr: { value: 1 }, uSize: { value: BADGE_SIZE }, uPx: { value: new THREE.Vector2(...BADGE_PX) } },
    vertexShader: `varying float vIcon; attribute float aVis; attribute float aPh;
      uniform float uTime, uVp, uDpr, uSize; uniform vec2 uPx;
      void main() {
        vIcon = aVis; vec3 p = position; p.y += sin(uTime * 3.0 + aPh) * 0.06;
        vec4 mv = modelViewMatrix * vec4(p, 1.0);
        gl_Position = projectionMatrix * mv;
        float px = uSize * projectionMatrix[1][1] * 0.5 * uVp / max(0.1, -mv.z);
        gl_PointSize = min(aVis, 1.0) * clamp(px, uPx.x * uDpr, uPx.y * uDpr);
      }`,
    fragmentShader: `varying float vIcon; uniform sampler2D map;
      void main() {
        if (vIcon < 0.5) discard;
        vec4 c = texture2D(map, vec2((vIcon - 1.0 + gl_PointCoord.x) / 3.0, 1.0 - gl_PointCoord.y));
        if (c.a < 0.05) discard;
        gl_FragColor = c;
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`,
    transparent: true, depthWrite: false,
  });
  if (!map) mat.visible = false;
  const pts = new THREE.Points(geo, mat);
  pts.renderOrder = 1;
  pts.visible = false;
  const vp = new THREE.Vector4();
  // 그리는 대상(화면·후처리 버퍼)의 실제 높이와 픽셀 비율
  pts.onBeforeRender = (r) => { r.getCurrentViewport?.(vp); if (vp.w > 0) mat.uniforms.uVp.value = vp.w; mat.uniforms.uDpr.value = r.getPixelRatio?.() || 1; };
  return { points: pts, vis: geo.attributes.aVis, mat };
}

const LAND_WAIT = 0.6;      // 씨앗·물이 땅에 닿기를 기다리는 한도 (동작 신호가 안 와도 이 뒤엔 보임)
const _hand = new THREE.Vector3();
const TILL_POP = 0.35;      // 갈린 밭 이랑이 솟는 시간
const PULL_FALLBACK = 0.45; // 뽑는 순간 신호가 안 오면 이때 수확물 등장
const ITEM_ARC = 0.3;       // 흙 → 머리 위
const ITEM_HOLD = 0.4;      // 머리 위에서 보여 주기
const TUG = 0.15;           // 뽑기 전 포기가 쭉 늘어나는 시간
const LEAVE = 0.25;         // 뽑힌 뒤 포기가 줄어들어 사라지는 시간
const CHAIN = new Set(['till', 'weed', 'plant', 'water', 'fert', 'harvest']);
const easeOutBack = (k) => { const c = 1.70158; return 1 + (c + 1) * (k - 1) ** 3 + c * (k - 1) ** 2; };

export class FarmView {
  constructor(game) {
    this.game = game;
    const { cols, rows, tile, origin } = LAYOUT.farm;
    this.sim = new FarmSim(cols * rows);
    this.sim.weedChance = 1 / 160; // 자라는 밭에 가끔 잡초 (호미로 김매기). 첫 수확 전에는 0
    this.tiles = [];
    for (let r = 0; r < rows; r++) {
      for (let c = 0; c < cols; c++) {
        const x = origin.x + (c - (cols - 1) / 2) * tile, z = origin.z + (r - (rows - 1) / 2) * tile;
        const plot = game.assets.clone('plot');
        plot.position.set(x, 0, z);
        plot.visible = false;
        game.world.scene.add(plot);
        // 빈 밭 표시(풀밭 위 연한 사각형)
        const empty = new THREE.Mesh(new THREE.PlaneGeometry(2.1, 2.1), EMPTY_MAT);
        empty.rotation.x = -Math.PI / 2;
        empty.position.set(x, 0.015, z);
        empty.receiveShadow = true;
        game.world.scene.add(empty);
        const ring = new THREE.Mesh(CORNERS, FOCUS);
        ring.rotation.x = -Math.PI / 2;
        ring.position.set(x, 0.03, z);
        ring.visible = false;
        game.world.scene.add(ring);
        this.tiles.push({ x, z, plot, empty, ring, dry: false, badge: 0, crop: null, cropKey: '', drops: null, seed: (r * 7 + c * 13) % 10 });
      }
    }
    this.dry = badgePoints(this.tiles);
    game.world.scene.add(this.dry.points);
    this.sim.on((type, i) => this.refresh(i));
    this.near = -1;
    this.produce = new ProduceFactory(game.assets);
    this.leaving = []; // 수확 뒤 줄어들며 사라지는 포기
    this.item = null;  // 머리 위로 들어 보이는 수확물 (한 번에 하나)
    this.buffered = false; // 호미질 중 누른 E (끝나면 이어서)
    this.seedChip = typeof document !== 'undefined' ? new SeedChip(game, this) : null;
  }

  /** 셰이더에서 떠 있는 표식의 중심을 화면으로 투영한다. 앞쪽 물체 너머로 누르지 않는다. */
  pickBadge(sx, sy, limit, touch) {
    if (!this.dry.points.visible) return -1;
    const camera = this.game.camera, v = this._badgePos ??= new THREE.Vector3();
    let best = -1, nearest = Infinity;
    for (let i = 0; i < this.tiles.length; i++) {
      const t = this.tiles[i];
      if (!t.badge) continue;
      v.set(t.x, t.badgeY + Math.sin(this.dry.mat.uniforms.uTime.value * 3 + t.seed) * 0.06, t.z);
      if (v.distanceTo(camera.position) > limit) continue;
      v.applyMatrix4(camera.matrixWorldInverse);
      const px = BADGE_SIZE * camera.projectionMatrix.elements[5] * innerHeight * 0.5 / -v.z;
      v.applyMatrix4(camera.projectionMatrix);
      if (v.z < -1 || v.z > 1) continue;
      const d = Math.hypot((v.x + 1) * innerWidth / 2 - sx, (1 - v.y) * innerHeight / 2 - sy);
      const radius = touch ? 22 : THREE.MathUtils.clamp(px, ...BADGE_PX) / 2;
      if (d < radius && d < nearest) { best = i; nearest = d; }
    }
    return best;
  }

  /** 첫 수확 보호 기간: '첫 수확 5개' 를 채우기 전 (잡초·까마귀 없음, 별 2개 보장) */
  get grace() {
    const q = this.game.quests;
    if (!q) return false;
    return !(q.claimed?.harvest5 || (q.progress?.harvest5 || 0) >= 5);
  }

  refresh(i) {
    const t = this.tiles[i], p = this.sim.plots[i];
    t.ring.position.y = p.state === 'empty' ? 0.03 : 0.23;
    t.plot.visible = p.state !== 'empty';
    if (p.weeds && !t.weeds) {
      t.weeds = new THREE.Group();
      for (const [dx, dz] of [[-0.7, 0.55], [0.65, 0.2], [-0.05, -0.75], [0.75, -0.65]]) { const w = new THREE.Mesh(WEED_GEO, WEED_MAT); w.position.set(dx, 0.12, dz); w.rotation.y = dx * 5; t.weeds.add(w); }
      t.weeds.position.set(t.x, 0, t.z);
      this.game.world.scene.add(t.weeds);
    }
    if (t.weeds) t.weeds.visible = !!p.weeds;
    t.empty.visible = p.state === 'empty';
    // 행동 우선순위와 동일하게, 마른 밭에도 잡초가 있으면 김매기 먼저.
    const badge = p.state === 'ready' ? 3 : p.state !== 'growing' ? 0 : p.weeds ? 2 : p.water <= 0 ? 1 : 0;
    if (badge !== t.badge) {
      t.badge = badge;
      t.dry = badge === 1;
      this.dry.vis.array[i] = badge;
      this.dry.vis.needsUpdate = true;
      this.dry.points.visible = this.tiles.some((o) => o.badge);
    }
    // 키가 큰 옥수수와 대왕 작물은 이삭 위에 표식을 둔다. 탭도 같은 높이를 읽는다.
    const h = p.crop === 'corn' ? 1.95 : p.crop === 'tomato' ? 1.45 : 1.3;
    const badgeY = badge === 3 ? (p.giant ? h * 1.65 : h) : 1.3;
    if (t.badgeY !== badgeY) {
      t.badgeY = badgeY;
      const position = this.dry.points.geometry.attributes.position;
      position.setY(i, badgeY);
      position.needsUpdate = true;
    }
    t.stage = this.sim.stage(i);
    t.wet = p.water > 0;
    // 물 준 흙은 어둡게
    t.plot.traverse((o) => { if (o.isMesh && !o.userData.mat) { o.userData.mat = soilGlow(o.material.clone()); o.material = o.userData.mat; o.userData.base = o.material.color.clone(); } });
    // 물 준 흙은 어둡게, 퇴비 준 흙은 검붉은 기름진 흙
    t.plot.traverse((o) => { if (o.isMesh) { o.material.color.copy(o.userData.base).multiplyScalar(p.water > 0 && !(t.wetHold > 0) ? 0.7 : 1); if (p.fert) o.material.color.multiply(FERT_TINT); } });
    const stage = t.stage;
    const key = p.crop ? `${p.crop}_${stage}` : '';
    if (key !== t.cropKey) {
      if (t.crop) this.game.world.scene.remove(t.crop);
      t.crop = null;
      const grew = t.cropKey && key && t.cropKey.split('_')[0] === key.split('_')[0];
      t.cropKey = key;
      if (p.crop) {
        // 한 칸에 세 포기 (조금씩 다른 크기·방향) → 풍성한 밭
        t.crop = new THREE.Group();
        t.plants = PLANT_SPOTS.map(([dx, dz], k) => {
          const m = this.game.assets.cloneCrop(p.crop, stage);
          m.position.set(dx, 0, dz);
          m.rotation.set(0, (t.seed + k * 2.3) % 6.28, 0, 'ZXY'); // 포기 방향과 무관하게 같은 쪽으로 휜다
          m.userData.jit = 0.9 + ((t.seed * 3 + k * 7) % 10) / 45; // 0.9~1.1
          m.userData.ph = t.seed + k * 1.7;
          t.crop.add(m);
          return m;
        });
        t.crop.position.set(t.x, 0.2, t.z);
        this.game.world.scene.add(t.crop);
        t.pop = grew ? 0.45 : 0.3; // 단계가 바뀌면 쑥 자라는 반동, 막 심으면 흙에서 솟아남
        if (grew) this.game.fx.burst?.(t.x, 0.6, t.z, stage === 2 ? 0xffd75a : 0xa9e07a, stage === 2 ? 14 : 8);
      }
    }
  }

  refreshAll() { this.flushItem(); this.tiles.forEach((_, i) => this.refresh(i)); }

  /** 시간에 따른 성장: 단계 안에서도 조금씩 커지고, 단계가 바뀌면 반동, 다 익으면 살랑+반짝 */
  _animateCrops(dt) {
    this.t = (this.t || 0) + dt;
    const wind = reducedMotion() ? 0 : Math.min(1, this.game.world.weatherCur?.wind ?? 0.15);
    const ease = (x) => 1 - (1 - x) * (1 - x);
    this.tiles.forEach((t, i) => {
      // 막 간 밭: 이랑이 흙에서 쑥 솟았다가 살짝 넘치고 제자리 (끝은 정확히 1)
      if (t.tillPop > 0) {
        t.tillPop = Math.max(0, t.tillPop - dt);
        const k = 1 - t.tillPop / TILL_POP;
        t.plot.scale.y = t.tillPop > 0 ? 0.2 + 0.8 * ease(k) + Math.sin(k * Math.PI) * 0.22 : 1;
      }
      // 흙은 물줄기가 닿을 때 젖고, 새싹은 씨앗이 땅에 놓일 때 돋음
      if (t.wetHold > 0 && (t.wetHold -= dt) <= 0) this._landWater(i);
      if (t.seedHold > 0 && (t.seedHold -= dt) <= 0) this._landSeed(i);
      if (!t.crop) return;
      t.crop.visible = !(t.seedHold > 0);
      const p = this.sim.plots[i];
      let g = 1;
      if (p.state === 'growing') {
        const pr = Math.min(1, p.progress * 2), st = Math.min(1, Math.floor(p.progress * 2));
        const local = st === 0 ? pr : p.progress * 2 - 1;
        g = st === 0 ? 0.3 + 0.7 * ease(local) : 0.72 + 0.28 * ease(local);
      }
      let pop = 1;
      if (t.pop > 0) { t.pop = Math.max(0, t.pop - dt); pop = 1 + Math.sin((1 - t.pop / 0.45) * Math.PI) * 0.22 * (t.pop / 0.45 + 0.3); }
      const ripe = p.state === 'ready';
      // 대왕 작물: 다 익으면 포기가 쑥 커짐
      t.giantK = (t.giantK || 1) + (((p.giant && ripe) ? 2.2 : 1) - (t.giantK || 1)) * Math.min(1, dt * 3);
      // 바람이 한쪽에서 밭을 가로질러 지나간다. 뿌리는 고정하고 잎이 자랄수록 더 휜다.
      const gust = wind * (0.5 + 0.5 * Math.sin(this.t * 2.4 - t.x * 0.82 - t.z * 0.37));
      const bend = 0.12 * gust * g;
      for (const m of t.plants) {
        const s = g * pop * m.userData.jit * t.giantK;
        const sway = Math.sin(this.t * 1.6 + m.userData.ph) * (ripe ? 0.06 : 0.035);
        m.scale.set(s, s * (ripe ? 1 + Math.sin(this.t * 2.2 + m.userData.ph) * 0.02 : 1), s);
        m.rotation.z = sway - bend; m.rotation.x = sway * 0.6;
      }
      // 다 익은 칸: 이따금 반짝
      if (ripe) { t.sparkle = (t.sparkle ?? t.seed * 0.3) - dt; if (t.sparkle <= 0) { t.sparkle = 2.5 + (t.seed % 3); this.game.fx.burst?.(t.x, 0.9, t.z, 0xfff3a0, 5); } }
    });
    this.dry.mat.uniforms.uTime.value = this.t;
    // 수확한 포기: 잡아당기는 동안 위로 쭉 늘어나며 흔들리다(TUG) → 수확물이 튀어나오면 위로 뜨며 줄어들어 사라짐 (공유 지오메트리라 해제하지 않음)
    for (let k = this.leaving.length - 1; k >= 0; k--) {
      const l = this.leaving[k], o = l.obj;
      l.t += dt;
      if (l.out == null && (l.t >= PULL_FALLBACK || (l.it && l.it.phase !== 'wait'))) l.out = 0;
      const tug = Math.min(1, l.t / TUG), wob = Math.sin(l.t * 38) * 0.14; // ±8°
      if (l.out == null) {
        o.scale.set(1 - 0.15 * tug, 1 + 0.25 * tug, 1 - 0.15 * tug);
        o.rotation.z = wob * tug; o.rotation.x = wob * 0.5 * tug;
        o.position.y = l.y0 + 0.04 * tug;
        continue;
      }
      l.out += dt;
      const e = Math.min(1, l.out / LEAVE), s = Math.max(0.001, 1 - e * e);
      o.scale.set(0.85 * s, 1.25 * s, 0.85 * s);
      o.rotation.z = wob * (1 - e); o.rotation.x = wob * 0.5 * (1 - e);
      o.position.y = l.y0 + 0.04 + e * 0.35;
      if (e >= 1) { this.game.world.scene.remove(o); this.leaving.splice(k, 1); }
    }
  }

  /** 그 칸을 바라보기 */
  face(i) { const t = this.tiles[i], p = this.game.player.position; this.game.player.unico.facing = Math.atan2(t.x - p.x, t.z - p.z); }

  /**
   * 호미질: 칸을 바라보고 n번 내리찍기(흙 튐·소리). 마지막으로 내리찍는 순간 strike (흙이 그때 바뀜),
   * 동작 신호가 오지 않으면 끝날 때라도 strike. 끝나면 done
   */
  hoe(i, n, strike, done) {
    const g = this.game, u = g.player.unico;
    this.face(i);
    g.player.frozen = true;
    u.playAction('hoe', n * 0.6 + 0.05);
    let hits = 0, struck = false;
    const fire = () => { if (struck) return; struck = true; strike?.(); };
    u.onHit = (kind) => {
      if (kind !== 'hoe') return;
      const p = g.player.position, f = u.facing;
      const hx = p.x + Math.sin(f) * 0.75, hz = p.z + Math.cos(f) * 0.75;
      g.fx.burst(hx, 0.15, hz, 0x7a5636, 7);
      g.audio.play('dig', 0.7);
      g.juice.shake(0.08);
      if (++hits >= n) fire();
    };
    this.job = { t: 0, dur: n * 0.6 + 0.05, done: () => { u.onHit = null; g.player.frozen = false; fire(); done?.(); } };
  }

  /** 밭 가는 '퍽' 소리 (음높이 ±8% 랜덤 → 연달아 갈아도 똑같이 들리지 않음) + 짧은 화면 떨림 */
  _thud() {
    const g = this.game, a = g.audio, r = 1 + (Math.random() - 0.5) * 0.16;
    a.noise?.(0.12, 0.2, { type: 'lowpass', freq: 320 * r, q: 0.7 });
    a.tone?.(92 * r, 0.2, 'sine', 0.2, -38 * r, { rev: 0.05, lp: 600 });
    g.juice.shake(0.12);
  }

  // ---------------------------------------------------------------- 씨앗 고르기 (한 번 고르면 계속 그 씨앗)
  ownedSeeds() { const s = this.game.economy.inventory.seeds; return Object.keys(CROPS).filter((k) => (s[k] || 0) > 0); }

  /** 이번에 심을 씨앗: { crop, from?(떨어져서 바뀜), ask?(처음이고 여러 종류 → 고르기 창) } */
  seedChoice() {
    const owned = this.ownedSeeds();
    if (!owned.length) return null;
    const sel = this.game.flags.seedSel;
    if (sel && owned.includes(sel)) return { crop: sel };
    if (sel && CROPS[sel]) { // 떨어짐 → 다음 씨앗으로
      const keys = Object.keys(CROPS), at = keys.indexOf(sel);
      for (let k = 1; k <= keys.length; k++) { const c = keys[(at + k) % keys.length]; if (owned.includes(c)) return { crop: c, from: sel }; }
    }
    if (owned.length === 1) return { crop: owned[0] };
    return { crop: owned[0], ask: true };
  }

  /** 퇴비도 함께 줄지 (고르기 창에서 정한 대로, 기본은 줌) */
  seedFert() { return this.game.flags.seedFert !== false && this.game.economy.count('compost') > 0; }

  /** 가진 씨앗 사이를 돌아가며 고르기 (R 키) */
  cycleSeed(dir = 1) {
    const owned = this.ownedSeeds();
    if (!owned.length) return null;
    const at = owned.indexOf(this.seedChoice()?.crop);
    const next = owned[((at < 0 ? 0 : at + dir) % owned.length + owned.length) % owned.length];
    this.game.flags.seedSel = next;
    return next;
  }

  /** 고르기 창 (고른 씨앗을 기억. onPick 이 있으면 고른 뒤 실행) */
  pickSeed(onPick) {
    const g = this.game, hadFert = g.economy.count('compost') > 0; // 퇴비 칸이 보였을 때만 고른 값을 기억
    g.ui.openSeedPicker((crop, fert) => { g.flags.seedSel = crop; if (hadFert) g.flags.seedFert = !!fert; onPick?.(crop, fert); }, { fert: g.economy.count('compost') });
  }

  plantLabel() {
    const c = this.seedChoice();
    if (!c) return '씨앗 심기';
    if (c.ask) return '🌱 씨앗 골라 심기';
    const C = CROPS[c.crop];
    return `${C.emoji} ${C.name} 심기${this.seedFert() ? ' +🟫' : ''}${!touchUI() && this.ownedSeeds().length > 1 ? ' · R 바꾸기' : ''}`;
  }

  /** 고른 씨앗 바로 심기 (처음 한 번만 고르기 창, 떨어지면 다음 씨앗으로 바꾸고 알림) */
  plantSelected(i) {
    const g = this.game, c = this.seedChoice();
    if (!c) { g.ui.toast('씨앗이 없어요. 장터에서 씨앗을 구매하세요 🛒', { sfx: 'deny' }); return false; }
    if (c.ask) { this.pickSeed((crop, fert) => this.plantCrop(i, crop, fert)); return false; }
    if (c.from) {
      const A = CROPS[c.from], B = CROPS[c.crop];
      g.ui.toast(`${A.emoji} ${A.name} 씨앗이 떨어져 ${B.emoji} ${B.name}${josa(B.name, '으로/로')} 바꿨어요`);
    }
    g.flags.seedSel = c.crop;
    return this.plantCrop(i, c.crop, this.seedFert());
  }

  // ---------------------------------------------------------------- 수확 순간: 흙에서 뽑아 머리 위로 → 가방
  /** 머리 위 위치 */
  _headTop(out) {
    const P = this.game.player, u = P.unico;
    if (u.headG?.getWorldPosition) { u.headG.getWorldPosition(out); out.y += 0.9; }
    else out.set(P.position.x, P.position.y + 2.45, P.position.z);
    return out;
  }

  _spawnItem() {
    const it = this.item, g = this.game;
    if (!it || it.phase !== 'wait') return;
    const u = g.player.unico;
    if (u.onHit === it.hit) u.onHit = null;
    it.phase = 'arc'; it.t = 0;
    it.reduced = reducedMotion();
    u.showingProduce = true;
    const t = this.tiles[it.i], r = it.r;
    it.m = this.produce.make(r.crop);
    it.s = (r.giant ? 1.6 : 1) * 1.8;
    it.m.scale.setScalar(it.s * 0.4);
    it.m.position.copy(it.from);
    g.world.scene.add(it.m);
    g.fx.burst(t.x, 0.3, t.z, 0x7a5636, 8); // 뽑는 순간은 흙만 튐 (별·축하는 머리 위에 닿을 때)
    g.audio.play('dig', 0.6);
    // 이름표·화살표가 수확물을 가리지 않게 잠깐 숨김 (원래 보이던 것만 나중에 되돌림)
    it.hid = [u.label, g.player.arrow].filter((o) => o?.visible);
    for (const o of it.hid) o.visible = false;
  }

  /** 수확물이 머리 위에 닿는 순간: 축하 소리·별 (큰 팡파르는 거대 작물만, 동작은 가방에 넣은 뒤 _endItem 에서) */
  _apex(head) {
    const it = this.item, g = this.game, r = it.r;
    const special = r.stars === 3 || r.giant;
    g.audio.play(harvestSound(r));
    g.juice?.haptic?.(15);
    g.fx.burst(head.x, head.y, head.z, special ? 0xffd75a : 0xfff3a0, special ? 14 : 6);
    if (r.giant) { g.juice.shake(0.25); g.fx.burst(head.x, head.y, head.z, 0xfff3a0, 26); }
    if (special) {
      g.juice.pop(g.player.group, 0.2);
      if (!reducedMotion()) g.npcs?.celebrateHarvest?.(head, r.giant);
    }
    // 별은 수확물 위에서 천천히 떠오르기만 (가방으로는 작물만, 수확물을 가리지 않게)
    if (r.stars > 1) g.fx.pop(head.x, head.z, '⭐'.repeat(r.stars), { y: head.y + (r.giant ? 0.94 : 0.85), vy: 0.28, scale: 0.0065, burst: false });
  }

  _endItem() {
    const it = this.item, g = this.game;
    if (!it) return;
    this.item = null;
    const u = g.player.unico;
    if (u.onHit === it.hit) u.onHit = null;
    const pos = it.m ? it.m.position.clone() : it.from.clone();
    if (it.m) g.world.scene.remove(it.m);
    u.showingProduce = false;
    if (it.phase !== 'wait') {
      if (!g.cinema?.locked) for (const o of it.hid || []) o.visible = true; // 컷신이 숨긴 상태는 건드리지 않음
      if (it.phase === 'hold' && !it.lifted && !g.home?.inside && (u.action === 'pull' || !u.action)) u.playAction('lift', 0.6); // 일찍 끝나도 번쩍은 꼭
      // 가방에 넣은 뒤 등급에 맞는 기쁨 (별 하나·둘 끄덕, 별 셋 주먹 불끈, 거대 작물 만세). 소리는 머리 위에서 이미 남
      else if (!g.home?.inside && (u.action === 'lift' || !u.action)) reward(g, harvestTier(it.r), { sound: null });
    }
    g.ui.flyToBag?.(CROPS[it.r.crop].emoji, pos);
  }

  /** 진행 중인 수확 연출을 바로 끝냄 (새 수확·장면 바뀜·다시 읽기) */
  flushItem() { this._endItem(); }

  _animateItem(dt) {
    const it = this.item;
    if (!it) return;
    const g = this.game, P = g.player, u = P.unico;
    it.t += dt; it.total += dt;
    // 집 안으로 들어가거나 멀리 이동하면 바로 가방으로
    if (g.home?.inside || Math.hypot(P.position.x - it.from.x, P.position.z - it.from.z) > 14) { this._endItem(); return; }
    if (it.phase === 'wait') { if (it.t >= PULL_FALLBACK) this._spawnItem(); return; }
    // 뽑기 동작이 끝나면 두 팔 벌려 번쩍
    if (!it.lifted && it.total >= 1.0 && (u.action === 'pull' || !u.action)) { it.lifted = true; u.playAction('lift', 0.6); }
    const head = this._headTop(it.head);
    const m = it.m;
    if (it.phase === 'arc') {
      const k = Math.min(1, it.t / ITEM_ARC), e = easeOutBack(k);
      // 수평 이동은 목표 지점에서 멈추고 높이만 살짝 넘쳤다 돌아온다.
      m.position.lerpVectors(it.from, head, THREE.MathUtils.smoothstep(k, 0, 1));
      if (!it.reduced) m.position.y = THREE.MathUtils.lerp(it.from.y, head.y, e) + Math.sin(k * Math.PI) * 0.28;
      m.scale.setScalar(it.s * (0.4 + 0.6 * Math.min(1, k * 1.6)));
      m.rotation.set(0.25, it.reduced ? 0 : k * 1.8, 0);
      if (k >= 1) { it.phase = 'hold'; it.t = 0; m.scale.setScalar(it.s * 1.15); this._apex(head); }
    } else {
      m.position.copy(head);
      const settle = THREE.MathUtils.smoothstep(it.t, 0, 0.18);
      if (!it.reduced) m.position.y += Math.sin(it.t * 9) * 0.04;
      m.scale.setScalar(it.s * (1 + 0.15 * Math.max(0, 1 - it.t / 0.18))); // 닿는 순간 '짠' 하고 1.15 → 1
      if (!it.reduced) m.rotation.set(0.25, 1.8 + it.t * 2.5, settle * (0.3 + Math.sin(it.t * 7) * 0.12));
      if (it.t >= ITEM_HOLD) this._endItem();
    }
  }

  /** 수확: 뽑는 순간(동작 신호 또는 0.45초) 수확물이 흙에서 솟아 머리 위로 → 가방 */
  harvest(i) {
    const g = this.game, t = this.tiles[i], p = this.sim.plots[i];
    if (p.state !== 'ready') return null;
    this.flushItem();
    // 다시 열리지 않는 작물: 남은 포기는 줄어들며 사라짐
    let leave = null;
    if (!(p.regrowLeft > 0) && t.crop) { leave = { obj: t.crop, t: 0, y0: t.crop.position.y, out: null, it: null }; this.leaving.push(leave); t.crop = null; t.plants = null; t.cropKey = ''; }
    const grace = this.grace;
    const r = this.sim.harvest(i, grace ? 2 : 1);
    if (!r) return null;
    const C = CROPS[r.crop], u = g.player.unico;
    g.economy.addCrop(r.crop, r.amount); g.onEvent('harvest', r.amount, r.crop); // 작물 id: 계절 도전·수확 경험치
    this.face(i); u.playAction('pull', 1.05);
    const it = { i, r, t: 0, total: 0, phase: 'wait', m: null, from: new THREE.Vector3(t.x, 0.35, t.z), head: new THREE.Vector3(), lifted: false };
    it.hit = (kind) => { if (kind === 'pull') this._spawnItem(); };
    u.onHit = it.hit;
    this.item = it;
    if (leave) leave.it = it;
    if (r.giant) g.onEvent('giant');
    if (r.stars === 3) g.onEvent('star3');
    const stars = '⭐'.repeat(r.stars);
    const grade = r.stars === 3 ? '특상품' : r.stars === 2 ? '상품' : '보통';
    g.ui.toast(`${r.giant ? '🎉 대왕 ' : ''}${C.emoji} ${C.name} ×${r.amount} 수확! ${stars} ${grade}${r.regrow ? ` · 🌱 다시 열려요 (남은 ${r.left + 1}번)` : ''}`);
    if (r.stars === 1 && !grace && !g.flags.qualityTip) {
      g.flags.qualityTip = true;
      const tip = '💡 물이 마르지 않게, 잡초 없이, 퇴비까지 주면 ⭐⭐⭐ 특상품이 나와요 (수확량 +1, 물을 안 주면 -1)';
      if (g.ui.tip) g.ui.tip('quality', tip); else g.ui.toast(tip);
    }
    if (r.levelUp) g.farmcraft?.levelUp(r.levelUp);
    return r;
  }

  /** 호미질 중 눌러 둔 E: 가장 가까운 칸에서 할 수 있는 다음 일 */
  _chain(pos) {
    const hasSeed = this.ownedSeeds().length > 0, hasFert = this.game.economy.count('compost') > 0;
    let best = -1, bd = 2.6, type = null;
    this.tiles.forEach((t, i) => {
      const d = Math.hypot(t.x - pos.x, t.z - pos.z);
      if (d >= bd) return;
      const a = this.sim.actionFor(i, hasSeed, hasFert);
      if (a && CHAIN.has(a.type)) { bd = d; best = i; type = a.type; }
    });
    if (best >= 0) this.interact(best, type);
  }

  update(dt, playerPos) {
    EMPTY_MAT.emissiveIntensity = SURF.soilNight.value;
    this._animateCrops(dt);
    this._animateItem(dt);
    this.sim.weedChance = this.grace ? 0 : 1 / 160;
    if (this.job) {
      const inp = this.game.input;
      if (inp?.interact?.()) this.buffered = true;
      if (inp?.manual?.() || this.game.ui?.panel) this.buffered = false; // 움직이거나 창을 열면 취소
      this.job.t += dt;
      if (this.job.t >= this.job.dur) {
        const j = this.job; this.job = null; j.done();
        // 눌러 둔 E 로 다음 일을 했으면 이 프레임은 안내 없이 (같은 E 로 두 번 하지 않게)
        if (this.buffered) { this.buffered = false; this._chain(playerPos); this.seedChip?.update(); return { d: -1, label: '', key: 'hoeing' }; }
      }
      if (this.job) { this.seedChip?.update(); return { d: -1, label: '⛏️ 호미질 중…', key: 'hoeing' }; }
    }
    this.sim.tick(dt);
    // 물이 마르거나 성장 단계가 바뀔 때만 갱신. 수확 가능 등 이벤트로 갱신된 칸은 중복 처리하지 않는다.
    this.sim.plots.forEach((p, i) => {
      const t = this.tiles[i];
      if (p.state === 'growing' && (t.stage !== this.sim.stage(i) || t.wet !== (p.water > 0))) this.refresh(i);
    });
    this.seedChip?.update();
    // 가장 가까운 플롯
    let best = -1, bd = 2.2;
    this.tiles.forEach((t, i) => { const d = Math.hypot(t.x - playerPos.x, t.z - playerPos.z); if (d < bd) { bd = d; best = i; } });
    best = this._preferReady(best, playerPos);
    if (best >= 0) bd = Math.hypot(this.tiles[best].x - playerPos.x, this.tiles[best].z - playerPos.z);
    this.nearD = bd;
    if (best !== this.near) {
      if (this.near >= 0) this.tiles[this.near].ring.visible = false;
      this.near = best;
      if (best >= 0) this.tiles[best].ring.visible = true;
    }
    if (best >= 0) {
      const eco = this.game.economy;
      const hasSeed = Object.values(eco.inventory.seeds).some((n) => n > 0);
      const act = this.sim.actionFor(best, hasSeed, eco.count('compost') > 0);
      if (!act) return null;
      const label = act.type === 'plant' ? this.plantLabel() : act.label;
      return { d: bd, label, key: act.type, targetKey: `plot:${best}:${this.tiles[best].badge}`, onInteract: act.type === 'wait' ? undefined : () => this.interact(best, act.type) };
    }
    return null;
  }

  /** 가장 가까운 칸에서 할 일이 없으면(씨앗 없음·기다리기) 손 닿는 곳의 다 익은 칸으로 */
  _preferReady(best, p, reach = 2.2) {
    if (best < 0) return best;
    const S = this.sim, st = S.plots[best].state;
    if (st === 'ready') return best;
    const eco = this.game.economy, act = S.actionFor(best, Object.values(eco.inventory.seeds).some((n) => n > 0), eco.count('compost') > 0);
    if (act && act.type !== 'need_seed' && act.type !== 'wait') return best;
    let r = -1, rd = reach;
    for (let i = 0; i < this.tiles.length; i++) {
      if (S.plots[i].state !== 'ready') continue;
      const d = Math.hypot(this.tiles[i].x - p.x, this.tiles[i].z - p.z);
      if (d < rd) { rd = d; r = i; }
    }
    return r >= 0 ? r : best;
  }

  _landWater(i) { const t = this.tiles[i]; t.wetHold = 0; this.refresh(i); if (t.crop) t.pop = 0.45; }
  _landSeed(i) { const t = this.tiles[i]; t.seedHold = 0; if (t.crop) { t.crop.visible = true; t.pop = 0.45; } }

  /** 손에서 칸으로 알갱이를 떨어뜨림 (물·씨앗·퇴비) */
  _toss(i, o) { const g = this.game, t = this.tiles[i]; g.fx.toss(g.player.unico.handPoint(_hand), t.x, 0.2, t.z, o); }

  /** 씨앗 심기 (고른 씨앗·오토플레이 공용). fert 면 퇴비도 같이 */
  plantCrop(i, crop, fert = false) {
    const g = this.game, t = this.tiles[i];
    if (!g.economy.useSeed(crop)) return false;
    if (!this.sim.plant(i, crop)) { g.economy.addSeeds(crop, 1); return false; } // 못 심었으면 씨앗 되돌려 줌
    let extra = '';
    if (fert && !this.sim.plots[i].fert && g.economy.useItem('compost', 1)) { this.sim.fertilize(i); extra = ' + 🟫 퇴비'; g.onEvent('fert'); }
    g.onEvent('plant'); g.juice?.haptic?.(8); g.ui.toast(`${CROPS[crop].emoji} ${CROPS[crop].name} 씨앗을 심었어요${extra}${CROPS[crop].regrow ? ` (수확 후 ${CROPS[crop].regrow}번 더 열려요)` : ''}`);
    this.face(i); t.seedHold = LAND_WAIT;
    g.player.unico.playAction('plant', 1.05, (n) => {
      if (n === 0) { this._toss(i, { n: 3, spread: 0.12, time: 0.2, color: 0xe2c07a }); g.audio.play('plant'); return; }
      if (n === 1) { this._landSeed(i); if (t.crop) g.juice?.pop(t.crop, 0.22, 0.3); } // 흙을 덮으면 새싹 + 팝
      g.fx.burst(t.x, 0.25, t.z, 0x8a6a45, 5);
      g.audio.play('dig', 0.35);
    });
    return true;
  }

  interact(i, type) {
    const g = this.game;
    const t = this.tiles[i];
    if (type === 'till') this.hoe(i, 1, () => {
      if (!this.sim.till(i)) return;
      t.tillPop = TILL_POP; t.plot.scale.y = 0.2; // 이랑이 흙에서 솟아오름
      g.fx.burst(t.x, 0.25, t.z, 0x7a5636, 10);
      this._thud();
      g.onEvent('till');
    });
    else if (type === 'weed') this.hoe(i, 2, () => {
      if (!this.sim.weed(i)) return;
      g.onEvent('weed'); g.audio.play('pull'); g.juice?.feedback?.(1); g.juice?.haptic?.(8);
      if (t.crop || t.plot?.visible) g.juice?.pop(t.crop || t.plot, 0.18, 0.28);
      const wn = 1 + (Math.random() < 0.5 ? 1 : 0);
      g.economy.addItem('weed', wn);
      g.fx.pop(t.x, t.z, '🌿'); g.ui.toast(`🌿 김매기 완료! 흙이 부드러워져 한동안 더 잘 자라요 (잡초 ${wn}개 → 퇴비통 재료)`);
    });
    else if (type === 'plant') this.plantSelected(i);
    else if (type === 'fert') {
      if (g.economy.useItem('compost', 1) && this.sim.fertilize(i)) {
        this.face(i); g.juice?.haptic?.(8); g.player.unico.playAction('scatter', 1.1, () => {
          this._toss(i, { n: 8, spread: 0.7, time: 0.3, color: 0x4a3322 });
          g.audio.play('scatter');
          if (t.crop || t.plot?.visible) g.juice?.pop(t.crop || t.plot, 0.18, 0.3);
        });
        g.ui.toast('🟫 퇴비를 줬어요! 30% 빨리 자라고 품질이 좋아져요 (대왕 작물 확률도 ↑)');
        g.onEvent('fert');
      }
    }
    else if (type === 'need_seed') {
      if (g.ui.openMarket && g.flags?.hud?.includes?.('market')) g.ui.openMarket('buy'); // 장터 단추가 열린 뒤에는 바로 사기 탭으로
      else g.ui.toast('씨앗이 없어요. 장터 여우에게 가면 살 수 있어요 🛒', { sfx: 'deny' });
    }
    else if (type === 'water') {
      t.wetHold = LAND_WAIT;
      this.sim.water(i); g.onEvent('water'); g.juice?.haptic?.(8); this.face(i);
      g.player.unico.playAction('water', 1.4, (n) => {
        if (n === 0) g.audio.play('water');
        if (n === 2) { this._landWater(i); if (t.crop || t.plot?.visible) g.juice?.pop(t.crop || t.plot, 0.16, 0.28); } // 첫 물줄기가 땅에 닿을 무렵
        this._toss(i, { n: 3, spread: 0.65 });
      });
    }
    else if (type === 'harvest') this.harvest(i);
  }
}
