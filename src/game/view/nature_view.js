import { enhanceMaterial } from '../surface.js';
import { ACTION_BEATS } from '../action_beats.js';
import { josa } from '../sim/josa.js';
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { heightAt, shoreR, shoreDist } from '../terrain.js';
import { LAYOUT } from '../world.js';
import { ITEMS, treeStage } from '../sim/items.js';
import { seasonOf, SEASON } from '../sim/season.js';
import { FishingSim, rollBug } from '../sim/fishing.js';
import { ReelFight, needsFight, BAIT_RARE } from '../sim/angling.js';
/** 물고기 모양 코드: 낚시를 시작할 때 받아 두고 낚으면 씀 (첫 화면 내려받기에서 뺌) */
let FM = null;
let fishLoading = null;
const loadFish = () => (fishLoading ||= import('../fishmesh.js').then((m) => (FM = m), (e) => { fishLoading = null; throw e; })); // 실패하면 다음에 다시
import { bugModel, FLAP } from './bug_models.js';
import { makeLabel } from '../label.js';
import { touchUI } from '../input.js';

const FRUIT_COLOR = { fruit_apple: 0xe0413a, fruit_peach: 0xf7a8a0, fruit_pear: 0xd9d26a, fruit_persimmon: 0xf08a24 };
/** 철 아닌 과일나무 모습: 봄 꽃송이(분홍·흰), 여름 풋열매(작은 초록), 그 밖엔 열매 없음 · 겨울 감나무는 잎을 줄이고 홍시를 드러냄 (하나는 까치밥) */
const BLOSSOM_COLOR = 0xf6c9d8, BLOSSOM_COLORS = [0xf49ab8, 0xfff2f6, 0xf6b9cc], UNRIPE_COLOR = 0x8fbf4a, HONGSI_COLOR = 0xe5541c;
/**
 * 열매 자리: 잎뭉치(타원체, 나무 모델 기준 가운데·반지름) 바깥 겉면 1.02배에 7곳 — 모델의 열매 소켓은 압축 때 빠져서 여기서 정함
 * 높이각을 번갈아(15°·40°) 어느 쪽 카메라에서도 반쯤 보이게
 */
const CANOPY_C = [0, 1.78, 0], CANOPY_R = [0.985, 0.72, 0.91], FRUIT_N = 7, FRUIT_OUT = 1.02;
/** 열매·꽃 크기 (제철 열매, 풋열매, 꽃송이 — 공 반지름 0.13 기준 배율) */
const FRUIT_SC = { ripe: 1.5, green: 0.8, blossom: 1.6 };
/** 겨울 감나무: 잎뭉치를 이만큼 줄여 홍시가 보이게, 홍시 수(마지막 하나는 까치밥) */
const WINTER_CANOPY = 0.6, HONGSI_N = 5;
/** 열매·꽃이 은은하게 빛나는 정도 (밤에도 색이 보이게) */
const FRUIT_GLOW = 0.15, BLOSSOM_GLOW = 0.12;
const _v = new THREE.Vector3(), _m4 = new THREE.Matrix4(), _q = new THREE.Quaternion(), _s = new THREE.Vector3(), _c = new THREE.Color();
/** '여름에 열려요' 의 계절 이름 */
const seasonsText = (fruit) => (ITEMS[fruit]?.seasons || []).map((k) => SEASON[k]?.name).filter(Boolean).join('·');

const PAUSED = { d: -1, label: '⏸️ 창을 닫으면 이어서 낚시해요', key: 'fish' };
const CATCH_WAIT = 0.6; // 채를 휘두르는 동안 곤충이 남아 있는 한도(초)

/**
 * 자연 요소
 * - 과일 나무: 하루 한 번 흔들면 열매가 떨어짐 (가끔 곤충·코인)
 * - 나비/잠자리(낮), 반딧불이(밤): 가까이 가서 잡기
 * - 연못 낚시: 찌, 물고기 그림자, 입질 타이밍
 */
/** 잡은 물고기를 들어 보이는 높이 (뿔 끝보다 위: 뿔에 꿰이지 않게) */
const CATCH_RISE = 0.98;

export class NatureView {
  constructor(game) {
    this.game = game;
    const scene = game.world.scene;
    this.t = 0;
    // ---- 과일 나무 ----
    // 열매는 나무 넷 모두 한 덩어리(인스턴스, 그리기 1번), 봄 꽃송이도 한 덩어리 — 색은 인스턴스 색
    this.trees = LAYOUT.orchard.map((o, i) => {
      const m = game.world.place('fruit_tree', o.x, o.z, i * 1.3, 1.1, { r: 0.5, dynamic: true });
      const canopy = m.getObjectByName('Canopy');
      return { ...o, i, m, canopy, canopyS: canopy?.scale.x ?? 1, fruits: [], shakenDay: 0, shake: 0, stage: null };
    });
    const nF = this.trees.length * FRUIT_N, low = game.quality?.level === 'low';
    const glowMat = (glow, key) => {
      const mt = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.45 });
      mt.onBeforeCompile = (sh) => { sh.fragmentShader = sh.fragmentShader.replace('#include <emissivemap_fragment>', `#include <emissivemap_fragment>\n\ttotalEmissiveRadiance += vColor.rgb * ${glow.toFixed(2)};`); };
      enhanceMaterial(mt, 'base'); // 나무와 함께 시야 구멍에 잘리게 (안 그러면 열매만 공중에 남음)
      const base = mt.customProgramCacheKey;
      mt.customProgramCacheKey = () => `${base()}-${key}`;
      return mt;
    };
    this.fruitIM = new THREE.InstancedMesh(new THREE.SphereGeometry(0.13, 12, 10), glowMat(FRUIT_GLOW, 'fruit-glow'), nF);
    // 꽃송이: 작은 공 다섯 (가운데 + 둘레 넷)
    const parts = [[0, 0.03, 0, 0.07], [0.07, 0, 0, 0.06], [-0.07, 0, 0, 0.06], [0, 0, 0.07, 0.06], [0, 0, -0.07, 0.06]].map(([x, y, z, r]) => new THREE.SphereGeometry(r, 7, 5).translate(x, y, z));
    this.blossomIM = new THREE.InstancedMesh(mergeGeometries(parts), glowMat(BLOSSOM_GLOW, 'blossom-glow'), nF);
    for (const q of parts) q.dispose();
    for (const im of [this.fruitIM, this.blossomIM]) {
      im.castShadow = !low; im.receiveShadow = false; im.count = nF; im.visible = false;
      for (let k = 0; k < nF; k++) im.setColorAt(k, _c.set(0xffffff));
      scene.add(im);
    }
    this._fruitDirty = true;
    // ---- 곤충 ----
    this.bugMat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.5 });
    this.bugs = [];
    const n = game.quality?.level === 'low' ? 5 : 8;
    for (let i = 0; i < n; i++) {
      const g = new THREE.Group();
      const mat = new THREE.MeshStandardMaterial({ vertexColors: true, side: THREE.DoubleSide, roughness: 0.6 });
      const shape = bugModel(null); // 종류가 정해지면 spawnBug 가 바꿔 끼움
      const l = new THREE.Mesh(shape.wing, mat), r = new THREE.Mesh(shape.wing, mat);
      l.scale.x = -1;
      const body = new THREE.Mesh(shape.body, this.bugMat);
      g.add(l, r, body);
      scene.add(g);
      const bug = { g, l, r, body, mat, home: null, phase: Math.random() * 6, respawn: 0 };
      this.spawnBug(bug);
      this.bugs.push(bug);
    }
    // 반딧불이 (밤)
    this.fireflyMat = new THREE.MeshBasicMaterial({ color: 0xd8ff6a, transparent: true, opacity: 0.9 });
    // ---- 낚시 ----
    this.fishing = null;
    this.fsim = new FishingSim();
    this.bobber = new THREE.Group();
    const bb = new THREE.Mesh(new THREE.SphereGeometry(0.12, 12, 10), new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.3 }));
    const bt = new THREE.Mesh(new THREE.SphereGeometry(0.121, 12, 10, 0, Math.PI * 2, 0, Math.PI / 2), new THREE.MeshStandardMaterial({ color: 0xe0413a, roughness: 0.3 }));
    this.bobber.add(bb, bt);
    this.bobber.visible = false;
    scene.add(this.bobber);
    this.fishShadow = new THREE.Mesh(new THREE.CircleGeometry(0.35, 16), new THREE.MeshBasicMaterial({ color: 0x1b2a33, transparent: true, opacity: 0.45, depthWrite: false }));
    this.fishShadow.rotation.x = -Math.PI / 2;
    this.fishShadow.scale.set(0.6, 1.4, 1);
    this.fishShadow.visible = false;
    scene.add(this.fishShadow);
    this.lineGeo = new THREE.BufferGeometry().setFromPoints([new THREE.Vector3(), new THREE.Vector3()]);
    this.line = new THREE.Line(this.lineGeo, new THREE.LineBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.7 }));
    this.line.visible = false;
    scene.add(this.line);
  }

  get night() { return this.game.world.daylight < 0.35; }
  /** 지금 계절 id */
  get season() { return seasonOf(this.game.world.day ?? 1).id; }

  /** 계절이 바뀌면 나무 모습을 바꿈: 열매 자리·색·크기, 겨울 감나무는 잎뭉치를 줄임 */
  _treeLook(tr, season) {
    const stage = treeStage(tr.fruit, season), kkachi = stage === 'ripe' && season === 'winter';
    if (tr.stage === stage && tr.kkachi === kkachi) return;
    tr.stage = stage; tr.kkachi = kkachi;
    const k = kkachi ? WINTER_CANOPY : 1;
    if (tr.canopy) { tr.canopy.scale.setScalar(tr.canopyS * k); tr.canopy.updateMatrix?.(); }
    tr.m.updateMatrixWorld(true);
    const col = stage === 'ripe' ? (kkachi ? HONGSI_COLOR : FRUIT_COLOR[tr.fruit]) : UNRIPE_COLOR;
    const nShow = kkachi ? HONGSI_N : FRUIT_N;
    tr.fruits = [];
    for (let j = 0; j < FRUIT_N; j++) {
      const a = (j / FRUIT_N) * Math.PI * 2 + tr.i * 0.7, el = (j % 2 ? 40 : 15) * Math.PI / 180;
      const lp = new THREE.Vector3(
        CANOPY_C[0] + CANOPY_R[0] * Math.cos(el) * Math.cos(a) * FRUIT_OUT * k,
        CANOPY_C[1] + CANOPY_R[1] * Math.sin(el) * FRUIT_OUT * k,
        CANOPY_C[2] + CANOPY_R[2] * Math.cos(el) * Math.sin(a) * FRUIT_OUT * k);
      const wp = lp.applyMatrix4(tr.m.matrixWorld);
      tr.fruits.push({ idx: tr.i * FRUIT_N + j, home: wp, y: wp.y, v: 0, falling: false, on: j < nShow, shown: false });
      const blossom = stage === 'blossom';
      (blossom ? this.blossomIM : this.fruitIM).setColorAt(tr.i * FRUIT_N + j, _c.set(blossom ? BLOSSOM_COLORS[j % 3] : col));
    }
    this.fruitIM.instanceColor.needsUpdate = true; this.blossomIM.instanceColor.needsUpdate = true;
    this._fruitDirty = true;
  }

  /** 열매·꽃 인스턴스 자리 다시 씀 (바뀐 때만): 숨김은 크기 0 */
  _writeFruits() {
    const day = this.game.world.day;
    let anyF = false, anyB = false;
    for (const tr of this.trees) {
      const fresh = tr.shakenDay !== day, blossom = tr.stage === 'blossom';
      const sc = (FRUIT_SC[tr.stage] ?? 1) * tr.m.scale.x;
      for (const f of tr.fruits) {
        // 제철이면 흔들기 전까지 (겨울 감나무는 흔든 뒤에도 까치밥 하나), 꽃·풋열매는 늘, 빈 가지는 없음
        const vis = f.on && (f.falling || (tr.stage === 'ripe' ? fresh || (tr.kkachi && f === tr.fruits[HONGSI_N - 1]) : tr.stage !== 'bare'));
        const showF = vis && !blossom, showB = vis && blossom;
        anyF ||= showF; anyB ||= showB;
        _s.setScalar(showF ? sc : 0);
        this.fruitIM.setMatrixAt(f.idx, _m4.compose(_v.set(f.home.x, f.y, f.home.z), _q, _s));
        _s.setScalar(showB ? sc : 0);
        this.blossomIM.setMatrixAt(f.idx, _m4.compose(_v.set(f.home.x, f.home.y, f.home.z), _q, _s));
      }
    }
    for (const im of [this.fruitIM, this.blossomIM]) { im.instanceMatrix.needsUpdate = true; im.computeBoundingSphere(); }
    this.fruitIM.visible = anyF; this.blossomIM.visible = anyB;
  }

  spawnBug(b) {
    const night = this.night;
    b.kind = rollBug(Math.random, { night, raining: ['rain', 'storm'].includes(this.game.world.weatherKind), season: this.season });
    b.night = night;
    if (!b.kind) { b.g.visible = false; b.respawn = 20; return; } // 이 계절·시간엔 나올 곤충이 없음
    // 꽃·풀밭 위 아무 곳 (길·논·연못 제외)
    for (let k = 0; k < 30; k++) {
      const x = (Math.random() - 0.5) * 60, z = (Math.random() - 0.5) * 50;
      if (this.game.world.isBare(x, z) || this.game.world.isBlocked(x, z, 1) || Math.hypot(x, z - 9) < 6) continue;
      b.home = new THREE.Vector3(x, 0, z);
      break;
    }
    b.home = b.home || new THREE.Vector3(-6, 0, 4);
    const glow = b.kind === 'bug_firefly';
    const m = bugModel(b.kind);
    b.shape = m.shape;
    b.body.geometry = m.body;
    b.l.visible = b.r.visible = !!m.wing;
    if (m.wing) b.l.geometry = b.r.geometry = m.wing;
    b.g.scale.setScalar(m.scale);
    b.mat.emissive.setHex(glow ? 0xd8ff6a : 0x000000);
    b.mat.emissiveIntensity = glow ? 3 : 0;
    b.g.visible = true;
    b.respawn = 0;
  }

  update(dt, playerPos) {
    this.t += dt;
    const day = this.game.world.day;
    let best = null;
    const consider = (d, p) => { if (d >= 0 && (!best || d < best.d)) best = { ...p, d }; };
    // ---- 과일 나무 ----
    const season = this.season;
    for (const tr of this.trees) {
      this._treeLook(tr, season);
      const fresh = tr.shakenDay !== day, ripe = fresh && tr.stage === 'ripe';
      if (tr.seenDay !== day) { tr.seenDay = day; this._fruitDirty = true; } // 날이 바뀌면 다시 열림
      if (tr.shake > 0) {
        tr.shake -= dt;
        if (tr.canopy) tr.canopy.rotation.z = Math.sin(this.t * 40) * 0.06 * tr.shake;
      }
      for (const f of tr.fruits) {
        if (!f.falling) continue;
        if (f.wait > 0) { f.wait -= dt; continue; }
        f.v -= 9.8 * dt;
        f.y += f.v * dt;
        if (f.y < f.floor) { f.y = f.home.y; f.falling = false; }
        this._fruitDirty = true;
      }
      const d = Math.hypot(tr.x - playerPos.x, tr.z - playerPos.z);
      const nm = tr.kkachi ? '홍시' : ITEMS[tr.fruit].name;
      if (d < 2.6) consider(d, ripe ? { label: `나무 흔들기 (${ITEMS[tr.fruit].emoji} ${nm})`, key: 'shake', onInteract: () => this.shakeTree(tr) }
        : fresh ? { label: `${tr.stage === 'blossom' ? '🌸 ' : ''}${ITEMS[tr.fruit].name} 나무 · ${seasonsText(tr.fruit)}에 열려요`, key: 'shake', onInteract: () => this.shakeTree(tr) }
          : { label: `${ITEMS[tr.fruit].name} 나무 · 내일 다시${tr.stage === 'ripe' ? ' 열려요' : ' 흔들 수 있어요'}`, key: 'tree' });
    }
    if (this._fruitDirty) { this._fruitDirty = false; this._writeFruits(); }
    // ---- 곤충 ----
    const night = this.night;
    for (const b of this.bugs) {
      if (!b.g.visible) { b.respawn -= dt; if (b.respawn <= 0) this.spawnBug(b); continue; }
      if (b.caught > 0) { b.caught -= dt; if (b.caught <= 0) b.g.visible = false; continue; }
      if (b.night !== night && // 밤낮이 바뀐 뒤에만 (밤에도 나오는 장수풍뎅이가 다가가는 사이 사라지지 않게)
        Math.random() < dt * 0.2) { this.spawnBug(b); continue; }
      b.phase += dt;
      const fly = !!bugModel(b.kind).wing && !ITEMS[b.kind]?.ground; // 날개 있는 모양만 떠다님
      const r = fly ? 1.6 : 0.3;
      const bx = b.home.x + Math.sin(b.phase * 0.7) * r + Math.sin(b.phase * 1.9) * 0.4, bz = b.home.z + Math.cos(b.phase * 0.5) * r;
      b.g.position.set(bx, heightAt(bx, bz) + (fly ? 0.7 + Math.sin(b.phase * 2.3) * 0.35 : 0.04), bz);
      // 가는 쪽을 봄 (위 자리 식을 미분한 방향)
      b.g.rotation.y = Math.atan2(Math.cos(b.phase * 0.7) * 0.7 * r + Math.cos(b.phase * 1.9) * 0.76, -Math.sin(b.phase * 0.5) * 0.5 * r);
      const [sp, wide, rest] = FLAP[b.shape], flap = rest + Math.sin(b.phase * sp) * wide;
      b.r.rotation.z = flap; b.l.rotation.z = -flap;
      const d = Math.hypot(b.g.position.x - playerPos.x, b.g.position.z - playerPos.z);
      if (d < 1.9) consider(d, { label: `곤충 잡기 (${ITEMS[b.kind].emoji} ${ITEMS[b.kind].name})`, key: 'bug', onInteract: () => this.catchBug(b) });
    }
    // ---- 낚시 ----
    this._animateCatch(dt);
    if (this.fishing) return this.updateFishing(dt);
    const g = this.game;
    if (!g.player.swimming) {
      const sd = shoreDist(LAYOUT.pond, playerPos.x, playerPos.z); // 물가 굴곡을 따라 (물 안 +)
      if (sd > -2.2 && sd < 0.6) consider(Math.max(0.1, -sd), { label: '🎣 낚시하기', key: 'fish', onInteract: () => this.startFishing(playerPos) });
      const lk = g.lake?.castFrom(playerPos, this._waterFacing());
      if (lk) {
        const bait = g.angling.useBait ? g.economy.count('bait') : 0;
        consider(lk.pier ? 0.05 : 0.15, { label: `🎣 낚시터에서 낚시하기${bait ? ` · 🪱떡밥 ${bait}` : ''}`, key: 'fish', onInteract: () => this.startFishing(playerPos, lk) });
      }
    }
    return best;
  }

  shakeTree(tr) {
    const g = this.game;
    tr.shakenDay = g.world.day;
    g.player.unico.facing = Math.atan2(tr.x - g.player.position.x, tr.z - g.player.position.z);
    // 줄기를 미는 순간마다 나무가 휘청 (소리는 처음 한 번)
    g.player.unico.playAction('push', 0.95, (n) => { tr.shake = 0.8; if (n === 0) g.audio.play('rustle'); });
    if (tr.stage && tr.stage !== 'ripe') return this._shakeBare(tr);
    tr.fruits.forEach((f, i) => {
      if (i > 2 || !f.on) return; // 3개만 떨어짐 (겨울 감나무 까치밥은 남김)
      f.falling = true;
      f.v = 0;
      f.wait = ACTION_BEATS.push.first + i * 0.13; // 밀린 뒤 하나씩 톡톡
      f.y = f.home.y;
      f.floor = heightAt(f.home.x, f.home.z) + 0.1;
    });
    this._fruitDirty = true;
    g.economy.addItem(tr.fruit, 3);
    const rec = g.collection.add(tr.fruit, { day: g.world.day });
    g.onEvent('shake', 1, tr.fruit);
    let extra = tr.kkachi ? ' 하나는 까치밥으로 남겨 뒀어요 🐦' : '';
    const r = Math.random();
    if (r < 0.15) extra += this._dropBug();
    else if (r < 0.25) { g.economy.earn(100); g.ui.flyToCoin?.(100, new THREE.Vector3(tr.x ?? g.player.position.x, 2, tr.z ?? g.player.position.z)); extra = ' 💰 나무에서 100코인 주머니가 떨어졌어요!'; }
    g.ui.toast(`${ITEMS[tr.fruit].emoji} ${tr.kkachi ? '홍시' : ITEMS[tr.fruit].name} ×3${rec.isNew ? ' (도감 등록!)' : ''}.${extra}`);
    g.afterCollect?.();
  }

  /** 나무에서 곤충이 떨어짐 (풍뎅이·무당벌레) → 알림 뒷말 */
  _dropBug() {
    const g = this.game, bug = Math.random() < 0.5 ? 'bug_beetle' : 'bug_ladybug';
    g.economy.addItem(bug, 1); g.collection.add(bug, { day: g.world.day }); g.onEvent('bug', 1, bug);
    return ` 앗, ${ITEMS[bug].emoji} ${ITEMS[bug].name}도 떨어졌어요!`;
  }

  /** 철 아닌 나무 흔들기: 흔들림·소리·흔들기 퀘스트는 그대로, 열매 대신 꽃잎·나뭇잎 (가끔 곤충) */
  _shakeBare(tr) {
    const g = this.game, it = ITEMS[tr.fruit];
    g.onEvent('shake', 1, null);
    const leaf = tr.stage === 'blossom' ? '🌸 꽃잎이 흩날려요' : tr.stage === 'green' ? '🍃 풋열매가 아직 단단해요' : '🍂 나뭇잎만 우수수';
    g.fx?.burst?.(tr.x, 2.4, tr.z, tr.stage === 'blossom' ? BLOSSOM_COLOR : 0x9cbf5a, 8);
    const extra = Math.random() < 0.15 ? this._dropBug() : '';
    g.ui.toast(`${leaf}… ${it.emoji} ${it.name}${josa(it.name, '은/는')} ${seasonsText(tr.fruit)}에 열려요.${extra}`);
    if (extra) g.afterCollect?.();
  }

  catchBug(b) {
    const g = this.game;
    b.respawn = 15 + Math.random() * 15;
    b.caught = CATCH_WAIT; // 채가 닿을 때까지 그 자리에 (신호가 안 와도 이 뒤엔 사라짐)
    const at = b.g.position;
    g.economy.addItem(b.kind, 1);
    const rec = g.collection.add(b.kind, { day: g.world.day });
    g.onEvent('bug', 1, b.kind);
    g.audio.play('swish'); // 잠자리채 휙, 잡은 뽁은 채가 닿는 순간
    g.player.unico.facing = Math.atan2(b.g.position.x - g.player.position.x, b.g.position.z - g.player.position.z);
    g.player.unico.playAction('net', 0.8, () => {
      b.caught = 0; b.g.visible = false;
      g.audio.play('pop'); g.fx.pop(at.x, at.z, ITEMS[b.kind].emoji, { to: 'bag' });
    });
    g.ui.toast(`${ITEMS[b.kind].emoji} ${ITEMS[b.kind].name}${josa(ITEMS[b.kind].name, '을/를')} 잡았다!${rec.isNew ? ' 📖 도감 등록!' : ''}`);
    g.afterCollect?.();
  }

  // ---- 낚시 (연못·낚시터 공통) ----
  /** 던질 방향: 물고기를 자랑하느라 카메라를 보는 동안에는 그 전에 보던 물 쪽 */
  _waterFacing() {
    const c = this.catchShow, f = this.game.player.unico.facing;
    return c && f === c.face ? c.back : f;
  }

  /** @param lake 낚시터면 LakeView.castFrom 결과 { dir, spot } */
  startFishing(pos, lake = null) {
    loadFish().catch(() => {}); // 낚을 때 바로 들어 보이게 미리 받음
    const g = this.game, u = g.player.unico, A = g.angling;
    let dir, spot;
    if (lake) { dir = lake.dir.clone(); spot = lake.spot.clone(); }
    else {
      const P = LAYOUT.pond;
      dir = new THREE.Vector3(P.x - pos.x, 0, P.z - pos.z).normalize();
      const dist = Math.hypot(P.x - pos.x, P.z - pos.z), out = -shoreDist(P, pos.x, pos.z); // 물가까지 (뭍 +)
      const cast = Math.min(dist - 0.6, 2.8);
      // 물가 굴곡 안쪽으로 (가운데를 넘지 않게)
      const go = Math.min(dist - 0.3, out + 0.9 + cast * 0.5);
      spot = new THREE.Vector3(pos.x + dir.x * go, 0.05, pos.z + dir.z * go);
    }
    u.facing = Math.atan2(dir.x, dir.z);
    g.player.frozen = true;
    this.spot = spot;
    let bait = false;
    if (lake && A.useBait && g.economy.useItem('bait', 1)) bait = true;
    const rod = A.rodInfo;
    const req = lake ? A.today(g.world.day) : null; // 낚시꾼의 오늘 의뢰: 아직 못 잡았으면 그 물고기가 더 잘 나옴
    const W = g.world, cold = W.weatherKind === 'snow' || (W.weatherCur?.temperature ?? 20) < 8;
    this.fsim.cast({ night: this.night, raining: ['rain', 'storm'].includes(W.weatherKind), lake: !!lake, cold, rare: lake ? rod.rare * (bait ? BAIT_RARE : 1) : 1, bait, season: this.season, want: req && !req.done ? req.fish : null });
    this.fishing = { phase: 'cast', t: 0, dir, lake: !!lake, bait, rod };
    // 낚싯대 들고 던지기 동작 → 찌가 포물선으로 날아가 착수
    u.holding = 'rod';
    u.prop('rod')?.userData.rod.material.color.setHex(rod.color);
    u.playAction('cast', 0.6);
    this.bobber.visible = this.line.visible = true;
    this.fishShadow.visible = true;
    const a = Math.random() * 6.28;
    this.fishShadow.position.set(spot.x + Math.cos(a) * 2, 0.04, spot.z + Math.sin(a) * 2);
    g.audio.play('swish', 0.6); // 낚싯대 휘두르기
    g.ui.toast(bait ? `🪱 떡밥을 달았어요 (남은 ${g.economy.count('bait')}) · 찌가 쑥 들어가면 E/탭으로 당기기!` : '🎣 찌가 쑥 들어갈 때 E 또는 화면을 눌러 당기세요! (톡톡 건드리는 건 가짜 입질)');
  }

  /** 찌·물고기 물결: 수면 파문 (크면 물방울도) */
  splash(scale = 1, at = this.spot) {
    const W = this.game.waterfx;
    if (!W) return;
    W.ripple(at.x, at.z, Math.min(1.5, scale * 0.55));
    if (scale >= 1.5) W.spray(at.x, 0.05, at.z, Math.round(scale * 7), { up: 1.6 + scale * 0.4, spread: 0.5, size: 0.05 });
  }

  /** 낚싯대 끝 (손에 든 도구) */
  _tip() {
    const g = this.game, out = (this._tipV ||= new THREE.Vector3());
    return g.player.unico.rodTip(out) || out.copy(g.player.position).add(new THREE.Vector3(0, 1.6, 0)).addScaledVector(this.fishing.dir, 1.2);
  }

  /** 힘겨루기 화면 (줄 길이·텐션 게이지 + 누르고 있는 버튼) */
  _reelHud(show) {
    if (!this.hud) {
      const el = document.createElement('div');
      el.className = 'reel-hud hidden';
      el.innerHTML = `<div class="rh-title">🎣 <span class="nm">힘겨루기!</span></div>
        <div class="rh-row"><span>남은 줄</span><div class="rh-bar line"><i class="fish">🐟</i><i class="me">🦄</i></div></div>
        <div class="rh-row"><span>텐션</span><div class="rh-bar ten"><em></em><b></b></div></div>
        <div class="rh-tip">꾹 누르면 감기 · <b>빨간 구간</b>이거나 물고기가 <b>몸부림</b>치면 손을 떼세요!</div>
        <button class="rh-hold">🎣 꾹 눌러 감기</button>`;
      document.getElementById('ui').append(el);
      const btn = el.querySelector('.rh-hold');
      const on = (e) => { this.holdBtn = true; e.preventDefault(); }, off = () => { this.holdBtn = false; };
      btn.addEventListener('pointerdown', on);
      btn.addEventListener('touchstart', (e) => e.preventDefault(), { passive: false }); // iOS 길게 누르기가 감기를 끊지 않게
      for (const ev of ['pointerup', 'pointerleave', 'pointercancel']) btn.addEventListener(ev, off);
      this.hud = { el, fish: el.querySelector('.fish'), ten: el.querySelector('.ten b'), tip: el.querySelector('.rh-tip'), name: el.querySelector('.nm') };
    }
    this.hud.el.classList.toggle('hidden', !show);
    if (!show) this.holdBtn = false;
  }

  updateFishing(dt) {
    const g = this.game, f = this.fishing, u = g.player.unico, input = g.input;
    if (g.ui.panel) { g.audio.reel?.(0); return PAUSED; } // 창을 연 동안은 멈춤 (입력이 꺼져 있어 입질·힘겨루기를 놓치지 않게)
    f.t += dt;
    const tip = this._tip();
    // 던지기: 손을 앞으로 휘두르는 순간(0.42초)부터 찌가 포물선으로 날아감
    if (f.phase === 'cast') {
      const k = Math.min(1, Math.max(0, (f.t - 0.42) / 0.5));
      this.bobber.position.lerpVectors(tip, this.spot, k);
      this.bobber.position.y = k <= 0 ? tip.y : THREE.MathUtils.lerp(tip.y, 0.06, k) + Math.sin(k * Math.PI) * 1.1;
      if (k >= 1) { f.phase = 'wait'; this.splash(1.5); g.audio.play('stroke', 0.4); u.playAction('fishwait', 0); }
    }
    if (f.phase === 'fight') return this._updateFight(dt, tip);
    // 물고기 그림자가 찌 쪽으로 다가옴
    const sh = this.fishShadow.position;
    const to = (this._to ||= new THREE.Vector3()).set(this.spot.x - sh.x, 0, this.spot.z - sh.z);
    if (to.length() > 0.25) { sh.addScaledVector(to.normalize(), dt * 0.6); this.fishShadow.rotation.z = Math.atan2(to.x, to.z); }
    const ev = f.phase === 'wait' ? this.fsim.tick(dt) : null;
    const base = 0.06 + Math.sin(f.t * 3) * 0.01;
    if (ev === 'nibble') { this.bobber.userData.dip = 0.25; g.audio.play('click', 0.3); this.splash(0.6); }
    if (ev === 'bite') {
      this.bobber.userData.dip = 1; this.splash(1.6); g.audio.play('bite'); g.juice?.haptic?.([10, 40, 20]);
      this.alert = makeLabel('❗', { bg: 'rgba(0,0,0,0)', size: 72, scale: 0.01 });
      this.alert.position.copy(this.spot).add(new THREE.Vector3(0, 0.9, 0));
      g.world.scene.add(this.alert);
    }
    this.bobber.userData.dip = Math.max(0, (this.bobber.userData.dip || 0) - dt * (this.fsim.state === 'bite' ? 0.6 : 3));
    if (f.phase === 'wait') this.bobber.position.y = base - this.bobber.userData.dip * 0.12;
    // 입질에 낚싯대 끝이 휘청
    const rp = u.props.rod;
    if (rp) rp.rotation.x = this.fsim.state === 'bite' ? 0.35 + Math.sin(f.t * 30) * 0.05 : (this.bobber.userData.dip || 0) * 0.15;
    this.lineGeo.setFromPoints([tip, this.bobber.position]);
    if (ev === 'escaped') return this.endFishing({ ok: false });
    const reel = g.input.justPressed('KeyE') || g.input.justPressed('Space') || g.input.interactTap;
    if (reel && f.phase === 'wait' && f.t > 0.4) {
      const r = this.fsim.reel();
      if (r.ok && f.lake && needsFight(r.fish, r.size)) return this._startFight(r);
      return this.endFishing(r);
    }
    void input;
    return { d: -1, label: f.phase === 'cast' ? '🎣 휙~' : this.fsim.state === 'bite' ? '❗ 지금 당기기! (E / 탭)' : '🎣 기다리는 중… (찌가 쑥 들어가면 당기기)', key: 'fishing', onInteract: () => {} };
  }

  /** 큰 물고기: 힘겨루기 시작 */
  _startFight(r) {
    const g = this.game, f = this.fishing, u = g.player.unico;
    if (this.alert) { g.world.scene.remove(this.alert); this.alert.userData.dispose(); this.alert = null; }
    f.phase = 'fight';
    f.result = r;
    f.fightT = 0;
    this.fight = new ReelFight(r.fish, r.size, f.rod);
    u.playAction('reel', 0);
    this._reelHud(true);
    const it = ITEMS[r.fish];
    this.hud.name.textContent = it.rarity >= 4 ? '엄청난 녀석이다!!' : it.rarity >= 3 ? '묵직한 녀석이다!' : '힘겨루기!';
    this.splash(2);
    g.audio.play('bite');
    g.juice.shake(0.2);
    if ((g.angling?.fights | 0) < 3) g.ui.toast('🎣 큰 녀석이 물었다! 꾹 눌러 감고, 빨개지거나 몸부림치면 잠깐 놓아 주세요');
    return { d: -1, label: '🎣 힘겨루기!', key: 'fishing', onInteract: () => {} };
  }

  _updateFight(dt, tip) {
    const g = this.game, f = this.fishing, u = g.player.unico, F = this.fight, input = g.input;
    const reeling = !!(input.isDown('KeyE') || input.isDown('Space') || this.holdBtn || input.looking || input.joy.active);
    const ev = F.tick(dt, reeling);
    g.audio.reel?.(reeling ? 0.7 + F.tension * 0.9 : 0); // 릴 째깍째깍: 감는 동안, 팽팽할수록 빠르게
    f.fightT += dt;
    u.reelTension = reeling ? F.tension : F.tension * 0.4;
    // 물고기: 줄 길이만큼 떨어진 곳에서 좌우로 몸부림
    const side = (this._side ||= new THREE.Vector3()).set(f.dir.z, 0, -f.dir.x);
    const pp = g.player.position, dist = 1.6 + F.line * 7.5;
    const sway = Math.sin(f.fightT * (F.surging ? 7 : 2.3)) * (F.surging ? 1.4 : 0.8);
    const fx = pp.x + f.dir.x * dist + side.x * sway, fz = pp.z + f.dir.z * dist + side.z * sway;
    // 물 밖(물가·부두)으로 그려지지 않게 호수 안으로 당김
    const lake = f.lake ? LAYOUT.lake : LAYOUT.pond;
    const dl = Math.hypot(fx - lake.x, fz - lake.z), lim = shoreR(lake, Math.atan2(fz - lake.z, fx - lake.x)) - 0.5;
    const k = dl > lim ? lim / dl : 1;
    this.bobber.position.set(lake.x + (fx - lake.x) * k, 0.02 + (F.surging ? Math.abs(Math.sin(f.fightT * 14)) * 0.08 : 0), lake.z + (fz - lake.z) * k);
    this.fishShadow.position.set(this.bobber.position.x, 0.04, this.bobber.position.z);
    this.fishShadow.rotation.z = Math.atan2(f.dir.x, f.dir.z) + sway * 0.4;
    this.fishShadow.scale.set(0.8, 1.9, 1);
    if (F.surging && Math.random() < dt * 14) { g.waterfx.spray(this.bobber.position.x, 0.05, this.bobber.position.z, 4, { up: 2.0, spread: 0.6, size: 0.05 }); g.waterfx.ripple(this.bobber.position.x, this.bobber.position.z, 0.5); }
    if (ev === 'surge') { g.waterfx.splash(this.bobber.position.x, this.bobber.position.z, 0.8); g.audio.play('splash', 0.5); g.juice.shake(0.12); }
    // 낚싯대 휨·줄 색 (텐션)
    const rp = u.props.rod;
    if (rp) rp.rotation.x = 0.15 + F.tension * 0.5 + Math.sin(f.fightT * 25) * 0.03 * F.tension;
    this.line.material.color.setRGB(1, 1 - F.tension * 0.7, 1 - F.tension * 0.8);
    this.lineGeo.setFromPoints([tip, this.bobber.position]);
    // 화면 게이지
    const H = this.hud;
    H.fish.style.left = `${Math.round(F.line * 92)}%`;
    H.ten.style.width = `${Math.round(F.tension * 100)}%`;
    H.ten.className = F.tension > 0.75 ? 'hot' : F.tension > 0.55 ? 'warm' : '';
    H.el.classList.toggle('surge', F.surging);
    H.el.classList.toggle('reeling', reeling);
    if (ev === 'landed') return this.endFishing({ ok: true, fish: f.result.fish, size: f.result.size, fought: true });
    if (ev === 'snapped') return this.endFishing({ ok: false, snapped: true });
    if (ev === 'escaped') return this.endFishing({ ok: false, ran: true });
    return { d: -1, label: F.surging ? '🌊 몸부림친다! 손을 떼요!' : reeling ? '🎣 감는 중…' : touchUI() ? '🎣 화면 꾹 눌러 감기' : '🎣 꾹 눌러 감기 (E · 스페이스 · 화면 꾹)', key: 'fishing', onInteract: () => {} };
  }

  /** 낚은 물고기를 머리 위로 들어 보이기 (1.8초) */
  _showCatch(fish, size) {
    const g = this.game;
    if (!FM) { // 아직 못 받았으면 받고 나서 — 1.5초 넘게 걸리면 이미 지나간 일이라 들어 보이지 않음 (늦게 불쑥 뜨지 않게)
      const at = performance.now();
      loadFish().then(() => { if (performance.now() - at < 1500) this._showCatch(fish, size); }, () => {});
      return;
    }
    if (this.catchShow) { g.world.scene.remove(this.catchShow.m); this.catchShow.m.userData.dispose(); }
    const m = FM.makeFish(fish, FM.showLength(fish, size));
    g.world.scene.add(m);
    // 카메라 쪽으로 돌아서서 자랑 (뒷모습만 보이지 않게). 끝나면 보던 물 쪽으로 — 그 사이 움직였으면 그대로 둠
    const u = g.player.unico, back = this._catchBack ?? u.facing, face = g.followCam?.yaw;
    this.catchShow = { m, t: 0, back, face };
    if (Number.isFinite(face)) { this._catchBack = back; u.facing = face; }
    // 이름표·화살표가 물고기를 가리지 않게 잠깐 숨김
    const P = g.player;
    if (P.unico.label) P.unico.label.visible = false;
    P.arrow.visible = false;
  }

  _animateCatch(dt) {
    const c = this.catchShow;
    if (!c) return;
    c.t += dt;
    const p = this.game.player.position, u = this.game.player.unico;
    const rise = Math.min(1, c.t / 0.25);
    c.m.position.set(p.x, p.y + 1.55 + rise * CATCH_RISE + Math.sin(c.t * 6) * 0.03, p.z);
    c.m.rotation.set(0, u.yaw, Math.sin(c.t * 9) * 0.25 * Math.max(0, 1 - c.t / 1.6));
    c.m.userData.tail.rotation.y = Math.sin(c.t * 22) * 0.6 * Math.max(0.2, 1 - c.t);
    if (c.t > 1.9) {
      if (u.facing === c.face && !this.fishing) u.facing = c.back;
      this._catchBack = null;
      this.game.world.scene.remove(c.m); c.m.userData.dispose(); this.catchShow = null;
      this.game.fx.burst(p.x, p.y + 2.2, p.z, 0xfff3a0, 8);
      if (u.label) u.label.visible = true;
      this.game.player.arrow.visible = true;
    }
  }

  endFishing(r) {
    const g = this.game, f = this.fishing, u = g.player.unico;
    this.fishing = null;
    g.input?.consume?.();
    g.audio.reelStop?.();
    this.bobber.visible = this.line.visible = this.fishShadow.visible = false;
    this.fishShadow.scale.set(0.6, 1.4, 1);
    this.line.material.color.set(0xffffff);
    this._reelHud(false);
    if (this.alert) { g.world.scene.remove(this.alert); this.alert.userData.dispose(); this.alert = null; }
    g.player.frozen = false;
    this.fsim.reset();
    this.fight = null;
    u.holding = null; u.reelTension = 0;
    if (u.props.rod) u.props.rod.rotation.x = 0;
    u.clearAction();
    if (!r.ok) {
      if (r.snapped) { g.audio.play('bump'); g.juice.shake(0.2); g.juice?.haptic?.([20, 30, 15]); g.ui.toast('💥 툭! 줄이 끊어졌어요… 빨갛게 팽팽할 땐 손을 놓아 주세요'); }
      else if (r.ran) g.ui.toast('🌊 줄이 다 풀려 물고기가 도망갔어요. 텐션이 낮을 때는 계속 감아 주세요!');
      else g.ui.toast(r.early ? '💨 너무 빨랐어요! 물고기가 도망갔어요' : '💨 놓쳤어요… 찌가 쑥 들어갈 때 당기세요');
      u.playAction('think', 1);
      return null;
    }
    const it = ITEMS[r.fish];
    g.economy.addItem(r.fish, 1);
    const rec = g.collection.add(r.fish, { size: r.size, day: g.world.day });
    g.onEvent('fish', 1, r.fish);
    g.audio.play(r.fought ? 'levelup' : 'win');
    g.juice?.haptic?.(r.fought ? [15, 30, 25] : 15);
    u.playAction('lift', 1.8);
    this._showCatch(r.fish, r.size);
    g.juice.pop(g.player.group, 0.2);
    if (this.spot) g.waterfx.splash(this.spot.x, this.spot.z, 0.7); // 물고기를 끌어 올린 자리
    let extra = '';
    if (f?.lake) {
      g.onEvent('lakefish', 1, r.fish);
      if (r.fought) g.onEvent('fightwin', 1, r.fish);
      const out = g.angling.record(r.fish, r.size, g.world.day, { fought: r.fought });
      if (out.request) extra += ' 📋 오늘의 의뢰 달성! 낚시꾼에게 보고하세요';
      else if (out.biggest) extra += ' 🏅 낚시터 최고 기록!';
    }
    g.ui.toast(`🎣 ${it.name}${josa(it.name, '을/를')} 낚았다! (${r.size}cm)${rec.isNew ? ' 📖 새 도감!' : rec.isRecord ? ' 🏆 신기록!' : ''}${extra}`);
    g.afterCollect?.();
    return null;
  }

  toJSON() { return { trees: this.trees.map((t) => t.shakenDay) }; }
  load(d) { d?.trees?.forEach((v, i) => { if (this.trees[i]) this.trees[i].shakenDay = v; }); }
}
