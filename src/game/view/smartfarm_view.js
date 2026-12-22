import { SmartFarmSim, SMART_TIME } from '../sim/smartfarm.js';
import { LAYOUT } from '../world.js';
import { mgIntro, mgLoadFail, mgResult, mgTick } from '../../ui/minigame_frame.js';
import { touchUI } from '../input.js';
import { DRONE_STARS, DRONE_TIME, SPREAD_AFTER } from '../sim/drone.js';
import { h } from '../../ui/dom.js';

const BOOST_MAX = 2, BOOST_SEC_MAX = 120; // 저장된 부스트를 읽을 때의 한도 (게임이 주는 가장 큰 값)

/** 스마트팜: 센서 폴 근처에서 환경제어 미니게임 */
export class SmartFarmView {
  constructor(game) {
    this.game = game;
    this.sim = new SmartFarmSim();
    this.boostUntil = 0;
    this.t = 0;
    this.active = false;
  }

  /** 남은 성장 부스트 (저장): 새로고침해도 이어짐. 없으면 저장하지 않음 */
  toJSON() { return this.boostLeft > 0 ? { left: +this.boostLeft.toFixed(1), mult: this.boostMult } : undefined; }
  load(s) {
    if (!Number.isFinite(s?.left) || !Number.isFinite(s?.mult)) return;
    this.boostMult = Math.min(BOOST_MAX, Math.max(1, s.mult));
    this.boostUntil = this.t + Math.min(BOOST_SEC_MAX, Math.max(0, s.left));
  }

  update(dt, input, playerPos) {
    this.t += dt;
    const g = this.game;
    g.farm.sim.boost = this.t < this.boostUntil ? this.boostMult : 1;
    if (this.active) {
      if (g.ui.panel) return { d: -1, label: '⏸️ 창을 닫으면 이어서 해요', key: 'smart' }; // 창을 연 동안은 멈춤
      const done = this.sim.tick(dt);
      if (this.sim.newEvent) { g.ui.smartEvent?.(this.sim.newEvent.name); g.audio.play('alert', 0.8); this.sim.newEvent = null; }
      g.ui.updateSmartfarm(this.sim, mgTick(g, this.sim.time, this.tickRef));
      if (done) this.finish();
      return { d: -1, label: '버튼으로 초록 범위에 맞추세요', key: 'smart' };
    }
    const S = LAYOUT.sensor;
    const ds = Math.hypot(S.x - playerPos.x, S.z - playerPos.z);
    if (ds < 3) {
      return { d: ds, label: '스마트팜 미니게임 (환경 제어 · 드론 방제)', key: 'smart', onInteract: () => this.choose() };
    }
    return null;
  }

  /** 센서 앞: 두 미니게임 중 고르기 */
  choose() {
    const g = this.game, p = g.ui.openPanel('🌡️ 스마트팜 미니게임');
    p.classList.add('sf-choose');
    const pick = (ic, name, desc, fn) => {
      const b = h('button', 'sf-pick', `<span class="ic" aria-hidden="true">${ic}</span><span><b>${name}</b><small>${desc}</small></span>`);
      b.onclick = () => { g.ui.closePanel(false); fn(); };
      return b;
    };
    p.append(pick('📱', '환경 제어', '온도·습도·CO₂ 를 초록 범위에 맞추기', () => this.begin()),
      pick('🚁', '드론 방제', '드론으로 병해충만 골라 약 뿌리기', () => this.droneIntro()));
  }

  /** 드론 방제: 시작 카드 → 3·2·1 → 게임 (코드는 처음 할 때 받음) → 결과 */
  droneIntro() {
    mgIntro(this.game, {
      id: 'drone', icon: '🚁', title: '드론 방제', unit: '점', th: DRONE_STARS,
      rules: [['🐛', `${DRONE_TIME}초 동안 밭에 생기는 병해충 칸으로 날아가 약을 뿌려 고쳐요 (빨리 고치면 보너스)`],
        ['⏱️', `그대로 두면 ${SPREAD_AFTER}초 뒤 옆 칸으로 번져요 — 고리가 빨개지면 급해요!`],
        ['💧', '깨끗한 칸에 뿌리면 약 낭비로 감점 · 약통이 비면 충전대(H)에 내려앉아 채워요']],
      controls: touchUI() ? ['끌어서 이동', '💧 버튼을 꾹 눌러 뿌리기'] : ['마우스 이동 + 꾹 눌러 뿌리기', '방향키·WASD + 스페이스'],
      onStart: () => this.drone(),
    });
  }

  async drone() {
    const g = this.game;
    if (this._droneBusy) return; // 두 번 눌려도 한 판만
    this._droneBusy = true;
    let r;
    try { r = await (await import('../../ui/minigames/drone_spray.js')).playDrone(g); } catch (e) { mgLoadFail(g, e); } finally { this._droneBusy = false; }
    if (!r?.over) return;
    g.economy.earn(r.coins);
    g.audio.play('coin');
    g.onEvent?.('drone', r.score);
    if (r.score >= DRONE_STARS[0]) g.koat?.unlockTech?.('drone'); // 별 1개 이상: KOAT 농업기술 도감 '드론 방제' 카드
    mgResult(g, {
      id: 'drone', icon: '🚁', title: '드론 방제 결과', score: r.score, unit: '점', th: DRONE_STARS,
      lines: [`🐛 고친 칸 ${r.cured} · 번진 칸 ${r.spreads} · 약 낭비 ${r.wasted}번`, `🪙 +${r.coins}`],
      onRetry: () => this.droneIntro(),
    });
  }

  begin() {
    mgIntro(this.game, {
      id: 'smart', icon: '📱', title: '스마트팜 환경 제어', unit: '점', th: [50, 70, 90],
      rules: [['🎯', `${SMART_TIME}초 동안 온도·습도·CO₂ 를 모두 <b>초록 범위</b>에 맞춰요`], ['🎛️', '난방·환기·분무·CO₂ 공급 버튼으로 조절 (환기는 셋 다 낮춰요)'], ['⚡', '햇볕·소나기·찬바람 같은 돌발 상황이 생겨요. 알림을 보고 재빨리!']],
      controls: ['패널 버튼 클릭/탭'],
      onStart: () => this.start({ events: true }),
    });
  }

  start(opts = {}) {
    const g = this.game;
    this.active = true;
    this.tickRef = {};
    this.sim.start(opts);
    g.player.frozen = true;
    g.player.unico.playAction('tablet', 0);
    g.ui.showSmartfarm(this.sim, (key) => { this.sim.act(key); g.audio.play('click'); });
    if (!opts.events) g.ui.toast(`📱 ${SMART_TIME}초 동안 온도·습도·CO₂ 를 초록 범위에 유지하세요!`);
  }

  finish() {
    const g = this.game;
    this.active = false;
    g.player.frozen = false;
    g.player.unico.clearAction();
    const r = this.sim.result();
    g.economy.earn(r.money);
    g.onEvent('smartfarm');
    if (r.boostSeconds) { this.boostMult = this.boostLeft > 0 ? Math.max(this.boostMult, r.boost) : r.boost; this.boostUntil = Math.max(this.boostUntil, this.t + r.boostSeconds); g.saveTimer = Math.max(g.saveTimer || 0, 9); }
    g.ui.hideSmartfarm();
    g.audio.play(r.score >= 50 ? 'win' : 'deny');
    g.player.unico.playAction(r.score >= 50 ? 'cheer' : 'think', 2);
    if (this.onFinish) { const cb = this.onFinish; this.onFinish = null; cb(r); return; } // KOAT 체험관에서 시작한 경우
    mgResult(g, {
      id: 'smart', icon: '📱', title: '스마트팜 점검 결과', score: r.score, unit: '점', th: [50, 70, 90],
      lines: [`🎯 적정 환경 유지 ${this.sim.good.toFixed(1)}초 / ${SMART_TIME}초`, `🪙 보상 +${r.money}`, r.boostSeconds ? `🌱 밭 작물 성장 ×${r.boost} 부스트 ${r.boostSeconds}초!` : '50점 이상이면 밭 작물 성장 부스트를 받아요'],
      onRetry: () => this.begin(),
    });
  }

  get boostLeft() { return Math.max(0, this.boostUntil - this.t); }
}
