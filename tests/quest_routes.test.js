import test from 'node:test';
import assert from 'node:assert/strict';
import { Quests, QUESTS } from '../src/game/sim/quests.js';
import { CHAPTERS, coreIds } from '../src/game/sim/chapters.js';
import { questFocus, questRoute, routeQuests } from '../src/ui/panels/quests.js';

const game = () => ({ quests: new Quests(), flags: {}, net: { remote: new Map() } });
const koatIds = (q) => routeQuests(q).koat.map((a) => a.id);

test('지금 할 일은 이야기·미수령 보상·수동 추적 우선순위를 HUD와 맞추고 저장을 바꾸지 않음', () => {
  const g = game(), Q = g.quests;
  assert.equal(questFocus(g).id, 'till1');
  Q.report('till');
  assert.equal(questFocus(g).complete, true);
  g.flags.pinQuest = 'plant3';
  const snapshot = JSON.stringify(Q);
  const hud = { id: 'plant3:seed', desc: '장터 여우에게 당근 씨앗 사기' };
  const focus = questFocus(g, hud, true);
  assert.equal(focus.pinned, true);
  assert.equal(focus.id, 'plant3');
  assert.equal(focus.desc, hud.desc, '지금 할 일은 HUD의 씨앗 안내를 그대로 표시');
  const stale = questFocus(g, { id: 'water3', desc: '이전 목표 안내' }, true);
  assert.doesNotMatch(stale.desc, /이전 목표/);
  assert.equal(JSON.stringify(Q), snapshot);
});

test('활동별 목표는 장 잠금·미수령 보상과 예전 저장의 이미 시작한 목표를 그대로 유지', () => {
  const g = game(), Q = g.quests;
  const first = routeQuests(Q);
  assert.ok(first.farm.some((q) => q.id === 'till1'));
  assert.ok(first.village.some((q) => q.id === 'book10'));
  assert.deepEqual(koatIds(Q), []);
  Q.progress.koat6 = 2; // 앞 장을 건너뛰어 체험한 예전 저장
  assert.deepEqual(koatIds(Q), ['koat6']);
  Q.progress.koat1 = 1;
  assert.deepEqual(koatIds(Q), ['koat1', 'koat6']);
  Q.claim('koat1');
  assert.deepEqual(koatIds(Q), ['koat6'], '이미 받은 보상은 활동별 목록에 중복되지 않음');
  delete Q.progress.koat6;
  delete Q.progress.koat1;
  delete Q.claimed.koat1;
  for (const id of coreIds(CHAPTERS[0])) Q.claimed[id] = true;
  assert.deepEqual(koatIds(Q), ['koat1'], '다음 장이 열린 뒤에만 방문 목표를 안내');
});

test('모든 활동이 한 갈래에만 속하고 계절 도전·마을 별점은 이야기 종료 후 안내', () => {
  const g = game(), Q = g.quests;
  for (const ch of CHAPTERS) for (const id of coreIds(ch)) Q.claimed[id] = true;
  for (const row of QUESTS) {
    assert.match(questRoute(row.id), /^(farm|village|koat)$/);
    assert.equal(Object.values(routeQuests(Q)).flat().filter((q) => q.id === row.id).length, Q.claimed[row.id] ? 0 : 1);
  }
  const weekly = { id: 'wk:0', kind: 'weekly', i: 0, complete: true };
  g.fallbackGoal = () => weekly;
  assert.equal(questFocus(g), weekly);
  const star = { id: 'star:home', kind: 'star', title: '별 보기' };
  g.fallbackGoal = () => star;
  assert.equal(questFocus(g), star);
});
