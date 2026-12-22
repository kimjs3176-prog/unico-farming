// 중반 플레이 화면: 초점 유지 · 팔기 묶음 · 치우기 단추 말 · 가로 폰 드론·낚시 · 가방 설명 · 편지함
import { ITEMS } from '../src/game/sim/items.js';
import { CROPS } from '../src/game/sim/crops.js';
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { LAND, PHONE, DESK, value } from './lib/css_env.js';
import * as market from '../src/ui/panels/market.js';
import * as chips from '../src/ui/cat_chips.js';
import * as touch from '../src/ui/touch_action.js';

const read = (p) => fs.readFileSync(new URL(`../${p}`, import.meta.url), 'utf8');

test('사고판 뒤 초점: 같은 물건의 같은 단추로, 물건이 사라지면 그 자리의 다음 단추로', async () => {
  const { refocusIndex } = await import('../src/ui/keep_focus.js');
  const b = (row, text, disabled = false) => ({ row, text, disabled });
  const list = [b('', '사기'), b('a', '1개'), b('a', '5개'), b('b', '1개'), b('b', '5개', true)];
  assert.equal(refocusIndex(list, { row: 'b', text: '1개', index: 3 }), 3);
  assert.equal(refocusIndex(list, { row: 'b', text: '5개', index: 4 }), 3, '못 누르게 되면 같은 줄의 다른 단추');
  assert.equal(refocusIndex(list, { row: 'gone', text: '전부 90', index: 2 }), 2, '사라진 줄이면 그 차례');
  assert.equal(refocusIndex([], { row: '', text: '', index: 0 }), -1);
});

test('팔기 목록: 작물·목장·물고기·곤충·가공품으로 나뉘어 골라 볼 수 있음', () => {
  assert.equal(chips.sellCat('carrot'), 'crop');
  assert.equal(chips.sellCat('egg'), 'ranch');
  assert.equal(chips.sellCat('fish_carp'), 'fish');
  assert.equal(chips.sellCat('rice_1'), 'crop');
  const ids = chips.SELL_CATS.map(([id]) => id);
  for (const k of ['carrot', 'egg', 'fish_carp', 'rice_1', 'goods_jam']) assert.ok(ids.includes(chips.sellCat(k)), k);
});

test('꾸미기에서 치울 소품 앞에 서면 큰 단추가 놓기가 아니라 치우기라고 말함', () => {
  assert.match(read('src/game/view/decor_view.js'), /key: 'decorpick', onInteract/);
  assert.match(read('src/ui/touch_action.js'), /decorpick: \['🧺', '치우기'\]/);
  assert.ok(touch);
});

test('가로 폰: 드론 뿌리기 단추는 판 옆에, 힘겨루기 중 알림은 왼쪽에', () => {
  assert.equal(value(LAND, '.drone-wrap:not(.portrait)', 'grid-auto-flow'), 'column');
  assert.notEqual(value(PHONE, '.drone-wrap:not(.portrait)', 'grid-auto-flow'), 'column');
  assert.equal(value(LAND, '#ui:has(> .reel-hud:not(.hidden)) > .toasts', 'right'), 'auto');
});

test('폰에서 창이 떠 있으면 알림은 가장 새 것 한 장만, PC 는 그대로', () => {
  const sel = 'body.panel-open:not(.panel-see) #ui > .toasts > .toast:not(:last-child)';
  assert.equal(value(LAND, sel, 'display'), 'none');
  assert.equal(value(PHONE, sel, 'display'), 'none');
  assert.notEqual(value(DESK, sel, 'display'), 'none');
});

test('가방: 고른 칸 설명은 창 아래에 붙어 목록이 길어도 보임', () => {
  for (const env of [DESK, PHONE, LAND]) assert.equal(value(env, '.panel > .bag-detail', 'position'), 'sticky');
});

test('편지함에서 연 편지를 닫으면 편지함으로 돌아가고, 다른 탭에서는 편지함이 내용을 밀지 않음', () => {
  assert.match(read('src/ui/letters.js'), /if \(o\.back\) this\.openQuests/);
  assert.match(read('src/ui/panels/quests.js'), /got > 0 && tabNow === 'story'/);
});

test('세로 폰에서 달걀 받기 규칙 글이 읽을 만한 크기로 커지고, PC 에서는 그대로', async () => {
  const { cardScale } = await import('../src/ui/minigames/egg_catch.js');
  const PHONE_W = 364, BOARD_W = 720, TEXT = 19, READABLE = 13.5;
  assert.ok(TEXT * cardScale(PHONE_W / BOARD_W) * (PHONE_W / BOARD_W) >= READABLE);
  assert.equal(cardScale(1), 1);
  assert.ok(460 * cardScale(0.1) <= BOARD_W, '판을 넘지 않음');
});

test('노트북 높이 창에서 큰 지도는 지도 옆에 장소 단추를 놓아 스크롤 없이 다 보임', () => {
  assert.equal(value({ w: 1366, h: 768, coarse: false }, '.map-panel', 'display'), 'grid');
  assert.notEqual(value(PHONE, '.map-panel', 'display'), 'grid');
});

test('폰의 팔기 종류 단추는 글자를 크게 해도 한 줄 (옆으로 밀기), PC 는 줄바꿈', () => {
  assert.equal(value(PHONE, '.mk-chips', 'flex-wrap'), 'nowrap');
  assert.equal(value(PHONE, '.mk-chips', 'overflow-x'), 'auto');
  assert.equal(value(DESK, '.mk-chips', 'flex-wrap'), 'wrap');
});

test('선물이 받아들여지지 않으면(오늘 이미 줌) 물건이 줄지 않음: 받은 것을 확인한 뒤에만 꺼냄', () => {
  const src = read('src/ui/panels/villager.js');
  const ok = src.indexOf('if (!r.ok)'), take = src.indexOf('eco.take(k, 1);');
  assert.ok(ok > 0 && take > ok);
});

test('선물·팔기 목록: 물건이 적거나 한 종류뿐이면 종류 단추를 붙이지 않고, 많으면 가진 종류만 보여 줌', () => {
  const FEW = ['carrot', 'egg', 'fish_carp'];
  assert.equal(chips.chipCats(FEW), null);
  const crops = Object.keys(CROPS), many = [...crops, ...Object.keys(ITEMS).filter((k) => ITEMS[k].cat === 'fish')];
  assert.ok(many.length > chips.SELL_CHIPS_MIN);
  assert.deepEqual(chips.chipCats(many).map(([id]) => id), ['all', 'crop', 'fish']);
  assert.equal(chips.chipCats(Array(chips.SELL_CHIPS_MIN + 1).fill('carrot')), null, '한 종류뿐');
});

test('달걀 받기 판: 세로 폰은 세로 판으로 화면을 크게 쓰고, 떨어지는 시간은 가로 판과 같음', async () => {
  const { eggBoard } = await import('../src/ui/minigames/egg_catch.js');
  const wide = eggBoard(1366, 768), tall = eggBoard(390, 780);
  assert.equal(wide.portrait, false);
  assert.ok(112 + wide.top - 78 >= 58, '점수 줄(아래 끝 58)이 암탉 볏을 덮지 않음');
  assert.equal(tall.portrait, true); assert.ok(tall.H > tall.W);
  const OLD = { H: 460, top: 0, fall: 1 }, time = (b) => { let y = 112 + b.top, vy = 80, t = 0; while (y < b.H - 78) { vy += 260 / 60; y += vy * b.fall / 60; t += 1 / 60; } return t; };
  for (const b of [wide, tall]) assert.ok(Math.abs(time(b) - time(OLD)) < 0.05);
  assert.ok(390 * 0.96 * tall.H / tall.W > 780 * 0.6, '화면 높이의 60% 넘게');
});

test('세로 폰의 긴 행동 안내는 오른쪽 카메라 단추를 덮지 않는 폭에서 줄을 바꿈', () => {
  const CAM = 48 + 14; // 단추 폭 + 화면 끝 여백
  const cut = +/- (\d+)px/.exec(value(PHONE, '.prompt', 'max-width'))[1];
  assert.ok(cut / 2 >= CAM, `${cut / 2} >= ${CAM}`);
});

test('폰의 아래 붙은 창은 오답으로 흔들릴 때 제자리에서만 흔들림 (가운데 맞춤 transform 을 덮어쓰지 않음)', () => {
  const css = read('src/ui/css/koat.css');
  const shake = /@keyframes panelshake \{.*\}/.exec(css)[0];
  assert.doesNotMatch(shake, /transform/);
});

test('씨앗 단추는 나타나자마자 제자리에 있음 (심기 단추 위를 미끄러지지 않음)', () => {
  const rules = [...read('src/ui/css/seed_chip.css').matchAll(/button\.seed-chip \{([^}]*)\}/g)].map((m) => m[1]).join(';');
  const tr = [...rules.matchAll(/transition:\s*([^;]+)/g)].at(-1)?.[1] ?? 'transform (단추 공통 규칙)';
  assert.doesNotMatch(tr, /transform/);
});
