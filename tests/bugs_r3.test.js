// 밤잠 효과 시간 · 없어진 작물이 든 저장 · 가득 찬 소품 보관함 · 새끼 성장 알림 · 양 몰이 중 탈것
import test from 'node:test';
import assert from 'node:assert/strict';
import { FarmSim } from '../src/game/sim/farm.js';
import { RanchSim, GROW_TIME } from '../src/game/sim/ranch.js';
import { DecorSim } from '../src/game/sim/decor.js';
import * as angling from '../src/game/sim/angling.js';
import { RideView } from '../src/game/view/ride_view.js';

const NIGHT = 90, STEP = 0.05, CLOSE = 0.003, FULL = 99;
const near = (a, b, msg) => assert.ok(Math.abs(a - b) < CLOSE, `${msg}: ${a} ≈ ${b}`);

/** 물·호미질이 잠든 사이 끝나는 옥수수 밭 */
function corn() {
  const F = new FarmSim(3, 2);
  F.rng = () => 0.99;
  Object.assign(F.plots[0], { state: 'growing', crop: 'corn', progress: 0, water: 45, weeds: false, loose: 12 });
  return F;
}

test('밤잠: 호미질 효과는 남은 시간만큼만 곱해지고 다 쓰임 (깨어서 기다린 것과 같음)', () => {
  const a = corn(), b = corn();
  a.night(NIGHT);
  for (let t = 0; t < NIGHT; t += STEP) { b.tick(STEP); b.plots[0].weeds = false; }
  near(a.plots[0].progress, b.plots[0].progress, '자란 만큼');
  assert.equal(a.plots[0].loose, 0);
});

test('밤잠: 스마트팜 효과가 1초 남았으면 밤새 2배로 자라지 않음', () => {
  const plain = corn(), short = corn(), full = corn();
  short.boost = full.boost = 2;
  plain.night(NIGHT); short.night(NIGHT, 1); full.night(NIGHT, NIGHT);
  assert.ok(short.plots[0].progress < plain.plots[0].progress * 1.1);
  near(full.plots[0].progress, plain.plots[0].progress * 2, '밤새 남았으면 2배');
});

test('저장에 없어진 작물이 있으면 그 칸만 빈 밭이 되고 게임은 이어짐', () => {
  const F = new FarmSim(3, 2);
  F.load({ plots: [{ state: 'growing', crop: 'durian', progress: 0.5 }, { state: 'growing', crop: 'carrot', progress: 0.5 }] });
  assert.equal(F.plots[0].state, 'tilled');
  assert.equal(F.plots[0].crop, null);
  assert.equal(F.plots[1].crop, 'carrot');
  F.tick(1);
});

test('저장된 최고 물고기가 없어진 종류면 기록만 비우고 낚시는 이어짐', () => {
  const Cls = Object.values(angling).find((C) => typeof C === 'function' && C.prototype?.canUpgrade);
  const A = new Cls();
  A.load({ biggest: { fish: 'fish_nope', size: 10 } });
  assert.equal(A.biggest, null);
});

test('소품 보관함이 가득이면 치우지 않고 그대로 두며, 옮기기는 됨', () => {
  const D = new DecorSim();
  D.placed = [{ id: 'bench', x: 5, z: 5, rot: 0 }];
  D.stored = { bench: FULL };
  assert.equal(D.pickUp(0), null);
  assert.equal(D.placed.length, 1);
  assert.equal(D.stored.bench, FULL);
  assert.equal(D.pickUp(0, true).id, 'bench');
});

test('아기 동물이 쓰다듬기로 다 자라도 자랐다는 알림이 나옴', () => {
  const R = new RanchSim([{ type: 'cow' }]);
  const a = R.animals[0];
  a.baby = true; a.age = GROW_TIME - 5;
  R.pet(a, 1);
  R.tick(1);
  assert.deepEqual(R.lastGrown, [a]);
});

test('양 몰이 중에는 탈것에 타지 않음 (시간이 멈추지 않게)', () => {
  const v = { game: { herding: { active: true } }, current: null };
  RideView.prototype.mount.call(v, { vehicle: { heading: 0 } });
  assert.equal(v.current, null);
});
