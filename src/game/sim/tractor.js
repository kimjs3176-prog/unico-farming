/** 트랙터·자전거·농장 카트: 밭갈이(FreeField)와 차량 모델(Vehicle) */
/**
 * 트랙터 밭 (마을 탈것이 된 트랙터로 자유롭게 가는 밭): 시간 제한 없이 쟁기가 지나간 칸이 갈리고,
 * 갈린 칸은 REGROW 초 뒤 다시 풀밭으로 돌아와 언제든 또 갈 수 있음
 */
export const REGROW = 240;

export class FreeField {
  constructor(cols, rows, cell, x0, z0, rocks = []) {
    Object.assign(this, { cols, rows, cell, x0, z0 });
    this.plowedAt = new Float64Array(cols * rows).fill(-1); // 갈린 시각(초), -1 = 안 갈림
    this.rocks = new Set(rocks.map(([c, r]) => c + r * cols));
    this.total = 0; // 지금까지 간 칸 수
  }

  get open() { return this.cols * this.rows - this.rocks.size; }
  get plowedCount() { let n = 0; for (const t of this.plowedAt) if (t >= 0) n++; return n; }

  cellAt(x, z) {
    const c = Math.floor((x - this.x0) / this.cell), r = Math.floor((z - this.z0) / this.cell);
    if (c < 0 || r < 0 || c >= this.cols || r >= this.rows) return -1;
    return c + r * this.cols;
  }

  isRock(x, z) { const i = this.cellAt(x, z); return i >= 0 && this.rocks.has(i); }

  /** 쟁기 위치가 지나간 칸을 갈기 (now = 지금 시각 초). 새로 갈린 칸 번호 또는 -1 */
  plowAt(x, z, now = 0) {
    const i = this.cellAt(x, z);
    if (i < 0 || this.rocks.has(i) || this.plowedAt[i] >= 0) return -1;
    this.plowedAt[i] = now;
    this.total++;
    return i;
  }

  /** 오래 전에 간 칸을 다시 풀밭으로. 되돌린 칸 번호 목록 */
  regrow(now, ttl = REGROW) {
    const out = [];
    this.plowedAt.forEach((t, i) => { if (t >= 0 && now - t >= ttl) { this.plowedAt[i] = -1; out.push(i); } });
    return out;
  }
}

/**
 * 부드러운 트랙터 모델
 * - 페달 입력 완충: 키를 눌러도 약 0.5초에 걸쳐 서서히 밟힘 (급발진 방지)
 * - 가속은 속도가 오를수록 줄어듦 (최고 속도 근처에서 완만)
 * - 브레이크·후진 분리, 손을 떼면 관성으로 천천히 멈춤
 * - 조향도 서서히 꺾이고, 빠를수록 덜 꺾임
 */
export const TRACTOR = { MAX: 5.5, REV_MAX: 2.2, ACC: 4.2, REV_ACC: 2.0, BRAKE: 6.5, DRAG: 0.9, ROLL: 0.6, PEDAL_RATE: 2.4, STEER_RATE: 4, STEER_MAX: 0.6, TURN: 0.45, LOW_TURN: 0.34, WHEEL: 0.6 };

/**
 * 자전거: 트랙터(무거운 엔진·전진/후진 기어)와 다르게
 * - 페달 박자: 크랭크 반 바퀴마다 한 번씩 밀어 줌 (속도가 박자에 맞춰 살짝 출렁임), 출발이 가볍고 최고 속도가 빠름
 * - 프리휠: 페달을 멈추면 다리는 쉬고 바퀴는 오래 굴러감 (구름 저항이 작음)
 * - 기울여 돌기: 조향 입력이 몸·차체를 기울이고, 기운 만큼 돎. 느릴수록 작게, 빠를수록 크게 돌아감
 *   (서 있을 때도 발로 끌며 천천히 방향을 바꿀 수 있음)
 * - 손 브레이크: 뒤(S)는 브레이크, 멈춘 뒤에만 발로 밀어 아주 천천히 뒤로
 */
export const BIKE = {
  BIKE: true, MAX: 10.5, REV_MAX: 0.8, ACC: 7.5, REV_ACC: 2.5, BRAKE: 9, DRAG: 0.25, ROLL: 0.18,
  PEDAL_RATE: 5, CADENCE: 1.9, SURGE: 0.45, LEAN_MAX: 0.42, LEAN_RATE: 7, G: 9.8, WALK_TURN: 1.6,
  STEER_MAX: 0.75, STEER_RATE: 7, TURN: 0.75, SCRUB: 0.35, WHEEL: 0.36, R: 0.6,
};

/** 마을 탈것별 주행 성격: 자전거는 가볍고 날렵하게, 농장 카트는 트랙터보다 빠르고 잘 돔. R = 충돌 반지름(m) */
export const RIDE_SPECS = {
  tractor: { ...TRACTOR, R: 1.4 },
  bike: BIKE,
  cart: { MAX: 6.5, REV_MAX: 2.5, ACC: 5, REV_ACC: 2.4, BRAKE: 7.5, DRAG: 0.8, ROLL: 0.6, PEDAL_RATE: 2.8, STEER_RATE: 5, STEER_MAX: 0.65, TURN: 0.55, LOW_TURN: 0.24, WHEEL: 0.33, R: 1.1 },
};

const ease = (dt, rate) => -Math.expm1(-dt * rate);
export const REVERSE_DWELL = 0.22;
export const BIKE_REVERSE_DWELL = 0.35;

/** 벽에 비벼 옆으로 밀리거나 바위에 막힐 때, 실제 굴러간 만큼만 바퀴를 돌린다. */
export function resolvedWheelSpin(before, attempted, dx, dz, mx, mz) {
  return before + (attempted - before) * rideGrip(dx, dz, mx, mz);
}

/** 충돌 해소가 옆으로 밀어낸 거리는 전진 거리로 세지 않음. */
export function rideGrip(dx, dz, mx, mz) {
  const sq = dx * dx + dz * dz;
  return sq > 1e-8 ? Math.max(0, Math.min(1, (dx * mx + dz * mz) / sq)) : 0;
}

/** 밭 바위: 앞(뒤로 갈 땐 뒤) 이 거리(m)에 바위 칸이 있으면 막힘. ROCK_HIT 보다 빠르면 '쾅' (알림·흔들림) */
export const ROCK_REACH = 1.2, ROCK_HIT = 1;
/** 바위 검사를 하는 가장 느린 속도 (m/s). 이보다 느리면 서 있는 것 */
export const ROCK_MIN_SPEED = 1e-3;

/**
 * 탈것 앞에 바위가 있으면 멈춤 (v.speed·v.pedal = 0) → 'hit'(세게 부딪힘) | 'nudge'(살살 밀다 막힘) | null(안 막힘)
 * 막히면 화면 코드가 위치를 이번 걸음 전으로 되돌림. 느린 속도도 검사해야 앞키를 누른 채 조금씩 밀고 넘어가지 않음 (12-12)
 */
export function rockBlock(field, v) {
  if (Math.abs(v.speed) < ROCK_MIN_SPEED) return null;
  const d = Math.sign(v.speed) * ROCK_REACH;
  if (!field.isRock(v.x + Math.sin(v.heading) * d, v.z + Math.cos(v.heading) * d)) return null;
  const hard = Math.abs(v.speed) > ROCK_HIT;
  v.speed = 0; v.pedal = 0;
  return hard ? 'hit' : 'nudge';
}

export class Vehicle {
  constructor(x, z, heading, spec = TRACTOR) {
    Object.assign(this, { x, z, heading, wheelSpin: 0, spec });
    this.resetDrive();
  }
  resetDrive() {
    this.speed = this.pedal = this.steer = this.lean = this.crank = this._stopT = this._brakeDir = this._reverseWait = 0;
    this.pushing = this.braking = this.shiftWaiting = false;
  }

  step(dt, throttle, steerInput) {
    const T = this.spec;
    if (T.BIKE) return this._stepBike(dt, throttle, steerInput);
    const dir = Math.abs(throttle) > 0.02 ? Math.sign(throttle) : 0;
    // 반대 방향 키는 즉시 제동. 멈춘 뒤 같은 키를 계속 눌러야 기어가 뒤집힘.
    this.braking = !!(dir && this.speed * dir < 0 && Math.abs(this.speed) > 0.025);
    this.shiftWaiting = false;
    if (this.braking) {
      this.pedal = 0;
      this._brakeDir = dir;
      this._reverseWait = REVERSE_DWELL;
      this.speed = Math.sign(this.speed) * Math.max(0, Math.abs(this.speed) - T.BRAKE * Math.abs(throttle) * dt);
    } else {
      if (dir !== this._brakeDir) this._brakeDir = this._reverseWait = 0;
      else if (this._reverseWait > 0) this._reverseWait = Math.max(0, this._reverseWait - dt);
      const waiting = this.shiftWaiting = this._reverseWait > 0;
      if (waiting && Math.abs(this.speed) <= 0.025) this.speed = 0;
      const goal = waiting ? 0 : throttle;
      const rate = Math.abs(goal) > Math.abs(this.pedal) ? T.PEDAL_RATE : T.PEDAL_RATE * 1.6;
      this.pedal += (goal - this.pedal) * ease(dt, rate);
      const p = this.pedal;
      if (p > 0.02) {
        if (this.speed >= 0) this.speed += p * T.ACC * Math.max(0, 1 - this.speed / T.MAX) * dt;
        else this.speed = Math.min(0, this.speed + T.BRAKE * p * dt);
      } else if (p < -0.02) {
        if (this.speed > 0) this.speed = Math.max(0, this.speed + T.BRAKE * p * dt);
        else this.speed -= -p * T.REV_ACC * Math.max(0, 1 + this.speed / T.REV_MAX) * dt;
      }
      // 손을 떼면 기존처럼 자연스럽게 굴러감.
      const coast = Math.abs(p) < 0.1 ? 1 : 0.25;
      const dec = (T.ROLL + Math.abs(this.speed) * T.DRAG * 0.3) * coast * dt;
      this.speed = Math.sign(this.speed) * Math.max(0, Math.abs(this.speed) - dec);
    }
    this.speed = Math.max(-T.REV_MAX, Math.min(T.MAX, this.speed));
    const v = Math.abs(this.speed);
    const target = steerInput * T.STEER_MAX / (1 + v * 0.12);
    const rate = !steerInput || this.steer * target < 0 ? T.STEER_RATE * 1.65 : T.STEER_RATE;
    this.steer += (target - this.steer) * ease(dt, rate);
    const turn = T.TURN * (1 + (T.LOW_TURN || 0) * Math.max(0, 1 - v / 2.7));
    this.heading -= this.steer * this.speed * dt * turn;
    this.x += Math.sin(this.heading) * this.speed * dt;
    this.z += Math.cos(this.heading) * this.speed * dt;
    this.wheelSpin += this.speed * dt / T.WHEEL;
  }

  /** 자전거 한 걸음 (BIKE 주석 참고). lean = 차체 기울기(rad, +면 오른쪽), crank = 페달 각, pushing = 지금 밟는 중 */
  _stepBike(dt, throttle, steerInput) {
    const T = this.spec;
    this.lean ??= 0; this.crank ??= 0;
    const fwd = Math.max(0, throttle), back = Math.max(0, -throttle);
    // 페달: 밟을 때는 빨리 들어가고, 놓으면 바로 쉼
    this.braking = back > 0.02 && this.speed > 0.05;
    this.shiftWaiting = false;
    if (back > 0.02) this.pedal = 0; // 브레이크를 누르는 순간 페달의 남은 힘이 더해지지 않게
    else this.pedal += (fwd - this.pedal) * ease(dt, fwd > this.pedal ? T.PEDAL_RATE : T.PEDAL_RATE * 2);
    this.pushing = this.pedal > 0.05 && this.speed >= -0.05;
    if (this.pushing) {
      // 크랭크 반 바퀴마다 힘이 실림 (|sin| 박자). 속도가 오를수록 페달이 빨리 돌아감
      this.crank += dt * Math.PI * 2 * (T.CADENCE * (0.55 + 0.45 * Math.min(1, this.speed / T.MAX)));
      const beat = 1 - T.SURGE + T.SURGE * 2 * Math.abs(Math.sin(this.crank));
      this.speed += this.pedal * T.ACC * beat * Math.max(0, 1 - this.speed / T.MAX) * dt;
    }
    if (back <= 0.02 || this.speed > 0.05) this._stopT = 0;
    if (back > 0.02) {
      if (this.speed > 0.05) this.speed = Math.max(0, this.speed - T.BRAKE * back * dt); // 손 브레이크
      else { // 정지 구간에선 내리막·소수점 잔속도로 앞으로 구르지 않게 고정
        if (this.speed >= 0) this.speed = 0;
        this._stopT += dt;
        this.shiftWaiting = this._stopT <= BIKE_REVERSE_DWELL;
        if (!this.shiftWaiting) this.speed = Math.max(-T.REV_MAX, this.speed - T.REV_ACC * back * dt);
      }
    } else if (this.speed < 0) this.speed = Math.min(0, this.speed + T.BRAKE * 0.5 * dt);
    // 프리휠 감속 (작음)
    const dec = (T.ROLL + Math.abs(this.speed) * T.DRAG * 0.3) * dt;
    this.speed = Math.sign(this.speed) * Math.max(0, Math.abs(this.speed) - dec);
    // 기울기: 입력을 따라 빠르게, 멈춰 있으면 거의 안 기움
    const v = Math.abs(this.speed), moving = Math.min(1, v / 2);
    const leanT = steerInput * T.LEAN_MAX * moving;
    this.lean += (leanT - this.lean) * ease(dt, T.LEAN_RATE * (!steerInput ? 1.45 : 1));
    this.steer = this.lean / T.LEAN_MAX * T.STEER_MAX; // 핸들 모양 (보이기용)
    // 회전 속도: 기운 만큼 (v·tanθ/… 대신 게임용으로 낮은 속도에서 날렵하게, 높은 속도에서 넓게)
    let yawRate = (this.lean / T.LEAN_MAX) * (2.6 / (1 + v * 0.12)) * moving;
    if (v < 0.6) yawRate += steerInput * T.WALK_TURN * (1 - v / 0.6); // 거의 멈춤: 발로 끌며 방향 바꾸기
    this.heading -= yawRate * dt * Math.sign(this.speed || 1);
    // 급하게 돌면 속도가 조금 줄어듦
    this.speed -= Math.sign(this.speed) * Math.min(Math.abs(this.speed), Math.abs(yawRate) * v * T.SCRUB * 0.1 * dt);
    this.speed = Math.max(-T.REV_MAX, Math.min(T.MAX, this.speed));
    this.x += Math.sin(this.heading) * this.speed * dt;
    this.z += Math.cos(this.heading) * this.speed * dt;
    this.wheelSpin += this.speed * dt / T.WHEEL;
  }
}
