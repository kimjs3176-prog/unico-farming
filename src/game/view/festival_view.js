import * as THREE from 'three';
import { ITEMS } from '../sim/items.js';
import { festivalAt, festivalOf, festivalKey, festState, saleTokens } from '../sim/festival.js';
import '../../ui/panels/festival_data.js'; // 축제 소품 등록 (시작할 때)

/**
 * 계절 축제 마당 (규칙은 sim/festival.js)
 *  - 축제 마당이 열려 있는 동안(축제 날 6시 ~ 다음 날 6시)만 보임: 장터 앞 줄 깃발(오방색·계절색)·연등·축제 가판대
 *  - 그리기 2번: 깃발·줄·기둥·가판대를 한 덩어리(정점 색), 연등 한 덩어리(밤에 빛남 — 빛 없이 재질만). 그림자 없음
 *  - 처음 열릴 때 만듦 (축제 날이 아니면 아무것도 만들지 않음)
 *  - 가판대 앞에서 '축제 마당' 창: 축제 놀이(달걀 받기 규칙 + 계절 그림) · 엽전 장터
 *  - 꾸미기 모델(연등·연·눈사람·진달래 화분) 을 assets 에 등록 → 꾸미기 소품으로 놓을 수 있음 (불러오기 전에)
 */
/** 축제 가판대 자리 (밭·자전거 자리·주민 축제 자리 밖, 장터 오른쪽 앞) — r 은 길막이 반지름 */
export const BOOTH = { x: 6.0, z: -6.6, r: 1.2, rot: -Math.PI / 3 };
/** 연등 빛: 낮엔 은은하게, 밤엔 이만큼까지 (번짐 효과가 잡을 만큼) */
const GLOW_DAY = 0.1, GLOW_NIGHT = 1.2;
/** 연등 빛 색 (따뜻한 주황) — 꾸미기 연등 모델도 씀 */
const LANTERN_EMIT = 0xffb060;
/** 연등 둘레 빛무리: 이 밝기(0~1)부터 보임 */
const HALO_FROM = 0.3;
const CHECK = 1; // 축제 마당이 열렸는지 확인 간격(초)
/** 꾸밈·놀이 코드 (처음 한 번 받아 FestivalView 에 붙임) */
let yardReady = null;
const loadYard = () => (yardReady ||= import('./festival_yard.js').then((m) => { Object.assign(FestivalView.prototype, m.FestivalYard); }).catch((e) => { yardReady = null; throw e; }));

export class FestivalView {
  constructor(game) {
    this.game = game;
    this.cur = null;   // 지금 열린 축제 (festivalAt 결과)
    this.t = CHECK;
    this.group = null;
    this.ob = { x: BOOTH.x, z: BOOTH.z, r: BOOTH.r }; // 가판대 장애물 (축제 때만 넣음)
    this._registerModels();
  }

  /** 지금 축제 기록 (축제가 바뀌면 새로) */
  state(key = this.cur?.key) {
    const f = (this.game.flags ||= {});
    return (f.fest = festState(f.fest, key));
  }

  /** 1초마다 축제 마당이 열렸는지 보고 꾸밈을 켜고 끔. 가판대 앞이면 안내 */
  update(dt, pp) {
    const g = this.game, W = g.world;
    if ((this.t += dt) >= CHECK) {
      this.t = 0;
      const f = festivalAt(W.day ?? 1, W.time ?? 0.3);
      if ((f?.key ?? null) !== (this.cur?.key ?? null) || f?.id !== this.cur?.id) this._switch(f);
      else this.cur = f;
      this._bannerGap();
    }
    if (!this.cur || !this.group) return null;
    // 연등: 해가 지면 서서히 밝게 (빛 없이 재질만)
    const glow = THREE.MathUtils.clamp(1 - (W.daylight ?? 1) * 1.25, 0, 1);
    this.lanternMat.emissiveIntensity = GLOW_DAY + glow * (GLOW_NIGHT - GLOW_DAY);
    // 빛무리: 어두워졌을 때만 (그리기 1번, 낮엔 아예 안 그림)
    const halo = glow > HALO_FROM;
    if (this.halo.visible !== halo) this.halo.visible = halo;
    if (halo) this.halo.material.uniforms.uA.value = Math.min(1, (glow - HALO_FROM) / (1 - HALO_FROM));
    if (!pp) return null;
    const d = Math.hypot(pp.x - BOOTH.x, pp.z - BOOTH.z);
    if (d > 2.8) return null;
    return { d: Math.max(0.1, d - 0.8), label: `${this.cur.icon} ${this.cur.name} 마당 · 놀이·축제 장터`, key: 'festival', onInteract: () => this.open() };
  }

  /** 축제가 열리거나 끝남 */
  _switch(f) {
    const g = this.game, was = this.cur;
    this.cur = f;
    if (f && (!this.group || this.builtFor !== f.id)) this._buildLater(); // 꾸밈 코드는 축제가 열릴 때 받음
    if (this.group) this.group.visible = !!f;
    this._bannerGap();
    const obs = g.world.obstacles, k = obs ? obs.indexOf(this.ob) : -1;
    if (f && k < 0) obs?.push(this.ob); else if (!f && k >= 0) obs.splice(k, 1);
    if (f && !was) {
      const fl = (g.flags ||= {});
      if (fl.festOpen !== f.key) { // 같은 축제는 한 번만 알림 (다시 불러와도)
        fl.festOpen = f.key;
        g.ui?.toast?.(`🎪 ${f.name}가 열렸어요! 장터 앞 축제 마당에서 놀이하고 엽전을 모아 보세요`, { type: 'info' });
        g.audio?.play?.('fest'); // 축제 전용 소리 (음악을 4dB 낮춤)
        g.onEvent?.(`festival_${f.id}`);
      }
    }
  }

  /** 판 금액 → 축제 날이면 엽전 (상한까지) */
  onSale(coins) {
    const g = this.game, W = g.world;
    if (!g.economy.festival) return;
    if (!festivalOf(W.day ?? 1)) return;
    const n = saleTokens(this.state(festivalKey(W.day)), coins);
    if (n > 0) { g.economy.addItem('fest_token', n); g.ui?.toast?.(`${ITEMS.fest_token.emoji} 축제 날 판매 보너스! 축제 엽전 +${n}`, { key: 'festsale' }); }
  }

  /** 축제 마당 창 */
  open() {
    this.t = CHECK; this.update(0, null); // 날짜·시각이 막 바뀌었어도 바로 확인
    if (!this.cur) { this.game.ui?.toast?.('🎪 축제 날(계절 7일째)에 열려요'); return; }
    import('../../ui/panels/festival.js').then(({ openFestival }) => openFestival(this.game, this), // 축제 창 코드는 처음 열 때 받음
      () => this.game.ui.toast('⚠️ 창을 불러오지 못했어요. 인터넷 연결을 확인하고 다시 눌러 주세요')); // 받기 실패만 (창 코드 오류는 그대로)
  }

  /** 축제 놀이 (코드는 처음 할 때 받음) */
  play() {
    return loadYard().then(() => this._play(), () => this.game.ui?.toast?.('⚠️ 놀이를 불러오지 못했어요. 인터넷 연결을 확인하고 다시 눌러 주세요'));
  }

  /** 꾸밈 코드를 받은 뒤 지음 (그사이 축제가 바뀌었으면 지금 축제로) */
  _buildLater() {
    if (this._building) return;
    this._building = true;
    loadYard().then(() => {
      this._building = false;
      const f = this.cur;
      if (!f) return;
      if (!this.group || this.builtFor !== f.id) this._build(f);
      this.group.visible = true;
    }, (e) => { this._building = false; console.warn('축제 마당 불러오기 실패 (다음 확인 때 다시)', e); });
  }

  /** 좁은 화면: 축제 띠가 여러 줄이면 그 아래로 알림을 내림 (--ban-b, css/festival.css) */
  _bannerGap() {
    const ui = this.game.ui, b = ui?.banner, root = b?.parentNode;
    if (!b || !root?.style) return;
    const v = b.style.display !== 'none' && b.offsetHeight ? `${b.offsetTop + b.offsetHeight}px` : '';
    if (v !== this._banB) { this._banB = v; if (v) root.style.setProperty('--ban-b', v); else root.style.removeProperty('--ban-b'); }
  }

  /** 꾸미기 소품 모델 (연등·연·눈사람·진달래 화분) → assets 에 등록 (풍년 허수아비는 있는 허수아비 모델) */
  _registerModels() {
    const a = this.game.assets;
    if (!a?.scenes?.set) return;
    const M = (c, o = {}) => new THREE.MeshStandardMaterial({ color: c, roughness: 0.7, ...o });
    const mesh = (geo, mat, x = 0, y = 0, z = 0) => { const m = new THREE.Mesh(geo, mat); m.position.set(x, y, z); return m; };
    const wood = M(0x8a5a32);
    // 연등 (나무 받침대 + 붉은 등)
    const lantern = new THREE.Group();
    lantern.add(mesh(new THREE.CylinderGeometry(0.05, 0.06, 1.5, 6), wood, 0, 0.75, 0));
    lantern.add(mesh(new THREE.BoxGeometry(0.6, 0.05, 0.05), wood, 0.2, 1.48, 0));
    const lb = mesh(new THREE.SphereGeometry(0.22, 12, 10), M(0xd4372c, { emissive: 0xff7a3a, emissiveIntensity: 0.6 }), 0.42, 1.18, 0);
    lb.scale.y = 1.25; lantern.add(lb);
    lantern.add(mesh(new THREE.CylinderGeometry(0.09, 0.09, 0.05, 8), M(0xf6c63c), 0.42, 1.46, 0));
    // 방패연 (기둥 + 네모 연 + 꼬리)
    const kite = new THREE.Group();
    kite.add(mesh(new THREE.CylinderGeometry(0.04, 0.05, 2.0, 6), wood, 0, 1.0, 0));
    const k = mesh(new THREE.BoxGeometry(0.7, 0.85, 0.03), M(0xffffff), 0, 1.75, 0.05); k.rotation.z = 0.15; kite.add(k);
    const hole = mesh(new THREE.CircleGeometry(0.13, 12), M(0x3170c9), 0, 1.78, 0.075); hole.rotation.z = 0.15; kite.add(hole);
    for (const [c, y] of [[0xd4372c, 2.12], [0x3170c9, 1.38]]) { const b = mesh(new THREE.BoxGeometry(0.72, 0.1, 0.035), M(c), 0, y, 0.052); b.rotation.z = 0.15; kite.add(b); }
    // 눈사람
    const snow = M(0xf4f7fb, { roughness: 0.9 });
    const snowman = new THREE.Group();
    snowman.add(mesh(new THREE.SphereGeometry(0.45, 14, 12), snow, 0, 0.42, 0), mesh(new THREE.SphereGeometry(0.32, 14, 12), snow, 0, 1.0, 0));
    snowman.add(mesh(new THREE.ConeGeometry(0.05, 0.22, 6), M(0xf28c28), 0, 1.0, 0.36).rotateX(Math.PI / 2));
    for (const x of [-0.1, 0.1]) snowman.add(mesh(new THREE.SphereGeometry(0.035, 6, 5), M(0x231916), x, 1.1, 0.28));
    snowman.add(mesh(new THREE.TorusGeometry(0.27, 0.06, 6, 14), M(0xd4372c), 0, 0.8, 0).rotateX(Math.PI / 2));
    // 진달래 화분 (항아리 + 분홍 꽃 덤불)
    const azalea = new THREE.Group();
    azalea.add(mesh(new THREE.CylinderGeometry(0.32, 0.24, 0.45, 10), M(0x8a4a2a), 0, 0.22, 0));
    const pink = M(0xf28bb0), leaf = M(0x5f9e3a);
    for (const [x, y, z, r, m] of [[0, 0.62, 0, 0.3, leaf], [-0.18, 0.7, 0.1, 0.17, pink], [0.16, 0.74, -0.05, 0.18, pink], [0.02, 0.86, 0.12, 0.15, pink], [-0.05, 0.78, -0.18, 0.14, pink]]) azalea.add(mesh(new THREE.SphereGeometry(r, 10, 8), m, x, y, z));
    for (const [n, g] of [['fest_lantern', lantern], ['fest_kite', kite], ['fest_snowman', snowman], ['fest_azalea', azalea]]) if (!a.scenes.has(n)) a.scenes.set(n, g);
  }
}
