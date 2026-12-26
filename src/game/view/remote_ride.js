import { heightAt, normalAt } from '../terrain.js';
import { RIDE_SPECS } from '../sim/tractor.js';
import { RIDES } from './ride_view.js';
import { makeBike, makeCart } from './ride_models.js';

const STEER_K = 1.5, STEER_MAX = 0.65; // 몸을 돌리는 만큼 앞바퀴를 꺾음
const originals = {}; // 자전거·카트 본 (기하·재질을 함께 씀)

function modelOf(game, id) {
  if (id === 'tractor') return game.assets.clone('tractor');
  return (originals[id] ||= id === 'bike' ? makeBike() : makeCart()).clone(true);
}

/**
 * 다른 접속자가 탄 탈것. 받은 자리는 '앉은 자리'라 유니코는 그대로 옮기고, 그 앞뒤 자리에 차체를 놓음.
 * 내 화면에 세워 둔 탈것과는 따로 (저마다 자기 농장의 탈것을 탐)
 */
export class RemoteRide {
  constructor(game, unico, id) {
    this.id = id;
    this.unico = unico;
    this.scene = game.world.scene;
    this.def = RIDES.find((r) => r.id === id);
    this.spec = RIDE_SPECS[id];
    this.model = modelOf(game, id);
    this.wheels = []; this.steers = [];
    this.model.traverse((o) => { if (/^Wheel/.test(o.name)) this.wheels.push(o); else if (/^Steer/.test(o.name)) this.steers.push(o); });
    const plow = this.model.getObjectByName('Plow');
    if (plow) plow.position.y = 0.5; // 쟁기는 들고 다님
    this.spin = 0;
    this.scene.add(this.model);
    unico.group.scale.setScalar(this.def.seat.scale);
    unico.pedalPhase = this.def.pedal ? 0 : null;
  }

  /** 매 프레임 (유니코 update 바로 앞): speed 는 앞(+)·뒤(-) 빠르기 */
  pose(dt, speed) {
    const u = this.unico, p = u.group.position, S = this.def.seat, M = this.model;
    const h = u.yaw, fx = Math.sin(h), fz = Math.cos(h);
    const x = p.x + fx * S.back - fz * S.side, z = p.z + fz * S.back + fx * S.side, y = heightAt(x, z);
    M.position.set(x, y, z);
    M.rotation.set(0, h, 0, 'YXZ');
    if (y > 0.01) { // 언덕: 비탈을 따라 기울임
      const n = normalAt(x, z, 0.8);
      M.rotation.x = -Math.atan2(n[0] * fx + n[2] * fz, n[1]);
      M.rotation.z = Math.atan2(n[0] * fz - n[2] * fx, n[1]);
    }
    this.spin += (speed / (this.spec.WHEEL || 0.5)) * dt;
    const turn = Math.atan2(Math.sin(u.facing - h), Math.cos(u.facing - h));
    const steer = Math.max(-STEER_MAX, Math.min(STEER_MAX, -turn * STEER_K));
    for (const w of this.wheels) w.rotation.x = this.spin;
    for (const s of this.steers) s.rotation.y = (s.name === 'SteerWheel' ? 1.6 : -0.8) * steer;
    // 유니코: 걷지 않고 자리에 앉아 감
    u.floorY = y + S.h;
    u.moving = u.swimming = false;
    if (this.def.pedal) { u.pedalPhase = this.spin * 0.5; u.pedalRest = Math.abs(speed) < 0.3; }
  }

  dispose() {
    this.scene.remove(this.model);
    const u = this.unico;
    u.group.scale.setScalar(1);
    u.floorY = null;
    u.pedalPhase = null; u.pedalRest = false;
  }
}
