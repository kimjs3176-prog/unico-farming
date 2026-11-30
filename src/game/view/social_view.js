import { lazyMethods } from '../lazy.js';

/**
 * 다른 플레이어와 상호작용 화면 (규칙은 sim/social.js, 전달은 net.sendAct → 서버가 받는 사람에게만)
 *  - 가까이 가서 E → 👋 인사 · 🙌 하이파이브 · 🎁 선물 · ⭐ 친구
 *  - 하이파이브·친구는 상대 화면에 12초짜리 요청 카드가 뜨고, 받으면 둘 다 축하 동작
 *  - 선물을 서버가 전하지 못하면(한도 초과·상대가 나감) act_fail 이 와서 가방에 돌려받음
 */
const el = (tag, cls, html = '') => { const e = document.createElement(tag); if (cls) e.className = cls; e.innerHTML = html; return e; };

export class SocialView {
  constructor(game) {
    this.game = game;
    this.box = el('div', 'soc-reqs');
    document.getElementById('ui').append(this.box);
    this.sent = new Map();   // 보낸 선물 (서버가 못 전했다고 알려 오면 돌려받음): 번호 → { item, n, name, at }
    this.gid = 0;
    this.autoOk = new Map(); // 이미 친구인 사람의 친구 신청에 자동으로 답한 시각
  }

  get now() { return performance.now() / 1000; }

  remote(id) { return this.game.net.remote.get(id); }
}

/** 상호작용 메서드는 처음 쓸 때 받음 (social_impl.js) — 첫 화면 내려받기에서 뺌. 이름 목록은 tests/lazy_split.test.js 가 확인 */
export const SOCIAL_NAMES = ["face", "open", "wave", "ask", "giftPicker", "sendGift", "persist", "flushGift", "onGift", "onGiftAck", "refund", "onActFail", "onAct", "celebrate", "befriend", "card"];
export const prefetchSocial = lazyMethods(SocialView.prototype, () => import('./social_impl.js').then((m) => m.SocialMethods), SOCIAL_NAMES,
  function () { this.game?.ui?.toast?.('⚠️ 불러오지 못했어요. 인터넷 연결을 확인하고 다시 눌러 주세요'); });
