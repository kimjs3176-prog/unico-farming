/**
 * 다른 플레이어와 상호작용 규칙 (렌더링·네트워크 무관, 테스트: tests/social.test.js)
 *  - 👋 인사 · 🙌 하이파이브(상대가 받으면 둘 다 축하, 오늘 처음 하이파이브한 사람마다 코인, 하루 3명까지)
 *  - 🎁 선물: 내 가방 물건을 1~5개, 하루 10번까지 보냄 / 받을 때는 정해진 물건·개수만 받아들임
 *  - ⭐ 친구: 서로 수락하면 이름으로 저장 (접속 번호는 접속할 때마다 바뀌므로), 50명까지
 *  - 요청(하이파이브·친구)은 12초 안에 받아야 함
 */
export const FIVE_BONUS = 10, FIVE_PER_DAY = 3, GIFTS_PER_DAY = 10, GIFT_MAX = 5, FRIEND_MAX = 50, REQ_TTL = 12, PENDING_MAX = 50;

export class SocialSim {
  constructor() {
    this.giftClientId = globalThis.crypto?.randomUUID?.() || `farm-${Date.now().toString(36)}-${Math.random().toString(36).slice(2)}`;
    this.giftSeq = 0;
    this.giftPendings = {}; // 받는 농장별 미완료 선물 하나씩. 차감과 함께 저장 → 같은 농장 식별자의 수신 확인이 올 때만 완료
    this.giftReceipts = {}; // 보낸 농장별 마지막 수령 번호 (받는 농장마다 미완료 선물 하나만 → 번호가 늘 차례로 도착)
    this.friends = [];      // 친구 이름
    this.day = 0;
    this.gifts = 0;         // 오늘 보낸 선물 횟수
    this.fives = [];        // 오늘 코인을 받은 하이파이브 상대 이름
    this.pending = {};      // 내가 보낸 요청: { 'five:3': 만료 시각(초) }
    this.stats = { waves: 0, fives: 0, giftsSent: 0, giftsGot: 0 };
  }

  /** 가장 먼저 보낸 미완료 선물 (없으면 null) */
  get giftPending() { return Object.values(this.giftPendings)[0] || null; }

  newDay(day) { if (day !== this.day) { this.day = day; this.gifts = 0; this.fives = []; } }

  isFriend(name) { return this.friends.includes(name); }
  addFriend(name) {
    if (!name || this.isFriend(name)) return false;
    if (this.friends.length >= FRIEND_MAX) this.friends.shift();
    this.friends.push(name);
    return true;
  }
  removeFriend(name) { const n = this.friends.length; this.friends = this.friends.filter((x) => x !== name); return this.friends.length < n; }

  /** 요청 보내기 기록 (하이파이브·친구): 받는 쪽 ok 가 이 시간 안에 와야 인정 */
  request(kind, id, now) { this.pending[`${kind}:${id}`] = now + REQ_TTL; }
  /** 상대가 받았을 때: 내가 보낸 요청이 살아 있었나 */
  accepted(kind, id, now) {
    const k = `${kind}:${id}`, t = this.pending[k];
    delete this.pending[k];
    return t !== undefined && now <= t;
  }

  /** 하이파이브 성공 → 받을 코인 (오늘 처음인 상대, 하루 3명까지) */
  highFive(name) {
    this.stats.fives++;
    if (this.fives.includes(name) || this.fives.length >= FIVE_PER_DAY) return 0;
    this.fives.push(name);
    return FIVE_BONUS;
  }

  /** @param to 받는 농장 식별자 (한 사람에게 못 전한 선물이 다른 사람 선물까지 막지 않게) */
  whyNotGift(have, n = 1, to = null) {
    if (to && Object.hasOwn(this.giftPendings, to)) return '앞서 보낸 선물의 수령을 확인하는 중이에요. 상대와 같은 방에서 다시 연결하면 이어서 전해요';
    if (Object.keys(this.giftPendings).length >= PENDING_MAX) return '아직 전하지 못한 선물이 너무 많아요. 그 친구들을 만나면 이어서 전해요';
    if (this.gifts >= GIFTS_PER_DAY) return `오늘은 선물을 ${GIFTS_PER_DAY}번 다 보냈어요`;
    if (!Number.isInteger(n) || n < 1 || n > GIFT_MAX) return `한 번에 1~${GIFT_MAX}개까지`;
    if (have < n) return '가진 게 모자라요';
    return null;
  }
  noteGift() { this.gifts++; this.stats.giftsSent++; }
  /** 선물이 전해지지 않았을 때(받는 사람이 나감 등): 오늘 보낸 횟수·누적 기록 되돌림 */
  undoGift() { this.gifts = Math.max(0, this.gifts - 1); this.stats.giftsSent = Math.max(0, this.stats.giftsSent - 1); }

  toJSON() { return { giftClientId: this.giftClientId, giftSeq: this.giftSeq, giftPendings: this.giftPendings, giftPending: this.giftPending /* 옛 판이 읽는 칸 */, giftReceipts: this.giftReceipts, friends: this.friends, day: this.day, gifts: this.gifts, fives: this.fives, stats: this.stats }; }
  load(d) {
    if (!d) return;
    if (validClientId(d.giftClientId)) this.giftClientId = d.giftClientId;
    this.giftSeq = Number.isSafeInteger(d.giftSeq) && d.giftSeq >= 0 ? d.giftSeq : 0;
    this.giftPendings = {};
    for (const p of [...Object.values(d.giftPendings || {}), d.giftPending]) {
      if (!p || !validClientId(p.toClientId) || typeof p.item !== 'string' || !Number.isInteger(p.n) || p.n < 1 || p.n > GIFT_MAX) continue;
      const seq = Number(String(p.tx).slice(String(p.tx).lastIndexOf(':') + 1));
      if (Number.isSafeInteger(seq) && seq >= 1 && seq <= this.giftSeq && p.tx === `${this.giftClientId}:${seq}`) this.giftPendings[p.toClientId] ??= { ...p };
    }
    this.giftReceipts = Object.fromEntries(Object.entries(d.giftReceipts || {}).filter(([id, seq]) => validClientId(id) && Number.isSafeInteger(seq) && seq > 0));
    this.friends = (Array.isArray(d.friends) ? d.friends : []).filter((x) => typeof x === 'string' && x.length <= 12).slice(-FRIEND_MAX);
    this.day = d.day | 0; this.gifts = Math.max(0, d.gifts | 0);
    this.fives = (Array.isArray(d.fives) ? d.fives : []).filter((x) => typeof x === 'string').slice(0, FIVE_PER_DAY);
    this.stats = { ...this.stats, ...(d.stats || {}) };
  }
}

/** 받은 선물 검사: 아는 물건(catalog 에 있는 것)이고 1~5개일 때만 */
export function validGift(item, n, catalog) {
  return typeof item === 'string' && Object.prototype.hasOwnProperty.call(catalog, item) && Number.isInteger(n) && n >= 1 && n <= GIFT_MAX;
}

export const validClientId = (v) => typeof v === 'string' && /^[a-z0-9-]{16,64}$/.test(v);
