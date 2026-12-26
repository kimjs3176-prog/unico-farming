// 처음 10분(폰)과 화면 다듬기: 체험관 안내 · 물주기 말풍선 · 목표 칩 펼침 · 가로 폰 카드·알림 · 먼 산 · 봄 버드나무
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import * as guide from '../src/game/guide.js';
import { verbInLabel } from '../src/ui/touch_action.js';
import { ObjectiveUI } from '../src/ui/objective.js';
import * as tod from '../src/game/sim/tod.js';
import { seasonRole, LEAF_ROLE } from '../src/game/surface.js';
import { value, LAND, DESK } from './lib/css_env.js';

const read = (p) => fs.readFileSync(new URL(`../${p}`, import.meta.url), 'utf8');
const NIGHT_LIT_MAX = 0.2, RAIN_FOG = 0.4, BURIED = 0.7;

test('체험관 안에 들어오면 스탬프 없는 가장 가까운 부스로, 밖이면 입구로, 다 모으면 없음', () => {
  const gate = { x: 0, z: 0 }, booths = [{ x: 3, z: 0, d: { id: 'a' } }, { x: 6, z: 0, d: { id: 'b' } }];
  assert.equal(guide.nearestBooth(booths, {}, { x: 0, z: 0 }, gate).d.id, 'a');
  assert.equal(guide.nearestBooth(booths, { a: true }, { x: 0, z: 0 }, gate).d.id, 'b');
  assert.equal(guide.nearestBooth(booths, { a: true, b: true }, { x: 0, z: 0 }, gate), null);
  assert.equal(guide.nearestBooth(booths, {}, { x: 40, z: 0 }, gate), null);
});

test("'물주기'와 '물 주기'는 같은 말로 봄 (동사 알약을 또 붙이지 않음)", () => {
  assert.equal(verbInLabel('물주기', '💧 물 주기'), true);
  assert.equal(verbInLabel('수확', '💧 물 주기'), false);
});

test('목표 칩: 컷신 중에는 새 목표를 본 것으로 치지 않아, 끝난 뒤 설명이 펼쳐짐', () => {
  const o = { style: {}, classList: { toggle() {} }, querySelector: () => null, set innerHTML(_) {} };
  const ui = { ...ObjectiveUI, objective: o, game: { cinema: { locked: true }, dialogue: {} }, _objPeek() {} };
  const q = { id: 'till1', title: '첫 밭 갈기', desc: '', goal: 1, count: 0, complete: false };
  try { ui.setObjective(q, null, 0); } catch { /* 화면 조각은 흉내만 */ }
  assert.equal(ui._objPk, undefined);
  ui.game.cinema.locked = false;
  try { ui.setObjective(q, null, 0); } catch { /* 위와 같음 */ }
  assert.equal(ui._objPk, 'till1|false');
});

test('가로 폰: 장 완료 카드 단추는 늘 보이게 붙고, 창이 떠 있으면 알림이 창 위', () => {
  assert.equal(value(LAND, '.chcard button.ch-go', 'position'), 'sticky');
  assert.notEqual(value(DESK, '.chcard button.ch-go', 'position'), 'sticky');
  assert.equal(value(LAND, 'body.panel-open:not(.panel-see) #ui > .toasts', 'z-index'), '11');
});

test('폰 메뉴에 퀘스트가 있고, 처음 카메라 도움말은 첫 이야기가 끝난 뒤에 나옴', () => {
  assert.match(read('src/ui/actionbar.js'), /mk\('quest', '퀘스트', \(\) => this\.openQuests\(\)\)/);
  assert.match(read('src/main.js'), /if \(this\._introPending \|\| !this\.flags\.intro \|\|[^\n]*setTimeout\(tick, 1500\)/);
});

test('먼 산: 낮은 그대로, 밤은 어둡게, 비·안개에는 묻힘', () => {
  const day = { ...tod.ridgeLook(1, { fog: 0 }) }, night = { ...tod.ridgeLook(0, { fog: 0 }) }, rain = { ...tod.ridgeLook(1, { fog: RAIN_FOG }) };
  assert.deepEqual([day.lit, day.wx], [1, 0]);
  assert.ok(night.lit < NIGHT_LIT_MAX);
  assert.ok(rain.wx > BURIED);
  assert.ok(tod.ridgeLook(1, { fog: 1 }).wx <= 0.95);
});

test('봄 꽃송이는 둥근 나무만: 버드나무·자작나무는 따로', () => {
  assert.notEqual(seasonRole('willow_1'), LEAF_ROLE.canopy);
  assert.notEqual(seasonRole('birch_1'), LEAF_ROLE.canopy);
  assert.equal(seasonRole('tree_1'), LEAF_ROLE.canopy);
});
