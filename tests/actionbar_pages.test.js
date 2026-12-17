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

// 폰 메뉴가 기본 쪽에 펼쳐져 있을 때 더보기 쪽 버튼(감정·대화·방)이 새로 열리면, 안 보이는 버튼에서 통 튀김이 끝나 버리던 것 (12-12)
function revealRig() {
  globalThis.getComputedStyle ??= () => ({ display: 'block' }); // ☰ 버튼이 보임 = 폰 메뉴
  const btn = (secondary) => {
    const c = classes(); if (secondary) c.add('ab-secondary');
    return { classList: c, hidden: true, addEventListener() {} };
  };
  const ui = {
    ...ActionbarUI,
    root: { classList: classes() },
    bar: { classList: classes() },
    barToggle: { classList: classes(), setAttribute() {} },
    barMore: { classList: classes() },
    game: { audio: { play() {} } },
    coach() {},
    _isMobileBar: () => true,
    _pendingBounce: [],
  };
  return { ui, btn };
}

test('폰 메뉴 기본 쪽을 보는 중 더보기 쪽 버튼이 열리면 기다렸다가 더보기를 열 때 통 튀김, ⋯ 에 빨간 점', () => {
  const { ui, btn } = revealRig();
  const talk = btn(true);
  ui.hudBtns = { talk };
  ui.setBarOpen(true); // 기본 쪽
  ui.announceReveal('talk');
  assert.equal(talk.classList.contains('bounce'), false, '안 보이는 버튼에서 튀지 않음');
  assert.equal(ui.barMore.classList.contains('dot'), true, '⋯ 더보기에 빨간 점');
  ui.setBarPage(true); // 더보기 열기
  assert.equal(talk.classList.contains('bounce'), true, '더보기를 열면 통 튀김');
  assert.equal(ui.barMore.classList.contains('dot'), false);
});

test('폰 메뉴 기본 쪽 버튼은 펼친 상태면 바로 통 튀김, 접혀 있으면 펼칠 때', () => {
  const { ui, btn } = revealRig();
  const map = btn(false), quest = btn(false);
  ui.hudBtns = { map, quest };
  ui.announceReveal('map'); // 접힘
  assert.equal(map.classList.contains('bounce'), false);
  assert.equal(ui.barToggle.classList.contains('dot'), true, '☰ 빨간 점');
  ui.setBarOpen(true);
  assert.equal(map.classList.contains('bounce'), true);
  ui.announceReveal('quest'); // 펼친 기본 쪽
  assert.equal(quest.classList.contains('bounce'), true);
});

import { BAR_PAGE_MAX } from '../src/ui/actionbar.js';

// 새 농장 초반: 첫 페이지엔 '도움말·더보기' 뿐이고 소리·찰칵·전체 화면은 더보기 안 — 버튼이 한 페이지에 다 들어가면 한 페이지로 (12-17 UI 검토)
function pagesRig(nVisible) {
  const ui = {
    ...ActionbarUI,
    root: { classList: classes() },
    bar: { classList: classes(), querySelectorAll: () => ({ length: nVisible }) },
    barToggle: { classList: classes(), setAttribute() {} },
    barMore: { classList: classes(), focus() {} },
    _isMobileBar: () => true,
    _pendingBounce: [],
  };
  return ui;
}

test('폰 메뉴: 보이는 버튼이 8개 이하면 더보기 없이 한 페이지, 넘으면 두 페이지', () => {
  const few = pagesRig(5);
  few.setBarOpen(true); few.setBarPage(true);
  few._syncBarPages();
  assert.equal(few.bar.classList.contains('one-page'), true);
  assert.equal(few.bar.classList.contains('more-page'), false, '더보기에 있었으면 기본으로 돌아옴');
  const many = pagesRig(BAR_PAGE_MAX + 1);
  many._syncBarPages();
  assert.equal(many.bar.classList.contains('one-page'), false);
});

test('한 페이지 메뉴에서는 더보기 쪽 버튼도 바로 보여 새로 열리면 곧바로 통 튀김 (⋯ 점 없음)', () => {
  globalThis.getComputedStyle ??= () => ({ display: 'block' });
  const ui = pagesRig(4);
  const emote = { classList: classes(), hidden: true, addEventListener() {} };
  emote.classList.add('ab-secondary');
  Object.assign(ui, { hudBtns: { emote }, game: { audio: { play() {} } }, coach() {} });
  ui._syncBarPages();
  ui.setBarOpen(true);
  ui.announceReveal('emote');
  assert.equal(emote.classList.contains('bounce'), true);
  assert.equal(ui.barMore.classList.contains('dot'), false);
});
