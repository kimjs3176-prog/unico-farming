import test from 'node:test';
import assert from 'node:assert/strict';
import { TechBook, TECH_CARDS, TECH_BY_ID, QUIZ_REWARD, TECH_COMPLETE } from '../src/game/sim/techbook.js';
import { TECH_TEXT } from '../src/game/sim/techbook_text.js';
import { DIVISIONS } from '../src/game/sim/koat.js';
import { DECOR_BY_ID } from '../src/game/sim/decor.js';

test('카드: 본부마다 3장, id 겹치지 않음, 퀴즈는 보기 3개에 정답 칸이 맞음', () => {
  assert.equal(TECH_CARDS.length, DIVISIONS.length * 3);
  for (const d of DIVISIONS) assert.equal(TECH_CARDS.filter((c) => c.div === d.id).length, 3, d.id);
  assert.equal(new Set(TECH_CARDS.map((c) => c.id)).size, TECH_CARDS.length);
  assert.deepEqual(Object.keys(TECH_TEXT).sort(), TECH_CARDS.map((c) => c.id).sort(), '글이 모든 카드에 하나씩');
  for (const c of TECH_CARDS) {
    assert.equal(TECH_TEXT[c.id].options.length, 3, c.id);
    assert.ok(TECH_TEXT[c.id].desc.length > 20 && TECH_TEXT[c.id].q.length > 5, c.id);
    assert.ok(c.answer >= 0 && c.answer < 3, c.id);
  }
  // 정답 자리가 한쪽에 몰리지 않게 (찍기로 다 맞히지 않게)
  const at = [0, 1, 2].map((i) => TECH_CARDS.filter((c) => c.answer === i).length);
  assert.ok(Math.min(...at) >= 4, `정답 위치 ${at}`);
  assert.ok(DECOR_BY_ID[TECH_COMPLETE.decor], '완성 보상 소품');
});

test('부스를 통과할 때마다 그 본부 카드가 차례로 한 장씩, 다 열리면 null', () => {
  const b = new TechBook();
  const got = [b.unlockNext('seed'), b.unlockNext('seed'), b.unlockNext('seed')].map((c) => c.id);
  assert.deepEqual(got, TECH_CARDS.filter((c) => c.div === 'seed').map((c) => c.id));
  assert.equal(b.unlockNext('seed'), null);
  assert.equal(b.openCount, 3);
});

test('퀴즈: 잠긴 카드는 못 풂, 틀리면 보상 없이 다시, 처음 맞히면 보상 한 번', () => {
  const b = new TechBook();
  assert.equal(b.answer('drone', TECH_BY_ID.drone.answer), null, '잠김');
  b.unlock('drone');
  const wrong = (TECH_BY_ID.drone.answer + 1) % 3;
  assert.deepEqual(b.answer('drone', wrong), { ok: false, first: false, reward: null });
  assert.deepEqual(b.answer('drone', TECH_BY_ID.drone.answer), { ok: true, first: true, reward: QUIZ_REWARD });
  assert.deepEqual(b.answer('drone', TECH_BY_ID.drone.answer), { ok: true, first: false, reward: null });
  assert.equal(b.isMastered('drone'), true);
});

test('18장 모두 익히면 완성 보상 한 번', () => {
  const b = new TechBook();
  for (const c of TECH_CARDS) { b.unlock(c.id); b.answer(c.id, c.answer); }
  assert.equal(b.complete, true);
  assert.deepEqual(b.claim(), TECH_COMPLETE);
  assert.equal(b.claim(), null);
});

test('저장·불러오기: 모르는 카드 id 와 열리지 않은 익힘은 버림', () => {
  const b = new TechBook();
  b.unlock('patent'); b.answer('patent', TECH_BY_ID.patent.answer);
  const c = new TechBook(); c.load(JSON.parse(JSON.stringify(b)));
  assert.deepEqual(c.toJSON(), b.toJSON());
  const d = new TechBook(); d.load({ unlocked: { patent: true, hacked: true }, mastered: { rops: true }, rewarded: 1 });
  assert.deepEqual(d.toJSON(), { unlocked: { patent: true }, mastered: {}, rewarded: true });
});

test('KOAT 연결: 부스를 통과하면 결과에 그 본부 카드가 실리고, 저장 칸은 예전 스탬프 칸 + tech', async () => {
  // 준비
  const { KoatView } = await import('../src/game/view/koat_view.js');
  const { StampBook } = await import('../src/game/sim/koat.js');
  const g = { economy: { earn() {} }, audio: { play() {} }, player: { position: { x: 0, z: 0 }, unico: { playAction() {} } }, onEvent() {} };
  const kv = { game: g, book: new StampBook(), tech: new TechBook() };
  // 실행
  const fail = KoatView.prototype.record.call(kv, 'seed', 30);
  const pass = KoatView.prototype.record.call(kv, 'seed', 80);
  // 확인
  assert.equal(fail.card, undefined, '못 통과하면 카드 없음');
  assert.equal(pass.card.id, TECH_CARDS.find((c) => c.div === 'seed').id);
  const saved = KoatView.prototype.toJSON.call(kv);
  assert.equal(saved.stamps.seed, true, '예전 칸 그대로');
  assert.deepEqual(saved.tech.unlocked, { [pass.card.id]: true });
  const kv2 = { book: new StampBook(), tech: new TechBook() };
  KoatView.prototype.load.call(kv2, saved);
  assert.equal(kv2.tech.isOpen(pass.card.id), true);
  KoatView.prototype.load.call({ book: new StampBook(), tech: new TechBook() }, { stamps: { seed: true } }); // 예전 저장(tech 없음)도 오류 없이
});
