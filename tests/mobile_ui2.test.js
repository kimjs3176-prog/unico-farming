// 휴대폰 UI: 전체 화면 켜고 끄기·전체 화면 단추, 선물 되돌리기
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

// 브라우저 없이: 세로 터치 폰처럼 보이게 하는 최소 흉내 (각 시험 파일은 따로 실행됨)
const el = () => ({ className: '', innerHTML: '', style: {}, dataset: {}, classList: { add() {}, remove() {}, toggle() {} }, remove() {}, append() {}, querySelector: () => null, querySelectorAll: () => [] });
globalThis.document ??= { createElement: el, getElementById: el };
globalThis.requestAnimationFrame ??= (f) => f();
globalThis.window ??= { addEventListener() {}, innerWidth: 390 };
globalThis.screen ??= { width: 390, height: 844 };
globalThis.matchMedia = (q) => ({ matches: /coarse|max-width: 600px/.test(q) });

const root = new URL('../', import.meta.url);
const read = (p) => readFileSync(new URL(p, root));

const { canFullscreen, toggleFullscreen } = await import('../src/ui/ui.js');
const { SocialSim } = await import('../src/game/sim/social.js');

// ---------------------------------------------------------------- 전체 화면·아이콘·서버
test('전체 화면: 휴대폰 + API 있을 때만, 누르면 켜고 다시 누르면 끔', () => {
  assert.equal(canFullscreen({ fullscreenEnabled: false }), false, 'iPhone 사파리 (API 없음)');
  assert.equal(canFullscreen({ fullscreenEnabled: true }), true);
  const calls = [];
  const doc = {
    fullscreenElement: null,
    documentElement: { requestFullscreen: (o) => { calls.push(['req', o]); return Promise.reject(new Error('거부')); } },
    exitFullscreen: () => { calls.push(['exit']); return Promise.resolve(); },
  };
  toggleFullscreen(doc);
  assert.deepEqual(calls[0], ['req', { navigationUI: 'hide' }]);
  doc.fullscreenElement = {};
  toggleFullscreen(doc);
  assert.deepEqual(calls[1], ['exit']);
  // 오래된 webkit 접두사만 있는 브라우저
  const wk = { documentElement: { webkitRequestFullscreen: () => calls.push(['wk']) } };
  toggleFullscreen(wk);
  assert.deepEqual(calls[2], ['wk']);
});

test('전체 화면 단추: 켜져도 오토플레이의 켜짐 표시(on: 강조·통통 튀기)를 쓰지 않음', () => {
  const src = read('src/ui/actionbar.js').toString();
  const a = src.indexOf('this.fsBtn = secondary(mk('), b = src.indexOf('root.append(this.bar)', a);
  assert.ok(a > 0 && b > a, '전체 화면 단추 코드를 찾음');
  const blk = src.slice(a, b);
  assert.doesNotMatch(blk, /classList\.(toggle|add)\(\s*'on'/);
  assert.match(blk, /창 모드/, '켜지면 이름만 바뀜');
});

test('☰ 메뉴: 환경설정·도움말 칸, 빨간 점은 새 버튼·받을 보상(hasClaimable)', () => {
  const src = read('src/ui/actionbar.js').toString();
  assert.match(src, /secondary\(mk\('gear', '설정', \(\) => this\.openSettings\(\)\)\)\.classList\.add\('mob-only'\)/);
  assert.match(src, /mk\('help', '도움말', \(\) => this\.openHelp\(\)\)\.classList\.add\('mob-only'\)/);
  assert.match(src, /this\.hasClaimable\?\.\(\)/);
  // 환경설정 창에도 도움말 줄, 진동은 기기에 있을 때만
  const st = read('src/ui/panels/settings.js').toString();
  assert.match(st, /canVibrate\(\) \?/);
  assert.match(st, /\.gfx-help'\)\.onclick = \(\) => this\.openHelp\(\)/);
});

test('터치 E 버튼: 할 것이 없을 때 누르면 도리도리 + 작은 딸깍, 상호작용하면 짧은 진동', () => {
  const src = read('src/ui/prompt.js').toString();
  assert.match(src, /if \(mode === 'idle'\) this\.nopeTap\(\)/);
  assert.match(src, /game\.juice\?\.haptic\?\.\(8\)/);
  assert.match(src, /play\?\.\('click', 0\.35\)/);
});

test('선물 되돌리기: 오늘 횟수·누적 기록이 0 아래로 내려가지 않음', () => {
  const s = new SocialSim();
  s.noteGift();
  s.undoGift(); s.undoGift();
  assert.equal(s.gifts, 0);
  assert.equal(s.stats.giftsSent, 0);
});

test('터치 E 버튼: 흐린 상태로 누르면 정말 아무 일 없음 (낚시 기다리는 중에 줄을 당기지 않음)', () => {
  const src = read('src/ui/prompt.js').toString();
  assert.match(src, /if \(mode === 'idle'\) \{ this\.nopeTap\(\); return; \}/);
  const i = src.indexOf("if (mode === 'idle') { this.nopeTap(); return; }"), j = src.indexOf('game.input.interactTap = true;', i);
  assert.ok(i > 0 && j > i, 'idle 확인이 interactTap 보다 먼저');
  assert.match(src, /mash: !!g\.rice\?\.threshing/);
});
