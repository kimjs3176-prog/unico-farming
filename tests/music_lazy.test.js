import test from 'node:test';
import assert from 'node:assert/strict';
import { lazyMusic } from '../src/game/music_lazy.js';

/** 가짜 Music·Ambience: 부른 일을 적음 */
function fakes(log) {
  class Music { constructor(a) { this.audio = a; this.on = false; } attach(g, o) { log.push(['attach', o.themes, !!o.ambience?.isAmb]); this.game = g; this.ambience = o.ambience; return this; } start() { this.on = true; log.push(['start']); } pause() { log.push(['pause']); } resume() { log.push(['resume']); } }
  class Ambience { constructor(a, o) { this.isAmb = true; this.o = o; } update() {} }
  return async () => [{ Music }, { Ambience }];
}

test('음악 대리: 받기 전 attach·start 를 기억했다가 받으면 진짜 Music 에 붙이고 시작, game.music 도 바뀜', async () => {
  // 준비
  const log = [], game = {};
  game.music = lazyMusic({}, fakes(log));
  // 실행
  game.music.attach(game, { themes: true, ambience: { layout: 'L' } });
  assert.equal(game.music.on, false, '받기 전에는 꺼짐');
  await game.music.start();
  // 확인
  assert.deepEqual(log, [['attach', true, true], ['start']]);
  assert.equal(game.music.on, true, '진짜 음악으로 바뀜');
  assert.equal(game.music.ambience.o.layout, 'L', '환경음은 설정으로 여기서 만듦');
});

test('받는 중에 화면을 벗어났으면(pause) 시작한 뒤 바로 멈춤', async () => {
  const log = [], game = {};
  game.music = lazyMusic({}, fakes(log));
  game.music.attach(game, { themes: true });
  const p = game.music.start();
  game.music.pause();
  await p;
  assert.deepEqual(log.map((x) => x[0]), ['attach', 'start', 'pause']);
});

test('소리를 꺼 두어 start 를 부르지 않았으면 미리 받기만 하고 시작하지 않음', async () => {
  const log = [], game = {};
  game.music = lazyMusic({}, fakes(log));
  game.music.attach(game, {});
  game.music.prefetch();
  await new Promise((r) => setTimeout(r, 0));
  assert.deepEqual(log.map((x) => x[0]), ['attach']);
});
