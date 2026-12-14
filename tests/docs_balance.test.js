// 수치 표 만들기(balance.mjs): 늘 같은 결과 + 출하 탭 포함 (문서와 맞는지는 tests/gen/docs_balance.check.mjs — 배포를 막지 않음)
import test from 'node:test';
import assert from 'node:assert/strict';
import { balanceMarkdown, balanceRows, dominanceByTier, riceDominance, docBlock, balanceBlocks } from '../scripts/balance.mjs';
import { Economy } from '../src/game/sim/economy.js';
import { ITEMS } from '../src/game/sim/items.js';

test('balanceMarkdown: 두 번 불러도 같고 출하 탭이 들어 있음', () => {
  const a = balanceMarkdown(), b = balanceMarkdown();
  assert.equal(a, b);
  assert.match(a, /출하/);
  for (const k of ['crops', 'rice', 'ranch', 'book']) assert.ok(docBlock(a, k) !== null, `${k} 칸`);
});

test('다시 열리는 작물: 수확 1 + r 번 (다시 열린 건 regrowYield 개), 한 주기 = 성장 × (1 + 0.5r)', () => {
  const rows = balanceRows();
  const st = rows.find((r) => r.id === 'strawberry'), carrot = rows.find((r) => r.id === 'carrot');
  assert.equal(st.cycle_s, 150 * 2.5);
  assert.equal(st.profit, 65 * (3 + 3 * 2) - 40); // 첫 수확 3개 + 다시 열린 3번 × 2개
  assert.ok(!dominanceByTier().some((d) => d.dominant), '어느 해금 단계에도 지배 작물 없음');
  assert.equal(carrot.cycle_s, 60);
  assert.ok(rows.some((r) => r.id === 'honey' && r.feed === 0), '꿀은 사료 없음');
});

test('해금 단계별 지배 전략 검사는 단계마다 하나씩', () => {
  const d = dominanceByTier();
  assert.deepEqual(d.map((x) => x.lv), [...new Set(d.map((x) => x.lv))]);
  assert.ok(d.every((x) => x.ratio >= 1));
});

test('쌀 ★5 지배 검사: 작물 지배 검사와 분리해 따로 경고한다', () => {
  // 쌀은 논(별도 시설·품질 90 이상 필요)이라 dominanceByTier()에는 합치지 않고,
  // riceDominance()로 따로 본다. 현 수치: 쌀 ★5 141.4/분, 딸기 87.2/분, 비율 1.62배로 1.6 임계 초과.
  const rd = riceDominance();
  assert.ok(rd, 'riceDominance 결과가 있어야 함');
  assert.equal(rd.rice.id, 'rice_5');
  assert.equal(rd.bestCrop.id, 'strawberry');
  assert.ok(Math.abs(rd.rice.perMin - 141.4) < 0.15, `쌀 ★5 분당 수익 ${rd.rice.perMin}`);
  assert.ok(Math.abs(rd.bestCrop.perMin - 87.2) < 0.15, `최고 작물 분당 수익 ${rd.bestCrop.perMin}`);
  assert.ok(rd.ratio > 1.6, `쌀 ★5 비율 ${rd.ratio.toFixed(2)}배는 1.6을 넘어야 함`);
  assert.equal(rd.dominant, true);
  // 문서 쌀 표에도 같은 경고가 들어가야 한다 (gen:balance-rice 칸)
  assert.match(balanceBlocks().rice, /쌀 ★5 지배 의심/);
  assert.match(balanceBlocks().rice, /1\.62배/);
});

test('차익 루프 검사: 씨앗 되팔기는 Economy.sellPrice 기준으로 본다', () => {
  // 이전 항등 거짓 조건(it.price * 0.5 >= it.price)은 가격>0이면 절대 참이 될 수 없었다.
  // 실제 판매 로직(Economy.sellPrice: 씨앗은 50%)으로 계산하면 씨앗은 되팔아도 손해라 루프가 없다.
  const eco = new Economy();
  const loops = Object.entries(ITEMS).filter(([k, it]) => it.cat === 'seed' && it.price > 0 && eco.sellPrice(k) >= it.price);
  assert.deepEqual(loops, [], '씨앗 차익 루프가 없어야 함');
  for (const [k, it] of Object.entries(ITEMS)) {
    if (it.cat !== 'seed' || it.price <= 0) continue;
    assert.ok(eco.sellPrice(k) < it.price, `${k} 되팔기 가격(${eco.sellPrice(k)})이 구매가(${it.price})보다 낮아야 함`);
  }
});
