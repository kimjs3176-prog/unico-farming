// 로직 시간 줄이기: 결과는 같고 헛일만 줄었는지
import test from 'node:test';
import assert from 'node:assert/strict';
import { RanchView } from '../src/game/view/ranch_view.js';

const ent = (x, z) => ({ m: { position: { x, y: 0, z } }, rad: 0.5 });
const FRAMES = 60;

test('가만히 있는 동물은 장애물 확인을 매 프레임 하지 않지만, 새로 놓인 소품에서는 1초 안에 비켜남', () => {
  let calls = 0, wall = null;
  const v = Object.create(RanchView.prototype);
  v.game = { world: { resolveCollision(p) { calls++; if (wall && Math.abs(p.x - wall) < 1) p.x = wall + 1; } } };
  const list = [ent(0, 0), ent(10, 0)];
  for (let i = 0; i < FRAMES; i++) v._separate(list);
  assert.ok(calls <= FRAMES * list.length / 10, `${calls}번`);
  wall = 10;
  for (let i = 0; i < FRAMES; i++) v._separate(list);
  assert.equal(list[1].m.position.x, 11);
});

test('겹친 두 동물은 전처럼 서로 밀려나 떨어짐', () => {
  const v = Object.create(RanchView.prototype);
  v.game = { world: { resolveCollision() {} } };
  const list = [ent(0, 0), ent(0.3, 0)];
  for (let i = 0; i < FRAMES; i++) v._separate(list);
  const gap = list[1].m.position.x - list[0].m.position.x, TOUCH = 1, SLACK = 0.02;
  assert.ok(gap > TOUCH - SLACK, `${gap}`);
});
