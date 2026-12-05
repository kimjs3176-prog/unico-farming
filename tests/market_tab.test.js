// 장터를 열 때 처음 보이는 탭 (src/ui/panels/market.js marketStartTab)
import test from 'node:test';
import assert from 'node:assert/strict';
import { marketStartTab } from '../src/ui/panels/market.js';

test('목표가 "팔기"이고 팔 작물이 있으면 → 팔기 탭으로 열림 (처음 5분: 사기 탭 씨앗 목록 아래에 숨지 않게)', () => {
  assert.equal(marketStartTab({ goal: 'sell', hasGoods: true }), 'sell');
  assert.equal(marketStartTab({ last: 'buy', goal: 'sell', hasGoods: true }), 'sell', '지난번 사기 탭이어도');
});

test('팔 것이 없거나 목표가 팔기가 아니면 → 지난번 탭, 처음이면 사기', () => {
  assert.equal(marketStartTab({ goal: 'sell', hasGoods: false }), 'buy');
  assert.equal(marketStartTab({ goal: 'plant', hasGoods: true }), 'buy');
  assert.equal(marketStartTab({ last: 'cos', goal: null, hasGoods: true }), 'cos');
});

test('탭을 정해서 열면 → 그 탭 (목표와 상관없이)', () => {
  assert.equal(marketStartTab({ tab: 'fac', last: 'buy', goal: 'sell', hasGoods: true }), 'fac');
});
