// 놀다가 막히던 곳 2: 여물통·사료 하트, 도감 등록, 꾸미기 옮기다 그만두기, 양 몰이 그만하기, 모자
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { RanchSim } from '../src/game/sim/ranch.js';
import { Collection } from '../src/game/sim/collection.js';
import { DecorSim, DECOR_ALL, DECOR_BY_ID, DECOR_CATS_ALL } from '../src/game/sim/decor.js';
import { GameProgress } from '../src/game/game_progress.js';
import { GameTravel } from '../src/game/game_travel.js';
import { HerdingGame } from '../src/game/view/herding_game.js';
import { DecorView } from '../src/game/view/decor_view.js';
import '../src/ui/panels/festival_data.js';
const read = (f) => fs.readFileSync(new URL(`../src/${f}`, import.meta.url), 'utf8');

test('사료를 주다가 하트가 오르면 알려 주고, 여물통에서 먹다가 올라도 목록에 남음', () => {
  const s = new RanchSim([{ type: 'chicken' }, { type: 'cow' }].map((x, i) => ({ id: i + 1, name: '동물', ...x }))), a = s.animals.find((x) => !s.isBaby(x));
  a.aff = 19; a.fedTimer = 0; a.product = null; // 2 오르면 하트 하나
  const before = s.hearts(a), r = s.feed(a, 1);
  assert.ok(r, '먹음');
  assert.equal(r.heartUp, s.hearts(a) > before);
  for (const x of s.animals) { x.fedTimer = 0; x.product = null; x.aff = 0; }
  let need = 0; while (s.hearts(a) < 1) a.aff = ++need; // 하트가 오르는 애정 문턱
  a.aff = need - 1; s.trough = 5;
  s.tick(0.1, 2);
  assert.ok(s.lastAutoFed.includes(a));
  assert.deepEqual(s.lastHeartUp, [a]);
});

test('상자·반려견·정자에서 받은 과일은 도감에 등록되고, 과일이 아닌 것은 그대로', () => {
  let after = 0;
  const g = { collection: new Collection(), world: { day: 3 }, discover: GameProgress.discover, afterCollect() { after++; } };
  assert.equal(g.discover('fruit_apple'), true);
  assert.equal(g.discover('fruit_apple'), false, '두 번째');
  assert.equal(g.discover('compost'), false);
  assert.equal(g.collection.entries.fruit_apple.day, 3);
  assert.equal(after, 1);
  for (const f of ['explore_view', 'pet', 'town_view']) assert.match(read(`game/view/${f}.js`), /discover\?\.\(/, f);
});

test('꾸미기: 옮기다 그만두면 있던 자리로 돌아오고, 새 자리에 놓았으면 그대로', () => {
  const toasts = [], sim = new DecorSim();
  sim.store('bench'); sim.place('bench', 4, 5, 2, { money: 0, level: 99 });
  const v = Object.assign(Object.create(DecorView.prototype), { sim, build() {}, _highlight() {}, game: { ui: { toast: (t) => toasts.push(t) } } });
  const from = sim.pickUp(0);
  v.mode = { id: 'bench', moving: true, from };
  try { v.stop(); } catch { /* 시험에는 저장할 게임이 없음 */ }
  assert.deepEqual(sim.placed.map((p) => [p.id, p.x, p.z, p.rot]), [['bench', 4, 5, 2]]);
  assert.equal(sim.storedOf('bench'), 0);
  v.mode = { id: 'bench', moving: true, from: null };
  v.stop(true);
  assert.equal(sim.placed.length, 1);
});

test('꾸미기: 장애물이 아닌 꽃밭도 같은 자리에 겹쳐 놓지 못하고, 옆 칸(0.5m)에는 놓음', () => {
  const sim = new DecorSim();
  sim.store('flowerbed'); sim.place('flowerbed', 5, 5, 0, { money: 0, level: 99 });
  const v = Object.assign(Object.create(DecorView.prototype), { sim, zones: [], game: { world: { inWater: () => false, isBlocked: () => false, isBare: () => false } } });
  assert.match(v.whyNotHere(5, 5, 0), /겹쳐요/);
  assert.equal(v.whyNotHere(5.5, 5, 0), null);
});

test('꾸미기 축제 탭: 한글 이름이고, 엽전으로 바꾼 소품만 나옴', () => {
  const tab = DECOR_CATS_ALL.find(([c]) => c === 'fest');
  assert.match(tab[1], /축제/);
  assert.ok(DECOR_ALL.filter((d) => d.cat === 'fest').every((d) => d.tokens > 0));
  assert.ok(DECOR_BY_ID.fest_lantern);
  assert.match(read('game/view/decor_view.js'), /!\(x\.limited \|\| x\.tokens\) \|\| sim\.storedOf\(x\.id\) > 0/);
});

test('양 몰이: 하는 중에는 지도 이동이 막히고, 그만두면 정리하되 준비 중·끝난 뒤에는 무시', () => {
  assert.ok(GameTravel.travelBlock.call({ herding: { active: true } }));
  assert.equal(GameTravel.travelBlock.call({ herding: { active: false } }), null);
  let clean = 0;
  const h = { active: true, counting: true, done: false, quit: HerdingGame.quit, cleanup() { clean++; this.active = false; }, game: { ui: { toast() {} } } };
  h.quit(); assert.equal(clean, 0, '준비 중');
  h.counting = false; h.done = true; h.quit(); assert.equal(clean, 0, '끝난 뒤');
  h.done = false; h.quit(); h.quit(); assert.equal(clean, 1);
});

test('달걀 받기: 마우스를 움직이기만 해서는 시작하지 않고 누르거나 키를 눌러야 시작', () => {
  const src = read('ui/minigames/egg_catch.js');
  assert.doesNotMatch(src.split('\n').find((l) => l.includes('const move = (e)')), /started/);
  assert.match(src.split('\n').find((l) => l.includes("'pointerdown'")), /st\.started = true/);
});

test('행동 메뉴의 모자는 옷장과 같은 길(home.wear)로 써서 저장되고 남에게도 보임', () => {
  assert.match(read('ui/actionbar.js'), /home\.wear\(\{ hat:/);
});

test('켜 둔 창(공사·축사·퇴비통)은 1초마다 고치고, 창이 바뀌면 멈춤', () => {
  for (const [f, fn] of [['town_view', 'openRush(i) {'], ['ranch_view', 'openBarn() {'], ['farmcraft_view', 'openCompost() {']]) {
    const src = read(`game/view/${f}.js`), at = src.indexOf(`  ${fn}`), body = src.slice(at, src.indexOf('\n  }\n', at));
    assert.match(body, /setInterval\(/, f);
    assert.match(body, /g\.ui\.panel !== p\) return clearInterval\(timer\)/, f);
  }
});
