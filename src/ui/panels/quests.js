// 퀘스트 창: 지금 할 일 → 탭 [📜 이야기 | 🧭 활동별 | 🗓️ 계절 도전]
//  이야기: 받을 보상 → 지금 장 → 다음 장(잠김) → 업적·장기 목표(접힘) (+ 미니게임 최고 기록), 모든 장을 마치면 마을 카드
//  계절 도전: 이번 계절 3개 + 세 개 모두 보상 + 도전 도장
import { h, esc } from '../dom.js';
import { recordsHtml } from '../minigame_frame.js';
import { touchUI } from '../../game/input.js';
import { QUESTS } from '../../game/sim/quests.js';
import { CHAPTERS, QMETA, currentChapter, chapterProgress, pickTracked } from '../../game/sim/chapters.js';
import { starLine, STAR_REWARDS, MAX_STARS } from '../../game/sim/town_rating.js';
import { daysLeft, STAMP_EVERY } from '../../game/sim/weekly.js';
import { seasonOf } from '../../game/sim/season.js';
import { unreadLetters } from '../letters.js';
import { kstDay, STREAK_DAYS } from '../../game/sim/attendance.js';
import { CROPS } from '../../game/sim/crops.js';
import { ITEMS } from '../../game/sim/items.js';
import { villagerName } from '../../game/species.js';
import { postcardsPanel } from './postcards.js';

const BY_ID = Object.fromEntries(QUESTS.map((q) => [q.id, q]));

const ROUTES = [
  { id: 'farm', icon: '🌱', title: '농장 생활', info: '밭·논·목장을 돌보고 장터와 가공소를 이용해요.' },
  { id: 'village', icon: '🏘️', title: '마을·수집', info: '주민을 만나고, 자연 도감을 채우고, 집과 마을을 꾸며요.' },
  { id: 'koat', icon: '🏢', title: 'KOAT 체험', info: '체험관 6개 부스를 둘러보고 스탬프를 모아요. 첫 수확 후 체험관 버튼이 열려요.' },
];
const FARM_IDS = new Set([
  'till1', 'plant3', 'water3', 'harvest5', 'sell3', 'sell10', 'tractor1', 'smart1', 'feed3', 'collect5',
  'rice1', 'riceharv', 'shake3', 'shoo5', 'petfeed3', 'egg30', 'herd6', 'honey3', 'weed2', 'fert3', 'star3',
  'process2', 'order3', 'giant1', 'care5', 'heart3', 'buyanimal', 'rprocess2', 'rgold1', 'rich', 'plow30',
]);
export const questRoute = (id) => id === 'koat1' || id === 'koat6' ? 'koat' : FARM_IDS.has(id) ? 'farm' : 'village';

/** HUD의 고정·보상·이야기 우선순위를 그대로 써요. 씨앗/물 안내는 HUD가 계산한 같은 목표일 때 이어받아요. */
export function questFocus(g, hud, touch = false) {
  const Q = g.quests;
  const q = pickTracked(Q, { pinned: g.flags.pinQuest, peersOnline: (g.net?.remote?.size || 0) > 0 });
  if (!q) return g.fallbackGoal?.() || null;
  const complete = Q.isComplete(q);
  const same = !complete && !hud?.complete && hud?.id?.split(':')[0] === q.id;
  return {
    id: q.id, title: q.title, goal: q.goal, count: Math.min(q.goal, Q.progress[q.id] || 0), complete,
    desc: touch ? (same && hud.descTouch) || (same && hud.desc) || q.descTouch || q.desc : (same && hud.desc) || q.desc,
    pinned: g.flags.pinQuest === q.id,
  };
}

/** 이야기와 업적 목록에서 이미 노출되는 활동만 묶어요 (장·보상·추적 규칙은 그대로). */
export function routeQuests(Q) {
  const cur = currentChapter(Q);
  const groups = Object.fromEntries(ROUTES.map((r) => [r.id, []]));
  const order = CHAPTERS.flatMap((c) => c.ids);
  for (const id of order) {
    const q = BY_ID[id], m = QMETA[id];
    if (!q || Q.claimed[id]) continue;
    if (Q.isComplete(q) || m.wait || m.peers || !cur || m.ch <= cur.n || (Q.progress[id] || 0) > 0) groups[questRoute(id)].push(q);
  }
  return groups;
}


/** 출석 선물 한 칸의 그림·짧은 글 */
export function giftLabel(gf) {
  if (gf.decor) return { ic: '🎁', t: `${gf.money}🪙 + 특별 소품` };
  if (gf.money) return { ic: '🪙', t: `${gf.money}` };
  if (gf.seed) return { ic: CROPS[gf.seed]?.emoji || '🌱', t: `씨앗 ${gf.n}` };
  const it = ITEMS[gf.item];
  return { ic: it?.emoji || '🎁', t: `${it?.name || ''} ${gf.n}` };
}
/** 출석 도장판 (7칸): 받은 칸은 도장, 오늘 칸은 테두리 */
export function attendBoard(A, day = kstDay()) {
  const b = A.board(day), streak = A.doneOn(day) ? A.streak : b.filter((x) => x.got).length;
  const cells = b.map((x) => {
    const L = giftLabel(x);
    return `<li class="at-cell${x.got ? ' got' : ''}${x.today ? ' today' : ''}${x.decor ? ' big' : ''}" aria-label="${x.i + 1}일째 ${esc(L.t)}${x.got ? ' 받음' : ''}"><b>${x.i + 1}일</b><span class="at-ic" aria-hidden="true">${x.got ? '✅' : L.ic}</span><small>${esc(L.t)}</small></li>`;
  }).join('');
  return `<h3 class="qhead">📅 출석 도장 <span class="qprog">${streak}/${STREAK_DAYS}일 연속 · 모은 도장 ${A.total}개</span></h3>`
    + `<ol class="at-board">${cells}</ol><p class="wk-note">하루 한 번 접속하면 도장 하나 · 7일 연속이면 특별 꾸미기 소품 · 하루 빠지면 1일째부터 다시</p>`;
}

/** 퀘스트 창 메서드 (UI.prototype 에 합쳐짐) */
/** 마을 별점 줄 (접힘) / 카드 (펼침): 별·막대·다음 별 할 일 */
export function townHtml(R, { full = false } = {}) {
  const max = R.stars >= MAX_STARS;
  const next = max ? '<div class="tw-next done">별 다섯 개 마을이에요! 🎉 계속 농사지을 수 있어요</div>'
    : full ? `<div class="tw-reward">다음 별 선물: ${STAR_REWARDS[R.stars + 1].icon} ${esc(STAR_REWARDS[R.stars + 1].text)}</div><div class="tw-list">${R.next.slice(0, 3).map((n, i) => `<div class="tw-it"><span class="ic">${n.icon}</span><span class="tx">${esc(n.label)}${i === 0 ? '' : ' <small>또는</small>'}</span><span class="qty">${n.have}/${n.need}</span></div>`).join('')}</div>`
      : `<div class="tw-next">다음 별: ${R.next[0] ? `${R.next[0].icon} ${esc(R.next[0].short)}` : ''}</div>`;
  return `<div class="tw-head"><span class="tw-name">🏘️ 우리 마을</span><span class="tw-stars" aria-label="마을 별 ${R.stars}개">${starLine(R.stars)}</span></div>`
    + `<div class="tw-bar" role="progressbar" aria-label="다음 별까지" aria-valuenow="${Math.round(R.frac * 100)}" aria-valuemin="0" aria-valuemax="100"><i style="width:${Math.round(R.frac * 100)}%"></i></div>${next}`;
}

/**
 * 위 마을 별 줄을 보일까: 모든 장을 마친 이야기 탭은 아래 마을 카드가 같은 내용 → 줄 숨김
 * → { strip, open } (open: 줄을 펼칠지)
 */
export function townStrip(tab, hasChapter, wantOpen) {
  if (tab === 'story' && !hasChapter) return { strip: false, open: false };
  return { strip: true, open: !!wantOpen };
}

/** 계절 도전 보상 칩 글: '🪙120 · ✨56 XP · 🥕' */
export function rewardChip(r) {
  if (!r) return '';
  return [`🪙${r.money}`, `✨${r.xp} XP`, r.item?.icon].filter(Boolean).join(' · ');
}

/** 이웃 여섯: 하트·오늘 인사·선물·부탁 (부탁은 받아 둔 것만 보여 줌, 여기서 새로 만들지 않음) */
export function neighbours(V, day) {
  const list = Object.keys(V.state).map((id) => {
    const s = V.state[id], q = s.request?.day === day ? s.request : null;
    return { id, name: villagerName(id) || id, hearts: V.hearts(id), talk: s.lastTalk === day, gift: s.lastGift === day, favor: !q ? '📝 부탁은 만나서 들어요' : q.done ? '✅ 부탁' : `📝 ${V.describeRequest(q, id)}` };
  });
  return { list, total: list.reduce((n, x) => n + x.hearts, 0), max: list.length * 5 };
}

/** 장을 마친 선물: '100🪙 · 🥕 당근 씨앗 4개' */
export const chapterGift = (c) => [`${c.reward.money}🪙`, ...Object.entries(c.reward.seeds || {}).map(([k, n]) => `${CROPS[k].emoji} ${CROPS[k].name} 씨앗 ${n}개`)].join(' · ');

export const QuestsPanel = {
  /** 오늘 출석 도장 창 (card: { lines } 받은 선물 글) */
  openAttendance(card) {
    const g = this.game, A = g.attendance?.();
    if (!A) return;
    const p = this.openPanel('📅 오늘의 출석 도장');
    p.classList.add('at-panel');
    const box = h('div', 'at-wrap', attendBoard(A));
    if (card?.lines?.length) box.prepend(h('div', 'row reward at-got', `🎉 ${A.streak}일째 도장! ${esc(card.lines.join(' · '))}`));
    p.append(box);
    const ok = h('button', 'gold result-ok', '확인');
    ok.onclick = () => this.closePanel();
    p.append(ok);
  },
  /** tab: 'story' | 'routes' | 'season' | 'postcards' | 'town' (마을 카드를 펼친 이야기 탭). 없으면 이야기, 이야기가 비면 계절 도전 */
  openQuests(tab) {
    const g = this.game;
    const p = this.openPanel('📜 퀘스트');
    p.classList.add('qpanel');
    const rec = h('div', 'mg-records', `<h3>🎮 미니게임 최고 기록</h3><div class="rows">${recordsHtml()}</div>`);
    let openNb = false; // 이웃 칸 펼침
    let openAch = false, openDone = false; // 업적·완료 칸 펼침 (다시 그려도 유지)
    let townOpen = tab === 'town';
    const openedRoutes = new Map();
    const W = g.seasonChallenges?.();
    if (W && !W.key) g.progressNewDay?.(g.world.day);
    const storyEmpty = () => {
      const Q = g.quests;
      return !currentChapter(Q) && !QUESTS.some((x) => !Q.claimed[x.id] && (Q.isComplete(x) || QMETA[x.id].wait || QMETA[x.id].peers));
    };
    let tabNow = tab === 'postcards' && g.explore?.postcards ? 'postcards' : tab === 'season' || (!tab && W && (storyEmpty() || (W.claimable > 0 && !QUESTS.some((x) => !g.quests.claimed[x.id] && g.quests.isComplete(x))))) ? 'season' : tab === 'routes' ? 'routes' : 'story';
    // 마을 별점 줄 (누르면 펼침)
    const town = h('button', 'tw-strip ghost');
    town.setAttribute('aria-expanded', 'false');
    const paintTown = () => {
      const R = g.checkTown?.() || g.townRating;
      const m = townStrip(tabNow, !!currentChapter(g.quests), townOpen);
      town.hidden = !R || !m.strip;
      town.style.display = town.hidden ? 'none' : '';
      if (town.hidden) return;
      town.innerHTML = townHtml(R, { full: m.open });
      town.classList.toggle('open', m.open);
      town.setAttribute('aria-expanded', String(m.open));
    };
    town.onclick = () => { townOpen = !townOpen; paintTown(); };
    // 편지함
    const mail = h('details', 'lt-box');
    const paintMail = () => {
      const got = g.flags.letters?.got?.length || 0, unread = unreadLetters(g.flags).length;
      const on = got > 0 && tabNow === 'story'; // 다른 탭에서는 그 탭 내용이 바로 보이게
      mail.style.display = on ? '' : 'none';
      if (!on) return;
      mail.innerHTML = '';
      mail.append(h('summary', '', `📬 편지함 <span class="qprog">${unread ? `새 편지 ${unread}` : got}</span>`));
      mail.append(this.letterList());
      if (unread) mail.open = true;
    };
    // 가장 먼저 보이는 한 가지 목표와, 찾아보고 싶은 활동은 별도로 표시해요.
    const focusCard = h('section', 'qfocus');
    focusCard.setAttribute('aria-label', '지금 할 일');
    const tabs = h('div', 'qt-tabs');
    tabs.setAttribute('role', 'tablist');
    tabs.setAttribute('aria-label', '퀘스트 보기');
    const tabBody = h('div', 'qt-content');
    tabBody.id = 'quest-tab-content';
    tabBody.setAttribute('role', 'tabpanel');
    const tabBtn = (id, label) => {
      const b = h('button', 'qt-tab', label);
      b.type = 'button';
      b.id = `quest-tab-${id}`;
      b.setAttribute('role', 'tab');
      b.setAttribute('aria-controls', tabBody.id);
      b.onclick = () => { if (tabNow === id) return; tabNow = id; g.audio?.play?.('click', 0.5); render(); };
      b.dataset.tab = id;
      return b;
    };
    tabs.append(tabBtn('story', '이야기'), tabBtn('routes', '활동별'), tabBtn('season', '계절 도전'));
    if (g.explore?.postcards) tabs.append(tabBtn('postcards', '풍경 수집'));
    tabs.addEventListener('keydown', (e) => {
      const buttons = [...tabs.children], i = buttons.indexOf(e.target);
      if (i < 0 || !['ArrowLeft', 'ArrowRight', 'Home', 'End'].includes(e.key)) return;
      e.preventDefault();
      const next = e.key === 'Home' ? 0 : e.key === 'End' ? buttons.length - 1 : (i + (e.key === 'ArrowLeft' ? -1 : 1) + buttons.length) % buttons.length;
      buttons[next].focus();
      buttons[next].click();
    });
    p.append(focusCard, tabs, town, mail, tabBody);
    const fold = (cls, title, n, rows, get, set) => {
      const d = h('details', cls);
      d.open = get();
      d.ontoggle = () => set(d.open);
      d.append(h('summary', '', `${title} <span class="qprog">${n}</span>`));
      d.append(rows);
      return d;
    };
    const row = (base, { claimed = false, peers = false } = {}) => {
      const Q = g.quests, q = { ...base, count: Math.min(base.goal, Q.progress[base.id] || 0), complete: Q.isComplete(base) };
      const desc = (touchUI() && q.descTouch) || q.desc;
      const pinned = g.flags.pinQuest === q.id;
      const r = h('div', `row quest${claimed ? ' claimed' : q.complete ? ' done' : ''}${pinned ? ' pinned' : ''}`,
        `<div class="qmain"><div class="nm">${claimed ? '✅ ' : ''}${q.title}${peers ? ' <span class="qtag">친구와 함께</span>' : ''}</div>${claimed ? '' : `<div class="desc">${desc}</div><div class="bar"><i style="width:${Math.round((q.count / q.goal) * 100)}%"></i></div>`}</div>${claimed ? '' : `<span class="qty">${q.count}/${q.goal}</span>`}`);
      if (claimed) return r;
      if (!q.complete) {
        const pin = h('button', `ghost qpin${pinned ? ' on' : ''}`, pinned ? '📌 추적 중' : '추적');
        pin.title = pinned ? '추적 그만하기' : '이 퀘스트를 목표 칩에 띄우기';
        pin.setAttribute('aria-label', `${q.title}: ${pin.title}`);
        pin.onclick = () => { if (pinned) delete g.flags.pinQuest; else g.flags.pinQuest = q.id; g.saveTimer = Math.max(g.saveTimer || 0, 9); render(); };
        r.append(pin);
      }
      const b = h('button', q.complete ? 'gold' : 'ghost', q.complete ? `받기 +${q.reward.money}🪙` : `+${q.reward.money}🪙 ${q.reward.xp}XP`);
      b.disabled = !q.complete;
      if (q.complete) b.setAttribute('aria-label', `${q.title} 보상 받기`);
      b.onclick = () => { g.claimQuest(q.id); render(); };
      r.append(b);
      return r;
    };
    const renderSeason = () => {
      const wrap = h('div', 'qrows wk');
      const day = g.world.day, s = seasonOf(day), d = daysLeft(day);
      wrap.append(h('h3', 'qhead', `🗓️ 이번 계절 도전 <span class="qprog">${s.icon} ${s.name} · ${d ? `D-${d}` : '오늘 마감'}</span>`));
      wrap.append(h('div', 'wk-note', `계절 축제 날(7일째)까지 · 다 하고 못 받은 보상은 다음 계절에 자동으로 받아요`));
      const A = g.attendance?.();
      if (A) wrap.append(h('div', 'at-wrap', attendBoard(A)));
      const rows = h('div', 'rows');
      (W?.view() || []).forEach((c, i) => {
        // 보상 칩은 늘 보이고, 금빛 '받기' 단추는 다 했을 때만. 막대는 줄 전체 너비
        const chip = c.reward ? `<span class="wk-rw" aria-label="보상 ${c.reward.money}코인, 경험치 ${c.reward.xp}${c.reward.item ? `, ${esc(c.reward.item.name)}` : ''}">${esc(rewardChip(c.reward))}</span>` : '';
        const r = h('div', `row quest wk-row${c.claimed ? ' claimed' : c.complete ? ' done' : ''}`,
          `<div class="wk-top"><span class="wk-ic">${c.icon}</span><div class="qmain"><div class="nm">${c.claimed ? '✅ ' : ''}${esc(c.title)}</div>${c.claimed ? '' : chip}</div><span class="qty">${c.complete && !c.claimed ? '<b class="wk-ok" aria-hidden="true">✓</b> ' : ''}${c.count}/${c.goal}</span></div>`
          + (c.claimed ? '' : `<div class="bar wk-bar"><i style="width:${Math.round((c.count / c.goal) * 100)}%"></i></div>`));
        if (c.complete && !c.claimed) {
          const b = h('button', 'gold wk-get', '받기');
          b.setAttribute('aria-label', `${c.title} 보상 받기`);
          b.onclick = () => { g.claimChallenge?.(i); render(); };
          r.querySelector('.wk-top').append(b);
        }
        rows.append(r);
      });
      wrap.append(rows);
      const n = W?.list.filter((c) => c.claimed).length || 0, st = W?.stamps || 0;
      wrap.append(h('div', `wk-bonus${W?.bonus ? ' got' : ''}`, `<span class="ic">${W?.bonus ? '🎉' : '🎁'}</span><span>${W?.bonus ? '이번 계절 도전을 모두 마쳤어요!' : `세 개 모두 받으면 꾸미기 소품 + 도전 도장 (${n}/3)`}<small>도전 도장 ${st}개 · ${STAMP_EVERY}개마다 귀한 선물 (다음까지 ${STAMP_EVERY - (st % STAMP_EVERY)}개)</small></span>`));
      tabBody.insertBefore(wrap, rec);
      rec.style.display = 'none';
    };
    const paintFocus = () => {
      const q = questFocus(g, this._objQ, touchUI());
      const source = q?.kind === 'weekly' ? '계절 도전' : q?.kind === 'star' ? '마을 별점'
        : q ? ROUTES.find((r) => r.id === questRoute(q.id)).title : '';
      const label = q?.complete ? '받을 보상' : q?.pinned ? '추적 중' : source;
      const desc = q?.complete ? '활동을 마쳤어요. 보상을 받아요.' : q?.desc || '정해진 목표 없이 마을을 둘러봐도 좋아요.';
      focusCard.innerHTML = `<div class="qfocus-copy"><h3>지금 할 일${label ? ` <span class="qfocus-badge">${esc(label)}</span>` : ''}</h3>`
        + `<p class="qfocus-name">${esc(q?.title || '마을 둘러보기')}${q?.goal > 1 && !q.complete ? ` <span class="qprog">${q.count}/${q.goal}</span>` : ''}</p>`
        + `<p class="qfocus-desc">${esc(desc)}</p></div>`;
      if (q?.complete) {
        const b = h('button', 'gold qfocus-action', '보상 받기');
        b.type = 'button';
        b.setAttribute('aria-label', `지금 할 일: ${q.title} 보상 받기`);
        b.onclick = () => {
          if (q.kind === 'weekly') g.claimChallenge?.(q.i);
          else g.claimQuest(q.id);
          if (this.panel === p) { render(); focusCard.querySelector('button')?.focus(); }
        };
        focusCard.append(b);
      } else if (q) {
        const b = h('button', 'ghost qfocus-action', q.kind === 'weekly' ? '도전 보기' : q.kind === 'star' ? '별점 보기' : '이어서 하기');
        b.type = 'button';
        b.onclick = () => {
          if (q.kind === 'weekly') { tabs.querySelector('[data-tab="season"]').click(); tabs.querySelector('[data-tab="season"]').focus(); }
          else if (q.kind === 'star') this.openQuests('town');
          else { this.closePanel(); g.guide?.whereTo?.(); } // 멀면 데려다주고, 가까우면 어디인지 반짝
        };
        focusCard.append(b);
      }
    };
    const renderRoutes = () => {
      const wrap = h('div', 'qrows qroutes');
      wrap.append(h('p', 'qroute-intro', '하고 싶은 활동을 골라요. 이야기 장을 마치면 다음 목표가 열려요.'));
      const groups = routeQuests(g.quests);
      for (const r of ROUTES) {
        const rows = h('div', 'rows');
        for (const q of groups[r.id]) rows.append(row(q, { peers: !!QMETA[q.id].peers }));
        const d = h('details', 'qroute');
        d.open = openedRoutes.get(r.id) ?? r.id === 'farm';
        d.ontoggle = () => { if (d.isConnected) openedRoutes.set(r.id, d.open); };
        d.append(h('summary', '', `<span aria-hidden="true">${r.icon}</span> <b>${r.title}</b> <span class="qprog" aria-label="목표 ${rows.children.length}개">${rows.children.length}</span>`));
        d.append(h('p', 'qroute-info', r.info));
        if (rows.children.length) d.append(rows);
        else d.append(h('p', 'qroute-empty', '지금 표시할 목표가 없어요. 이야기를 이어 가거나 자유롭게 둘러봐요.'));
        if (r.id === 'village' && g.villagers) {
          const N = neighbours(g.villagers, g.world.day), list = h('div', 'rows');
          for (const x of N.list) list.append(h('div', 'row nb-row', `<span class="nm">${esc(x.name)} <span class="hearts" role="img" aria-label="하트 ${x.hearts}/5">${'♥'.repeat(x.hearts)}${'♡'.repeat(5 - x.hearts)}</span><br><small>${x.talk ? '✅ 인사' : '💬 인사 전'} · ${x.gift ? '✅ 선물' : '🎁 선물 전'} · ${x.favor}</small></span>`));
          d.append(fold('qdone', '💛 이웃', `하트 ${N.total}/${N.max}`, list, () => openNb, (v) => { openNb = v; }));
        }
        wrap.append(d);
      }
      tabBody.insertBefore(wrap, rec);
      rec.style.display = 'none';
    };
    const render = () => {
      tabBody.querySelectorAll('.qrows').forEach((e) => e.remove());
      paintFocus(); paintTown(); paintMail(); // 모든 장을 마친 이야기 탭이면 위 줄은 숨김 (아래 마을 카드와 같은 내용)
      const wkn = W?.claimable || 0;
      for (const b of tabs.children) {
        const on = b.dataset.tab === tabNow;
        b.classList.toggle('on', on);
        b.setAttribute('aria-selected', String(on));
        b.tabIndex = on ? 0 : -1;
        if (on) tabBody.setAttribute('aria-labelledby', b.id);
        if (b.dataset.tab === 'season') b.innerHTML = `계절 도전${wkn ? ` <i aria-label="받을 보상 ${wkn}개">${wkn}</i>` : ''}`;
      }
      if (tabNow === 'season') { renderSeason(); return; }
      if (tabNow === 'postcards') {
        tabBody.insertBefore(postcardsPanel(g), rec);
        rec.style.display = 'none';
        return;
      }
      if (tabNow === 'routes') { renderRoutes(); return; }
      rec.style.display = '';
      const Q = g.quests, wrap = h('div', 'qrows');
      // 받을 보상 (HUD 의 빨간 수와 같은 목록)
      const ready = QUESTS.filter((x) => !Q.claimed[x.id] && Q.isComplete(x));
      if (ready.length) {
        wrap.append(h('h3', 'qhead gift', `🎁 받을 보상 ${ready.length}`));
        const rows = h('div', 'rows');
        for (const x of ready) rows.append(row(x));
        wrap.append(rows);
      }
      const cur = currentChapter(Q);
      if (cur) {
        const pr = chapterProgress(Q, cur);
        wrap.append(h('h3', 'qhead', `📖 ${cur.n}장 ${cur.title} <span class="qprog">${pr.done}/${pr.total}</span>`));
        wrap.append(h('div', 'wk-note ch-gift', `🎁 장을 마치면 ${esc(chapterGift(cur))}`));
        const rows = h('div', 'rows'), done = h('div', 'rows');
        for (const id of cur.ids) {
          const x = BY_ID[id], m = QMETA[id];
          if (!x || m.wait || m.peers) continue;
          if (!Q.claimed[id] && Q.isComplete(x)) continue; // 위 받을 보상 칸에
          if (Q.claimed[id]) done.append(row(x, { claimed: true }));
          else rows.append(row(x));
        }
        wrap.append(rows);
        // 받은 퀘스트는 한 줄로 접음
        if (done.children.length) wrap.append(fold('qdone', '✅ 완료', done.children.length, done, () => openDone, (v) => { openDone = v; }));
        const next = CHAPTERS.find((c) => c.n === cur.n + 1);
        if (next) wrap.append(h('div', 'row quest qlock', `<span class="nm">🔒 다음 장: ${next.n}장 ${next.title}</span><small>${cur.n}장을 마치면 열려요 (${pr.done}/${pr.total})</small>`));
      } else {
        // 모든 장을 마침: 마을 꿈 카드 (별·막대·다음 별 할 일)
        const R = g.townRating;
        wrap.append(h('h3', 'qhead', '📖 모든 장을 마쳤어요! 이제 마을의 꿈 ⭐'));
        if (R) wrap.append(h('div', 'tw-card', townHtml(R, { full: true })));
        const go = h('button', 'ghost tw-go', '🗓️ 이번 계절 도전 보기');
        go.onclick = () => { tabNow = 'season'; render(); };
        wrap.append(go);
      }
      // 업적·장기 목표: 기다리는 목표·친구 목표·끝낸 장의 남은 것·뒷장인데 이미 시작한 것 (예전 저장도 고정할 수 있게)
      const ach = QUESTS.filter((x) => {
        if (Q.claimed[x.id] || Q.isComplete(x)) return false;
        const m = QMETA[x.id];
        return m.wait || m.peers || !cur || m.ch < cur.n || (m.ch > cur.n && (Q.progress[x.id] || 0) > 0);
      });
      if (ach.length) {
        const rows = h('div', 'rows');
        for (const x of ach) rows.append(row(x, { peers: !!QMETA[x.id].peers }));
        wrap.append(fold('qach', '🏅 업적·장기 목표', ach.length, rows, () => openAch, (v) => { openAch = v; }));
      }
      tabBody.insertBefore(wrap, rec);
    };
    tabBody.append(rec);
    // 'town' 으로 열었는데 모든 장을 마쳤으면: 줄 대신 이야기 탭의 마을 카드로 스크롤
    if (tab === 'town' && !currentChapter(g.quests)) townOpen = false;
    render();
    if (tab === 'town' && !currentChapter(g.quests)) p.querySelector('.tw-card')?.scrollIntoView?.({ block: 'center' });
  },
};
