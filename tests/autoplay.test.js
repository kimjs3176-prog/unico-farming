import test from 'node:test';
import assert from 'node:assert/strict';
import { chooseTask, shopList, bestSeed, bestUnlocked, cropValue, SELL_AT, RESERVE } from '../src/game/sim/autoplay.js';
import { CROPS, FEED_PRICE } from '../src/game/sim/crops.js';

const base = (o = {}) => ({ pos: { x: 0, z: 0 }, plots: [], animals: [], feed: 0, sellCount: 0, shop: { seeds: null, feed: 0 }, market: { x: 3, z: -7 }, ...o });

test('할 일이 없으면 null', () => {
  assert.equal(chooseTask(base({ plots: [{ i: 0, x: 1, z: 1, type: 'wait' }] })), null);
});

test('급한 일이 먼저: 수확 > 물 > 밭 갈기 (거리가 비슷할 때)', () => {
  const plots = [{ i: 0, x: 2, z: 0, type: 'till' }, { i: 1, x: 3, z: 0, type: 'water' }, { i: 2, x: 4, z: 0, type: 'harvest' }];
  assert.equal(chooseTask(base({ plots })).i, 2);
  assert.equal(chooseTask(base({ plots: plots.slice(0, 2) })).i, 1);
});

test('바로 옆의 덜 급한 일 vs 아주 먼 급한 일: 거리도 따짐', () => {
  const plots = [{ i: 0, x: 1, z: 0, type: 'water' }, { i: 1, x: 60, z: 0, type: 'harvest' }];
  assert.equal(chooseTask(base({ plots })).i, 0);
});

test('건너뛰기 목록의 대상은 고르지 않음', () => {
  const plots = [{ i: 0, x: 1, z: 0, type: 'harvest' }, { i: 1, x: 5, z: 0, type: 'water' }];
  assert.equal(chooseTask(base({ plots, skip: new Set(['plot:0']) })).i, 1);
});

test('동물: 사료가 없으면 사료 주기는 건너뜀, 밤에는 수확만', () => {
  const animals = [{ id: 1, x: 2, z: 0, type: 'feed' }, { id: 2, x: 9, z: 0, type: 'brush' }];
  assert.equal(chooseTask(base({ animals, feed: 0 })).id, 2);
  assert.equal(chooseTask(base({ animals, feed: 3 })).id, 1);
  const night = [{ id: 1, x: 2, z: 0, type: 'pet', sleeping: true }, { id: 2, x: 20, z: 0, type: 'collect', sleeping: true }];
  assert.equal(chooseTask(base({ animals: night })).id, 2);
});

test('장터: 가방이 차면 감, 씨앗이 없어 막혔을 때는 살 수 있을 때만 감', () => {
  assert.equal(chooseTask(base({ sellCount: SELL_AT })).kind, 'market');
  const blocked = base({ plots: [{ i: 0, x: 1, z: 0, type: 'need_seed' }] });
  assert.equal(chooseTask(blocked), null); // 살 돈도 팔 것도 없음
  const canBuy = { ...blocked, shop: { seeds: { crop: 'carrot', n: 3 }, feed: 0 } };
  assert.equal(chooseTask(canBuy).kind, 'market');
  // 다른 할 일이 있으면 그걸 먼저 (장터는 덜 급함)
  const withWork = { ...canBuy, plots: [...canBuy.plots, { i: 1, x: 2, z: 0, type: 'water' }] };
  assert.equal(chooseTask(withWork).type, 'water');
  // 씨앗이 없어 막혔으면 밭 갈기보다 장터가 먼저
  const tillMore = { ...canBuy, plots: [...canBuy.plots, { i: 2, x: 2, z: 0, type: 'till' }] };
  assert.equal(chooseTask(tillMore).kind, 'market');
});

test('가방이 가득 차면 장터가 거의 최우선', () => {
  const plots = [{ i: 0, x: 3, z: -6, type: 'pet' }, { i: 1, x: 3, z: -6, type: 'till' }];
  assert.equal(chooseTask(base({ plots, sellCount: SELL_AT + 5 })).kind, 'market');
});

test('씨앗 고르기: 가진 것 중 이익이 큰 것, 해금된 것 중 가장 좋은 것', () => {
  assert.equal(bestSeed({ carrot: 2, cabbage: 0 }), 'carrot');
  assert.equal(bestSeed({}), null);
  const two = Object.keys(CROPS).filter((k) => CROPS[k].unlockLevel <= 2);
  const best = bestUnlocked(2);
  for (const k of two) assert.ok(cropValue(best) >= cropValue(k));
  assert.equal(bestUnlocked(1), 'carrot');
});

test('장보기: 남겨 둘 돈은 쓰지 않고, 사료 먼저, 필요한 만큼만', () => {
  const s = shopList({ money: 200, level: 1, seedsOwned: 1, plotsFree: 5, feed: 0, hungry: 2 });
  assert.equal(s.feed, 2);
  assert.deepEqual(s.seeds, { crop: 'carrot', n: 4 });
  assert.ok(s.cost <= 200 - RESERVE);
  const poor = shopList({ money: RESERVE + 5, level: 1, seedsOwned: 0, plotsFree: 5, feed: 0, hungry: 0 });
  assert.equal(poor.seeds, null);
  assert.equal(poor.cost, 0);
  const none = shopList({ money: 999, level: 1, seedsOwned: 9, plotsFree: 3, feed: 5, hungry: 2 });
  assert.equal(none.seeds, null); assert.equal(none.feed, 0);
  const capped = shopList({ money: 99999, level: 1, seedsOwned: 0, plotsFree: 40, feed: 0, hungry: 40 });
  assert.ok(capped.seeds.n <= 10 && capped.feed <= 10);
  assert.ok(capped.feed * FEED_PRICE + capped.seeds.n * CROPS[capped.seeds.crop].seedPrice === capped.cost);
});

test('그 밖의 콘텐츠: 불청객 쫓기는 가장 급하고, 곤충 잡기는 가장 느긋함', () => {
  const extra = [{ kind: 'spot', type: 'bug', key: 'bug:0', x: 1, z: 0 }, { kind: 'spot', type: 'shoo', key: 'shoo:1', x: 12, z: 0 }];
  assert.equal(chooseTask(base({ extra, plots: [{ i: 0, x: 2, z: 0, type: 'water' }] })).key, 'shoo:1');
  assert.equal(chooseTask(base({ extra: [extra[0]], plots: [{ i: 0, x: 2, z: 0, type: 'till' }] })).key, 'plot:0');
  assert.equal(chooseTask(base({ extra: [extra[0]] })).key, 'bug:0');
});

test('그 밖의 콘텐츠: 건너뛰는 대상은 고르지 않음', () => {
  const extra = [{ kind: 'spot', type: 'honey', key: 'honey:0', x: 1, z: 0 }];
  assert.equal(chooseTask(base({ extra, skip: new Set(['honey:0']) })), null);
});

test('볍씨가 없어 모내기를 못 하면 볍씨를 사러 장터에 감', () => {
  const shop = shopList({ money: 500, level: 1, seedsOwned: 0, plotsFree: 0, feed: 0, hungry: 0, riceFree: 3, riceSeeds: 0 });
  assert.equal(shop.rice, 3);
  const t = chooseTask(base({ shop, riceBlocked: true }));
  assert.equal(t.kind, 'market');
  assert.equal(shopList({ money: 500, level: 1, seedsOwned: 0, plotsFree: 0, feed: 0, hungry: 0, riceFree: 2, riceSeeds: 2 }).rice, 0);
});

test('같은 콘텐츠만 계속하지 않음: 최근에 논 일을 많이 했으면 비슷한 급의 밭 일을 먼저', () => {
  const extra = [{ kind: 'spot', type: 'rice_water', key: 'rice:0', x: 2, z: 0 }];
  const plots = [{ i: 0, x: 6, z: 0, type: 'water' }];
  assert.equal(chooseTask(base({ extra, plots })).key, 'rice:0');
  assert.equal(chooseTask(base({ extra, plots, recent: ['rice', 'rice', 'rice'] })).key, 'plot:0');
  // 불청객은 최근 기록과 상관없이 바로
  assert.equal(chooseTask(base({ extra: [{ kind: 'spot', type: 'shoo', key: 's', x: 9, z: 0 }], plots, recent: Array(8).fill('shoo') })).key, 's');
});

// 이야기 목표 먼저 (2026-12-05 품질 검토 1순위②: 목표가 '첫 밭 갈기'인데 과일 흔들기·사료·여물통부터 하고 코인 250→34)
test('이야기 목표가 밭 갈기 → 더 가까운 과일 흔들기·사료 주기·여물통보다 밭 갈기 먼저', () => {
  const plots = [{ i: 0, x: 20, z: 0, type: 'till' }];
  const animals = [{ id: 1, x: 3, z: 0, type: 'feed' }];
  const extra = [{ type: 'shake', key: 'tree:0', x: 2, z: 0 }, { type: 'trough', key: 'trough', x: 4, z: 0 }];
  const t = chooseTask(base({ plots, animals, extra, feed: 5, goal: 'till' }));
  assert.equal(t?.type, 'till', `고른 일: ${t?.type}`);
});

test('이야기 목표가 없으면 예전 순서 그대로 (가까운 과일 흔들기)', () => {
  const plots = [{ i: 0, x: 20, z: 0, type: 'till' }];
  const extra = [{ type: 'shake', key: 'tree:0', x: 2, z: 0 }];
  assert.equal(chooseTask(base({ plots, extra })).type, 'shake');
});

test('이야기 목표가 팔기 → 팔 것이 있으면 가방이 덜 찼어도 장터 먼저', () => {
  const plots = [{ i: 0, x: 2, z: 0, type: 'water' }];
  const t = chooseTask(base({ plots, sellCount: 3, goal: 'sell' }));
  assert.equal(t?.kind, 'market', `고른 일: ${t?.type}`);
  assert.equal(chooseTask(base({ plots, sellCount: 0, goal: 'sell' })).type, 'water'); // 팔 것이 없으면 다른 일
});

test('1장(첫 농사) 동안 장보기 → 사료·볍씨는 사지 않고 씨앗은 빈 밭 수만큼', () => {
  const s = { money: 250, level: 1, seedsOwned: 0, plotsFree: 4, feed: 0, hungry: 6, riceFree: 2, riceSeeds: 0 };
  const tut = shopList({ ...s, tutorial: true });
  assert.equal(tut.feed, 0, `사료 ${tut.feed}개`);
  assert.equal(tut.rice, 0, `볍씨 ${tut.rice}개`);
  assert.equal(tut.seeds?.n, 4, `씨앗 ${tut.seeds?.n}개`);
  const later = shopList(s);
  assert.ok(later.feed > 0, `1장 뒤에는 사료도 삼: ${later.feed}개`);
});

test('이야기 목표가 씨앗 심기인데 갈아 둔 밭이 없음 → 사료 주기보다 밭 갈기 먼저 (심기 전 단계)', () => {
  const plots = [{ i: 0, x: 15, z: 0, type: 'till' }, { i: 1, x: 16, z: 0, type: 'water' }];
  const animals = [{ id: 1, x: 2, z: 0, type: 'feed' }];
  const t = chooseTask(base({ plots, animals, feed: 5, goal: 'plant' }));
  assert.equal(t?.type, 'till', `고른 일: ${t?.type}`);
});
