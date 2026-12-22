// 오늘 주문서(아직 안 낸 것)·주민 부탁(받아 둔 것)에 필요한 물건 (장터·가방이 표시, 테스트: tests/play_fixes.test.js)

/** → Map(물건 id → { order: 주문 개수, favor: 부탁 개수 }) */
export function wantedGoods(g) {
  const day = g.world?.day, want = new Map();
  const add = (k, key, n) => { const w = want.get(k) || { order: 0, favor: 0 }; w[key] += n; want.set(k, w); };
  for (const o of g.farmcraft?.orders?.today?.(day, g.quests?.level, g.farmcraft.farmLevel) || []) if (!o.done) add(o.item, 'order', o.n);
  for (const s of Object.values(g.villagers?.state || {})) if (s.request?.day === day && !s.request.done) add(s.request.item, 'favor', s.request.n);
  return want;
}

/** 그중 가방에 있는 물건 id */
export const neededGoods = (g) => [...wantedGoods(g).keys()].filter((k) => g.economy.count(k) > 0);

/** 오늘 주문·부탁에 쓸 몫을 빼고 팔아도 되는 수 (want: wantedGoods 결과) */
export function spareOf(want, k, have) { const w = want.get(k); return Math.max(0, have - (w ? w.order + w.favor : 0)); }

/** '주문 5개 · 부탁 2개' (필요 없으면 빈 글자) */
export const needText = (w) => (w ? [w.order && `주문 ${w.order}개`, w.favor && `부탁 ${w.favor}개`].filter(Boolean).join(' · ') : '');
