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

// 조작 패드 쟁기 버튼에 포커스를 두고 Space: 창 단축키 + 버튼 클릭이 둘 다 일어나 쟁기가 두 번 바뀌던 버그 (12-12)
import { guardPadKeys } from '../src/ui/drive_input.js';

/** 버튼 → 창 순서로 키 이벤트를 흘리는 작은 모형 (stopPropagation 하면 창까지 안 감) */
function padModel() {
  const handlers = {};
  const button = { addEventListener: (type, fn) => (handlers[type] ||= []).push(fn) };
  const fire = (type, key, onWindow) => {
    let stopped = false;
    const e = { key, stopPropagation: () => { stopped = true; } };
    for (const fn of handlers[type] || []) fn(e);
    if (!stopped) onWindow(e);
  };
  return { button, fire };
}

test('쟁기 버튼에 포커스를 두고 Space 를 한 번 누르면 쟁기가 한 번만 바뀜', () => {
  const { button, fire } = padModel();
  guardPadKeys(button);
  let toggles = 0, windowKeyups = 0;
  fire('keydown', ' ', () => toggles++); // 창: Space 단축키 = 쟁기 전환
  fire('keyup', ' ', () => windowKeyups++); // 창: 키 뗌 (눌린 키 목록에서 빼기)
  toggles++; // 브라우저: Space 를 떼면 포커스된 버튼 클릭 → 쟁기 전환
  assert.equal(toggles, 1, `쟁기 전환 ${toggles}번`);
  assert.equal(windowKeyups, 1, '키를 뗀 것은 창도 알아야 함 (계속 눌린 것으로 남지 않게)');
});

test('다른 키(E 내리기 등)는 막지 않고 창 단축키로 감', () => {
  const { button, fire } = padModel();
  guardPadKeys(button);
  let seen = 0;
  fire('keydown', 'e', () => seen++);
  assert.equal(seen, 1);
});

import { holdPadKeys } from '../src/ui/drive_input.js';

test('▲ 버튼에서 Space 를 누르면 전진하고 단축키로는 안 가며, 떼면 창도 알아 Space 가 눌린 채로 남지 않음', () => {
  const { button, fire } = padModel();
  const vec = { x: 0, y: 0 };
  holdPadKeys(button, new DriveButtons(vec), 'y', -1);
  const winKeys = new Set(['Space']); // 다른 곳에서 Space 를 누른 채 이 버튼으로 포커스가 옴
  fire('keydown', ' ', () => winKeys.add('Space'));
  assert.equal(vec.y, -1, '누르는 동안 전진');
  fire('keyup', ' ', () => winKeys.delete('Space'));
  assert.equal(vec.y, 0, '떼면 멈춤');
  assert.equal(winKeys.has('Space'), false, '창의 눌린 키 목록에서도 빠짐');
});
