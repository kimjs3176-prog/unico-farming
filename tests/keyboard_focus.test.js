// 키보드로 단추·목록을 고를 때 키가 게임으로 새지 않음 + 소리·인트로 실패 뒤 이어 가기
import test from 'node:test';
import assert from 'node:assert/strict';
const on = {};
globalThis.window = { addEventListener: (t, f) => (on[t] ||= []).push(f), matchMedia: () => ({ matches: false }) };
globalThis.document ||= { addEventListener() {}, querySelector: () => null };
const { Input } = await import('../src/game/input.js');
const { Music } = await import('../src/game/music.js');

function setup() {
  for (const k in on) delete on[k];
  const input = new Input({ addEventListener() {}, setPointerCapture() {} });
  const el = (tag, inPanel) => ({ tagName: tag, closest: (s) => (s === '.panel' ? (inPanel ? {} : null) : ['BUTTON', 'SELECT'].includes(tag) ? { tagName: tag } : null) });
  const key = (code, target) => { const e = { code, target, prevented: false, preventDefault() { this.prevented = true; } }; for (const f of on.keydown) f(e); return e; };
  return { input, el, key };
}

test('Tab 으로 고른 단추의 Enter·Space 는 단추만 누르고 게임은 쓰지 않음', () => {
  const { input, el, key } = setup();
  key('Tab', el('DIV'));
  for (const c of ['Enter', 'Space']) { assert.equal(key(c, el('BUTTON', true)).prevented, false); assert.equal(input.pressed.has(c), false); }
});

test('마우스로 누른 단추에 초점이 남아 있으면 Space 는 점프, 단추는 다시 눌리지 않음', () => {
  const { input, el, key } = setup();
  key('Tab', el('DIV'));
  for (const f of on.pointerdown) f({});
  assert.equal(key('Space', el('BUTTON')).prevented, true);
  assert.equal(input.pressed.has('Space'), true);
  assert.equal(key('Enter', el('BUTTON')).prevented, true);
});

test('목록(select)은 화살표로 값을 바꾸고, 창 안에서는 화살표로 내용을 넘김', () => {
  const { input, el, key } = setup();
  assert.equal(key('ArrowDown', el('SELECT', true)).prevented, false);
  assert.equal(input.keys.has('ArrowDown'), false);
  assert.equal(key('ArrowDown', el('DIV', true)).prevented, false);
  assert.equal(key('ArrowUp', el('DIV')).prevented, true, '창 밖은 이동');
});

test('앱이 뒤에 있을 때 시작하려던 음악은 돌아오면 시작', () => {
  let ctx = null, started = 0;
  const m = new Music({ _ctx: () => ctx });
  m.start();
  assert.equal(m.on, false);
  m.start = () => { started++; };
  m.resume();
  assert.equal(started, 1);
});
