// 글씨 위계 (2026-12-05 품질 검토 1순위③): 화면 목표 카드가 머리 위 이름표보다 커 보여야 함
// 예전: 목표 카드 제목 15px·설명 12px, NPC 이름표 약 28px·내 이름표 약 22px, 폰은 설명이 7초 뒤 접힘
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

/** 목표 카드 글자 크기 최소값(px): PC 제목·설명, 폰 1장 카드 제목·설명·높이 */
const CARD_MIN = { title: 17, desc: 14 };
const TUT_MIN = { title: 15, desc: 14, height: 44 };
const css = readFileSync(new URL('../src/ui/css/objective.css', import.meta.url), 'utf8');
const px = (re) => { const m = css.match(re); return m ? parseFloat(m[1]) : NaN; };

test('PC 목표 카드 → 제목 17px·설명 14px 이상', () => {
  const t = px(/\.objective \.tt \{ font-size: ([\d.]+)px/), d = px(/\.objective \.tt small \{[^}]*font-size: ([\d.]+)px/);
  assert.ok(t >= CARD_MIN.title, `제목 ${t}px`);
  assert.ok(d >= CARD_MIN.desc, `설명 ${d}px`);
});

test('폰 1장 목표 카드(.tut) → 제목 15px·설명 14px·높이 44px 이상', () => {
  const h = px(/\.objective\.tut \{[^}]*min-height: ([\d.]+)px/), t = px(/\.objective\.tut \.tt \{ font-size: ([\d.]+)px/), d = px(/\.objective\.tut\.peek \.tt small \{ font-size: ([\d.]+)px/);
  assert.ok(h >= TUT_MIN.height, `높이 ${h}px`);
  assert.ok(t >= TUT_MIN.title, `제목 ${t}px`);
  assert.ok(d >= TUT_MIN.desc, `설명 ${d}px`);
});

test('1장 퀘스트(첫 밭 갈기·씨앗 심기…)는 설명을 늘 펼침, 다 했거나 2장·이야기 뒤 목표는 접힘', async () => {
  const { keepOpen } = await import('../src/ui/objective.js');
  assert.equal(keepOpen({ id: 'till1', complete: false }), true);
  assert.equal(keepOpen({ id: 'plant3', complete: false }), true);
  assert.equal(keepOpen({ id: 'till1', complete: true }), false, '보상 받기 칩은 접힘');
  assert.equal(keepOpen({ id: 'koat1', complete: false }), false, '2장');
  assert.equal(keepOpen({ id: 'star:2', kind: 'star', complete: false }), false, '이야기 뒤 목표');
  assert.equal(keepOpen(null), false);
});

test('이름표 크기: 내 이름표 < 주민·동물 이름표 < 예전 기본값, 주민 이름표 글자 높이는 예전의 75% 이하', async () => {
  globalThis.document ??= { createElement: () => ({ getContext: () => null }) };
  const { LABEL_SCALE } = await import('../src/game/label.js');
  const NPC_RATIO_MAX = 0.75;
  assert.ok(LABEL_SCALE.hero < LABEL_SCALE.npc, `나 ${LABEL_SCALE.hero} · 주민 ${LABEL_SCALE.npc}`);
  assert.ok(LABEL_SCALE.animal <= LABEL_SCALE.npc, `동물 ${LABEL_SCALE.animal}`);
  assert.ok(LABEL_SCALE.npc / LABEL_SCALE.base <= NPC_RATIO_MAX, `주민/예전 ${(LABEL_SCALE.npc / LABEL_SCALE.base).toFixed(2)}`);
});
