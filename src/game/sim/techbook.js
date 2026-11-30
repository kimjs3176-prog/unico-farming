// 농업기술 도감 (KOAT 체험관): 본부마다 기술 카드 3장. 부스 체험을 통과할 때마다 그 본부 카드가 한 장씩 열리고,
// 카드의 퀴즈를 맞히면 '익힘'. 18장을 모두 익히면 완성 보상 (three·DOM 없음, 테스트: tests/techbook.test.js)
// 내용은 sim/koat.js 의 본부 소개(koat.or.kr 조직도·주요사업)와 체험 게임에서 다룬 것만 씀
// 드론 방제 카드는 스마트팜 드론 방제 미니게임에서 별 1개 이상이어도 열림

export const TECH_CARDS = [
  // 기술사업본부
  { id: 'patent', div: 'tech', icon: '🧾', name: '농식품 특허', desc: '새 기술을 특허로 등록하면 정해진 기간 동안 발명한 사람이 그 기술을 독점해서 쓸 권리를 가져요. 그래서 연구 성과를 안심하고 사업으로 키울 수 있어요.',
    quiz: { q: '특허가 하는 일은 무엇일까요?', options: ['발명한 기술을 정해진 기간 독점해서 쓸 권리를 줘요', '농산물 값을 정해 줘요', '날씨를 미리 알려 줘요'], answer: 0 } },
  { id: 'transfer', div: 'tech', icon: '🤝', name: '기술이전', desc: '연구기관이 만든 기술을 기업이 쓸 수 있게 넘겨주는 일이에요. 기업은 계약을 맺고 기술료를 내며 그 기술로 제품을 만들어요.',
    quiz: { q: '기술이전이란 무엇일까요?', options: ['농기계를 다른 밭으로 옮기는 일', '연구기관의 기술을 기업이 쓸 수 있게 넘겨주는 일', '씨앗을 다른 나라에 파는 일'], answer: 1 } },
  { id: 'healing', div: 'tech', icon: '🌿', name: '치유농업', desc: '농장과 농촌의 자원, 농사짓는 활동을 이용해 사람들의 몸과 마음의 건강을 돕는 일이에요. 기술사업본부 사업지원팀에 치유농업지원센터가 있어요.',
    quiz: { q: '치유농업은 무엇을 돕나요?', options: ['병든 작물을 고쳐요', '가축에게 예방주사를 놓아요', '농업 활동으로 사람의 몸과 마음 건강을 도와요'], answer: 2 } },
  // 벤처창업본부
  { id: 'stages', div: 'venture', icon: '🌱', name: '창업 단계별 지원', desc: '예비창업 → 창업 → 성장으로 갈수록 필요한 도움이 달라요. 처음엔 아이디어 발굴·교육, 다음엔 현장 보육·멘토링, 성장 단계엔 판로개척과 투자유치가 필요해요.',
    quiz: { q: '제품은 좋은데 팔 곳과 투자금이 부족한 성장 단계 기업에게 알맞은 지원은?', options: ['판로개척·투자유치 지원', '창업 기초 교육', '아이디어 경진대회'], answer: 0 } },
  { id: 'center', div: 'venture', icon: '🏢', name: '농식품벤처창업센터', desc: '지역마다 있는 농식품벤처창업센터에서 농식품 창업기업에 기술·자금·판로를 한 번에(원스톱) 지원해요.',
    quiz: { q: '농식품벤처창업센터가 하는 일은?', options: ['농산물 경매를 열어요', '창업기업에 기술·자금·판로를 한 번에 지원해요', '농기계를 고쳐 줘요'], answer: 1 } },
  { id: 'greenbio', div: 'venture', icon: '🧫', name: '그린바이오', desc: '미생물·곤충·식물 같은 생명 소재로 식품·사료·소재 등 새로운 제품을 만드는 산업이에요. 그린바이오 창업 생태계를 키우는 팀이 따로 있어요.',
    quiz: { q: '그린바이오에서 쓰는 생명 소재가 아닌 것은?', options: ['미생물', '곤충', '석유'], answer: 2 } },
  // 종자사업본부
  { id: 'sorting', div: 'seed', icon: '🌰', name: '종자 정선', desc: '깨진 씨, 병든 씨, 돌 같은 이물질, 잡초 씨를 골라내고 좋은 씨만 남기는 과정이에요. 종자종합처리센터에서 정선·검사·소독을 거쳐 보급종을 공급해요.',
    quiz: { q: '정선할 때 골라내지 않고 남겨야 하는 것은?', options: ['알차고 건강한 씨앗', '병든 씨앗', '잡초 씨'], answer: 0 } },
  { id: 'inspect_seed', div: 'seed', icon: '🔍', name: '종자 품질검사', desc: '싹이 잘 트는지(발아), 다른 씨가 섞이지 않았는지 등을 검사해 품질 기준에 맞는 종자만 농가로 보내요.',
    quiz: { q: '종자 품질검사를 하는 까닭은?', options: ['씨앗 값을 올리려고', '품질 기준에 맞는 좋은 종자만 보급하려고', '씨앗 색을 바꾸려고'], answer: 1 } },
  { id: 'variety', div: 'seed', icon: '🍓', name: '신품종 보급', desc: '맛·수확량·병에 견디는 힘이 좋은 새 품종이 나오면 농가가 빨리 쓸 수 있게 보급해요.',
    quiz: { q: '유망한 신품종을 빨리 보급하면 좋은 점은?', options: ['좋은 품종을 농가가 일찍 쓸 수 있어요', '씨앗 종류가 줄어요', '농사가 더 어려워져요'], answer: 0 } },
  // 스마트농업본부
  { id: 'envctl', div: 'smart', icon: '🌡️', name: '스마트팜 환경 제어', desc: '센서로 온실의 온도·습도·CO₂ 를 재고, 난방·환기·분무·CO₂ 공급을 조절해 작물이 자라기 좋은 범위로 맞춰요.',
    quiz: { q: '온실에 CO₂ 를 공급하는 까닭은?', options: ['해충을 쫓으려고', '물을 아끼려고', '작물의 광합성을 도우려고'], answer: 2 } },
  { id: 'testbed', div: 'smart', icon: '🏗️', name: '스마트팜 실증단지', desc: '김제·상주 스마트팜 실증단지에서는 기업이 만든 스마트팜 기자재와 기술을 실제 온실에서 시험해 성능을 확인해요.',
    quiz: { q: '스마트팜 실증단지에서 하는 일은?', options: ['새 스마트팜 기술을 실제 온실에서 시험해요', '농산물을 팔아요', '종자를 정선해요'], answer: 0 } },
  { id: 'drone', div: 'smart', icon: '🚁', name: '드론 방제', desc: '드론으로 병해충이 생긴 곳을 찾아 약을 뿌려요. 필요한 곳에만 정확히 뿌리면 일손과 약을 아낄 수 있어요. (스마트팜의 드론 방제 미니게임으로도 열려요)',
    quiz: { q: '드론 방제를 잘하는 방법은?', options: ['밭 전체에 약을 두 배로 뿌려요', '병해충이 생긴 곳에만 정확히 뿌려요', '비 오는 날에만 날려요'], answer: 1 } },
  // 농기계검정본부
  { id: 'certify', div: 'machine', icon: '📋', name: '농기계 검정', desc: '농기계가 안전·성능 기준에 맞는지 시험하고 적합·부적합을 판정해요. 기준을 통과한 농기계가 현장에 나가요.',
    quiz: { q: '농기계 검정을 하는 까닭은?', options: ['농기계 색을 정하려고', '농기계 값을 올리려고', '안전하고 성능 좋은 농기계만 쓰이게 하려고'], answer: 2 } },
  { id: 'rops', div: 'machine', icon: '🛡️', name: '전복보호구조(ROPS)', desc: '트랙터가 넘어질 때 운전석 둘레의 튼튼한 틀이 운전자를 보호해요. 검정에서는 이 틀이 얼마나 변형되는지 재요.',
    quiz: { q: '전복보호구조(ROPS)는 무엇을 막아 주나요?', options: ['트랙터가 넘어질 때 운전자가 다치는 것', '엔진이 뜨거워지는 것', '타이어가 터지는 것'], answer: 0 } },
  { id: 'autonomous', div: 'machine', icon: '🤖', name: '자율주행 농기계 시험', desc: '자율주행 농기계가 정해진 경로를 얼마나 정확히 따라가는지(경로 오차) 같은 성능을 시험해요.',
    quiz: { q: '자율주행 농기계 시험에서 재는 것은?', options: ['운전자의 키', '정해진 경로에서 벗어난 정도', '바퀴 색깔'], answer: 1 } },
  // 농업환경분석본부
  { id: 'soil', div: 'env', icon: '🧪', name: '토양 분석·적정 시비', desc: '흙의 성분을 분석해 필요한 만큼만 비료를 주면 낭비를 줄이고, 질소비료가 많을 때 나오는 아산화질소도 줄일 수 있어요.',
    quiz: { q: '토양을 분석하고 비료를 적정량만 주면 좋은 점은?', options: ['물을 안 줘도 돼요', '비료를 두 배로 줄 수 있어요', '낭비와 온실가스(아산화질소)를 줄여요'], answer: 2 } },
  { id: 'paddy', div: 'env', icon: '💧', name: '논 물 관리', desc: '논에 물을 늘 깊게 가둬 두면 메탄이 많이 나와요. 중간에 물을 떼고 얕게 걸러 대면 메탄을 줄일 수 있어요.',
    quiz: { q: '논 중간 물떼기로 줄일 수 있는 온실가스는?', options: ['메탄', '산소', '수증기'], answer: 0 } },
  { id: 'lowcarbon', div: 'env', icon: '🏷️', name: '저탄소 농축산물 인증', desc: '온실가스를 줄이는 방법으로 농사지어 생산한 농축산물에 주는 인증이에요. 농업환경분석본부 기후변화대응팀이 운영해요.',
    quiz: { q: '저탄소 농축산물 인증을 받으려면?', options: ['포장을 크게 해요', '온실가스를 줄이는 방법으로 생산해요', '먼 나라에서 들여와요'], answer: 1 } },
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
    const ok = pick === c.quiz.answer;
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
