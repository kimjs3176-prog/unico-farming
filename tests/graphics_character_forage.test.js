// 그래픽(원경 계절 산맥·수면), 캐릭터(림 라이트·농사 집중 표정), 확장 외곽 계절 채집 테스트
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import * as THREE from 'three';
import { SEASONS, SEASON } from '../src/game/sim/season.js';
import { SeasonView } from '../src/game/view/season_view.js';
import { ForageSim, FORAGE_SPOTS, SEASON_FORAGE, FORAGE_XP } from '../src/game/sim/forage.js';
import { LAYOUT } from '../src/game/world.js';
import { ITEMS } from '../src/game/sim/items.js';
import { CROPS } from '../src/game/sim/crops.js';

const read = (p) => fs.readFileSync(new URL(`../${p}`, import.meta.url), 'utf8');

test('계절별 원경 산맥·수면: 겨울엔 설산 snowCap 활성화, 가을엔 단풍 색조, 수면 색도 계절별로 바뀜', () => {
  const ridges = [0, 1, 2].map((layer) => {
    const m = {
      uniforms: { color: { value: new THREE.Color(0x5f9a62) }, snowCap: { value: 0 } },
      userData: { baseColor: new THREE.Color(0x5f9a62), layer },
    };
    return m;
  });
  const waterShared = { shallow: { value: new THREE.Color(0x7fd3e8) }, deep: { value: new THREE.Color(0x1f6f9e) } };
  const fakeGame = {
    world: { scene: new THREE.Scene(), ridges, scenery: { waterShared, setDensity() {} }, day: 1 },
    farm: { sim: {} },
    economy: {},
    ui: { setSeason() {}, toast() {} },
    audio: { play() {} },
    onEvent() {},
  };
  const sv = new SeasonView(fakeGame);

  sv.apply(SEASON.autumn, false);
  assert.equal(ridges[0].uniforms.snowCap.value, 0);
  assert.ok(ridges[0].uniforms.color.value.r > ridges[0].uniforms.color.value.b, '가을 근경 능선은 따뜻한 단풍빛');
  assert.equal(waterShared.shallow.value.getHex(), SEASON.autumn.look.water.shallow);

  sv.apply(SEASON.winter, false);
  assert.equal(ridges[0].uniforms.snowCap.value, 0.85, '겨울 설산 snowCap 적용');
  assert.equal(waterShared.shallow.value.getHex(), SEASON.winter.look.water.shallow);
  assert.equal(waterShared.deep.value.getHex(), SEASON.winter.look.water.deep);
});

test('캐릭터 림 라이트 강화 및 농사 동작 집중 표정이 unico.js에 반영됨', () => {
  const src = read('src/game/unico.js');
  assert.match(src, /rim:\s*0\.38/);
  assert.match(src, /const focus = act === 'hoe' \|\| act === 'pull' \|\| act === 'water' \|\| act === 'plant' \|\| act === 'scatter'/);
  assert.match(src, /const upT = act === 'think' \? 0\.012 : focus \? -0\.008 : 0/);
});

test('계절 채집 자리: 모두 확장 외곽(40m 밖, LAYOUT.bounds - 1 안)에 있고 보상 아이템·씨앗이 유효함', () => {
  const lim = LAYOUT.bounds - 1;
  assert.equal(FORAGE_SPOTS.length, 6);
  for (const s of FORAGE_SPOTS) {
    assert.ok(Math.abs(s.x) < lim && Math.abs(s.z) < lim, `${s.id} 경계 안`);
    assert.ok(Math.hypot(s.x, s.z) > 40, `${s.id} 확장 외곽 구역`);
  }
  for (const s of SEASONS) {
    const spec = SEASON_FORAGE[s.id];
    assert.ok(spec && spec.drops.length >= 2, `${s.id} 채집 표`);
    for (const d of spec.drops) {
      assert.ok(d.coins > 0);
      if (d.seed) assert.ok(CROPS[d.seed], `${s.id} seed ${d.seed}`);
      if (d.item) assert.ok(ITEMS[d.item], `${s.id} item ${d.item}`);
    }
  }
  assert.ok(FORAGE_XP > 0);
});

test('ForageSim: 하루 한 번 채집 → 다음 날 재생, 계절별 보상 결정적 선택, 저장·복원 왕복', () => {
  const sim = new ForageSim(() => 0.0);
  assert.equal(sim.available('f1', 1), true);

  const r1 = sim.pick('f1', 1, 'spring');
  assert.equal(r1.label, '봄나물');
  assert.equal(r1.seed, 'strawberry');
  assert.equal(r1.coins, 30);
  assert.equal(sim.available('f1', 1), false, '같은 날 중복 채집 불가');
  assert.equal(sim.pick('f1', 1, 'spring'), null);

  // 다음 날 재생
  assert.equal(sim.available('f1', 2), true);
  const r2 = sim.pick('f1', 2, 'autumn');
  assert.equal(r2.label, '가을 버섯');
  assert.equal(r2.item, 'fruit_apple');

  // 저장·복원 (잘못된 키·값 무시)
  const snap = sim.toJSON();
  const sim2 = new ForageSim(() => 0.99);
  sim2.load({ ...snap, bad_id: 2, f2: -1, f3: 'x' });
  assert.deepEqual(sim2.toJSON(), { f1: 2 });
  assert.equal(sim2.available('f1', 2), false);
  assert.equal(sim2.available('f2', 2), true);
});
