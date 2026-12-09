// 모바일 메뉴가 초기 페이지·접힌 상태와 초점을 함께 관리하는지 확인.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { ActionbarUI } from '../src/ui/actionbar.js';

const classes = () => {
  const names = new Set();
  return {
    toggle(name, on) { if (on) names.add(name); else names.delete(name); },
    contains: (name) => names.has(name),
    add: (name) => names.add(name),
    remove: (name) => names.delete(name),
  };
};

test('더보기에서도 메뉴를 닫을 수 있고 다시 열면 기본 메뉴로 돌아감', () => {
  const attrs = new Map();
  const ui = {
    ...ActionbarUI,
    root: { classList: classes() },
    bar: { classList: classes() },
    barToggle: { classList: classes(), setAttribute: (k, v) => attrs.set(k, v) },
  };
  ui.setBarOpen(true);
  ui.setBarPage(true);
  assert.equal(ui.bar.classList.contains('more-page'), true);
  assert.equal(attrs.get('aria-expanded'), 'true');
  ui.setBarOpen(false);
  assert.equal(attrs.get('aria-expanded'), 'false');
  ui.setBarOpen(true);
  assert.equal(ui.bar.classList.contains('more-page'), false);
});

test('더보기에 들어갈 때는 보이는 첫 버튼, 돌아올 때는 더보기로 초점', () => {
  const focused = [];
  const ui = {
    ...ActionbarUI,
    root: { classList: classes() },
    bar: {
      classList: classes(),
      querySelectorAll: () => [
        { getClientRects: () => [] },
        { getClientRects: () => [{}], focus: (opt) => focused.push(['first', opt]) },
      ],
    },
    barMore: { focus: (opt) => focused.push(['more', opt]) },
  };
  ui.setBarPage(true, true);
  ui.setBarPage(false, true);
  assert.deepEqual(focused, [['first', { preventScroll: true }], ['more', { preventScroll: true }]]);
});
