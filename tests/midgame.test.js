// 둘째 주 재미: 아침 알림 묶기 · 밤잠 성장 · 한꺼번에 꺼내기/담그기 · 모두 돌보기 · 이웃 목록 · 씨앗 정보
import test from 'node:test';
import assert from 'node:assert/strict';
import { earnedSince, markMorning, overnightText } from '../src/game/sim/morning.js';
import { FarmSim, NIGHT_CAP } from '../src/game/sim/farm.js';
import { Processor, RECIPES } from '../src/game/sim/farmcraft.js';
import { nightSeconds, NIGHT_MAX } from '../src/game/sim/home.js';
import { RanchSim } from '../src/game/sim/ranch.js';
import { Villagers, likesNow, likesText, giftPoints, rewardText, heartReward, VILLAGERS } from '../src/game/sim/villagers.js';
import { ITEMS } from '../src/game/sim/items.js';
import { CROPS } from '../src/game/sim/crops.js';
import { cropFacts } from '../src/ui/crop_facts.js';
import { neighbours, chapterGift } from '../src/ui/panels/quests.js';
import { CHAPTERS } from '../src/game/sim/chapters.js';
import { mgXpText } from '../src/ui/minigame_frame.js';
import { MG_DAILY } from '../src/game/sim/quests.js';
import { TITLES } from '../src/game/sim/titles.js';

const DAY = 9, LONG = 30; // 밤잠 시험에 쓰는 날·초

function planted(crop = Object.keys(CROPS)[0]) {
  const s = new FarmSim(1);
  Object.assign(s.plots[0], { state: 'growing', crop, progress: 0.1, water: 0, weeds: false, loose: 0, fert: false });
  return s;
}

test('어제 번 돈: 예전 저장은 0, 아침 선물을 받은 뒤가 새 기준', () => {
  const flags = {}, stats = { earned: 500 };
  assert.equal(earnedSince(stats, flags), 0);
  markMorning(stats, flags);
  stats.earned += 120;
  assert.equal(earnedSince(stats, flags), 120);
  stats.earned += 60; // 우편함
  markMorning(stats, flags);
  assert.equal(earnedSince(stats, flags), 0);
});

test('밤사이 들어온 것이 없으면 알림 없음, 있으면 한 장에 모음', () => {
  assert.equal(overnightText([]), null);
  assert.match(overnightText(['📬 우편함 30🪙', '🌬️ 풍차 임대 40🪙']), /우편함 30🪙 · 🌬️ 풍차 임대 40🪙$/);
});

test('밤잠: 물 있는 밭은 마른 밭보다 더 자라고, 익기 직전에서 멈춤', () => {
  const dry = planted(), wet = planted();
  wet.plots[0].water = LONG;
  assert.equal(dry.night(LONG), 1);
  assert.equal(wet.night(LONG), 1);
  assert.ok(wet.plots[0].progress > dry.plots[0].progress && dry.plots[0].progress > 0.1);
  assert.equal(wet.plots[0].water, 0);
  wet.plots[0].water = 1e6;
  wet.night(1e6);
  assert.equal(wet.plots[0].progress, NIGHT_CAP);
  assert.equal(wet.plots[0].state, 'growing');
  assert.equal(wet.night(LONG), 0); // 더 자랄 것이 없음
});

test('밤잠 시간: 건너뛴 초의 절반, 많아야 90초, 이상한 값은 0', () => {
  assert.equal(nightSeconds(100), 50);
  assert.equal(nightSeconds(1e6), NIGHT_MAX);
  assert.equal(nightSeconds(NaN), 0);
  assert.equal(nightSeconds(-5), 0);
});

test('밤잠: 장독은 다 되기 직전까지 익고, 다 된 것은 그대로', () => {
  const [id] = Object.keys(RECIPES), P = new Processor();
  P.start(0, id);
  assert.equal(P.night(1e6), 1);
  assert.equal(P.isDone(0), false);
  P.tick(1);
  assert.equal(P.isDone(0), true);
  assert.equal(P.night(LONG), 0);
});

test('가득 담그기: 빈 자리와 재료 중 적은 쪽까지만', () => {
  const [id, R] = Object.entries(RECIPES)[0], P = new Processor({ jars: 3 });
  const have = (times) => (k) => (R.input[k] || 0) * times;
  assert.equal(P.fillable(id, have(9)), 3);
  assert.equal(P.fillable(id, have(2)), 2);
  assert.equal(P.fillable(id, have(0)), 0);
  P.start(0, id);
  assert.equal(P.fillable(id, have(9)), 2);
});

test('모두 돌보기 수: 어른은 빗질과 쓰다듬기, 한 것은 빠짐', () => {
  const S = new RanchSim([{ type: 'cow' }, { type: 'chicken' }]), adults = S.animals.filter((a) => !S.isBaby(a)).length, babies = S.animals.length - adults;
  assert.ok(adults > 0);
  assert.equal(S.careNeed(DAY), adults * 2 + babies);
  for (const a of S.animals) { S.brush(a, DAY); S.pet(a, DAY); }
  assert.equal(S.careNeed(DAY), 0);
  assert.ok(S.careNeed(DAY + 1) > 0);
});

test('주민이 좋아하는 것: 지금 계절 것만, 하나도 없으면 전부', () => {
  for (const id of Object.keys(VILLAGERS)) for (const s of ['spring', 'summer', 'autumn', 'winter']) {
    const now = likesNow(id, s);
    assert.ok(now.length > 0, id);
    const off = now.filter((k) => ITEMS[k]?.seasons && !ITEMS[k].seasons.includes(s));
    assert.ok(off.length === 0 || now.length === VILLAGERS[id].likes.length, `${id} ${s}`);
    assert.doesNotMatch(likesText(id, s), /undefined|_/);
  }
});

test('다음 하트: 남은 우정과 받을 것을 알려 주고 ♥5 면 없음, 선물 점수는 보이는 값과 같음', () => {
  const V = new Villagers(() => 0);
  assert.equal(V.nextHeart('granny').need, 20);
  assert.equal(V.gift('granny', VILLAGERS.granny.likes[0], DAY).gained, giftPoints(true));
  assert.equal(V.nextHeart('granny').need, 20 - giftPoints(true));
  V.addFriend('granny', 100);
  assert.equal(V.nextHeart('granny'), null);
  for (const id of Object.keys(VILLAGERS)) for (let n = 1; n <= 5; n++) assert.ok(rewardText(heartReward(id, n)), `${id} ${n}`);
});

test('이웃 목록: 보기만 해서는 부탁이 새로 생기지 않음', () => {
  const V = new Villagers(() => 0);
  const a = neighbours(V, DAY);
  assert.equal(a.max, 30);
  assert.equal(a.total, 0);
  assert.ok(Object.values(V.state).every((s) => s.request === null));
  V.talk('kid', DAY); V.requestFor('kid', DAY, ['egg']);
  const kid = neighbours(V, DAY).list.find((x) => x.id === 'kid');
  assert.equal(kid.talk, true);
  assert.match(kid.favor, /개만/);
  assert.equal(neighbours(V, DAY + 1).list.find((x) => x.id === 'kid').talk, false);
});

test('씨앗 정보: 제철은 짧게, 겨울은 길게, 오늘 값의 오르내림', () => {
  const k = Object.keys(CROPS)[0], c = CROPS[k];
  const g = (mult, growth, price) => ({ farm: { sim: { growthMult: () => mult, buildMult: 1 } }, season: { cur: { crops: [], growth } }, economy: { sellPrice: () => price } });
  assert.ok(cropFacts(g(1.25, 1, c.basePrice), k).sec < c.growTime);
  const w = cropFacts(g(0.6, 0.6, c.basePrice + 5), k);
  assert.ok(w.sec > c.growTime && w.slow);
  assert.equal(w.arrow, '▲');
  assert.equal(cropFacts(g(1, 1, c.basePrice - 1), k).arrow, '▼');
  assert.equal(cropFacts({}, k).sec, c.growTime);
});

test('장 선물·별 경험치·주민 칭호 글이 빈 곳 없이 나옴', () => {
  for (const c of CHAPTERS) assert.match(chapterGift(c), /^\d+🪙( · \S+ .+ 씨앗 \d+개)*$/);
  assert.equal(mgXpText(undefined, DAY, 'fly'), '');
  assert.equal(mgXpText({ day: DAY - 1, n: { fly: 2 } }, DAY, 'fly'), '');
  assert.match(mgXpText({ day: DAY, n: { fly: 1 } }, DAY, 'fly'), new RegExp(`1/${MG_DAILY}판`));
  assert.match(mgXpText({ day: DAY, n: { fly: MG_DAILY } }, DAY, 'fly'), /다 받았어요/);
  for (const t of TITLES.filter((x) => x.id.startsWith('v-'))) assert.match(t.desc, /[와과] ♥5$/);
});

test('좋아하는 것: 이어지는 쌀 등급은 “쌀 ★3 이상” 한 번만 적음', () => {
  const t = likesText('granny', 'summer');
  assert.match(t, /쌀 ★3 이상/);
  assert.equal(t.split('쌀').length, 2);
  assert.match(likesText('researcher', 'summer'), /쌀 ★★★★★|딸기/);
});
