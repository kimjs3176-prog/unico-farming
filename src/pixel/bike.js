import { MW, G, OUT } from './map.js';

/**
 * 자전거 (포켓몬처럼): 자동차처럼 핸들을 꺾는 대신 누른 쪽으로 바로 달림
 *  - 한 번 타 본 자전거는 가방에 넣어 다님 → C(또는 화면의 자전거 버튼)로 어디서나 폴짝 올라타고 내림
 *  - 걷기보다 2배쯤 빠르고, Shift 를 누르면 기어를 올려 더 빠르게. 손을 떼면 바퀴가 굴러가며 서서히 멈춤(관성)
 *  - 방향 전환은 즉시(포켓몬처럼 칸 단위 느낌), 반대로 꺾으면 끽 — 미끄럼 자국과 먼지
 *  - 페달 4프레임은 실제로 간 거리에 맞춰 돌고, 굴러갈 땐 다리를 쉼. 빠르면 흙먼지, 풀숲에선 그대로 야생 동물을 만남
 *  - 물(호수·연못)·집 안으로는 못 들어감. 무엇을 하려고 E 를 누르면 먼저 폴짝 내림, 할 게 없으면 따르릉
 */
export const BIKE_MOVE = { CRUISE: 240, FAST: 320, ACCEL: 7.5, COAST: 4, BRAKE: 14, TURN: 26 };

export const BikeMethods = {
  /** C: 타기·내리기 */
  toggleBike() {
    if (this.biking) return this.hopOff();
    if (this.tr.driving || this.ui.busy || this.battle) return;
    if (!this.flags.bikeOwned) { this.ui.toast('아직 자전거가 없어요. 마을 우물 옆 빨간 자전거를 먼저 타 보세요', 'star'); return; }
    if (this.indoors) { this.ui.toast('집 안에서는 자전거를 탈 수 없어요', 'star'); return; }
    if (this.swimming) return;
    this.hopOn();
  },
  hopOn(fromParked = null) {
    const r = this.rides.find((q) => q.kind === 'bike');
    if (r) r.away = true; // 세워 둔 자리에서 사라짐 (가방으로)
    this.flags.bikeOwned = true;
    this.biking = true; this.bikeHop = { t: 0, on: true };
    this.pedalT = 0; this.held = this.held.filter(Boolean); this.path = null;
    this.audio.play('pop'); setTimeout(() => this.audio.play('click', 0.5), 120);
    if (fromParked) { this.report('ride'); this.ui.toast('자전거를 가방에 넣었어요! C 로 어디서나 타고 내려요 · Shift 기어 올리기', 'star'); }
  },
  hopOff(quiet = false) {
    if (!this.biking) return;
    this.biking = false; this.bikeHop = { t: 0, on: false };
    if (!quiet) this.audio.play('pop', 0.6);
  },
  /** 세워 둔 자전거 앞에서 E */
  bikeFromParked(r) { this.hopOn(r); },

  /** movePlayer 가 쓰는 속도·가속: 자전거면 포켓몬처럼 빠르고 관성 있게 */
  moveParams(len) {
    if (!this.biking) return null;
    const p = this.player;
    const top = this.run ? BIKE_MOVE.FAST : BIKE_MOVE.CRUISE;
    if (len < 0.05) return { top, k: BIKE_MOVE.COAST };
    // 지금 달리는 쪽과 반대로 누르면 브레이크 (끽)
    const sp = Math.hypot(p.vx, p.vy);
    if (sp > 120) {
      const dot = (p.vx * this._ax + p.vy * this._ay) / sp;
      if (dot < -0.3) { this.skid(); return { top, k: BIKE_MOVE.BRAKE }; }
      if (dot < 0.7) return { top, k: BIKE_MOVE.TURN }; // 옆으로 꺾을 땐 빠르게 방향을 바꿈
    }
    return { top, k: BIKE_MOVE.ACCEL };
  },
  skid() {
    const now = performance.now();
    if (this._skidT > now) return;
    this._skidT = now + 400;
    this.audio.play('shoo', 0.5);
    const p = this.player;
    for (let k = 0; k < 6; k++) this.parts.push({ kind: 'puff', x: p.wx + (Math.random() - 0.5) * 16, y: p.wy, vx: (Math.random() - 0.5) * 40, vy: -10 - Math.random() * 10, life: 1, decay: 2 });
  },
  /** 자전거가 못 가는 칸 (물·집 안) */
  bikeBlocks(x, y) { return this.biking && (y >= OUT || this.map.ground[y * MW + x] === G.water); },

  /** 매 프레임: 페달·먼지·폴짝 */
  bikeTick(dt) {
    if (this.bikeHop) { this.bikeHop.t += dt; if (this.bikeHop.t > 0.28) this.bikeHop = null; }
    if (!this.biking) return;
    if (this.indoors || this.swimming) { this.hopOff(true); return; }
    const p = this.player, sp = p.speed;
    const pushing = this.held.length > 0 || !!this.path;
    // 페달: 밟는 동안 간 거리만큼 돎 (굴러갈 땐 멈춤)
    if (pushing && sp > 8) { this.pedalT += sp * dt; if (Math.floor(this.pedalT / 22) !== this._lastPedal) { this._lastPedal = Math.floor(this.pedalT / 22); if (this._lastPedal % 2 === 0) this.audio.play('click', 0.08); } }
    if (sp > BIKE_MOVE.CRUISE * 0.8) { this.bikeDustT = (this.bikeDustT || 0) - dt; if (this.bikeDustT <= 0) { this.bikeDustT = this.run ? 0.06 : 0.12; this.puff(p.wx - Math.sign(p.vx) * 8, p.wy, 1); } }
  },
  bikeFrame() {
    const pushing = this.held.length > 0 || !!this.path;
    return pushing && this.player.speed > 8 ? Math.floor(this.pedalT / 22) % 4 : 0;
  },
  bikeHint() {
    const p = this.player;
    return `따르릉 · C 내리기 · Shift 기어 ${this.run ? '2단 (빠르게)' : '1단'} · ${p.speed > 20 ? (this.held.length ? '쌩쌩!' : '굴러가는 중~') : '방향키로 출발'}`;
  },
  ringBell() { this.audio.play('coin', 0.5); this.bellT = 0.6; },
};
