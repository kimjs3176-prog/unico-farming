import test from 'node:test';
import assert from 'node:assert/strict';
import { Attendance, kstDay, daysBetween, DAY_GIFTS, STREAK_DECOR, STREAK_DAYS } from '../src/game/sim/attendance.js';
import { DECOR_BY_ID } from '../src/game/sim/decor.js';
import { ITEMS } from '../src/game/sim/items.js';
import { CROPS } from '../src/game/sim/crops.js';

test('한국 시간 날짜: UTC 15시는 한국 다음 날 0시', () => {
  assert.equal(kstDay(new Date('2026-11-30T14:59:00Z')), '2026-11-30');
  assert.equal(kstDay(new Date('2026-11-30T15:00:00Z')), '2026-12-01');
  assert.equal(daysBetween('2026-11-30', '2026-12-01'), 1);
  assert.equal(daysBetween('2026-12-31', '2027-01-01'), 1);
});

test('하루 첫 접속에만 도장, 같은 날 두 번째는 null', () => {
  const a = new Attendance();
  const r = a.checkIn('2026-11-30');
  assert.equal(r.streak, 1);
  assert.deepEqual(r.gift, DAY_GIFTS[0]);
  assert.equal(a.checkIn('2026-11-30'), null);
  assert.equal(a.total, 1);
});

test('이어서 오면 연속 +1, 하루 빠지면 1일째부터 (모은 도장 수는 그대로)', () => {
  const a = new Attendance();
  a.checkIn('2026-11-01'); a.checkIn('2026-11-02');
  assert.equal(a.checkIn('2026-11-03').streak, 3);
  assert.equal(a.checkIn('2026-11-05').streak, 1, '4일을 빠짐');
  assert.equal(a.total, 4);
});

test('7일 연속이면 코인과 특별 소품, 소품은 완주마다 차례대로, 8일째는 다시 1일째', () => {
  const a = new Attendance();
  let r;
  for (let d = 1; d <= STREAK_DAYS; d++) r = a.checkIn(`2026-11-0${d}`);
  assert.equal(r.streak, 7);
  assert.equal(r.decor, STREAK_DECOR[0]);
  assert.equal(a.checkIn('2026-11-08').streak, 1);
  for (let d = 9; d <= 14; d++) r = a.checkIn(`2026-11-${String(d).padStart(2, '0')}`);
  assert.equal(r.decor, STREAK_DECOR[1], '두 번째 완주');
});

test('기기 시계를 뒤로 돌려도 도장을 다시 받지 못함', () => {
  const a = new Attendance();
  a.checkIn('2026-11-30');
  assert.equal(a.checkIn('2026-11-29'), null);
  assert.equal(a.last, '2026-11-30');
});

test('도장판: 오늘 받았으면 받은 칸까지 채우고 오늘 칸 표시, 하루 빠지면 빈 판', () => {
  const a = new Attendance();
  a.checkIn('2026-11-01'); a.checkIn('2026-11-02');
  const b = a.board('2026-11-02');
  assert.deepEqual(b.map((x) => x.got), [true, true, false, false, false, false, false]);
  assert.equal(b[1].today, true);
  assert.equal(a.board('2026-11-03').filter((x) => x.got).length, 2, '내일: 아직 이어짐');
  assert.equal(a.board('2026-11-05').filter((x) => x.got).length, 0, '빠짐');
});

test('저장·불러오기: 이상한 값은 버림', () => {
  const a = new Attendance();
  a.checkIn('2026-11-01'); a.checkIn('2026-11-02');
  const b = new Attendance(); b.load(JSON.parse(JSON.stringify(a)));
  assert.deepEqual(b.toJSON(), a.toJSON());
  const c = new Attendance(); c.load({ last: '<script>', streak: 99, total: -3 });
  assert.deepEqual(c.toJSON(), { last: null, streak: STREAK_DAYS, total: 0, rounds: 0 });
});

test('선물 목록의 씨앗·아이템·소품 id 는 모두 게임에 있는 것', () => {
  for (const g of DAY_GIFTS) {
    if (g.seed) assert.ok(CROPS[g.seed], g.seed);
    if (g.item) assert.ok(ITEMS[g.item], g.item);
  }
  for (const id of STREAK_DECOR) assert.ok(DECOR_BY_ID[id], id);
});

test('게임 연결: 첫 접속 도장은 선물을 넣고 알림만(움직임을 막지 않음), 7일째는 소품이 꾸미기 보관함에 + 축하 창, 인트로 전에는 안 함', async () => {
  // 준비
  const { GameProgress } = await import('../src/game/game_progress.js');
  const { Economy } = await import('../src/game/sim/economy.js');
  const { DecorSim } = await import('../src/game/sim/decor.js');
  const opened = [], toasts = [];
  const g = Object.assign(Object.create(GameProgress), {
    economy: new Economy(() => 0.5), decor: { sim: new DecorSim() }, saveTimer: 0,
    ui: { panel: null, openAttendance: (c) => opened.push(c), toast: (t) => toasts.push(t) }, audio: { play() {} }, onEvent() {},
  });
  // 실행·확인
  g._introPending = true;
  assert.equal(g.checkAttendance('2026-11-01'), null, '인트로 전');
  g._introPending = false;
  const m0 = g.economy.money;
  g.checkAttendance('2026-11-01');
  assert.equal(g.economy.money - m0, DAY_GIFTS[0].money);
  assert.equal(opened.length, 0, '창은 안 띄움');
  assert.match(toasts[0], /출석 1일째/);
  assert.equal(g.checkAttendance('2026-11-01'), null, '같은 날 두 번째');
  for (let d = 2; d <= 7; d++) g.checkAttendance(`2026-11-0${d}`);
  assert.equal(g.decor.sim.storedOf(STREAK_DECOR[0]), 1);
  assert.equal(g.economy.inventory.seeds.strawberry >= DAY_GIFTS[1].n, true);
  assert.equal(opened.length, 1, '7일째만 축하 창');
  assert.equal(toasts.length, 6);
  assert.ok(g.saveTimer >= 9, '곧 저장');
});
