// 놀다가 막히던 곳: 창 닫기 키·미니게임 별 경험치·타는 중 저장·낚시꾼 하트 보상·모두 판매 확인
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';

const store = new Map();
globalThis.localStorage = { getItem: (k) => store.get(k) ?? null, setItem: (k, v) => store.set(k, String(v)), removeItem: (k) => store.delete(k) };
const { Input } = await import('../src/game/input.js');
const S = await import('../src/game/save.js');
const { neededGoods, wantedGoods, needText } = await import('../src/ui/needs.js');
const { Orders } = await import('../src/game/sim/farmcraft.js');
const { Economy } = await import('../src/game/sim/economy.js');
const { AutoPlay } = await import('../src/game/autoplay.js');
const { RiceSim, RICE_STAGES } = await import('../src/game/sim/rice.js');
const { WeatherService } = await import('../src/game/weather.js');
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

test('필요한 물건 표시: 주문과 부탁 개수를 따로 세고, 필요 없으면 빈 글자', () => {
  const g = { economy: new Economy(), world: { day: 2 }, farmcraft: { farmLevel: 1, orders: { today: () => [{ item: 'carrot', n: 5, done: false }, { item: 'egg', n: 2, done: true }] } },
    villagers: { state: { a: { request: { day: 2, item: 'carrot', n: 2, done: false } } } } };
  assert.equal(needText(wantedGoods(g).get('carrot')), '주문 5개 · 부탁 2개');
  assert.equal(needText(wantedGoods(g).get('egg')), '');
});

test('자동 진행: 장터에서 오늘 주문·부탁 몫은 남기고 나머지만 팖, 부탁을 들어주면 부탁 경험치', () => {
  const eco = new Economy(), sent = [];
  eco.bagOf('carrot').carrot = 12; eco.bagOf('egg').egg = 2;
  const g = { economy: eco, world: { day: 2 }, quests: { level: 1 }, villagers: { state: {}, fulfill: () => ({ reward: 10, gained: 1 }) },
    farmcraft: { farmLevel: 1, orders: { today: () => [{ item: 'carrot', n: 5, done: false }, { item: 'egg', n: 3, done: false }] } },
    npcs: { applyRewards() {} }, audio: { play() {} }, ui: { toast() {} }, onEvent: (e) => sent.push(e) };
  const a = Object.create(AutoPlay.prototype); a.g = g; a.earned = 0;
  // 파는 부분까지만 (장보기는 밭·목장 상태가 필요하므로 거기서 멈춤)
  try { a._shop(); } catch { /* 밭 없음 */ }
  assert.equal(eco.count('carrot'), 5, '주문 몫만 남음');
  assert.equal(eco.count('egg'), 2, '모자란 주문 물건은 그대로');
  a._deliver({ id: 'x', name: '이웃', n: {}, u: { playAction() {} } }, { item: 'carrot', n: 1 });
  assert.deepEqual(sent, ['vreq']);
});

test('비 오는 날 논: 물이 단계의 알맞은 높이를 넘지 않고, 이미 깊은 물은 빼지 않는 한 비로 늘지 않음', () => {
  const r = new RiceSim(1, () => 0.99), p = r.paddies[0];
  Object.assign(p, { state: 'growing', stage: 3, water: 0 });
  for (let i = 0; i < 100; i++) r.tick(0.1, { raining: true });
  assert.ok(p.water <= RICE_STAGES[3].water[1] && p.water > 1, `${p.water}`);
  Object.assign(p, { stage: 0, progress: 0, water: 7 });
  r.tick(1, { raining: true });
  assert.ok(p.water <= 7);
});

test('날씨를 직접 고르면 실시간 갱신(받는 중이던 것도)이 덮지 않고, 실시간을 누르면 다시 받음', async () => {
  const keep = { location: globalThis.location, fetch: globalThis.fetch };
  globalThis.location = { search: '' };
  let answer;
  globalThis.fetch = () => new Promise((r) => { answer = () => r({ json: async () => ({ current: { weather_code: 61, temperature_2m: 9, is_day: 1, cloud_cover: 90, wind_speed_10m: 2 } }) }); });
  try {
    const seen = [], w = new WeatherService((s) => seen.push(s.kind));
    w.loc = { lat: 35.95, lon: 126.96, name: '익산' };
    const flying = w.refresh();
    w.setPreset('snow'); answer(); await flying;
    assert.deepEqual([w.state.kind, w.source, seen], ['snow', 'manual', ['snow']]);
    await w.refresh();
    assert.equal(w.source, 'manual', '15분 갱신');
    w.override = null; const again = w.refresh(); answer(); await again;
    assert.deepEqual([w.state.kind, w.source], ['rain', 'live']);
  } finally { Object.assign(globalThis, keep); }
});

test('주문서·장터 창: 켜 둔 채 자정이 지나면 새 날로 다시 그리고, 지난 주문은 내지 않음', () => {
  const src = read('game/view/farmcraft_view.js'), body = src.slice(src.indexOf('openOrders()'), src.indexOf('숙성 가공 창'));
  assert.ok(body.indexOf('g.world.day !== shown) return fresh()') < body.indexOf('O.deliver(i'), '내기 전에 날짜 확인');
  assert.match(body, /setInterval\(\(\) => \{ if \(g\.ui\.panel !== p\) clearInterval\(clock\)/);
  assert.match(read('ui/panels/market.js'), /!== day\) \{ clearInterval\(this\._mkClock\);.*render\(\)/);
});

test('첫 물 주기를 배우는 중 비가 오면 비가 준 물도 셈, 다 배운 뒤에는 세지 않음', () => {
  const src = read('main.js'), fn = src.slice(src.indexOf('  rainWater() {'), src.indexOf('/** 그리기: 그림자'));
  const rainWater = new Function(`return function ${fn.trim().replace(/\s*$/, '')}`)();
  const sent = [], toasts = [], g = { farm: { sim: { rain: () => 2 } }, quests: { progress: {} }, flags: {}, ui: { toast: (t) => toasts.push(t) }, onEvent: (e, n) => sent.push([e, n]) };
  rainWater.call(g); rainWater.call(g);
  assert.deepEqual(sent, [['water', 2], ['water', 2]]);
  assert.equal(toasts.length, 1, '안내는 한 번');
  g.quests.progress.water3 = 3; rainWater.call(g);
  assert.equal(sent.length, 2);
});

test('트랙터 면허: 5칸을 못 채우고 내려도 다음에 이어서 세고, 화면의 보물 상자는 눌러서 열 수 있음', () => {
  const src = read('game/view/ride_view.js');
  assert.match(src, /if \(!\(this\.licCells < 5\)\) this\.licCells = 0;/);
  assert.match(src, /this\.licCells < 5 && \+\+this\.licCells === 5\) g\.onEvent\('tractor'\)/);
  assert.match(read('game/pointer.js'), /objs: \[c\.m\].*key: 'chest'/);
});
