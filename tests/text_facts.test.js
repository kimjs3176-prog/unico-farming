// 화면 글이 실제 규칙과 맞는지: 나는 곳·때, 부탁 말투
import test from 'node:test';
import assert from 'node:assert/strict';
import { ITEMS } from '../src/game/sim/items.js';
import { FishingSim } from '../src/game/sim/fishing.js';
import { Villagers } from '../src/game/sim/villagers.js';
import { bookHint, sourceOf } from '../src/ui/panels/bag.js';

test('도감 힌트: 호수에서 안 나는 물고기에는 호수라고 쓰지 않고, 반딧불이는 밤', () => {
  const s = new FishingSim();
  s.ctx = { lake: true };
  const got = new Set(s.pool());
  assert.ok(got.size > 5);
  for (const k of ['fish_loach', 'fish_minnow']) {
    assert.equal(got.has(k), false, k);
    assert.doesNotMatch(bookHint(ITEMS[k]), /호수/);
  }
  assert.match(bookHint(ITEMS.bug_firefly), /밤/);
});

test('꿀은 벌통, 벼 이삭은 논 옆 탈곡기로 안내', () => {
  assert.match(sourceOf('honey'), /벌통/);
  assert.match(sourceOf('paddy'), /탈곡기/);
});

test('할머니는 부탁도 할머니 말투로', () => {
  const v = new Villagers(), r = { item: 'carrot', n: 2, reward: 120 };
  assert.match(v.describeRequest(r, 'granny'), /가져다주겠니/);
  assert.match(v.describeRequest(r, 'kid'), /가져다 줄래/);
});
