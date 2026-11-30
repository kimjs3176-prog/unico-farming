// 농업기술 도감 (KOAT 체험관): 본부마다 기술 카드 3장. 부스 체험을 통과할 때마다 그 본부 카드가 한 장씩 열리고,
// 카드의 퀴즈를 맞히면 '익힘'. 18장을 모두 익히면 완성 보상 (three·DOM 없음, 테스트: tests/techbook.test.js)
// 내용은 sim/koat.js 의 본부 소개(koat.or.kr 조직도·주요사업)와 체험 게임에서 다룬 것만 씀
// 드론 방제 카드는 스마트팜 드론 방제 미니게임에서 별 1개 이상이어도 열림

// 카드마다 id·본부·그림·이름·퀴즈 정답 칸만 (설명·퀴즈 글은 techbook_text.js — 도감 창을 열 때 받음)
export const TECH_CARDS = [
  { id: 'patent', div: 'tech', icon: '🧾', name: '농식품 특허', answer: 0 },
  { id: 'transfer', div: 'tech', icon: '🤝', name: '기술이전', answer: 1 },
  { id: 'healing', div: 'tech', icon: '🌿', name: '치유농업', answer: 2 },
  { id: 'stages', div: 'venture', icon: '🌱', name: '창업 단계별 지원', answer: 0 },
  { id: 'center', div: 'venture', icon: '🏢', name: '농식품벤처창업센터', answer: 1 },
  { id: 'greenbio', div: 'venture', icon: '🧫', name: '그린바이오', answer: 2 },
  { id: 'sorting', div: 'seed', icon: '🌰', name: '종자 정선', answer: 0 },
  { id: 'inspect_seed', div: 'seed', icon: '🔍', name: '종자 품질검사', answer: 1 },
  { id: 'variety', div: 'seed', icon: '🍓', name: '신품종 보급', answer: 0 },
  { id: 'envctl', div: 'smart', icon: '🌡️', name: '스마트팜 환경 제어', answer: 2 },
  { id: 'testbed', div: 'smart', icon: '🏗️', name: '스마트팜 실증단지', answer: 0 },
  { id: 'drone', div: 'smart', icon: '🚁', name: '드론 방제', answer: 1 },
  { id: 'certify', div: 'machine', icon: '📋', name: '농기계 검정', answer: 2 },
  { id: 'rops', div: 'machine', icon: '🛡️', name: '전복보호구조(ROPS)', answer: 0 },
  { id: 'autonomous', div: 'machine', icon: '🤖', name: '자율주행 농기계 시험', answer: 1 },
  { id: 'soil', div: 'env', icon: '🧪', name: '토양 분석·적정 시비', answer: 2 },
  { id: 'paddy', div: 'env', icon: '💧', name: '논 물 관리', answer: 0 },
  { id: 'lowcarbon', div: 'env', icon: '🏷️', name: '저탄소 농축산물 인증', answer: 1 },
];
export const TECH_BY_ID = Object.fromEntries(TECH_CARDS.map((c) => [c.id, c]));
/** 처음 맞혔을 때 · 18장 모두 익혔을 때 보상 */
export const QUIZ_REWARD = { money: 40, xp: 20 };
export const TECH_COMPLETE = { money: 1500, xp: 300, decor: 'minisilo' };

export class TechBook {
  constructor() { this.unlocked = {}; this.mastered = {}; this.rewarded = false; }
  isOpen(id) { return !!this.unlocked[id]; }
  isMastered(id) { return !!this.mastered[id]; }
  get openCount() { return Object.keys(this.unlocked).length; }
  get masterCount() { return Object.keys(this.mastered).length; }
  get complete() { return this.masterCount === TECH_CARDS.length; }

  /** 이 카드를 엶 (없는 id·이미 열림이면 null) → 카드 */
  unlock(id) {
    if (!TECH_BY_ID[id] || this.unlocked[id]) return null;
    this.unlocked[id] = true;
    return TECH_BY_ID[id];
  }
  /** 그 본부 부스를 통과: 아직 안 열린 그 본부 카드 중 첫 장을 엶 (다 열렸으면 null) */
  unlockNext(div) {
    const c = TECH_CARDS.find((x) => x.div === div && !this.unlocked[x.id]);
    return c ? this.unlock(c.id) : null;
  }
  /**
   * 퀴즈 답하기 (열린 카드만) → { ok, first, reward } 또는 null(잠김·없는 카드)
   * 처음 맞혔을 때만 보상, 틀리면 다시 풀 수 있음
   */
  answer(id, pick) {
    const c = TECH_BY_ID[id];
    if (!c || !this.unlocked[id]) return null;
    const ok = pick === c.answer;
    const first = ok && !this.mastered[id];
    if (first) this.mastered[id] = true;
    return { ok, first, reward: first ? QUIZ_REWARD : null };
  }
  /** 18장 모두 익힘 보상 (한 번만) */
  claim() {
    if (!this.complete || this.rewarded) return null;
    this.rewarded = true;
    return TECH_COMPLETE;
  }
  toJSON() { return { unlocked: this.unlocked, mastered: this.mastered, rewarded: this.rewarded }; }
  load(d) {
    if (!d || typeof d !== 'object') return;
    const pick = (o) => Object.fromEntries(Object.keys(o && typeof o === 'object' ? o : {}).filter((k) => TECH_BY_ID[k]).map((k) => [k, true]));
    this.unlocked = pick(d.unlocked);
    this.mastered = Object.fromEntries(Object.keys(pick(d.mastered)).filter((k) => this.unlocked[k]).map((k) => [k, true]));
    this.rewarded = !!d.rewarded;
  }
}
