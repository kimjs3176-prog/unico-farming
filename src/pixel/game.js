import { withJosa as josaW } from '../game/sim/josa.js';
import { seasonOf, growthMult, priceMult, isInSeason } from '../game/sim/season.js';
import { FarmSim } from '../game/sim/farm.js';
import { Economy } from '../game/sim/economy.js';
import { RanchSim } from '../game/sim/ranch.js';
import { Villagers, VILLAGERS as SIM_VILLAGERS } from '../game/sim/villagers.js';
import { VILLAGER_NAMES, VILLAGER_SPECIES, SPECIES } from '../game/species.js';
/** 3D 판과 같은 주민 이름 (장터 여우·연구원 너구리 …) — 규칙(sim)의 이름표는 그대로 둠 */
const VILLAGERS = Object.fromEntries(Object.entries(SIM_VILLAGERS).map(([k, v]) => [k, { ...v, name: VILLAGER_NAMES[k] || v.name, species: VILLAGER_SPECIES[k] }]));
import { Quests, QUESTS } from '../game/sim/quests.js';
import { PetSim, TRICKS } from '../game/sim/pet.js';
import { FishingSim } from '../game/sim/fishing.js';
import { Collection } from '../game/sim/collection.js';
import { RiceSim, RICE_STAGES, thresh } from '../game/sim/rice.js';
import { CROPS, PRODUCTS, FEED_PRICE, ANIMALS } from '../game/sim/crops.js';
import { ITEMS, treeStage } from '../game/sim/items.js';
const SEASON_NAME = { spring: '봄', summer: '여름', autumn: '가을', winter: '겨울' };
import { MW, MH, G, PLOTS, RANCH, SPAWN, NPCS, ANIMAL_START, PADDIES, FIELD, TRACTOR_HOME, HOME, OUT, paddyAt, buildMap } from './map.js';
import { BOOK_CATS } from '../game/sim/collection.js';
import { itemsOf, CATEGORY_NAMES } from '../game/sim/items.js';
import { nightness } from './render.js';
import { initRegions, regionSave, regionLoad, RegionMethods } from './regions.js';
import { initCraft, craftSave, craftLoad, CraftMethods } from './craft.js';
import { initPests, PestMethods } from './pests.js';
import { Battle } from './battle.js';
import { initBugs, BugMethods } from './bugs.js';
import { ActionMethods } from './actions.js';
import { initRides, rideSave, rideLoad, RideMethods } from './rides.js';
import { initFestival, FestivalMethods } from './festival.js';
import { initProgress, progressSave, progressLoad, ProgressMethods } from './progress.js';
import { initEncounter, encounterSave, encounterLoad, EncounterMethods } from './encounter.js';
import { REPEL_PRICE } from './encounter_sim.js';
import { BikeMethods } from './bike.js';
import { initDecor, decorSave, decorLoad, DecorMethods } from './decor.js';

const T = 32;
export const DAY_LENGTH = 360; // 3D 버전과 같은 하루 6분
const SAVE_KEY = 'unico-pixel-save-v1';
const DIRS = { up: [0, -1], down: [0, 1], left: [-1, 0], right: [1, 0] };
const dirOf = (dx, dy) => (dx > 0 ? 'right' : dx < 0 ? 'left' : dy < 0 ? 'up' : 'down');
const nameOf = (k) => (CROPS[k] || PRODUCTS[k] || ITEMS[k])?.name || k;
const iconOf = (k) => (k.startsWith('bug_') ? 'bug' : k === 'rice_seed' || k === 'paddy' || k.startsWith('rice_') ? 'rice' : CROPS[k] ? k : PRODUCTS[k] ? k : k === 'feed' ? 'feed' : k === 'pet_treat' ? 'treat' : k.startsWith('fish_') ? 'fish' : k === 'compost' ? 'compost' : k.startsWith('fruit_') ? 'tomato' : k.endsWith('_gold') ? 'star' : 'gift');
// 도트 버전에서 할 수 있는 퀘스트만 보여 줌
const SUPPORTED = new Set(['till', 'plant', 'water', 'harvest', 'sell', 'feed', 'collect', 'fish', 'shake', 'hearts', 'petfeed', 'weed', 'riceplant', 'thresh', 'tractor', 'plowbest', 'smartfarm', 'koatstamp', 'koatall', 'lookout', 'chest', 'lakefish', 'lakereq', 'fightwin', 'built', 'swim', 'dive', 'honey', 'process', 'rprocess', 'fert', 'shoo', 'bug', 'book', 'decor', 'ride', 'festival']);
const THRESH_TIME = 6, THRESH_BAND = [0.55, 0.9]; // 3D 판과 같은 탈곡 규칙
const M = 16; // 트랙터 시뮬레이션 1m = 16px (밭 한 칸 2m = 32px)

/** 칸 단위로 움직이는 캐릭터 (주민·가축) */
class Actor {
  constructor(x, y, dir = 'down') { this.x = x; this.y = y; this.fx = x; this.fy = y; this.t = 1; this.dir = dir; this.dur = 0.24; this.step = 0; }
  get moving() { return this.t < 1; }
  go(dx, dy, dur) { this.fx = this.x; this.fy = this.y; this.x += dx; this.y += dy; this.t = 0; this.dur = dur; this.step ^= 1; this.dir = dirOf(dx, dy); }
  update(dt) { if (this.t < 1) this.t = Math.min(1, this.t + dt / this.dur); }
  get wx() { return (this.fx + (this.x - this.fx) * this.t) * T + T / 2; }
  get wy() { return (this.fy + (this.y - this.fy) * this.t) * T + T - 4; }
  get frame() { return !this.moving ? 0 : this.t < 0.5 ? (this.step ? 1 : 3) : 0; }
}

/**
 * 자유 이동 캐릭터 (주인공·반려견): 픽셀 좌표(발 위치) + 속도. 칸 좌표(x, y)는 상호작용·충돌 판정용으로 계산
 */
export const MOVE = { WALK: 112, RUN: 184, ACCEL: 15, DECEL: 22, STRIDE: 15 };
class Walker {
  constructor(tx, ty, dir = 'down') { this.place(tx, ty); this.dir = dir; this.dist = 0; }
  place(tx, ty) { this.px = tx * T + T / 2; this.py = ty * T + T - 4; this.vx = 0; this.vy = 0; }
  get x() { return Math.floor(this.px / T); }
  get y() { return Math.floor((this.py - 6) / T); }
  get wx() { return this.px; }
  get wy() { return this.py; }
  get speed() { return Math.hypot(this.vx, this.vy); }
  get moving() { return this.speed > 12; }
  /** 걸음 수 = 실제로 간 거리 (빨리 걸으면 다리도 빨리) */
  get frame() { return this.moving ? [1, 0, 3, 0][Math.floor(this.dist / MOVE.STRIDE) % 4] : 0; }
}

export class Game {
  constructor(S, ui, audio, music) {
    this.S = S; this.ui = ui; this.audio = audio; this.music = music;
    this.map = buildMap();
    this.farm = new FarmSim(PLOTS.cols * PLOTS.rows, PLOTS.cols);
    this.farm.weedChance = 0.004;
    this.econ = new Economy();
    // 계절 (3D 판과 같은 규칙): 제철 작물 25% 빨리 자람·10% 비싸게, 겨울 바깥 밭 ×0.6
    this.farm.growthMult = (crop) => growthMult(this.season, crop);
    this.econ.seasonMult = (item) => priceMult(this.season, item);
    this.ranch = new RanchSim(ANIMAL_START.map((a) => ({ type: a.type })));
    this.villagers = new Villagers();
    this.quests = new Quests();
    this.pet = new PetSim();
    this.fishing = new FishingSim();
    this.book = new Collection();
    this.rice = new RiceSim(PADDIES.length);
    this.riceBatches = []; // 수확한 벼 묶음 { n, q } → 탈곡할 때 등급 결정
    this.threshing = null;
    this.day = 1; this.time = 0.27; this.raining = false;
    this.seed = 'carrot';
    this.player = new Walker(SPAWN.x, SPAWN.y, 'down');
    this.dog = new Walker(SPAWN.x - 1, SPAWN.y, 'right');
    this.trail = []; // 주인공이 지나온 길 (반려견이 그대로 따라옴)
    this.cam = null;
    this.npcs = NPCS.map((n) => ({ ...n, a: new Actor(n.x, n.y, n.dir), home: [n.x, n.y], next: 2 + Math.random() * 4, bubble: null }));
    this.animals = this.ranch.animals.map((a, i) => ({ sim: a, a: new Actor(ANIMAL_START[i].x, ANIMAL_START[i].y, 'right'), face: Math.random() < 0.5 ? 0 : 1, next: Math.random() * 4, eat: 0 }));
    this.fruitTrees = this.map.objs.filter((o) => o.type === 'tree' && o.item);
    this.setupPortraits();
    this.held = []; this.run = false; this.stuckT = 0; this.puffT = 0;
    this.path = null; this.pathAct = null;
    this.fish = null; // 낚시 상태
    this.parts = [];
    this.bubbleT = 0;
    this.dogBubble = null;
    this.saveT = 10;
    initRegions(this);
    initCraft(this);
    initPests(this);
    initBugs(this);
    initDecor(this);
    initRides(this);
    initFestival(this);
    initProgress(this);
    initEncounter(this);
    this.battle = null;
    this.load();
    this.refreshDayWeather(false);
    this.econ.newDay(this.day);
    this.syncChallenges();
    this.checkTown();
  }

  /* ─────────── 저장 ─────────── */
  save() {
    try {
      localStorage.setItem(SAVE_KEY, JSON.stringify({
        v: 1, day: this.day, time: this.time, seed: this.seed, raining: this.raining,
        farm: this.farm.toJSON(), econ: this.econ.toJSON(), ranch: this.ranch.toJSON(), villagers: this.villagers.toJSON(), quests: this.quests.toJSON(), rice: { ...this.rice.toJSON(), batches: this.riceBatches }, rides: rideSave(this), flags: this.flags, challenges: progressSave(this), enc: encounterSave(this), pet: this.pet.toJSON(), book: { entries: this.book.entries, rewarded: this.book.rewarded },
        region: regionSave(this), craft: craftSave(this), decor: decorSave(this), player: { x: this.player.x, y: this.player.y, dir: this.player.dir }, trees: this.fruitTrees.map((t) => t.lastShake || 0),
      }));
    } catch { /* 저장 불가 (사생활 보호 모드 등) */ }
  }
  load() {
    let d = null;
    try { d = JSON.parse(localStorage.getItem(SAVE_KEY) || 'null'); } catch { d = null; }
    if (!d) return;
    this.day = d.day || 1; this.time = d.time ?? 0.27; this.seed = d.seed || 'carrot'; this.raining = !!d.raining;
    this.farm.load(d.farm); this.econ.load(d.econ); this.ranch.load(d.ranch); this.villagers.load(d.villagers); this.quests.load(d.quests); this.pet.load(d.pet); regionLoad(this, d.region); craftLoad(this, d.craft); decorLoad(this, d.decor); this.rice.load(d.rice); this.riceBatches = d.rice?.batches || []; rideLoad(this, d.rides); if (d.flags && typeof d.flags === 'object') this.flags = d.flags; progressLoad(this, d.challenges); encounterLoad(this, d.enc); this.flags.wild ||= {};
    if (d.book) { this.book.entries = d.book.entries || {}; this.book.rewarded = d.book.rewarded || {}; }
    if (d.player && !this.blocked(d.player.x, d.player.y)) { this.player.place(d.player.x, d.player.y); this.player.dir = d.player.dir || 'down'; this.dog.place(d.player.x, d.player.y); }
    (d.trees || []).forEach((v, i) => { if (this.fruitTrees[i]) { this.fruitTrees[i].lastShake = v; this.fruitTrees[i].shaken = v === this.day; } });
    // 새로 들인 동물이 저장에 있으면 배치
    while (this.animals.length < this.ranch.animals.length) { const a = this.ranch.animals[this.animals.length]; this.animals.push({ sim: a, a: new Actor(40, 30, 'right'), face: 0, next: 1, eat: 0 }); }
  }

  /* ─────────── 지도·충돌 ─────────── */
  solid(x, y) { return x < 0 || y < 0 || x >= MW || y >= MH || this.map.solid[y * MW + x] === 1; }
  entityAt(x, y) {
    for (const n of this.npcs) if ((n.a.x === x && n.a.y === y) || (n.a.moving && n.a.fx === x && n.a.fy === y)) return { kind: 'npc', n };
    for (const a of this.animals) if (a.a.x === x && a.a.y === y) return { kind: 'animal', a };
    return null;
  }
  blocked(x, y) { return this.solid(x, y) || !!this.entityAt(x, y) || !!this.rideAt?.(x, y); }
  tractorTile(x, y) { return !!this.rideAt(x, y); }
  plotAt(x, y) { const c = x - PLOTS.x, r = y - PLOTS.y; return c >= 0 && r >= 0 && c < PLOTS.cols && r < PLOTS.rows ? r * PLOTS.cols + c : -1; }
  objAt(x, y) { return this.map.objs.find((o) => !o.walk && o.px === undefined && (o.w ? x >= o.x && x < o.x + o.w && y <= o.y && y > o.y - (o.h ?? 3) : o.x === x && o.y === y)); }
  isWater(x, y) { return x >= 0 && y >= 0 && x < MW && y < MH && this.map.ground[y * MW + x] === G.water; }

  get night() { return nightness(this.time); }
  get level() { return this.quests.level; }
  unlockedCrops() { return Object.keys(CROPS).filter((k) => CROPS[k].unlockLevel <= this.level); }

  /* ─────────── 입력 ─────────── */
  press(k) {
    this.audio._ctx();
    if (this.ui.key(k)) return;
    if (this.battle) { this.battle.key(k); return; }
    if (this.smartRun) { if (/^[1-4]$/.test(k)) this.smartAct(['heater', 'vent', 'mist', 'co2'][+k - 1]); return; }
    if (this.fight) { if (k === 'ok') this.reeling = true; return; }
    if (this.pano) return;
    if (this.threshing) { if (k === 'ok') this.mash(); return; }
    if (this.decorMode && !DIRS[k] && this.decorKey(k)) return;
    if (this.tr.driving) { if (k === 'ok' || k === 'back') this.dismount(); else if (DIRS[k] && !this.held.includes(k)) this.held.push(k); return; }
    if (k === 'ok') return this.fish ? this.reel() : this.interact();
    if (k === 'back' && this.fish) return this.cancelFish();
    if (DIRS[k]) { if (!this.held.includes(k)) this.held.push(k); this.path = null; this.pathAct = null; }
  }
  release(k) { this.held = this.held.filter((h) => h !== k); if (k === 'ok') this.reeling = false; }
  tapTile(tx, ty) {
    if (this.battle) return;
    if (this.threshing) return this.mash();
    if (this.fight) { this.reeling = true; return; }
    if (this.smartRun || this.pano) return;
    if (this.ui.busy || this.fish || this.tr.driving) return;
    const p = this.player;
    // 바로 옆 칸이면 돌아서 상호작용
    if (Math.abs(tx - p.x) + Math.abs(ty - p.y) === 1 && this.targetInfo(tx, ty)) { p.dir = dirOf(tx - p.x, ty - p.y); this.interact(); return; }
    const goal = this.findPath(tx, ty);
    if (goal) { this.path = goal.path; this.pathAct = goal.act; }
  }
  /** 너비 우선 탐색: 목표가 막혀 있으면 옆 칸까지 가서 그쪽을 봄 */
  findPath(tx, ty) {
    const p = this.player;
    const goalFree = !this.blocked(tx, ty) && !(this.isWater(tx, ty));
    const want = (x, y) => (goalFree ? x === tx && y === ty : Math.abs(x - tx) + Math.abs(y - ty) === 1);
    const key = (x, y) => y * MW + x;
    const prev = new Map([[key(p.x, p.y), null]]);
    const qx = [p.x], qy = [p.y];
    for (let i = 0; i < qx.length && i < 4000; i++) {
      const x = qx[i], y = qy[i];
      if (want(x, y)) {
        const path = []; let k = key(x, y);
        while (prev.get(k) !== null) { path.unshift([k % MW, Math.floor(k / MW)]); k = prev.get(k); }
        return { path, act: goalFree ? null : [tx, ty] };
      }
      for (const [dx, dy] of Object.values(DIRS)) {
        const nx = x + dx, ny = y + dy, nk = key(nx, ny);
        if (prev.has(nk) || this.blocked(nx, ny)) continue;
        prev.set(nk, key(x, y)); qx.push(nx); qy.push(ny);
      }
    }
    return null;
  }

  /* ─────────── 매 프레임 ─────────── */
  update(dt) {
    const busy = this.ui.busy;
    this.ui.tickDlg(dt);
    if (!busy) {
      this.time += dt / DAY_LENGTH;
      if (this.time >= 1) { this.time -= 1; this.newDay(); }
      this.simTick(dt);
    }
    this.regionTick(dt, busy);
    this.pestTick(dt, busy);
    this.bugTick(dt, busy || !!this.battle);
    if (this.battle) this.battle.update(dt);
    if (!busy) this.craftTick(dt);
    this.actTick(dt);
    const frozen = busy || !!this.battle || !!this.smartRun || !!this.fight || !!this.pano || this.actLocked();
    this.rideTick(dt, busy);
    this.festTick();
    if (this._townDirty && !busy) { this.townT = (this.townT || 0) - dt; if (this.townT <= 0) { this.townT = 2; this._townDirty = false; this.checkTown(); } }
    const frz = frozen || this.encounterT > 0;
    if (this.tr.driving) this.drive(dt, busy); else this.movePlayer(dt, frz);
    this.encounterTick(dt, frz);
    this.bikeTick(dt);
    if (this.threshing && !busy) this.threshTick(dt);
    this.moveDog(dt);
    // 집 안 문간을 밟으면 밖으로
    if (this.indoors && this.player.y >= HOME.y1 && !this.doorBusy) this.exitHome();
    this.updateNpcs(dt, busy);
    this.updateAnimals(dt);
    for (const t of this.fruitTrees) if (t.shakeT > 0) t.shakeT -= dt;
    if (this.fish) this.fishTick(dt);
    this.saveT -= dt; if (this.saveT <= 0) { this.saveT = 10; this.save(); }
    this.ui.hint(this.battle || this.smartRun || this.pano ? null : this.fight ? '꾹 눌러 감기 · 빨간 구간·몸부림이면 손 떼기' : this.threshing ? '연타! (Space 도 되고, 화면을 눌러도 돼요)' : this.tr.driving ? this.rideHint() : this.fish ? (this.fish.state === 'bite' ? '지금 당기기!' : '찌가 쑥 들어가면 당기기 (Esc: 그만)') : this.hintText());
    this.ui.hud(this.hudState());
    this.music?.setScene({ daylight: 1 - this.night, kind: this.raining ? 'rain' : 'clear', precip: this.raining ? 0.7 : 0, wind: 0.2 });
  }

  simTick(dt) {
    this.farm.tick(dt);
    this.rice.tick(dt, { raining: this.raining });
    if (this.raining) { this.rainT = (this.rainT || 0) - dt; if (this.rainT <= 0) { this.rainT = 8; this.farm.rain(); } }
    // 여우·늑대가 울타리에 붙어 있으면 동물들이 겁먹어 생산이 멈춤
    const ready = this.ranch.tick(this.ranchThreat() ? 0 : dt, this.day);
    for (const a of ready) { const v = this.animals.find((x) => x.sim === a); if (v) v.eat = 0; }
    if (this.pet.tick(dt) === 'dig') { this.pet.dig(); this.dogBubble = '!'; this.audio.play('bark'); this.ui.toast(`${josaW(this.pet.name, '이/가')} 땅을 파서 뭔가 찾았어요!`); }
  }

  /** 주인공 몸 상자 (발 주변 14×9px) 가 막힌 칸이나 주민·가축과 겹치는지 */
  boxBlocked(px, py) {
    const x0 = Math.floor((px - 7) / T), x1 = Math.floor((px + 6) / T), y0 = Math.floor((py - 8) / T), y1 = Math.floor((py + 1) / T);
    for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) { if (this.bikeBlocks(x, y)) return true; if (this.blocked(x, y) && !this.swimOK(x, y)) return true; }
    return false;
  }
  /** 두 점 사이를 몸 상자가 막힘 없이 지나갈 수 있나 (6px 간격으로 확인) */
  lineClear(x0, y0, x1, y1) {
    const d = Math.hypot(x1 - x0, y1 - y0), n = Math.ceil(d / 6);
    for (let i = 1; i <= n; i++) { const t = i / n; if (this.boxBlocked(x0 + (x1 - x0) * t, y0 + (y1 - y0) * t)) return false; }
    return true;
  }
  /** 칸 (x,y) 위에 주인공 몸이 걸쳐 있나 (주민·가축이 그 칸으로 못 들어오게) */
  playerOn(x, y) {
    const p = this.player;
    return p.px + 6 >= x * T && p.px - 7 < (x + 1) * T && p.py + 1 >= y * T && p.py - 8 < (y + 1) * T;
  }

  movePlayer(dt, busy) {
    const p = this.player;
    // 입력 방향: 누른 키를 모두 합침 (대각선 가능)
    let ax = 0, ay = 0;
    if (!busy && !this.fish) {
      for (const k of this.held) { ax += DIRS[k][0]; ay += DIRS[k][1]; }
      if (!ax && !ay && this.path) {
        // 누른 곳으로 걸어가기: 칸 중심을 차례로 따라감
        if (this.path.length) {
          // 길 펴기: 앞쪽 칸 중심까지 곧장 갈 수 있으면 중간 칸은 건너뜀 (계단처럼 꺾이지 않고 대각선으로)
          for (let j = Math.min(this.path.length - 1, 6); j > 0; j--) {
            const [jx, jy] = this.path[j];
            if (this.lineClear(p.px, p.py, jx * T + T / 2, jy * T + T - 6)) { this.path.splice(0, j); break; }
          }
          const [nx, ny] = this.path[0];
          const tx = nx * T + T / 2, ty = ny * T + T - 6;
          const dx = tx - p.px, dy = ty - p.py, d = Math.hypot(dx, dy);
          if (d < 5 && this.path.length > 1) this.path.shift();
          else if (d < 2) this.path.shift();
          else { ax = dx / d; ay = dy / d; if (d < 14 && this.path.length === 1) { ax *= d / 14; ay *= d / 14; } }
        } else {
          const act = this.pathAct; this.path = null; this.pathAct = null;
          if (act) { p.dir = dirOf(act[0] - p.x, act[1] - p.y); this.interact(); }
        }
      }
    }
    const len = Math.hypot(ax, ay);
    if (len > 1) { ax /= len; ay /= len; }
    // 바라보는 쪽: 크게 누른 축. 대각선이면 지금 보는 쪽을 유지 (방향이 파르르 떨지 않게)
    if (len > 0.05) {
      const cur = DIRS[p.dir];
      const keep = (cur[0] && Math.sign(cur[0]) === Math.sign(ax) && Math.abs(ax) > 0.3) || (cur[1] && Math.sign(cur[1]) === Math.sign(ay) && Math.abs(ay) > 0.3);
      if (!keep || Math.abs(Math.abs(ax) - Math.abs(ay)) > 0.35) p.dir = Math.abs(ax) >= Math.abs(ay) ? (ax > 0 ? 'right' : 'left') : (ay > 0 ? 'down' : 'up');
    }
    // 가속·감속: 목표 속도로 지수적으로 다가감 (급출발·급정지 없이, 그래도 손에 바로 붙게)
    let top = this.run ? MOVE.RUN : MOVE.WALK;
    const pi = paddyAt(p.x, p.y);
    const wading = pi >= 0 && this.rice.paddies[pi].water > 0.5;
    if (this.swimming) { top = MOVE.WALK * 0.55; if (p.speed > 20) { this.splashT = (this.splashT || 0) - dt; if (this.splashT <= 0) { this.splashT = 0.35; this.audio.play('splash', 0.12); } } }
    if (wading) { top *= 0.62; if (p.speed > 20) { this.splashT = (this.splashT || 0) - dt; if (this.splashT <= 0) { this.splashT = 0.2; for (let k = 0; k < 3; k++) this.parts.push({ kind: 'drop', x: p.wx + (Math.random() - 0.5) * 12, y: p.wy - 4, vx: (Math.random() - 0.5) * 30, vy: -40 - Math.random() * 20, grav: 260, life: 0.4, decay: 2.4 }); } } }
    this._ax = ax; this._ay = ay;
    const bp = this.moveParams(len); // 자전거: 빠르고 관성 있게 (bike.js)
    if (bp) top = bp.top * (wading ? 0.5 : 1);
    const k = bp ? bp.k : len > 0.05 ? MOVE.ACCEL : MOVE.DECEL;
    const a = 1 - Math.exp(-k * dt);
    p.vx += (ax * top - p.vx) * a; p.vy += (ay * top - p.vy) * a;
    if (Math.abs(p.vx) < 0.5 && !ax) p.vx = 0;
    if (Math.abs(p.vy) < 0.5 && !ay) p.vy = 0;
    // 이동: 축마다 나눠서 막히면 그 축만 멈춤 (벽을 따라 미끄러짐). 한 번에 3px 이하로 쪼개 터널링 방지
    const ox = p.px, oy = p.py;
    let mx = p.vx * dt, my = p.vy * dt;
    const n = Math.max(1, Math.ceil(Math.max(Math.abs(mx), Math.abs(my)) / 3));
    mx /= n; my /= n;
    for (let i = 0; i < n; i++) {
      if (mx) { if (!this.boxBlocked(p.px + mx, p.py)) p.px += mx; else if (!this.nudge(p, 'y', mx, dt / n) ) { p.vx *= 0.2; mx = 0; } }
      if (my) { if (!this.boxBlocked(p.px, p.py + my)) p.py += my; else if (!this.nudge(p, 'x', my, dt / n)) { p.vy *= 0.2; my = 0; } }
    }
    const moved = Math.hypot(p.px - ox, p.py - oy);
    p.dist += moved;
    // 벽에 대고 밀면 톡 소리 (가끔)
    if (len > 0.5 && moved < 0.2 * top * dt) { this.stuckT += dt; if (this.stuckT > 0.18 && (!this.bumpT || this.bumpT < performance.now())) { this.audio.play('bump', 0.2); this.bumpT = performance.now() + 600; } }
    else this.stuckT = 0;
    if (this.stuckT > 0.6 && this.path) { this.path = null; this.pathAct = null; }
    // 달릴 때 흙먼지
    if (this.run && !this.biking && p.speed > MOVE.WALK) { this.puffT -= dt; if (this.puffT <= 0) { this.puffT = 0.12; this.puff(p.wx, p.wy, 1); } }
    // 지나온 길 기록 (2px 마다)
    const last = this.trail[this.trail.length - 1];
    if (!last || Math.hypot(last.x - p.px, last.y - p.py) >= 2) { this.trail.push({ x: p.px, y: p.py }); if (this.trail.length > 120) this.trail.shift(); }
  }

  /**
   * 모서리 비켜 가기: 앞이 막혔는데 옆으로 몇 px 만 비키면 지나갈 수 있으면 그쪽으로 살짝 밀어 줌
   * (칸 사이 좁은 틈·문 앞에서 걸리지 않게)
   */
  nudge(p, axis, push, dt) {
    const step = Math.min(10, MOVE.WALK * 0.9 * dt);
    for (let off = 2; off <= 12; off += 2) for (const sgn of [1, -1]) {
      const ox = axis === 'x' ? sgn * off : 0, oy = axis === 'y' ? sgn * off : 0;
      const fx = axis === 'y' ? push : 0, fy = axis === 'x' ? push : 0;
      if (!this.boxBlocked(p.px + ox, p.py + oy) && !this.boxBlocked(p.px + ox + fx, p.py + oy + fy)) {
        if (axis === 'x') p.px += sgn * Math.min(step, off); else p.py += sgn * Math.min(step, off);
        return true;
      }
    }
    return false;
  }

  /** 반려견: 주인공이 지나온 길을 약 30px 뒤에서 그대로 따라감 */
  moveDog(dt) {
    const d = this.dog, p = this.player;
    let target = null, acc = 0;
    for (let i = this.trail.length - 1; i > 0; i--) {
      acc += Math.hypot(this.trail[i].x - this.trail[i - 1].x, this.trail[i].y - this.trail[i - 1].y);
      if (acc >= 30) { target = this.trail[i - 1]; break; }
    }
    if (!target) target = this.trail[0] || { x: p.px - 24, y: p.py };
    // 콩이는 호수에 들어가지 않고 물가에서 기다림
    if (this.isWater(Math.floor(target.x / T), Math.floor((target.y - 6) / T))) {
      const land = [...this.trail].reverse().find((q) => !this.isWater(Math.floor(q.x / T), Math.floor((q.y - 6) / T)));
      target = land && Math.hypot(land.x - d.px, land.y - d.py) < 160 ? land : { x: d.px, y: d.py };
    }
    const dx = target.x - d.px, dy = target.y - d.py, dist = Math.hypot(dx, dy);
    if (dist > 160) { d.px = target.x; d.py = target.y; d.vx = d.vy = 0; return; }
    const slow = this.pet.hunger < 25 ? 0.8 : 1;
    const want = dist < 1 ? 0 : Math.min(MOVE.RUN * 1.15 * slow, dist * 7);
    const tvx = dist ? (dx / dist) * want : 0, tvy = dist ? (dy / dist) * want : 0;
    const a = 1 - Math.exp(-14 * dt);
    d.vx += (tvx - d.vx) * a; d.vy += (tvy - d.vy) * a;
    d.px += d.vx * dt; d.py += d.vy * dt;
    d.dist += d.speed * dt;
    if (d.speed > 14) d.dir = Math.abs(d.vx) > Math.abs(d.vy) ? (d.vx > 0 ? 'right' : 'left') : (d.vy > 0 ? 'down' : 'up');
    else if (Math.hypot(p.px - d.px, p.py - d.py) < 60 && !this.dogTrick) d.dir = Math.abs(p.px - d.px) > Math.abs(p.py - d.py) ? (p.px > d.px ? 'right' : 'left') : (p.py > d.py ? 'down' : 'up');
  }

  updateNpcs(dt, busy) {
    for (const n of this.npcs) {
      n.a.update(dt);
      if (busy || n.talking || !n.wander || this.npcAsleep(n)) continue;
      n.next -= dt;
      if (n.next > 0 || n.a.moving) continue;
      n.next = 2.5 + Math.random() * 4;
      const [dx, dy] = Object.values(DIRS)[Math.floor(Math.random() * 4)];
      const nx = n.a.x + dx, ny = n.a.y + dy;
      if (Math.abs(nx - n.home[0]) > n.wander || Math.abs(ny - n.home[1]) > n.wander || this.blocked(nx, ny) || this.playerOn(nx, ny) || this.plotAt(nx, ny) >= 0) { n.a.dir = dirOf(dx, dy); continue; }
      n.a.go(dx, dy, 0.36);
    }
  }

  updateAnimals(dt) {
    const sleeping = this.night > 0.7;
    for (const v of this.animals) {
      v.a.update(dt);
      if (v.eat > 0) v.eat -= dt;
      v.next -= dt;
      if (sleeping || v.next > 0 || v.a.moving) continue;
      v.next = 1.5 + Math.random() * 4;
      if (Math.random() < 0.3) { v.eat = 1.6; continue; } // 풀 뜯기
      const [dx, dy] = Object.values(DIRS)[Math.floor(Math.random() * 4)];
      const nx = v.a.x + dx, ny = v.a.y + dy;
      if (nx <= RANCH.x0 || nx >= RANCH.x1 || ny <= RANCH.y0 || ny >= RANCH.y1 || this.blocked(nx, ny) || this.playerOn(nx, ny) || (nx === this.dog.x && ny === this.dog.y)) continue;
      v.a.go(dx, dy, v.sim.type === 'chicken' ? 0.3 : 0.6);
      if (dx) v.face = dx > 0 ? 0 : 1;
    }
  }

  newDay() {
    this.day++;
    const ev = this.econ.newDay(this.day);
    this.ranch.newDay(this.day);
    this.regionNewDay();
    for (const t of this.fruitTrees) t.shaken = false;
    this.refreshDayWeather(true);
    this.ui.toast(`${this.day}일차 아침이 밝았어요`, 'sun');
    this.festNewDay();
    this.syncChallenges();
    this.checkTown();
    for (const n of this.npcs) n.woke = false;
    { const se = this.season; if (se.dayIn === 1) { this.ui.toast(`${se.name}이 왔어요! ${se.desc}`, se.id === 'winter' ? 'rain' : se.id === 'autumn' ? 'tomato' : 'sun'); this.audio.play('levelup', 0.5); } }
    if (this.econ.festival) this.ui.toast(this.econ.festival.name, 'star');
    else if (ev) this.ui.toast(ev.name, 'coin');
    this.save();
  }
  refreshDayWeather(roll) { if (roll) this.raining = Math.random() < 0.22; }

  /* ─────────── 상호작용 ─────────── */
  facing() { const p = this.player; const [dx, dy] = DIRS[p.dir]; return [Math.floor((p.px + dx * 20) / T), Math.floor((p.py - 10 + dy * 20) / T)]; }

  /** 칸에 무엇이 있는지 → { label, run } */
  targetInfo(x, y) {
    { const dt = this.decorTarget(x, y) || this.festTarget(x, y); if (dt) return dt; }
    const p = this.player;
    const ent = this.entityAt(x, y);
    if (ent?.kind === 'npc' && ent.n.koat !== undefined) { const n = ent.n; return { label: n.koat === 'desk' ? '안내데스크 직원과 이야기' : `${n.koat >= 0 ? ['기술사업', '벤처창업', '종자사업', '스마트농업', '농기계검정', '농업환경분석'][n.koat] + '본부' : ''} 담당자와 이야기`, run: () => { n.a.dir = dirOf(this.player.x - n.a.x, this.player.y - n.a.y); this.koatTalk(n); } }; }
    if (ent?.kind === 'npc') { const n = ent.n; return { label: `${josaW(VILLAGERS[n.id].name, '와/과')} 이야기`, run: () => this.talk(n) }; }
    if (ent?.kind === 'animal') { const v = ent.a, a = v.sim; const act = this.ranch.actionFor(a, this.day); return { label: `${a.name}(${ANIMALS[a.type].name}) ${'♥'.repeat(this.ranch.hearts(a))} · ${act.type === 'feed' ? `사료 주기 (사료 ${this.econ.inventory.feed})` : act.label}`, run: () => this.animalAct(v) }; }
    if (this.dog.x === x && this.dog.y === y) return { label: `${this.pet.name} 돌보기 ${'♥'.repeat(this.pet.hearts)}`, run: () => this.dogMenu() };
    { const rt = this.rideTarget(x, y); if (rt) return rt; }
    const pd = paddyAt(x, y);
    if (pd >= 0) return this.paddyInfo(pd);
    const i = this.plotAt(x, y);
    if (i >= 0) { const a = this.farm.actionFor(i, (this.econ.inventory.seeds[this.seed] || 0) > 0, (this.econ.inventory.items.compost || 0) > 0); if (a?.type === 'plant') a.label = `${CROPS[this.seed].name} 씨앗 심기`; return a && { label: a.label, run: () => this.plotAct(i, a) }; }
    const o = this.objAt(x, y);
    if (o) {
      const rt = this.regionTarget(o);
      if (rt !== undefined) return rt;
      const ct = this.craftTarget(o);
      if (ct !== undefined) return ct;
      if (o.type === 'house') return { label: '집에 들어가기', run: () => this.enterHome() };
      const ht = this.homeTarget(o);
      if (ht !== undefined) return ht;
      if (o.type === 'mailbox') return { label: '우편함 보기', run: () => this.mailbox() };
      if (o.type === 'sign') return { label: '팻말 읽기', run: () => this.ui.say('', o.text === '유니코 밭' ? '유니코 밭 — 갈고, 심고, 물 주고, 거두기! (Q 로 씨앗 바꾸기)' : '유니코 목장 — 사료를 주면 생산물이 나와요. 여물통에 사료를 채워 두면 알아서 먹어요.') };
      if (o.type === 'trough') return { label: `여물통 (${this.ranch.trough}/20) 사료 채우기`, run: () => this.fillTrough() };
      if (o.type === 'barn') return { label: '축사 살펴보기', run: () => this.barnInfo() };
      if (o.type === 'well') return { label: '우물', run: () => this.ui.say('', '시원한 우물물이 찰랑거려요. 물뿌리개는 언제나 가득!') };
      if (o.type === 'stall') { const m = this.npcs.find((n) => n.id === 'merchant'); return { label: '장터 열기', run: () => this.shop(m) }; }
      if (o.type === 'tree' && o.item) {
        const st = treeStage(o.item, this.season.id);
        if (st !== 'ripe') return { label: `${nameOf(o.item)} 나무 · ${st === 'blossom' ? '꽃이 피었어요' : st === 'green' ? '풋열매가 자라는 중' : '빈 가지'} (제철: ${ITEMS[o.item].seasons.map((x) => SEASON_NAME[x]).join('·')})`, run: () => this.ui.toast(`${nameOf(o.item)}는 ${ITEMS[o.item].seasons.map((x) => SEASON_NAME[x]).join('·')}에 열려요`, 'tomato') };
        return { label: o.shaken ? '오늘은 열매를 다 땄어요' : `${nameOf(o.item)} 나무 흔들기 (제철!)`, run: () => this.shake(o) };
      }
      if (o.type === 'thresher') { const n = this.econ.count('paddy'); return { label: n ? `탈곡하기 (벼 ${n}단)` : '탈곡기 (벼를 베어 오세요)', run: () => (n ? this.beginThresh() : this.ui.say('', '논에서 벼를 베어 오면 여기서 쌀로 만들 수 있어요. 탈곡할 때 드럼 속도를 초록 구간에 맞추세요!')) }; }
      if (o.type === 'crate') return { label: '나무 상자', run: () => this.ui.say('', '장터에서 쓰는 빈 상자예요.') };
    }
    if (this.isWater(x, y)) return { label: '낚싯대 던지기', run: () => this.cast(x, y) };
    void p;
    return null;
  }
  /** 앞 칸에 할 게 없으면 서 있는 논 (논 안에 들어가 일하기) */
  target() { if (this.swimming) return this.diving ? null : this.swimTarget(); const pe = this.pestNear(); if (pe) return { label: `${josaW(pe.name, '와/과')} 배틀! (쫓아내기)`, run: () => this.startBattle(pe) }; const bu = this.bugNear(); if (bu) return { label: `곤충채로 잡기 · ${this.book.entries[bu.kind] ? ITEMS[bu.kind].name : '처음 보는 곤충!'}`, run: () => this.catchBug(bu) }; const [x, y] = this.facing(); const t = this.targetInfo(x, y); if (t) return t; const pd = paddyAt(this.player.x, this.player.y); return pd >= 0 ? this.paddyInfo(pd) : null; }
  hintText() { if (this.biking) { const t = this.player.speed < 60 && this.target(); return t ? `${t.label} (내려서)` : this.bikeHint(); } if (this.decorMode) return `${this.decorMode.move !== undefined ? '옮겨 놓기' : '놓기'} · R 뒤집기 · Esc 그만`; if (this.player.speed > 70) return null; return this.target()?.label || null; }
  interact() {
    const t = this.target();
    if (this.biking) { if (!t) { this.ringBell(); return; } this.hopOff(); } // 자전거: 할 일이 있으면 폴짝 내려서, 없으면 따르릉
    if (t) t.run();
  }

  report(ev, n = 1, opt = {}) {
    this.challengeReport(ev, n, opt);
    this._townDirty = true;
    for (const q of this.quests.report(ev, n)) { this.ui.toast(`퀘스트 완료: ${q.title} (J 에서 보상)`, 'quest'); this.audio.play('win'); }
  }
  popIcon(icon, wx, wy, n = 1) { for (let k = 0; k < n; k++) this.parts.push({ kind: 'icon', img: this.S.icon(icon), x: wx + (k - (n - 1) / 2) * 10, y: wy, vx: (k - (n - 1) / 2) * 6, vy: -50, grav: 90, life: 1.1, decay: 1 }); }
  puff(wx, wy, n = 4) { for (let k = 0; k < n; k++) this.parts.push({ kind: 'puff', x: wx + (Math.random() - 0.5) * 10, y: wy - 2, vx: (Math.random() - 0.5) * 20, vy: -8 - Math.random() * 10, life: 1, decay: 2.2 }); }

  plotAct(i, a) {
    const cx = (PLOTS.x + (i % PLOTS.cols)) * T + 16, cy = (PLOTS.y + Math.floor(i / PLOTS.cols)) * T + 16;
    switch (a.type) {
      case 'till': this.startAct('hoe'); this.farm.till(i); this.audio.play('dig'); this.puff(cx, cy + 10, 6); this.report('till'); break;
      case 'plant': {
        if (!this.econ.useSeed(this.seed)) return;
        this.farm.plant(i, this.seed); this.startAct('plant');
        if (this.econ.useItem('compost')) { this.farm.fertilize(i); this.report('fert'); }
        this.audio.play('plant'); this.report('plant'); break;
      }
      case 'need_seed': this.ui.toast(`${CROPS[this.seed].name} 씨앗이 없어요. Q 로 바꾸거나 장터에서 사요`, 'seed'); this.audio.play('bump', 0.3); break;
      case 'water': this.startAct('water'); this.farm.water(i); this.audio.play('water'); for (let k = 0; k < 10; k++) this.parts.push({ kind: 'drop', x: cx + (Math.random() - 0.5) * 22, y: cy - 10, vx: 0, vy: 40 + Math.random() * 30, life: 0.5, decay: 1.6 }); this.report('water'); break;
      case 'weed': this.startAct('hoe'); this.farm.weed(i); this.econ.addItem('weed'); this.audio.play('dig'); this.report('weed'); break;
      case 'fert': this.startAct('plant'); this.econ.useItem('compost'); this.farm.fertilize(i); this.audio.play('plant'); this.report('fert'); break;
      case 'harvest': {
        const out = this.farm.harvest(i);
        if (!out) return;
        this.startAct('harvest');
        this.econ.addCrop(out.crop, out.amount);
        this.popIcon(out.crop, cx, cy - 8, Math.min(4, out.amount));
        this.audio.play('harvest'); this.report('harvest', out.amount, { key: out.crop });
        this.ui.toast(`${out.giant ? '대왕 ' : ''}${CROPS[out.crop].name} ${out.amount}개 ${'★'.repeat(out.stars)}`, out.crop);
        if (out.levelUp) this.ui.toast(`밭농사 숙련도 Lv.${out.levelUp}!`, 'star');
        break;
      }
      default: this.ui.toast(a.label, 'seed');
    }
  }

  animalAct(v) {
    const a = v.sim, act = this.ranch.actionFor(a, this.day);
    const wx = v.a.wx, wy = v.a.wy - 20;
    if (this.night > 0.7 && act.type !== 'collect') { this.ui.toast(`${josaW(a.name, '은/는')} 자고 있어요. 쉿!`, 'moon'); return; }
    if (act.type !== 'wait') this.startAct('pet');
    if (act.type === 'feed') {
      if (!this.econ.useFeed()) { this.ui.toast('사료가 없어요. 장터에서 사 오세요', 'feed'); return; }
      this.ranch.feed(a, this.day); v.eat = 2.5; this.audio.play('plant'); this.report('feed');
      this.ui.toast(`${a.name}에게 사료를 줬어요`, 'feed');
    } else if (act.type === 'collect') {
      const r = this.ranch.harvest(a); if (!r) return;
      this.econ.addProduct(r.product, r.amount);
      if (r.gold) this.econ.addItem(r.gold);
      this.popIcon(r.product, wx, wy, r.amount); this.audio.play('harvest'); this.report('collect', r.amount);
      this.ui.toast(`${PRODUCTS[r.product].name} ${r.amount}개${r.gold ? ` + ${nameOf(r.gold)}!` : ''}`, r.product);
    } else if (act.type === 'brush' || act.type === 'pet') {
      const r = act.type === 'brush' ? this.ranch.brush(a, this.day) : this.ranch.pet(a, this.day);
      if (!r) return;
      this.audio.play('stroke'); this.popIcon('heart', wx, wy);
      this.ui.toast(`${a.name} ${act.type === 'brush' ? '빗질' : '쓰다듬기'} ${'♥'.repeat(r.hearts)}${r.heartUp ? ' (하트 UP!)' : ''}`, 'heart');
    } else this.ui.toast(`${a.name}: ${act.label}`, PRODUCTS[this.ranch.productOf(a.type)] ? this.ranch.productOf(a.type) : 'heart');
  }

  fillTrough() {
    const n = Math.min(this.econ.inventory.feed, 20 - this.ranch.trough);
    if (n <= 0) { this.ui.toast(this.ranch.trough >= 20 ? '여물통이 가득 찼어요' : '사료가 없어요', 'feed'); return; }
    this.econ.useFeed(n); this.ranch.fillTrough(n); this.audio.play('plant');
    this.ui.toast(`여물통에 사료 ${n}개를 채웠어요`, 'feed');
  }
  barnInfo() {
    const lines = this.ranch.animals.map((a) => `${a.name}(${ANIMALS[a.type].name}) ${'♥'.repeat(this.ranch.hearts(a))}${'♡'.repeat(5 - this.ranch.hearts(a))} — ${this.ranch.actionFor(a, this.day).label}`);
    this.ui.openMenu({ title: '축사', build: () => ({ sub: `목장 숙련도 Lv.${this.ranch.level} · 여물통 ${this.ranch.trough}/20`, items: lines.map((l, i) => ({ icon: this.ranch.productOf(this.ranch.animals[i].type), label: l, onPick: () => {} })) }) });
  }

  shake(o) {
    if (o.shaken) { this.ui.toast('내일 다시 열려요', 'tomato'); return; }
    o.shaken = true; o.lastShake = this.day; o.shakeT = 0.45; this.startAct('push');
    const n = 3;
    this.econ.addItem(o.item, n); this.book.add(o.item, { day: this.day });
    // 가끔 나무에서 곤충이 툭 (3D 판과 같음)
    if (Math.random() < 0.15) { const bug = Math.random() < 0.5 ? 'bug_beetle' : 'bug_ladybug'; this.econ.addItem(bug); const r = this.book.add(bug, { day: this.day }); this.report('bug'); setTimeout(() => this.ui.toast(`앗, ${ITEMS[bug].name}도 떨어졌어요!${r.isNew ? ' (도감 등록!)' : ''}`, 'bug'), 500); }
    this.checkBook();
    this.audio.play('stroke'); setTimeout(() => this.audio.play('pop'), 200);
    for (let k = 0; k < n; k++) this.parts.push({ kind: 'icon', img: this.S.icon(o.fruit === 'tomato' ? 'tomato' : o.fruit === 'apron' ? 'carrot' : 'strawberry'), x: o.x * T + 6 + k * 10, y: o.y * T - 50, vx: (k - 1) * 10, vy: -20, grav: 220, life: 0.9, decay: 1 });
    this.report('shake');
    this.ui.toast(`${nameOf(o.item)} ${n}개를 땄어요`, 'tomato');
  }

  async house() {
    const c = await this.ui.say('', this.time > 0.7 || this.time < 0.22 ? '피곤해요. 집에서 푹 잘까요? (다음 날 아침이 돼요)' : '집에서 쉬면 다음 날 아침이 돼요. 쉴까요?', ['푹 자기', '아직 아니에요']);
    if (c !== 0) return;
    this.ui.fade(true);
    await new Promise((r) => setTimeout(r, 700));
    // 자는 동안 시간을 흘려 작물·가축이 자람 (최대 반나절 분량)
    const skip = ((1 - this.time) + 0.26) * DAY_LENGTH;
    for (let s = 0; s < Math.min(skip, 200); s += 1) this.simTick(1);
    this.time = 0.26;
    this.newDay();
    // 집 안 침대에서 잤으면 침대 옆에서, 아니면 집 앞에서 일어남
    if (this.indoors) { this.player.place(HOME.x0 + 3, HOME.y0 + 3); this.dog.place(HOME.x0 + 4, HOME.y0 + 4); }
    else { this.player.place(25, 14); this.dog.place(26, 14); }
    this.player.dir = 'down'; this.trail = []; this.cam = null;
    this.ui.fade(false);
  }
  mailbox() {
    const e = this.econ;
    const top = Object.keys(CROPS).filter((k) => CROPS[k].unlockLevel <= this.level).map((k) => [k, e.sellPrice(k)]).sort((a, b) => b[1] - a[1])[0];
    this.ui.say('우편함', `${e.festival ? e.festival.name + ' ' : ''}${e.event ? `[소식] ${e.event.name}. ` : '[소식] 오늘 시세는 평범해요. '}지금 제일 비싼 작물: ${nameOf(top[0])} ${top[1]}코인. ${this.raining ? '비가 와서 밭에 물이 저절로 차요.' : ''}`);
  }

  /* ── 주민 ── */
  async talk(n) {
    const p = this.player, V = VILLAGERS[n.id];
    n.talking = true;
    n.a.dir = dirOf(p.x - n.a.x, p.y - n.a.y);
    const r = this.villagers.talk(n.id, this.day);
    this.applyHeart(n.id, r);
    const hearts = this.villagers.hearts(n.id);
    const greet = await this.greetLine(n);
    const opts = n.shop === 'fish' ? ['낚시 가게', '오늘의 부탁', '선물하기', '안녕!'] : n.shop ? ['장터 열기', '오늘의 부탁', '선물하기', '안녕!'] : ['이야기하기', '오늘의 부탁', '선물하기', '안녕!'];
    let c = await this.ui.say(`${V.name} ${'♥'.repeat(hearts)}`, greet, opts);
    while (c >= 0 && c < 3) {
      if (c === 0) { if (n.shop === 'fish') { n.talking = false; return this.fishShop(); } if (n.shop) { n.talking = false; return this.shop(n); } await this.ui.say(V.name, this.moreLine(n.id)); }
      if (c === 1) await this.request(n);
      if (c === 2) { await this.giftMenu(n); break; }
      c = await this.ui.say(`${V.name} ${'♥'.repeat(this.villagers.hearts(n.id))}`, '또 할 얘기 있어?', opts);
    }
    n.talking = false;
  }
  async request(n) {
    const V = VILLAGERS[n.id];
    const pool = ['carrot', 'cabbage', 'egg', 'milk', 'fruit_apple', 'fish_crucian', ...(this.level >= 2 ? ['tomato', 'wool'] : [])];
    const req = this.villagers.requestFor(n.id, this.day, pool);
    if (req.done) return this.ui.say(V.name, '오늘 부탁은 벌써 들어줬잖아. 고마워!');
    const have = this.econ.count(req.item);
    if (have >= req.n) {
      const c = await this.ui.say(V.name, `${this.villagers.describeRequest(req)} 어? 가지고 있구나!`, [`${nameOf(req.item)} ${req.n}개 건네주기`, '다음에']);
      if (c !== 0) return;
      this.econ.take(req.item, req.n);
      const r = this.villagers.fulfill(n.id);
      this.econ.earn(r.reward); this.audio.play('coin');
      this.applyHeart(n.id, r);
      return this.ui.say(V.name, `${this.reactLine(n.id, 'thanks') || '정말 고마워!'} 약속한 ${r.reward}코인이야.`);
    }
    return this.ui.say(V.name, `${this.villagers.describeRequest(req)} (지금 ${have}/${req.n}개)`);
  }
  giftMenu(n) {
    const V = VILLAGERS[n.id];
    return new Promise((done) => {
      this.ui.openMenu({
        title: `${V.name}에게 선물`, onClose: done,
        build: () => {
          const inv = this.econ.inventory;
          const items = [...Object.entries(inv.crops), ...Object.entries(inv.products), ...Object.entries(inv.items).filter(([k]) => ITEMS[k]?.cat !== 'seed' && k !== 'paddy')].filter(([, v]) => v > 0);
          return { sub: `좋아하는 것: ${V.likes.map(nameOf).join(' · ')}`, empty: '선물할 게 없어요', items: items.map(([k, v]) => ({ icon: iconOf(k), label: nameOf(k), right: `× ${v}`, onPick: () => {
            const r = this.villagers.gift(n.id, k, this.day);
            this.ui.closeMenu();
            if (!r.ok) { this.ui.say(V.name, '선물은 하루에 하나면 충분해. 마음만 받을게!'); return; }
            this.econ.take(k, 1); this.audio.play(r.liked ? 'win' : 'pop');
            this.applyHeart(n.id, r);
            this.ui.say(V.name, (r.liked ? this.reactLine(n.id, 'liked') : this.reactLine(n.id, 'neutral')) || (r.liked ? `와! ${nameOf(k)}! 내가 제일 좋아하는 거야! ♥` : `${nameOf(k)}구나. 고마워!`));
          } })) };
        },
      });
    });
  }
  applyHeart(id, r) {
    if (!r?.rewards) return;
    for (const w of r.rewards) {
      if (w.money) this.econ.earn(w.money);
      if (w.seeds) for (const [k, v] of Object.entries(w.seeds)) this.econ.addSeeds(k, v);
      if (w.item) for (const [k, v] of Object.entries(w.item)) this.econ.addItem(k, v);
      this.ui.toast(`${VILLAGERS[id].name} 하트 ${w.hearts}! "${w.text}"`, 'heart');
    }
    if (r.heartUp) this.audio.play('levelup');
    this.report('hearts', Math.max(...Object.keys(VILLAGERS).map((k) => this.villagers.hearts(k))));
  }

  /* ── 논농사 ── */
  paddyInfo(i) {
    const acts = this.rice.actionsFor(i, this.econ.count('rice_seed') > 0);
    const a = acts[0];
    if (!a) return null;
    const p = this.rice.paddies[i];
    const lab = a.type === 'plant' ? `모내기 (볍씨 ${this.econ.count('rice_seed')})` : a.label;
    const st = p.state === 'growing' ? ` · ${RICE_STAGES[p.stage].name} ${Math.floor(p.progress * 100)}%` : '';
    return { label: lab + (a.type === 'check' ? '' : st), run: () => this.riceAct(i, a) };
  }
  riceAct(i, a) {
    const P = PADDIES[i], cx = P.x * T + 32, cy = P.y * T + 32;
    const R = this.rice;
    switch (a.type) {
      case 'till': R.till(i); this.audio.play('dig'); this.puff(cx, cy, 8); break;
      case 'flood': R.flood(i); this.audio.play('splash'); this.ui.toast('논에 물을 댔어요. 이제 모를 심어요', 'rice'); break;
      case 'need_seed': this.ui.toast('볍씨가 없어요. 장터에서 사 오세요', 'rice'); this.audio.play('bump', 0.3); break;
      case 'plant': if (!this.econ.useItem('rice_seed')) return; R.plant(i); this.audio.play('plant'); this.report('riceplant'); this.ui.toast('모내기 완료! 단계마다 알맞은 물 높이를 맞춰 주세요', 'rice'); break;
      case 'water': R.water(i); this.audio.play('water'); this.splash(cx, cy); break;
      case 'drain': R.drain(i); this.audio.play('splash', 0.5); this.ui.toast(`물을 뺐어요 (${R.paddies[i].water.toFixed(1)}cm)`, 'rain'); break;
      case 'weed': R.weed(i); this.econ.addItem('weed'); this.audio.play('dig'); this.report('weed'); break;
      case 'harvest': {
        const r = R.harvest(i); if (!r) return;
        this.riceBatches.push({ n: r.amount, q: r.quality });
        this.econ.addItem('paddy', r.amount);
        this.popIcon('rice', cx, cy - 10, Math.min(4, r.amount)); this.audio.play('harvest');
        this.ui.toast(`벼 ${r.amount}단! 예상 등급 ${'★'.repeat(RiceSim.grade(r.quality))} · 탈곡기에서 쌀로`, 'rice');
        break;
      }
      default: this.ui.toast(a.label, 'rice');
    }
  }
  splash(x, y) { for (let k = 0; k < 10; k++) this.parts.push({ kind: 'drop', x: x + (Math.random() - 0.5) * 50, y: y - 8, vx: 0, vy: 50 + Math.random() * 30, life: 0.45, decay: 1.8 }); }

  /* ── 탈곡: 연타로 드럼 속도를 초록 구간에 유지 (너무 빠르면 과열로 잠깐 멈춤) ── */
  async beginThresh() {
    const c = await this.ui.say('탈곡', `${THRESH_TIME}초 동안 E·Space 를 연타해서 드럼을 돌려요. 게이지를 초록 구간에 오래 둘수록 낟알이 잘 떨어져요. 끝까지 차면 과열!`, ['시작!', '다음에']);
    if (c !== 0) return;
    this.player.vx = this.player.vy = 0;
    this.threshing = { t: -1.2, gauge: 0, inBand: 0, jam: 0, grain: 0 }; // 앞 1.2초는 준비
    this.audio.play('click');
  }
  mash() {
    const th = this.threshing; if (!th || th.t < 0 || th.jam > 0) return;
    th.gauge = Math.min(1, th.gauge + 0.1); this.audio.play('click', 0.3);
    if (th.gauge >= 0.98) { th.jam = 0.8; th.gauge = 0.3; this.audio.play('bump', 0.7); }
  }
  threshTick(dt) {
    const th = this.threshing;
    th.t += dt;
    const ok = th.gauge >= THRESH_BAND[0] && th.gauge <= THRESH_BAND[1] && th.jam <= 0;
    if (th.t > 0) {
      if (th.jam > 0) th.jam -= dt;
      th.gauge = Math.max(0, th.gauge - dt * 0.45);
      if (ok) { th.inBand += dt; th.grain -= dt; if (th.grain <= 0) { th.grain = 0.1; for (let k = 0; k < 3; k++) this.parts.push({ kind: 'grain', x: 18 * T + 30 + Math.random() * 30, y: 5 * T + 10, vx: (Math.random() - 0.5) * 60, vy: -60 - Math.random() * 40, grav: 300, life: 0.6, decay: 1.6 }); } }
    }
    this.ui.meter({ title: '탈곡', time: th.t < 0 ? THRESH_TIME : THRESH_TIME - th.t, gauge: th.gauge, band: THRESH_BAND, ok, hot: th.jam > 0, text: th.t < 0 ? '준비…' : th.jam > 0 ? '과열! 잠깐 멈췄어요' : ok ? '좋아요! 그 속도 유지!' : th.gauge > THRESH_BAND[1] ? '너무 빨라요! 살살' : '더 빨리 연타!' });
    if (th.t >= THRESH_TIME) this.finishThresh();
  }
  finishThresh() {
    const th = this.threshing; this.threshing = null; this.ui.meter(null);
    const eff = th.inBand / THRESH_TIME / 0.75;
    const made = {};
    const batches = this.riceBatches.length ? this.riceBatches : [{ n: this.econ.count('paddy'), q: 50 }];
    for (const b of batches) { const gr = RiceSim.grade(b.q), n = thresh(b.n, eff); made[gr] = (made[gr] || 0) + n; this.econ.addItem(`rice_${gr}`, n); }
    this.econ.take('paddy', this.econ.count('paddy'));
    this.riceBatches = [];
    this.report('thresh'); this.audio.play('win');
    const score = Math.round(Math.min(1, eff) * 100), stars = score >= 90 ? 3 : score >= 70 ? 2 : score >= 40 ? 1 : 0;
    this.ui.say('탈곡 완료', `${'★'.repeat(stars)}${'☆'.repeat(3 - stars)} 효율 ${score}% · ${Object.entries(made).map(([g, n]) => `${ITEMS['rice_' + g].name} × ${n}`).join(', ')} · 논농사 숙련도 Lv.${this.rice.skillLevel}`);
  }

  /* ── 장터 ── */
  shop(n) {
    if (n) { n.talking = true; n.a.dir = dirOf(this.player.x - n.a.x, this.player.y - n.a.y); }
    const e = this.econ;
    this.ui.openMenu({
      title: '유니코 장터', tabs: [{ id: 'buy', label: '사기' }, { id: 'sell', label: '팔기' }], tab: 'buy',
      onClose: () => { if (n) n.talking = false; },
      build: (tab) => {
        const se = this.season;
        const sub = `<b>${se.name}</b> ${se.crops.length ? `제철: ${se.crops.map((c) => CROPS[c].name).join('·')} (빨리 자라고 10% 비싸게)` : '겨울: 바깥 밭이 천천히 자라요'} · ${e.festival ? '🎉 ' + e.festival.name + ' · ' : ''}${e.event ? '📢 ' + e.event.name + ' · ' : ''}가진 돈 ${e.money.toLocaleString()}코인`;
        if (tab === 'buy') {
          const items = Object.keys(CROPS).map((k) => {
            const C = CROPS[k], lock = C.unlockLevel > this.level;
            return { icon: k, label: `${C.name} 씨앗${isInSeason(this.season, k) ? ' · 제철' : ''}${lock ? ` (Lv.${C.unlockLevel})` : ''}`, right: `${C.seedPrice} · 보유 ${e.inventory.seeds[k] || 0}`, disabled: lock || e.money < C.seedPrice, onPick: () => { if (e.buySeed(k)) { this.audio.play('coin'); } } };
          });
          items.push({ icon: 'rice', label: '볍씨 (논에 모내기)', right: `${ITEMS.rice_seed.price} · 보유 ${e.inventory.items.rice_seed || 0}`, disabled: e.money < ITEMS.rice_seed.price, onPick: () => e.buyItem('rice_seed') && this.audio.play('coin') });
          items.push({ icon: 'feed', label: '가축 사료', right: `${FEED_PRICE} · 보유 ${e.inventory.feed}`, disabled: e.money < FEED_PRICE, onPick: () => e.buyFeed() && this.audio.play('coin') });
          items.push({ icon: 'treat', label: '강아지 간식', right: `${ITEMS.pet_treat.price} · 보유 ${e.inventory.items.pet_treat || 0}`, disabled: e.money < ITEMS.pet_treat.price, onPick: () => e.buyItem('pet_treat') && this.audio.play('coin') });
          items.push({ icon: 'seed', label: `쑥 향주머니 (${this.enc.repel ? `남은 ${this.enc.repel}칸 · ` : ''}한동안 풀숲에서 야생 동물이 안 나옴)`, right: `${REPEL_PRICE}`, disabled: e.money < REPEL_PRICE, onPick: () => this.buyRepel() });
          items.push({ icon: 'compost', label: '퇴비 (심을 때 자동)', right: `${ITEMS.compost.price} · 보유 ${e.inventory.items.compost || 0}`, disabled: e.money < ITEMS.compost.price, onPick: () => e.buyItem('compost') && this.audio.play('coin') });
          return { sub, items };
        }
        const inv = e.inventory;
        const list = [...Object.entries(inv.crops), ...Object.entries(inv.products), ...Object.entries(inv.items).filter(([k]) => ITEMS[k]?.cat !== 'seed' && k !== 'paddy')].filter(([, v]) => v > 0);
        const items = list.map(([k, v]) => {
          const pr = e.sellPrice(k), tr = e.prices[k]?.trend;
          return { icon: iconOf(k), label: `${nameOf(k)} × ${v}`, right: `${pr}${tr > 0 ? ' ▲' : tr < 0 ? ' ▼' : ''}`, onPick: () => { const got = e.sell(k, 1); if (got) { this.audio.play('coin'); this.report('sell'); this.festOnSale(got); this.coinBurst(got); } } };
        });
        if (items.length) items.unshift({ icon: 'coin', label: '전부 팔기', right: `+${list.reduce((s, [k, v]) => s + e.sellPrice(k) * v, 0)}`, onPick: () => { const cnt = list.reduce((s, [, v]) => s + v, 0); const got = e.sellAll(); if (got) { this.audio.play('coin'); this.report('sell', cnt); this.festOnSale(got); this.coinBurst(got); this.ui.toast(`${got.toLocaleString()}코인을 벌었어요`, 'coin'); } } });
        return { sub, items, empty: '팔 물건이 없어요. 밭과 목장에서 거둬 오세요' };
      },
    });
  }

  /* ── 반려견 ── */
  async dogMenu() {
    const P = this.pet;
    if (P.found) {
      const f = P.take(); this.dogBubble = null;
      if (f.type === 'coin') { this.econ.earn(f.n); this.ui.toast(`${josaW(P.name, '이/가')} ${f.n}코인을 물어 왔어요!`, 'coin'); }
      else if (f.type === 'seed') { const k = this.unlockedCrops()[Math.floor(Math.random() * this.unlockedCrops().length)]; this.econ.addSeeds(k, 2); this.ui.toast(`${CROPS[k].name} 씨앗 2개를 찾았어요!`, k); }
      else { this.econ.addItem('fruit_apple'); this.ui.toast('사과를 하나 물어 왔어요!', 'tomato'); }
      this.audio.play('coin');
      return;
    }
    const treats = this.econ.inventory.items.pet_treat || 0;
    const tricks = TRICKS.filter((t) => P.unlocked(t.id));
    const opts = ['쓰다듬기', `간식 주기 (${treats})`, ...(tricks.length ? ['재주 부려 봐!'] : []), '그만'];
    const c = await this.ui.say(`${P.name} ${'♥'.repeat(P.hearts)}`, `배부름 ${Math.round(P.hunger)} · ${P.mood === 'hungry' ? '배고파 보여요…' : P.mood === 'happy' ? '꼬리를 신나게 흔들어요!' : '얌전히 앉아 있어요.'}`, opts);
    this.dog.dir = dirOf(this.player.x - this.dog.x, this.player.y - this.dog.y);
    if (c === 0) { const g = P.pet(); this.dogBubble = 'heart'; setTimeout(() => (this.dogBubble = null), 1500); this.audio.play('bark'); if (!g) this.ui.toast('방금 쓰다듬었어요. 조금 있다가 또!', 'heart'); }
    else if (c === 1) {
      if (!treats) { this.ui.toast('간식이 없어요 (장터)', 'treat'); return; }
      if (!P.feed('treat')) { this.ui.toast('배불러서 안 먹는대요', 'treat'); return; }
      this.econ.useItem('pet_treat'); this.audio.play('pop'); this.dogBubble = 'note'; setTimeout(() => (this.dogBubble = null), 1500); this.report('petfeed');
    } else if (c === 2 && tricks.length) {
      const t = tricks[Math.floor(Math.random() * tricks.length)];
      this.dogTrick = { id: t.id, t: 1.4 }; this.dogBubble = 'note'; setTimeout(() => (this.dogBubble = null), 1400);
      this.ui.toast(`${P.name}: ${t.name}!`, 'star'); this.audio.play('bark');
    }
  }

  /* ── 낚시 ── */
  cast(x, y) {
    const p = this.player;
    // 찌는 바라보는 쪽으로 물 안쪽 2칸까지
    const [dx, dy] = DIRS[p.dir];
    let bx = x, by = y;
    if (this.isWater(x + dx, y + dy)) { bx += dx; by += dy; }
    const lake = this.isLakeTile(bx, by);
    this.fishing.cast(this.castOpts(lake));
    p.vx = p.vy = 0; this.path = null;
    this.fish = { lake, state: 'waiting', bx: bx * T + 16, by: by * T + 18, dip: 0, t: 0, castT: 0 };
    this.audio.play('shoo', 0.4); // 휙 (첨벙은 찌가 물에 닿을 때)
  }
  fishTick(dt) {
    const f = this.fish; f.t += dt;
    if (f.dip > 0) f.dip -= dt;
    const ev = this.fishing.tick(dt);
    if (ev === 'nibble') { f.dip = 0.18; this.audio.play('pop', 0.5); }
    if (ev === 'bite') { f.state = 'bite'; f.dip = 0.75; this.audio.play('splash', 0.8); }
    if (ev === 'escaped') { this.fish = null; this.ui.toast('앗, 놓쳤어요…', 'fish'); }
  }
  reel() {
    const r = this.fishing.reel();
    const f = this.fish; this.fish = null;
    if (r.ok) {
      if (this.landFish(r, f.lake)) { this.fishFight = f; return; }
      this.startAct('pull', { ok: true });
      this.catchFish(r.fish, r.size, f.lake);
    } else { this.startAct('pull', { ok: false }); this.ui.toast(r.early ? '너무 빨리 당겼어요. 찌가 쑥 들어갈 때!' : '놓쳤어요…', 'fish'); }
    void f;
  }
  cancelFish() { this.fish = null; this.fishing.reset(); }

  /* ── 메뉴 ── */
  bag() {
    this.ui.openMenu({
      title: '가방', tabs: [{ id: 'all', label: '수확물' }, { id: 'seed', label: '씨앗·도구' }], tab: 'all',
      build: (tab) => {
        const inv = this.econ.inventory;
        if (tab === 'seed') {
          const items = Object.keys(CROPS).filter((k) => CROPS[k].unlockLevel <= this.level).map((k) => ({ icon: k, label: `${CROPS[k].name} 씨앗${k === this.seed ? ' (선택됨)' : ''}`, right: `× ${inv.seeds[k] || 0}`, onPick: () => { this.seed = k; } }));
          items.push({ icon: 'feed', label: '가축 사료', right: `× ${inv.feed}`, onPick: () => {} });
          for (const k of ['rice_seed', 'pet_treat', 'compost', 'weed']) if (inv.items[k]) items.push({ icon: iconOf(k), label: nameOf(k), right: `× ${inv.items[k]}`, onPick: () => {} });
          return { sub: '씨앗을 고르면 밭에 심을 씨앗이 바뀌어요', items };
        }
        const list = [...Object.entries(inv.crops), ...Object.entries(inv.products), ...Object.entries(inv.items).filter(([k]) => ITEMS[k]?.cat !== 'seed')].filter(([, v]) => v > 0);
        return { sub: `도감 ${Object.keys(this.book.entries).length}종 · 밭 Lv.${this.farm.level} · 목장 Lv.${this.ranch.level}`, empty: '아직 거둔 게 없어요', items: list.map(([k, v]) => ({ icon: iconOf(k), label: nameOf(k), right: `× ${v}`, onPick: () => {} })) };
      },
    });
  }
  questMenu() {
    this.ui.openMenu({
      title: `퀘스트 · Lv.${this.level}`, tabs: [{ id: 'quest', label: '퀘스트' }, { id: 'season', label: `${this.season.name} 도전${this.challenges.claimable ? ` ${this.challenges.claimable}` : ''}` }], tab: this.challenges.claimable && !this.quests.active().some((q) => q.complete && SUPPORTED.has(q.event)) ? 'season' : 'quest',
      build: (tab) => {
        if (tab === 'season') return { sub: this.challengeSub(), items: this.challengeMenuItems() };
        const qs = this.quests.active().filter((q) => SUPPORTED.has(q.event));
        return { sub: `경험치 ${this.quests.xp} / ${this.quests.nextXp}`, empty: '모든 퀘스트를 끝냈어요!', items: qs.map((q) => ({ icon: q.complete ? 'star' : 'quest', label: `${q.title} — ${q.desc}`, right: q.complete ? '받기!' : `${q.count}/${q.goal}`, disabled: !q.complete, onPick: () => {
          const r = this.quests.claim(q.id); if (!r) return;
          this.econ.earn(r.reward.money); this.audio.play('coin'); this.coinBurst(r.reward.money);
          this.ui.toast(`보상 ${r.reward.money}코인 · ${r.reward.xp}XP`, 'coin');
          if (r.levelUp) this.levelUpCard(r.from, r.level);
          this._townDirty = true;
        } })) };
      },
    });
  }
  cycleSeed() { const list = this.unlockedCrops(); this.seed = list[(list.indexOf(this.seed) + 1) % list.length]; this.audio.play('click'); }

  villagerName(id) { return VILLAGERS[id]?.name; }
  villagerStartle(id) { const sp = VILLAGERS[id]?.species && SPECIES[VILLAGERS[id].species]; return sp?.startle?.[0]; }
  /** 지금 계절 (7일마다 봄 → 여름 → 가을 → 겨울) */
  get season() { if (this._seaDay !== this.day) { this._seaDay = this.day; this._sea = seasonOf(this.day); } return this._sea; }
  hudState() {
    const h = Math.floor(this.time * 24), m = Math.floor((this.time * 24 - h) * 6) * 10;
    const qs = this.quests.active().filter((q) => SUPPORTED.has(q.event));
    return {
      season: this.season, day: this.day, clock: `${h < 12 ? '오전' : '오후'} ${((h + 11) % 12) + 1}:${String(m).padStart(2, '0')}`, night: this.night > 0.5, raining: this.raining, festival: !!this.econ.festival,
      money: this.econ.money, level: this.level, stars: this.townStars || 0, bike: this.biking ? 'on' : this.flags.bikeOwned ? 'own' : '', quest: qs[0], seed: { id: this.seed, name: CROPS[this.seed].name, n: this.econ.inventory.seeds[this.seed] || 0 },
      sound: !this.audio.enabled ? '✕' : this.audio.musicOn ? '♪' : '♩',
    };
  }

  /* ─────────── 렌더러에 넘기는 것 ─────────── */
  cameraFocus(dt = 1 / 60) {
    const p = this.player;
    // 가는 쪽 미리 보기: 속도를 그대로 쓰지 않고 천천히 따라가는 벡터로 (방향이 바뀌어도 카메라가 휘청이지 않게)
    // 누른 곳으로 걸어갈 때는 조금 덜 앞서 봄
    this.look ||= { x: 0, y: 0 };
    const auto = !!this.path;
    const la = 1 - Math.exp(-2.4 * dt);
    this.look.x += (p.vx * (auto ? 0.16 : 0.26) - this.look.x) * la;
    this.look.y += (p.vy * (auto ? 0.12 : 0.2) - this.look.y) * la;
    let tx = p.wx + this.look.x, ty = p.wy - 16 + this.look.y;
    if (this.pano) { const f = this.panoFocus(); tx = f.x; ty = f.y; }
    if (!this.cam || Math.hypot(tx - this.cam.x, ty - this.cam.y) > 400) { this.cam = { x: tx, y: ty }; this.look.x = this.look.y = 0; }
    const a = 1 - Math.exp(-5 * dt);
    this.cam.x += (tx - this.cam.x) * a; this.cam.y += (ty - this.cam.y) * a;
    return this.cam;
  }
  takeParticles() { const p = this.parts; this.parts = []; return p; }
  extraLights() {
    const L = [{ x: this.player.wx, y: this.player.wy - 16, r: 56, c: [150, 160, 210], k: 0.55 }];
    return L.concat(this.decorLights(), this.festLights());
  }
  drawEntities() {
    const S = this.S, out = [];
    const p = this.player;
    this.pushRideDrawables(out);
    if (this.tr.driving) return out.concat(this.drawOthers());
    if (this.swimming) {
      // 헤엄: 상반신만 물 위로, 개헤엄 하듯 좌우로 까딱 · 잠수 중에는 안 보임
      if (!this.diving) {
        const bob = Math.round(Math.sin(this.swimT * 5) * 1), sway = p.speed > 10 ? (Math.floor(this.swimT * 6) % 2 ? 1 : 3) : 0;
        out.push({ img: S.char('player', { scarf: 'scarf' }, p.dir, sway), x: p.wx - 20, y: p.wy - 50 + 16 + bob, sh: 34, sy: p.wy, player: true });
      }
      return out.concat(this.drawOthers());
    }
    // 자전거 (포켓몬처럼 탄 모습 4방향 × 페달 4프레임) · 타고 내릴 때 폴짝
    const hop = this.bikeHop ? Math.round(Math.sin(Math.min(1, this.bikeHop.t / 0.28) * Math.PI) * 12) : 0;
    if (this.biking) {
      const img = S.bikeRider(p.dir, this.bikeFrame());
      out.push({ img, x: p.wx - 24, y: p.wy - 58 - hop, sy: p.wy, shadow: 'm', sx: p.wx, shy: p.wy - 1, player: true, bubble: this.bellT > 0 ? 'note' : this.wildBang ? '!' : null });
      return out.concat(this.drawOthers());
    }
    const busyHands = this.fish || this.fight || this.act;
    const pImg = S.char('player', { scarf: 'scarf' }, p.dir, busyHands ? 0 : p.frame);
    const body = this.actBody();
    this.pushActDrawables(out);
    out.push({ img: pImg, x: p.wx - 20 + body.dx, y: p.wy - 50 + body.dy - hop, sy: p.wy, shadow: 'm', sx: p.wx, shy: p.wy - 1, player: true, bubble: this.fish?.state === 'bite' || this.wildBang ? '!' : null });
    return out.concat(this.drawOthers());
  }
  drawOthers() {
    const S = this.S, out = [];
    this.drawPests(out);
    this.pushDecorDrawables(out);
    this.pushFestDrawables(out);
    this.pushGrassDrawables(out);
    // 스마트팜 드론 (비닐하우스 위를 천천히 돎)
    { const t = performance.now() / 1000, cx = (59 + 4) * T, cy = (17 - 2) * T; const dx = cx + Math.cos(t * 0.4) * 150, dy = cy + Math.sin(t * 0.4) * 60; out.push({ img: S.drone[Math.floor(t * 20) % 2], x: dx - 15, y: dy - 60 + Math.sin(t * 2) * 3, sy: dy + 200, shadow: 's', sx: dx, shy: dy + 10 }); }
    // 반려견
    const d = this.dog;
    let dimg = S.shiba[d.dir][d.moving ? Math.floor(d.dist / 11) % 2 : 0];
    let jump = 0;
    if (this.dogTrick) { this.dogTrick.t -= 1 / 60; const tt = this.dogTrick.t; if (this.dogTrick.id === 'spin') dimg = S.shiba[['down', 'right', 'up', 'left'][Math.floor(tt * 12) % 4]][0]; if (this.dogTrick.id === 'jump' || this.dogTrick.id === 'dance') jump = Math.abs(Math.sin(tt * 9)) * 8; if (tt <= 0) this.dogTrick = null; }
    out.push({ img: dimg, x: d.wx - 16, y: d.wy - 25 - Math.round(jump), sy: d.wy - 1, shadow: 's', sx: d.wx, shy: d.wy, bubble: this.dogBubble });
    // 주민
    for (const n of this.npcs) {
      const sp = VILLAGERS[n.id]?.species;
      const img = sp ? S.villager(sp, n.a.dir, n.a.frame) : S.char(n.id, n.look, n.a.dir, n.a.frame);
      const st = n.startleUntil > performance.now() ? (n.startleUntil - performance.now()) / 900 : 0; // 펄쩍 (높이 0→8→0, 부르르)
      const jump = st ? Math.round(Math.sin(st * Math.PI) * 8) : 0, shiver = st ? Math.round(Math.sin(st * 60)) : 0;
      out.push({ img, x: n.a.wx - 20 + shiver, y: n.a.wy - 50 - jump, sy: n.a.wy, shadow: 'm', sx: n.a.wx, shy: n.a.wy - 1, bubble: st ? '!' : this.npcAsleep(n) && !n.talking ? 'zz' : n.talking ? 'dots' : !this.villagers.state[n.id] ? null : this.villagers.state[n.id].request && !this.villagers.state[n.id].request.done && this.villagers.state[n.id].request.day === this.day ? null : (this.villagers.state[n.id].lastTalk !== this.day && Math.floor(performance.now() / 1600) % 3 === 0 ? '?' : null) });
    }
    // 가축
    const sleeping = this.night > 0.7;
    for (const v of this.animals) {
      const a = v.sim, set = S.animal[a.type];
      const baby = this.ranch.isBaby(a);
      const pose = baby ? (v.a.moving && v.a.t < 0.5 ? 'baby1' : 'baby0') : v.eat > 0 || sleeping ? 'eat' : v.a.moving && v.a.t < 0.5 ? 'f1' : 'f0';
      const img = set[pose][v.face];
      const off = a.type === 'cow' ? [24, 35] : a.type === 'sheep' ? [20, 31] : [11, 20];
      const act = this.ranch.actionFor(a, this.day);
      const bub = sleeping ? 'zz' : a.product ? 'heart' : act.type === 'feed' ? 'dots' : null;
      out.push({ img, x: v.a.wx - off[0], y: v.a.wy - off[1], sy: v.a.wy, shadow: a.type === 'chicken' ? 's' : 'l', sx: v.a.wx, shy: v.a.wy - 1, bubble: bub });
    }
    return out;
  }
  /** 낚싯줄·찌 */
  drawOverlay(g, camX, camY, t) {
    this.drawWater(g, camX, camY, t);
    this.drawBugs(g, camX, camY, t);
    this.drawFestOverlay(g, camX, camY, t);
    const f = this.fish || (this.fight && this.fishFight), p = this.player;
    if (!f) return;
    // 힘겨루기 중에는 찌가 물속으로 끌려 들어갔다 나왔다 함
    const dip = this.fight ? (this.fight.sim.surging ? 4 : 2) + Math.round(Math.sin(t * 20)) : f.dip > 0 ? (f.state === 'bite' ? 3 : 1) : Math.round(Math.sin(t * 3) * 0.6);
    const fly = this.bobberPos(f);
    const bx = Math.round((fly ? fly.x : f.bx) - camX), by = Math.round((fly ? fly.y : f.by) - camY) + (fly ? 0 : dip);
    const tip = this._rodTip;
    const hx = tip ? Math.round(tip[0] - camX) : Math.round(p.wx - camX + (p.dir === 'left' ? -14 : p.dir === 'right' ? 14 : 8)), hy = tip ? Math.round(tip[1] - camY) : Math.round(p.wy - camY - 30);
    // 낚싯대 끝 → 찌: 기다릴 땐 축 처지고, 물면 팽팽
    const pose = this.rodPose();
    const sag = fly ? 4 : pose ? pose.sag : 10;
    const n = Math.max(8, Math.ceil(Math.hypot(bx - hx, by - hy) / 2));
    g.fillStyle = this.fight || f.state === 'bite' ? 'rgba(255,255,255,0.9)' : 'rgba(240,240,255,0.7)';
    for (let k = 0; k <= n; k++) { const u = k / n; const x = hx + (bx - hx) * u, y = hy + (by - hy) * u + Math.sin(u * Math.PI) * sag; g.fillRect(Math.round(x), Math.round(y), 1, 1); }
    g.drawImage(this.S.bobber, bx - 4, by - 8);
    if (fly) return;
    // 물면 찌 둘레로 물결이 퍼짐
    if (f.state === 'bite' || this.fight) { const r = 3 + ((t * 10) % 6); g.fillStyle = 'rgba(220,245,255,0.6)'; for (let k = 0; k < 12; k++) { const a = (k / 12) * Math.PI * 2; g.fillRect(Math.round(bx + Math.cos(a) * r * 1.6), Math.round(by + 1 + Math.sin(a) * r * 0.6), 1, 1); } }
    if (f.dip > 0 || Math.floor(t * 2) % 2) { g.fillStyle = 'rgba(220,245,255,0.8)'; g.fillRect(bx - 5, by + 1, 3, 1); g.fillRect(bx + 3, by + 1, 3, 1); }
  }
  drawGlow(g, gg, camX, camY, t, night) {
    // 밤: 반딧불이
    if (night < 0.5) return;
    for (let k = 0; k < 14; k++) {
      const x = ((k * 397) % (MW * T)) + Math.sin(t * 0.7 + k) * 30, y = ((k * 211) % (MH * T)) + Math.cos(t * 0.5 + k * 2) * 20;
      const sx = Math.round(x - camX), sy = Math.round(y - camY);
      if (sx < 0 || sy < 0 || sx > 4000 || sy > 4000) continue;
      if (Math.sin(t * 2 + k * 1.3) < 0) continue;
      g.fillStyle = '#e8ff90'; g.fillRect(sx, sy, 1, 1); gg.fillStyle = '#c8f050'; gg.fillRect(sx - 1, sy - 1, 3, 3);
    }
  }
}

/** 주민 인사말 (성격별) */

Object.assign(Game.prototype, RegionMethods);
Object.assign(Game.prototype, CraftMethods);
Object.assign(Game.prototype, PestMethods);
Game.prototype.startBattle = function (p) {
  if (this.battle) return;
  p.inBattle = true;
  this.player.vx = this.player.vy = 0; this.path = null; this.held = [];
  this.battle = new Battle(this, p);
};

/* ─────────── 유니코 집 안 ─────────── */
Object.defineProperty(Game.prototype, 'indoors', { get() { return this.player.y >= OUT; } });
Game.prototype.teleport = async function (tx, ty, dir) {
  this.doorBusy = true;
  this.audio.play('click');
  this.ui.fade(true);
  await new Promise((r) => setTimeout(r, 420));
  this.player.place(tx, ty); this.player.dir = dir; this.player.vx = this.player.vy = 0;
  this.dog.place(tx + 1, ty); this.trail = []; this.cam = null; this.path = null; this.held = [];
  this.ui.fade(false);
  setTimeout(() => (this.doorBusy = false), 300);
};
Game.prototype.enterHome = function () { this.teleport(HOME.spawn.x, HOME.spawn.y - 1, 'up'); };
Game.prototype.exitHome = function () { this.teleport(HOME.outDoor.x, HOME.outDoor.y, 'down'); };
Game.prototype.homeTarget = function (o) {
  switch (o.type) {
    case 'bed': return { label: '침대에서 자기 (다음 날 아침)', run: () => this.house() };
    case 'shelf': return { label: `책장 · 도감 (${Object.keys(this.book.entries).length}종)`, run: () => this.bookMenu() };
    case 'calendar': return { label: '달력 보기', run: () => this.calendar() };
    case 'kitchen': return { label: '부엌 · 콩이 간식 만들기', run: () => this.kitchenMenu() };
    case 'window': return { label: '창밖 보기', run: () => this.ui.say('', this.night > 0.5 ? '창밖에 별이 반짝이고 반딧불이가 날아다녀요.' : this.raining ? '빗방울이 창을 톡톡 두드려요. 밭에 물이 저절로 차겠어요.' : '햇살 아래 마을 나무가 바람에 살랑여요.') };
    case 'table': return { label: '식탁', run: () => this.ui.say('', `식탁 위에 갓 구운 옥수수와 토마토가 있어요. 오늘은 ${this.day}일째 농장 일기!`) };
    case 'plant': return { label: '화분', run: () => this.ui.say('', '작은 화분이 무럭무럭 자라고 있어요.') };
    case 'floorlamp': return { label: '스탠드', run: () => this.ui.say('', '따뜻한 불빛이 방을 밝혀요.') };
  }
  return undefined;
};
Game.prototype.calendar = function () {
  const toFest = 7 - (this.day % 7 || 7);
  const e = this.econ;
  this.ui.say('달력', `오늘은 ${this.day}일째. ${e.festival ? '오늘은 유니코 수확 축제! 모든 농산물이 1.3배예요.' : toFest === 0 ? '' : `다음 수확 축제까지 ${toFest}일 남았어요.`} 날씨: ${this.raining ? '비' : '맑음'}. ${e.event ? `장터 소식: ${e.event.name}` : '장터 시세는 평범해요.'} 레벨 ${this.level} · 밭 Lv.${this.farm.level} · 목장 Lv.${this.ranch.level} · 논 Lv.${this.rice.skillLevel}`);
};
Game.prototype.bookMenu = function () {
  this.ui.openMenu({
    title: '도감', tabs: BOOK_CATS.map((c) => ({ id: c, label: CATEGORY_NAMES[c] })), tab: BOOK_CATS[0],
    build: (tab) => {
      const all = itemsOf(tab), got = all.filter((k) => this.book.entries[k]).length;
      return {
        sub: `${CATEGORY_NAMES[tab]} ${got}/${all.length}종 · 다 모으면 보상!`,
        items: all.map((k) => { const en = this.book.entries[k]; return { icon: en ? iconOf(k) : 'quest', label: en ? nameOf(k) : '???', right: en ? `${en.count}번${en.best ? ` · 최대 ${en.best}cm` : ''}` : '아직 못 봤어요', disabled: !en, onPick: () => {} }; }),
      };
    },
  });
};
Game.prototype.kitchenMenu = function () {
  const e = this.econ;
  this.ui.openMenu({
    title: '부엌',
    build: () => {
      const items = Object.keys(CROPS).filter((k) => (e.inventory.crops[k] || 0) > 0).map((k) => ({ icon: k, label: `${CROPS[k].name} 1개로 강아지 간식 2개 만들기`, right: `가진 것 ${e.inventory.crops[k]}`, onPick: () => { if (!e.take(k, 1)) return; e.addItem('pet_treat', 2); this.audio.play('plant'); this.ui.toast('강아지 간식 2개를 만들었어요! 콩이가 꼬리를 흔들어요', 'treat'); } }));
      return { sub: `작물로 콩이 간식을 만들어요 · 지금 간식 ${e.inventory.items.pet_treat || 0}개`, empty: '작물이 없어요. 밭에서 거둬 오세요', items };
    },
  });
};
Object.assign(Game.prototype, BugMethods);
Object.assign(Game.prototype, ActionMethods);
Object.assign(Game.prototype, RideMethods);
Object.assign(Game.prototype, FestivalMethods);
Object.assign(Game.prototype, ProgressMethods);
Object.assign(Game.prototype, EncounterMethods);
Object.assign(Game.prototype, BikeMethods);
Object.assign(Game.prototype, DecorMethods);
/** 도감: 종 수 퀘스트 + 카테고리 완성 보상 (3D 판과 같은 Collection) */
Game.prototype.checkBook = function () {
  this.report('book', Object.keys(this.book.entries).length);
  for (const r of this.book.claimCompletions()) { this.econ.earn(r.money); this.audio.play('levelup'); this.ui.toast(`${CATEGORY_NAMES[r.cat]} 도감 완성! 보상 ${r.money}코인`, 'star'); }
};

/** 대화창 얼굴: 말하는 이름으로 캐릭터를 찾아 머리 부분만 크게 잘라 씀 */
Game.prototype.setupPortraits = function () {
  const looks = new Map();
  for (const n of NPCS) {
    if (VILLAGERS[n.id]) looks.set(VILLAGERS[n.id].name, VILLAGERS[n.id].species ? { species: VILLAGERS[n.id].species } : n.look);
    if (n.koat === 'desk') { looks.set('안내데스크', n.look); looks.set('안내데스크 (기획운영본부)', n.look); }
  }
  this.portraitLooks = looks;
  const cache = new Map();
  this.ui.portraitFor = (name) => {
    const key = String(name).replace(/\s*[♥]+$/, '').trim();
    let look = looks.get(key);
    if (!look) {
      const booth = this.npcs.find((n) => typeof n.koat === 'number' && this.boothName?.(n.koat) === key);
      if (booth) look = booth.look;
    }
    if (!look && key === this.pet?.name) look = 'dog';
    if (!look && key === '유니코') look = {};
    if (!look) return null;
    if (cache.has(key)) return cache.get(key);
    const src = look === 'dog' ? this.S.shiba.down[0] : look.species ? this.S.villager(look.species, 'down', 0) : this.S.char('npc:' + key, look, 'down', 0);
    const box = look === 'dog' ? [0, 0, src.width, src.height] : [4, 2, 32, 32];
    const k = 3, c = document.createElement('canvas');
    c.width = c.height = 32 * k;
    const g = c.getContext('2d'); g.imageSmoothingEnabled = false;
    const sc = Math.min(32 / box[2], 32 / box[3]);
    const w = box[2] * sc * k, h = box[3] * sc * k;
    g.drawImage(src, box[0], box[1], box[2], box[3], (c.width - w) / 2, c.height - h, w, h);
    const url = c.toDataURL();
    cache.set(key, url);
    return url;
  };
};
