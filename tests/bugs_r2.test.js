// 서버 거절 접속 · 꽉 찬 방 · 망가진 저장 · 보관함 가득 · 두 번 눌린 판매
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import net from 'node:net';
import { spawn } from 'node:child_process';
import { Rooms } from '../server/rooms.js';
import { migrate } from '../src/game/save.js';
import { Economy } from '../src/game/sim/economy.js';
import { Orders } from '../src/game/sim/farmcraft.js';
import * as decor from '../src/game/sim/decor.js';

const read = (p) => fs.readFileSync(new URL(`../${p}`, import.meta.url), 'utf8');
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const MIGRATE_MS = 200; // 버전 올리기가 이보다 오래 걸리면 화면이 멈춘 것

test('서버: 바로 거절되는 접속이 잘못된 프레임을 보내도 서버가 살아 있음', async (t) => {
  const port = 20000 + Math.floor(Math.random() * 2000);
  const srv = spawn(process.execPath, ['server/index.js'], { env: { ...process.env, PORT: String(port), ALLOWED_ORIGINS: 'https://ok.example' }, stdio: 'ignore' });
  t.after(() => srv.kill());
  const open = () => new Promise((res) => { const s = net.connect(port, '127.0.0.1'); s.on('connect', () => res(s)); s.on('error', () => res(null)); });
  let s = null;
  for (let i = 0; i < 80 && !(s = await open()); i++) await sleep(100);
  assert.ok(s, '서버가 켜짐');
  s.on('error', () => {});
  s.write('GET /ws HTTP/1.1\r\nHost: x\r\nUpgrade: websocket\r\nConnection: Upgrade\r\nSec-WebSocket-Key: dGhlIHNhbXBsZSBub25jZQ==\r\nSec-WebSocket-Version: 13\r\n\r\n');
  await new Promise((r) => s.once('data', r));
  s.write(Buffer.from([0x82, 0x05, 1, 2, 3, 4, 5])); // 마스크 없는 프레임
  await sleep(400);
  assert.equal(srv.exitCode, null);
  const again = await open();
  assert.ok(again, '다음 접속을 받음');
  again.destroy(); s.destroy();
});

test('원하는 방이 꽉 찼으면 자리가 있는 가장 낮은 번호 방으로 감', () => {
  const ws = () => ({ readyState: 1, send() {} });
  const R = new Rooms({ maxPlayers: 1, maxRooms: 3 });
  R.join(ws(), 'a', '1번 농장');
  assert.equal(R.join(ws(), 'b', '1번 농장')?.room.name, '2번 농장');
  R.join(ws(), 'c');
  assert.equal(R.join(ws(), 'd', '1번 농장'), null, '모두 꽉 참');
});

test('망가진 저장: 이상한 버전은 바로 끝나고, 빈 가방 칸과 주문 기록은 기본값으로', () => {
  const t0 = performance.now();
  migrate({ v: -3e6 });
  assert.ok(performance.now() - t0 < MIGRATE_MS);
  const e = new Economy();
  e.load({ money: 5, inventory: { crops: null, items: 'x', seeds: [] } });
  assert.equal(e.count('carrot'), 0);
  e.addItem('compost', 2);
  assert.equal(e.count('compost'), 2);
  const O = new Orders();
  O.load({ day: 3, done: 'x' });
  assert.ok(O.deliver(0, 3, 1, 1, () => true));
});

test('보관함이 99개로 가득 차면 가득 찼다고 알려 주고, 축제 가게는 엽전을 쓰기 전에 봄', () => {
  const s = new decor.DecorSim(), id = Object.keys(decor.DECOR_BY_ID)[0];
  assert.equal(s.isFull(id), false);
  s.store(id, 500);
  assert.equal(s.isFull(id), true);
  const f = read('src/ui/panels/festival.js');
  assert.ok(f.indexOf('sim.isFull') > 0 && f.indexOf('sim.isFull') < f.indexOf("eco.useItem('fest_token'"));
});

test('팔린 것이 없으면 판매로 세지 않고, 창을 바꾸면 달걀 받기 키를 놓음', () => {
  const m = read('src/ui/panels/market.js');
  assert.match(m, /const got = eco\.sell\(k, have\);\s*\n\s*if \(!\(got > 0\)\) return;/);
  assert.match(m, /const got = eco\.sell\(k, 1\); if \(!\(got > 0\)\) return;/);
  const e = read('src/ui/minigames/egg_catch.js');
  assert.match(e, /addEventListener\('blur', off\)/);
  assert.match(e, /removeEventListener\('blur', off\)/);
});
