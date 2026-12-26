// 옷장 창이 유니코를 가리지 않게 화면을 옆으로 미는 몫
import test from 'node:test';
import assert from 'node:assert/strict';
import { wardrobeShift } from '../src/game/view/home_view.js';

const inFree = (left, width, vw) => (0.5 - wardrobeShift(left, width, vw)) * vw; // 유니코가 보이는 가로 자리

test('가로 폰·태블릿: 창이 가운데까지 오면 유니코는 창 왼쪽 빈자리 가운데로', () => {
  assert.equal(Math.round(inFree(322, 400, 740)), 161);
  assert.equal(Math.round(inFree(402, 400, 820)), 201);
});

test('넓은 화면과 아래에 붙는 세로 폰 창에서는 밀지 않음', () => {
  assert.equal(wardrobeShift(862, 400, 1280), 0);
  assert.equal(wardrobeShift(8, 344, 360), 0);
});
