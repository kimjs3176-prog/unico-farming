// 행동 막대·☰ 버튼 CSS
// (브라우저 없이 같은 선택자끼리만 단순 계산 — 규칙 목록·화면 크기는 tests/lib/css_env.js)
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { RULES, value, PHONE, LAND, DESK } from './lib/css_env.js';

test('트랙터 운전 중(#ui.driving)에는 E·☰ 숨김 (미디어쿼리 밖)', () => {
  const r = RULES.find((x) => x.media.length === 0 && x.sel.includes('#ui.driving .touch-btn') && x.sel.includes('#ui.driving .bar-toggle'));
  assert.ok(r);
  assert.deepEqual(r.decls, [['display', 'none']]);
});

test('단계적 공개: [hidden] 버튼은 어느 화면에서나 숨김, ☰ 전용(설정·도움말)은 휴대폰에서만', () => {
  for (const env of [DESK, PHONE, LAND]) assert.equal(value(env, '.actionbar button[hidden]', 'display'), 'none');
  assert.equal(value(DESK, '.actionbar button.mob-only', 'display'), 'none');
  for (const env of [PHONE, LAND]) assert.equal(value(env, '.actionbar button.mob-only', 'display'), 'flex');
  // [hidden] 이 휴대폰의 .mob-only·버튼 display 보다 세게 (선택자 세기: 클래스 1 + 속성 1 + 태그 1)
  const hid = RULES.find((r) => r.sel === '.actionbar button[hidden]');
  assert.ok(hid && hid.media.length === 0);
});

test('오프라인이면 채팅 숨김, ☰ 빨간 점, 세로 폰은 한 페이지에 두 줄', () => {
  // 오프라인: 접속 줄은 숨기고 입력칸은 접어 둠 (T 로 들어가면 다시 보임 — 혼잣말은 됨)
  assert.equal(value(DESK, '#ui.net-off > .chat', 'display'), undefined, '채팅 전체를 없애지 않음');
  assert.equal(value(DESK, '#ui.net-off > .chat > .online', 'display'), 'none');
  assert.equal(value(DESK, '#ui.net-off > .chat:not(:focus-within) input', 'opacity'), '0');
  assert.equal(value(PHONE, '.bar-toggle.dot::after', 'border-radius'), '50%');
  assert.equal(value(PHONE, '#ui.bar-open .actionbar', 'grid-template-columns'), 'repeat(4, minmax(0, 1fr))');
  assert.equal(value(LAND, '#ui.bar-open .actionbar', 'grid-template-columns'), 'repeat(8, minmax(0, 1fr))', '가로 폰은 한 줄');
  assert.equal(value({ ...PHONE, reducedMotion: true }, '.actionbar button.bounce span', 'animation'), undefined);
});

test('넓은 화면: 버튼이 3개 미만이면 작은 둥근 아이콘 묶음(.few), 휴대폰 ☰ 에는 쓰지 않음', () => {
  assert.equal(value(DESK, '.actionbar.few button', 'font-size'), '0');
  assert.equal(value(DESK, '.actionbar.few button span', 'border-radius'), '50%');
  for (const env of [PHONE, LAND]) assert.equal(value(env, '.actionbar.few button', 'font-size'), undefined);
});

test('휴대폰 ☰ NEW 딱지: 기본 규칙 다음에 안쪽 모서리 (top 1px, 9px 글자)', () => {
  for (const env of [PHONE, LAND]) {
    assert.equal(value(env, '.actionbar button.is-new::after', 'top'), '1px');
    assert.equal(value(env, '.actionbar button.is-new::after', 'font-size'), '9px');
  }
  assert.equal(value(DESK, '.actionbar button.is-new::after', 'top'), '-5px');
});

test('폰 메뉴 한 페이지(.one-page): 더보기·기본 메뉴 단추는 숨기고 더보기 쪽 버튼도 보임, [hidden] 은 계속 숨김', () => {
  for (const env of [PHONE, LAND]) {
    for (const b of ['ab-more', 'ab-back']) assert.equal(value(env, `.actionbar.one-page button.${b}`, 'display'), 'none');
    assert.equal(value(env, '.actionbar.one-page button.ab-secondary:not([hidden])', 'display'), 'flex');
  }
});

test('폰 터치 대상 44px: 창 닫기 ✕·목록 단추·장터/도감 탭·설정 슬라이더·달력, 목표 칩은 누르는 자리를 넓힘', () => {
  assert.equal(value(PHONE, '.panel h2 .close', 'width'), '44px');
  for (const sel of ['.panel .row button', '.panel .rows .row > button', '.mk-tabs button', '.book-tabs button', '.gfx-row input[type=range]', '.gfx-row select']) {
    assert.equal(value(PHONE, sel, 'min-height'), '44px', sel);
  }
  assert.equal(value(PHONE, '.panel .row button', 'min-width'), '44px', '‘1개’ 같은 좁은 단추도 폭 44px');
  assert.equal(value(PHONE, '.hud-top .calendar', 'min-height'), '44px');
  assert.equal(value(PHONE, '.objective::before', 'inset'), '-7px -2px', '칩(약 30px) + 위아래 7px = 44px');
});

// 작은 글자 기준 (scripts/a11y-check.mjs: PC 12px 미만은 권장 지적)
const PC_MIN_FONT = '12px';
test('퀘스트 "지금 할 일" 갈래 뱃지는 PC 작은 글자 기준(12px) 이상', () => {
  assert.equal(value(DESK, '.qfocus-badge', 'font-size'), PC_MIN_FONT);
});

test('환경설정 밀대·고르기 줄은 이름이 한 줄 (밀대가 줄어듦), 켜고 끄기 줄은 긴 설명이 꺾일 수 있음', () => {
  for (const env of [PHONE, DESK]) {
    assert.equal(value(env, '.gfx-row:not(.check):not(.snd-row)', 'white-space'), 'nowrap');
    assert.equal(value(env, '.gfx-row input[type=range]', 'min-width'), '0', '밀대가 줄어들어야 이름이 안 꺾임');
    assert.equal(value(env, '.gfx-row.check', 'white-space'), undefined);
  }
});

test('PC 행동 막대·감정 메뉴 글자는 작은 글자 기준(12px) 이상, 움직임 줄이기 시 버튼 전환 비활성', () => {
  assert.equal(value(DESK, '.actionbar button', 'font-size'), PC_MIN_FONT);
  assert.equal(value(DESK, '.emote-menu button small', 'font-size'), PC_MIN_FONT);
  assert.equal(value({ ...DESK, reducedMotion: true }, 'button', 'transition'), 'none');
});
