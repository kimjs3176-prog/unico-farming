import test from 'node:test';
import assert from 'node:assert/strict';
import { lazyAutoPlay } from '../src/game/autoplay_lazy.js';

test('오토플레이 대리: 받기 전에는 꺼져 있고 update 는 아무것도 안 함, 켜면 받아서 진짜로 바꾸고 켬', async () => {
  // 준비
  let made = 0, toggled = [];
  class AutoPlay { constructor(g) { made++; this.g = g; this.on = false; } toggle(v = !this.on) { this.on = v; toggled.push(v); } }
  const game = {};
  game.autoplay = lazyAutoPlay(game, async () => ({ AutoPlay }));
  // 확인: 받기 전
  assert.equal(game.autoplay.on, false);
  game.autoplay.update(0.1);
  await game.autoplay.toggle(false);
  assert.equal(made, 0, '끄기만으로는 받지 않음');
  // 실행
  await game.autoplay.toggle();
  // 확인
  assert.equal(made, 1);
  assert.equal(game.autoplay.on, true, '진짜 오토플레이로 바뀌고 켜짐');
  assert.deepEqual(toggled, [true]);
});

test('받기에 실패하면 알림을 띄우고 다음에 다시 시도', async () => {
  let calls = 0; const toasts = [];
  const game = { ui: { toast: (t) => toasts.push(t) } };
  const warn = console.warn; console.warn = () => {};
  try {
    game.autoplay = lazyAutoPlay(game, async () => { calls++; if (calls === 1) throw new Error('offline'); return { AutoPlay: class { toggle() { this.on = true; } } }; });
    await game.autoplay.toggle(true);
    assert.equal(toasts.length, 1);
    await game.autoplay.toggle(true);
    assert.equal(calls, 2);
    assert.equal(game.autoplay.on, true);
  } finally { console.warn = warn; }
});
