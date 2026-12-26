/**
 * 확장 외곽 구역(동쪽 숲길·남동쪽 들꽃 들판) 계절 채집 규칙 (three·DOM 없음)
 * - 하루에 한 번 채집 가능, 다음 날 다시 자람
 * - 계절마다 다른 야생 채집물과 보상(코인 + 제철 씨앗/과일/소모품)
 */

export const FORAGE_XP = 8;

/** 확장 외곽 채집 자리 6곳 (반경 40~51m, 산책로·숲 공터 주변) */
export const FORAGE_SPOTS = [
  { id: 'f1', x: 44.5, z: 8 },
  { id: 'f2', x: 45.5, z: -6 },
  { id: 'f3', x: 43, z: -17 },
  { id: 'f4', x: 4, z: 46 },
  { id: 'f5', x: 16, z: 45.5 },
  { id: 'f6', x: 35, z: 39 },
];

/** 계절별 채집물 외형·이름·보상 후보 */
export const SEASON_FORAGE = {
  spring: {
    label: '봄나물', emoji: '🌿', color: 0x68c456, accent: 0xffb3cf,
    drops: [{ seed: 'strawberry', n: 1, coins: 30 }, { item: 'compost', n: 1, coins: 25 }],
  },
  summer: {
    label: '야생 열매', emoji: '🍑', color: 0x4ca64c, accent: 0xf27d52,
    drops: [{ item: 'fruit_peach', n: 1, coins: 35 }, { seed: 'corn', n: 1, coins: 30 }],
  },
  autumn: {
    label: '가을 버섯', emoji: '🍄', color: 0xd98236, accent: 0xfff0d4,
    drops: [{ item: 'fruit_apple', n: 1, coins: 40 }, { item: 'fruit_pear', n: 1, coins: 35 }],
  },
  winter: {
    label: '겨울 솔방울', emoji: '✨', color: 0x8ecae6, accent: 0xf0f7ff,
    drops: [{ item: 'fruit_persimmon', n: 1, coins: 45 }, { item: 'pet_treat', n: 2, coins: 35 }],
  },
};

const SPOT_IDS = new Set(FORAGE_SPOTS.map((s) => s.id));

export class ForageSim {
  constructor(rng = Math.random) {
    this.rng = rng;
    this.picked = {}; // spot id -> 채집한 날(day)
  }

  available(id, day) {
    return SPOT_IDS.has(id) && this.picked[id] !== day;
  }

  /** 채집 시도: 오늘 아직 안 땄으면 기록하고 보상 반환, 아니면 null */
  pick(id, day, seasonId = 'spring') {
    if (!this.available(id, day)) return null;
    this.picked[id] = day;
    const spec = SEASON_FORAGE[seasonId] || SEASON_FORAGE.spring;
    const drop = spec.drops[Math.floor(this.rng() * spec.drops.length) % spec.drops.length];
    return { id, label: spec.label, emoji: spec.emoji, color: spec.accent, ...drop };
  }

  toJSON() { return { ...this.picked }; }

  load(data) {
    this.picked = {};
    if (!data || typeof data !== 'object') return;
    for (const id of SPOT_IDS) {
      const d = data[id];
      if (Number.isSafeInteger(d) && d >= 1) this.picked[id] = d;
    }
  }
}
