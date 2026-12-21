// 브라우저 연기 시험: 빌드한 dist/ 를 띄워 실제 Chromium(소프트웨어 WebGL)으로 한 바퀴
//  1) ?autostart&quality=low 로 입장해 20초 동안 페이지 오류·console.error 없음
//  2) 게임 루프가 계속 돎 (frameNo 증가)
//  3) 첫 접속 인트로 컷신이 '건너뛰기' 를 누르면 5초 안에 풀림
//  4) 저장 → 새로 고침 → '저장된 농장을 불러왔어요' 알림 (저장이 살아남음)
//  5) 세 곳 순간이동(낚시터·KOAT 체험관·우리 집 안): 첫 방문 컷신이 나와도 건너뛰기로 5초 안에 풀림 (화면 비교 없이 상태만)
//  6) 데스크톱 1280x800 ?quality=high 로 따로 입장해 10초 동안 오류 없음 (GTAO·화면 효과 셰이더는 높음에서만 컴파일)
// 실행: npm run build && npm i --no-save playwright && npx playwright install chromium && npm run smoke
// 바깥 주소(글꼴·날씨·릴레이 서버)는 모두 막음 → 네트워크 없이 같은 결과. 빌드는 VITE_WS_URL= 로 (릴레이에 붙지 않게)
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const { chromium } = require('playwright'); // package.json 에 넣지 않음 (CI 작업 안에서만 --no-save 로 설치)

const QUICK = process.env.SMOKE_QUICK === '1';
const DIST = path.resolve(process.argv[2] || 'dist');
const BOOT_MS = Number(process.env.SMOKE_BOOT_MS || 300000); // 소프트웨어 WebGL 은 셰이더 준비가 느림
const MIME = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.webmanifest': 'application/manifest+json', '.svg': 'image/svg+xml', '.png': 'image/png', '.webp': 'image/webp', '.woff2': 'font/woff2', '.glb': 'model/gltf-binary', '.bin': 'application/octet-stream', '.gz': 'application/gzip', '.wasm': 'application/wasm' };

if (!fs.existsSync(path.join(DIST, 'index.html'))) { console.error(`smoke: ${DIST}/index.html 이 없어요 (먼저 npm run build)`); process.exit(2); }

// 작은 정적 서버: 없는 파일은 404 (확장자 없는 주소만 index.html)
const server = http.createServer((req, res) => {
  const url = decodeURIComponent(req.url.split('?')[0]);
  let f = path.join(DIST, path.normalize(url).replace(/^(\.\.[/\\])+/, ''));
  if (!f.startsWith(DIST)) { res.writeHead(403).end(); return; }
  if (fs.existsSync(f) && fs.statSync(f).isDirectory()) f = path.join(f, 'index.html');
  if (!fs.existsSync(f)) {
    if (path.extname(url)) { res.writeHead(404).end(); return; }
    f = path.join(DIST, 'index.html');
  }
  res.writeHead(200, { 'Content-Type': MIME[path.extname(f)] || 'application/octet-stream' });
  fs.createReadStream(f).pipe(res);
});
await new Promise((r) => server.listen(0, '127.0.0.1', r));
const origin = `http://127.0.0.1:${server.address().port}`;
const local = (u) => u.startsWith(origin) || u.startsWith('data:') || u.startsWith('blob:');

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const results = [];
const check = (name, ok, detail = '') => { results.push({ name, ok, detail }); console.log(`${ok ? 'ok  ' : 'FAIL'} ${name}${detail ? ` — ${detail}` : ''}`); };

const browser = await chromium.launch({ executablePath: process.env.SMOKE_CHROMIUM_EXECUTABLE || undefined, args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
let code = 1;
try {
  // 창 하나 열기: 바깥 주소는 막고, 페이지 오류·console.error 를 모음
  const open = async (opt) => {
    const ctx = await browser.newContext(opt);
    await ctx.route('**/*', (route) => (local(route.request().url()) ? route.continue() : route.abort()));
    const page = await ctx.newPage();
    const errors = [];
    page.on('pageerror', (e) => errors.push(`pageerror: ${e.message}`));
    page.on('console', (m) => {
      if (m.type() !== 'error') return;
      const t = m.text(), at = m.location()?.url || '';
      if (/^Failed to load resource/.test(t) && at && !local(at)) return; // 막아 둔 바깥 주소
      if (/WebSocket connection to .* failed/.test(t)) return; // 멀티플레이 서버 없음 → 혼자 플레이
      errors.push(`console.error: ${t.slice(0, 300)}`);
    });
    return { ctx, page, errors };
  };
  const { page, errors } = await open({ viewport: { width: 412, height: 839 }, isMobile: true, hasTouch: true, deviceScaleFactor: 1 });
  const game = (fn, arg) => page.evaluate(fn, arg);
  const waitGame = (fn, ms) => page.waitForFunction(fn, null, { timeout: ms, polling: 250 }).then(() => true, () => false);
  const busy = () => game(() => game.cinema.locked || game.dialogue.active);
  // 컷신은 '건너뛰기', 대화는 마지막 선택지 또는 대사 넘김 → ms 안에 풀리면 true
  const settle = async (ms) => {
    const until = Date.now() + ms;
    while (Date.now() < until) {
      if (!(await busy())) return true;
      await game(() => {
        document.querySelector('.cine-skip')?.click();
        const bs = [...document.querySelectorAll('.dlg-choices button')];
        if (bs.length) bs[bs.length - 1].click();
        else document.querySelector('.dlg')?.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true }));
      });
      await sleep(300);
    }
    return !(await busy());
  };

  // 1) 처음 입장 (저장 없음)
  const t0 = Date.now();
  await page.goto(`${origin}/?autostart&quality=low&weather=clear`, { waitUntil: 'commit' });
  const shown = await waitGame(() => !!window.game?._shown, BOOT_MS);
  check('입장: 로딩 화면이 걷히고 게임 시작', shown, `${((Date.now() - t0) / 1000).toFixed(0)}초`);
  if (!shown) throw new Error('boot');
  const tShown = Date.now();

  // 2) 루프가 도는지
  const f0 = await game(() => game.frameNo || 0);
  await sleep(3000);
  const f1 = await game(() => game.frameNo || 0);
  check('게임 루프: frameNo 가 늘어남', f1 > f0, `${f0} → ${f1}`);

  // 3) 인트로 컷신 건너뛰기
  const cine = await waitGame(() => game.cinema.locked, 30000);
  check('첫 접속: 인트로 컷신 시작', cine);
  if (cine) {
    const ts = Date.now();
    await game(() => document.querySelector('.cine-skip')?.click());
    const free = await waitGame(() => !game.cinema.locked && !game.dialogue.active, 5000);
    check('건너뛰기: 5초 안에 컷신이 풀림', free, `${((Date.now() - ts) / 1000).toFixed(1)}초`);
  }

  // 1) 20초 동안 오류 없음
  const rest = (QUICK ? 3000 : 20000) - (Date.now() - tShown);
  if (rest > 0) await sleep(rest);
  check(`${QUICK ? 3 : 20}초 동안 페이지 오류·console.error 없음`, errors.length === 0, errors.slice(0, 5).join(' | '));

  // 실제 키 입력으로 이동이 되는지 (인트로 건너뛴 뒤).
  const beforeMove = await game(() => ({ x: game.player.position.x, z: game.player.position.z }));
  await page.keyboard.down('KeyW');
  await sleep(1500);
  await page.keyboard.up('KeyW');
  const afterMove = await game(() => ({ x: game.player.position.x, z: game.player.position.z }));
  check('키 입력으로 이동', Math.hypot(afterMove.x - beforeMove.x, afterMove.z - beforeMove.z) > 0.05);

  // 밭갈이 스모크: 격리된 세이브에서 실제 운전 UI · 밭 · 보상과 그래픽을 연결해 확인
  await game(() => {
    const ride = game.ride;
    ride.mount(ride.tractor);
    Object.assign(ride.vehicle, { x: 7, z: 17.3, heading: 0 });
  });
  await page.locator('.pad-small[aria-pressed="true"]').tap();
  check('터치 쟁기 버튼: 올린 상태가 표시됨', await waitGame(() => !game.ride.plowDown &&
    document.querySelector('.pad-small[aria-pressed="false"]'), 5000));
  await page.locator('.pad-small[aria-pressed="false"]').tap();
  const furrows = await game(() => {
    const ride = game.ride, F = ride.field;
    // 칸 경계에 도착하는 프레임. 바퀴·고랑·밭 보상은 실제 _drive 경로에서 처리한다.
    Object.assign(ride.vehicle, { x: 7, z: 17.3, heading: 0, speed: 2 });
    const old = F.total;
    ride._drive(1 / 60, { axis: () => ({ x: 0, y: -1 }), justPressed: () => false });
    return F.total === old + 1 && ride.furrows.visible && ride.furrows.instanceMatrix.array[0] === 1;
  });
  check('트랙터 한 칸 밭갈이: 고랑 표시와 진행도 갱신', furrows);
  const blocked = await game(() => {
    const ride = game.ride, F = ride.field, rock = [...F.rocks][0];
    const v = ride.vehicle;
    Object.assign(v, { x: F.x0 + (rock % F.cols + 0.5) * F.cell,
      z: F.z0 + (Math.floor(rock / F.cols) + 0.5) * F.cell - 1.65, heading: 0, speed: 2 });
    const old = [v.z, v.wheelSpin, F.total];
    const p = ride._drive(1 / 60, { axis: () => ({ x: 0, y: -1 }), justPressed: () => false });
    return [v.z, v.wheelSpin, F.total].every((x, i) => x === old[i]) && p.label.includes('바위');
  });
  check('트랙터 바위: 차체·바퀴 정지, 유령 고랑 없이 회피 안내', blocked);
  await page.locator('.drive-pad .pad-small.ghost').tap();
  check('터치 하차: 조작 패드 제거 및 입력 해제', await waitGame(() => !game.ride.driving &&
    !document.querySelector('.drive-pad') && !game.input.virtual.x && !game.input.virtual.y, 5000));

  // 전망대 콘텐츠: 실제 안내와 상호작용 → 컷신 건너뛰기 → 수첩/다른 계절 → 같은 세이브로 복원.
  const hill = await game(() => {
    const L = game.explore.lookouts[0];
    game.teleport(L.x, L.z);
    return L.H.id;
  });
  const lookout = await waitGame(() => document.querySelector('.prompt')?.textContent.includes('경치 감상'), 8000);
  check('전망대에 도착하면 경치 감상 안내', lookout);
  if (lookout) {
    await page.keyboard.press('KeyE');
    const cine = await waitGame(() => game.cinema.locked, 6000);
    if (cine) await page.locator('.cine-skip').tap();
    check('전망 컷신을 건너뛰어도 엽서 한 장 기록', cine &&
      await waitGame(() => !game.cinema.locked && game.explore.postcards.count === 1, 8000));
    await page.keyboard.press('KeyQ');
    await page.getByRole('tab', { name: '풍경 수집' }).tap({ timeout: 8000 });
    check('풍경 수첩: 네 전망대와 기록된 엽서 한 장', await page.locator('.postcard').count() === 4 &&
      await page.locator('.postcard.collected').count() === 1);
    await page.locator('.postcard-seasons button:not([aria-pressed="true"])').first().tap();
    check('다른 계절에는 미수집으로 표시', await page.locator('.postcard.pending').count() === 4);
    await game(() => game.ui.closePanel());
  }

  // 4) 저장 → 새로 고침 → 불러오기
  const saved = await game(() => { game.save(); return !!localStorage.getItem('unico-farm-save-v1'); });
  check('저장: localStorage 에 농장이 생김', saved);
  await page.reload({ waitUntil: 'commit' });
  const toast = page.waitForFunction(() => document.body?.innerText.includes('저장된 농장을 불러왔어요'), null, { timeout: BOOT_MS, polling: 100 }).then(() => true, () => false);
  const back = await waitGame(() => !!window.game?._shown, BOOT_MS);
  check('새로 고침 뒤 다시 입장', back);
  check("새로 고침 뒤 '저장된 농장을 불러왔어요' 알림", await toast);
  if (back) {
    check('저장 복원: 전망대 엽서 한 장 유지', await game((id) => game.explore.postcards.count === 1 &&
      Object.keys(game.explore.postcards.toJSON()).some((k) => k.startsWith(id + ':')), hill));
    await sleep(2000);
    check('이어 하기: 인트로 컷신이 다시 나오지 않음', await game(() => !game.cinema.locked && !game._introPending));

    // 5) 세 곳 순간이동: 첫 방문 플래그는 그대로 두어 낚시터·체험관 컷신도 함께 확인
    const ZONES = [
      ['낚시터', () => game.teleport(-12.5, 22.4)], // 물가에 닿으면 낚시꾼 소개 컷신 (lake_view)
      ['KOAT 체험관', () => game.goKoat()], // 첫 방문이면 바로 안내데스크 컷신
      ['우리 집 안', () => { game.teleport(2.6, 15.2); game.home.enter(); }], // 0.45초 페이드 뒤 방 안
    ];
    for (const [name, go] of (QUICK ? ZONES.slice(-1) : ZONES)) {
      const f0 = await game(() => game.frameNo || 0);
      await game(go);
      // 시간 대신 프레임으로 기다림: 새 장소 첫 프레임은 셰이더 준비로 몇 초 걸릴 수 있어 컷신이 늦게 뜸
      await page.waitForFunction((f) => game.frameNo >= f || game.cinema.locked || game.dialogue.active, f0 + 6, { timeout: 30000, polling: 250 }).catch(() => {});
      const seen = await busy();
      const ts = Date.now();
      const free = await settle(5000);
      check(`${name}: 컷신·대화가 5초 안에 풀림`, free, seen ? `컷신 있었음, ${((Date.now() - ts) / 1000).toFixed(1)}초` : '컷신 없음');
    }
    check('우리 집 안: 방에 들어가 있음', await waitGame(() => game.home.inside, 3000));
  }
  check('끝까지 페이지 오류·console.error 없음', errors.length === 0, errors.slice(0, 5).join(' | '));

  // 6) 데스크톱 높음: 새 창(저장 없음)으로 입장, 높음 품질·화면 효과가 켜진 채 10초
  if (!QUICK) {
    const d = await open({ viewport: { width: 1280, height: 800 }, deviceScaleFactor: 1 });
    const t1 = Date.now();
    await d.page.goto(`${origin}/?autostart&quality=high&weather=clear`, { waitUntil: 'commit' });
    const ok = await d.page.waitForFunction(() => !!window.game?._shown, null, { timeout: BOOT_MS, polling: 250 }).then(() => true, () => false);
    check('데스크톱 높음: 입장', ok, `${((Date.now() - t1) / 1000).toFixed(0)}초`);
    if (ok) {
      const st = await d.page.evaluate(() => ({ level: game.quality.level, post: !!game.postfx.enabled, f: game.frameNo || 0 }));
      check('데스크톱 높음: 높음 품질·화면 효과 켜짐', st.level === 'high' && st.post, `${st.level}, 화면 효과 ${st.post ? '켜짐' : '꺼짐'}`);
      await sleep(10000);
      const f = await d.page.evaluate(() => game.frameNo || 0);
      check('데스크톱 높음: 게임 루프가 돎', f > st.f, `${st.f} → ${f}`);
    }
    check('데스크톱 높음: 10초 동안 페이지 오류·console.error 없음', d.errors.length === 0, d.errors.slice(0, 5).join(' | '));
    await d.ctx.close();
  }
  code = results.every((r) => r.ok) ? 0 : 1;
} catch (e) {
  if (e.message !== 'boot') check('예외 없이 끝남', false, e.message);
} finally {
  await browser.close();
  server.close();
}
console.log(`\nsmoke: ${results.filter((r) => r.ok).length}/${results.length} 통과`);
process.exit(code);
