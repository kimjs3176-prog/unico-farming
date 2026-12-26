// 체험관 기술 도감 완성·스마트팜 부스트·논 숙련 별
import test from 'node:test';
import assert from 'node:assert/strict';
import { TechBook, TECH_CARDS } from '../src/game/sim/techbook.js';
import { DIVISIONS } from '../src/game/sim/koat.js';
import { KoatView } from '../src/game/view/koat_view.js';
import { SmartFarmView } from '../src/game/view/smartfarm_view.js';

test('부스를 되풀이해 들르면 기술 카드 18장이 모두 열리고, 특허 부스는 다시 눌러도 코인을 또 주지 않음', () => {
  let paid = 0;
  const v = Object.assign(Object.create(KoatView.prototype), { tech: new TechBook(), book: { stamps: {} }, game: {} });
  v.record = (id) => { paid++; const newStamp = !v.book.stamps[id]; v.book.stamps[id] = true; return { newStamp, card: v.tech.unlockNext(id) }; };
  const links = DIVISIONS.filter((d) => d.game.type === 'link');
  assert.ok(links.length > 0);
  for (let i = 0; i < 6; i++) for (const d of DIVISIONS) if (d.game.type === 'link') v.visitLink(d.id); else v.tech.unlockNext(d.id);
  assert.equal(v.tech.openCount, TECH_CARDS.length);
  assert.equal(paid, links.length);
});

test('스마트팜을 다시 해서 점수가 낮아도 남은 성장 부스트가 약해지거나 짧아지지 않음', () => {
  const g = { player: { unico: { clearAction() {}, playAction() {} } }, economy: { earn() {} }, onEvent() {}, ui: { hideSmartfarm() {} }, audio: { play() {} } };
  const v = Object.assign(Object.create(SmartFarmView.prototype), { game: g, t: 10, boostUntil: 130, boostMult: 2, sim: { result: () => ({ score: 60, money: 0, boost: 1.5, boostSeconds: 60 }) } });
  v.onFinish = () => {};
  v.finish();
  assert.deepEqual([v.boostMult, v.boostUntil], [2, 130]);
  v.t = 200; v.onFinish = () => {}; v.finish();
  assert.deepEqual([v.boostMult, v.boostUntil], [1.5, 260], '끝난 뒤에는 새 값');
});
