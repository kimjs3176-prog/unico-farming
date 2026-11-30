// 드론 방제 미니게임 규칙 (three·DOM 없음, 테스트: tests/drone.test.js)
// 위에서 내려다본 밭(8×5칸)에 병해충이 생김 → 드론을 몰고 가서 약을 뿌려 고침.
//  - 그대로 두면 SPREAD_AFTER 초 뒤 옆 칸으로 번짐 (감점)
//  - 깨끗한 칸에 뿌리면 약 낭비 (감점) → 정확하게 뿌리기
//  - 약통이 비면 오른쪽 충전대에 내려앉아 채움
// 좌표: 칸 단위 (x 0~COLS, y 0~ROWS), 충전대는 밭 오른쪽 바깥

export const COLS = 8, ROWS = 5;
export const DRONE_TIME = 40;          // 한 판 (초)
export const SPEED = 5.5;              // 드론 최고 속도 (칸/초)
export const ACCEL = 9;                // 목표 쪽으로 붙는 빠르기 (클수록 즉각)
export const TANK = 100;               // 약통
export const TANK_USE = 28;            // 뿌리는 동안 초당 사용
export const REFILL = 90;              // 충전대 위에서 초당 채움
export const PAD = { x: COLS + 0.7, y: ROWS / 2, r: 0.75 }; // 충전대 (밭 오른쪽)
export const CURE_TIME = 0.35;         // 한 칸 고치는 데 뿌려야 하는 시간
export const SPREAD_AFTER = 6;         // 이만큼 두면 옆 칸으로 번짐
export const SPAWN_START = 1.7, SPAWN_END = 0.75; // 새 해충이 생기는 간격 (처음 → 끝, 점점 빨라짐)
export const PTS = { cure: 10, quick: 5, spread: -6, waste: -1 }; // 고침 · 2초 안에 고침 보너스 · 번짐 · 낭비 0.5초마다
export const QUICK = 2, WASTE_STEP = 0.5;
export const START_PESTS = 3;
/** 별 기준 (점수) — tests/drone.test.js 의 자동 조종 결과로 맞춤 */
export const DRONE_STARS = [100, 200, 320];
/** 보상: 점수 × COIN_PER 코인 */
export const COIN_PER = 0.6;

export class DroneSim {
  constructor(rng = Math.random) { this.rng = rng; this.start(); }

  start() {
    this.active = true;
    this.t = 0;
    this.tiles = Array.from({ length: COLS * ROWS }, () => ({ pest: false, age: 0, cure: 0 }));
    this.drone = { x: PAD.x, y: PAD.y, vx: 0, vy: 0 };
    this.target = { x: PAD.x, y: PAD.y };
    this.spray = false;
    this.tank = TANK;
    this.spawnT = SPAWN_START;
    this.score = 0; this.cured = 0; this.spreads = 0; this.wasteT = 0; this.wasted = 0;
    this.events = []; // 화면 효과용 { type: 'cure'|'spread'|'waste'|'spawn'|'empty', x, y, pts } — 화면이 읽고 비움
    for (let i = 0; i < START_PESTS; i++) this._spawn();
  }

  get left() { return Math.max(0, DRONE_TIME - this.t); }
  tile(cx, cy) { return cx >= 0 && cy >= 0 && cx < COLS && cy < ROWS ? this.tiles[cy * COLS + cx] : null; }
  /** 드론 바로 아래 칸 (밭 밖이면 null) */
  under() { const cx = Math.floor(this.drone.x), cy = Math.floor(this.drone.y); return this.tile(cx, cy) ? { cx, cy, t: this.tile(cx, cy) } : null; }
  onPad() { return Math.hypot(this.drone.x - PAD.x, this.drone.y - PAD.y) <= PAD.r; }
  get pests() { return this.tiles.filter((t) => t.pest).length; }

  setTarget(x, y) { this.target.x = Math.max(0.2, Math.min(PAD.x + 0.4, x)); this.target.y = Math.max(0.2, Math.min(ROWS - 0.2, y)); }
  setSpray(on) { this.spray = !!on; }

  /** 깨끗한 칸 하나에 해충 (없으면 false) */
  _spawn(near = null) {
    let pool;
    if (near) pool = [[1, 0], [-1, 0], [0, 1], [0, -1]].map(([dx, dy]) => [near.cx + dx, near.cy + dy]).filter(([x, y]) => this.tile(x, y) && !this.tile(x, y).pest);
    else pool = this.tiles.map((t, i) => [i % COLS, Math.floor(i / COLS)]).filter(([x, y]) => !this.tile(x, y).pest);
    if (!pool.length) return false;
    const [x, y] = pool[Math.floor(this.rng() * pool.length) % pool.length];
    const t = this.tile(x, y);
    t.pest = true; t.age = 0; t.cure = 0;
    return { cx: x, cy: y };
  }

  /** dt 초 진행 → 끝났으면 true */
  tick(dt) {
    if (!this.active) return false;
    dt = Math.max(0, Math.min(0.1, dt));
    this.t += dt;
    // 드론: 목표 쪽으로 속도를 붙임 (최고 속도 제한)
    const d = this.drone, dx = this.target.x - d.x, dy = this.target.y - d.y, k = Math.min(1, dt * ACCEL);
    d.vx += (dx * ACCEL - d.vx) * k; d.vy += (dy * ACCEL - d.vy) * k;
    const sp = Math.hypot(d.vx, d.vy);
    if (sp > SPEED) { d.vx *= SPEED / sp; d.vy *= SPEED / sp; }
    d.x += d.vx * dt; d.y += d.vy * dt;
    // 충전대
    if (this.onPad() && !this.spray) this.tank = Math.min(TANK, this.tank + REFILL * dt);
    // 뿌리기
    const u = this.under();
    if (this.spray && this.tank > 0 && u) {
      this.tank = Math.max(0, this.tank - TANK_USE * dt);
      if (u.t.pest) {
        u.t.cure += dt;
        if (u.t.cure >= CURE_TIME) {
          const pts = PTS.cure + (u.t.age <= QUICK ? PTS.quick : 0);
          u.t.pest = false; u.t.cure = 0; u.t.age = 0;
          this.cured++; this.score += pts;
          this.events.push({ type: 'cure', x: u.cx + 0.5, y: u.cy + 0.5, pts });
        }
      } else {
        this.wasteT += dt;
        while (this.wasteT >= WASTE_STEP) { this.wasteT -= WASTE_STEP; this.wasted++; this.score = Math.max(0, this.score + PTS.waste); this.events.push({ type: 'waste', x: u.cx + 0.5, y: u.cy + 0.5, pts: PTS.waste }); }
      }
      if (this.tank <= 0) this.events.push({ type: 'empty', x: d.x, y: d.y });
    }
    // 해충: 나이 먹고, 오래 두면 번짐
    for (let i = 0; i < this.tiles.length; i++) {
      const t = this.tiles[i];
      if (!t.pest) continue;
      t.age += dt;
      if (t.age >= SPREAD_AFTER) {
        t.age = 0;
        const s = this._spawn({ cx: i % COLS, cy: Math.floor(i / COLS) });
        if (s) { this.spreads++; this.score = Math.max(0, this.score + PTS.spread); this.events.push({ type: 'spread', x: s.cx + 0.5, y: s.cy + 0.5, pts: PTS.spread }); }
      }
    }
    // 새 해충 (점점 자주)
    this.spawnT -= dt;
    if (this.spawnT <= 0) {
      const s = this._spawn();
      if (s) this.events.push({ type: 'spawn', x: s.cx + 0.5, y: s.cy + 0.5 });
      this.spawnT += SPAWN_START + (SPAWN_END - SPAWN_START) * Math.min(1, this.t / DRONE_TIME);
    }
    if (this.t >= DRONE_TIME) { this.active = false; return true; }
    return false;
  }

  /** 끝난 뒤 결과: 점수·고친 수·번진 수·낭비·남은 해충·코인 */
  result() {
    return { score: this.score, cured: this.cured, spreads: this.spreads, wasted: this.wasted, left: this.pests, coins: Math.round(this.score * COIN_PER) };
  }
}
