// 입력 정리: reset·잃어버린 조이스틱 손가락
import test from 'node:test';
import assert from 'node:assert/strict';

// 브라우저 없이: 세로 터치 폰처럼 보이게 하는 최소 흉내 (각 시험 파일은 따로 실행됨)
const el = () => ({ className: '', innerHTML: '', style: {}, dataset: {}, classList: { add() {}, remove() {}, toggle() {} }, remove() {}, append() {}, querySelector: () => null, querySelectorAll: () => [] });
globalThis.document ??= { createElement: el, getElementById: el };
globalThis.requestAnimationFrame ??= (f) => f();
globalThis.window ??= { addEventListener() {}, innerWidth: 390 };
globalThis.screen ??= { width: 390, height: 844 };
globalThis.matchMedia = (q) => ({ matches: /coarse|max-width: 600px/.test(q) });

const { Input } = await import('../src/game/input.js');

// ---------------------------------------------------------------- 입력 정리
test('입력: reset 으로 눌린 것 모두 정리, 조이스틱 손가락을 잃어버려도 다음 터치에서 풀림', () => {
  const I = new Input({ addEventListener() {}, setPointerCapture() {} });
  const joy = [];
  I.onJoystick = (on) => joy.push(on);
  const t = (id, x, y) => ({ identifier: id, clientX: x, clientY: y });
  I.touchStart({ changedTouches: [t(1, 50, 600)], touches: [t(1, 50, 600)] }, 0);
  assert.equal(I.joy.active, true);
  // 손가락 1을 뗀 이벤트를 못 받은 채 새 손가락 2가 왼쪽에 닿음 → 1은 풀리고 2가 조이스틱
  I.touchStart({ changedTouches: [t(2, 60, 620)], touches: [t(2, 60, 620)] }, 1000);
  assert.equal(I.joy.id, 2);
  I.keys.add('KeyW'); I.keys.add('ShiftLeft'); I.clicks.push({ x: 1, y: 1 }); I.interactTap = true; I.virtual.y = -1;
  assert.equal(I.walkHeld(), true);
  I.reset();
  assert.equal(I.walkHeld(), false, '걷기 키(Shift)도 풀림 → 돌아와서 계속 걷지 않음');
  assert.equal(I.joy.active, false);
  assert.equal(joy.at(-1), false);
  assert.deepEqual(I.axis(), { x: 0, y: 0 });
  assert.equal(I.clicks.length, 0);
  assert.equal(I.interact(), false);
});

test('창이 열려 게임 입력이 꺼져도 → 창 키(Esc·I·Q)는 읽힘, 이동·E 는 막힘', () => {
  // 준비: 창을 열면 ui.openPanel 이 input.enabled = false
  const I = new Input({ addEventListener() {}, setPointerCapture() {} });
  I.enabled = false;
  for (const k of ['Escape', 'KeyI', 'KeyQ', 'KeyE']) { I.pressed.add(k); I.keys.add(k); }
  // 확인
  for (const k of ['Escape', 'KeyI', 'KeyQ']) assert.equal(I.uiPressed(k), true, k);
  assert.equal(I.justPressed('KeyE'), false, '창 뒤에서 E 상호작용 없음');
  assert.equal(I.interact(), false);
});

test('main.js: 창 닫기 키(Esc·I·Q)는 uiPressed 로 읽음 (justPressed 는 창이 열리면 늘 false)', async () => {
  const fs = await import('node:fs');
  const src = fs.readFileSync(new URL('../src/main.js', import.meta.url), 'utf8');
  for (const k of ['Escape', 'KeyI', 'KeyQ']) {
    assert.ok(src.includes(`input.uiPressed('${k}')`), k);
    assert.ok(!src.includes(`input.justPressed('${k}')`), k);
  }
});
