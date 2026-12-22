// 물건 목록이 길 때 종류별로 골라 보는 단추 (장터 팔기 · 주민 선물 · 친구 선물)
import { h } from './dom.js';
import { CROPS, PRODUCTS } from '../game/sim/crops.js';
import { ITEMS } from '../game/sim/items.js';

/** 물건 묶음 (가진 것이 많을 때만 단추로 골라 봄) */
export const SELL_CATS = [['all', '전체'], ['crop', '🥕 농작물'], ['ranch', '🥚 목장'], ['fish', '🐟 물고기'], ['bug', '🦋 곤충'], ['etc', '🏺 가공·기타']];
export const SELL_CHIPS_MIN = 12;
export function sellCat(k) {
  if (CROPS[k]) return 'crop';
  const c = ITEMS[k]?.cat;
  if (c === 'fish' || c === 'bug' || c === 'ranch') return c;
  if (c === 'rice' || c === 'fruit') return 'crop';
  return PRODUCTS[k] ? 'ranch' : 'etc';
}

/** 이 물건들에 단추가 필요하면 보여 줄 묶음, 아니면 null */
export function chipCats(keys) {
  if (keys.length <= SELL_CHIPS_MIN) return null;
  const have = new Set(keys.map(sellCat)), cats = SELL_CATS.filter(([id]) => id === 'all' || have.has(id));
  return cats.length > 2 ? cats : null;
}

/** 단추 줄. onPick(id) 은 고를 때마다 */
export function chipBar(cats, pick, onPick) {
  const bar = h('div', 'mk-chips');
  bar.setAttribute('role', 'group'); bar.setAttribute('aria-label', '종류별로 보기');
  for (const [id, label] of cats) {
    const b = h('button', id === pick ? 'on' : '', label);
    b.dataset.cat = id;
    b.setAttribute('aria-pressed', String(id === pick));
    b.onclick = () => onPick(id);
    bar.append(b);
  }
  return bar;
}

/** 이미 그린 목록 위에 붙이는 단추 줄: 고른 묶음만 남기고 나머지 줄을 숨김. list = [[물건, 요소]…] → 줄 또는 null */
export function filterBar(list, onClick) {
  const cats = chipCats(list.map(([k]) => k));
  if (!cats) return null;
  const bar = chipBar(cats, 'all', (id) => {
    onClick?.();
    for (const [k, e] of list) e.hidden = id !== 'all' && sellCat(k) !== id;
    for (const b of bar.children) { const on = b.dataset.cat === id; b.classList.toggle('on', on); b.setAttribute('aria-pressed', String(on)); }
  });
  return bar;
}
