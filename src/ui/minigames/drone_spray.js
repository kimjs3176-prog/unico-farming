import { touchUI } from '../../game/input.js';
import { DroneSim, COLS, ROWS, PAD, TANK, CURE_TIME, SPREAD_AFTER, DRONE_TIME } from '../../game/sim/drone.js';
import { mgTick, mgHoldKey } from '../minigame_frame.js';

/**
 * 미니게임: 드론 방제 (스마트팜). 규칙은 sim/drone.js, 여기는 그리기·조작만.
 *  - 마우스: 움직이면 드론이 따라옴, 누르고 있으면 약 뿌리기
 *  - 키보드: ←↑→↓ / WASD 로 이동, 스페이스를 누르고 있으면 뿌리기
 *  - 터치: 밭을 손가락으로 끌어 이동, 왼쪽 아래 💧 단추를 누르고 있으면 뿌리기
 * 시작 카드·카운트다운·결과 카드는 smartfarm_view 가 minigame_frame 으로 띄움. 끝까지 하면 { over: true, ...결과 }
 */
export function playDrone(game) {
  return new Promise((resolve) => {
    // 세로 화면(폰)은 밭을 세로로 세워 크게 그림 (화면 x = 밭 y, 화면 y = 밭 x). 규칙(sim)은 그대로
    const P = innerHeight > innerWidth * 1.1;
    const W = P ? 470 : 720, H = P ? 700 : 460, TS = P ? 60 : 64, OX = P ? 85 : 36, OY = P ? 84 : 96; // 캔버스 · 칸 크기 · 밭 왼쪽 위
    const FW = (P ? ROWS : COLS) * TS, FH = (P ? COLS : ROWS) * TS; // 화면에서 밭 너비·높이
    const T = touchUI();
    const sim = new DroneSim();
    const wrap = document.createElement('div');
    wrap.className = `mg-wrap drone-wrap${P ? ' portrait' : ''}`;
    wrap.innerHTML = `<div class="mg-box"><canvas width="${W}" height="${H}" aria-label="드론 방제 밭"></canvas><button class="mg-close" aria-label="그만하기">✕</button></div>${T ? '<button class="pad-btn drone-spray" aria-label="약 뿌리기 (누르고 있기)">💧<small>뿌리기</small></button>' : ''}`;
    document.getElementById('ui').append(wrap);
    const cv = wrap.querySelector('canvas'), c = cv.getContext('2d');
    game.player.frozen = true;
    let keyFly = false; // 키보드로 날던 중
    const keys = new Set(), fx = [], mist = [], tickRef = {};
    let raf = 0, last = performance.now(), spin = 0, emptyT = 0, closed = false, over = false;

    const toField = (e) => {
      const r = cv.getBoundingClientRect(), sx = ((e.clientX - r.left) * (W / r.width) - OX) / TS, sy = ((e.clientY - r.top) * (H / r.height) - OY) / TS;
      return P ? { x: sy, y: sx } : { x: sx, y: sy };
    };
    let mouseSpray = false, btnSpray = false, keySpray = false;
    const spraySync = () => sim.setSpray(mouseSpray || btnSpray || keySpray);
    cv.addEventListener('pointermove', (e) => { const p = toField(e); sim.setTarget(p.x, p.y); });
    cv.addEventListener('pointerdown', (e) => { const p = toField(e); sim.setTarget(p.x, p.y); if (e.pointerType === 'mouse') { mouseSpray = true; spraySync(); } cv.setPointerCapture?.(e.pointerId); });
    const up = (e) => { if (e.pointerType === 'mouse') { mouseSpray = false; spraySync(); } };
    cv.addEventListener('pointerup', up); cv.addEventListener('pointercancel', up);
    const sb = wrap.querySelector('.drone-spray');
    if (sb) {
      const on = (v) => (e) => { e.preventDefault(); btnSpray = v; sb.classList.toggle('on', v); spraySync(); };
      sb.addEventListener('pointerdown', on(true)); sb.addEventListener('pointerup', on(false)); sb.addEventListener('pointercancel', on(false)); sb.addEventListener('pointerleave', on(false));
    }
    const MOVE = { ArrowLeft: [-1, 0], KeyA: [-1, 0], ArrowRight: [1, 0], KeyD: [1, 0], ArrowUp: [0, -1], KeyW: [0, -1], ArrowDown: [0, 1], KeyS: [0, 1] };
    const kd = (e) => { mgHoldKey(e);
      if (MOVE[e.code]) { keys.add(e.code); e.preventDefault(); e.stopPropagation(); }
      else if (e.code === 'Space') { keySpray = true; spraySync(); e.preventDefault(); e.stopPropagation(); }
      else if (e.code === 'Escape') { e.preventDefault(); e.stopPropagation(); finish(); }
    };
    const ku = (e) => { keys.delete(e.code); if (e.code === 'Space') { keySpray = false; spraySync(); } };
    window.addEventListener('keydown', kd, true); window.addEventListener('keyup', ku, true);
    const off = () => { keys.clear(); keySpray = false; spraySync(); }; // 다른 창으로 가면 뗀 것으로
    window.addEventListener('blur', off);
    wrap.querySelector('.mg-close').onclick = () => finish();

    const X = (x, y) => OX + (P ? y : x) * TS, Y = (x, y) => OY + (P ? x : y) * TS; // 밭 좌표 → 화면
    function step(now) {
      const dt = Math.min(0.05, (now - last) / 1000); last = now;
      if (!over) {
        // 키보드: 목표를 드론 앞쪽으로 밀어 줌 (손을 떼면 그 자리에 멈춤)
        if (keys.size) {
          let dx = 0, dy = 0;
          for (const k of keys) { dx += MOVE[k][P ? 1 : 0]; dy += MOVE[k][P ? 0 : 1]; } // 세로 화면: 화면 위·아래 = 밭 x
          const n = Math.hypot(dx, dy) || 1;
          sim.setTarget(sim.drone.x + (dx / n) * 1.2, sim.drone.y + (dy / n) * 1.2);
          keyFly = true;
        } else if (keyFly) { // 손을 뗀 순간: 앞서 밀어 둔 목표를 지금 자리로 당김
          keyFly = false;
          sim.setTarget(sim.drone.x + sim.drone.vx * 0.05, sim.drone.y + sim.drone.vy * 0.05);
        }
        if (sim.tick(dt)) { over = true; game.audio.play('win'); setTimeout(finish, 900); }
        mgTick(game, sim.left, tickRef);
        for (const e of sim.events) {
          if (e.type === 'cure') { burst(X(e.x, e.y), Y(e.x, e.y), '#7fe0c9', 12); text(X(e.x, e.y), Y(e.x, e.y) - 18, `+${e.pts}`, '#1d7f74'); game.audio.play('catch', 1, { freq: 1180, dur: 0.12 }); }
          else if (e.type === 'spread') { burst(X(e.x, e.y), Y(e.x, e.y), '#b5763a', 10); text(X(e.x, e.y), Y(e.x, e.y) - 18, `${e.pts} 번졌어요`, '#b5452f'); game.audio.play('deny', 0.6); }
          else if (e.type === 'waste') text(X(e.x, e.y), Y(e.x, e.y) - 10, '약 낭비', '#a07e5c');
          else if (e.type === 'empty' && emptyT <= 0) { emptyT = 1.5; game.audio.play('deny', 0.5); }
        }
        sim.events.length = 0;
        emptyT -= dt;
      }
      spin += dt * 40;
      if (sim.spray && sim.tank > 0) for (let i = 0; i < 3; i++) mist.push({ x: X(sim.drone.x, sim.drone.y) + (Math.random() - 0.5) * 26, y: Y(sim.drone.x, sim.drone.y) + 6, vy: 40 + Math.random() * 40, life: 0.45 });
      for (const m of mist) { m.y += m.vy * dt; m.life -= dt; }
      for (let i = mist.length - 1; i >= 0; i--) if (mist[i].life <= 0) mist.splice(i, 1);
      for (const f of fx) { f.x += f.vx * dt; f.y += f.vy * dt; f.vy += 200 * dt * (f.txt ? 0 : 1); f.life -= dt; }
      for (let i = fx.length - 1; i >= 0; i--) if (fx[i].life <= 0) fx.splice(i, 1);
      draw();
      if (!closed) raf = requestAnimationFrame(step);
    }
    function burst(x, y, col, n) { for (let i = 0; i < n; i++) { const a = Math.random() * 6.28, s = 50 + Math.random() * 120; fx.push({ x, y, vx: Math.cos(a) * s, vy: Math.sin(a) * s - 60, life: 0.5, col }); } }
    function text(x, y, s, col) { fx.push({ x, y, vx: 0, vy: -40, life: 0.9, txt: s, col }); }

    function draw() {
      // 배경: 논두렁·흙길
      const g = c.createLinearGradient(0, 0, 0, H); g.addColorStop(0, '#cfe9b0'); g.addColorStop(1, '#a9d28a');
      c.fillStyle = g; c.fillRect(0, 0, W, H);
      c.fillStyle = '#c9a46e'; c.fillRect(OX - 8, OY - 8, FW + 16, FH + 16);
      // 칸: 작물 줄 + 해충
      for (let cy = 0; cy < ROWS; cy++) for (let cx = 0; cx < COLS; cx++) {
        const t = sim.tile(cx, cy), x = X(cx, cy), y = Y(cx, cy);
        c.fillStyle = (cx + cy) % 2 ? '#7cc061' : '#86c96a'; c.fillRect(x + 1, y + 1, TS - 2, TS - 2);
        c.strokeStyle = 'rgba(40,90,30,0.35)'; c.lineWidth = 3;
        for (let k = 0; k < 3; k++) { c.beginPath(); c.moveTo(x + 10, y + 14 + k * 18); c.lineTo(x + TS - 10, y + 14 + k * 18); c.stroke(); }
        if (!t.pest) continue;
        const k = t.age / SPREAD_AFTER; // 번지기까지 (0 → 1)
        c.fillStyle = `rgba(150,95,40,${0.25 + k * 0.4})`; c.fillRect(x + 1, y + 1, TS - 2, TS - 2);
        // 번지기까지 남은 시간 고리 (빨개질수록 급함)
        c.strokeStyle = k > 0.66 ? '#e8495a' : k > 0.33 ? '#f28c28' : '#f2c14e'; c.lineWidth = 5;
        c.beginPath(); c.arc(x + TS / 2, y + TS / 2, TS / 2 - 6, -Math.PI / 2, -Math.PI / 2 + (1 - k) * Math.PI * 2); c.stroke();
        c.font = "28px 'Noto Color Emoji', sans-serif"; c.textAlign = 'center'; c.textBaseline = 'middle';
        c.fillText('🐛', x + TS / 2 + Math.sin(spin * 0.1 + cx) * 3, y + TS / 2);
        if (t.cure > 0) { c.strokeStyle = '#1d7f74'; c.lineWidth = 6; c.beginPath(); c.arc(x + TS / 2, y + TS / 2, TS / 2 - 14, -Math.PI / 2, -Math.PI / 2 + (t.cure / CURE_TIME) * Math.PI * 2); c.stroke(); }
      }
      c.textBaseline = 'alphabetic';
      // 충전대
      c.fillStyle = '#5b6b7a'; c.beginPath(); c.arc(X(PAD.x, PAD.y), Y(PAD.x, PAD.y), PAD.r * TS, 0, 7); c.fill();
      c.fillStyle = '#f2c14e'; c.font = "30px 'Unico Coin', Jua, sans-serif"; c.textAlign = 'center'; c.fillText('H', X(PAD.x, PAD.y), Y(PAD.x, PAD.y) + 11);
      c.fillStyle = '#4a3b2a'; c.font = "15px 'Unico Coin', Jua, sans-serif"; c.fillText('충전대', X(PAD.x, PAD.y), Y(PAD.x, PAD.y) + PAD.r * TS + 18);
      // 약 안개
      c.fillStyle = 'rgba(190,240,255,0.55)';
      for (const m of mist) { c.globalAlpha = Math.max(0, m.life * 2); c.beginPath(); c.arc(m.x, m.y, 5, 0, 7); c.fill(); }
      c.globalAlpha = 1;
      // 드론 (위에서 본 모습) + 그림자
      const dx = X(sim.drone.x, sim.drone.y), dy = Y(sim.drone.x, sim.drone.y);
      c.fillStyle = 'rgba(0,0,0,0.18)'; c.beginPath(); c.ellipse(dx + 10, dy + 16, 26, 12, 0, 0, 7); c.fill();
      c.strokeStyle = '#3d4a57'; c.lineWidth = 5;
      for (const [ax, ay] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) {
        c.beginPath(); c.moveTo(dx, dy); c.lineTo(dx + ax * 20, dy + ay * 20); c.stroke();
        c.save(); c.translate(dx + ax * 20, dy + ay * 20); c.rotate(spin * ax);
        c.fillStyle = 'rgba(220,235,245,0.75)'; c.fillRect(-13, -2, 26, 4); c.restore();
      }
      c.fillStyle = sim.spray && sim.tank > 0 ? '#30b6aa' : '#f2f5f7'; c.strokeStyle = '#3d4a57'; c.lineWidth = 3;
      c.beginPath(); c.arc(dx, dy, 12, 0, 7); c.fill(); c.stroke();
      // 효과 글자·조각
      for (const f of fx) {
        c.globalAlpha = Math.max(0, Math.min(1, f.life * 2));
        if (f.txt) { c.fillStyle = f.col; c.font = "20px 'Unico Coin', Jua, sans-serif"; c.textAlign = 'center'; c.fillText(f.txt, f.x, f.y); }
        else { c.fillStyle = f.col; c.beginPath(); c.arc(f.x, f.y, 4, 0, 7); c.fill(); }
      }
      c.globalAlpha = 1;
      // 위 HUD: 점수 · 남은 시간 · 약통
      // 칸: [점수] [남은 시간] [약통] — 가로 판은 넓게, 세로 판은 좁게
      const [b1, b2, b3] = P ? [[10, 140], [156, 170], [332, 128]] : [[14, 200], [226, 220], [458, 190]], HY = P ? 12 : 14, fs = P ? 20 : 22;
      const box = ([x, w]) => { c.fillStyle = 'rgba(255,250,240,0.94)'; c.beginPath(); c.roundRect(x, HY, w, 46, 14); c.fill(); };
      box(b1); c.fillStyle = '#6b4a2e'; c.font = `${fs}px 'Unico Coin', Jua, sans-serif`; c.textAlign = 'left'; c.fillText(`🚁 ${sim.score}점`, b1[0] + 12, HY + 31);
      const left = sim.left, tw = b2[1] - 80;
      box(b2); c.fillStyle = '#e8d6b8'; c.fillRect(b2[0] + 12, HY + 18, tw, 12); c.fillStyle = left < 10 ? '#e8495a' : '#30b6aa'; c.fillRect(b2[0] + 12, HY + 18, tw * left / DRONE_TIME, 12);
      c.fillStyle = '#6b4a2e'; c.textAlign = 'right'; c.fillText(`${Math.ceil(left)}초`, b2[0] + b2[1] - 10, HY + 31);
      const low = sim.tank < 20, kw = b3[1] - (P ? 58 : 90);
      box(b3); c.fillStyle = '#e8d6b8'; c.fillRect(b3[0] + 12, HY + 18, kw, 12); c.fillStyle = low ? '#e8495a' : '#4a90d9'; c.fillRect(b3[0] + 12, HY + 18, kw * sim.tank / TANK, 12);
      c.fillStyle = low ? '#b5452f' : '#6b4a2e'; c.textAlign = 'left'; c.font = `${P ? 16 : 17}px 'Unico Coin', Jua, sans-serif`;
      c.fillText(low ? (P ? '충전!' : '충전대로!') : (P ? '💧' : '💧 약통'), b3[0] + kw + 18, HY + 29);
      // 아래 안내
      c.fillStyle = 'rgba(60,40,20,0.75)'; c.font = "15px 'Unico Coin', Jua, sans-serif"; c.textAlign = 'center';
      c.fillText(P ? '밭을 끌어 이동 · 💧 누르는 동안 뿌리기' : T ? '밭을 끌어 이동 · 아래 💧 꾹 눌러 뿌리기 · 빈 약통은 H 에서 충전'
        : '마우스로 이동·꾹 눌러 뿌리기 · 방향키+스페이스 · 빈 약통은 H 에서 충전', W / 2, H - 14);
    }

    function finish() {
      if (closed) return; closed = true;
      cancelAnimationFrame(raf);
      window.removeEventListener('keydown', kd, true); window.removeEventListener('keyup', ku, true); window.removeEventListener('blur', off);
      wrap.remove();
      game.player.frozen = false;
      resolve({ over, ...sim.result() });
    }
    raf = requestAnimationFrame(step);
  });
}
