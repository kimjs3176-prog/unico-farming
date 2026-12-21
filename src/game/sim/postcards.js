// 계절 풍경 수첩: 게임 날짜의 계절과 전망대 조합을 한 번씩 기록한다.
import { HILLS } from '../terrain.js';
import { SEASONS, seasonOf } from './season.js';

export const POSTCARD_TOTAL = HILLS.length * SEASONS.length;
const HILL_IDS = new Set(HILLS.map(({ id }) => id));
const keys = HILLS.flatMap(h => SEASONS.map(s => `${h.id}:${s.id}`));

export class Postcards {
  constructor() { this.days = {}; }

  record(hill, day) {
    if (!HILL_IDS.has(hill) || !Number.isSafeInteger(day) || day < 1) return false;
    const key = `${hill}:${seasonOf(day).id}`;
    if (this.days[key]) return false;
    this.days[key] = day;
    return true;
  }

  date(hill, season) { return this.days[`${hill}:${season}`] ?? null; }
  get count() { return Object.keys(this.days).length; }
  toJSON() { return { ...this.days }; }

  load(data) {
    this.days = {};
    for (const key of keys) {
      const day = data?.[key];
      if (Number.isSafeInteger(day) && day >= 1 && key.endsWith(`:${seasonOf(day).id}`)) this.days[key] = day;
    }
  }
}
