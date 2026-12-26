// 동화책 스타일 분리 PR #19 → 스토리 전용: warpVillager·headShare·storyFace·storyLook
// (PR #19 본문이 스스로 인정한 손 도구/포즈 미확인은 이 파일로 확인할 수 없음.
//  브라우저에서 `npm run dev` → /unico_preview.html?style=story 로
//  앞·옆·걷기 + 호미·물뿌리개·낚싯대 동작을 캡처해 확인해야 함 — PR 본문 '미확인' 참조)
import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { STORY_PRESETS, makeWarp, warpVillager, headShare, storyFace } from '../src/game/story_style.js';
import { STORY_LOOK, StoryLookShader, storyLookWanted } from '../src/game/story_look.js';

// ---- 합성 주민: 머리 뼈(1.2) · 몸통(0.9) · 다리(엉덩이 0.34) ----
// 정점: 머리 2개(y 1.0·1.4, 머리 가중치 1) + 발(0) + 다리(0.2) + 몸통(0.7)
function fakeVillager() {
  const bones = [
    ['body', null, [0, 0.9, 0]],
    ['head', 'body', [0, 0.3, 0]],
    ['legL', 'body', [0, -0.56, 0]],
    ['legR', 'body', [0.1, -0.56, 0]],
    ['earL', 'head', [0.05, 0.15, 0]],
  ];
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute([
    0, 1.0, 0, 0, 1.4, 0, 0, 0, 0, 0, 0.2, 0, 0, 0.7, 0,
  ], 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute([
    0, 0, 1, 0, 0, 1, 0, 1, 0, 0, 1, 0, 0, 0, 1,
  ], 3));
  g.setAttribute('skinIndex', new THREE.Uint16BufferAttribute([1, 0, 0, 0, 1, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0], 4));
  g.setAttribute('skinWeight', new THREE.Float32BufferAttribute([
    1, 0, 0, 0, 1, 0, 0, 0, 1, 0, 0, 0, 1, 0, 0, 0, 1, 0, 0, 0,
  ], 4));
  return {
    geometry: g,
    meta: {
      species: 'fox',
      bones,
      legLen: 0.34,
      top: 1.4,
      headR: 0.2,
      head: { c: [0, 0.3, 0], r: [0.2, 0.2, 0.2] },
      anchors: {
        eyeL: { p: [0.05, 0.2, 0.1], n: [0, 0, 1] },
        eyeR: { p: [-0.05, 0.2, 0.1], n: [0, 0, 1] },
        chest: { p: [0, 0, 0.1], n: [0, 0, 1] },
      },
      lines: { lids: [[[0, 0.2, 0.1], [0.1, 0.2, 0.1]]] },
      rings: {}, patches: {}, paths: {},
      limbs: { leg: { a: [0, 0, 0], b: [0, -0.2, 0] } },
    },
  };
}

test('makeWarp: 발은 그대로, 다리는 legK 배, 머리 위는 다리 늘어난 만큼 올림', () => {
  const { f, df } = makeWarp(STORY_PRESETS.story); // legK 1.85
  assert.equal(f(0), 0);
  assert.equal(f(0.12), 0.12);
  assert.ok(Math.abs(f(0.34) - 0.527) < 1e-6, `엉덩이 ${f(0.34)}`);
  assert.equal(df(0.2), 1.85);
  assert.equal(df(0.7), 1); // 몸통(torsoK 1)
  assert.ok(f(1.2) > 1.2);
});

test('warpVillager: 같은 객체를 제자리에서 바꾸고, 다리·머리 몫이 동화책 비율로 바뀜', () => {
  const r = fakeVillager();
  const before = headShare(r); // 머리 높이 0.4 / 정수리 1.4 → 0.2857
  assert.ok(Math.abs(before.share - 0.4 / 1.4) < 1e-6, `바꾸기 전 머리 몫 ${before.share}`);
  const out = warpVillager(r, STORY_PRESETS.story);
  assert.equal(out, r, '같은 객체 반환');
  // 머리: 머리 중심(1.2) 둘레로 0.87배 → 높이 0.4*0.87=0.348, 정수리 1.561 → 몫 0.223
  const after = headShare(r);
  assert.ok(Math.abs(after.head - 0.348) < 1e-6, `바꾼 뒤 머리 높이 ${after.head}`);
  assert.ok(Math.abs(after.crown - 1.561) < 1e-6, `바꾼 뒤 정수리 ${after.crown}`);
  assert.ok(after.share < before.share, `머리 몫 ${before.share} → ${after.share}`);
  assert.ok(Math.abs(r.meta.legLen - 0.527) < 1e-6, `다리 길이 ${r.meta.legLen}`);
  assert.ok(Math.abs(r.meta.headR - 0.2 * 0.87) < 1e-6, `머리 반지름 ${r.meta.headR}`);
  // 발 정점은 그대로, 다리 정점은 늘어남
  assert.equal(r.geometry.attributes.position.getY(2), 0);
  assert.ok(Math.abs(r.geometry.attributes.position.getY(3) - 0.268) < 1e-6); // 다리 0.2 → 0.12 + 0.08*1.85
});

test('warpVillager: 종이 없는(bin meta 없음) 메시는 그대로 둠', () => {
  const r = { geometry: fakeVillager().geometry, meta: {} };
  assert.equal(warpVillager(r, STORY_PRESETS.story), r);
});

test('storyFace: 눈이 세로로 커지고 종마다 홍채 색이 정해짐, 토끼는 빨간 눈이 아님', () => {
  const fox = { eye: { r: 0.066, s: [0.95, 1.05, 0.42], shine: [0.024, 0.011], hl3: true }, lids: { color: 0 } };
  storyFace(fox, 'fox');
  assert.ok(Math.abs(fox.eye.r - 0.066 * 1.12) < 1e-9);
  assert.deepEqual(fox.eye.s, [0.8, 1.22, 0.42]);
  assert.equal(fox.iris, true);
  assert.equal(fox.irisColor, 0xb5652a);
  assert.equal(fox.lids, null);
  const rabbit = { eye: { r: 0.07, s: [1, 1, 0.42], shine: [0.02, 0.01], hl3: false } };
  storyFace(rabbit, 'rabbit');
  assert.equal(rabbit.irisColor, 0x9a5e4c, '장밋빛 갈색 — 빨간 눈(알비노)으로 안 읽히게');
  // 고양이는 원래 홍채·세로 동공을 유지하고 색만 바꿈
  const cat = { eye: { r: 0.07, s: [1, 1, 0.42], shine: [0.02, 0.01], hl3: false }, iris: true, irisR: 0.05, irisZ: 0.3, pupil: { r: 0.02, s: [0.8, 1.1, 0.3] } };
  storyFace(cat, 'cat');
  assert.equal(cat.irisR, 0.05, '고양이 홍채 크기는 그대로');
  assert.equal(cat.irisColor, 0xc9a33a);
});

test('storyLookWanted: ?look=story 일 때만 동화풍 색감 패스를 만듦', () => {
  const prev = globalThis.location;
  try {
    globalThis.location = new URL('http://localhost/?look=story');
    assert.equal(storyLookWanted(), true);
    globalThis.location = new URL('http://localhost/');
    assert.equal(storyLookWanted(), false);
  } finally {
    if (prev === undefined) delete globalThis.location; else globalThis.location = prev;
  }
  // 셰이더 유니폼이 STORY_LOOK 상수와 일치 (12-04 '더 진하게' 값)
  assert.equal(StoryLookShader.uniforms.lift.value, STORY_LOOK.lift);
  assert.equal(StoryLookShader.uniforms.ink.value, STORY_LOOK.ink);
  assert.ok(StoryLookShader.fragmentShader.includes('tDiffuse'));
});
