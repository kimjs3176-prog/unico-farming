import * as THREE from 'three';
import { soilGlow } from '../surface.js';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { mgIntro, mgResult, mgTick } from '../../ui/minigame_frame.js';
import { touchUI } from '../input.js';

const THRESH_TIME = 6;
const THRESH_BAND = [0.55, 0.9]; // 알맞은 드럼 속도
import { RiceSim, RICE_STAGES, WATER_MAX, thresh, bundLift } from '../sim/rice.js';
import { setLift } from '../terrain.js';
import { LAYOUT } from '../world.js';
import { ITEMS } from '../sim/items.js';
import { reward } from '../reward.js';

/** 논흙은 바탕이 밝아 밤에 밭흙보다 덜 밝힘 */
const PADDY_NIGHT = 0.4;

const CLUMPS = 7; // 한 논에 7x7 포기

/** 벼 한 단 (손에 든 모양): 가는 짚대 다발 + 묶은 끈 + 고개 숙인 금빛 이삭.
 * 짚대·끈(짚 재질 하나로 칠함)과 이삭을 처음 한 번 각각 하나로 합쳐 둠 → 한 단에 그리기 2번. 지오메트리·재질은 함께 씀 (해제하지 않음) */
let SHEAF = null;
function sheafKit() {
  if (SHEAF) return SHEAF;
  const std = (color, o = {}) => new THREE.MeshStandardMaterial({ color, roughness: 0.8, ...o });
  const stalk = new THREE.CylinderGeometry(0.016, 0.02, 0.5, 5), head = new THREE.CapsuleGeometry(0.028, 0.16, 3, 6);
  const tieGeo = new THREE.TorusGeometry(0.06, 0.018, 6, 14);
  const o = new THREE.Object3D(), straws = [], heads = [];
  const put = (geo, list, x, y, z, rx, rz) => { o.position.set(x, y, z); o.rotation.set(rx, 0, rz); o.updateMatrix(); list.push(geo.clone().applyMatrix4(o.matrix)); };
  // 짚대: 아래는 모이고 위는 부채처럼 퍼짐, 끝마다 이삭이 바깥으로 고개 숙임
  const N = 9;
  for (let i = 0; i < N; i++) {
    const a = (i / N) * Math.PI * 2 + 0.3, r = i === 0 ? 0 : 0.035, lean = i === 0 ? 0 : 0.22;
    put(stalk, straws, Math.cos(a) * r, 0, Math.sin(a) * r, Math.sin(a) * lean, -Math.cos(a) * lean);
    const tip = 0.25, tx = Math.cos(a) * (r + Math.sin(lean) * tip), tz = Math.sin(a) * (r + Math.sin(lean) * tip);
    const out = i === 0 ? 0.5 : 1.15; // 이삭은 바깥으로 숙임
    put(head, heads, tx + Math.cos(a) * 0.05 * out, tip + 0.06, tz + Math.sin(a) * 0.05 * out, Math.sin(a) * out, -Math.cos(a) * out);
  }
  put(tieGeo, straws, 0, -0.04, 0, Math.PI / 2, 0);
  // 끈은 짚보다 진한 색: 정점 색으로 (재질 하나로 합치기 위해)
  const strawCol = new THREE.Color(0xc9b26a), tieCol = new THREE.Color(0x8a4f2a);
  for (const [i, g] of straws.entries()) {
    const col = i === straws.length - 1 ? tieCol : strawCol, n = g.attributes.position.count, arr = new Float32Array(n * 3);
    for (let j = 0; j < n; j++) col.toArray(arr, j * 3);
    g.setAttribute('color', new THREE.BufferAttribute(arr, 3));
  }
  SHEAF = {
    straw: std(0xffffff, { vertexColors: true }), grain: std(0xf4c430, { roughness: 0.55, emissive: 0x3a2a00 }),
    strawGeo: mergeGeometries(straws), headGeo: mergeGeometries(heads),
  };
  for (const g of [stalk, head, tieGeo, ...straws, ...heads]) g.dispose();
  return SHEAF;
}
export function sheafMesh() {
  const K = sheafKit(), g = new THREE.Group();
  g.add(new THREE.Mesh(K.strawGeo, K.straw), new THREE.Mesh(K.headGeo, K.grain));
  g.name = 'item-rice';
  return g;
}
const _m = new THREE.Matrix4(), _q = new THREE.Quaternion(), _s = new THREE.Vector3(), _p = new THREE.Vector3(), _c = new THREE.Color();
const GREEN = [new THREE.Color(0x9fdc6a), new THREE.Color(0x6fbf45), new THREE.Color(0x5aa83a), new THREE.Color(0xe8c24a)];

const _hand = new THREE.Vector3();

/** 논: 논두렁, 물 높이, 벼 포기(성장 단계별), 잡초, 탈곡장 */
export class RiceView {
  constructor(game) {
    this.game = game;
    const P = LAYOUT.paddy;
    this.sim = new RiceSim(P.cols * P.rows);
    this.batches = []; // 탈곡 전 벼 묶음 { n, q }
    this.paddies = [];
    const scene = game.world.scene;
    // 논두렁 (풀 덮인 흙둑) — 가로/세로 줄을 하나로 병합
    setLift((x, z) => bundLift(P, x, z)); // 두렁을 밟으면 그 위로 올라섬 (발이 흙에 묻히던 것)
    const bundMat = new THREE.MeshStandardMaterial({ color: 0x7fae4e, roughness: 1 });
    bundMat.userData.seasonLawn = true; // 풀 덮인 둑: 계절 색을 따라감 (겨울엔 눈) — season_view.tintLawns
    const W = P.cols * P.size + (P.cols + 1) * P.bund, H = P.rows * P.size + (P.rows + 1) * P.bund;
    for (let r = 0; r <= P.rows; r++) {
      const b = new THREE.Mesh(new THREE.BoxGeometry(W, 0.22, P.bund), bundMat);
      b.position.set(P.x0 + W / 2, 0.11, P.z0 + r * (P.size + P.bund) + P.bund / 2);
      b.receiveShadow = b.castShadow = true;
      scene.add(b);
    }
    for (let c = 0; c <= P.cols; c++) {
      const b = new THREE.Mesh(new THREE.BoxGeometry(P.bund, 0.22, H), bundMat);
      b.position.set(P.x0 + c * (P.size + P.bund) + P.bund / 2, 0.11, P.z0 + H / 2);
      b.receiveShadow = b.castShadow = true;
      scene.add(b);
    }
    // 각 논: 바닥 흙 + 물 + 벼 포기 인스턴스
    const blade = new THREE.ConeGeometry(0.025, 0.55, 3);
    blade.translate(0, 0.275, 0);
    const clumpGeo = mergeBlades(blade);
    const panicleGeo = new THREE.SphereGeometry(0.05, 6, 4).scale(0.6, 1.8, 0.6).translate(0, 0.5, 0);
    this.riceMesh = new THREE.InstancedMesh(clumpGeo, new THREE.MeshStandardMaterial({ roughness: 0.85 }), CLUMPS * CLUMPS * P.cols * P.rows);
    this.panicleMesh = new THREE.InstancedMesh(panicleGeo, new THREE.MeshStandardMaterial({ roughness: 0.6 }), CLUMPS * CLUMPS * P.cols * P.rows);
    this.weedMesh = new THREE.InstancedMesh(new THREE.ConeGeometry(0.12, 0.3, 5).translate(0, 0.15, 0), new THREE.MeshStandardMaterial({ color: 0x3e7a2a, roughness: 1 }), 5 * P.cols * P.rows);
    for (const m of [this.riceMesh, this.panicleMesh, this.weedMesh]) { m.castShadow = true; m.receiveShadow = true; scene.add(m); }
    const soilMat = { dry: new THREE.Color(0xb2946a), tilled: new THREE.Color(0x6b4a2e) };
    for (let r = 0; r < P.rows; r++) {
      for (let c = 0; c < P.cols; c++) {
        const x = P.x0 + P.bund + c * (P.size + P.bund) + P.size / 2, z = P.z0 + P.bund + r * (P.size + P.bund) + P.size / 2;
        const soil = new THREE.Mesh(new THREE.PlaneGeometry(P.size, P.size), soilGlow(new THREE.MeshStandardMaterial({ color: soilMat.dry, roughness: 1 }), PADDY_NIGHT));
        soil.rotation.x = -Math.PI / 2;
        soil.position.set(x, 0.015, z);
        soil.receiveShadow = true;
        scene.add(soil);
        const water = new THREE.Mesh(new THREE.PlaneGeometry(P.size, P.size), new THREE.MeshStandardMaterial({ color: 0x6fb7c9, roughness: 0.08, metalness: 0.1, transparent: true, opacity: 0.0, depthWrite: false }));
        water.rotation.x = -Math.PI / 2;
        water.position.set(x, 0.03, z);
        water.renderOrder = 2;
        scene.add(water);
        const jitter = Array.from({ length: CLUMPS * CLUMPS }, () => [(Math.random() - 0.5) * 0.12, (Math.random() - 0.5) * 0.12, Math.random() * 6.28, 0.85 + Math.random() * 0.3]);
        const weeds = Array.from({ length: 5 }, () => [(Math.random() - 0.5) * P.size * 0.8, (Math.random() - 0.5) * P.size * 0.8]);
        this.paddies.push({ x, z, soil, water, soilMat, jitter, weeds });
      }
    }
    // 탈곡장
    const T = LAYOUT.thresher;
    this.thresher = game.world.place('thresher', T.x, T.z, -0.5, 1, { r: 0.9, dynamic: true });
    this.drum = this.thresher.getObjectByName('Drum');
    this.threshing = null;
    this.sim.on((t) => { if (t !== 'weedgrow') this.dirty = true; });
    this.dirty = true;
    this.t = 0;
  }

  /** 논 칸 중심 근처 판정 */
  paddyAt(x, z, pad = 0) {
    const half = LAYOUT.paddy.size / 2 + pad;
    return this.paddies.findIndex((p) => Math.abs(x - p.x) < half && Math.abs(z - p.z) < half);
  }

  refresh() {
    const P = LAYOUT.paddy;
    let k = 0, w = 0;
    this.paddies.forEach((v, i) => {
      const s = this.sim.paddies[i];
      v.soil.material.color.copy(s.state === 'dry' ? v.soilMat.dry : v.soilMat.tilled);
      const growing = s.state === 'growing' || s.state === 'ripe';
      const stage = s.state === 'ripe' ? 3 : s.stage;
      const grow = growing ? Math.min(1, (stage + s.progress) / 3) : 0;
      for (let a = 0; a < CLUMPS; a++) for (let b = 0; b < CLUMPS; b++, k++) {
        const j = v.jitter[a * CLUMPS + b];
        const gx = v.x + (a - (CLUMPS - 1) / 2) * (P.size / CLUMPS) + j[0], gz = v.z + (b - (CLUMPS - 1) / 2) * (P.size / CLUMPS) + j[1];
        const sc = growing ? (0.3 + grow * 0.85) * j[3] : 0.0001;
        const droop = s.state === 'ripe' ? 0.35 : 0;
        _q.setFromEuler(new THREE.Euler(droop * Math.sin(j[2]), j[2], droop * Math.cos(j[2])));
        _m.compose(_p.set(gx, 0.02, gz), _q, _s.set(sc, sc, sc));
        this.riceMesh.setMatrixAt(k, _m);
        this.riceMesh.setColorAt(k, _c.copy(GREEN[Math.min(3, stage)]).lerp(GREEN[Math.min(3, stage + 1)], growing ? s.progress : 0));
        const showP = growing && stage >= 2;
        _m.compose(_p.set(gx, 0.02, gz), _q, _s.set(showP ? sc : 0.0001, showP ? sc : 0.0001, showP ? sc : 0.0001));
        this.panicleMesh.setMatrixAt(k, _m);
        this.panicleMesh.setColorAt(k, _c.setHex(stage >= 3 ? 0xf2c94c : 0xc9d77a));
      }
      for (let n = 0; n < 5; n++, w++) {
        const on = n < s.weeds;
        _m.compose(_p.set(v.x + v.weeds[n][0], 0.02, v.z + v.weeds[n][1]), _q.identity(), _s.setScalar(on ? 1 : 0.0001));
        this.weedMesh.setMatrixAt(w, _m);
      }
    });
    for (const m of [this.riceMesh, this.panicleMesh, this.weedMesh]) { m.instanceMatrix.needsUpdate = true; if (m.instanceColor) m.instanceColor.needsUpdate = true; }
    // 화면 밖 판정 공: 자리를 놓기 전(원점)에 굳은 값이면 논을 볼 때 벼가 통째로 사라짐 → 첫 배치 뒤 한 번 다시 (자리는 안 바뀜, 자란 포기 크기만큼 넉넉히)
    if (!this._culled) { this._culled = true; for (const m of [this.riceMesh, this.panicleMesh, this.weedMesh]) { m.computeBoundingSphere(); m.boundingSphere.radius += 1; } }
  }

  update(dt, playerPos) {
    this.t += dt;
    const raining = ['rain', 'storm'].includes(this.game.world.weatherKind);
    this.sim.tick(dt, { raining });
    // 물 높이 표시 (매 프레임, 가벼움)
    this.paddies.forEach((v, i) => {
      const s = this.sim.paddies[i];
      const wl = s.state === 'dry' || s.state === 'tilled' ? 0 : s.water;
      v.water.position.y = 0.02 + (wl / WATER_MAX) * 0.17;
      v.water.material.opacity = wl > 0.05 ? 0.55 + Math.min(0.3, wl * 0.05) : 0;
    });
    this.acc = (this.acc || 0) + dt;
    if (this.dirty || this.acc > 0.5) { this.acc = 0; this.dirty = false; this.refresh(); }
    if (this.drum) this.drum.rotation.x += dt * (0.5 + (this.threshing?.gauge || 0) * 25);
    // 탈곡 미니게임 진행
    if (this.threshing) return this.updateThreshing(dt);
    // 근처 논
    const i = this.paddyAt(playerPos.x, playerPos.z, 0.9);
    const T = LAYOUT.thresher;
    const dT = Math.hypot(T.x - playerPos.x, T.z - playerPos.z);
    if (dT < 2.4) {
      const n = this.game.economy.count('paddy');
      this.game.ui.hideRice?.();
      return { d: dT, label: n ? `탈곡하기 (벼 ${n}단)` : '탈곡기 (벼를 수확해 오세요)', key: 'thresh', onInteract: n ? () => this.beginThreshing() : null };
    }
    if (i < 0) { this.game.ui.hideRice?.(); return null; }
    const s = this.sim.paddies[i];
    this.game.ui.showRice?.(s, this.sim);
    const acts = this.sim.actionsFor(i, this.game.economy.count('rice_seed') > 0);
    const a = acts[0];
    const d = Math.hypot(this.paddies[i].x - playerPos.x, this.paddies[i].z - playerPos.z);
    return { d, label: `🌾 ${a.label}`, key: 'rice', onInteract: ['check'].includes(a.type) ? null : () => this.act(i, a.type) };
  }

  act(i, type) {
    const g = this.game, u = g.player.unico, pd = this.paddies[i], pp = g.player.position;
    if (type !== 'need_seed' && type !== 'check') u.facing = Math.atan2(pd.x - pp.x, pd.z - pp.z);
    // 논은 넓어 가운데가 아니라 내 바로 앞에 (바라보는 쪽 1m)
    const fx = pp.x + Math.sin(u.facing), fz = pp.z + Math.cos(u.facing);
    const pour = (n) => { if (n === 0) g.audio.play('water'); g.fx.toss(u.handPoint(_hand), fx, 0.1, fz, { n: 3, spread: 0.5 }); };
    const dig = () => { g.audio.play('dig'); g.juice.shake(0.08); g.fx.burst(fx, 0.15, fz, 0x7a5636, 6); };
    switch (type) {
      case 'till': this.sim.till(i); g.juice?.haptic?.(8); u.playAction('hoe', 1.25, dig); break;
      case 'flood': this.sim.flood(i); g.juice?.haptic?.(8); u.playAction('water', 1.2, pour); break;
      case 'plant':
        if (!g.economy.useItem('rice_seed')) return g.ui.toast('볍씨가 없어요. 장터에서 사 오세요 🛒', { sfx: 'deny' });
        this.sim.plant(i); g.juice?.haptic?.(8); u.playAction('plant', 1.05, (n) => { if (n === 0) g.audio.play('plant'); else g.fx.burst(fx, 0.12, fz, 0x6fc3e8, 4); }); g.onEvent('riceplant'); g.ui.toast('🌱 모내기 완료! 물 높이를 단계별 적정 범위로 맞춰 주세요'); break;
      case 'need_seed': g.ui.toast('볍씨가 없어요. 장터에서 사 오세요 🛒', { sfx: 'deny' }); break;
      case 'water': this.sim.water(i, this.sim.waterStep(i)); g.juice?.haptic?.(8); u.playAction('water', 1.2, pour); break;
      case 'drain': this.sim.drain(i, this.sim.waterStep(i)); g.audio.play('click'); u.playAction('think', 0.8); g.ui.toast('💧 물꼬를 터서 물을 뺐어요'); break;
      case 'weed': this.sim.weed(i); g.juice?.haptic?.(8); u.playAction('hoe', 1.25, (n) => { dig(); if (n === 1) g.fx.pop(fx, fz, '🌿'); }); break;
      case 'harvest': {
        const lv0 = this.sim.skillLevel;
        const r = this.sim.harvest(i);
        if (!r) return;
        this.batches.push({ n: r.amount, q: r.quality });
        g.economy.addItem('paddy', r.amount);
        // 베는 순간 벼 한 단이 솟아 머리 위에 잠깐 → 가방. 등급 ★★★ 벼는 주먹 불끈, 나머지는 끄덕 (소리는 머리 위에서 수확 소리)
        const tier = RiceSim.grade(r.quality) >= 3 ? 2 : 1;
        u.playAction('pull', 0.8);
        g.audio.play('dig', 0.5);
        const from = new THREE.Vector3(pp.x + Math.sin(u.facing) * 0.9, 0.35, pp.z + Math.cos(u.facing) * 0.9);
        g.fx.itemGet(sheafMesh(), g.player, {
          tier, emoji: '🌾', scale: 1.7, delay: 0.3, from,
          onSpawn: () => { if (g.quality?.level !== 'low') g.fx.burst(from.x, 0.3, from.z, 0x8fb04a, 8); }, // 폰 낮음 품질은 흙먼지 생략 (그리기 횟수)
          onApex: () => { g.audio.play('harvest'); g.juice.pop(u.group, 0.2); g.juice?.haptic?.(15); },
          onDone: () => reward(g, tier, { sound: null }),
        });
        if (this.sim.skillLevel > lv0) { g.ui.skillLevelUp?.(`🌾 논농사 Lv.${this.sim.skillLevel}!`); g.checkTown?.(); } // 논 숙련도 마을 등급에 들어감
        g.ui.toast(`🌾 벼 ${r.amount}단 수확! 예상 등급 ${'★'.repeat(RiceSim.grade(r.quality))} · 숙련도 Lv.${this.sim.skillLevel} · 탈곡장에서 쌀로 만드세요`);
        break;
      }
    }
    this.dirty = true;
  }

  // ---- 탈곡: 연타로 드럼 속도를 초록 구간(알맞은 속도)에 유지. 너무 빨리 밟으면 과열돼 잠깐 멈춤 ----
  beginThreshing() {
    mgIntro(this.game, {
      id: 'thresh', icon: '⚙️', title: '탈곡', unit: '%', th: [40, 70, 90],
      rules: [['👊', `${THRESH_TIME}초 동안 연타해서 탈곡기 드럼을 돌려요`], ['🟩', '게이지를 <b>초록 구간</b>에 오래 둘수록 낟알이 잘 떨어져요'], ['🔥', '끝까지 차면 과열! 잠깐 멈추니 조절하세요']],
      controls: touchUI() ? ['👊 연타! 버튼 연타', '화면을 눌러도 연타'] : ['E · 스페이스 연타', '화면 버튼 연타'],
      onStart: () => this.startThreshing(),
    });
  }

  startThreshing() {
    const g = this.game;
    this.threshing = { t: 0, gauge: 0, inBand: 0, jam: 0, tick: {}, grain: 0 };
    g.player.frozen = true;
    g.player.unico.playAction('cheer', 0);
    g.ui.showThresh?.(() => this.mash(), THRESH_BAND);
  }

  mash() {
    const th = this.threshing;
    if (!th || th.jam > 0) return;
    th.gauge = Math.min(1, th.gauge + 0.1);
    this.game.audio.play('click', 0.3);
    if (th.gauge >= 0.98) { // 과열
      th.jam = 0.8; th.gauge = 0.3;
      this.game.audio.play('bump', 0.7); this.game.juice.shake(0.25);
    }
  }

  updateThreshing(dt) {
    const th = this.threshing, g = this.game;
    if (g.ui.panel) return { d: -1, label: '⏸️ 창을 닫으면 이어서 탈곡해요', key: 'thresh' }; // 창을 연 동안은 시간이 가지 않음
    if (g.input.justPressed('KeyE') || g.input.justPressed('Space') || g.input.interactTap) this.mash();
    th.t += dt;
    if (th.jam > 0) th.jam -= dt;
    th.gauge = Math.max(0, th.gauge - dt * 0.45);
    const ok = th.gauge >= THRESH_BAND[0] && th.gauge <= THRESH_BAND[1] && th.jam <= 0;
    if (ok) {
      th.inBand += dt;
      th.grain -= dt;
      // 낟알 튀기: 0.2초마다 2개 (0.12초·3개는 초당 약 25개라 휴대폰에서 재질이 너무 많이 생김)
      if (th.grain <= 0) { th.grain = 0.2; const T = LAYOUT.thresher; g.fx.burst(T.x + (Math.random() - 0.5), 1.0, T.z + (Math.random() - 0.5), 0xf2d16b, 2); }
    }
    g.ui.updateThresh?.(th.gauge, THRESH_TIME - th.t, { ok, jam: th.jam > 0, eff: th.inBand / Math.max(0.01, th.t), warn: mgTick(g, THRESH_TIME - th.t, th.tick) });
    if (th.t >= THRESH_TIME) this.finishThreshing();
    return { d: -1, label: th.jam > 0 ? '🔥 과열! 잠깐 멈췄어요' : ok ? '🌾 좋아요! 그 속도 유지!' : th.gauge > THRESH_BAND[1] ? '⚠️ 너무 빨라요! 살살' : '👊 더 빨리 연타!', key: 'thresh' };
  }

  finishThreshing() {
    const g = this.game, th = this.threshing;
    const eff = th.inBand / THRESH_TIME / 0.75; // 75% 이상 시간을 초록 구간에 두면 최고 효율
    const made = {};
    for (const b of this.batches) {
      const grade = RiceSim.grade(b.q);
      const n = thresh(b.n, eff);
      made[grade] = (made[grade] || 0) + n;
      g.economy.addItem(`rice_${grade}`, n);
    }
    g.economy.take('paddy', g.economy.count('paddy'));
    this.batches = [];
    this.threshing = null;
    g.player.frozen = false;
    g.player.unico.clearAction();
    g.ui.hideThresh?.();
    g.onEvent('thresh'); // 소리·기쁨은 결과 창(별 수)에서
    const lines = Object.entries(made).map(([gr, n]) => `🍚 ${ITEMS['rice_' + gr].name} × ${n}`);
    mgResult(g, {
      id: 'thresh', icon: '⚙️', title: '탈곡 완료', score: Math.round(Math.min(1, eff) * 100), unit: '%', th: [40, 70, 90],
      lines: [`🟩 초록 구간 ${th.inBand.toFixed(1)}초 / ${THRESH_TIME}초`, ...lines, `🌾 논농사 숙련도 Lv.${this.sim.skillLevel}`],
    });
  }

  toJSON() { return { ...this.sim.toJSON(), batches: this.batches }; }
  load(d) { if (!d) return; this.sim.load(d); this.batches = d.batches || []; this.dirty = true; }
}

function mergeBlades(blade) {
  const parts = [];
  for (let i = 0; i < 7; i++) {
    const g = blade.clone();
    const a = (i / 7) * Math.PI * 2;
    g.rotateZ(0.18 + (i % 3) * 0.08);
    g.rotateY(a);
    parts.push(g.toNonIndexed());
  }
  const pos = [], nor = [];
  for (const g of parts) { pos.push(...g.attributes.position.array); nor.push(...g.attributes.normal.array); }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  geo.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
  return geo;
}
