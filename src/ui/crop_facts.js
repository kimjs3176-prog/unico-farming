// 씨앗 정보: 지금 계절에 실제로 걸리는 시간·오늘 값 (장터 씨앗 줄·씨앗 고르기·가방 설명, 테스트: tests/midgame.test.js)
import { CROPS, totalYield } from '../game/sim/crops.js';

/** → { sec: 물을 준 밭에서 걸리는 초, price: 오늘 값, arrow: '▲'|'▼'|'', slow: 겨울이라 느림, inSeason, total: 한 포기에서 모두 몇 개 } */
export function cropFacts(g, k) {
  const c = CROPS[k], sim = g.farm?.sim, s = g.season?.cur;
  const mult = (sim?.growthMult?.(k) ?? 1) * (sim?.buildMult ?? 1);
  const price = g.economy?.sellPrice?.(k) ?? c.basePrice;
  return {
    sec: Math.max(1, Math.round(c.growTime / mult)), price, arrow: price > c.basePrice ? '▲' : price < c.basePrice ? '▼' : '',
    slow: (s?.growth ?? 1) < 1, inSeason: !!s?.crops?.includes(k), total: totalYield(c),
  };
}
