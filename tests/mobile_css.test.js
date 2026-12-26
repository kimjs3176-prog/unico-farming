// 모바일 화면 CSS 점검: 여러 조각에 걸친 겹침 순서·상태 (style.css → theme.css 순서로 읽었을 때 화면 크기별로 실제로 이기는 값)
// (브라우저 없이 같은 선택자끼리만 단순 계산 — 규칙 목록·화면 크기는 tests/lib/css_env.js)
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { read, RULES, value, mediaMatches, PHONE, LAND, DESK, DESK2, WIDE } from './lib/css_env.js';

test('데스크톱 값은 그대로 (모바일 규칙이 새지 않음)', () => {
  assert.equal(value(WIDE, '.chat', 'bottom'), '12px'); // 넓은 창은 채팅이 바닥 그대로 (좁은 창은 아래 시험)
  for (const env of [DESK, DESK2]) {
    assert.equal(value(env, '.touch-btn', 'display'), 'none');
    assert.equal(value(env, '.bar-toggle', 'display'), 'none');
    assert.equal(value(env, '.dlg', 'bottom'), '96px');
    assert.equal(value(env, '.prompt', 'white-space'), 'nowrap');
    assert.equal(value(env, '.prompt', 'bottom'), '120px');
    assert.equal(value(env, '.actionbar button', 'font-size'), '12px');
    assert.equal(value(env, '.hud-top .calendar', 'width'), '150px'); // 달력은 미니맵 폭
    assert.equal(value(env, '.decor-bar', 'bottom'), '174px');
    assert.equal(value(env, '.soc-reqs', 'bottom'), '178px');
    assert.equal(value(env, '.map-panel', 'display'), undefined);
  }
});

test('가로 폰: 대화창은 바닥으로, 꾸미기 막대·요청 카드는 화면 가운데를 비움', () => {
  assert.match(value(LAND, '.dlg', 'bottom'), /^calc\(6px/);
  assert.equal(value(LAND, '.dlg-choices', 'display'), 'grid');
  assert.equal(value(LAND, '.decor-bar', 'flex-direction'), 'column');
  assert.equal(value(LAND, '.decor-bar', 'left'), 'auto');
  assert.equal(value(LAND, '.soc-reqs', 'bottom'), 'auto');
  assert.equal(value(LAND, '.map-panel', 'display'), 'grid');
  assert.equal(value(LAND, '.panel.market', 'max-height'), 'none');
  // 세로 폰은 가로 폰 전용 규칙을 받지 않음
  assert.equal(value(PHONE, '.dlg-choices', 'display'), 'flex');
  assert.equal(value(PHONE, '.decor-bar', 'flex-direction'), undefined);
});

test('꾸미기 막대가 떠 있으면 자동 진행 칩을 숨김', () => {
  assert.equal(value(WIDE, '#ui:has(> .decor-bar) > .auto-chip', 'display'), 'none');
});

test('누르는 메뉴가 안내 말풍선·자동 칩보다 위 (탭이 말풍선으로 새지 않음)', () => {
  for (const env of [PHONE, LAND]) {
    const p = Number(value(env, '.prompt', 'z-index'));
    assert.ok(p >= 1);
    assert.equal(Number(value(env, '.auto-chip', 'z-index')), p);
    for (const sel of ['#ui.bar-open > .actionbar', '.emote-menu', '.chat:focus-within', '.drive-pad']) {
      assert.ok(Number(value(env, sel, 'z-index')) > p, `${sel} 가 .prompt 보다 위여야 함`);
      assert.ok(Number(value(env, sel, 'z-index')) < 5, `${sel} 는 꾸미기 막대(5)·창(10)보다 아래`);
    }
  }
  // 채팅 기록은 터치를 받음 (밀어서 지난 대화 보기) — 말풍선은 z-index 로 위에
  for (const env of [PHONE, LAND]) assert.equal(value(env, '.chat:not(:focus-within)', 'pointer-events'), undefined);
  for (const env of [DESK, DESK2]) {
    assert.equal(value(env, '.prompt', 'z-index'), undefined);
    assert.equal(value(env, '.emote-menu', 'z-index'), undefined);
  }
});

test('가로 폰: 대화창 폭은 확대 단위로 ☰·E 자리(150px)를 뺌', () => {
  assert.match(value(LAND, '.dlg', 'width'), /^min\(calc\(100vw \/ var\(--ui-zoom, 1\) - 150px/);
});

test('가로 폰: 스마트팜·논 패널이 떠도 알림·배너가 가려지지 않음', () => {
  assert.equal(value(LAND, '.toasts', 'z-index'), '7');
  assert.equal(value(LAND, '.event-banner', 'z-index'), '7');
  assert.equal(value(LAND, '#ui:has(> .smart-panel) > .toasts', 'transform'), 'none');
  assert.equal(value(LAND, '#ui:has(> .smart-panel) > .event-banner', 'transform'), 'none');
  assert.match(value(LAND, '#ui:has(> .smart-panel) .toast', 'max-width'), /452px/);
  // 패널 왼쪽 끝(오른쪽 98px + 폭 340px)보다 알림 오른쪽 끝이 왼쪽에: 8 + (W - 452) <= W - 438 (미니맵 86px + 여백)
  assert.match(value(LAND, '.smart-panel', 'right'), /^calc\(98px/);
  assert.match(value(LAND, '.smart-panel', 'width'), /^min\(340px/);
  // 세로 폰·데스크톱도 알림·배너는 창 배경막(6) 위 (창 10 아래)
  for (const env of [PHONE, DESK]) {
    assert.equal(value(env, '.toasts', 'z-index'), '7');
    assert.equal(value(env, '.event-banner', 'z-index'), '7');
    assert.equal(value(env, '#ui:has(> .smart-panel) > .toasts', 'left'), undefined);
  }
});

test('dvh·svh 를 쓰는 곳에는 바로 앞에 vh 대체값이 있음', () => {
  for (const r of RULES) {
    r.decls.forEach(([p, v], i) => {
      if (!/\d(dvh|svh)\b/.test(v)) return;
      const prev = r.decls.slice(0, i).find(([q, w]) => q === p && /\dvh\b/.test(w) && !/\d(dvh|svh)\b/.test(w));
      assert.ok(prev, `${r.sel} { ${p}: ${v} } 앞에 vh 대체 선언이 없음`);
    });
  }
});

test('게임 UI 길게 누르기 방지, 입력칸은 그대로 글자 입력', () => {
  const ui = RULES.filter((r) => r.sel === '#ui' && r.media.length === 0).flatMap((r) => r.decls);
  const has = (p, v) => ui.some(([q, w]) => q === p && w === v);
  assert.ok(has('-webkit-user-select', 'none') && has('user-select', 'none') && has('-webkit-touch-callout', 'none'));
  const inp = RULES.find((r) => r.media.length === 0 && r.sel.split(',').map((s) => s.trim()).includes('#ui input'));
  assert.ok(inp && inp.decls.some(([p, v]) => p === '-webkit-user-select' && v === 'text'));
});

test('창 배경막: 알림(7)·창(10) 아래, 꾸미기 막대(5) 위 · 옷장/꾸미기 창은 배경막 없음', () => {
  const z = (env, sel) => +value(env, sel, 'z-index');
  assert.equal(z(DESK, '.scrim'), 6);
  for (const env of [PHONE, LAND, DESK]) assert.ok(z(env, '.toasts') > z(env, '.scrim'), `알림이 배경막 위 (${env.w}x${env.h})`);
  assert.ok(z(DESK, '.panel') > z(DESK, '.scrim'));
  assert.ok(z(DESK, '.decor-bar') < z(DESK, '.scrim'));
  assert.equal(value(DESK, '.scrim', 'backdrop-filter'), undefined, '낮은 품질에서도 가볍게: 흐림 없음');
  assert.equal(value(DESK, 'body.panel-see #ui > .scrim', 'display'), 'none');
  assert.equal(value(DESK, 'body.panel-open #ui > .decor-bar', 'visibility'), 'hidden');
});

test('폰에서 창이 떠 있으면 아래·옆 조작 버튼과 미니맵을 숨김 (데스크톱은 그대로)', () => {
  // :is( , ) 안의 쉼표 때문에 value() 대신 규칙을 직접 찾음
  const PRE = 'body.panel-open:not(.panel-see) #ui > :is(';
  const hide = (env, prop) => {
    let v;
    for (const r of RULES) if (r.sel.startsWith(PRE) && r.media.every((m) => mediaMatches(m, env))) for (const [p, x] of r.decls) if (p === prop) v = x;
    return v;
  };
  for (const env of [PHONE, LAND]) {
    assert.equal(hide(env, 'opacity'), '0');
    assert.equal(hide(env, 'pointer-events'), 'none');
  }
  assert.equal(hide(DESK, 'opacity'), undefined);
  const rule = RULES.find((r) => r.sel.startsWith(PRE));
  for (const c of ['.touch-btn', '.actionbar', '.minimap', '.bar-toggle', '.objective']) assert.ok(rule.sel.includes(c), c);
});

test('PC: 창이 떠 있어도 위 HUD·행동 막대·미니맵·채팅은 배경막 위 (한 번 눌러 다른 창으로 바꿈), 폰은 그대로 숨김', () => {
  const PRE = 'body.panel-open:not(.panel-see) #ui > :is(';
  const zOf = (env, cls) => {
    let v;
    for (const r of RULES) if (r.sel.startsWith(PRE) && r.sel.includes(cls) && r.media.every((m) => mediaMatches(m, env))) for (const [p, x] of r.decls) if (p === 'z-index') v = x;
    return v;
  };
  for (const c of ['.hud-top', '.actionbar', '.minimap', '.chat', '.objective']) {
    assert.equal(zOf(DESK, c), '8', c);
    assert.equal(zOf(PHONE, c), undefined, `폰 ${c}`);
    assert.equal(zOf(LAND, c), undefined, `가로 폰 ${c}`);
  }
});

test('세로 폰: 스마트팜·논 패널이 떠도 알림은 평소 자리 그대로 (왼쪽 절반이 화면 밖으로 잘리지 않음)', () => {
  const css = read('src/ui/css/toast.css'), base = /\n {2}\.toasts \{ right: auto; left: ([^;]+);/.exec(css)[1];
  const over = /\n {2}#ui:has\(> \.smart-panel, > \.rice-panel\) > \.toasts \{([^}]*)\}/.exec(css)[1];
  assert.equal(/(?:^|;)\s*left: ([^;]+)/.exec(over)?.[1], base);
});

test('세로 폰: 스마트팜 제어판은 화면 아래에 붙고, 겹치는 단추(점프·행동·시점)는 숨김', () => {
  const PANEL = '.smart-panel:not(.rice-panel)';
  assert.equal(value(PHONE, PANEL, 'top'), 'auto');
  assert.match(value(PHONE, PANEL, 'bottom'), /^calc\(12px/);
  const rule = /#ui:has\(> \.smart-panel:not\(\.rice-panel\)\) > :is\(([^)]*)\) \{ display: none/.exec(read('src/ui/css/minigame.css'))[1];
  for (const c of ['.touch-btn', '.jump-btn', '.cam-pad', '.prompt']) assert.ok(rule.includes(c), c);
});

test('세로 폰: 논에 들어가 안내판이 떠도 행동 단추는 그대로 (논 안내판은 스마트팜 제어판 규칙에서 빠짐)', () => {
  assert.match(read('src/ui/panels/activity.js'), /'smart-panel rice-panel'/);
  for (const [r] of read('src/ui/css/minigame.css').matchAll(/#ui:has\([^{]*smart-panel[^{]*\{ display: none/g)) assert.match(r, /:not\(\.rice-panel\)/);
});

test('소품 놓기: 넓은 화면은 동작 막대가 비켜 주고, 세로 폰은 막대가 오른쪽 확대·축소 단추를 덮지 않음', () => {
  assert.equal(value(DESK, '#ui:has(> .decor-bar) > .actionbar', 'display'), 'none');
  assert.equal(value(DESK, '#ui:has(> .decor-bar) > .decor-bar', 'bottom'), '76px');
  assert.match(value(PHONE, '.decor-bar', 'left'), /^calc\(8px/);
  assert.match(value(PHONE, '.decor-bar', 'max-width'), /- 84px/);
});

test('세로 폰: 논 안내판은 이름이 윗줄 전체, 게이지가 아랫줄 (글이 잘리지 않게)', () => {
  assert.equal(value(PHONE, '.rice-panel h3', 'grid-column'), '1 / -1');
  assert.equal(value(PHONE, '.rice-panel', 'grid-template-columns'), 'minmax(0, 1fr) minmax(0, 1fr)');
  assert.match(value(LAND, '.rice-panel', 'grid-template-columns'), /^auto/);
});

test('글자 "크게" + 가로 폰: 장터는 창 전체가 스크롤되고 닫기 단추는 위에 남음 (팔기 목록이 한 줄도 안 보이던 것)', () => {
  assert.equal(value(LAND, '.ui-big .panel.market', 'overflow-y'), 'auto');
  assert.equal(value(LAND, '.ui-big .panel.market .mk-body', 'overflow'), 'visible');
  assert.equal(value(LAND, '.ui-big .panel.market h2', 'position'), 'sticky');
  assert.equal(value(LAND, '.panel > .bag-detail:not(.show)', 'position'), 'static', '가방 안내 글은 칸을 가리지 않음');
});

test('글자 "크게" + 세로 폰: 장터 탭은 두 줄로 접혀 글이 잘리지 않음', () => {
  assert.equal(value(PHONE, '.ui-big .mk-tabs button', 'white-space'), 'normal');
  assert.equal(value(PHONE, '.ui-big .tw-stars', 'white-space'), 'nowrap');
});

test('글자 "크게" + 폰: 안내 풍선은 단추 칸만 비우고 넓게, 대화 선택지 줄은 눌려 잘리지 않음', () => {
  assert.equal(value(PHONE, '.ui-big #ui > .prompt', 'max-width'), 'calc(100vw / var(--ui-zoom, 1) - 78px)');
  for (const env of [PHONE, LAND]) assert.equal(value(env, env === LAND ? '.dlg-choices' : '.dlg.ch-stack > .dlg-choices', 'grid-auto-rows'), 'max-content');
});

test('가로 폰: 운전 중 알림은 왼쪽 위로 비켜 전진·내리기 단추를 가리지 않음', () => {
  assert.equal(value(LAND, '#ui.driving > .toasts', 'right'), 'auto');
  assert.match(value(LAND, '#ui.driving > .toasts', 'left'), /^calc\(8px/);
});
