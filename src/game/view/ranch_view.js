import { cloneMaterial } from '../surface.js';
import { josa } from '../sim/josa.js';
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { RanchSim, ANIMAL_PRICES, BARN, TROUGH_MAX, RANCH_LEVELS, CARE_ALL_LV } from '../sim/ranch.js';
import { Processor, RANCH_RECIPES, WORKSHOP_PRICES } from '../sim/farmcraft.js';
import { ITEMS } from '../sim/items.js';
import { processorPanel } from './farmcraft_view.js';
import { signTexture, attachSign } from './koat_view.js';
import { LAYOUT } from '../world.js';
import { PRODUCTS, ANIMALS } from '../sim/crops.js';
import { makeLabel } from '../label.js';

/** 젖 짜기·털 깎기 길이(초) */
const GATHER_T = 1.35;
/** 돌보는 동안 동물이 다가와 서는 거리(m): 가위·빗이 옆구리에 닿음. 다가오는 데 걸리는 시간(초) */
const REACH = { chicken: 0.75, cow: 1.02, sheep: 0.95 }, REACH_T = 0.3;
/** 젖 짤 때 앞에 놓는 양동이 (한 개를 옮겨 가며 씀, 우유가 담긴 윗면까지 그리기 2번) */
function milkPail(scene) {
  const g = new THREE.Group(), tin = new THREE.MeshStandardMaterial({ color: 0xb9c4cc, roughness: 0.4, metalness: 0.35, side: THREE.DoubleSide });
  const body = new THREE.Mesh(mergeGeometries([new THREE.CylinderGeometry(0.17, 0.13, 0.24, 14, 1, true).translate(0, 0.12, 0), new THREE.TorusGeometry(0.17, 0.012, 5, 16).rotateX(Math.PI / 2).translate(0, 0.24, 0)].map((q) => q.toNonIndexed())), tin);
  const milk = new THREE.Mesh(new THREE.CircleGeometry(0.155, 14).rotateX(-Math.PI / 2).translate(0, 0.17, 0), new THREE.MeshStandardMaterial({ color: 0xfffdf6, roughness: 0.3 }));
  body.castShadow = true;
  g.add(body, milk); g.name = 'milkPail';
  scene.add(g);
  return g;
}

/** 목장 생산물 모양 (손에 든 크기, 지오메트리·재질은 한 번만 만들어 함께 씀 → 끝나도 해제하지 않음) */
let PROD_KIT = null;
function productKit() {
  if (PROD_KIT) return PROD_KIT;
  const std = (color, o = {}) => new THREE.MeshStandardMaterial({ color, roughness: 0.55, ...o });
  PROD_KIT = {
    egg: std(0xe9c79a, { roughness: 0.45 }), eggGeo: new THREE.SphereGeometry(0.11, 16, 12),
    glass: std(0xffffff, { roughness: 0.25 }), cap: std(0x3f8fd8, { roughness: 0.4 }), band: std(0xf2c84b),
    bottle: new THREE.CylinderGeometry(0.085, 0.1, 0.26, 16), neck: new THREE.CylinderGeometry(0.05, 0.085, 0.08, 16),
    capGeo: new THREE.CylinderGeometry(0.056, 0.056, 0.035, 16), bandGeo: new THREE.CylinderGeometry(0.102, 0.102, 0.07, 16),
    wool: std(0xfbf7ee, { roughness: 0.95 }),
  };
  // 양털 뭉치 다섯 개·유리병 몸통+목은 한 번 합쳐 둠 (그리기 횟수 줄이기)
  const puff = new THREE.IcosahedronGeometry(0.09, 1), o = new THREE.Object3D();
  const at = (geo, x, y, z, s = 1) => { o.position.set(x, y, z); o.scale.setScalar(s); o.updateMatrix(); return geo.clone().applyMatrix4(o.matrix); };
  const puffs = [[0, 0, 0, 1.3], [0.09, 0.03, 0.02, 1], [-0.09, 0.02, -0.02, 1.05], [0.02, 0.09, -0.05, 0.95], [-0.03, -0.05, 0.07, 0.9]].map(([x, y, z, s]) => at(puff, x, y, z, s));
  PROD_KIT.woolGeo = mergeGeometries(puffs);
  const glass = [at(PROD_KIT.bottle, 0, 0, 0), at(PROD_KIT.neck, 0, 0.17, 0)];
  PROD_KIT.glassGeo = mergeGeometries(glass);
  for (const g of [puff, ...puffs, ...glass]) g.dispose();
  return PROD_KIT;
}
/** 생산물 하나의 3D 모양 (없는 종류면 null → 예전처럼 글자만) */
export function productMesh(kind) {
  const K = productKit(), g = new THREE.Group();
  const add = (geo, mat, x = 0, y = 0, z = 0, s = 1) => { const m = new THREE.Mesh(geo, mat); m.position.set(x, y, z); m.scale.setScalar(s); g.add(m); return m; };
  if (kind === 'egg' || kind === 'gold_egg') add(K.eggGeo, K.egg).scale.set(1, 1.28, 1);
  else if (kind === 'milk') { add(K.glassGeo, K.glass); add(K.bandGeo, K.band, 0, -0.02); add(K.capGeo, K.cap, 0, 0.225); }
  else if (kind === 'wool') add(K.woolGeo, K.wool);
  else return null;
  g.name = `item-${kind}`;
  return g;
}
import { BUY_SOUND } from '../reward.js';

const h = (tag, cls, html) => { const e = document.createElement(tag); if (cls) e.className = cls; if (html !== undefined) e.innerHTML = html; return e; };
const BABY = { cow: '송아지', sheep: '어린 양', chicken: '병아리' };
import { mgResult, mgLoadFail } from '../../ui/minigame_frame.js';

/**
 * 동물 종류 → 모델. 젖소·양은 뼈대 애니메이션(CC0, Quaternius), 닭은 저폴리 암탉(blender hen, 코드로 다리·머리 움직임).
 * 새 모델이 없으면 예전 모델(cow/sheep/chicken)로 대체
 */
const MODEL = { cow: 'q_cow', sheep: 'q_sheep', chicken: 'hen' };
/** 모델 키(m) — 머리 위 '!' 표시 높이 */
const HEIGHT = { q_cow: 1.45, q_sheep: 1.15, q_horse: 1.5, q_donkey: 1.3, q_alpaca: 1.36, hen: 0.75 };
/** 몸 반지름(m) — 겹침 방지·장애물 충돌 */
const RADIUS = { q_cow: 0.75, q_sheep: 0.5, hen: 0.25, chicken: 0.25, q_horse: 0.7, q_donkey: 0.55, q_alpaca: 0.5 };
/** 걷기 동작 재생 속도 배율 (발이 미끄러지지 않게) */
const WALK_RATE = { q_sheep: 1.7 };
/** 이보다 먼(m) 동물은 뼈대 동작을 4프레임에 한 번 계산 */
const FAR_ANIM = 30;
const MID_ANIM = 18;
const RECHECK = 30; // 가만히 있는 동물의 장애물 확인 간격 (프레임)
/** 늦게 온 구경 동물이 나타날 자리: 플레이어에게서 이만큼(m) 떨어지고 화면 밖. 못 찾으면 다음 확인 때 다시 (이 횟수 뒤엔 가장 먼 자리) */
const HIDE_NEAR = 8, HIDE_TRIES = 15;
const _frustum = new THREE.Frustum(), _pm = new THREE.Matrix4(), _sph = new THREE.Sphere();
/** 목장 구경 동물(생산 없음, 쓰다듬기만) */
const VISITORS = [
  { model: 'q_horse', name: '말', emoji: '🐴', speed: 1.1 },
  { model: 'q_donkey', name: '당나귀', emoji: '🫏', speed: 0.9 },
  { model: 'q_alpaca', name: '알파카', emoji: '🦙', speed: 0.9 },
];

/** 동물 목소리 (audio.js 'moo' 등) */
const VOICE = { cow: 'moo', sheep: 'baa', chicken: 'cluck', q_horse: 'neigh', q_donkey: 'heehaw', q_alpaca: 'hum' };
/** 동물 개체 → 목소리 이름과 고정 높이(±6%, 같은 동물은 늘 같은 높이) */
export function animalVoice(e, baby = false) {
  const name = VOICE[e?.a?.type] || VOICE[e?.v?.model] || VOICE[e?.model];
  if (!name) return null;
  const id = e.a?.id ?? VISITORS.findIndex((v) => v === e.v) + 50;
  const k = ((Math.abs(Math.round(id)) * 37) % 13) / 12; // 0..1
  return { name, pitch: (1 + (k - 0.5) * 0.12) * (baby ? 1.25 : 1) }; // 새끼는 높게
}

/** 애니메이션 상태 전환(크로스페이드) */
export function playClip(e, name, fade = 0.35) {
  const clip = e.clips[name] || e.clips.idle;
  if (!clip || e.cur === clip.name) return;
  const next = e.mixer.clipAction(clip);
  next.reset().setEffectiveWeight(1).fadeIn(fade).play();
  if (e.curAction) e.curAction.fadeOut(fade);
  e.curAction = next;
  e.cur = clip.name;
}

const ANIMAL_LIST = [
  { type: 'cow' }, { type: 'cow' }, { type: 'cow' },
  { type: 'sheep' }, { type: 'sheep' }, { type: 'sheep' },
  { type: 'chicken' }, { type: 'chicken' }, { type: 'chicken' }, { type: 'chicken' },
];

const _hand = new THREE.Vector3();

/** 목장: 동물 배회 + 사료/수확 상호작용 */
export class RanchView {
  constructor(game) {
    this.game = game;
    this.sim = new RanchSim(ANIMAL_LIST);
    this.taken = [];
    this.ents = [];
    this.sync();
    this.visitors = [];
    this.addVisitors(); // 구경 동물 모델은 입장 뒤 뒤에서 받음 (assets.loadDeferred) → 도착하면 update 가 화면 밖 자리에 마저 풀어 놓음
    this.near = null;
    this.t = 0;
    // ---- 목장 가공소 (치즈 공방): 노란 지붕 부스 + 치즈 바퀴 ----
    const W = game.world, WS = LAYOUT.ranchWork;
    this.work = new Processor({ recipes: RANCH_RECIPES, prices: WORKSHOP_PRICES, jars: 2 });
    this.booth = W.place('booth', WS.x, WS.z, WS.rot, 0.95);
    this.booth.traverse((o) => { if (o.isMesh && (o.parent?.name === 'RoofTint' || o.name === 'RoofTint')) { o.material = cloneMaterial(o.material); o.material.color.setHex(0xf2c84b); } });
    attachSign(this.booth, signTexture('🧀 목장 가공소', '치즈 · 털실 · 카스텔라', '#ffffff', '#7a5418'));
    const cheese = new THREE.MeshStandardMaterial({ color: 0xf5c84c, roughness: 0.55 });
    this.wheels = [0, 1, 2].map((k) => {
      const m = new THREE.Mesh(new THREE.CylinderGeometry(0.26, 0.26, 0.16, 18), cheese);
      m.position.set(WS.x - 1.75, 0.08 + (k === 2 ? 0.16 : 0), WS.z - 0.9 + (k === 1 ? 0.5 : 0) + (k === 2 ? 0.25 : 0));
      m.castShadow = true;
      W.scene.add(m);
      return m;
    });
    // ---- 여물통 자동 급이: 사료(건초)가 차 있는 높이 ----
    const T = LAYOUT.trough;
    this.hay = new THREE.Mesh(new THREE.BoxGeometry(1.5, 0.12, 0.42), new THREE.MeshStandardMaterial({ color: 0xd9b45a, roughness: 1 }));
    this.hay.position.set(T.x, 0.3, T.z);
    W.scene.add(this.hay);
  }

  /**
   * 모델이 도착한 구경 동물(말·당나귀·알파카)을 풀어 놓음. 여러 번 불러도 종마다 한 마리 → 새로 넣은 수
   *  pp: 게임 중(입장 뒤)에 부를 때 플레이어 위치. 눈앞·플레이어 옆에 갑자기 나타나지 않게 화면 밖 먼 자리에만 (없으면 다음에)
   */
  addVisitors(pp = null) {
    const add = VISITORS.filter((v) => this.game.assets.has(v.model) && !this.visitors.some((e) => e.v === v));
    let n = 0;
    for (const v of add) {
      const e = this._spawn(v.model, v.speed, pp, (this._visWait || 0) < HIDE_TRIES);
      if (!e) continue;
      this.visitors.push(Object.assign(e, { v, petT: 0 }));
      n++;
    }
    this._visWait = n < add.length ? (this._visWait || 0) + 1 : 0;
    if (n) this._all = null;
    return n;
  }

  /** 지금 카메라 화면 (없으면 null) */
  _view() {
    const cam = this.game.camera;
    if (!cam?.projectionMatrix) return null;
    cam.updateMatrixWorld();
    return _frustum.setFromProjectionMatrix(_pm.multiplyMatrices(cam.projectionMatrix, cam.matrixWorldInverse));
  }

  /**
   * 동물 하나 만들기 (장애물·다른 동물과 겹치지 않는 자리)
   *  pp 를 주면 플레이어에게서 멀고(HIDE_NEAR) 화면 밖인 자리만. strict 면 그런 자리가 없을 때 null,
   *  아니면 플레이어에게서 가장 먼 자리
   */
  _spawn(model, speed, pp = null, strict = false) {
    const game = this.game, R = LAYOUT.ranch, taken = this.taken;
    const rad = RADIUS[model] ?? 0.5, h = HEIGHT[model] || 1.4, view = pp && this._view();
    let x = 0, z = 0, found = false, far = -1, fx = 0, fz = 0;
    for (let k = 0; k < (pp ? 40 : 30); k++) {
      x = R.x0 + 2 + Math.random() * (R.x1 - R.x0 - 4); z = R.z0 + 2 + Math.random() * (R.z1 - R.z0 - 4);
      if (game.world.isBlocked(x, z, rad + 0.2) || !taken.every((t) => Math.hypot(t.x - x, t.z - z) > t.r + rad + 0.3)) continue;
      if (!pp) { found = true; break; }
      const d = Math.hypot(pp.x - x, pp.z - z);
      // 몸 전체 + 그림자 조금 들어가는 구가 화면에 걸리면 보이는 자리
      if (d >= HIDE_NEAR && !(view && view.intersectsSphere(_sph.set(_sph.center.set(x, h * 0.5, z), h)))) { found = true; break; }
      if (d > far) { far = d; fx = x; fz = z; }
    }
    if (pp && !found) {
      if (strict || far < 0) return null;
      x = fx; z = fz;
    }
    taken.push({ x, z, r: rad });
    const rig = game.assets.anims.get(model)?.length ? game.assets.cloneAnimated(model) : null;
    const m = rig ? rig.root : game.assets.clone(model);
    m.position.set(x, 0, z);
    m.rotation.y = Math.random() * Math.PI * 2;
    game.world.scene.add(m);
    const e = { m, model, rad, baseRad: rad, target: new THREE.Vector2(x, z), wait: Math.random() * 3, t: Math.random() * 10, speed, walkRate: WALK_RATE[model] || 1 };
    if (rig) {
      Object.assign(e, { mixer: rig.mixer, clips: rig.clips });
      playClip(e, 'idle', 0);
      e.mixer.update(Math.random() * 3);
      e.height = HEIGHT[model] || 1.4;
    } else {
      e.legs = ['LegFL', 'LegFR', 'LegBL', 'LegBR', 'LegL', 'LegR'].map((n) => m.getObjectByName(n)).filter(Boolean);
      e.body = m.getObjectByName('Body');
      e.head = m.getObjectByName('Head');
    }
    return e;
  }

  /** 시뮬레이션 동물마다 3D 개체 (저장 불러오기·새끼 들이기 뒤 호출) */
  sync() {
    const game = this.game;
    for (const a of this.sim.animals) {
      if (this.ents.some((e) => e.a === a)) continue;
      const model = MODEL[a.type] && game.assets.has(MODEL[a.type]) ? MODEL[a.type] : a.type;
      const e = this._spawn(model, a.type === 'chicken' ? 1.2 : 0.8);
      e.a = a;
      e.top = (HEIGHT[model] || e.height || (a.type === 'chicken' ? 0.7 : 1.7));
      e.mark = makeLabel('!', { color: '#231916', bg: '#ffe066', size: 40 });
      e.mark.visible = false;
      e.m.add(e.mark);
      e.zzz = makeLabel('💤', { bg: 'rgba(0,0,0,0)', size: 48, scale: 0.006 });
      e.zzz.visible = false;
      e.m.add(e.zzz);
      this.ents.push(e);
    }
    this._all = null;
  }

  /** 이름·하트 이름표 (가까이 있을 때만) */
  _tag(e, show) {
    const a = e.a, H = this.sim.hearts(a);
    const text = show ? `${this.sim.isBaby(a) ? '🍼 ' : ''}${a.name} ${'♥'.repeat(H)}${'♡'.repeat(5 - H)}` : '';
    if (text === e.tagText) return;
    e.tagText = text;
    if (e.tag) { e.m.remove(e.tag); e.tag.userData.dispose(); e.tag = null; }
    if (!text) return;
    e.tag = makeLabel(text, { color: '#231916', bg: 'rgba(255,248,225,0.92)', size: 30 });
    e.tag.position.y = e.top + 0.3;
    e.m.add(e.tag);
  }

  /** 목장 안 빈자리(닭장·여물통·건초 피해서) 고르기 */
  _pickTarget(e) {
    const R = LAYOUT.ranch, W = this.game.world;
    for (let i = 0; i < 12; i++) {
      const x = R.x0 + 2 + Math.random() * (R.x1 - R.x0 - 4), z = R.z0 + 2 + Math.random() * (R.z1 - R.z0 - 4);
      if (!W.isBlocked(x, z, (e.rad || 0.5) + 0.4)) { e.target.set(x, z); return; }
    }
  }

  /** 동물끼리 겹치지 않게 살짝 밀어내기 + 장애물 충돌 */
  _separate(list) {
    const W = this.game.world, v = (this._v ||= new THREE.Vector3());
    for (let i = 0; i < list.length; i++) {
      const a = list[i], pa = a.m.position;
      for (let j = i + 1; j < list.length; j++) {
        const b = list[j], pb = b.m.position;
        const dx = pb.x - pa.x, dz = pb.z - pa.z, min = (a.rad || 0.5) + (b.rad || 0.5), d2 = dx * dx + dz * dz;
        if (d2 >= min * min) continue;
        const d = Math.sqrt(d2);
        // 한 번에 확 밀지 않고 몇 프레임에 걸쳐 비켜섬
        if (d > 1e-4) { const push = (min - d) * 0.15, ux = dx / d, uz = dz / d; pa.x -= ux * push; pa.z -= uz * push; pb.x += ux * push; pb.z += uz * push; }
      }
      // 가만히 있는 동물은 이미 밖에 있음 → 반 초마다만 다시 봄 (그새 꾸미기 소품이 놓였을 수 있음)
      if (pa.x === a.cx && pa.z === a.cz && (a.cN = (a.cN || 0) + 1) < RECHECK) continue;
      a.cN = 0;
      v.set(pa.x, 0, pa.z);
      W.resolveCollision(v, a.rad || 0.5);
      pa.x = a.cx = v.x; pa.z = a.cz = v.z;
    }
  }

  /** 배회 + 애니메이션 (생산 동물·구경 동물 공통) */
  _move(e, dt) {
    const R = LAYOUT.ranch;
    e.t += dt;
    const p = e.m.position;
    const dx = e.target.x - p.x, dz = e.target.y - p.z, d = Math.hypot(dx, dz);
    const ease = 1 - Math.exp(-dt * 3);
    if (this.sleeping && !(e.petT > 0)) { // 밤: 제자리에서 꾸벅꾸벅 (숨 쉬듯 천천히)
      e.vel = 0;
      if (e.mixer) { playClip(e, 'idle', 0.8); this._anim(e, dt * 0.3); }
      else { const k = Math.exp(-dt * 6); for (const l of e.legs) l.rotation.x *= k; if (e.head) e.head.rotation.x += (0.35 - e.head.rotation.x) * ease; if (e.a?.type === 'chicken') p.y *= k; }
      return;
    }
    if (e.petT > 0) { // 쓰다듬는 중: 멈춰서 고개 들기
      e.petT -= dt;
      e.vel = 0;
      if (e.mixer) playClip(e, 'look');
    } else if (d < 0.6) { // 도착 (곧장 비틀어 들어가지 않고 그 자리에 멈춤)
      e.wait -= dt;
      e.vel = 0;
      if (e.wait <= 0) {
        this._pickTarget(e);
        e.wait = 3 + Math.random() * 6;
        e.rest = Math.random() < 0.55 ? 'eat' : Math.random() < 0.5 ? 'look' : 'idle';
      }
      if (e.mixer) playClip(e, e.rest || 'idle');
      else {
        const k = Math.exp(-dt * 8);
        for (const l of e.legs) l.rotation.x *= k;
        if (e.head && e.model === 'hen') e.head.rotation.x = Math.max(0, Math.sin(e.t * 2.3)) ** 6 * 0.9; // 콕콕 모이 쪼기
        else if (e.head) e.head.rotation.x += (Math.sin(e.t * 1.5) * 0.15 + 0.1 - e.head.rotation.x) * ease; // 풀 뜯기
        if (e.a?.type === 'chicken') p.y *= k;
      }
    } else {
      // 먼저 몸을 돌리고(옆걸음 방지) 바라보는 쪽으로 걸음. 출발은 천천히, 도착 전엔 감속
      const want = Math.atan2(dx, dz);
      const diff = ((want - e.m.rotation.y + Math.PI) % (Math.PI * 2) + Math.PI * 2) % (Math.PI * 2) - Math.PI;
      e.m.rotation.y += diff * (1 - Math.exp(-dt * 3.5));
      const align = Math.max(0, Math.cos(diff));
      let target = e.speed * align * align * Math.min(1, d / 1.2 + 0.3);
      // 바로 앞에 다른 동물이 있으면 부딪혀 밀치지 않고 속도를 줄여 기다림 (막히면 아래 stuck 으로 목적지 변경)
      const fx = Math.sin(e.m.rotation.y), fz = Math.cos(e.m.rotation.y);
      for (const o of this._all || []) {
        if (o === e) continue;
        const ox = o.m.position.x - p.x, oz = o.m.position.z - p.z, near = (e.rad || 0.5) + (o.rad || 0.5) + 0.7, od2 = ox * ox + oz * oz;
        if (od2 < near * near && (ox * fx + oz * fz) / (Math.sqrt(od2) || 1) > 0.5) { target *= 0.15; break; }
      }
      e.vel = (e.vel || 0) + (target - (e.vel || 0)) * (1 - Math.exp(-dt * 4));
      const step = Math.min(d, e.vel * dt);
      p.x += fx * step; p.z += fz * step;
      // 다른 동물·장애물에 막혀 2초 넘게 못 가면 목적지 변경
      const dd = Math.hypot(p.x - (e.lx ?? p.x), p.z - (e.lz ?? p.z)); e.lx = p.x; e.lz = p.z;
      e.stuck = (e.vel > 0.2 && dd < e.vel * dt * 0.3) || target < e.speed * 0.2 ? (e.stuck || 0) + dt : 0;
      if (e.stuck > 2) { e.stuck = 0; this._pickTarget(e); }
      const moving = e.vel > 0.12;
      if (e.mixer) playClip(e, moving ? 'walk' : 'idle', 0.3);
      else {
        const hen = e.legs.length === 2, amp = Math.min(1, e.vel / e.speed);
        e.gait = (e.gait || 0) + dt * (hen ? 11 : 6) * Math.max(0.4, amp); // 걸음 주기도 속도에 비례
        e.legs.forEach((l, i) => (l.rotation.x = Math.sin(e.gait + (i % 2) * Math.PI) * (hen ? 0.6 : 0.5) * amp));
        if (e.head) e.head.rotation.x = hen ? Math.sin(e.gait) * 0.12 * amp : e.head.rotation.x * (1 - ease);
        if (e.a?.type === 'chicken') p.y = Math.abs(Math.sin(e.gait)) * (hen ? 0.03 : 0.08) * amp;
      }
    }
    // 걷기 동작 재생 속도 = 실제 이동 속도에 맞춤 (발 미끄러짐 방지)
    if (e.mixer) this._anim(e, dt * (e.cur === 'walk' ? Math.max(0.35, (e.vel || 0) / 0.9) * (e.walkRate || 1) : 1));
  }

  /** 뼈대 동작 진행. 카메라에서 30m 넘게 떨어지면 시간을 모아 4프레임에 한 번만 계산 (화면에서 작아 티가 안 남) */
  _anim(e, d) {
    e.animAcc = (e.animAcc || 0) + d;
    const c = this.game.camera?.position, p = e.m.position;
    const d2 = c ? (c.x - p.x) ** 2 + (c.z - p.z) ** 2 : 0;
    const every = d2 > FAR_ANIM * FAR_ANIM ? 4 : d2 > MID_ANIM * MID_ANIM && this.game.quality?.level === 'low' ? 2 : 1; // 저사양은 18m 부터 두 프레임에 한 번
    if (every > 1 && (e.animN = ((e.animN || 0) + 1) % every)) return;
    e.mixer.update(e.animAcc);
    e.animAcc = 0;
  }

  async eggCatch() {
    const g = this.game;
    if (this._eggBusy) return; // 코드를 받는 동안 E 를 또 눌러도 한 판만
    this._eggBusy = true;
    const { playEggCatch } = await import('../../ui/minigames/egg_catch.js').catch((e) => { this._eggBusy = false; mgLoadFail(g, e); return {}; }); // 미니게임 코드는 처음 할 때 받음 (첫 화면 내려받기에서 뺌)
    if (!playEggCatch) return;
    const r = await playEggCatch(g).finally(() => { this._eggBusy = false; });
    if (!r.over) return;
    g.economy.addProduct('egg', r.eggs);
    g.economy.earn(r.coins);
    g.audio.play('coin');
    g.onEvent('eggcatch', r.score);
    mgResult(g, {
      id: 'egg', icon: '🥚', title: '달걀 받기 결과', score: r.score, unit: '점', th: [15, 30, 45], prevBest: r.prev,
      lines: [`🔗 최대 ${r.maxCombo} 연속`, `🥚 달걀 +${r.eggs} · 🪙 +${r.coins}`],
      onRetry: () => this.eggCatch(),
    });
  }

  pet(e) {
    const g = this.game;
    let r = null;
    if (e.a) { r = this.sim.pet(e.a, g.world.day); if (r) { this._face(e); this._careFx(e, r, '💕'); this._levelCheck(); } }
    e.petT = 2.2;
    e.wait = Math.max(e.wait, 2.2);
    e.m.rotation.y = Math.atan2(g.player.position.x - e.m.position.x, g.player.position.z - e.m.position.z);
    this._call(e, 0.9);
    this._face(e);
    g.player.unico.playAction('pet', 1.3, (n) => { if (n === 0) { g.audio.play('pop', 0.5); if (r || !e.a) this._heart(e, r); } g.juice.pop(e.m, 0.07, 0.3); }); // 손이 닿을 때마다 몸을 살짝 움찔
  }

  /** 동물 울음 한 번 (그 자리에서, 멀면 작게). delay 초 뒤 */
  _call(e, vol = 0.8, delay = 0) {
    const v = animalVoice(e, !!(e.a && this.sim.isBaby(e.a)));
    if (!v) return;
    const say = () => { const p = e.m.position; this.game.audio.playAt?.(v.name, p.x, p.z, vol, { pitch: v.pitch }); };
    if (delay > 0 && typeof setTimeout === 'function') setTimeout(say, delay * 1000); else say();
  }

  /** 낮에 가까이(25m) 있으면 6~15초마다 아무 동물이나 한 번 울음 (자는 밤·여우가 노릴 때·집 안은 조용) */
  _ambientCalls(dt, playerPos) {
    const g = this.game, R = LAYOUT.ranch;
    if ((this._callT = (this._callT ?? 4 + Math.random() * 6) - dt) > 0) return;
    this._callT = 6 + Math.random() * 9;
    if (this.sleeping || g.pests?.ranchThreat || g.home?.inside || g.cinema?.locked) return;
    if (Math.hypot((R.x0 + R.x1) / 2 - playerPos.x, (R.z0 + R.z1) / 2 - playerPos.z) > 25) return;
    const all = this._all || this.ents;
    const e = all[Math.floor(Math.random() * all.length)];
    if (e && !(e.petT > 0)) this._call(e, 0.7);
  }

  update(dt, playerPos) {
    const g = this.game, day = g.world.day, S = this.sim;
    this.t += dt;
    this._stepIn(dt);
    if (this.pail?.visible && (this.pailT -= dt) <= 0) this.pail.visible = false;
    // 뒤에서 받는 구경 동물: 1초마다 도착했는지 보고 화면 밖에 풀어 놓음 (받은 것을 다 풀면 멈춤)
    if (!this._visDone && (this._visT = (this._visT || 0) - dt) <= 0) {
      this._visT = 1;
      this.addVisitors(playerPos);
      this._visDone = this.visitors.length >= VISITORS.length
        || (!!g.assets.deferredDone && VISITORS.every((v) => !g.assets.has(v.model) || this.visitors.some((e) => e.v === v)));
    }
    // 밤에는 동물들이 잠듦 (생산은 계속)
    this.sleeping = g.world.daylight < 0.22;
    // 여우·늑대가 울타리에 붙어 있으면 동물들이 겁먹어 생산이 멈추고 그쪽을 바라봄
    const threat = g.pests?.ranchThreat;
    if (threat) for (const e of this._all || []) { e.rest = 'look'; e.wait = Math.max(e.wait, 1); }
    for (const r of S.tick(threat ? 0 : dt, day)) g.ui.toast(`${ANIMALS[r.type].emoji} ${r.name}의 ${PRODUCTS[r.product].name}${josa(PRODUCTS[r.product].name, '이/가')} 준비됐어요!`, { type: 'info', key: 'ranch-ready' });
    for (const a of S.lastGrown) { g.ui.toast(`🎉 ${BABY[a.type]} ${a.name}${josa(a.name, '이/가')} 다 자랐어요!`); g.audio.play('win', 0.8); }
    if (S.lastAutoFed.length && !this._autoTip) { this._autoTip = true; g.ui.toast('🌾 여물통 자동 급이: 배고픈 동물이 알아서 사료를 먹었어요'); }
    if (this._heartSync) { this._heartSync = false; g.onEvent('animalheart', Math.max(0, ...S.animals.map((a) => S.hearts(a)))); } // 불러온 뒤 한 번: 그동안 못 센 하트
    if (S.lastAutoFed.length) g.onEvent('feed', S.lastAutoFed.length); // 여물통으로 먹인 것도 '사료 주기'
    for (const a of S.lastHeartUp) this._heartUp(a, S.hearts(a));
    // 목장 가공소 숙성
    for (const i of this.work.tick(dt)) { const id = this.work.slots[i]?.id; if (id) g.ui.toast(`🧀 ${ITEMS[id].name}${josa(ITEMS[id].name, '이/가')} 다 됐어요! 목장 가공소에서 꺼내세요`); }
    this.wheels.forEach((m, k) => { m.visible = k < 1 + this.work.slots.filter(Boolean).length; });
    this.hay.scale.y = 0.2 + (S.trough / TROUGH_MAX) * 1.8;
    this.hay.position.y = 0.26 + (S.trough / TROUGH_MAX) * 0.12;
    this.hay.visible = S.trough > 0;
    let best = null, bd = 2.6;
    for (const e of this.ents) {
      const a = e.a, baby = S.isBaby(a);
      e.mark.visible = !!a.product && !this.sleeping;
      e.mark.position.y = e.top * (baby ? 0.6 : 1) + 0.45;
      e.zzz.visible = this.sleeping && (a.id % 2 === 0);
      e.zzz.position.y = e.top * (baby ? 0.6 : 1) + 0.25 + Math.sin(this.t * 1.5 + a.id) * 0.06;
      // 새끼는 작게, 자라면서 커짐
      const sc = baby ? 0.5 + 0.45 * S.growth(a) : 1;
      e.m.scale.setScalar(sc);
      e.rad = e.baseRad * sc;
      this._move(e, dt);
      const dp = Math.hypot(e.m.position.x - playerPos.x, e.m.position.z - playerPos.z);
      e.dp = dp;
      if (dp < bd) { bd = dp; best = e; }
    }
    // 이름표는 가까운 4마리만 (화면이 복잡하지 않게)
    const near4 = (this._near4 ||= []);
    near4.length = 0;
    for (const e of this.ents) if (e.dp < 3.6) near4.push(e);
    near4.sort((x, y) => x.dp - y.dp);
    for (const e of this.ents) this._tag(e, near4.indexOf(e) > -1 && near4.indexOf(e) < 4);
    this._all ||= [...this.ents, ...this.visitors];
    this._separate(this._all);
    for (const e of this.visitors) {
      this._move(e, dt);
      const dp = Math.hypot(e.m.position.x - playerPos.x, e.m.position.z - playerPos.z);
      if (dp < bd - 0.2) { bd = dp; best = e; }
    }
    this.near = best;
    this._ambientCalls(dt, playerPos);
    // 시설: 닭장(달걀 받기), 축사 앞(우리 목장), 여물통, 목장 가공소
    const opts = [];
    const C = LAYOUT.coop, dc = Math.hypot(C.x - 1.6 - playerPos.x, C.z - playerPos.z);
    if (dc < 2.2) opts.push({ d: dc, label: '🥚 달걀 받기 미니게임', key: 'eggcatch', onInteract: () => this.eggCatch() });
    const B = LAYOUT.ranchWork.barn, db = Math.hypot(B.x - playerPos.x, B.z - playerPos.z);
    if (db < 2.4) opts.push({ d: db, label: `🐄 우리 목장 (동물 ${S.animals.length}마리 · 가축 들이기 · 축사)`, key: 'barn', onInteract: () => this.openBarn() });
    const T = LAYOUT.trough, dt2 = Math.hypot(T.x - playerPos.x, T.z - playerPos.z);
    if (dt2 < 1.9) opts.push({ d: dt2 - 0.3, label: `🌾 자동 급이 여물통 (사료 ${S.trough}/${TROUGH_MAX}) · 가진 사료 ${g.economy.inventory.feed}개 채우기`, key: 'trough', onInteract: () => this.fillTrough() });
    const WS = LAYOUT.ranchWork, dw = Math.hypot(WS.x - 1.9 - playerPos.x, WS.z - playerPos.z);
    if (dw < 2.4) { const ready = this.work.slots.filter((_, i) => this.work.isDone(i)).length; opts.push({ d: dw, label: `🧀 목장 가공소${ready ? ` · ${ready}개 완성!` : ''}`, key: 'workshop', onInteract: () => this.openWorkshop() }); }
    for (const o of opts) if (!best || o.d < bd) return o;
    if (!best) return null;
    if (best.v) return { d: bd, label: `${best.v.emoji} ${best.v.name} 쓰다듬기`, key: 'pet', onInteract: () => this.pet(best) };
    const a = best.a, act = S.actionFor(a, day);
    const nm = `${S.isBaby(a) ? BABY[a.type] : ANIMALS[a.type].name} ${a.name}`;
    if (this.sleeping && act.type !== 'collect') return { d: bd, label: `💤 ${nm}${josa(nm, '이/가')} 자고 있어요`, key: 'sleep' };
    if (act.type === 'wait') return { d: bd, label: `${nm}: ${act.label}`, key: 'wait' };
    if (act.type === 'feed') return { d: bd, label: `${nm}에게 ${act.label} (사료 ${g.economy.inventory.feed}개)`, key: 'feed', onInteract: () => this.feed(best) };
    if (act.type === 'brush') return { d: bd, label: `🪮 ${nm} ${act.label} (하루 한 번 · 생산이 빨라져요)`, key: 'brush', onInteract: () => this.brush(best) };
    if (act.type === 'pet') return { d: bd, label: `💕 ${nm} ${act.label}`, key: 'pet', onInteract: () => this.pet(best) };
    return { d: bd, label: `${nm}: ${act.label}`, key: 'collect', onInteract: () => this.collect(best) };
  }

  /** 손에서 모이 한 줌 */
  _tossFeed(x, y, z) { const g = this.game; g.fx.toss(g.player.unico.handPoint(_hand), x, y, z, { n: 7, spread: 0.4, time: 0.34, color: 0xe8c66a }); }

  /** 동물 쪽 바라보기 */
  _face(e) { const g = this.game; g.player.unico.facing = Math.atan2(e.m.position.x - g.player.position.x, e.m.position.z - g.player.position.z); }

  /** 손이 닿는 순간 떠오르는 하트 (더 친해졌으면 반짝이는 하트) */
  _heart(e, r) {
    const g = this.game, p = e.m.position;
    if (r?.heartUp) g.fx.pop(p.x, p.z, '💖'); else g.fx.pop(p.x, p.z, '💕');
  }

  _careFx(e, r, what) {
    const g = this.game;
    if (r.heartUp) this._heartUp(e.a, r.hearts);
    else g.ui.toast(`${what} ${e.a.name} 기분이 좋아 보여요 ${'♥'.repeat(r.hearts)}`);
    g.onEvent('animalcare');
  }

  /** 하트가 오름 (쓰다듬기·빗질·사료·여물통 모두): 알림과 단짝 목표 */
  _heartUp(a, hearts) {
    const g = this.game;
    g.audio.play('win', 0.8);
    g.ui.toast(`💖 ${a.name}${josa(a.name, '와/과')} 더 친해졌어요! 하트 ${hearts}개${hearts === 3 ? ' · 이제 생산물이 2개씩!' : hearts === 4 ? ' · 가끔 특별한 생산물을 줘요!' : ''}`);
    g.onEvent('animalheart', Math.max(...this.sim.animals.map((a) => this.sim.hearts(a))));
  }

  /** 빗질: 빗을 들고 쓱쓱 */
  brush(e) {
    const g = this.game, r = this.sim.brush(e.a, g.world.day);
    if (!r) return;
    this._face(e);
    g.player.unico.playAction('brush', 1.2, (n) => {
      if (n === 0) this._heart(e, r);
      g.fx.burst(e.m.position.x, (e.top || 1) * 0.6, e.m.position.z, e.a.type === 'sheep' ? 0xffffff : 0xd8c8a8, 5);
      g.juice.pop(e.m, 0.05, 0.3);
    });
    e.petT = 1.8; e.wait = Math.max(e.wait, 1.8);
    this._comeClose(e);
    e.m.rotation.y = Math.atan2(g.player.position.x - e.m.position.x, g.player.position.z - e.m.position.z) + Math.PI / 2; // 옆구리를 내줌
    g.audio.play('bristle'); // 솔질 세 번 (동작 박자 0.38초와 같은 간격)
    this._call(e, 0.6, 1.1);
    this._careFx(e, r, '🪮');
    this._levelCheck();
  }

  /** 모두 돌보기 (목장 Lv.5): 오늘 안 한 빗질·쓰다듬기를 한 번에. 알림은 한 장, 퀘스트·경험치는 하나마다 */
  careAll() {
    const g = this.game, day = g.world.day;
    if (this.sleeping || this.sim.level < CARE_ALL_LV) return 0;
    let n = 0;
    const up = new Set();
    for (const e of this.ents) {
      if (!e.a) continue;
      for (const r of [this.sim.brush(e.a, day), this.sim.pet(e.a, day)]) {
        if (!r) continue;
        n++;
        if (r.heartUp) up.add(e.a.name);
        g.onEvent('animalcare');
      }
    }
    if (!n) return 0;
    g.audio.play(up.size ? 'win' : 'pop', 0.8);
    g.ui.toast(`🪮 동물 친구들을 모두 돌봤어요 (${n}번)${up.size ? ` · 💖 ${[...up].slice(0, 3).join('·')}${up.size > 3 ? ` 등 ${up.size}마리` : ''} 하트가 올랐어요` : ''}`);
    if (up.size) g.onEvent('animalheart', Math.max(...this.sim.animals.map((a) => this.sim.hearts(a))));
    this._levelCheck();
    return n;
  }

  _levelCheck() {
    const lv = this.sim.level;
    if (this._lv && lv > this._lv) {
      const g = this.game;
      const unlock = Object.entries(RANCH_RECIPES).filter(([, r]) => r.level === lv).map(([k]) => ITEMS[k].name);
      // 리본이 같은 말을 하므로 알림은 리본이 없을 때만
      if (g.ui.skillLevelUp) g.ui.skillLevelUp(`🐄 목장 Lv.${lv}!`, Object.entries(RANCH_RECIPES).filter(([, r]) => r.level === lv).map(([k]) => `${ITEMS[k].emoji} ${ITEMS[k].name}`), lv === CARE_ALL_LV ? '이제 축사에서 모두 돌볼 수 있어요' : undefined);
      else { g.audio.play('win'); g.ui.toast(`🐄 목장 숙련도 Lv.${lv}!${unlock.length ? ` 목장 가공소에서 ${unlock.join(', ')}${josa(unlock.join(', '), '을/를')} 만들 수 있어요` : ''}`); }
    }
    this._lv = lv;
  }

  /** 여물통에 사료 채우기 */
  fillTrough() {
    const g = this.game, eco = g.economy;
    if (eco.inventory.feed <= 0) return g.ui.toast('사료가 없어요. 장터에서 사 오세요 🛒', { sfx: 'deny' });
    const n = this.sim.fillTrough(eco.inventory.feed);
    if (!n) return g.ui.toast('여물통이 가득 찼어요');
    eco.useFeed(n);
    const T = LAYOUT.trough, pp = g.player.position;
    g.player.unico.facing = Math.atan2(T.x - pp.x, T.z - pp.z);
    g.player.unico.playAction('scatter', 1.2, () => { g.audio.play('scatter'); this._tossFeed(T.x, 0.5, T.z); });
    // 0.4초 뒤 여물통 가까운 깬 동물이 반가워 울음
    let near = null, nd = 8;
    for (const e of this.ents) { const d = Math.hypot(e.m.position.x - T.x, e.m.position.z - T.z); if (d < nd) { nd = d; near = e; } }
    if (near && !this.sleeping) this._call(near, 0.7, 0.4);
    g.ui.toast(`🌾 여물통에 사료 ${n}개를 채웠어요 (${this.sim.trough}/${TROUGH_MAX}) — 배고픈 동물이 알아서 먹어요`);
  }

  openWorkshop() {
    const g = this.game;
    processorPanel(g, {
      title: '🧀 목장 가공소', proc: this.work, level: () => this.sim.level, levelName: '목장', unit: '숙성 칸',
      shopNote: '우리 목장(축사)에서 숙성 칸 추가', addXp: (n) => { this.sim.xp += n; this._levelCheck(); }, event: 'rprocess',
      anchor: () => LAYOUT.ranchWork,
    });
  }

  /** 축사 창: 동물 목록(이름 바꾸기), 가축 들이기, 축사 증축, 숙련도 */
  openBarn() {
    const g = this.game, eco = g.economy, S = this.sim;
    const p = g.ui.openPanel('🐄 우리 목장');
    let live = []; // 1초마다 남은 시간을 고칠 줄
    // 돌봄이 필요한 동물(배고픔 → 수확 → 빗질)을 위로
    const look = (a) => {
      const baby = S.isBaby(a), act = S.actionFor(a, g.world.day);
      const brush = act.type === 'brush';
      const [ord, cls, st] = baby ? [3, 'grow', `🍼 ${BABY[a.type]} · ${Math.floor(S.growth(a) * 100)}% 자람`]
        : a.product ? [1, 'need', `${PRODUCTS[a.product].emoji} 수확 가능`]
        : a.fedTimer > 0 ? [brush ? 2 : 4, 'ok', `⏳ 생산 중 ${Math.ceil(a.fedTimer)}초`]
        : [0, 'need', '🌾 배고파요'];
      return { a, ord, cls, st, brush };
    };
    const render = () => {
      p.querySelectorAll('.body').forEach((e) => e.remove());
      const body = h('div', 'body');
      const nx = RANCH_LEVELS[S.level];
      body.append(h('div', 'chip', `🪙 ${eco.money.toLocaleString()} · 목장 숙련도 Lv.${S.level}${nx ? ` (${S.xp}/${nx})` : ''} · 여물통 ${S.trough}/${TROUGH_MAX}`));
      body.append(h('p', 'map-tip', '매일 사료·빗질·쓰다듬기로 돌봐 주면 하트가 올라요. ♥3: 생산물 2개 · ♥4~5: 가끔 황금 달걀·특급 우유·고급 양털'));
      const need = S.careNeed(g.world.day), open = S.level >= CARE_ALL_LV;
      const all = h('button', open && need && !this.sleeping ? 'gold barn-all' : 'ghost barn-all', !open ? `🔒 모두 돌보기 · 목장 Lv.${CARE_ALL_LV}에 열려요` : this.sleeping ? '💤 동물들이 자고 있어요' : need ? `🪮 모두 돌보기 (빗질·쓰다듬기 ${need}번)` : '✅ 오늘은 모두 돌봐 줬어요');
      all.disabled = !open || !need || this.sleeping;
      all.onclick = () => { this.careAll(); render(); };
      if (S.animals.length) body.append(all);
      const rows = h('div', 'rows barn-rows');
      // 돌봄이 필요한 동물(배고픔 → 수확 → 빗질)을 위로, 상태는 그림+글 칩으로 (색만으로 알리지 않음)
      const info = S.animals.map(look).sort((x, y) => x.ord - y.ord);
      live = info.map((x) => ({ ...x }));
      for (const [k, { a, cls, st, brush }] of info.entries()) {
        const H = S.hearts(a);
        const r = h('div', 'row barn-row', `<span class="ani" aria-hidden="true">${ANIMALS[a.type].emoji}</span>`);
        const nm = h('span', 'nm');
        const lab = h('label', 'name-edit');
        const inp = h('input'); inp.value = a.name; inp.maxLength = 8; inp.className = 'name-input';
        inp.setAttribute('aria-label', `${a.name} 이름 바꾸기`);
        inp.onchange = () => { if (S.rename(a, inp.value)) { this.ents.find((e) => e.a === a).tagText = null; g.audio.play('pop'); } };
        lab.append(inp, h('span', 'pen', '✏️'));
        lab.querySelector('.pen').setAttribute('aria-hidden', 'true');
        const line = h('span', 'barn-st');
        const hearts = h('span', 'hearts', `${'♥'.repeat(H)}${'♡'.repeat(5 - H)}`);
        hearts.setAttribute('role', 'img'); hearts.setAttribute('aria-label', `하트 ${H}/5`);
        line.append(hearts);
        line.append(live[k].el = h('span', `st-chip ${cls}`, st));
        if (brush) line.append(h('span', 'st-chip need', '🪮 빗질 가능'));
        nm.append(lab, line);
        r.append(nm);
        rows.append(r);
      }
      body.append(rows);
      body.append(h('h3', '', '🐣 가축 들이기 (새끼가 와서 자라요)'));
      const shop = h('div', 'rows');
      for (const [type, price] of Object.entries(ANIMAL_PRICES)) {
        const room = S.room(type);
        const r = h('div', 'row', `<span>${ANIMALS[type].emoji}</span><span class="nm">${BABY[type]} <span class="qty">자리 ${Math.max(0, room)}</span></span><span class="pr">${price}🪙</span>`);
        const b = h('button', 'gold', room > 0 ? '들이기' : '축사가 꽉 찼어요');
        b.disabled = room <= 0 || eco.money < price;
        b.onclick = () => {
          if (eco.money < price) return;
          const a = S.buy(type);
          if (!a) return;
          eco.spend(price);
          this.sync();
          const e = this.ents.find((x) => x.a === a);
          g.fx.burst(e.m.position.x, 0.6, e.m.position.z, 0xfff3a0, 16);
          g.audio.play(BUY_SOUND);
          g.ui.toast(`🎉 ${BABY[type]} ${a.name}${josa(a.name, '이/가')} 목장에 왔어요! 쓰다듬어 주면 더 빨리 자라요`);
          g.onEvent('buyanimal');
          render();
        };
        r.append(b);
        shop.append(r);
      }
      body.append(shop);
      body.append(h('h3', '', '🏠 축사 · 가공소'));
      const fac = h('div', 'rows');
      const nb = BARN[S.barn + 1];
      const br = h('div', 'row', `<span>🏚️</span><span class="nm">축사 증축 <span class="qty">${S.barn + 1}/${BARN.length}단계</span><br><small>소·양 ${BARN[S.barn].big}마리, 닭 ${BARN[S.barn].small}마리까지${nb ? ` → ${nb.big} / ${nb.small}` : ''}</small></span><span class="pr">${nb ? `${nb.price}🪙` : '완료'}</span>`);
      if (nb) { const b = h('button', 'gold', '증축'); b.disabled = eco.money < nb.price; b.onclick = () => { if (eco.money < nb.price || !S.upgradeBarn()) return; eco.spend(nb.price); g.audio.play(BUY_SOUND); g.ui.toast('🏚️ 축사를 넓혔어요! 가축을 더 들일 수 있어요'); render(); }; br.append(b); }
      fac.append(br);
      const wp = this.work.nextJarPrice;
      const wr = h('div', 'row', `<span>🧀</span><span class="nm">가공소 숙성 칸 <span class="qty">${this.work.jars}/4</span></span><span class="pr">${wp ? `${wp}🪙` : '완료'}</span>`);
      if (wp) { const b = h('button', 'gold', '추가'); b.disabled = eco.money < wp; b.onclick = () => { if (eco.money < wp || !this.work.buyJar()) return; eco.spend(wp); g.audio.play(BUY_SOUND); render(); }; wr.append(b); }
      fac.append(wr);
      body.append(fac);
      p.append(body);
    };
    render();
    // 창을 켜 둔 동안 1초마다: 남은 시간만 고치고, 상태가 바뀌면 다시 그림 (이름을 고치는 중이면 미룸)
    const timer = setInterval(() => {
      if (g.ui.panel !== p) return clearInterval(timer);
      const typing = p.contains(document.activeElement) && document.activeElement.classList.contains('name-input');
      const now = live.map((x) => look(x.a));
      if (!typing && now.some((n, i) => n.ord !== live[i].ord || n.brush !== live[i].brush)) return render();
      now.forEach((n, i) => { if (n.st !== live[i].st) { live[i].st = n.st; live[i].el.textContent = n.st; } });
    }, 1000);
  }

  toJSON() { return { ...this.sim.toJSON(), work: this.work.toJSON() }; }
  load(d) { if (!d) return; this.sim.load(d); this.work.load(d.work); this.sync(); this._lv = this.sim.level; this._heartSync = true; }

  feed(e) {
    const g = this.game;
    if (!g.economy.useFeed()) return g.ui.toast('사료가 없어요. 장터에서 구매하세요 🛒', { sfx: 'deny' });
    const fed = this.sim.feed(e.a, g.world.day);
    g.onEvent('feed');
    if (fed?.heartUp) this._heartUp(e.a, fed.hearts);
    this._call(e, 0.8, 0.6); // 모이 소리 뒤에 반가운 울음
    g.player.unico.facing = Math.atan2(e.m.position.x - g.player.position.x, e.m.position.z - g.player.position.z);
    g.player.unico.playAction('scatter', 1.2, (n) => {
      const at = e.m.position, pp = g.player.position;
      g.audio.play('scatter');
      this._tossFeed(at.x + (pp.x - at.x) * 0.35, 0.08, at.z + (pp.z - at.z) * 0.35); // 동물 바로 앞 땅에
      if (n === 0) g.fx.pop(at.x, at.z, '❤️');
    });
  }

  /** 손이 안 닿게 멀면 동물이 내 쪽으로 한 걸음 (이미 가까우면 그대로) */
  _comeClose(e) {
    const at = e.m.position, pp = this.game.player.position, d = Math.hypot(at.x - pp.x, at.z - pp.z), want = REACH[e.a.type] || 1;
    this._near = d > want ? { e, t: 0, x0: at.x, z0: at.z, x1: pp.x + (at.x - pp.x) * want / d, z1: pp.z + (at.z - pp.z) * want / d } : null;
    return Math.min(d, want);
  }
  _stepIn(dt) {
    const N = this._near;
    if (!N) return;
    N.t = Math.min(REACH_T, N.t + dt);
    const k = N.t / REACH_T;
    N.e.m.position.x = N.x0 + (N.x1 - N.x0) * k; N.e.m.position.z = N.z0 + (N.z1 - N.z0) * k;
    if (k >= 1) this._near = null;
  }

  /** 얻는 동작: 닭은 줍기, 젖소는 양동이 놓고 짜기, 양은 가위로 깎기. 돌려주는 값: 생산물이 솟을 때까지(초) */
  _gather(e) {
    const g = this.game, u = g.player.unico, at = e.m.position, pp = g.player.position;
    if (e.a.type !== 'cow' && e.a.type !== 'sheep') { u.playAction('plant', 0.8); return 0.3; }
    // 옆구리를 내주고 그대로 서 있음 (빗질과 같은 자세)
    e.petT = GATHER_T; e.wait = Math.max(e.wait, GATHER_T);
    e.m.rotation.y = Math.atan2(pp.x - at.x, pp.z - at.z) + Math.PI / 2;
    const cow = e.a.type === 'cow', d0 = Math.hypot(at.x - pp.x, at.z - pp.z) || 1, d = this._comeClose(e);
    const mx = pp.x + (at.x - pp.x) / d0 * d * 0.55, mz = pp.z + (at.z - pp.z) / d0 * d * 0.55;
    if (cow) { this.pail ||= milkPail(g.world.scene); this.pail.position.set(mx, g.world.heightAt?.(mx, mz) || 0, mz); this.pail.visible = true; this.pailT = GATHER_T; }
    u.playAction(cow ? 'milk' : 'shear', GATHER_T, (n) => {
      g.audio.play(cow ? 'scatter' : 'swish', 0.5);
      if (cow) g.fx.toss({ x: mx, y: 0.62, z: mz }, mx, 0.2, mz, { n: 2, spread: 0.06, time: 0.16, color: 0xffffff });
      else g.fx.burst(at.x + (pp.x - at.x) * 0.3, (e.top || 1) * 0.6, at.z + (pp.z - at.z) * 0.3, 0xffffff, 5);
      if (n % 2 === 0) g.juice.pop(e.m, 0.04, 0.24);
    });
    return GATHER_T - 0.15;
  }

  collect(e) {
    const g = this.game;
    const r = this.sim.harvest(e.a);
    if (!r) return;
    const P = PRODUCTS[r.product];
    g.economy.addProduct(r.product, r.amount);
    if (r.gold) g.economy.addItem(r.gold, 1);
    g.onEvent('collect', r.amount);
    if (r.gold) g.onEvent('rgold');
    this._face(e);
    const wait = this._gather(e);
    g.ui.toast(`${P.emoji} ${e.a.name}의 ${P.name} ×${r.amount}${r.gold ? ` + ✨ ${ITEMS[r.gold].name}!` : ''}${r.amount > 1 ? ' (♥3 보너스)' : ''}`);
    g.juice.pop(e.m, 0.2);
    // 얻는 순간: 동물 곁에서 생산물이 솟아 머리 위에 잠깐 → 가방 (모양이 없는 종류는 예전처럼 글자만)
    const mesh = g.fx.itemGet ? productMesh(r.product) : null;
    if (mesh) {
      const at = e.m.position;
      g.fx.itemGet(mesh, g.player, {
        tier: r.gold ? 2 : 1, emoji: P.emoji, scale: 2.2, delay: wait,
        from: new THREE.Vector3((at.x + g.player.position.x) / 2, 0.5, (at.z + g.player.position.z) / 2),
        onApex: () => { g.audio.play(r.gold ? 'win' : 'harvest'); g.juice?.haptic?.(12); },
      });
    } else {
      g.audio.play(r.gold ? 'win' : 'harvest');
      g.fx.pop(e.m.position.x, e.m.position.z, P.emoji, { to: 'bag' });
    }
    if (r.gold) { g.fx.pop(e.m.position.x + 0.4, e.m.position.z, ITEMS[r.gold].emoji, { to: 'bag', y: 1.6, burst: false }); g.fx.burst(e.m.position.x, 1, e.m.position.z, 0xffe27a, 18); }
    this._levelCheck();
  }
}
