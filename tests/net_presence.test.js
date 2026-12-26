// 다른 사람이 보는 내 모습·옛 접속·채팅 한도·함께 수확 못 받은 보상
import test from 'node:test';
import assert from 'node:assert/strict';
import { finishGoal, missedGoals, rollGoal } from '../server/goal.js';
import { Rooms } from '../server/rooms.js';
globalThis.document ||= { addEventListener() {}, hidden: false };
globalThis.window ||= { addEventListener() {} };
globalThis.location ||= { protocol: 'http:', host: 'farm.test' };
const { Net } = await import('../src/game/net.js');
const { SocialMethods } = await import('../src/game/view/social_impl.js');

const ME = 'client-me-00000000000', B = 'client-b-000000000000';
function fakeNet() {
  const sent = [], toasts = [], calls = [];
  const unico = () => ({ group: { position: { x: 0, z: 0 } }, action: '', playAction(a) { calls.push(a); this.action = a; }, clearAction() { this.action = ''; }, dispose() {} });
  const game = { social: { giftClientId: ME, isFriend: () => false }, ui: { toast: (t) => toasts.push(t), setOnline() {}, chatLine() {} }, world: { scene: { add() {}, remove() {} } }, player: { unico: { facing: 0, action: '' }, position: { x: 1, z: 2 } }, ride: { driving: false } };
  const n = new Net(game);
  n.send = (m) => { sent.push(m); return true; };
  Object.defineProperty(n, 'connected', { value: true, writable: true });
  const put = (id, clientId) => n.remote.set(id, { unico: unico(), target: {}, clientId, name: 'x' });
  return { n, game, sent, toasts, calls, put };
}

test('타고 있으면 유니코가 아니라 탈것이 가는 쪽을 보내고, 여러 바퀴 돌아도 ±π 안', () => {
  const { n, game, sent } = fakeNet();
  game.ride = { driving: true, vehicle: { heading: Math.PI * 8 + 1 }, riderGroup: { position: { x: 3, z: 4 } } };
  n.update(1);
  assert.equal(sent.find((m) => m.t === 'pos').f, 1);
});

test('같은 동작이 이어져 와도 한 번만 시작하고, 끝났다가 다시 하면 또 시작', () => {
  const { n, calls, put } = fakeNet();
  put(5, B);
  for (let i = 0; i < 4; i++) n.upsert({ id: 5, x: i, z: 0, a: 'wave' });
  assert.deepEqual(calls, ['wave']);
  n.upsert({ id: 5, a: '' }); n.upsert({ id: 5, a: 'wave' });
  assert.deepEqual(calls, ['wave', 'wave']);
});

test('다시 붙은 사람의 옛 접속과 내 옛 접속은 그리지 않고, 새 접속이 나가면 막아 둔 것을 풂', () => {
  const { n, put } = fakeNet();
  put(9, B); // 새 접속이 이미 있음
  n.upsert({ id: 4, clientId: B, name: 'b', x: 0, z: 0 });
  assert.deepEqual([...n.remote.keys()], [9]);
  n.upsert({ id: 4, clientId: B, x: 0, z: 0 }); // 제자리 소식
  assert.deepEqual([...n.remote.keys()], [9]);
  n.id = 7; n.upsert({ id: 3, clientId: ME, name: '나', x: 0, z: 0 });
  assert.equal(n.remote.has(3), false, '내 옛 접속');
  n.handle({ t: 'left', id: 9, count: 1 });
  assert.equal(n.ghosts.has(4), false);
});

test('같은 농장을 두 기기에서 열면: 숨겼던 접속이 움직이는 순간부터 둘 다 보임', () => {
  const { n, put } = fakeNet();
  n.id = 7; n.ghosts.set(3, { now: 7, x: 0, z: 0 }); // 내 농장을 연 다른 기기
  put(3, ME); const seen = n.remote.get(3); n.remote.delete(3);
  n.upsert({ id: 3, clientId: ME, x: 0, z: 0 });
  assert.equal(n.remote.has(3), false);
  n.remote.set(3, seen); // 그릴 몸은 시험용
  n.upsert({ id: 3, clientId: ME, x: 1, z: 0 });
  n.upsert({ id: 3, clientId: ME, x: 2, z: 0 });
  assert.equal(n.remote.get(3)?.target.x, 2);
  assert.equal(n.ghosts.size, 0);
});

test('채팅은 10초에 5번까지: 넘으면 알리고 보내지 않음, 시간이 지나면 다시 보냄', (t) => {
  t.mock.timers.enable({ apis: ['Date'], now: 1_000_000 });
  const { n, sent, toasts } = fakeNet();
  for (let i = 0; i < 5; i++) assert.notEqual(n.sendChat(`${i}`), false);
  assert.equal(n.sendChat('여섯'), false);
  assert.equal(sent.length, 5);
  assert.equal(toasts.length, 1);
  t.mock.timers.tick(10_001);
  assert.notEqual(n.sendChat('다시'), false);
});

test('내가 방금 인사한 사람의 답인사에는 카드를 또 띄우지 않음', () => {
  const cards = [], toasts = [];
  const v = { game: { social: { stats: {} }, ui: { toast: (t) => toasts.push(t) }, net: {} }, remote: () => null, card: (t) => cards.push(t), wavedAt: new Map([[2, Date.now()]]), now: 0 };
  SocialMethods.onAct.call(v, { from: 2, k: 'wave', name: '이웃' });
  assert.equal(cards.length, 0);
  assert.equal(toasts.length, 1);
  SocialMethods.onAct.call(v, { from: 3, k: 'wave', name: '손님' });
  assert.equal(cards.length, 1);
});

test('함께 수확: 나가 있는 동안 다 채워지면 다시 들어올 때 보탠 사람만 알림을 받음', () => {
  const now = Date.UTC(2026, 10, 20, 3), ws = () => ({ sent: [], readyState: 1, OPEN: 1, send(s) { this.sent.push(JSON.parse(s)); }, close() {} });
  const rooms = new Rooms({ maxPlayers: 10, now: () => now });
  const join = (c) => rooms.join(ws(), 'p', null, '', c), done = (p) => p.ws.sent.filter((m) => m.t === 'goal_done');
  const ids = ['a', 'b', 'c', 'd'].map((k) => `client-${k}-0000000000`);
  const ps = ids.map(join);
  for (let i = 0; i < 4; i++) rooms.handle(ps[0], { t: 'contrib', n: 10 });
  rooms.leave(ps[0]);
  for (const p of ps.slice(1)) for (let i = 0; i < 4; i++) rooms.handle(p, { t: 'contrib', n: 10 });
  rooms.tick();
  const back = join(ids[0]), fresh = join('client-e-0000000000');
  rooms.tick(); rooms.tick();
  assert.deepEqual(done(back).map((m) => [m.key, m.mine]), [['2026-11-20#1', 40]]);
  assert.equal(done(fresh).length, 0);
  assert.equal(done(ps[1]).length, 1, '있던 사람은 한 번만');
});

test('함께 수확 기록: 마지막 목표도 남고, 날짜가 바뀌면 비움', () => {
  const now = Date.UTC(2026, 10, 20, 3), st = rollGoal(null, now), p = { clientId: 'x' };
  st.goal.seq = 3; st.goal.done = true; st.tally = { 'c:x': 5 };
  const s2 = finishGoal(st);
  assert.equal(s2.goal, st.goal, '마지막은 그대로');
  assert.equal(missedGoals(s2, p)[0].mine, 5);
  assert.deepEqual(missedGoals(rollGoal(s2, now + 86400000), p), []);
});
