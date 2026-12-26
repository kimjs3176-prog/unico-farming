import { cloneMaterial } from '../surface.js';
import { josa } from '../sim/josa.js';
import * as THREE from 'three';
import { HILLS, CHESTS, heightAt, normalAt } from '../terrain.js';
import { CROPS } from '../sim/crops.js';
import { ITEMS } from '../sim/items.js';
import { reward } from '../reward.js';
import { Postcards, POSTCARD_TOTAL } from '../sim/postcards.js';
import { seasonOf } from '../sim/season.js';
import { lookoutPennant } from './lookout_art.js';
import { ForageSim, FORAGE_SPOTS, SEASON_FORAGE, FORAGE_XP } from '../sim/forage.js';

/** 전망 데크를 묻는 깊이: 널판 윗면(0.21m)이 땅에서 4cm 만 올라오게 (서면 다리가 널판에 묻히던 것) */
const DECK_SINK = 0.17;
const UP = new THREE.Vector3(0, 1, 0);

/**
 * 언덕 탐험: 꼭대기 전망대(처음 오르면 파노라마 연출 + 보상), 비탈의 숨은 보물 상자(하루 한 번)
 */
export class ExploreView {
  constructor(game) {
    this.game = game;
    const W = game.world;
    this.seen = {};   // 전망대 id → true
    this.opened = {}; // 상자 id → 연 날
    this.t = 0;
    this.postcards = new Postcards();
    // 전망대: 나무 데크 + 벤치 + 이름 표지판
    this.lookouts = HILLS.map((H) => {
      const L = H.lookout;
      W.place('dock', L.x, L.z, L.rot, 0.75, { collide: false, dynamic: true }).position.y -= DECK_SINK;
      const fx = Math.sin(L.rot), fz = Math.cos(L.rot);
      W.place('bench', L.x - fx * 0.9, L.z - fz * 0.9, L.rot + Math.PI, 1, { r: 0.6 });
      const sign = W.place('sign', L.x + fz * 2.2, L.z - fx * 2.2, L.rot, 1, { collide: false, dynamic: true });
      W.signText(sign, `⛰️ ${H.name}`, '전망대 · 계절 풍경 엽서');
      const flag = lookoutPennant(H.id);
      const px = L.x - fz * 2.15, pz = L.z + fx * 2.15;
      flag.position.set(px, heightAt(px, pz), pz);
      flag.rotation.y = L.rot;
      W.scene.add(flag);
      return { H, x: L.x, z: L.z };
    });
    // 보물 상자: 나무 상자 + 금빛 띠, 근처에 오면 반짝
    this.chests = CHESTS.map((c) => {
      const m = game.assets.clone('crate');
      m.traverse((o) => { if (o.isMesh) { o.material = cloneMaterial(o.material); o.material.color.multiply(new THREE.Color(0xffe0a0)); o.material.emissive = new THREE.Color(0x553300); o.material.emissiveIntensity = 0.25; } });
      m.scale.setScalar(0.8);
      m.position.set(c.x, heightAt(c.x, c.z) - 0.09, c.z);
      m.quaternion.setFromUnitVectors(UP, new THREE.Vector3(...normalAt(c.x, c.z, 0.5))); // 비탈에 맞춰 기울임 (수평으로 두면 반이 묻힘)
      m.rotateY((c.x * 7 + c.z * 3) % 6.28);
      W.scene.add(m);
      return { ...c, m, glint: Math.random() * 3 };
    });
    // 확장 외곽 계절 채집 스팟: 공유 지오메트리·재질 (계절 바뀌면 색 자동 갱신)
    this.forage = new ForageSim();
    this._forageLeafMat = new THREE.MeshStandardMaterial({ color: SEASON_FORAGE.spring.color, roughness: 0.85 });
    this._forageTopMat = new THREE.MeshStandardMaterial({ color: SEASON_FORAGE.spring.accent, roughness: 0.55, emissive: 0x2a1f10, emissiveIntensity: 0.2 });
    const leafGeo = new THREE.ConeGeometry(0.24, 0.34, 6);
    const topGeo = new THREE.SphereGeometry(0.14, 8, 6);
    this._forageSeason = null;
    this.forages = FORAGE_SPOTS.map((f, idx) => {
      const g2 = new THREE.Group();
      const base = new THREE.Mesh(leafGeo, this._forageLeafMat);
      base.position.y = 0.17;
      const top = new THREE.Mesh(topGeo, this._forageTopMat);
      top.position.y = 0.34;
      top.scale.set(1.15, 0.8, 1.15);
      g2.add(base, top);
      g2.position.set(f.x, heightAt(f.x, f.z), f.z);
      g2.rotation.y = idx * 1.1;
      W.scene.add(g2);
      return { ...f, m: g2, glint: Math.random() * 3 };
    });
  }

  toJSON() {
    const out = { seen: this.seen, opened: this.opened, postcards: this.postcards.toJSON() };
    const fg = this.forage?.toJSON();
    if (fg && Object.keys(fg).length) out.forage = fg;
    return out;
  }
  load(s) {
    if (!s) return;
    this.seen = s.seen || {};
    this.opened = s.opened || {};
    this.postcards.load(s.postcards);
    this.forage?.load(s.forage);
  }

  available(c) { return this.opened[c.id] !== this.game.world.day; }

  update(dt, pp) {
    this.t += dt;
    let best = null;
    const day = this.game.world.day, seasonId = seasonOf(day).id;
    for (const c of this.chests) {
      const ok = this.available(c);
      c.m.visible = ok;
      if (!ok) continue;
      c.m.position.y = heightAt(c.x, c.z) - 0.09 + Math.max(0, Math.sin(this.t * 2 + c.glint)) * 0.04;
      const d = Math.hypot(c.x - pp.x, c.z - pp.z);
      c.glint -= dt;
      if (d < 14 && c.glint <= 0) { c.glint = 1.6 + Math.random(); this.game.fx.burst(c.x, c.m.position.y + 0.7, c.z, 0xffe27a, 5); }
      if (d < 1.7 && (!best || d < best.d)) best = { d, label: '🎁 숨은 보물 상자 열기', key: 'chest', onInteract: () => this.openChest(c) };
    }
    if (this.forages?.length) {
      if (this._forageSeason !== seasonId) {
        this._forageSeason = seasonId;
        const spec = SEASON_FORAGE[seasonId] || SEASON_FORAGE.spring;
        this._forageLeafMat.color.setHex(spec.color);
        this._forageTopMat.color.setHex(spec.accent);
      }
      const spec = SEASON_FORAGE[seasonId] || SEASON_FORAGE.spring;
      for (const f of this.forages) {
        const ok = this.forage.available(f.id, day);
        f.m.visible = ok;
        if (!ok) continue;
        f.m.position.y = heightAt(f.x, f.z) + Math.max(0, Math.sin(this.t * 2.4 + f.glint)) * 0.03;
        const d = Math.hypot(f.x - pp.x, f.z - pp.z);
        f.glint -= dt;
        if (d < 12 && f.glint <= 0) { f.glint = 2.2 + Math.random(); this.game.fx.burst(f.x, f.m.position.y + 0.45, f.z, spec.accent, 4); }
        if (d < 1.8 && (!best || d < best.d)) best = { d, label: `${spec.emoji} ${spec.label} 채집`, key: 'forage', onInteract: () => this.pickForage(f) };
      }
    }
    for (const L of this.lookouts) {
      const d = Math.hypot(L.x - pp.x, L.z - pp.z);
      if (d < 2.6 && (!best || d < best.d)) {
        best = { d, label: `🔭 ${L.H.name}에서 경치 감상${this.seen[L.H.id] ? (this.postcards.date(L.H.id, seasonId) ? '' : ' · 새 엽서') : ' · 첫 방문 보상'}`, key: 'lookout', onInteract: () => this.view(L) };
      }
    }
    return best;
  }

  /** 전망 감상: 꼭대기를 천천히 도는 카메라 + 한마디. 첫 방문이면 보상 */
  view(L) {
    const g = this.game, H = L.H, hy = heightAt(H.x, H.z);
    const day = g.world.day, season = seasonOf(day);
    const first = !this.seen[H.id], newCard = !this.postcards.date(H.id, season.id);
    const toCenter = Math.atan2(-H.x, -H.z); // 마을 쪽
    const cx = H.x + Math.sin(toCenter + Math.PI) * 7, cz = H.z + Math.cos(toCenter + Math.PI) * 7;
    g.player.unico.facing = toCenter;
    g.player.unico.playAction('cheer', 1.2);
    const me = { speaker: g.player.unico, name: `⭐ ${g.playerName}`, color: '#30b6aa' };
    const count = Object.keys(this.seen).length + (first ? 1 : 0);
    g.cinema.play([
      { cam: [[cx, hy + 6.5, cz], [H.x + Math.sin(toCenter) * 18, 1, H.z + Math.cos(toCenter) * 18], 2.2] },
      // 말하는 동안에도 마을이 화면 위쪽에 넓게 보이게: 내 뒤에서 앞쪽 14m 를 바라보며 천천히 돔
      { cam: [[cx, hy + 4.6, cz], [H.x + Math.sin(toCenter) * 14, hy * 0.5, H.z + Math.cos(toCenter) * 14], 2.6, { orbit: 0.06 }] },
      { say: [{ ...me, text: first ? `와… ${H.name}에서 보니 농장이 한눈에 보여! (전망대 ${count}/${HILLS.length})` : newCard ? `오늘 본 ${season.name} 풍경을 엽서에 담을래.` : `역시 ${H.name} 경치는 언제 봐도 좋아.` }] },
      { run: () => {
        // 건너뛰어도 실행되는 기존 컷신 완료 단계. 같은 전망대·계절은 중복 기록하지 않는다.
        if (this.postcards.record(H.id, day)) {
          const total = this.postcards.count;
          g.ui.toast(total === POSTCARD_TOTAL ? '💌 사계절 풍경 수첩을 완성했어요!' : `💌 ${H.name} · ${season.name} 엽서 (${total}/${POSTCARD_TOTAL})`);
          g.saveTimer = Math.max(g.saveTimer || 0, 9);
        }
        if (!first || this.seen[H.id]) return;
        this.seen[H.id] = true;
        g.economy.earn(100);
        g.audio.play('win');
        g.ui.flyToCoin?.(100, new THREE.Vector3(L.x, hy + 1.2, L.z));
        g.fx.burst(L.x, hy + 1.2, L.z, 0xfff3a0, 18);
        g.ui.toast(`🔭 ${H.name} 전망대 첫 방문! +100🪙 (${count}/${HILLS.length})`);
        g.onEvent('lookout', count);
      } },
    ]);
  }

  /** 보물: 코인 / 씨앗 / 과일 중 하나 (하루에 한 번씩 다시 채워짐) */
  openChest(c) {
    const g = this.game, eco = g.economy;
    this.opened[c.id] = g.world.day;
    const r = Math.random();
    let text, icon, coins = 0;
    if (r < 0.5) { coins = 60 + Math.floor(Math.random() * 11) * 10; eco.earn(coins); text = `🪙 ${coins} 코인`; icon = '🪙'; }
    else if (r < 0.78) {
      const crops = Object.keys(CROPS).filter((k) => CROPS[k].unlockLevel <= g.quests.level);
      const k = crops[Math.floor(Math.random() * crops.length)];
      eco.addSeeds(k, 3);
      text = `${CROPS[k].emoji} ${CROPS[k].name} 씨앗 3개`; icon = CROPS[k].emoji;
    } else {
      const k = ['fruit_apple', 'fruit_peach', 'fruit_pear', 'fruit_persimmon'][Math.floor(Math.random() * 4)];
      eco.addItem(k, 2); g.discover?.(k);
      text = `${ITEMS[k].emoji} ${ITEMS[k].name} 2개`; icon = ITEMS[k].emoji;
    }
    // 보물 상자는 중간 보상 (주먹 불끈 + 종소리). 코인은 지갑으로, 물건은 가방으로 — 상자에서 나온 실제 것이 날아감
    reward(g, 2, { x: c.x, z: c.z });
    g.fx.burst(c.x, c.m.position.y + 0.6, c.z, 0xffd75a, 20);
    g.fx.pop(c.x, c.z, icon, coins ? { to: 'coin', amount: coins, y: c.m.position.y + 1 } : { to: 'bag', y: c.m.position.y + 1 });
    g.ui.toast(`🎁 보물 상자에서 ${text}${josa(text, '을/를')} 찾았어요! (내일 다시 채워져요)`);
    g.onEvent('chest');
  }

  /** 확장 외곽 계절 채집 (하루에 한 번씩 다시 자람) */
  pickForage(f) {
    const g = this.game, day = g.world.day, seasonId = seasonOf(day).id;
    const r = this.forage?.pick(f.id, day, seasonId);
    if (!r) return;
    const eco = g.economy;
    eco.earn(r.coins);
    let bonus = '';
    if (r.seed && CROPS[r.seed]) {
      eco.addSeeds(r.seed, r.n);
      bonus = ` + ${CROPS[r.seed].emoji} ${CROPS[r.seed].name} 씨앗 ${r.n}개`;
    } else if (r.item && ITEMS[r.item]) {
      eco.addItem(r.item, r.n);
      g.discover?.(r.item);
      bonus = ` + ${ITEMS[r.item].emoji} ${ITEMS[r.item].name} ${r.n}개`;
    }
    g.player?.unico?.playAction?.('pull', 0.75);
    g.audio?.play('pickup');
    g.juice?.haptic?.(10);
    g.juice?.pop?.(g.player?.group, 0.14);
    g.fx?.burst(f.x, f.m.position.y + 0.4, f.z, r.color, 12);
    g.fx?.pop(f.x, f.z, r.emoji, { to: 'bag', y: f.m.position.y + 0.7 });
    g.ui?.flyToCoin?.(r.coins, new THREE.Vector3(f.x, f.m.position.y + 0.6, f.z));
    g.addXp?.(FORAGE_XP);
    g.ui?.toast(`${r.emoji} ${r.label}${josa(r.label, '을/를')} 채집했어요! +${r.coins}🪙${bonus}`);
  }
}
