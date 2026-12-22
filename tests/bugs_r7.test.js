// 미니게임·꾸미기·소리: 뒤로 가기 · 창 연 동안 멈춤 · 누른 채 시작 · 집 넓히기 · 내려받기 실패
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { HerdingGame, DUR } from '../src/game/view/herding_game.js';
import { DecorView } from '../src/game/view/decor_view.js';
import { LAYOUT } from '../src/game/world.js';
import { HOUSE_R, HOUSE_BACK } from '../src/game/sim/home.js';

const FRAME = 0.05, STEPS = 60;

test('양 몰이 중 가방을 열면 시간이 멈추고, 닫으면 이어짐', () => {
  const g = { ui: { panel: {} }, input: {}, pet: null, audio: { play() {} } };
  const s = { game: g, t: 10, done: false, counting: false, sheep: [], tickRef: {}, _txt: {}, hud: { classList: { toggle() {} } }, finish() { this.done = true; } };
  for (let i = 0; i < STEPS; i++) HerdingGame._run.call(s, FRAME, { x: 0, z: 0 });
  assert.equal(s.t, 10);
  g.ui.panel = null;
  HerdingGame._run.call(s, FRAME, { x: 0, z: 0 });
  assert.ok(s.t > 10 && s.t < DUR);
});

test('다 넓힌 집 크기 안쪽에는 처음부터 꾸미기 소품을 놓을 수 없음', () => {
  const v = Object.create(DecorView.prototype);
  v.game = { world: { inWater: () => false, isBlocked: () => false, isBare: () => false } };
  v.sim = { nearest: () => -1 };
  v.zones = v._zones();
  const H = LAYOUT.home, SMALL_WALL = HOUSE_R[0] + 0.35;
  assert.ok(v.whyNotHere(H.x, H.z + HOUSE_BACK + SMALL_WALL, 0.3));
  assert.ok(v.whyNotHere(H.x - SMALL_WALL, H.z + HOUSE_BACK, 0.3));
});

test('집을 넓히면 벽 속에 들어간 소품만 보관함으로 옮김', () => {
  const v = Object.create(DecorView.prototype);
  const placed = [{ id: 'flowerbed', x: 3.1, z: 0 }, { id: 'flowerbed', x: 8, z: 0 }];
  let built = 0;
  v.sim = { placed, pickUp(i) { return placed.splice(i, 1)[0]; } };
  v.build = () => { built++; };
  assert.equal(v.clearHouse({ x: 0, z: 0, r: HOUSE_R[2] }), 1);
  assert.deepEqual(placed.map((p) => p.x), [8]);
  assert.equal(built, 1);
  assert.equal(v.clearHouse({ x: 0, z: 0, r: HOUSE_R[2] }), 0);
  assert.equal(built, 1, '옮긴 것이 없으면 다시 만들지 않음');
});

test('표지판에서 E 를 누른 채면 규칙 카드가 바로 시작되지 않고, 다시 누르면 시작', async () => {
  const L = new Map(), old = { document: globalThis.document, window: globalThis.window, localStorage: globalThis.localStorage };
  const el = () => ({ classList: { add() {} }, append() {}, style: {}, setAttribute() {}, innerHTML: '', className: '' });
  globalThis.document = { createElement: el };
  globalThis.window = { addEventListener: (k, f) => L.set(k, f), removeEventListener: (k) => L.delete(k) };
  globalThis.localStorage = { getItem: () => null, setItem() {} };
  try {
    const { mgIntro } = await import('../src/ui/minigame_frame.js');
    let started = 0;
    const p = el(), ui = { panel: p, openPanel: () => p, closePanel() {} };
    mgIntro({ ui }, { id: 'x', icon: '', title: '', rules: [], th: [1, 2, 3], unit: '점', countdown: false, onStart: () => started++ });
    const key = L.get('keydown'), ev = (repeat) => ({ code: 'KeyE', repeat, preventDefault() {}, stopPropagation() {} });
    key(ev(true));
    assert.equal(started, 0);
    key(ev(false));
    assert.equal(started, 1);
  } finally { Object.assign(globalThis, old); }
});

test('뒤로 가기: 미니게임 화면은 ✕ 처럼 끝내고, 아무것도 없을 때만 나가기로 넘어감', async () => {
  const src = readFileSync(new URL('../src/main.js', import.meta.url), 'utf8');
  const body = src.match(/\n {2}backFromGame\(\) \{\n([\s\S]*?)\n {2}\}\n/)[1];
  const run = (self, q) => new Function('document', body).call(self, { querySelector: (s) => q[s] || null });
  let clicked = 0, quit = 0;
  assert.equal(run({}, { '.mg-wrap .mg-close': { click: () => clicked++ } }), true);
  assert.equal(clicked, 1);
  assert.equal(run({ herding: { active: true, quit: () => quit++ } }, {}), true);
  assert.equal(quit, 1);
  assert.equal(run({}, {}), false);
});

test('모두 끈 상태에서 효과음 칸을 움직이면 효과음만 켜짐', () => {
  const src = readFileSync(new URL('../src/ui/panels/settings.js', import.meta.url), 'utf8');
  assert.match(src, /volDimmed\(k, A\.mode \?\? 'all'\)\) setMode\(k === 'music' \? 'all' : 'sfx'\)/);
});
