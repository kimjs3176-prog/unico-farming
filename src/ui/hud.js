// 위쪽 HUD: 플레이어 배지(얼굴·경험치 고리·레벨)·코인 지갑, 미니맵 위 달력(계절·시각·날씨), 오른쪽 버튼, FPS 칩, 이벤트 배너, 날씨 창
// 보상 날리기(가방·지갑), 레벨업 축하(리본 → 해금 카드)
import { h, esc, LEVEL_PREV } from './dom.js';
import { QUESTS } from '../game/sim/quests.js';
import { PRESET_INFO } from '../game/quality.js';
import { portraitSVG } from './portrait2d.js';
import { showRibbon, showUnlockCard } from './levelup.js';
import { reward } from '../game/reward.js';
import { unreadCount } from './letters.js';
import { ico, injectSprite, SEASON_ICO, weatherIco, emojiHtml } from './icons.js';

/** '+N XP' 작은 표시: 이 간격(ms)에 한 번만 (모아서), 낮은 품질은 더 드물게 */
export const XP_FLOAT_MS = 1500, XP_FLOAT_MS_LOW = 3000;

/** 레벨업: 리본 뒤 만세까지(ms), 만세 뒤 해금 카드까지(ms) — 합이 리본 시간(RIBBON_MS 1.8초)보다 길어 카드가 리본과 겹치지 않음 */
export const LV_CHEER_AT = 500, LV_CARD_AFTER = 1400;
/** 끊긴 뒤 이만큼 다시 붙지 못하면 알림 */
export const NET_LOST_MS = 2500;
/** 코인 날리기: 한 번에 날리는 개수(높음/낮음 품질), 동시에 떠 있는 코인 상한, 하나씩 떠나는 간격(ms), 날아가는 시간(ms), 안전하게 다 풀어 주는 시간(ms) */
export const COIN_MAX = 8, COIN_MAX_LOW = 4, COIN_LIVE_CAP = 16, COIN_STAGGER = 45, COIN_FLIGHT = 600, COIN_SAFETY = 1300;
/** 날릴 코인 개수: 15코인마다 하나, 1개 ~ 상한 */
export const coinCount = (amount, low) => Math.max(1, Math.min(low ? COIN_MAX_LOW : COIN_MAX, Math.ceil(amount / 15)));
/** amount 를 n 개로 나눔 (합이 정확히 amount, 앞쪽이 1 많음) */
export function splitCoins(amount, n) {
  const base = Math.floor(amount / n), extra = amount - base * n;
  return Array.from({ length: n }, (_, i) => base + (i < extra ? 1 : 0));
}
/**
 * 코인 하나가 날아가는 길: (0,0) → (dx,dy) 2차 곡선 (조절점은 출발점 위로 띄워 포물선), 크기 0.6 → 1.15 → 0.8
 * @param side 옆으로 휘는 정도(px, 코인마다 좌우 번갈아) · @param n 구간 수
 * @returns Web Animations 키프레임 [{ transform, offset }]
 */
export function coinArc(dx, dy, side = 0, n = 9) {
  const cx = dx * 0.25 + side, cy = Math.min(0, dy) - 70 - Math.abs(dx) * 0.08;
  const out = [];
  for (let i = 0; i <= n; i++) {
    const t = i / n, u = 1 - t;
    const x = 2 * u * t * cx + t * t * dx, y = 2 * u * t * cy + t * t * dy;
    const sc = t < 0.3 ? 0.6 + (t / 0.3) * 0.55 : 1.15 - ((t - 0.3) / 0.7) * 0.35;
    out.push({ transform: `translate(${x.toFixed(1)}px, ${y.toFixed(1)}px) scale(${sc.toFixed(3)})`, offset: t });
  }
  return out;
}

/** 경험치 고리 % (이번 레벨 시작점부터) */
export function xpPct(q) {
  if (q.maxed) return 100; // 최고 레벨: 고리를 가득
  const prev = q.level > 1 ? (q.nextXp === q.xp ? q.xp : LEVEL_PREV(q)) : 0;
  return Math.max(0, Math.min(100, Math.round(((q.xp - prev) / Math.max(1, q.nextXp - prev)) * 100)));
}
/** 배지 경험치 글: 최고 레벨이면 'MAX' */
export const xpText = (q) => (q.maxed ? `MAX · ${q.xp.toLocaleString()} XP` : `${q.xp}/${q.nextXp} XP`);
/** 받지 않은 완료 퀘스트 수 */
export function claimableCount(q) {
  let n = 0;
  for (const x of QUESTS) if (!q.claimed[x.id] && q.isComplete(x)) n++;
  return n;
}
/** 달력 첫 줄: '🌸 봄 1일' (주 안 날짜 '1/7' 은 넓은 화면만, 따로) */
/** 날씨 창의 체험용 날씨 단추 (종류, 이름). 그림은 weatherIco 가 고름 */
export const WX_PRESETS = [['clear', '맑음'], ['cloudy', '흐림'], ['rain', '비'], ['storm', '뇌우'], ['snow', '눈'], ['fog', '안개']];
export const seasonLine = (icon, name, dayIn) => `${icon} ${name} ${dayIn}일`;

/** 위쪽 HUD 메서드 (UI.prototype 에 합쳐짐) */
export const HudUI = {
  /** 자체 아이콘 HTML (다른 화면 코드도 this.ico?.('lock') 처럼 씀) */
  ico,
  /** 오래된 기기에 없는 새 이모지를 자체 아이콘·옛 이모지로 바꾼 HTML */
  emojiHtml,
  /** 위쪽 HUD 만들기 (FPS 칩 → 위쪽 막대 → 오른쪽 버튼 → 부스트·이벤트 배너 순서로 붙임) */
  buildHud() {
    const root = this.root;
    injectSprite(); // 아이콘 그림 묶음 (한 번만)
    this.top = h('div', 'hud-top');
    // 플레이어 배지: 얼굴 + 경험치 고리(--xp) + 'Lv N' 이름표. 누르면 경험치 숫자
    this.badge = h('button', 'p-badge', '<span class="pb-ring"><span class="pb-face"></span></span><span class="pb-lv">Lv <b class="lv">1</b></span><span class="pb-xp"></span>');
    this.badge.setAttribute('aria-label', '레벨');
    this.badge.onclick = () => this.peekXp();
    this.levelChip = this.badge;
    // 코인 지갑: 날아온 코인이 닿는 곳 (this.coinTarget)
    this.purse = h('div', 'purse', `<i class="coin-ico">${ico('coin')}</i><b class="money">0</b>`);
    this.purse.title = '코인';
    this.moneyChip = this.purse;
    this.coinTarget = this.purse;
    // 달력: 미니맵 위에 붙은 나무 판 (계절·날짜 / 시각·날씨·기온). 누르면 날씨 창
    this.calendar = h('button', 'calendar', `<span class="cal-l1"><span class="cal-s"><span class="cal-si">${ico('spring')}</span><span class="cal-st">봄 1일</span></span><small class="cal-w">1/7</small></span><span class="cal-l2"><b class="cal-t">08:00</b><span class="cal-wx">${ico('suncloud')}</span><span class="cal-temp"></span></span>`);
    this.calendar.title = '날씨 자세히 보기 · 계절은 7일마다 바뀌어요 (제철 작물은 빨리 자라고 비싸게 팔려요)';
    this.calendar.onclick = () => this.openWeather();
    this.weatherChip = this.calendar;
    // 오른쪽 버튼: 가방 · 퀘스트(받을 보상 수) · 설정 · 도움말 (폰은 가방·설정만). 단축키는 올리거나 키보드로 고를 때만
    const right = (this.hudRight = h('div', 'hud-right'));
    this.btnBag = h('button', 'ghost hud-btn bag-btn', `${ico('bag')}<kbd class="kc">I</kbd>`);
    this.btnBag.setAttribute('aria-label', '가방 (I)');
    this.btnQuest = h('button', 'ghost hud-btn quest-btn', `${ico('quest')}<b class="qbadge"></b><kbd class="kc">Q</kbd>`);
    this.btnQuest.setAttribute('aria-label', '퀘스트 (Q)');
    this.btnSettings = h('button', 'ghost hud-btn set-btn', ico('gear'));
    this.btnSettings.setAttribute('aria-label', '환경설정');
    this.btnSettings.title = '환경설정 (그래픽 품질·소리·글자 크기)';
    this.btnHelp = h('button', 'ghost hud-btn help-btn', '<b class="help-q" aria-hidden="true">?</b>'); // 이모지 ❔ 는 크림 단추 위에서 거의 안 보였음
    this.btnHelp.setAttribute('aria-label', '도움말');
    this.btnHelp.title = '도움말';
    this.btnSettings.onclick = () => this.openSettings();
    this.btnBag.onclick = () => this.openInventory();
    this.btnQuest.onclick = () => this.openQuests();
    this.btnHelp.onclick = () => this.openHelp();
    right.append(this.btnBag, this.btnQuest, this.btnSettings, this.btnHelp);
    this.fpsChip = h('div', 'fps-chip', '');
    root.append(this.fpsChip);
    this.top.append(this.badge, this.purse, this.calendar);
    root.append(this.top, right);
    // 성장 부스트: 미니맵 아래 가장자리에 걸친 작은 알약
    this.boostChip = h('div', 'boost-chip', `${ico('sprout')} <span class="v"></span>`);
    this.boostChip.title = '성장 부스트';
    this.boostChip.style.display = 'none';
    root.append(this.boostChip);
    this.banner = h('div', 'event-banner', '');
    this.banner.style.display = 'none';
    root.append(this.banner);
  },

  /** 계절 줄 (season_view 가 날이 바뀔 때 부름) */
  setSeason(icon, name, dayIn) {
    const s = this.calendar?.querySelector('.cal-s'), w = this.calendar?.querySelector('.cal-w');
    const si = this.calendar?.querySelector('.cal-si'), st = this.calendar?.querySelector('.cal-st');
    // 계절 그림은 자체 아이콘, 글은 '봄 1일' (모르는 이모지면 그대로 글로)
    if (si && st && SEASON_ICO[icon]) { si.innerHTML = ico(SEASON_ICO[icon]); st.textContent = `${name} ${dayIn}일`; }
    else if (s) s.textContent = seasonLine(icon, name, dayIn);
    if (w) w.textContent = `${dayIn}/7`;
  },

  // 달력에는 날씨 그림·기온만 (지명·기본 위치 여부는 날씨 창에서)
  setWeather(w, svc) {
    this.weatherInfo = { w, svc };
    const c = this.calendar;
    this._drawWxIco();
    c.querySelector('.cal-temp').textContent = w.temperature != null ? `${Math.round(w.temperature)}°` : '';
    c.setAttribute('aria-label', `날씨 ${w.label}${w.temperature != null ? ` ${Math.round(w.temperature)}도` : ''}`);
    if (this.panel?.dataset.kind === 'weather') this.openWeather();
  },

  /** 달력의 날씨 그림: 옆에 적힌 게임 시계에 맞춰 밤이면 달 (바뀔 때만 그림) */
  _drawWxIco() {
    const wi = weatherIco(this.weatherInfo?.w, this.gameNight());
    if (wi !== this._wxIco) { this._wxIco = wi; this.calendar.querySelector('.cal-wx').innerHTML = ico(wi); }
  },

  gameNight() { return (this.game?.world?.nightK || 0) > 0.5; },

  openWeather() {
    const info = this.weatherInfo;
    const p = this.openPanel(`${ico('suncloud')} 우리 동네 날씨`);
    p.dataset.kind = 'weather';
    if (!info) { p.append(h('div', 'row', '날씨를 불러오는 중이에요…')); return; }
    const { w, svc } = info;
    const src = { live: '실시간 (Open-Meteo)', manual: '수동 설정', offline: '연결 실패 · 맑음으로 표시', default: '기본값' }[svc.source] || svc.source;
    const rows = [
      `${ico(weatherIco(w, this.gameNight()))} <b>${w.label}</b>${w.temperature != null ? ` · ${Math.round(w.temperature)}°C` : ''}`,
      `${ico('pin-view')} ${esc(svc.loc?.name || '-')}${svc.usingDefault ? ' (기본 위치)' : ''}  <small>${svc.usingDefault ? "아래 '내 위치 날씨'를 누르면 지금 있는 동네 날씨로 바뀌어요 (위치는 약 1km 단위로만 써요)" : '(위치 권한을 거부하면 기본 위치를 사용해요)'}</small>`,
      `${ico('wind')} 바람 ${Math.round(w.windKmh || 0)} km/h · ${ico('cloud')} 구름 ${Math.round(w.cloud * 100)}%`,
      `${ico('auto')} 출처: ${src} · 15분마다 갱신`,
      `${ico('sprout')} 게임 효과: ${w.autoWater ? '비가 와서 밭에 자동으로 물이 뿌려져요' : w.kind === 'snow' ? '눈 때문에 작물 성장이 40% 느려져요' : w.kind === 'fog' ? '안개로 시야가 짧아져요' : '맑은 날엔 직접 물을 줘야 해요'}`,
    ];
    p.append(h('div', 'rows wx-rows', rows.map((t) => `<div class="row">${t}</div>`).join('')));
    p.append(h('h3', '', '날씨 바꿔 보기 (체험용)'));
    const grid = h('div', 'room-list wx-grid');
    const live = h('button', svc.source === 'live' && !svc.usingDefault ? 'cur' : '', svc.usingDefault ? `${ico('pin-view')} 내 위치 날씨<small>위치 권한을 물어요</small>` : `${ico('pin-view')} 실시간 날씨<small>현재 위치 기준</small>`);
    live.onclick = async () => {
      this.toast('📡 현재 위치 날씨를 불러와요');
      if (!(await svc.useLive())) this.toast('📍 위치를 못 받아 기본 위치 날씨를 보여 줘요');
    };
    grid.append(live);
    for (const [k, label] of WX_PRESETS) {
      const b = h('button', svc.source === 'manual' && w.kind === k ? 'cur' : '', `${ico(weatherIco({ kind: k }))} ${label}`);
      b.onclick = () => svc.setPreset(k);
      grid.append(b);
    }
    p.append(grid);
  },

  /** 월드 위치를 화면 좌표로 (카메라 뒤면 null) */
  _screenOf(worldPos) {
    const v = worldPos.clone().project(this.game.camera);
    if (v.z > 1) return null;
    return { x: (v.x + 1) / 2 * innerWidth, y: (1 - v.y) / 2 * innerHeight };
  },

  /** 월드 위치에서 가방 버튼으로 아이콘이 날아감 (가방에 실제로 들어온 물건만) */
  flyToBag(text, worldPos, o) {
    const g = this.game;
    const s = this._screenOf(worldPos);
    if (!s) return;
    const bag = this.btnBag.getBoundingClientRect();
    // 아이템 아이콘 판(item_icons)이 있으면 그 그림, 아니면 이모지 (오래된 기기에 없는 새 이모지는 바꿔서)
    const el = h('div', 'fly', (o?.id && this.itemIcon?.(o.id, { size: 30 })) || emojiHtml(esc(text)));
    el.style.left = `${s.x - 15}px`; el.style.top = `${s.y - 15}px`;
    document.body.append(el);
    requestAnimationFrame(() => requestAnimationFrame(() => {
      el.style.transform = `translate(${bag.left + bag.width / 2 - s.x}px, ${bag.top + bag.height / 2 - s.y}px) scale(0.5)`;
      el.style.opacity = '0.2';
    }));
    setTimeout(() => { el.remove(); this.btnBag.classList.add('bump'); setTimeout(() => this.btnBag.classList.remove('bump'), 400); g.audio.play('pop'); }, 760);
  },

  /** 코인이 닿을 곳: 장터가 열려 있으면 장터 위쪽 코인, 아니면 HUD 지갑 */
  _coinEl() {
    const mk = this.panel?.classList.contains('market') ? this.panel.querySelector('.mk-coin .money') : null;
    return mk || this.coinTarget?.querySelector('.money') || this.coinTarget;
  },

  /**
   * 코인 날리기: from(월드 Vector3 또는 화면 사각형)에서 지갑으로 🪙 여러 개가 45ms 간격으로 날아감.
   * 닿을 때마다 숫자가 그만큼 올라가고 소리가 반음씩 높아짐 (그동안 HUD 는 아직 안 닿은 몫을 빼고 보여 줌)
   * 화면 밖·숨은 탭·닫힌 창이어도 1.3초 뒤에는 남은 몫을 다 풀어 줌
   * onDone: 마지막 코인이 닿은 뒤 (장터 알림을 그때 띄움)
   */
  flyToCoin(amount, from, onDone) {
    const g = this.game;
    amount = Math.round(amount);
    if (!(amount > 0)) return;
    const low = g.quality?.level === 'low';
    const n = coinCount(amount, low), parts = splitCoins(amount, n);
    let sx = innerWidth / 2, sy = innerHeight / 2;
    if (from?.isVector3) { const s = this._screenOf(from); if (s) { sx = s.x; sy = s.y; } } else if (from && 'left' in from) { sx = from.left + from.width / 2; sy = from.top + from.height / 2; }
    this.coinHold = (this.coinHold || 0) + amount;
    const batch = { left: amount, done: false };
    const finish = () => {
      if (batch.done) return;
      batch.done = true;
      if (batch.left > 0) { this.coinHold = Math.max(0, this.coinHold - batch.left); batch.left = 0; this._paintCoin(); }
      this._coinPlus(amount);
      onDone?.();
    };
    const tgt = this._coinEl()?.getBoundingClientRect();
    parts.forEach((part, k) => {
      setTimeout(() => {
        if (batch.done) return;
        let el = null;
        if (tgt && (this._liveCoins || 0) < COIN_LIVE_CAP && !document.hidden) {
          this._liveCoins = (this._liveCoins || 0) + 1;
          el = h('div', 'fly coin', `<i>${ico('coin')}</i>`);
          if (low) el.style.filter = 'none';
          const jx = (Math.random() - 0.5) * 26, jy = (Math.random() - 0.5) * 18; // 한 점에서 나오지 않게 살짝 흩뿌림
          el.style.left = `${sx + jx - 15}px`; el.style.top = `${sy + jy - 15}px`;
          document.body.append(el);
          const path = coinArc(tgt.left + tgt.width / 2 - sx - jx, tgt.top + tgt.height / 2 - sy - jy, (k % 2 ? 1 : -1) * (20 + Math.random() * 30), low ? 5 : 9);
          if (el.animate) el.animate(path, { duration: COIN_FLIGHT, easing: 'cubic-bezier(.4,0,.7,1)', fill: 'forwards' });
          else requestAnimationFrame(() => requestAnimationFrame(() => { el.style.transform = path[path.length - 1].transform; }));
        }
        setTimeout(() => {
          if (el) { el.remove(); this._liveCoins--; }
          if (batch.done) return;
          batch.left -= part;
          this.coinHold = Math.max(0, this.coinHold - part);
          this._paintCoin(true);
          if (k >= n - 5) g.audio.play('coin', 0.6, { freq: 1976 * 2 ** ((k - Math.max(0, n - 5)) / 12) }); // 마지막 5개만 짤랑 (한꺼번에 쌓이지 않게)
          if (k === n - 1) finish();
        }, COIN_FLIGHT);
      }, k * COIN_STAGGER);
    });
    setTimeout(finish, COIN_SAFETY);
  },

  /** 코인이 닿음: 장터 위쪽 숫자는 바로, HUD 지갑은 굴러가는 숫자가 따라옴 */
  _paintCoin(bump = false) {
    const el = this._coinEl();
    if (!el) return;
    if (el.closest?.('.mk-coin')) el.textContent = Math.max(0, this.game.economy.money - (this.coinHold || 0)).toLocaleString();
    if (bump) {
      el.classList.remove('bump'); void el.offsetWidth; el.classList.add('bump');
      // HUD 지갑 자체도 톡 (장터 위쪽 숫자는 숫자만)
      const pu = el.closest?.('.purse');
      if (pu) { pu.classList.remove('bump'); void pu.offsetWidth; pu.classList.add('bump'); clearTimeout(this._purseT); this._purseT = setTimeout(() => pu.classList.remove('bump'), 300); }
    }
  },

  /** '+N' 이 지갑 옆에 잠깐 떠오름 */
  _coinPlus(amount) {
    const el = this._coinEl();
    if (!el?.getBoundingClientRect) return;
    const r = el.getBoundingClientRect();
    if (!r.width) return;
    const f = h('div', 'coin-plus', `+${amount.toLocaleString()}`);
    f.style.left = `${r.right + 4}px`; f.style.top = `${r.top + r.height / 2 - 11}px`;
    document.body.append(f);
    setTimeout(() => f.remove(), 900);
  },

  /** 배지를 누르면 경험치 숫자를 잠깐 */
  peekXp() {
    this.badge.classList.add('show-xp');
    clearTimeout(this._xpPeek);
    this._xpPeek = setTimeout(() => this.badge.classList.remove('show-xp'), 2400);
  },

  /** 받을 수 있는 퀘스트·계절 도전 보상이나 안 읽은 편지가 있나 (☰ 메뉴의 빨간 점에 씀) */
  hasClaimable() {
    const g = this.game;
    return claimableCount(g.quests) > 0 || (g.weekly?.claimable || 0) > 0 || unreadCount(g.flags) > 0;
  },

  /** '+N XP' 작은 표시 (배지 옆): 짧은 사이에 여러 번 오면 모아서 한 번 */
  xpFloat(n) {
    if (!(n > 0) || !this.badge || typeof document === 'undefined') return;
    this._xpAcc = (this._xpAcc || 0) + n;
    if (this._xpFloatT) return;
    const low = this.game.quality?.level === 'low';
    const wait = Math.max(0, (this._xpFloatAt || 0) + (low ? XP_FLOAT_MS_LOW : XP_FLOAT_MS) - Date.now());
    this._xpFloatT = setTimeout(() => {
      this._xpFloatT = 0;
      this._xpFloatAt = Date.now();
      const v = this._xpAcc;
      this._xpAcc = 0;
      const r = this.badge.querySelector('.pb-ring')?.getBoundingClientRect();
      if (!r || !r.width) return;
      const f = h('div', 'coin-plus xp-plus', `+${v} XP`);
      f.style.left = `${r.right + 4}px`; f.style.top = `${r.bottom - 12}px`;
      document.body.append(f);
      setTimeout(() => f.remove(), 900);
    }, wait);
  },

  /**
   * 플레이어 레벨업 축하 (updateHud 가 레벨이 오른 것을 보고 부름 → 퀘스트·체험관 투어·그 밖의 모든 경험치)
   * 차례: 'Lv.N!' 리본(창 위에서도, 컷신 중이면 끝난 뒤) + 소리 + 배지 금빛 → 창·대화·컷신이 없으면 만세 + 금빛 반짝임
   *   → 리본이 사라진 뒤 해금 카드 (만세를 먼저 보여 주고, 'Lv' 머리글이 두 번 겹치지 않게)
   */
  celebrateLevel(before, after) {
    const g = this.game, p = this._lvPending, cine = !!g.cinema?.locked;
    if (!cine) this._levelRibbon(after);
    this._lvPending = { before: p ? Math.min(p.before, before) : before, after, at: performance.now() + LV_CHEER_AT, ribbon: cine, cheered: false };
  },

  /** 'Lv.N!' 리본 + 팡파르 + 배지 금빛 */
  _levelRibbon(lv) {
    const g = this.game;
    showRibbon(this.root, { title: `Lv.${lv}!`, sub: '레벨이 올랐어요' });
    g.audio?.play('levelup');
    g.audio?.duck?.(0.6, 1.5);
    this.badge.classList.remove('glow'); void this.badge.offsetWidth; this.badge.classList.add('glow');
    clearTimeout(this._glowT);
    this._glowT = setTimeout(() => this.badge.classList.remove('glow'), 700);
  },

  /** 미뤄 둔 레벨업 차례: 창·대화·컷신·미니게임이 없을 때 (리본 → 만세 → 카드) */
  _flushLevel() {
    const p = this._lvPending, g = this.game, now = performance.now();
    if (!p || now < p.at || this.panel || g.dialogue?.active || g.cinema?.locked || this.root.querySelector('.mg-wrap')) return;
    if (p.ribbon) { p.ribbon = false; this._levelRibbon(p.after); p.at = now + LV_CHEER_AT; return; }
    if (!p.cheered) { p.cheered = true; reward(g, 3, { sound: null }); p.at = now + LV_CARD_AFTER; return; }
    this._lvPending = null;
    this.root.querySelector('.lvl-ribbon:not(.skill)')?.remove(); // 카드가 머리글을 이어받음
    showUnlockCard(this, p.before, p.after, { auto: !!g.autoplay?.on });
  },

  /** 밭·목장·논 숙련도 레벨업: 작은 청록 리본에 새 가공품을 함께 (카드 없음) */
  skillLevelUp(title, recipes = [], note = '솜씨가 늘었어요') {
    const g = this.game;
    showRibbon(this.root, { title, sub: recipes.length ? `새 가공: ${recipes.join(' · ')}` : note, skill: true });
    g.audio?.play('win');
  },

  /** 위쪽 막대(HUD)·달력·미니맵이 끝나는 높이를 CSS 변수로: 글자 크기를 키워도 미니맵·목표·알림이 그 아래로 */
  syncHudBottom() {
    const z = +getComputedStyle(this.top).zoom || 1;
    const set = (key, name, v) => { if (v !== this[key] && v > 0) { this[key] = v; this.root.style.setProperty(name, `${v}px`); } };
    set('_hudB', '--hud-b', Math.round(this.top.getBoundingClientRect().bottom / z));
    set('_calB', '--cal-b', Math.round(this.calendar.getBoundingClientRect().bottom / z));
    const map = (this._mapEl ||= this.root.querySelector('.minimap'));
    if (map) set('_mapB', '--map-b', Math.round(map.getBoundingClientRect().bottom / z));
  },

  updateHud() {
    const now = performance.now();
    if (!(now - (this._hudSync || 0) < 500)) { this._hudSync = now; this.syncHudBottom(); }
    const g = this.game;
    // 처음 한 번: 효과 연결 (가방·지갑으로 날리기, 보상 등급) · 배지 얼굴
    if (!this._wired && g.fx) {
      this._wired = true;
      g.fx.onPop = (t, p, o) => this.flyToBag(t, p, o);
      g.fx.onCoin = (n, p) => this.flyToCoin(n, p);
      g.reward ||= (tier, o) => reward(g, tier, o);
    }
    // 배지 얼굴: 캐릭터나 색(palette)이 바뀌면 다시 그림 (매 프레임은 비교만)
    const pu = g.player?.unico;
    if (pu && (this._faceU !== pu || this._facePal !== pu.palette)) {
      this._faceU = pu; this._facePal = pu.palette;
      const box = this.badge.querySelector('.pb-face');
      try { box.replaceChildren(portraitSVG(pu, { accent: '#30b6aa' })); } catch { /* 얼굴 없이 고리만 */ }
    }
    // 한 번만 뜨는 팁: 0.25초마다 (탭이 숨었다 돌아온 긴 틈은 한 프레임 0.1초로 셈)
    const fdt = Math.min(100, now - (this._hudLast || now));
    this._hudLast = now;
    if ((this._tipAcc = (this._tipAcc || 0) + fdt) >= 250) { this.updateTip?.(this._tipAcc); this._tipAcc = 0; }
    // 접속 표시: 채팅이 처음 넣어 둔 접속 글을 한 번 지움 (서버가 없으면 setOnline 이 불리지 않음)
    if (!this._onlineInit && this.online) { this._onlineInit = true; if (!this._onlineSet) this.setOnline(0, ''); }
    // 코인: 숫자가 굴러가며 바뀜 (날아오는 중인 몫은 닿을 때까지 빼고)
    const target = g.economy.money - (this.coinHold || 0), el0 = this.purse.querySelector('.money');
    if (this.shownMoney === undefined) this.shownMoney = target;
    if (this.shownMoney !== target) {
      const diff = target - this.shownMoney;
      this.shownMoney += Math.sign(diff) * Math.max(1, Math.ceil(Math.abs(diff) * 0.18));
      if (Math.abs(target - this.shownMoney) < 1) this.shownMoney = target;
      // 날아오지 않고 바로 들어온 코인(퀘스트 보상 등)은 예전처럼 숫자가 톡
      if (diff > 0 && !this.coinHold && !el0.classList.contains('bump')) { el0.classList.add('bump'); setTimeout(() => el0.classList.remove('bump'), 400); }
    }
    // 값이 바뀔 때만 DOM 에 씀 (매 프레임 쓰면 스타일 재계산·레이아웃이 계속 일어남)
    const el = (this._el ||= {
      money: this.purse.querySelector('.money'), time: this.calendar.querySelector('.cal-t'), lv: this.badge.querySelector('.lv'),
      xp: this.badge.querySelector('.pb-xp'), boost: this.boostChip.querySelector('.v'), qb: this.btnQuest.querySelector('.qbadge'),
    });
    const put = (key, node, prop, v) => {
      if (this._hv?.[key] === v) return;
      (this._hv ||= {})[key] = v;
      if (prop === 'text') node.textContent = v; else if (prop === 'html') node.innerHTML = v; else if (prop === 'title') node.title = v;
      else if (prop.startsWith('--')) node.style.setProperty(prop, v); else node.style[prop] = v;
    };
    const mv = Math.round(this.shownMoney);
    if (mv !== this._mv) { this._mv = mv; put('money', el.money, 'text', mv.toLocaleString()); }
    // 시계: 시각만 (며칠째인지는 달력 풍선 도움말)
    const ct = g.world.clockText(), sp = ct.lastIndexOf(' ');
    put('time', el.time, 'text', ct.slice(sp + 1));
    this._drawWxIco();
    put('day', this.calendar, 'title', `${sp > 0 ? ct.slice(0, sp) + ' · ' : ''}날씨 자세히 보기 · 계절은 7일마다 바뀌어요`);
    const q = g.quests;
    if (!q.maxed) put('lv', el.lv, 'text', String(q.level));
    // 최고 레벨: 금빛 고리 + 'Lv 10' 대신 '★MAX' 알약
    const mx = !!q.maxed;
    if (mx !== this._maxed) {
      this._maxed = mx;
      this.badge.classList.toggle('maxed', mx);
      const pill = this.badge.querySelector('.pb-lv');
      if (pill) { pill.innerHTML = mx ? `${ico('crown')}<b class="lv">MAX</b>` : `Lv <b class="lv">${q.level}</b>`; el.lv = pill.querySelector('.lv'); if (this._hv) delete this._hv.lv; }
      this.badge.setAttribute('aria-label', mx ? '최고 레벨' : '레벨');
    }
    const pct0 = xpPct(q), pct = pct0 > 0 ? Math.max(3, pct0) : 0; // 조금이라도 있으면 고리에 보이게 3% 부터
    const hadXp = this._hv?.xpv;
    put('xpv', this.badge, '--xp', String(pct));
    if (hadXp !== undefined && hadXp !== String(pct)) this.pulseXp();
    put('xp', el.xp, 'text', xpText(q));
    put('lvTitle', this.badge, 'title', (q.maxed ? `최고 레벨 ${q.level} · 경험치 ${q.xp}` : `레벨 ${q.level} · 경험치 ${q.xp}/${q.nextXp}`) + (this.game.player?.title ? ` · 🏅 ${this.game.player.title}` : ''));
    // 레벨이 오르면 축하 (불러온 기록·되돌리기처럼 한꺼번에 크게 바뀌면 조용히 맞춤)
    const lv = q.level;
    if (this._lvSeen === undefined || lv < this._lvSeen || lv - this._lvSeen > 3) this._lvSeen = lv;
    else if (lv > this._lvSeen) { const b = this._lvSeen; this._lvSeen = lv; this.celebrateLevel(b, lv); }
    if (this._lvPending) this._flushLevel();
    const bl = g.smartfarm.boostLeft;
    put('boostShow', this.boostChip, 'display', bl > 0 ? '' : 'none');
    if (bl > 0) put('boost', el.boost, 'text', `×${g.farm.sim.boost} ${Math.ceil(bl)}초`);
    const ev = g.economy.event, fest = g.economy.festival;
    put('banShow', this.banner, 'display', ev || fest ? '' : 'none');
    if (ev || fest) put('ban', this.banner, 'text', [fest?.name, ev && '📈 ' + ev.name].filter(Boolean).join('  ·  '));
    if (this._fest !== !!fest) { this._fest = !!fest; this.banner.classList.toggle('fest', !!fest); }
    // 받지 않은 완료 퀘스트 수: 매 프레임이라 목록을 복사·정렬하지 않고 세기만, 글자는 수가 바뀔 때만
    const n = claimableCount(q) + (g.weekly?.claimable || 0);
    const mail = unreadCount(g.flags);
    if (n !== this._qn || mail !== this._qmail) {
      this._qn = n; this._qmail = mail;
      if (n || !mail) el.qb.textContent = n ? String(n) : '';
      else el.qb.innerHTML = ico('mail');
      this.btnQuest.classList.toggle('has', n > 0);
      this.btnQuest.classList.toggle('mail', !n && mail > 0);
      this.btnQuest.setAttribute('aria-label', `퀘스트 (Q)${n ? ` · 받을 보상 ${n}개` : ''}${mail ? ` · 새 편지 ${mail}통` : ''}`);
    }
  },

  /** 경험치가 바뀌면 배지 고리를 살짝 톡 */
  pulseXp() {
    const ring = this.badge.querySelector('.pb-ring');
    if (!ring) return;
    ring.classList.remove('pulse');
    void ring.offsetWidth; // 처음부터 다시
    ring.classList.add('pulse');
    clearTimeout(this._xpPulse);
    this._xpPulse = setTimeout(() => ring.classList.remove('pulse'), 500);
  },

  /** 함께 있는 사람 수: 나 말고 누가 있을 때만 작은 '👥 N' (혼자·서버 없음이면 숨김)
   *  붙어 있다가 끊겨 2.5초 안에 다시 붙지 못하면 알림 한 번, 그 뒤 다시 붙으면 알림 한 번 (방 이동처럼 바로 다시 붙으면 조용히) */
  setOnline(count, room) {
    const prev = this._onlineN;
    this._onlineN = count;
    if (prev > 0 && count === 0 && !this._netDrop) {
      this._netDrop = setTimeout(() => { this._netDrop = 0; this._netLost = true; this.toast?.('📴 연결이 끊겼어요. 다시 연결해 볼게요', { type: 'warn', key: 'net' }); }, NET_LOST_MS);
    } else if (count > 0) {
      clearTimeout(this._netDrop); this._netDrop = 0;
      if (this._netLost) { this._netLost = false; this.toast?.('📶 다시 연결됐어요', { type: 'info', key: 'net' }); }
    }
    const el = this.online;
    if (!el) return;
    this._onlineSet = true;
    const show = count > 1;
    el.classList.add('online-pill');
    el.style.display = show ? '' : 'none';
    el.textContent = show ? `👥 ${count}` : '';
    el.title = show ? `지금 ${count}명이 함께 있어요${room ? ` · ${room}` : ''}` : '';
  },

  /** 화면 초당 프레임 표시 (환경설정에서 켜기) */
  updateFps(fps) {
    if (fps !== undefined) this.lastFps = fps;
    const on = !!this.game.gfx?.showFps;
    this.fpsChip.style.display = on ? 'block' : 'none';
    const f = Math.round(this.lastFps || 0);
    if (on) this.fpsChip.textContent = `${f} FPS · ${PRESET_INFO[this.game.quality.level]?.name || ''}`;
    const live = this.panel?.querySelector('.gfx-fps');
    if (live) live.textContent = f ? `지금 ${f} FPS` : '측정 중…';
  },
};
