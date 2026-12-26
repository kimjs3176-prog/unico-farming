// 게임 품질 개선 회귀 테스트: 바닥·날씨 반응 발밑 이펙트, 농사·낚시 손맛·진동
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import * as THREE from 'three';
import { FX, dustStyle } from '../src/game/fx.js';
import { SURF } from '../src/game/surface.js';

const read = (p) => fs.readFileSync(new URL(`../${p}`, import.meta.url), 'utf8');

test('발밑 입자 스타일: 집 안 마루는 생략, 눈은 하얗게, 젖은 땅은 물방울, 흙·풀·돌은 서로 다른 색', () => {
  assert.equal(dustStyle('floor', false), null, '실내 마루에서는 흙먼지 없음');
  assert.equal(dustStyle('floor', true), null, '실내 마루는 비가 와도 생략');

  const snow = dustStyle('snow', false);
  const snowWet = dustStyle('snow', true);
  assert.equal(snow.color, 0xf2f7ff);
  assert.equal(snowWet.color, 0xf2f7ff, '눈밭은 젖음보다 눈 우선');

  const wet = dustStyle('grass', true);
  assert.equal(wet.color, 0x9fd8f5, '비 오는 풀밭은 물방울 색');
  assert.ok(wet.vy > dustStyle('grass', false).vy, '물방울은 흙먼지보다 위로 튐');

  const dirt = dustStyle('dirt', false);
  const grass = dustStyle('grass', false);
  const stone = dustStyle('stone', false);
  assert.notEqual(dirt.color, grass.color);
  assert.ok(stone.opacity < dirt.opacity, '돌 바닥은 흙보다 은은하게');
});

test('FX.dust: 집 안 마루에서는 입자를 만들지 않고, 눈→흙으로 풀을 재사용해도 색이 바뀜', () => {
  // 준비
  SURF.seeCam.value.set(0, 5, 5);
  const fx = new FX(new THREE.Scene(), { level: 'high' });

  // 실행 & 확인: 실내 마루
  fx.dust(0, 0, 'floor', false);
  assert.equal(fx.items.length, 0);
  assert.equal(fx.live, 0);

  // 실행 & 확인: 눈밭
  fx.dust(0, 0, 'snow', false);
  assert.equal(fx.items.length, 3);
  assert.equal(fx.items[0].obj.material.color.getHex(), 0xf2f7ff);

  // 수명 끝내 풀로 돌려보낸 뒤 흙바닥에서 재사용
  fx.update(1.0);
  assert.equal(fx.items.length, 0);
  assert.equal(fx.pool.dust.length, 3);

  fx.dust(0, 0, 'dirt', false);
  assert.equal(fx.items.length, 3);
  assert.equal(fx.items[0].obj.material.color.getHex(), 0xc9a374);
});

test('착지 발소리·먼지는 바닥과 젖음 상태를 함께 전달', () => {
  const main = read('src/main.js');
  assert.match(main, /this\.player\.onLand = \(\) => \{[\s\S]*surfaceAt\(this, p\.x, p\.z\)[\s\S]*this\._wetGround\(\)[\s\S]*this\.audio\.step\(surf, 0\.8, 1, \{ wet \}\)/);
});

test('농사·논농사·낚시 상호작용에 팝·피드백·진동이 연결됨', () => {
  const farm = read('src/game/view/farm_view.js');
  const rice = read('src/game/view/rice_view.js');
  const nature = read('src/game/view/nature_view.js');

  assert.match(farm, /if \(t\.crop\) g\.juice\?\.pop\(t\.crop, 0\.22, 0\.3\)/, '씨앗 심기 작물 팝');
  assert.match(farm, /else if \(type === 'water'\)[\s\S]*g\.juice\?\.pop\(t\.crop \|\| t\.plot, 0\.16, 0\.28\)/, '물주기 팝');
  assert.match(farm, /else if \(type === 'weed'\)[\s\S]*g\.juice\?\.feedback\?\.\(1\)/, '김매기 손맛');
  assert.match(rice, /case 'till':[\s\S]*g\.juice\?\.feedback\?\.\(1\)/, '논 갈기 티어1 손맛');
  assert.match(nature, /g\.juice\?\.haptic\?\.\(r\.fought \? \[15, 30, 25\] : 15\)/, '낚시 성공 진동');
});
