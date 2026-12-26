// 후반 균형: 옥수수·이웃 부탁·호수 의뢰·도감 표시
import test from 'node:test';
import assert from 'node:assert/strict';
import { cropValue } from '../src/game/sim/autoplay.js';
import { CROPS, PRODUCTS } from '../src/game/sim/crops.js';
import { ITEMS, seasonOnly } from '../src/game/sim/items.js';
import { Villagers } from '../src/game/sim/villagers.js';
import { dailyRequest } from '../src/game/sim/angling.js';
import { seasonOf } from '../src/game/sim/season.js';

const EASY_MAX = 0.21; // 드문 물고기 크기 조건: 범위의 이만큼 아래

test('마지막에 열리는 옥수수가 먼저 열리는 토마토보다 낫고, 딸기를 크게 넘지 않음', () => {
  assert.ok(cropValue('corn') > cropValue('tomato'), `${cropValue('corn')} > ${cropValue('tomato')}`);
  assert.ok(cropValue('corn') < cropValue('strawberry') * 1.1);
});

test('이웃 부탁 보상은 어떤 물건이든 기본값에 파는 것보다 많음', () => {
  const pool = [...Object.keys(CROPS), ...Object.keys(PRODUCTS)];
  const v = new Villagers();
  for (let i = 0; i < pool.length; i++) for (const r of [0, 0.5, 0.99]) {
    v.state.kid.request = null;
    let first = true;
    v.rng = () => { if (first) { first = false; return (i + 0.5) / pool.length; } return r; };
    const q = v.requestFor('kid', 1, pool), price = (CROPS[q.item] ?? PRODUCTS[q.item]).basePrice;
    assert.ok(q.reward > price * q.n, `${q.item} x${q.n}: ${q.reward}`);
  }
});

test('호수 의뢰: 드문 물고기와 겨울 사철 물고기는 크기 조건이 낮음', () => {
  for (let day = 1; day <= 112; day++) {
    const q = dailyRequest(day), it = ITEMS[q.fish], [a, b] = it.size;
    if (it.rarity >= 2 || (seasonOf(day).id === 'winter' && !it.seasons)) assert.ok(q.min <= Math.ceil(a + (b - a) * EASY_MAX), `${day} ${q.fish} ${q.min}`);
    assert.ok(q.min >= a);
  }
});

test('도감 ⏳ 표시는 철이 지나면 정말 안 나오는 것에만', () => {
  for (const [k, it] of Object.entries(ITEMS)) if ((it.cat === 'fish' || it.cat === 'bug') && seasonOnly(k)) assert.ok(it.strict, k);
  assert.ok(Object.keys(ITEMS).some(seasonOnly));
});
