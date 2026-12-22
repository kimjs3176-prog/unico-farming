// 다른 플레이어와 상호작용 — 처음 쓸 때(가까이 가서 E, 선물·요청을 받을 때) 받는 메서드 (social_view.js 의 SocialView 에 붙음)
import { CROPS, PRODUCTS } from '../sim/crops.js';
import { ITEMS } from '../sim/items.js';
import { validGift, validClientId, GIFT_MAX } from '../sim/social.js';
import { filterBar } from '../../ui/cat_chips.js';
import { saveGame } from '../save.js';

const CATALOG = { ...CROPS, ...PRODUCTS, ...ITEMS };
const el = (tag, cls, html = '') => { const e = document.createElement(tag); if (cls) e.className = cls; e.innerHTML = html; return e; };
const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);

const WAVE_BACK_MS = 15000; // 이 안에 돌아온 인사는 답인사로 봄
export const SocialMethods = {
  /** 서로 마주 보기 */
  face(r) {
    const me = this.game.player, p = r.unico.group.position, q = me.position;
    me.unico.facing = Math.atan2(p.x - q.x, p.z - q.z);
  },

  /** 상호작용 창 */
  open(id) {
    const g = this.game, ui = g.ui, so = g.social, r = this.remote(id);
    if (!r) return;
    if (Date.now() - (g.net.lastRecv || 0) > 20000) g.net.probe?.(); // 한동안 받은 게 없으면 미리 확인: 물건을 고르는 사이 끊긴 소켓을 찾아 바꿈
    this.face(r);
    const fr = so.isFriend(r.name);
    const p = ui.openPanel(`${fr ? '⭐' : '👤'} ${esc(r.name)}`);
    p.classList.add('soc');
    p.append(el('p', 'soc-sub', fr ? '⭐ 내 친구예요' : '같은 농장 방에 있는 플레이어예요'));
    const grid = el('div', 'soc-acts');
    const act = (icon, title, sub, fn, disabled = false) => {
      const b = el('button', 'soc-act', `<span class="ic">${icon}</span><b>${title}</b><small>${sub}</small>`);
      b.disabled = disabled;
      b.onclick = fn;
      grid.append(b);
    };
    act('👋', '인사하기', '손을 흔들어요', () => { ui.closePanel(); this.wave(id); });
    act('🙌', '하이파이브', so.fives.length < 3 ? '받아 주면 둘 다 +10코인 (오늘 3명)' : '오늘 코인은 다 받았어요', () => { ui.closePanel(); this.ask(id, 'five'); });
    const noGift = so.whyNotGift(99, 1, r.clientId); // 못 보내면 까닭을 그 자리에
    act('🎁', '선물 보내기', noGift || `가방 물건 1~${GIFT_MAX}개 · 오늘 ${so.gifts}/10`, () => this.giftPicker(id), !!noGift);
    if (fr) act('💔', '친구 끊기', '내 친구 목록에서만 지워요', () => { so.removeFriend(r.name); g.net.labelOf(r); saveGame(g); ui.closePanel(); ui.toast(`${r.name} 님을 친구 목록에서 지웠어요`); });
    else act('⭐', '친구 추가', '상대가 받으면 친구가 돼요', () => { ui.closePanel(); this.ask(id, 'friend'); });
    p.append(grid);
  },

  wave(id) {
    const g = this.game, r = this.remote(id);
    if (!r) return;
    this.face(r);
    g.player.unico.playAction('wave', 1.6);
    g.net.sendAct(id, 'wave');
    (this.wavedAt ||= new Map()).set(id, Date.now());
    g.social.stats.waves++;
    g.onEvent('greet');
  },

  /** 하이파이브·친구 요청 보내기 */
  ask(id, kind) {
    const g = this.game, r = this.remote(id);
    if (!r) return;
    this.face(r);
    g.social.request(kind, id, this.now);
    g.net.sendAct(id, kind);
    g.player.unico.playAction(kind === 'five' ? 'wave' : 'heart', 1.2);
    g.ui.toast(kind === 'five' ? `🙌 ${r.name} 님에게 하이파이브를 청했어요` : `⭐ ${r.name} 님에게 친구 신청을 보냈어요`);
  },

  giftPicker(id) {
    const g = this.game, eco = g.economy, ui = g.ui, r = this.remote(id);
    if (!r) return;
    const p = ui.openPanel(`🎁 ${esc(r.name)} 님에게 선물`);
    const rows = el('div', 'rows');
    const all = { ...eco.inventory.crops, ...eco.inventory.products, ...eco.inventory.items };
    let any = false;
    const list = [];
    for (const [k, n] of Object.entries(all)) {
      if (!n || !CATALOG[k] || k === 'paddy') continue;
      any = true;
      const it = CATALOG[k];
      const row = el('div', 'row', `<span class="ic">${it.emoji}</span><span class="nm">${it.name} <span class="qty">보유 ${n}</span></span>`);
      for (const c of [1, 5]) {
        if (c > 1 && n < c) continue;
        const b = el('button', c > 1 ? 'gold' : '', `${c}개`);
        b.onclick = () => this.sendGift(id, k, c);
        row.append(b);
      }
      rows.append(row); list.push([k, row]);
    }
    const bar = filterBar(list, () => g.audio?.play?.('click', 0.5));
    if (bar) p.append(bar);
    if (!any) rows.append(el('div', 'mk-empty', '🧺 줄 수 있는 물건이 없어요. 밭·목장·호수에서 모아 보세요'));
    p.append(rows);
  },

  sendGift(id, item, n) {
    const g = this.game, eco = g.economy, so = g.social, r = this.remote(id);
    if (!g.net.connected) return g.ui.toast('🎁 서버와 연결이 끊겨서 지금은 보낼 수 없어요');
    if (typeof navigator !== 'undefined' && navigator.onLine === false) return g.ui.toast('🎁 인터넷 연결이 끊겨서 지금은 보낼 수 없어요');
    if (g.net.probeTimer) return g.ui.toast('🎁 연결을 확인하는 중이에요. 잠시 뒤 다시 보내 주세요'); // 반쯤 끊긴 소켓이면 서버가 못 받아 돌려받을 수도 없음
    if (!r) return g.ui.toast('그 플레이어가 방을 떠났어요');
    const why = so.whyNotGift(eco.count(item), n, r.clientId);
    if (why) return g.ui.toast(`🎁 ${why}`);
    if (!validClientId(r.clientId) || r.giftV !== 1 || r.clientId === so.giftClientId) return g.ui.toast('🎁 상대가 게임을 새로고침한 뒤 다시 보내 주세요');
    if (!eco.take(item, n)) return;
    const seq = ++so.giftSeq;
    so.giftPendings[r.clientId] = { tx: `${so.giftClientId}:${seq}`, toClientId: r.clientId, name: r.name, item, n };
    so.noteGift();
    // 차감과 미완료 거래를 먼저 함께 저장. 저장할 수 없으면 아무것도 전하지 않음.
    if (!this.persist()) {
      this.refund(item, n); delete so.giftPendings[r.clientId]; so.undoGift();
      return g.ui.toast('🎁 농장을 저장할 수 없어 선물을 보내지 않았어요');
    }
    this.giftRetryAt = 0;
    this.flushGift();
    this.face(r);
    g.player.unico.playAction('present', 1.4);
    g.ui.closePanel();
    g.ui.toast('🎁 선물을 전하는 중이에요. 상대가 저장한 뒤 완료를 알려 드릴게요');
  },

  persist() { return typeof this.game.save === 'function' ? this.game.save() : saveGame(this.game); },

  /** 같은 농장 식별자가 같은 방에 있을 때만 10초마다 미완료 거래를 재전송 (사람이 여럿이면 1초에 하나씩). */
  flushGift() {
    const g = this.game, so = g.social;
    if (!so.giftPending || !g.net.connected || g.net.probeTimer || this.now < (this.giftRetryAt || 0)) return;
    const sent = (this.giftSentAt ||= {}); // 거래 번호별 마지막 전송 시각
    const due = (r) => { const p = r.giftV === 1 && Object.hasOwn(so.giftPendings, r.clientId) ? so.giftPendings[r.clientId] : null; return p && this.now >= (sent[p.tx] ?? -Infinity) + 10 ? p : null; };
    const target = [...g.net.remote].find(([, r]) => due(r));
    if (!target) return;
    const p = due(target[1]);
    this.giftRetryAt = this.now + 1;
    sent[p.tx] = this.now;
    g.net.send({ t: 'gift', to: target[0], targetId: p.toClientId, tx: p.tx, item: p.item, n: p.n });
  },

  onGift(m) {
    const g = this.game, so = g.social, sender = m.fromClientId;
    const seq = Number(String(m.tx).slice(String(m.tx).lastIndexOf(':') + 1));
    if (!validClientId(sender) || sender === so.giftClientId || !Number.isSafeInteger(seq) || seq < 1 || m.tx !== `${sender}:${seq}` || !validGift(m.item, m.n, CATALOG) || m.item === 'paddy') return;
    const previous = so.giftReceipts[sender] || 0;
    if (previous < seq) {
      if (!previous && Object.keys(so.giftReceipts).length >= 1024) return; // 수령 기록을 버려 중복 지급하지 않음
      const bag = g.economy.bagOf(m.item), before = bag[m.item] || 0;
      bag[m.item] = before + m.n;
      so.giftReceipts[sender] = seq;
      so.stats.giftsGot++;
      if (!this.persist()) {
        bag[m.item] = before; so.stats.giftsGot--;
        if (previous) so.giftReceipts[sender] = previous; else delete so.giftReceipts[sender];
        return; // 보낸 쪽에는 미완료로 남아 나중에 다시 시도
      }
      g.audio.play('coin');
      g.ui.toast(`🎁 ${String(m.name || '누군가').slice(0, 12)} 님의 선물 ${CATALOG[m.item].name} ${m.n}개를 받았어요`);
    }
    // 저장한 수령 번호가 이미 있어도 확인은 다시 보냄 (확인 패킷이 유실된 경우).
    g.net.send({ t: 'gift_ack', to: m.from, targetId: sender, tx: m.tx });
  },

  onGiftAck(m) {
    const g = this.game, so = g.social, p = Object.hasOwn(so.giftPendings, m.fromClientId) ? so.giftPendings[m.fromClientId] : null;
    if (!p || p.tx !== m.tx || p.toClientId !== m.fromClientId) return;
    delete so.giftPendings[p.toClientId];
    if (!this.persist()) { so.giftPendings[p.toClientId] = p; return; }
    g.ui.toast(`🎁 ${p.name} 님에게 ${CATALOG[p.item]?.name || p.item} ${p.n}개가 전달됐어요`);
    g.onEvent('giftp');
  },

  /** 꺼낸 물건을 가방에 다시 넣음 (eco.take 의 반대) */
  refund(item, n) { const bag = this.game.economy.bagOf(item); bag[item] = (bag[item] || 0) + n; },

  /** 서버가 선물을 전하지 못했다고 알려 옴 (한도 초과·상대가 나감): 내가 보낸 기록이 있을 때만 한 번 돌려받음 */
  onActFail(m) {
    const s = this.sent.get(m.gid);
    if (!s) return;
    this.sent.delete(m.gid);
    const g = this.game, so = g.social, it = CATALOG[s.item];
    this.refund(s.item, s.n);
    so.undoGift(); // 오늘 보낸 횟수·누적 기록도 되돌림
    g.ui.toast(m.why === 'busy'
      ? `🎁 너무 빨리 보내서 전하지 못했어요. ${it.emoji} ${it.name} ${s.n}개를 가방에 돌려놨어요`
      : `🎁 ${s.name} 님에게 전하지 못해 ${it.emoji} ${it.name} ${s.n}개를 가방에 돌려놨어요`);
    saveGame(g);
  },

  /** 상대가 보낸 상호작용 받기 */
  onAct(m) {
    const g = this.game, so = g.social, r = this.remote(m.from), name = String(m.name || '누군가').slice(0, 12);
    switch (m.k) {
      case 'wave':
        if (r) r.unico.say('👋 안녕!', 2.5);
        // 내가 방금 인사한 사람의 답인사면 말풍선만 (답인사가 끝없이 오가지 않게)
        if (Date.now() - (this.wavedAt?.get(m.from) ?? -Infinity) < WAVE_BACK_MS) { g.ui.toast(`👋 ${name} 님이 인사를 받아 줬어요`); break; }
        this.card(`👋 ${name} 님이 인사했어요`, '👋 답인사', () => this.wave(m.from));
        break;
      case 'five':
        this.card(`🙌 ${name} 님이 하이파이브를 청했어요`, '🙌 받기', () => {
          if (!this.remote(m.from)) return;
          g.net.sendAct(m.from, 'five_ok');
          this.celebrate(m.from, name);
        });
        break;
      case 'five_ok':
        if (so.accepted('five', m.from, this.now)) this.celebrate(m.from, name);
        break;
      case 'friend':
        if (so.isFriend(name)) { // 이미 친구면 바로 수락 (같은 사람에게는 10초에 한 번: 연타로 내 상호작용 한도를 다 쓰지 않게)
          if (!(this.now - (this.autoOk.get(m.from) ?? -1e9) < 10)) { this.autoOk.set(m.from, this.now); g.net.sendAct(m.from, 'friend_ok'); }
          break;
        }
        this.card(`⭐ ${name} 님이 친구 신청을 했어요`, '⭐ 친구 하기', () => {
          g.net.sendAct(m.from, 'friend_ok');
          this.befriend(m.from, name);
        });
        break;
      case 'friend_ok':
        if (so.accepted('friend', m.from, this.now)) this.befriend(m.from, name);
        break;
      case 'gift': {
        if (!validGift(m.item, m.n, CATALOG) || m.item === 'paddy') break; // 정해진 물건·개수만
        const it = CATALOG[m.item], eco = g.economy;
        if (CROPS[m.item]) eco.addCrop(m.item, m.n); else if (PRODUCTS[m.item]) eco.addProduct(m.item, m.n); else eco.addItem(m.item, m.n);
        so.stats.giftsGot++;
        if (r) r.unico.playAction('present', 1.2);
        g.audio.play('coin');
        g.player.unico.playAction('heart', 1.4);
        g.ui.toast(`🎁 ${name} 님이 ${it.emoji} ${it.name} ${m.n}개를 보냈어요! 가방에 넣었어요`);
        saveGame(g);
        break;
      }
    }
  },

  celebrate(id, name) {
    const g = this.game, r = this.remote(id);
    if (r) { this.face(r); r.unico.playAction('cheer', 1.4); }
    g.player.unico.playAction('cheer', 1.4);
    g.audio.play('win');
    g.juice?.pop?.(g.player.unico.group);
    const coins = g.social.highFive(name);
    if (coins) g.economy.earn(coins);
    g.ui.toast(`🙌 ${name} 님과 하이파이브!${coins ? ` +${coins}🪙` : ''}`);
    g.onEvent('highfive');
    saveGame(g);
  },

  befriend(id, name) {
    const g = this.game, r = this.remote(id);
    if (!g.social.addFriend(name)) return;
    if (r) g.net.labelOf(r);
    g.player.unico.playAction('heart', 1.4);
    g.audio.play('levelup');
    g.ui.toast(`⭐ ${name} 님과 친구가 됐어요! 들어오면 알려 드릴게요`);
    g.onEvent('friend', g.social.friends.length);
    saveGame(g);
  },

  /** 받은 요청 카드 (12초 뒤 사라짐) */
  card(text, okLabel, onOk) {
    const c = el('div', 'soc-req', `<span>${esc(text)}</span>`);
    const ok = el('button', 'gold', okLabel), no = el('button', 'ghost', '✕');
    const close = () => { c.classList.add('out'); setTimeout(() => c.remove(), 250); };
    ok.onclick = () => { if (c.classList.contains('out')) return; close(); onOk(); }; // 사라지는 동안 두 번째 클릭은 무시
    no.onclick = close;
    c.append(ok, no);
    this.box.append(c);
    while (this.box.children.length > 3) this.box.firstChild.remove();
    this.game.audio.play('pop', 0.5);
    setTimeout(close, 12000);
  },
};
