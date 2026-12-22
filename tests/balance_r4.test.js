// 진행·경제 다듬기: 의뢰 물고기 · 주문과 부탁의 시세 보장 · 겨울 눈 · 꿀 주문 · 해금 카드
import test from 'node:test';
import assert from 'node:assert/strict';
import { FishingSim as Fishing } from '../src/game/sim/fishing.js';
import * as FC from '../src/game/sim/farmcraft.js';
import { Villagers } from '../src/game/sim/villagers.js';
import * as SE from '../src/game/sim/season.js';
import { unlocksAt } from '../src/game/sim/unlocks.js';

/** 고정된 의사 난수 (LCG) */
const seeded = (s) => () => (s = (s * 1103515245 + 12345) % 2147483648) / 2147483648;
const CASTS = 6000;
const rate = (fish, want) => {
  const f = new Fishing(seeded(7)); let n = 0;
  for (let i = 0; i < CASTS; i++) if (f.cast({ lake: true, season: 'summer', want }) === fish) n++;
  return n / CASTS;
};

test('낚시꾼이 부탁한 물고기는 부탁이 있는 동안 두 배 넘게 자주 나오고, 다른 날은 그대로', () => {
  const base = rate('fish_catfish', null), asked = rate('fish_catfish', 'fish_catfish');
  assert.ok(base > 0);
  assert.ok(asked > base * 2, `${base} → ${asked}`);
  assert.equal(rate('fish_catfish', undefined), base);
});

test('시세가 두 배인 날의 주문·부탁은 장터에 파는 것보다 손해가 아님, 보통 날은 정해진 보상 그대로', () => {
  const N = 5, UNIT = 80, REWARD = 340;
  assert.ok(FC.fairPay(REWARD, N, UNIT) > UNIT * N);
  assert.equal(FC.fairPay(REWARD, N, 40), REWARD);
  const V = new Villagers(seeded(3)), id = Object.keys(V.state)[0];
  const r = V.requestFor(id, 1, ['carrot']), HOT = 500;
  assert.ok(V.fulfill(id, () => HOT).reward > HOT * r.n);
});

test('눈 오는 겨울: 계절과 날씨가 겹쳐 지나치게 느려지지 않음, 다른 계절의 눈은 전과 같음', () => {
  const FLOOR = 0.45;
  assert.ok(SE.snowGrowth('snow', 'winter') * SE.SEASON.winter.growth >= FLOOR);
  assert.equal(SE.snowGrowth('snow', 'spring'), 0.6);
  assert.equal(SE.snowGrowth('rain', 'winter'), 1);
});

test('꿀 주문은 비 오는 날 하루에 모을 수 있는 3병까지', () => {
  let honey = 0;
  for (let d = 1; d <= 400; d++) for (const o of FC.dailyOrders(d, 5, 5)) if (o.item === 'honey') { honey++; assert.ok(o.n <= 3, `${d}일 ${o.n}병`); }
  assert.ok(honey > 0);
});

test('레벨 6 해금 카드에는 건물 ★3 등급과 특별 소품이 나옴 (실제로 그때 열리는 것)', () => {
  const names = unlocksAt(6).map((u) => u.name);
  assert.ok(names.some((n) => n.includes('★3')), names.join());
  assert.ok(names.includes('꿀벌 통'), names.join());
});
