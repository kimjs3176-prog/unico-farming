// 품질 점검에서 나온 버그: 반려견 땅파기 순간이동 · KOAT 별 셋 · 양몰이 중 집 들어가기
import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { Pet } from '../src/game/view/pet.js';
import { PetSim } from '../src/game/sim/pet.js';
import * as K from '../src/game/sim/koat.js';
import { starsFor } from '../src/ui/minigame_frame.js';
import { HomeView } from '../src/game/view/home_view.js';

const clip = new Proxy({}, { get: (_, k) => (k === 'then' ? undefined : () => clip) });
const FRAME = 1 / 30;

test('개가 땅을 파기 시작한 직후 멀리 이동하면 한 번만 따라오고, 되돌아가며 계속 순간이동하지 않음', () => {
  const v = Object.create(Pet.prototype), m = new THREE.Group();
  m.position.set(-1.5, 0, 0);
  Object.assign(v, {
    ok: true, e: { m, mixer: { update() {}, clipAction: () => clip }, clips: {}, cur: null }, label: { visible: true },
    idleT: 0, petT: 0, vel: 0, trick: null, digging: { t: 0, x: 2.2, z: 0 }, sim: new PetSim(), _label() {},
    game: { world: { resolveCollision() {} }, fx: { dust() {}, pop() {} }, audio: { play() {} }, ui: { toast() {} }, cinema: {} },
  });
  const WARP = 60, SECONDS = 60, JUMP = 5;
  let jumps = 0;
  for (let t = 0; t < SECONDS; t += FRAME) {
    v.sim.digTimer = 999; // 새로 파지 않게
    const from = m.position.clone();
    v.update(FRAME, { x: WARP, y: 0, z: 0 });
    if (from.distanceTo(m.position) > JUMP) jumps++;
  }
  assert.equal(jumps, 1);
  assert.ok(Math.abs(m.position.x - WARP) < JUMP);
});

test('빠르게 판단하는 체험: 다 맞히고 7초 중 3초쯤에 답하면 별 셋, 하나 틀리면 아님', () => {
  const LEFT = 4 / 7, N = 10;
  const all = Array.from({ length: N }, () => ({ ok: true, left: LEFT }));
  assert.equal(starsFor(K.scoreRun(all), K.KOAT_STARS), 3);
  const miss = all.map((r, i) => (i ? r : { ok: false, left: 0 }));
  assert.ok(starsFor(K.scoreRun(miss), K.KOAT_STARS) < 3);
});

test('양몰이 중에는 집에 들어가지 않고 알려 줌 (놀이 카메라가 집 안에서 풀려 엉키던 것)', () => {
  const said = [];
  const v = Object.create(HomeView.prototype);
  Object.assign(v, { inside: false, room: null, _roomLoading: false, game: { ride: {}, herding: { active: true }, ui: { toast: (t) => said.push(t) } } });
  v.enter();
  assert.equal(v.inside, false);
  assert.match(said[0] || '', /양몰이/);
});

test('개 모델을 못 받은 날에 저장해도 이름과 애정이 지워지지 않음', async () => {
  const st = new Map(), had = globalThis.localStorage;
  globalThis.localStorage = { getItem: (k) => st.get(k) ?? null, setItem: (k, v) => st.set(k, v), removeItem: (k) => st.delete(k) };
  try {
    const { saveGame, loadSaveInfo } = await import('../src/game/save.js');
    const j = () => ({ toJSON: () => ({}) });
    const PET = { name: '두부', affection: 80 };
    const g = {
      playerName: 'a', farm: { sim: j() }, economy: { money: 1, toJSON: () => ({ money: 1 }) }, quests: j(), ranch: j(), rice: j(), nature: j(), villagers: j(), collection: j(), koat: j(),
      world: { time: 0.3, day: 2 }, player: { position: { x: 0, z: 0 } }, flags: { intro: true }, pet: { ok: false, toJSON: () => null }, _petRaw: PET,
    };
    saveGame(g);
    assert.deepEqual(loadSaveInfo().data.pet, PET);
  } finally { globalThis.localStorage = had; }
});
