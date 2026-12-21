import { h, esc } from '../dom.js';
import { HILLS } from '../../game/terrain.js';
import { SEASONS, seasonOf } from '../../game/sim/season.js';
import { POSTCARD_TOTAL } from '../../game/sim/postcards.js';

const HINTS = {
  sunrise: '마을 북서쪽 · 스마트팜에서 북서쪽으로',
  wind: '마을 남서쪽 · 호수 서쪽 능선',
  meadow: '마을 남쪽 · 트랙터 밭에서 남쪽으로',
  west: '마을 서쪽 · 스마트팜 남서쪽 능선',
};
const PALETTES = {
  spring: ['#f7c8d7', '#ffefa7', '#98b580', '#5d9976', '#f68eaa'],
  summer: ['#9be1dd', '#fff4ad', '#65a088', '#24775c', '#fcd96f'],
  autumn: ['#ffd0a0', '#fff2b3', '#ba865d', '#8d5447', '#e6964e'],
  winter: ['#b9d4ed', '#fff3d8', '#7f9fba', '#6386ad', '#f1fbff'],
};
const SHAPES = {
  sunrise: ['M0 75 51 36 84 67 139 43 220 79V105H0Z', 'M0 93Q41 54 91 75T220 93V105H0Z', 61, 31],
  wind: ['M0 87 64 48 89 61 153 34 220 73V105H0Z', 'M0 73Q40 64 89 86T220 85V105H0Z', 169, 27],
  meadow: ['M0 74Q54 38 104 65T220 70V105H0Z', 'M0 87Q70 84 132 67T220 82V105H0Z', 111, 31],
  west: ['M0 44 35 48 91 69 158 51 220 73V105H0Z', 'M0 77Q63 62 104 88T220 79V105H0Z', 184, 46],
};

/** 계절 팔레트 × 장소별 실루엣: 텍스트·다운로드 없이 그리는 수집 엽서. */
export function postcardArt(id, season) {
  const [sky, sun, far, near, accent] = PALETTES[season];
  const [back, front, x, y] = SHAPES[id];
  const dust = [[21, 81], [33, 91], [113, 85], [141, 93], [164, 87], [196, 94]];
  const landmark = id === 'wind'
    ? '<path d="M157 57h26m-15-10h23m-4 18h19" fill="none" stroke="#fff8df" stroke-width="2" stroke-linecap="round" opacity=".8"/>'
    : id === 'sunrise' ? '<path d="M21 50h20m-9-6h19m84 0h24" fill="none" stroke="#fff8df" stroke-width="2" stroke-linecap="round" opacity=".62"/>'
      : id === 'meadow' ? '<path d="M25 105c42-22 76-15 93-33" fill="none" stroke="#fff1c6" stroke-width="5" opacity=".6"/>'
        : '<path d="M0 90q48-9 85-2t135 0m-183 7 39 2m45-1 44-2" fill="none" stroke="#fff8df" stroke-width="2" opacity=".54"/>';
  return `<svg viewBox="0 0 220 105" aria-hidden="true" focusable="false"><path d="M0 0h220v105H0Z" fill="${sky}"/><circle cx="${x}" cy="${y}" r="15" fill="${sun}"/><path d="${back}" fill="${far}"/><path d="${front}" fill="${near}"/>${landmark}${dust.map(([a,b]) => `<circle cx="${a}" cy="${b}" r="2.4" fill="${accent}" />`).join('')}</svg>`;
}

export function postcardsPanel(game, seasonId) {
  const p = h('div', 'qrows postcard-book');
  const book = game.explore.postcards, today = seasonOf(game.world.day);
  const tabs = h('div', 'postcard-seasons');
  tabs.setAttribute('role', 'group');
  tabs.setAttribute('aria-label', '엽서 계절 선택');
  const heading = h('h3', 'qhead', `💌 사계절 풍경 수첩 <span class="qprog">${book.count}/${POSTCARD_TOTAL}장</span>`);
  const intro = h('p', 'wk-note', book.count === POSTCARD_TOTAL ? '네 전망대의 사계절을 모두 담았어요!' : `지금은 ${today.name}이에요. 전망대에서 경치를 감상하면 그 계절의 엽서를 받아요. 계절이 바뀌면 같은 전망대에 다시 가 보세요.`);
  const grid = h('ul', 'postcard-grid');
  grid.setAttribute('aria-label', '전망대 엽서');
  const render = (id) => {
    const season = SEASONS.find(s => s.id === id) || today;
    for (const button of tabs.children) button.setAttribute('aria-pressed', String(button.dataset.season === season.id));
    grid.replaceChildren();
    for (const hill of HILLS) {
      const day = book.date(hill.id, season.id);
      const el = h('li', `postcard${day ? ' collected' : ' pending'}`);
      el.innerHTML = `<div class="postcard-art">${postcardArt(hill.id, season.id)}</div>
        <div class="postcard-copy"><b>${esc(hill.name)}</b><small>${esc(HINTS[hill.id])}</small>
        <span class="postcard-stamp">${day ? `✓ ${day}일째 기록` : '아직 미수집'}</span></div>`;
      grid.append(el);
    }
  };
  for (const season of SEASONS) {
    const b = h('button', 'ghost', `${season.icon} ${season.name}`);
    b.type = 'button';
    b.dataset.season = season.id;
    b.onclick = () => render(season.id);
    tabs.append(b);
  }
  const map = h('button', 'ghost postcard-map', '🗺️ 전망대 위치 보기');
  map.type = 'button';
  map.onclick = () => game.minimap.openBig();
  p.append(heading, intro, tabs, grid, map);
  render(seasonId || today.id);
  return p;
}
