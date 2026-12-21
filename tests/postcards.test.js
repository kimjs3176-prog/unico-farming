import test from 'node:test';
import assert from 'node:assert/strict';
import { HILLS } from '../src/game/terrain.js';
import { SEASONS } from '../src/game/sim/season.js';
import { Postcards, POSTCARD_TOTAL } from '../src/game/sim/postcards.js';
import { lookoutPennant } from '../src/game/view/lookout_art.js';
import { postcardArt } from '../src/ui/panels/postcards.js';
import { ExploreView } from '../src/game/view/explore_view.js';

test('계절마다 전망대별 한 장, 다음 해에는 중복 집계하지 않음', () => {
  const book = new Postcards();
  for (const h of HILLS) for (const [i, s] of SEASONS.entries()) {
    const day = i * 7 + 1;
    assert.ok(book.record(h.id, day));
    assert.equal(book.date(h.id, s.id), day);
    assert.equal(book.record(h.id, day + 28), false);
  }
  assert.equal(book.count, POSTCARD_TOTAL);
  assert.equal(POSTCARD_TOTAL, 16);
});

test('기존 저장의 방문·상자 기록을 유지하고, 새 엽서 저장만 추가', () => {
  const view = Object.create(ExploreView.prototype);
  view.postcards = new Postcards();
  view.load({ seen: { sunrise: true }, opened: { c1: 3 } });
  assert.equal(view.postcards.count, 0);
  assert.ok(view.postcards.record('sunrise', 8));
  const snap = JSON.parse(JSON.stringify(view.toJSON()));
  view.load(snap);
  assert.deepEqual(view.toJSON(), { seen: { sunrise: true }, opened: { c1: 3 }, postcards: { 'sunrise:summer': 8 } });
  view.postcards.load({ 'sunrise:spring': 8, 'sunrise:summer': 8, 'west:winter': '22', 'random:summer': 8 });
  assert.deepEqual(view.postcards.toJSON(), { 'sunrise:summer': 8 });
});

test('다녀온 언덕은 다음 계절 엽서를 주되 첫 방문 코인은 다시 주지 않음', () => {
  const view = Object.create(ExploreView.prototype), H = HILLS[0];
  let paid = 0;
  Object.assign(view, { seen: {}, postcards: new Postcards(), game: {
    world: { day: 1 }, player: { unico: { playAction() {} } },
    cinema: { play(steps) { steps.at(-1).run(); } },
    economy: { earn: n => { paid += n; } }, ui: { toast() {} },
    audio: { play() {} }, fx: { burst() {} }, onEvent() {},
  } });
  view.view({ H, ...H.lookout });
  view.game.world.day = 8;
  view.view({ H, ...H.lookout });
  view.view({ H, ...H.lookout });
  assert.equal(view.postcards.count, 2);
  assert.equal(paid, 100);
});

test('네 전망대에는 재사용하는 단일 메시, 엽서는 서로 다른 계절/장소 그림', () => {
  const all = new Set();
  for (const hill of HILLS) {
    const flag = lookoutPennant(hill.id);
    assert.ok(flag.isMesh);
    assert.equal(flag.geometry, lookoutPennant(hill.id).geometry);
    assert.equal(flag.geometry.attributes.position.count, flag.geometry.attributes.color.count);
    for (const s of SEASONS) all.add(postcardArt(hill.id, s.id));
  }
  assert.equal(all.size, POSTCARD_TOTAL);
});
