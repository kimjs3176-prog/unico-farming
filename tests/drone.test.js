import test from 'node:test';
import assert from 'node:assert/strict';
import { DroneSim, COLS, ROWS, PAD, TANK, CURE_TIME, SPREAD_AFTER, PTS, DRONE_TIME, DRONE_STARS, START_PESTS } from '../src/game/sim/drone.js';

/** 고정 난수 (같은 씨앗 → 같은 판) */
function seeded(s = 1) { return () => ((s = (s * 16807) % 2147483647) / 2147483647); }
const run = (sim, sec, dt = 1 / 30) => { for (let t = 0; t < sec; t += dt) sim.tick(dt); };
/** 드론을 칸 (cx, cy) 가운데로 바로 옮김 (규칙 시험용) */
const put = (sim, cx, cy) => { sim.drone.x = cx + 0.5; sim.drone.y = cy + 0.5; sim.drone.vx = sim.drone.vy = 0; sim.setTarget(cx + 0.5, cy + 0.5); };

test('시작: 충전대 위, 약통 가득, 해충 몇 칸', () => {
  const s = new DroneSim(seeded(3));
  assert.equal(s.tiles.length, COLS * ROWS);
  assert.equal(s.pests, START_PESTS);
  assert.equal(s.tank, TANK);
  assert.ok(s.onPad());
});

test('해충 칸 위에서 CURE_TIME 넘게 뿌리면 고침 + 점수 (2초 안이면 보너스)', () => {
  const s = new DroneSim(seeded(5));
  const i = s.tiles.findIndex((t) => t.pest), cx = i % COLS, cy = Math.floor(i / COLS);
  put(s, cx, cy); s.setSpray(true);
  run(s, CURE_TIME + 0.05);
  assert.equal(s.tiles[i].pest, false);
  assert.equal(s.cured, 1);
  assert.equal(s.score, PTS.cure + PTS.quick);
  assert.ok(s.events.some((e) => e.type === 'cure'));
});

test('깨끗한 칸에 뿌리면 0.5초마다 낭비 감점 (점수는 0 아래로 안 내려감), 약통이 줆', () => {
  const s = new DroneSim(seeded(7));
  s.score = 5;
  const i = s.tiles.findIndex((t) => !t.pest);
  put(s, i % COLS, Math.floor(i / COLS)); s.setSpray(true);
  for (const t of s.tiles) t.pest = false; // 이 시험 동안 해충 없음
  s.spawnT = 99;
  run(s, 1.02);
  assert.equal(s.wasted, 2);
  assert.equal(s.score, 5 + 2 * PTS.waste);
  assert.ok(s.tank < TANK);
});

test('해충을 오래 두면 옆 칸으로 번지고 감점', () => {
  const s = new DroneSim(seeded(9));
  for (const t of s.tiles) t.pest = false;
  s.tile(3, 2).pest = true; s.spawnT = 99; s.score = 20;
  run(s, SPREAD_AFTER + 0.1);
  assert.equal(s.spreads, 1);
  assert.equal(s.pests, 2);
  assert.equal(s.score, 20 + PTS.spread);
});

test('약통이 비면 못 뿌리고, 충전대 위에서(뿌리지 않을 때) 다시 참', () => {
  const s = new DroneSim(seeded(11));
  s.tank = 0;
  const i = s.tiles.findIndex((t) => t.pest);
  put(s, i % COLS, Math.floor(i / COLS)); s.setSpray(true);
  run(s, 1);
  assert.equal(s.tiles[i].pest, true, '못 고침');
  s.setSpray(false); s.drone.x = PAD.x; s.drone.y = PAD.y; s.setTarget(PAD.x, PAD.y);
  run(s, 1.2);
  assert.equal(s.tank, TANK);
});

test('드론은 목표로 날아가되 최고 속도를 넘지 않음', () => {
  const s = new DroneSim(seeded(13));
  s.setTarget(0.5, 0.5);
  s.tick(0.1);
  assert.ok(Math.hypot(s.drone.vx, s.drone.vy) <= 5.5 + 1e-9);
  run(s, 3);
  assert.ok(Math.hypot(s.drone.x - 0.5, s.drone.y - 0.5) < 0.1, `도착 ${s.drone.x},${s.drone.y}`);
});

test(`${DRONE_TIME}초가 지나면 끝나고 결과(코인 = 점수 비례)`, () => {
  const s = new DroneSim(seeded(15));
  let done = false;
  for (let t = 0; t < DRONE_TIME + 1 && !done; t += 0.05) done = s.tick(0.05);
  assert.equal(done, true);
  assert.equal(s.active, false);
  const r = s.result();
  assert.equal(r.coins, Math.round(r.score * 0.6));
});

/** 자동 조종: 가장 가까운(오래된 것 우선) 해충으로 가서 그 위에서만 뿌림, 약이 적으면 충전 */
function bot(s, { react = 0, aimErr = 0 } = {}) {
  let goal = null, wait = 0, refill = false;
  return (dt) => {
    const d = s.drone;
    if (s.tank < 18) refill = true;
    if (refill) { s.setSpray(false); s.setTarget(PAD.x, PAD.y); if (s.tank >= 99) refill = false; return; }
    if (!goal || !s.tile(goal.cx, goal.cy).pest) {
      if ((wait -= dt) > 0) { s.setSpray(false); return; }
      let best = null, bd = 1e9;
      s.tiles.forEach((t, i) => { if (!t.pest) return; const cx = i % COLS, cy = Math.floor(i / COLS); const dd = Math.hypot(cx + 0.5 - d.x, cy + 0.5 - d.y) - t.age * 0.6; if (dd < bd) { bd = dd; best = { cx, cy }; } });
      goal = best; wait = react;
      if (!goal) { s.setSpray(false); return; }
    }
    s.setTarget(goal.cx + 0.5 + aimErr, goal.cy + 0.5);
    const u = s.under();
    s.setSpray(!!u && u.cx === goal.cx && u.cy === goal.cy && Math.hypot(d.vx, d.vy) < 2.5);
  };
}
function play(seed, opt) {
  const s = new DroneSim(seeded(seed)), b = bot(s, opt);
  for (let t = 0; t < DRONE_TIME + 0.5; t += 1 / 30) { b(1 / 30); if (s.tick(1 / 30)) break; }
  return s.result();
}

test('밸런스: 빠르고 정확한 조종은 별 3개, 느린 조종(반응 0.6초)은 별 1~2개, 가만히 있으면 별 0개', () => {
  const avg = (opt) => { let n = 0; for (let k = 1; k <= 6; k++) n += play(k * 7, opt).score; return n / 6; };
  const fast = avg({}), slow = avg({ react: 0.6 }), idle = (() => { const s = new DroneSim(seeded(2)); run(s, DRONE_TIME + 0.5); return s.result().score; })();
  assert.ok(fast >= DRONE_STARS[2], `빠른 조종 ${fast}`);
  assert.ok(slow >= DRONE_STARS[0] && slow < DRONE_STARS[2], `느린 조종 ${slow}`);
  assert.ok(idle < DRONE_STARS[0], `가만히 ${idle}`);
});

test('미니게임 기록 목록의 드론 별 기준 = DRONE_STARS', async () => {
  globalThis.localStorage ??= { getItem: () => null, setItem() {} };
  const { MINIGAMES } = await import('../src/ui/minigame_frame.js');
  assert.deepEqual(MINIGAMES.find((m) => m.id === 'drone').th, DRONE_STARS);
});
