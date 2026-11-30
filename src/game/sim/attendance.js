// 출석 도장: 실제 날짜(한국 시간) 하루 첫 접속마다 도장 하나 + 선물. 7일 연속이면 특별 꾸미기 소품 (three·DOM 없음, 테스트: tests/attendance.test.js)
// - 하루라도 빠지면 연속은 1일째부터 다시 (모은 도장 수 total 은 그대로)
// - 7일째 소품은 차례대로 돌아감 (몇 번째 7일 완주인지 rounds 로)
// - 기기 시계를 뒤로 돌려도 도장을 다시 받지 못함 (마지막 날보다 이른 날은 무시)

/** 한국 시간(UTC+9) 날짜 'YYYY-MM-DD' */
export function kstDay(date = new Date()) {
  const t = new Date(date.getTime() + 9 * 3600 * 1000);
  return t.toISOString().slice(0, 10);
}

/** 두 날짜 사이 날 수 (b − a) */
export function daysBetween(a, b) {
  const p = (s) => Date.UTC(+s.slice(0, 4), +s.slice(5, 7) - 1, +s.slice(8, 10));
  return Math.round((p(b) - p(a)) / 86400000);
}

export const STREAK_DAYS = 7;
/** 1~7일째 선물 (7일째는 코인 + 특별 소품) */
export const DAY_GIFTS = [
  { money: 100 },
  { seed: 'strawberry', n: 5 },
  { item: 'compost', n: 3 },
  { money: 200 },
  { item: 'pet_treat', n: 3 },
  { item: 'bait', n: 5 },
  { money: 500, decor: true },
];
/** 7일 완주 소품 (차례대로, 다 돌면 처음부터) — 장터에서 비싼 '특별' 꾸미기 */
export const STREAK_DECOR = ['goldlamp', 'cherry', 'hive', 'willow', 'bluepine', 'fruittree'];

export class Attendance {
  constructor() { this.last = null; this.streak = 0; this.total = 0; this.rounds = 0; }

  /** 오늘 도장을 이미 받았는가 */
  doneOn(day) { return this.last === day; }

  /**
   * 오늘(day: 'YYYY-MM-DD') 첫 접속 도장 → { streak, slot(0~6), gift, decor? } 또는 null(이미 받음·시계를 뒤로 돌림)
   * gift 는 DAY_GIFTS 한 칸 (화면 쪽이 economy 메서드로 넣음)
   */
  checkIn(day) {
    if (typeof day !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(day)) return null;
    if (this.last) {
      const gap = daysBetween(this.last, day);
      if (gap <= 0) return null;
      this.streak = gap === 1 && this.streak < STREAK_DAYS ? this.streak + 1 : 1;
    } else this.streak = 1;
    this.last = day;
    this.total++;
    const slot = this.streak - 1, gift = DAY_GIFTS[slot];
    const out = { streak: this.streak, slot, gift };
    if (gift.decor) { out.decor = STREAK_DECOR[this.rounds % STREAK_DECOR.length]; this.rounds++; }
    return out;
  }

  /** 도장판에 보일 칸: 오늘 받았으면 그 칸까지, 아니면 내일 받을 칸 앞까지 채움 */
  board(day) {
    const gap = this.last ? daysBetween(this.last, day) : 99;
    const filled = gap === 0 ? this.streak : gap === 1 && this.streak < STREAK_DAYS ? this.streak : 0;
    return DAY_GIFTS.map((g, i) => ({ ...g, i, got: i < filled, today: gap === 0 && i === this.streak - 1 }));
  }

  toJSON() { return { last: this.last, streak: this.streak, total: this.total, rounds: this.rounds }; }
  load(d) {
    if (!d || typeof d !== 'object') return;
    this.last = typeof d.last === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(d.last) ? d.last : null;
    this.streak = Math.max(0, Math.min(STREAK_DAYS, d.streak | 0));
    this.total = Math.max(0, d.total | 0);
    this.rounds = Math.max(0, d.rounds | 0);
  }
}
