import test from 'node:test';
import assert from 'node:assert/strict';
import { NPCs } from '../src/game/view/npcs.js';

test('칭호를 자동으로 받으면(KOAT 완주 등) 다른 접속자에게 모습(칭호 포함)을 바로 다시 보냄', () => {
  // 준비
  let sent = 0, shown = null;
  const game = { flags: {}, player: { setTitle: (t) => { shown = t; } }, net: { sendLook: () => { sent++; } } };
  // 실행
  NPCs.prototype.grantTitle.call({ game }, 'KOAT 명예 연구원');
  // 확인
  assert.equal(game.flags.title, 'KOAT 명예 연구원');
  assert.deepEqual(game.flags.titles, ['KOAT 명예 연구원']);
  assert.equal(shown, 'KOAT 명예 연구원');
  assert.equal(sent, 1, '모습을 한 번 보냄');
});

test('접속하지 않았으면(net 없음) 칭호만 달고 오류 없이 끝남', () => {
  const game = { flags: {}, player: { setTitle() {} } };
  NPCs.prototype.grantTitle.call({ game }, '물고기 박사');
  assert.equal(game.flags.title, '물고기 박사');
});
