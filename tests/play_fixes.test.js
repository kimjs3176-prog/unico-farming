// 놀다가 막히던 곳: 창 닫기 키·미니게임 별 경험치·타는 중 저장·낚시꾼 하트 보상·모두 판매 확인
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';

const store = new Map();
globalThis.localStorage = { getItem: (k) => store.get(k) ?? null, setItem: (k, v) => store.set(k, String(v)), removeItem: (k) => store.delete(k) };
const { Input } = await import('../src/game/input.js');
const S = await import('../src/game/save.js');
const { neededGoods } = await import('../src/ui/panels/market.js');
const { Orders } = await import('../src/game/sim/farmcraft.js');
const { Economy } = await import('../src/game/sim/economy.js');
const read = (f) => fs.readFileSync(new URL(`../src/${f}`, import.meta.url), 'utf8');

test('창이 열려 입력이 꺼져 있어도 Esc 를 한 번 꺼내 쓸 수 있고, 꺼내면 다른 곳에서는 안 눌린 것으로 봄', () => {
  const i = Object.assign(Object.create(Input.prototype), { enabled: false, pressed: new Set(['Escape']), keys: new Set() });
  assert.equal(i.justPressed('Escape'), false, '창이 열리면 보통 키는 꺼짐');
  assert.equal(i.take('Escape'), true);
  assert.equal(i.take('Escape'), false);
  i.enabled = true;
  assert.equal(i.justPressed('Escape'), false);
});

test('미니게임 결과 한 판은 별 경험치 사건을 한 번만 보냄', () => {
  const src = read('ui/minigame_frame.js');
  assert.equal(src.split("onEvent?.('mgstars'").length - 1, 1);
});

test('탈것을 탄 채 저장하면 (0,0) 이 아니라 지금 내릴 자리로 저장', () => {
  const part = { toJSON: () => ({}) }, name = '농부';
  const g = { playerName: name, farm: { sim: part }, economy: { toJSON: () => ({ money: 1 }) }, quests: part, ranch: part, rice: part, nature: part, villagers: part, collection: part, koat: part,
    world: { time: 0.5, day: 2 }, player: { position: { x: 0, z: 0 } }, ride: { driving: true, parkSpot: () => ({ x: 12, z: -7 }) } };
  assert.equal(S.saveGame(g), true);
  assert.deepEqual(S.loadSave().player, { x: 12, z: -7 });
  g.ride.driving = false; g.player.position = { x: 3, z: 4 };
  S.saveGame(g);
  assert.deepEqual(S.loadSave().player, { x: 3, z: 4 });
});

test('낚시 의뢰 보고로 하트가 오르면 하트 보상을 줌 (버리지 않음)', () => {
  const line = read('game/view/npcs.js').split('\n').find((l) => l.includes("c === 'lakereq'"));
  assert.match(line, /applyRewards\(e, g\.villagers\.addFriend\(id, \d+\)\)/);
});

test('모두 판매: 가방에 있는 오늘 주문·부탁 물건만 골라 알리고, 낸 주문·지난 부탁은 빼고', () => {
  const eco = new Economy(), orders = new Orders(), day = 4;
  const g = { economy: eco, world: { day }, quests: { level: 3 }, farmcraft: { orders, farmLevel: 2 }, villagers: { state: {} } };
  assert.deepEqual(neededGoods(g), [], '빈 가방');
  const list = orders.today(day, 3, 2);
  for (const o of list) { const b = eco.bagOf(o.item); b[o.item] = o.n; }
  assert.deepEqual(new Set(neededGoods(g)), new Set(list.map((o) => o.item)));
  orders.deliver(0, day, 3, 2, () => true);
  assert.ok(!neededGoods(g).includes(list[0].item));
  g.villagers.state = { a: { request: { day: day - 1, item: list[0].item, done: false } } };
  assert.ok(!neededGoods(g).includes(list[0].item));
  g.villagers.state.a.request.day = day;
  assert.ok(neededGoods(g).includes(list[0].item));
});
