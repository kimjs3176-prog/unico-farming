// 눈에 보이던 결함: 납작한 곤충 · 논두렁에 묻히는 발 · 재주 자세 · 동상 자리 · 데크·상자·물고기·지붕
import { readFileSync } from 'node:fs';
import test from 'node:test';
import assert from 'node:assert/strict';
import * as RICE from '../src/game/sim/rice.js';
import { ITEMS } from '../src/game/sim/items.js';
import { LAYOUT, STATUE_SPOTS } from '../src/game/world.js';
import { RIDES } from '../src/game/view/ride_view.js';

test('들판 곤충: 종류마다 제 모양이 있고(카드 한 장이 아님), 두께가 있으며 가벼움', async () => {
  const { bugModel, BUG_SHAPES } = await import('../src/game/view/bug_models.js');
  const MAX_VERTS = 6000, MIN_THICK = 0.02;
  for (const k of Object.keys(ITEMS).filter((x) => ITEMS[x].cat === 'bug')) {
    assert.ok(BUG_SHAPES[k], `${k} 모양 없음`);
    const m = bugModel(k);
    m.body.computeBoundingBox();
    const b = m.body.boundingBox;
    assert.ok(b.max.y - b.min.y > MIN_THICK, `${k} 두께`);
    assert.ok(m.body.attributes.position.count < MAX_VERTS, `${k} 꼭짓점`);
    assert.ok(m.body.attributes.color, `${k} 색`);
  }
  assert.equal(bugModel('bug_ladybug').wing, null, '땅에 있는 무당벌레는 날개가 펼쳐지지 않음');
});

test('논두렁: 둑 위에서는 둑 높이만큼, 논 안과 논 밖에서는 0, 가장자리는 부드럽게', () => {
  const P = LAYOUT.paddy, per = P.size + P.bund;
  const mid = P.z0 + P.bund + P.size / 2;
  assert.equal(RICE.bundLift(P, P.x0 + P.bund / 2, mid), RICE.BUND_H);
  assert.equal(RICE.bundLift(P, P.x0 + per + P.bund / 2, mid), RICE.BUND_H, '가운데 둑');
  assert.equal(RICE.bundLift(P, P.x0 + P.bund + P.size / 2, mid), 0, '논 한가운데');
  assert.equal(RICE.bundLift(P, P.x0 - 1, mid), 0, '논 밖');
  assert.equal(RICE.bundLift(P, 0, 0), 0, '마당');
  const half = RICE.bundLift(P, P.x0 - RICE.BUND_EASE / 2, mid);
  assert.ok(half > 0 && half < RICE.BUND_H);
});

test('반려견 재주: 앉아는 앉고 손은 앞발을 들며, 시작과 끝에서는 선 자세', async () => {
  const { trickPose } = await import('../src/game/view/pet.js');
  const DUR = 1.8;
  assert.deepEqual(trickPose('sit', 0, DUR), { sit: 0, paw: 0 });
  assert.equal(trickPose('sit', 0.8, DUR).sit, 1);
  assert.equal(trickPose('sit', 0.8, DUR).paw, 0);
  assert.ok(trickPose('paw', 0.9, DUR).paw > 0.9);
  assert.equal(trickPose('paw', DUR, DUR).sit, 0);
});

test('광장 동상 자리는 밭(가장자리 흙 포함)과 겹치지 않음', () => {
  const F = LAYOUT.farm, BASE = 1.3;
  const [x0, x1, z0, z1] = [F.origin.x - F.cols * F.tile / 2, F.origin.x + F.cols * F.tile / 2, F.origin.z - F.rows * F.tile / 2, F.origin.z + F.rows * F.tile / 2];
  for (const [x, z] of STATUE_SPOTS) assert.ok(x < x0 - BASE || x > x1 + BASE || z < z0 - BASE || z > z1 + BASE, `${x},${z}`);
});

test('트랙터에 탄 유니코의 뿔 끝이 지붕(2.68m) 아래', () => {
  const s = RIDES.find((r) => r.id === 'tractor').seat, ROOF = 2.68, HORN = 2.0, SIT = 0.1;
  assert.ok(s.h + (HORN - SIT) * s.scale < ROOF);
});

test('방 창문: 밤에 처음 들어갔다가 아침이 되면 낮 유리색으로 돌아옴', async () => {
  const src = (await import('node:fs')).readFileSync(new URL('../src/game/view/home_view.js', import.meta.url), 'utf8');
  const line = src.match(/this\.roomGlass\.color\.setHex\(.*?\);/)[0], DAY = 0x9fd3ea;
  const run = new Function('night', 'GLASS_DAY', line);
  let hex = DAY;
  const self = { roomGlass: { color: { setHex: (h) => { hex = h; }, getHex: () => hex } } };
  run.call(self, 1, DAY);
  assert.notEqual(hex, DAY);
  run.call(self, 0, DAY);
  assert.equal(hex, DAY);
});

test('반려견 돌보기 구도: 선택지가 오른쪽 기둥으로 뜨는 화면에서는 어느 쪽에서 불러도 내가 콩이 오른쪽에', async () => {
  const { Pet } = await import('../src/game/view/pet.js');
  const { ndcX } = await import('../src/game/cutscene.js');
  const W = 1280, H = 720, old = [globalThis.innerWidth, globalThis.innerHeight];
  globalThis.innerWidth = W; globalThis.innerHeight = H;
  try {
    const cam = { fov: 45, aspect: W / H }, v = Object.create(Pet.prototype);
    v.game = { camera: cam, world: { obstacles: [], boxes: [] } };
    const me = { x: 0, z: 0 }, dog = { x: 1.4, z: 0 };
    for (const here of [1, -1]) {
      const s = v._careShot(me, dog, here), x = (p, y) => ndcX(s.pos, s.look, p, y, cam.fov, cam.aspect);
      assert.ok(x(me, 1) > x(dog, 0.45), `${here} 쪽`);
    }
  } finally { [globalThis.innerWidth, globalThis.innerHeight] = old; }
});

test('마을 완성 컷신: 말하는 동안 한 바퀴 도는 동작을 쓰지 않음 (등이 보이지 않게)', async () => {
  const { GameProgress } = await import('../src/game/game_progress.js').then((m) => ({ GameProgress: Object.values(m).find((x) => x?.townFinale || x?.prototype?.townFinale) }));
  const fn = GameProgress.townFinale || GameProgress.prototype.townFinale;
  let steps = null;
  const at = { position: { x: 0, y: 0, z: 0 } };
  fn.call({ npcs: { list: [{ id: 'guide', name: '강아지', u: { group: at } }] }, player: { position: at.position, unico: {} }, cinema: { play: (s) => { steps = s; } } });
  const emotes = steps.flatMap((s) => [s.face && s.emote, ...(s.say || []).map((l) => l.emote)]).filter(Boolean);
  assert.ok(emotes.length >= 2);
  assert.ok(!emotes.includes('cheer'));
  assert.equal(steps.at(-1).wait > 0 && typeof steps.at(-2).run, 'function', '끝은 폭죽을 볼 시간을 둠');
  let fired = 0;
  steps.at(-2).run.call({});
  fn.call({ npcs: { list: [] }, fx: { fireworks: () => fired++ }, player: { position: at.position, unico: { group: at } }, cinema: { play: (s) => { steps = s; } } });
  for (const s of steps) s.run?.();
  assert.equal(fired, 1);
});

test('낚시꾼 고양이: 가게 처마 밑에서는 우산을 펴지 않고, 다른 곳에서는 폄', async () => {
  const { underAwning } = await import('../src/game/view/npcs.js');
  const F = LAYOUT.npcs.fisher;
  assert.ok(underAwning('fisher', F));
  assert.ok(!underAwning('fisher', { x: F.x + 5, z: F.z }));
  assert.ok(!underAwning('granny', F));
});

test('간판: 밤에는 덜 빛나고(번지지 않게) 낮에는 그대로', async () => {
  const { signLight } = await import('../src/game/view/koat_view.js');
  assert.equal(signLight(1), 1);
  assert.ok(signLight(0) < 0.7 && signLight(0) > 0.4);
  assert.equal(signLight(undefined), 1);
});

test('축제 연등: 등마다 바로 아래 땅에 불빛 원판이 땅 높이를 따라 깔림 (그리기 횟수는 빛무리와 함께 1번)', async () => {
  const { haloGeometry, POOL } = await import('../src/game/view/festival_yard.js');
  const { heightAt } = await import('../src/game/terrain.js');
  const pts = [[-3, 3.5, -6], [4, 3.4, -7]], g = haloGeometry(pts), p = g.attributes.position, k = g.attributes.ground;
  const N = (POOL.n + 1) ** 2;
  assert.equal(p.count, pts.length * (4 + N));
  let ground = 0;
  for (let i = 0; i < p.count; i++) if (k.getX(i)) { ground++; assert.ok(Math.abs(p.getY(i) - heightAt(p.getX(i), p.getZ(i)) - POOL.lift) < 1e-4); }
  assert.equal(ground, pts.length * N);
  assert.ok(Math.max(...g.index.array) < p.count);
});

test('전망대: "한눈에 보여!"라고 말하는 동안 마을 가운데가 화면 위쪽 절반에 보임 (땅을 내려다보지 않음)', async () => {
  const THREE = await import('three');
  const { ExploreView } = await import('../src/game/view/explore_view.js');
  const { HILLS } = await import('../src/game/terrain.js');
  for (const H of HILLS) {
    let steps = null;
    const game = { world: { day: 1 }, playerName: '나', player: { unico: { playAction() {} } }, cinema: { play: (s) => { steps = s; } } };
    ExploreView.prototype.view.call({ game, seen: {}, postcards: { date: () => null } }, { H, x: H.lookout.x, z: H.lookout.z });
    const k = steps.findIndex((s) => s.say), [pos, look] = steps[k - 1].cam;
    const cam = new THREE.PerspectiveCamera(45, 1.6, 0.1, 500); cam.position.set(...pos); cam.lookAt(...look); cam.updateMatrixWorld();
    const v = new THREE.Vector3(0, 0, 0).project(cam);
    assert.ok(Math.abs(v.x) < 0.5 && v.y > 0 && v.y < 0.9, `${H.name}: ${v.x.toFixed(2)}, ${v.y.toFixed(2)}`);
  }
});

test('젖소는 짜기, 양은 깎기, 닭은 줍기 동작으로 얻음 — 생산물은 동작이 끝날 즈음 솟음', async () => {
  const { RanchView } = await import('../src/game/view/ranch_view.js');
  const run = (type) => {
    let act = null, len = 0;
    const game = { world: { scene: { add() {} }, heightAt: () => 0 }, audio: { play() {} }, fx: { toss() {}, burst() {} }, juice: { pop() {} },
      player: { position: { x: 0, z: 0 }, unico: { playAction(a, s, beat) { act = a; len = s; beat?.(0); } } } };
    const v = Object.assign(Object.create(RanchView.prototype), { game });
    const e = { a: { type }, wait: 0, top: 1, m: { position: { x: 0, z: 1.6 }, rotation: { y: 0 } } };
    const wait = v._gather(e);
    for (let i = 0; i < 30; i++) v._stepIn(1 / 60);
    return { act, len, wait, d: Math.hypot(e.m.position.x, e.m.position.z), pail: !!v.pail?.visible };
  };
  const cow = run('cow'), sheep = run('sheep'), hen = run('chicken');
  assert.deepEqual([cow.act, sheep.act, hen.act], ['milk', 'shear', 'plant']);
  assert.deepEqual([cow.pail, sheep.pail, hen.pail], [true, false, false]);
  for (const r of [cow, sheep]) {
    assert.ok(r.wait > r.len * 0.7 && r.wait <= r.len, '다 짠/깎은 뒤에 솟음');
    assert.ok(r.d < 1.1, `손 닿는 거리로 다가옴 (${r.d.toFixed(2)}m)`);
  }
});

test('KOAT 광장: 가로등이 부스 앞·안내데스크·출입구 길을 막지 않음', async () => {
  const { LAYOUT } = await import('../src/game/world.js');
  const K = LAYOUT.koat, [x0, z0, x1, z1] = K.plaza;
  const lamps = LAYOUT.props.filter(([n, x, z]) => n === 'lamp' && x > x0 && x < x1 && z > z0 && z < z1);
  assert.ok(lamps.length >= 4, '밤에 광장을 밝힘');
  const keep = [[K.desk.x, K.desk.z], [K.gate.x, K.gate.z], ...K.booths.map((b) => [b.x + Math.sin(b.rot) * 2.7, b.z + Math.cos(b.rot) * 2.7])];
  for (const [, x, z] of lamps) for (const [kx, kz] of keep) assert.ok(Math.hypot(x - kx, z - kz) > 1.3, `가로등 (${x}, ${z}) — 자리 (${kx}, ${kz})`);
});

test('밤에 캄캄하던 곳(새 마을·트랙터 창고·방앗간·KOAT)에서 9m 안에 가로등이 있음', async () => {
  const { LAYOUT: L } = await import('../src/game/world.js');
  const lamps = L.props.filter(([n]) => n === 'lamp');
  for (const [n, x, z] of [['새 마을 갈림길', -22.5, 3.6], ['트랙터 창고', L.shed.x, L.shed.z], ['방앗간', L.mill.x, L.mill.z], ['KOAT 입구', L.koat.gate.x, L.koat.gate.z]]) {
    const d = Math.min(...lamps.map(([, a, b]) => Math.hypot(a - x, b - z)));
    assert.ok(d < 9, `${n}: ${d.toFixed(1)}m`);
  }
});

test('낚은 물고기: 카메라 쪽으로 돌아서 옆모습으로 들어 보이고, 끝나면 다시 물 쪽을 봄 (그새 움직였으면 그대로)', async () => {
  const { NatureView } = await import('../src/game/view/nature_view.js');
  const run = (move) => {
    const u = { facing: 3, yaw: 0.4, label: { visible: false } }, rot = [];
    const m = { position: { set() {} }, rotation: { set: (...a) => rot.push(a) }, userData: { tail: { rotation: {} }, dispose() {} } };
    const v = { game: { player: { position: { x: 0, y: 0, z: 0 }, unico: u, arrow: {} }, world: { scene: { remove() {} } }, fx: { burst() {} } }, catchShow: { m, t: 0, back: 3, face: 0.4 }, _catchBack: 3 };
    u.facing = 0.4;
    NatureView.prototype._animateCatch.call(v, 0.5);
    assert.equal(NatureView.prototype._waterFacing.call(v), 3, '자랑 중에 다시 던져도 물 쪽');
    if (move) u.facing = 1.2;
    NatureView.prototype._animateCatch.call(v, 1.6);
    return { u, y: rot[0][1] };
  };
  const a = run(false), b = run(true);
  assert.equal(a.u.facing, 3);
  assert.equal(b.u.facing, 1.2);
  assert.equal(a.y, a.u.yaw, '몸길이(x 축)가 보는 방향과 직각 → 옆모습');
});

test('감정표현: 혼자면 카메라를, 곁에 사람이 있으면 그 사람을 보고, 걷는 중·헤엄·운전 중엔 보던 쪽 그대로', async () => {
  const { faceCamera } = await import('../src/ui/actionbar.js');
  const run = (P = {}, o = {}) => {
    const u = { facing: 2, ...P.unico }, g = { followCam: { yaw: 0.7 }, net: { remote: new Map() }, npcs: { list: [] }, ...o, player: { position: { x: 0, z: 0 }, ...P, unico: u } };
    faceCamera(g);
    return u.facing;
  };
  const at = (x) => ({ group: { position: { x, z: 0 } } });
  assert.equal(run(), 0.7);
  assert.equal(run({ swimming: true }), 2);
  assert.equal(run({ moveTarget: {} }), 2);
  assert.equal(run({ unico: { riding: true } }), 2);
  assert.equal(run({}, { npcs: { list: [{ u: at(3) }] } }), Math.PI / 2);
  assert.equal(run({}, { net: { remote: new Map([[1, { unico: at(3) }]]) } }), Math.PI / 2);
  assert.equal(run({}, { npcs: { list: [{ u: at(9) }] } }), 0.7);
});

test('주민 답인사: 곁에서 감정표현을 하면 그 주민이 몸을 돌리고 답할 준비를 함. 걷거나 자는 중이면 그대로', async () => {
  const { faceCamera } = await import('../src/ui/actionbar.js');
  const { NPCs } = await import('../src/game/view/npcs.js');
  const run = (o = {}, pose = 'wave') => {
    const e = { u: { moving: false, group: { position: { x: 2, z: 0 } } }, ...o };
    const g = { followCam: { yaw: 0 }, player: { position: { x: 0, z: 0 }, unico: { facing: 0 } } };
    g.npcs = { list: [e], game: g, reply: NPCs.prototype.reply };
    faceCamera(g, pose);
    return e;
  };
  const e = run();
  assert.equal(e.replyAct, 'wave');
  assert.ok(e.replyT > 0);
  assert.equal(e.turnTo, -Math.PI / 2);
  assert.equal(run({ dozing: true }).replyAct, undefined);
  assert.equal(run({}, 'nope').replyAct, undefined);
});

test('옷장이 열리면 목표 카드가 내 유니코와 이름표를 가리지 않음', () => {
  assert.match(readFileSync(new URL('../src/ui/theme/panels.css', import.meta.url), 'utf8'), /#ui:has\(> \.wardrobe\) > \.objective \{ visibility: hidden/);
});

test('선물 장면(옆모습): 받는 쪽 앞을 기둥이 가리면 반대편에서 찍음', async () => {
  const { faceShot } = await import('../src/game/cutscene.js');
  const who = (x, z) => ({ group: { position: { x, y: 0, z } }, headH: 1.2, scale: 1 });
  const giver = who(3.5, 10.8), taker = who(0, 9), step = { face: giver, with: taker, profile: true };
  const at = (soft) => faceShot(step, { x: 0, y: 4, z: 0 }, 45, 1.6, () => false, { soft });
  const free = at(() => false).pos;
  // 받는 쪽과 카메라 사이 가운데에 기둥을 세움
  const px = free[0] / 2, pz = (free[2] + 9) / 2, POLE = 0.35;
  const pole = (x, z) => Math.hypot(x - px, z - pz) < POLE;
  const c = at(pole).pos;
  let hit = 0;
  for (let k = 1; k <= 20; k++) { const t = k / 20; if (pole(c[0] * (1 - t), c[2] + (9 - c[2]) * t)) hit++; }
  assert.equal(hit, 0);
});

test('인트로·대화: 한 바퀴 도는 만세 대신 콩콩 뛰는 동작 (말할 때 등이 보이지 않게)', () => {
  const src = (f) => readFileSync(new URL(`../src/game/${f}`, import.meta.url), 'utf8');
  assert.doesNotMatch(src('story_scenes.js'), /'cheer'/);
  assert.doesNotMatch(src('view/npcs.js'), /e\.u\.playAction\('cheer'/);
});

test('컷신·대화가 끝날 때: 카메라가 거의 돌아온 뒤에 이름표를 켬 (크게 확대된 이름표가 스치지 않게)', async () => {
  const { Cinematics } = await import('../src/game/cutscene.js');
  const { Vector3, PerspectiveCamera } = await import('three');
  const label = { visible: false }, me = { labelAlways: true, label };
  const c = Object.assign(Object.create(Cinematics.prototype), { blend: 1, want: 1, hidden: [me], t: 1, _lens() {}, pos: new Vector3(), look: new Vector3(), _fp: new Vector3(), _fl: new Vector3(), game: { camera: new PerspectiveCamera(), followCam: { smooth: new Vector3(0, 0, 1) } } });
  c.release();
  c.update(0.016);
  assert.equal(label.visible, false);
  c.blend = 0.0021; c.update(0.016);
  assert.equal(label.visible, true);
  assert.equal(c.hidden, null);
});

test('채팅: 가로 601~1340px 창에서 입력칸 너비가 가운데 안내 글 자리를 비움', () => {
  const css = readFileSync(new URL('../src/ui/css/chat.css', import.meta.url), 'utf8');
  assert.match(css, /max-width: 1340px\) \{ \.chat \{ bottom: 112px; width: clamp\(180px, calc\(50vw - 210px\), 320px\)/);
});
