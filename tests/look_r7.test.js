// 눈에 보이던 결함: 납작한 곤충 · 논두렁에 묻히는 발 · 재주 자세 · 동상 자리 · 데크·상자·물고기·지붕
import test from 'node:test';
import assert from 'node:assert/strict';
import * as RICE from '../src/game/sim/rice.js';
import { ITEMS } from '../src/game/sim/items.js';
import { LAYOUT, STATUE_SPOTS } from '../src/game/world.js';
import { RIDES } from '../src/game/view/ride_view.js';

test('들판 곤충: 종류마다 제 모양이 있고(카드 한 장이 아님), 두께가 있으며 가벼움', async () => {
  const { bugModel, BUG_SHAPES } = await import('../src/game/view/bug_models.js');
  const MAX_VERTS = 6000, MIN_THICK = 0.02;
  for (const k of Object.keys(ITEMS).filter((x) => ITEMS[x].cat === 'bug')) {
    assert.ok(BUG_SHAPES[k], `${k} 모양 없음`);
    const m = bugModel(k);
    m.body.computeBoundingBox();
    const b = m.body.boundingBox;
    assert.ok(b.max.y - b.min.y > MIN_THICK, `${k} 두께`);
    assert.ok(m.body.attributes.position.count < MAX_VERTS, `${k} 꼭짓점`);
    assert.ok(m.body.attributes.color, `${k} 색`);
  }
  assert.equal(bugModel('bug_ladybug').wing, null, '땅에 있는 무당벌레는 날개가 펼쳐지지 않음');
});

test('논두렁: 둑 위에서는 둑 높이만큼, 논 안과 논 밖에서는 0, 가장자리는 부드럽게', () => {
  const P = LAYOUT.paddy, per = P.size + P.bund;
  const mid = P.z0 + P.bund + P.size / 2;
  assert.equal(RICE.bundLift(P, P.x0 + P.bund / 2, mid), RICE.BUND_H);
  assert.equal(RICE.bundLift(P, P.x0 + per + P.bund / 2, mid), RICE.BUND_H, '가운데 둑');
  assert.equal(RICE.bundLift(P, P.x0 + P.bund + P.size / 2, mid), 0, '논 한가운데');
  assert.equal(RICE.bundLift(P, P.x0 - 1, mid), 0, '논 밖');
  assert.equal(RICE.bundLift(P, 0, 0), 0, '마당');
  const half = RICE.bundLift(P, P.x0 - RICE.BUND_EASE / 2, mid);
  assert.ok(half > 0 && half < RICE.BUND_H);
});

test('반려견 재주: 앉아는 앉고 손은 앞발을 들며, 시작과 끝에서는 선 자세', async () => {
  const { trickPose } = await import('../src/game/view/pet.js');
  const DUR = 1.8;
  assert.deepEqual(trickPose('sit', 0, DUR), { sit: 0, paw: 0 });
  assert.equal(trickPose('sit', 0.8, DUR).sit, 1);
  assert.equal(trickPose('sit', 0.8, DUR).paw, 0);
  assert.ok(trickPose('paw', 0.9, DUR).paw > 0.9);
  assert.equal(trickPose('paw', DUR, DUR).sit, 0);
});

test('광장 동상 자리는 밭(가장자리 흙 포함)과 겹치지 않음', () => {
  const F = LAYOUT.farm, BASE = 1.3;
  const [x0, x1, z0, z1] = [F.origin.x - F.cols * F.tile / 2, F.origin.x + F.cols * F.tile / 2, F.origin.z - F.rows * F.tile / 2, F.origin.z + F.rows * F.tile / 2];
  for (const [x, z] of STATUE_SPOTS) assert.ok(x < x0 - BASE || x > x1 + BASE || z < z0 - BASE || z > z1 + BASE, `${x},${z}`);
});

test('트랙터에 탄 유니코의 뿔 끝이 지붕(2.68m) 아래', () => {
  const s = RIDES.find((r) => r.id === 'tractor').seat, ROOF = 2.68, HORN = 2.0, SIT = 0.1;
  assert.ok(s.h + (HORN - SIT) * s.scale < ROOF);
});

test('방 창문: 밤에 처음 들어갔다가 아침이 되면 낮 유리색으로 돌아옴', async () => {
  const src = (await import('node:fs')).readFileSync(new URL('../src/game/view/home_view.js', import.meta.url), 'utf8');
  const line = src.match(/this\.roomGlass\.color\.setHex\(.*?\);/)[0], DAY = 0x9fd3ea;
  const run = new Function('night', 'GLASS_DAY', line);
  let hex = DAY;
  const self = { roomGlass: { color: { setHex: (h) => { hex = h; }, getHex: () => hex } } };
  run.call(self, 1, DAY);
  assert.notEqual(hex, DAY);
  run.call(self, 0, DAY);
  assert.equal(hex, DAY);
});
