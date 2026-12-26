// 주민 선물 고르기·농장 방 창
import { h, esc } from '../dom.js';
import { filterBar } from '../cat_chips.js';
import { joinQrBox } from '../join_qr.js';
import { CROPS, PRODUCTS } from '../../game/sim/crops.js';
import { ITEMS } from '../../game/sim/items.js';
import { seasonOf } from '../../game/sim/season.js';
import { VILLAGERS, giftPoints, likesText, rewardText } from '../../game/sim/villagers.js';
import { REACT } from '../../game/sim/villager_lines.js';

const anyItem = (k) => CROPS[k] || PRODUCTS[k] || ITEMS[k];

/** 주민·선물·방 창 메서드 (UI.prototype 에 합쳐짐) */
export const VillagerPanel = {
  async openRooms() {
    const g = this.game;
    const p = this.openPanel('🏡 어느 농장으로 갈까요?');
    const note = h('p', '', '농장을 옮겨도 내 밭·가방·퀘스트는 그대로예요.');
    p.append(note);
    const list = h('div', 'room-list');
    p.append(list);
    // 친구 초대: 이 QR 을 휴대폰으로 찍으면 같은 게임 주소로 바로 들어와요
    p.append(h('h3', '', '👥 친구 초대'));
    p.append(joinQrBox('📱 이 QR 을 찍으면 같은 농장 게임으로 들어와요', 120));
    try {
      const base = (import.meta.env?.VITE_WS_URL || '').replace(/^ws/, 'http').replace(/\/ws$/, '');
      const r = await fetch(`${base}/rooms`);
      const d = await r.json();
      note.textContent = `농장을 옮겨도 내 밭·가방·퀘스트는 그대로예요. 방마다 최대 ${+d.maxPlayers || 0}명이 함께 지내요.`;
      const rooms = d.rooms.length ? d.rooms : [{ name: '1번 농장', count: 0, max: d.maxPlayers }];
      const names = new Set(rooms.map((x) => x.name));
      let nextIdx = 1; while (names.has(`${nextIdx}번 농장`)) nextIdx++; // 가운데 방이 비어 사라졌어도 이름이 겹치지 않게
      if (rooms.every((x) => x.count >= x.max)) rooms.push({ name: `${nextIdx}번 농장`, count: 0, max: d.maxPlayers });
      for (const room of rooms) {
        const b = h('button', room.name === g.net.room ? 'cur' : '', `${esc(room.name)}<small>${+room.count || 0} / ${+room.max || 0}명${room.name === g.net.room ? ' · 현재' : ''}</small>`);
        b.disabled = room.count >= room.max;
        b.onclick = () => { g.net.switchRoom(room.name); this.closePanel(); };
        list.append(b);
      }
    } catch {
      list.append(h('div', 'row', '서버에 연결되어 있지 않아요 (오프라인 모드). 혼자서도 농장은 즐길 수 있어요!'));
    }
  },

  openGiftPicker(e) {
    const g = this.game, eco = g.economy;
    const p = this.openPanel(`🎁 ${e.name ?? e.n.name}에게 무엇을 줄까요?`);
    const v = g.villagers, H = v.hearts(e.id), nx = v.nextHeart(e.id), up = nx && rewardText(nx.reward);
    p.append(h('div', 'chip', `${'♥'.repeat(H)}${'♡'.repeat(5 - H)} ${nx ? `다음 하트까지 우정 ${nx.need}${up ? ` · 🎁 ${esc(up)}` : ''}` : '가장 친한 사이예요!'}`));
    p.append(h('p', 'map-tip', `좋아하는 것: ${esc(likesText(e.id, seasonOf(g.world.day ?? 1).id))}`));
    const likes = VILLAGERS[e.id].likes, mult = g.costume?.mult('friend') ?? 1;
    const grid = h('div', 'seed-grid gift-grid');
    grid.dataset.icoSet = '';
    const all = { ...eco.inventory.crops, ...eco.inventory.products, ...eco.inventory.items };
    const keys = Object.entries(all).filter(([k, n]) => n && ITEMS[k]?.cat !== 'seed').map(([k]) => k);
    const baked = this.itemIconsBaked?.(keys) ?? false;
    let any = false;
    const list = [];
    for (const [k, n] of Object.entries(all).sort((x, y) => likes.includes(y[0]) - likes.includes(x[0]))) { // 좋아하는 것 먼저
      if (!n || ITEMS[k]?.cat === 'seed') continue;
      any = true;
      const it = anyItem(k);
      const liked = likes.includes(k), plus = giftPoints(liked, mult);
      const ic = this.itemIcon ? this.itemIcon(k, { size: 24, baked }) : it.emoji;
      const b = h('button', '', `${ic} ${it.name}<span class="q">${liked ? '💕 ' : ''}우정 +${plus} · ${n}개</span>`);
      b.onclick = () => {
        if (eco.count(k) < 1) return;
        const r = g.villagers.gift(e.id, k, g.world.day, g.costume?.mult('friend') ?? 1);
        if (!r.ok) { this.toast('🎁 오늘은 이미 선물했어요. 내일 또 주세요!'); this.closePanel(); return; } // 물건은 그대로
        eco.take(k, 1);
        e.u.playAction(r.liked ? 'cheer' : 'heart', 1.8);
        e.u.happyUntil = e.u.t + 3; // 동작이 끝나도 잠깐 더 웃는 얼굴 (주민 동물)
        // 주민마다 다른 반응 (말투는 docs/CHARACTERS.md), 하트가 오르면 그 한마디
        const R = REACT[e.id] || {};
        e.u.say(r.heartUp && R.heartUp ? R.heartUp : r.liked ? R.liked ?? '와아! 이거 정말 좋아해! 💕' : R.neutral ?? '고마워, 잘 쓸게!', 3.5);
        g.audio.play(r.liked ? 'win' : 'coin');
        this.toast(`🎁 ${it.name} 선물! 우정 +${r.gained}${r.liked ? ' (아주 좋아해요!)' : ''}`);
        g.npcs.applyRewards(e, r);
        this.closePanel();
      };
      grid.append(b); list.push([k, b]);
    }
    const bar = filterBar(list, () => g.audio.play('click', 0.5));
    if (bar) p.append(bar);
    if (!any) grid.append(h('div', 'row', '줄 수 있는 물건이 없어요. 작물·과일·물고기를 모아 보세요!'));
    p.append(grid);
  },
};
