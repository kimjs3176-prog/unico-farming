/**
 * 아침 알림 묶기 (테스트: tests/midgame.test.js)
 *  - 어제 번 돈: 누적 수입(economy.stats.earned)에서 지난 아침 기준(flags.dayEarned)을 뺀 값
 *  - 밤사이 들어온 것(우편함·풍차·정자)은 한 장으로
 */

/** 지난 아침 뒤로 번 돈 (기준이 없는 예전 저장이면 0) */
export function earnedSince(stats, flags) {
  const base = flags?.dayEarned;
  return Number.isFinite(base) ? Math.max(0, (stats?.earned || 0) - base) : 0;
}

/** 오늘 아침을 새 기준으로 (아침 선물을 받은 뒤 부름 → 선물은 번 돈에 안 들어감) */
export function markMorning(stats, flags) { if (flags) flags.dayEarned = stats?.earned || 0; }

/** 밤사이 들어온 것 글 목록 → 알림 한 장 (없으면 null) */
export function overnightText(lines) {
  const list = (lines || []).filter(Boolean);
  return list.length ? `🎁 밤사이 들어온 것: ${list.join(' · ')}` : null;
}
