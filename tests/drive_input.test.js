import test from 'node:test';
import assert from 'node:assert/strict';
import { Input } from '../src/game/input.js';
import { DriveButtons } from '../src/ui/drive_input.js';

test('두 엄지로 조향과 가속을 함께 써도 운전 페달이 약해지지 않음', () => {
  const inp = { enabled: true, isDown: () => false, joy: { active: false }, virtual: { x: 0, y: 0 } };
  const keys = new DriveButtons(inp.virtual);
  keys.press(3, 'x', -1); keys.press(8, 'y', -1);
  assert.deepEqual(Input.prototype.axis.call(inp, false), { x: -1, y: -1 });
  const normal = Input.prototype.axis.call(inp);
  assert.equal(Math.hypot(normal.x, normal.y), 1, '걸을 때 대각선 빠르기는 기존과 같음');
  keys.release(3);
  assert.deepEqual(inp.virtual, { x: 0, y: -1 });
});

test('서로 반대 방향은 중립, 겹친 손가락을 하나만 떼면 남은 입력을 유지', () => {
  const v = { x: 0, y: 0 }, keys = new DriveButtons(v);
  keys.press(1, 'x', -1); keys.press(2, 'x', -1); keys.press(3, 'x', 1);
  assert.equal(v.x, 0);
  keys.release(3); keys.release(2);
  assert.equal(v.x, -1);
  keys.press(4, 'y', -1);
  keys.clear(); // 앱 전환, 창 초점 잃음
  assert.deepEqual(v, { x: 0, y: 0 });
  keys.release(1);
  assert.deepEqual(v, { x: 0, y: 0 }, '앱 복귀 시 늦은 release는 영향 없음');
});
