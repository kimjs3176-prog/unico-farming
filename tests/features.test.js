import test from 'node:test';
import assert from 'node:assert/strict';
import { RiceSim, RICE_STAGES, thresh } from '../src/game/sim/rice.js';
import { FishingSim, rollBug, BITE_WINDOW } from '../src/game/sim/fishing.js';
import { Collection } from '../src/game/sim/collection.js';
import { Villagers } from '../src/game/sim/villagers.js';
import { Economy } from '../src/game/sim/economy.js';
import { ITEMS } from '../src/game/sim/items.js';

const seeded = (s) => () => { s = (s * 16807) % 2147483647; return (s - 1) / 2147483646; };

/** 이상적인 물 관리를 하는 플레이어 봇 */
function tendWell(r, i, dt) {
  const p = r.paddies[i];
  if (p.state !== 'growing') return;
  const [lo, hi] = RICE_STAGES[p.stage].water;
  if (p.water < lo) r.water(i, lo + (hi - lo) / 2 - p.water);
  if (p.water > hi) r.drain(i, p.water - (lo + (hi - lo) / 2));
  while (p.weeds) r.weed(i);
}

test('rice: full cycle with good care yields high grade', () => {
  const r = new RiceSim(1, seeded(3));
  assert.equal(r.actionsFor(0, true)[0].type, 'till');
  assert.ok(r.till(0) && r.flood(0));
  assert.equal(r.actionsFor(0, false)[0].type, 'need_seed');
  assert.ok(r.plant(0));
  for (let t = 0; t < 400 && r.paddies[0].state !== 'ripe'; t++) { r.tick(1); tendWell(r, 0, 1); }
  assert.equal(r.paddies[0].state, 'ripe');
  const h = r.harvest(0);
  assert.ok(h.quality >= 90, `quality ${h.quality}`);
  assert.equal(RiceSim.grade(h.quality), 5);
  assert.equal(r.paddies[0].state, 'dry');
  assert.ok(r.skill > 0);
});

test('rice: neglect lowers quality and weeds grow in shallow water', () => {
  const r = new RiceSim(1, seeded(5));
  r.till(0); r.flood(0); r.plant(0);
  r.paddies[0].water = 0;
  for (let t = 0; t < 900 && r.paddies[0].state !== 'ripe'; t++) r.tick(1);
  assert.equal(r.paddies[0].state, 'ripe', 'still ripens eventually');
  assert.ok(r.paddies[0].weeds > 0);
  const h = r.harvest(0);
  assert.ok(h.quality < 40, `quality ${h.quality}`);
  // 비가 오면 물이 찬다
  const r2 = new RiceSim(1); r2.till(0); r2.flood(0); r2.paddies[0].water = 0;
  r2.tick(10, { raining: true });
  assert.ok(r2.paddies[0].water > 3);
});

test('threshing efficiency', () => {
  assert.equal(thresh(10, 1), 10);
  assert.equal(thresh(10, 0), 6);
  assert.equal(thresh(1, 0), 1);
  assert.equal(thresh(0, 1), 0);
});

test('fishing: reel in bite window catches, early reel escapes', () => {
  const f = new FishingSim(seeded(7));
  const fish = f.cast();
  assert.ok(ITEMS[fish]);
  let ev;
  for (let i = 0; i < 200 && ev !== 'bite'; i++) ev = f.tick(0.05);
  assert.equal(ev, 'bite');
  const r = f.reel();
  assert.ok(r.ok && r.size >= ITEMS[fish].size[0] && r.size <= ITEMS[fish].size[1]);
  f.cast();
  assert.equal(f.reel().early, true);
  f.cast();
  for (let i = 0; i < 400 && f.state !== 'escaped'; i++) f.tick(0.05);
  assert.equal(f.state, 'escaped', `waiting past window (${BITE_WINDOW}s) lets the fish go`);
});

test('fishing rarity and bugs by time', () => {
  const f = new FishingSim(seeded(11));
  const counts = {};
  for (let i = 0; i < 3000; i++) { const k = f.cast(); counts[k] = (counts[k] || 0) + 1; }
  assert.ok((counts.fish_crucian || 0) > (counts.fish_goldfish || 0) * 5);
  assert.ok(counts.fish_goldfish > 0, 'legendary fish is possible');
  for (let s = 1; s < 30; s++) { const b = rollBug(seeded(s), { night: true }); assert.ok(['bug_firefly', 'bug_beetle', 'bug_dragonfly'].includes(b) || ITEMS[b].night, b); }
  for (let s = 1; s < 30; s++) assert.ok(!ITEMS[rollBug(seeded(s), { night: false })].night, '밤 곤충은 낮에 안 나옴');
  assert.notEqual(rollBug(seeded(2), { night: false }), 'bug_firefly');
});

test('collection book: new, record, completion reward', () => {
  const c = new Collection();
  assert.deepEqual(c.add('fish_carp', { size: 40 }), { isNew: true, isRecord: false });
  assert.equal(c.add('fish_carp', { size: 55 }).isRecord, true);
  assert.equal(c.add('fish_carp', { size: 30 }).isRecord, false);
  for (const k of ['fruit_apple', 'fruit_peach', 'fruit_pear', 'fruit_persimmon']) c.add(k);
  assert.deepEqual(c.claimCompletions(), [{ cat: 'fruit', money: 300 }]);
  assert.deepEqual(c.claimCompletions(), []);
});

test('villagers: daily talk, gifts, heart rewards, requests', () => {
  const v = new Villagers(seeded(1));
  assert.equal(v.talk('granny', 1).gained, 3);
  assert.equal(v.talk('granny', 1).gained, 0, 'once per day');
  const g = v.gift('granny', 'rice_5', 1);
  assert.ok(g.ok && g.liked);
  assert.equal(v.gift('granny', 'carrot', 1).reason, 'today');
  for (let d = 2; d < 12; d++) v.gift('granny', 'rice_5', d);
  assert.ok(v.hearts('granny') >= 5);
  assert.equal(v.state.granny.claimed, 5, 'every heart reward claimed exactly once');
  const r = v.requestFor('kid', 3, ['carrot']);
  assert.equal(r.item, 'carrot');
  assert.equal(v.requestFor('kid', 3, ['corn']).item, 'carrot', 'same request all day');
  assert.ok(v.fulfill('kid').reward > 0);
  assert.equal(v.fulfill('kid'), null);
});

test('economy handles rice grades, fish and seeds', () => {
  const e = new Economy(seeded(4));
  e.money = 1000;
  assert.ok(e.buyItem('rice_seed', 3));
  assert.equal(e.count('rice_seed'), 5);
  e.addItem('rice_5', 2); e.addItem('rice_1', 2); e.addItem('fish_carp', 1);
  assert.ok(e.sellPrice('rice_5') > e.sellPrice('rice_1') * 2);
  const before = e.money;
  const got = e.sellAll();
  assert.equal(e.money, before + got);
  assert.equal(e.count('rice_seed'), 5, 'sell all keeps seeds');
  assert.equal(e.count('rice_5'), 0);
  assert.ok(e.take('rice_seed', 2) && !e.take('rice_seed', 99));
});

test('배치: 기본 카메라(남쪽에서 북쪽을 봄)에서 가로등·과일나무·표지판이 주민 얼굴을 가리지 않음', async () => {
  const { LAYOUT } = await import('../src/game/world.js');
  // 키 큰 소품: 가로등, 과수원 나무, 표지판 (농장·밭갈이 표지판은 world.js 에 좌표가 박혀 있음)
  const tall = [
    ...LAYOUT.props.filter(([n]) => n === 'lamp').map(([n, x, z]) => ({ n, x, z })),
    ...LAYOUT.orchard.map((t) => ({ n: 'fruit_tree', x: t.x, z: t.z })),
    { n: 'herd.sign', ...LAYOUT.herd.sign }, { n: 'lake.board', ...LAYOUT.lake.board }, { n: 'town.sign', ...LAYOUT.town.sign },
    { n: 'sign', x: -1.9, z: 5.8 }, { n: 'sign', x: 11, z: 11 },
  ];
  for (const [id, npc] of Object.entries(LAYOUT.npcs)) {
    if (npc.wander) continue;
    for (const p of tall) {
      const dx = p.x - npc.x, dz = p.z - npc.z;
      // 카메라 쪽(+Z) 6m 안, 가로 시야 반각 약 34° (+ 머리·귀 반폭 0.5m) 안이면 얼굴을 가림
      const blocks = dz > 0 && dz <= 6 && Math.abs(dx) < 0.67 * dz + 0.5;
      assert.ok(!blocks, `${id} 앞을 ${p.n} (${p.x}, ${p.z}) 가 가림`);
    }
  }
  // 안내 강아지: 가로등 충돌체와 대화 카메라가 비켜 갈 만큼 떨어져 있고, 흙길 위가 아님
  const g = LAYOUT.npcs.guide;
  for (const [n, x, z] of LAYOUT.props) if (n === 'lamp') assert.ok(Math.hypot(x - g.x, z - g.z) > 1.6, '가로등과 너무 붙음');
  for (const p of LAYOUT.paths) for (let i = 0; i < p.pts.length - 1; i++) {
    const [ax, az] = p.pts[i], [bx, bz] = p.pts[i + 1];
    const l2 = (bx - ax) ** 2 + (bz - az) ** 2, t = Math.max(0, Math.min(1, ((g.x - ax) * (bx - ax) + (g.z - az) * (bz - az)) / l2));
    assert.ok(Math.hypot(g.x - ax - (bx - ax) * t, g.z - az - (bz - az) * t) > p.w / 2 - 0.3, '길 한가운데');
  }
  // 첫 화면: 시작 따라가기 카메라와 입장 연출이 끝나 갈 때의 높은 카메라에 투영해,
  // 화면에서 세로로 겹치는 키 큰 소품(가로등·과일나무·표지판)이 강아지 옆 1.2m(강아지 깊이 기준) 안에 없음
  const THREE = await import('three');
  const mail = LAYOUT.props.filter(([n]) => n === 'mailbox').map(([n, x, z]) => ({ n, x, z, h: 1.2 }));
  const tallH = [...tall.map((p) => ({ ...p, h: p.n === 'fruit_tree' ? 3.2 : p.n === 'lamp' ? 2.6 : 1.6 })), ...mail];
  const cams = [
    { pos: [0, 1.1 + 9 * Math.sin(0.45), 9 + 9 * Math.cos(0.45)], look: [0, 1.1, 9], fov: 45, aspect: 1.6 }, // 시작 (0,0,9) 따라가기
    { pos: [0, 1.1 + 9 * Math.sin(0.45), 9 + 9 * Math.cos(0.45)], look: [0, 1.1, 9], fov: 61, aspect: 412 / 839 },
    { pos: [14.66, 15.08, 25.26], look: [0, 1.1, 9], fov: 45, aspect: 1.6 }, // 입장 연출 끝 (화면 측정값)
  ];
  for (const c of cams) {
    const cam = new THREE.PerspectiveCamera(c.fov, c.aspect, 0.1, 500);
    cam.position.set(...c.pos); cam.lookAt(...c.look); cam.updateMatrixWorld();
    const sy = (x, y, z) => new THREE.Vector3(x, y, z).project(cam).y;
    const cs = (x, y, z) => new THREE.Vector3(x, y, z).applyMatrix4(cam.matrixWorldInverse);
    const gc = cs(g.x, 0.7, g.z), gTop = sy(g.x, 1.4, g.z), gBot = sy(g.x, 0, g.z);
    for (const p of tallH) {
      const pTop = sy(p.x, p.h, p.z), pBot = sy(p.x, 0, p.z);
      if (pBot > gTop || pTop < gBot) continue; // 화면에서 세로로 겹치지 않음
      const pc = cs(p.x, 0.7, p.z);
      if (pc.z >= 0) continue; // 카메라 뒤
      const lat = Math.abs(pc.x * (gc.z / pc.z) - gc.x);
      assert.ok(lat > 1.2, `첫 화면에서 ${p.n} (${p.x}, ${p.z}) 이 안내 강아지 옆 ${lat.toFixed(2)}m`);
    }
  }
});

test('논 물 대기·빼기: 안내대로 한 번(물떼기는 몇 번) 하면 적정 범위 안에 들어가고 되풀이되지 않음', () => {
  const MAX_PRESSES = 4;
  for (let stage = 0; stage < RICE_STAGES.length; stage++) {
    const [lo, hi] = RICE_STAGES[stage].water;
    for (const from of [0, lo - 0.05, hi + 0.05, 9.5]) {
      if (from < 0) continue;
      const r = new RiceSim(1, seeded(3)), p = r.paddies[0];
      Object.assign(p, { state: 'growing', stage, water: from, weeds: 0 });
      const kinds = new Set();
      let n = 0;
      for (let t = r.actionsFor(0)[0].type; t !== 'check' && n < 10; t = r.actionsFor(0)[0].type, n++) { kinds.add(t); r[t](0, r.waterStep(0)); }
      assert.ok(n <= MAX_PRESSES && kinds.size <= 1, `${RICE_STAGES[stage].name} ${from}cm: ${n}번 ${[...kinds]}`);
      assert.ok(p.water >= lo && p.water <= hi);
    }
  }
});

test('자라는 논이 마르고 잡초도 있으면 물 대기가 먼저, 물을 대면 잡초 뽑기', () => {
  const r = new RiceSim(1);
  Object.assign(r.paddies[0], { state: 'growing', stage: 1, water: 0, weeds: 5 });
  assert.deepEqual(r.actionsFor(0).map((a) => a.type), ['water', 'weed']);
  while (r.actionsFor(0)[0].type === 'water') r.water(0, r.waterStep(0));
  assert.equal(r.actionsFor(0)[0].type, 'weed');
});
