/** 퀘스트 / 레벨 / 업적 */
import { CROPS } from './crops.js';
import { ITEMS } from './items.js';
export const QUESTS = [
  { id: 'till1',     title: '첫 밭 갈기',          desc: '금빛 네모가 있는 밭으로 가서 E 를 눌러요', descTouch: '금빛 네모가 있는 밭으로 가서 그 칸을 톡 눌러요', event: 'till',     goal: 1, reward: { money: 30, xp: 20 } },
  { id: 'plant3',    title: '당근 심기',            desc: '갈아 둔 밭에 씨앗 3개를 심으세요',          event: 'plant',    goal: 3, reward: { money: 40, xp: 30 } },
  { id: 'water3',    title: '물 주기',              desc: '자라는 작물에 물을 3번 주세요',           event: 'water',    goal: 3, reward: { money: 30, xp: 25 } },
  { id: 'harvest5',  title: '첫 수확',              desc: '작물을 5개 수확하세요',                   event: 'harvest',  goal: 5, reward: { money: 80, xp: 60 } },
  { id: 'sell10',    title: '장터 거래',            desc: '장터에서 농산물 10개를 판매하세요',        event: 'sell',     goal: 10, reward: { money: 60, xp: 50 } },
  { id: 'tractor1',  title: '트랙터 운전 면허',     desc: '트랙터를 타고 쟁기를 내려 밭을 5칸 갈아 보세요',  event: 'tractor',  goal: 1, reward: { money: 120, xp: 80 } },
  { id: 'smart1',    title: '스마트팜 점검',        desc: '스마트팜 환경제어 미니게임을 완료하세요',  event: 'smartfarm', goal: 1, reward: { money: 120, xp: 80 } },
  { id: 'feed3',     title: '목장 돌보기',          desc: '동물에게 사료를 3번 주세요',              event: 'feed',     goal: 3, reward: { money: 50, xp: 40 } },
  { id: 'collect5',  title: '신선한 생산물',        desc: '달걀/우유/양털을 5개 모으세요',           event: 'collect',  goal: 5, reward: { money: 100, xp: 70 } },
  { id: 'rice1',     title: '첫 벼농사',            desc: '논을 갈고 물을 대고 모를 심으세요',        event: 'riceplant', goal: 1, reward: { money: 80, xp: 60 } },
  { id: 'riceharv',  title: '황금 들녘',            desc: '벼를 수확하고 탈곡해 쌀을 만드세요',        event: 'thresh',   goal: 1, reward: { money: 200, xp: 150 } },
  { id: 'fish1',     title: '첫 낚시',              desc: '연못에서 물고기를 낚으세요',               event: 'fish',     goal: 1, reward: { money: 50, xp: 40 } },
  { id: 'bug1',      title: '곤충 채집',            desc: '나비나 곤충을 잡아 보세요',                event: 'bug',      goal: 1, reward: { money: 40, xp: 30 } },
  { id: 'shake3',    title: '과일 나무',            desc: '과일 나무를 3번 흔들어 보세요',            event: 'shake',    goal: 3, reward: { money: 60, xp: 40 } },
  { id: 'friend2',   title: '이웃사촌',             desc: '주민 한 명과 하트 2개 친구가 되세요',       event: 'hearts',   goal: 2, reward: { money: 150, xp: 100 }, absolute: true },
  { id: 'book10',    title: '꼬마 박물학자',        desc: '도감에 물고기·곤충·과일을 모두 10종 등록하세요',                 event: 'book',     goal: 10, reward: { money: 300, xp: 200 }, absolute: true },
  { id: 'koat1',     title: 'KOAT 체험관 방문',      desc: '체험관 부스에서 체험해 첫 스탬프를 받으세요 (🏢 버튼)', descTouch: '왼쪽 아래 ☰ → 체험관으로 가서, 부스 하나를 체험하고 첫 스탬프를 받으세요', event: 'koatstamp', goal: 1, reward: { money: 100, xp: 60 } },
  { id: 'koat6',     title: 'KOAT 스탬프 투어',      desc: '6개 본부 체험 스탬프를 모두 모으세요',    event: 'koatall',  goal: 6, reward: { money: 300, xp: 200 }, absolute: true },
  { id: 'explore4',  title: '언덕 탐험가',          desc: '언덕 꼭대기 전망대 4곳을 모두 올라 보세요', event: 'lookout',  goal: 4, reward: { money: 250, xp: 180 }, absolute: true },
  { id: 'chest3',    title: '보물 사냥꾼',          desc: '언덕·숲 가장자리의 숨은 보물 상자 3개 열기', event: 'chest',    goal: 3, reward: { money: 150, xp: 120 } },
  { id: 'shoo5',     title: '농장 지킴이',          desc: '밭의 까마귀·목장의 여우와 늑대를 5번 쫓아내기', event: 'shoo', goal: 5, reward: { money: 150, xp: 120 } },
  { id: 'petfeed3',  title: '좋은 보호자',          desc: '반려견에게 간식이나 작물을 3번 먹이기',   event: 'petfeed', goal: 3, reward: { money: 80, xp: 60 } },
  { id: 'egg30',     title: '달걀 받기 달인',       desc: '달걀 받기 미니게임에서 한 번에 30점 이상', event: 'eggcatch', goal: 30, reward: { money: 150, xp: 120 }, absolute: true },
  { id: 'herd6',     title: '양치기 유니코',        desc: '양 몰이에서 6마리를 모두 우리에 넣기',     event: 'herd',     goal: 6, reward: { money: 200, xp: 150 }, absolute: true },
  { id: 'honey3',    title: '꿀벌 친구',            desc: '서쪽 들꽃 옆 벌통에서 꿀을 3번 거두기',    event: 'honey',    goal: 3, reward: { money: 120, xp: 90 } },
  { id: 'swim1',     title: '첨벙첨벙',            desc: '남서쪽 낚시터 호수에 들어가 헤엄쳐 보세요', event: 'swim',     goal: 1, reward: { money: 50, xp: 40 } },
  { id: 'lake1',     title: '낚시터 첫 손맛',      desc: '낚시터(부두 끝이나 물가)에서 물고기를 낚으세요', event: 'lakefish', goal: 1, reward: { money: 80, xp: 60 } },
  { id: 'weed2',     title: '호미질 김매기',        desc: '밭에 난 잡초를 호미로 2번 매 주세요',       event: 'weed',     goal: 2, reward: { money: 60, xp: 50 } },
  { id: 'dive3',     title: '물속 보물찾기',        desc: '호수의 반짝이는 곳에서 잠수해 보물 3번 찾기', event: 'dive',     goal: 3, reward: { money: 120, xp: 90 } },
  { id: 'fight3',    title: '손맛 장인',            desc: '낚시터에서 힘겨루기 끝에 큰 물고기 3마리 낚기', event: 'fightwin', goal: 3, reward: { money: 200, xp: 150 } },
  { id: 'lakereq',   title: '낚시꾼의 의뢰',        desc: '기록판의 오늘의 의뢰를 달성하고 낚시꾼에게 보고하기', event: 'lakereq', goal: 1, reward: { money: 150, xp: 120 } },
  { id: 'fert3',     title: '기름진 흙',            desc: '밭에 퇴비를 3번 주세요 (장터에서 사거나 퇴비통에서 만들기)', event: 'fert', goal: 3, reward: { money: 80, xp: 60 } },
  { id: 'star3',     title: '특상품 농부',          desc: '물·김매기·퇴비로 잘 돌봐 ⭐⭐⭐ 특상품을 수확하세요', event: 'star3', goal: 1, reward: { money: 120, xp: 90 } },
  { id: 'process2',  title: '장독대 장인',          desc: '밭 서쪽 장독대에서 가공품 2개 만들기 (김치·주스·잼)', event: 'process', goal: 2, reward: { money: 150, xp: 120 } },
  { id: 'order3',    title: '로컬푸드 납품',        desc: '주문 게시판의 주문을 3건 납품하세요',          event: 'order',    goal: 3, reward: { money: 200, xp: 150 } },
  { id: 'fest1',     title: '계절 축제',            desc: '계절마다 마지막 날(7일째) 열리는 계절 축제를 맞이하세요',  event: 'festival', goal: 1, reward: { money: 120, xp: 80 } },
  { id: 'sleep1',    title: '첫 단잠',              desc: '저녁 6시 이후 유니코 집 침대에서 잠을 자 보세요',  event: 'sleep',    goal: 1, reward: { money: 80, xp: 60 } },
  { id: 'greet1',    title: '반가워요',             desc: '다른 플레이어 가까이에서 E → 👋 인사하기',          descTouch: '다른 플레이어 가까이에서 👋 인사 버튼 → 👋 인사하기', event: 'greet',    goal: 1, reward: { money: 60, xp: 50 } },
  { id: 'five3',     title: '하이파이브 세 번',     desc: '다른 플레이어와 하이파이브를 3번 하세요',            event: 'highfive', goal: 3, reward: { money: 150, xp: 120 } },
  { id: 'friend1',   title: '첫 친구',              desc: '다른 플레이어와 친구가 되세요 (⭐ 친구 추가)',       event: 'friend',   goal: 1, absolute: true, reward: { money: 120, xp: 100 } },
  { id: 'decor1',    title: '첫 꾸미기',            desc: '🪑 꾸미기에서 소품을 하나 골라 농장에 놓아 보세요',  event: 'decor',    goal: 1, absolute: true, reward: { money: 80, xp: 60 } },
  { id: 'decor10',   title: '꾸미기 장인',          desc: '농장에 꾸미기 소품을 10개 놓으세요',                event: 'decor',    goal: 10, absolute: true, reward: { money: 400, xp: 300 } },
  { id: 'cos1',      title: '첫 코스튬',            desc: '장터 👗 의상 탭에서 코스튬을 하나 사 입어 보세요', event: 'costume',  goal: 1, absolute: true, reward: { money: 100, xp: 80 } },
  { id: 'cos4',      title: '옷장 수집가',          desc: '코스튬을 4벌 모으세요 (체험관 조끼·축제 한복 포함)', event: 'costume', goal: 4, absolute: true, reward: { money: 600, xp: 400 } },
  { id: 'home2',     title: '더 넓은 집',           desc: '유니코 집을 아늑한 집으로 넓히세요',              event: 'homeup',   goal: 1, reward: { money: 200, xp: 150 } },
  { id: 'build1',    title: '첫 건물',              desc: '서쪽 새 마을 부지에 건물을 하나 지어 완공하세요',  event: 'built',    goal: 1, reward: { money: 150, xp: 120 } },
  { id: 'build5',    title: '우리 마을',            desc: '새 마을 부지에 건물 5채를 모두 지으세요',          event: 'built',    goal: 5, reward: { money: 800, xp: 500 } },
  { id: 'giant1',    title: '대왕 작물',            desc: '아주 가끔 열리는 대왕 작물을 수확하세요 (퇴비 주면 확률 ↑)', event: 'giant', goal: 1, reward: { money: 300, xp: 200 } },
  { id: 'care5',     title: '다정한 목장지기',      desc: '목장 동물을 빗질하거나 쓰다듬어 주기 5번',     event: 'animalcare', goal: 5, reward: { money: 80, xp: 60 } },
  { id: 'heart3',    title: '단짝 가축',            desc: '목장 동물 한 마리와 하트 3개 만들기',          event: 'animalheart', goal: 3, reward: { money: 150, xp: 120 }, absolute: true },
  { id: 'buyanimal', title: '새 식구',              desc: '축사 앞 우리 목장에서 새끼 가축 들이기',       event: 'buyanimal', goal: 1, reward: { money: 100, xp: 80 } },
  { id: 'rprocess2', title: '치즈 공방 견습생',      desc: '목장 가공소에서 치즈·털실 같은 가공품 2개 만들기', event: 'rprocess', goal: 2, reward: { money: 150, xp: 120 } },
  { id: 'rgold1',    title: '목장의 보물',          desc: '하트 4개 동물에게서 황금 달걀 같은 특별한 생산물 받기', event: 'rgold', goal: 1, reward: { money: 250, xp: 180 } },
  { id: 'rich',      title: '천 코인 농부',         desc: '보유 금액 1,000 코인 달성',               event: 'money',    goal: 1000, reward: { money: 200, xp: 150 }, absolute: true },
  { id: 'plow30',    title: '밭갈이 달인',          desc: '트랙터를 한 번 타고 밭을 30칸 이상 갈기',   event: 'plowbest', goal: 30, reward: { money: 250, xp: 200 }, absolute: true },
  { id: 'ride5',     title: '마을 드라이브',        desc: '트랙터·자전거·농장 카트 같은 마을 탈것에 5번 타 보세요', event: 'ride', goal: 5, reward: { money: 60, xp: 40 } },
  // 첫 장(첫 농사)의 마지막: 첫 수확(당근 6개 안팎)으로 끝낼 수 있게 3개
  { id: 'sell3',     title: '첫 장터 거래',        desc: '장터 여우에게 농산물 3개를 팔아 보세요',  event: 'sell',     goal: 3, reward: { money: 40, xp: 30 } },
];

export const LEVELS = [0, 100, 250, 500, 900, 1500, 2400, 3600, 5200, 7500];

/** 행동 경험치 (퀘스트 말고 평소 놀이에서): 이벤트마다 한 번 */
export const ACTION_XP = { thresh: 15, order: 10, vreq: 10 };
/** 물고기·곤충 희귀도(1~4)별 경험치, 아이템을 모르면 FLAT_CATCH */
export const CATCH_XP = [0, 3, 6, 12, 25];
export const FLAT_CATCH = 3;
/** 미니게임 별 하나당 · 하루에 게임마다 경험치를 주는 판 수 */
export const MG_XP_PER_STAR = 10;
export const MG_DAILY = 3;

/** 작물 하나 수확 경험치: 오래 자라는 작물일수록 (당근 2 · 옥수수 6) */
export const harvestXp = (crop) => Math.max(1, Math.round((CROPS[crop]?.growTime ?? 30) / 30));

/**
 * 행동 하나의 경험치 (미니게임 하루 제한·자동 진행 반감은 부르는 쪽에서)
 * key: 작물 id (수확) · 아이템 id (물고기·곤충) · 별 수 (mgstars 의 amount)
 */
export function actionXp(event, amount = 1, key = null) {
  const n = Math.max(0, Number(amount) || 0);
  switch (event) {
    case 'harvest': return key && CROPS[key] ? harvestXp(key) * n : n;
    case 'fish': case 'bug': { // 낚시터는 'fish' 와 'lakefish' 가 함께 오므로 'fish' 에서만
      const r = key && ITEMS[key]?.rarity;
      return r ? CATCH_XP[Math.min(4, Math.max(1, r))] : FLAT_CATCH;
    }
    case 'mgstars': return Math.min(3, Math.floor(n)) * MG_XP_PER_STAR;
    default: return (ACTION_XP[event] || 0) * (n > 0 ? 1 : 0);
  }
}

export class Quests {
  constructor() {
    this.progress = {}; // id -> count
    this.claimed = {};
    this.xp = 0;
    this.listeners = [];
  }

  on(fn) { this.listeners.push(fn); }

  get level() {
    let lv = 1;
    for (let i = 1; i < LEVELS.length; i++) if (this.xp >= LEVELS[i]) lv = i + 1;
    return lv;
  }
  get nextXp() { return LEVELS[Math.min(this.level, LEVELS.length - 1)]; }
  /** 최고 레벨인가 */
  get maxed() { return this.level >= LEVELS.length; }

  /**
   * 경험치 더하기 (모든 경험치는 여기로): { levelUp, from, to, level } — 한 번에 여러 레벨도
   * n 이 0 이하·숫자가 아니면 바뀌지 않음
   */
  gainXp(n) {
    const from = this.level;
    const v = Math.round(Number(n));
    if (Number.isFinite(v) && v > 0) this.xp += v;
    const to = this.level;
    return { levelUp: to > from, from, to, level: to };
  }

  /** 게임 이벤트 보고 */
  report(event, amount = 1) {
    const done = [];
    for (const q of QUESTS) {
      if (q.event !== event || this.claimed[q.id]) continue;
      const before = this.progress[q.id] || 0;
      this.progress[q.id] = q.absolute ? Math.max(before, amount) : before + amount;
      if (before < q.goal && this.progress[q.id] >= q.goal) done.push(q);
    }
    return done;
  }

  isComplete(q) { return (this.progress[q.id] || 0) >= q.goal; }

  claim(id) {
    const q = QUESTS.find((x) => x.id === id);
    if (!q || this.claimed[id] || !this.isComplete(q)) return null;
    this.claimed[id] = true;
    const r = this.gainXp(q.reward.xp);
    return { reward: q.reward, levelUp: r.levelUp, level: r.level, from: r.from };
  }

  /** 활성 퀘스트(미수령) 목록, 완료된 것 우선 */
  active() {
    return QUESTS.filter((q) => !this.claimed[q.id]).map((q) => ({ ...q, count: Math.min(q.goal, this.progress[q.id] || 0), complete: this.isComplete(q) }))
      .sort((a, b) => Number(b.complete) - Number(a.complete));
  }

  toJSON() { return { progress: this.progress, claimed: this.claimed, xp: this.xp }; }
  load(d) {
    if (!d) return;
    Object.assign(this, { progress: d.progress || {}, claimed: d.claimed || {}, xp: d.xp || 0 });
    // 첫 장터 거래(나중에 생김): 이미 3개 넘게 판 저장은 다 한 것으로
    if (!this.progress.sell3 && (this.progress.sell10 || 0) >= 3) this.progress.sell3 = 3;
  }
}
