/**
 * 땅 음영 굽기 — 나무·건물·울타리·소품이 땅에 드리우는 부드러운 그늘을 실제 모양대로 미리 계산해 그림 한 장으로 만듦.
 *
 *   npm run dev                              # 다른 터미널
 *   node scripts/bake-ground-ao.mjs [URL]    # 기본 http://localhost:5173/  (npm run bake:ao)
 *
 * 하는 일:
 *  1. tools/ground-ao/ground_ao.cpp 를 컴파일하고 자체 점검(--selftest)
 *  2. 게임을 열어 땅을 칠하기 직전의 장면(놓인 물체의 삼각형, 땅 높이)을 받아 옴
 *  3. C++ 프로그램이 칸마다 하늘이 가려진 정도를 계산
 *  4. public/textures/ground_ao.png (그늘 색 + 투명도) 와 src/game/ground_ao_meta.js (배치 열쇠) 를 씀
 *
 * 나무·건물·소품의 자리나 모델을 바꾸면 다시 구울 것. 굽지 않아도 게임은 돌아감 (열쇠가 달라 둥근 얼룩으로 대신 칠함).
 * 필요한 것: C++17 컴파일러(c++), Playwright. 게임을 하는 쪽에는 필요 없음.
 */
import { execFileSync } from 'node:child_process';
import { mkdtempSync, writeFileSync, readFileSync, mkdirSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { deflateSync, crc32 } from 'node:zlib';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';

const PAGE = process.argv.slice(2).find((a) => /^https?:/.test(a)) || 'http://localhost:5173/';
const ROOT = fileURLToPath(new URL('..', import.meta.url));
/** 그림 한 변의 칸 수. 한 칸이 약 17cm (울타리 기둥 굵기) */
const SIZE = 768;
/** 그늘 색 (둥근 얼룩과 같은 어두운 풀빛) */
const SHADE = [30, 45, 20];
/** 가림 정도 → 투명도 = GAIN × 가림^CURVE (MAX 까지). CURVE < 1 이라 벽에서 2~4m 떨어진 옅은 그늘도 눈에 보임 */
const GAIN = 1.1, CURVE = 0.7, MAX_ALPHA = 0.58;

function png(size, rgba) {
  const chunk = (type, data) => {
    const body = Buffer.concat([Buffer.from(type, 'latin1'), data]);
    const out = Buffer.alloc(body.length + 8);
    out.writeUInt32BE(data.length, 0);
    body.copy(out, 4);
    out.writeUInt32BE(crc32(body) >>> 0, body.length + 4);
    return out;
  };
  const head = Buffer.alloc(13);
  head.writeUInt32BE(size, 0); head.writeUInt32BE(size, 4);
  head[8] = 8; head[9] = 6; // 8비트 RGBA
  const rows = Buffer.alloc(size * (size * 4 + 1));
  for (let y = 0; y < size; y++) rgba.copy(rows, y * (size * 4 + 1) + 1, y * size * 4, (y + 1) * size * 4);
  return Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), chunk('IHDR', head), chunk('IDAT', deflateSync(rows, { level: 9 })), chunk('IEND', Buffer.alloc(0))]);
}

// 페이지 안에서 실행: 땅을 칠하기 직전 world.js 가 부름
function installDump(size) {
  globalThis.__unicoAoDump = (world, heightAt) => {
    const objs = [...new Set([...(world.aoCasters || []), ...(world.staticObjs || [])])];
    let tris = new Float32Array(1 << 20), n = 0, reach = 0, casters = 0;
    const a = { x: 0, y: 0, z: 0 };
    const put = (pos, i, e) => {
      const x = pos.getX(i), y = pos.getY(i), z = pos.getZ(i);
      a.x = e[0] * x + e[4] * y + e[8] * z + e[12]; a.y = e[1] * x + e[5] * y + e[9] * z + e[13]; a.z = e[2] * x + e[6] * y + e[10] * z + e[14];
      tris[n++] = a.x; tris[n++] = a.y; tris[n++] = a.z;
      reach = Math.max(reach, Math.abs(a.x), Math.abs(a.z));
    };
    for (const o of objs) {
      o.updateMatrixWorld(true);
      let used = false;
      o.traverse((m) => {
        if (!m.isMesh || m.isSkinnedMesh || !m.visible || m.material?.transparent) return; // 비닐·유리·물은 하늘을 가리지 않음
        const pos = m.geometry.attributes.position, idx = m.geometry.index, count = idx ? idx.count : pos.count;
        if (tris.length < n + count * 3) { const grown = new Float32Array(Math.max(tris.length * 2, n + count * 3)); grown.set(tris); tris = grown; }
        for (let i = 0; i < count; i++) put(pos, idx ? idx.getX(i) : i, m.matrixWorld.elements);
        used = true;
      });
      if (used) casters++;
    }
    // 그림이 덮는 넓이: 가장 먼 물체 + 그늘이 닿는 거리, 4m 단위로 올림 (땅 그림보다 크지 않게)
    const extent = Math.min(world.groundSize, Math.ceil((reach + 7) * 2 / 4) * 4);
    const heights = new Float32Array(size * size), cell = extent / size;
    for (let z = 0; z < size; z++) for (let x = 0; x < size; x++) heights[z * size + x] = heightAt((x + 0.5) * cell - extent / 2, (z + 0.5) * cell - extent / 2);
    globalThis.__aoScene = { key: (world.aoKey >>> 0).toString(16).padStart(8, '0'), extent, casters, heights, tris: tris.subarray(0, n) };
  };
}

async function pull(page, name) {
  const total = await page.evaluate((k) => globalThis.__aoScene[k].byteLength, name);
  const parts = [];
  for (let from = 0; from < total; from += 6e6) {
    parts.push(Buffer.from(await page.evaluate(([k, f, t]) => {
      const src = globalThis.__aoScene[k], bytes = new Uint8Array(src.buffer, src.byteOffset + f, t - f);
      let s = '';
      for (let i = 0; i < bytes.length; i += 32768) s += String.fromCharCode.apply(null, bytes.subarray(i, i + 32768));
      return btoa(s);
    }, [name, from, Math.min(total, from + 6e6)]), 'base64'));
  }
  return Buffer.concat(parts);
}

const work = mkdtempSync(join(tmpdir(), 'unico-ao-'));
const exe = join(work, 'ground_ao');
execFileSync('c++', ['-O2', '-std=c++17', '-pthread', join(ROOT, 'tools/ground-ao/ground_ao.cpp'), '-o', exe], { stdio: 'inherit' });
execFileSync(exe, ['--selftest'], { stdio: 'inherit' });

const { chromium } = createRequire(import.meta.url)('playwright');
const browser = await chromium.launch();
let scene, heights, tris;
try {
  const page = await browser.newPage({ viewport: { width: 800, height: 600 } });
  await page.addInitScript(installDump, SIZE);
  await page.goto(PAGE + (PAGE.includes('?') ? '&' : '?') + 'quality=low');
  await page.waitForSelector('#start-btn:not([disabled])', { timeout: 120000 });
  await page.evaluate(() => document.getElementById('start-btn').click());
  await page.waitForFunction(() => globalThis.__aoScene, null, { timeout: 60000 });
  scene = await page.evaluate(() => ({ key: globalThis.__aoScene.key, extent: globalThis.__aoScene.extent, casters: globalThis.__aoScene.casters }));
  heights = await pull(page, 'heights');
  tris = await pull(page, 'tris');
} finally { await browser.close(); }

const triangles = tris.length / 36;
const head = Buffer.alloc(16);
head.write('UGAO', 0, 'latin1'); head.writeInt32LE(SIZE, 4); head.writeFloatLE(scene.extent, 8); head.writeInt32LE(triangles, 12);
writeFileSync(join(work, 'scene.bin'), Buffer.concat([head, heights, tris]));
execFileSync(exe, [join(work, 'scene.bin'), join(work, 'out.raw')], { stdio: 'inherit' });
const occ = readFileSync(join(work, 'out.raw'));
if (occ.length !== SIZE * SIZE) throw new Error(`결과 크기가 다름: ${occ.length}`);

const rgba = Buffer.alloc(SIZE * SIZE * 4);
for (let i = 0; i < occ.length; i++) {
  rgba[i * 4] = SHADE[0]; rgba[i * 4 + 1] = SHADE[1]; rgba[i * 4 + 2] = SHADE[2];
  rgba[i * 4 + 3] = Math.round(Math.min(MAX_ALPHA, GAIN * (occ[i] / 255) ** CURVE) * 255);
}
const file = png(SIZE, rgba);
mkdirSync(join(ROOT, 'public/textures'), { recursive: true });
writeFileSync(join(ROOT, 'public/textures/ground_ao.png'), file);
writeFileSync(join(ROOT, 'src/game/ground_ao_meta.js'),
  `// 만든 파일: scripts/bake-ground-ao.mjs 가 씀 (손으로 고치지 않음). 물체 배치를 바꾸면 npm run bake:ao 로 다시 구울 것.\n`
  + `export const GROUND_AO = { key: '${scene.key}', extent: ${scene.extent}, size: ${SIZE}, casters: ${scene.casters}, triangles: ${triangles} };\n`);
console.log(`땅 음영: 물체 ${scene.casters}개 · 삼각형 ${triangles.toLocaleString()}개 · ${scene.extent}m · ${SIZE}px · ${(file.length / 1024).toFixed(0)}KB · 열쇠 ${scene.key}`);
