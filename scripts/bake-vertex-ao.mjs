/**
 * 모델 표면 음영 굽기 — 나무 줄기·바위·덤불·건초처럼 정점이 촘촘한 모델의 틈과 안쪽을 Blender 로 계산해 정점 색(COLOR_0)에 곱해 둠.
 * 주변광 차폐(높음 품질 전용)가 꺼진 낮음·보통 품질에서도 틈이 어둡게 보임. 그리기 횟수·삼각형·셰이더는 그대로.
 *
 *   node scripts/bake-vertex-ao.mjs [--python <bpy 가 있는 파이썬>] [파일.glb ...]     (기본: 아래 FILES)
 *
 * 한 번 구운 파일은 건너뜀 (색에 두 번 곱해지지 않게). 다시 구우려면 git 으로 굽기 전 파일을 되돌린 뒤 실행.
 * 필요한 것: bpy (pip install bpy) 또는 Blender. 게임을 하는 쪽에는 필요 없음.
 */
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { NodeIO, getBounds } from '@gltf-transform/core';
import { ALL_EXTENSIONS } from '@gltf-transform/extensions';
import { dedup, prune, dequantize } from '@gltf-transform/functions';
import { MeshoptEncoder, MeshoptDecoder } from 'meshoptimizer';

const DIR = path.resolve('public/models');
/** 굽는 파일: 가지·잎 층이 서로 가리는 나무·통나무·바위 묶음. 덤불·바위 단품(볼록해서 달라지는 게 없음)과 건물·상자(큰 평면이라 얼룩져 보임)는 넣지 않음 */
export const FILES = ['q_nature.glb'];
/** 가장 가려진 정점의 밝기 (선형 값). 0.42 = 화면에서 약 68% 밝기: 틈이 까맣게 뭉개지지 않게 */
export const AO_FLOOR = 0.42;
/** 모델마다 이 순위(밝은 쪽 85%)의 정점을 '안 가려짐'으로 봄 → 잎이 겹친 나무도 전체가 어두워지지 않고 틈·안쪽만 어두워짐 */
export const AO_OPEN_RANK = 0.85;
/** 굽지 않는 재질: 꽃잎·열매처럼 밝아야 하는 작은 것 */
const SKIP_MATERIAL = /^(petal|berry|lily|mushroom|cream)/;
/** 자리 맞춤 칸 크기 (m)와, 같은 정점으로 보는 거리. 양자화 오차(모델 크기 / 65535)보다 넉넉히 큼 */
const CELL = 0.002, NEAR = 0.0015;
const cellOf = (v) => Math.floor(v / CELL);
const KEY = (i, j, k) => `${i},${j},${k}`;
/** 구운 점들 → 자리로 찾는 표. find(x, y, z) = NEAR 안에 있는 점들의 평균 밝기 (없으면 null) */
function lookup(points) {
  const cells = new Map();
  for (const p of points) {
    const k = KEY(cellOf(p[0]), cellOf(p[1]), cellOf(p[2]));
    if (!cells.has(k)) cells.set(k, []);
    cells.get(k).push(p);
  }
  return (x, y, z) => {
    const ci = cellOf(x), cj = cellOf(y), ck = cellOf(z);
    let sum = 0, n = 0;
    for (let i = ci - 1; i <= ci + 1; i++) for (let j = cj - 1; j <= cj + 1; j++) for (let k = ck - 1; k <= ck + 1; k++) {
      for (const p of cells.get(KEY(i, j, k)) || []) if (Math.hypot(p[0] - x, p[1] - y, p[2] - z) <= NEAR) { sum += p[3]; n++; }
    }
    return n ? sum / n : null;
  };
}

const args = process.argv.slice(2);
const pyAt = args.indexOf('--python');
const PYTHON = pyAt >= 0 ? args.splice(pyAt, 2)[1] : 'python3';
const files = args.length ? args : FILES;

await MeshoptEncoder.ready; await MeshoptDecoder.ready;
const io = new NodeIO().registerExtensions(ALL_EXTENSIONS).registerDependencies({ 'meshopt.encoder': MeshoptEncoder, 'meshopt.decoder': MeshoptDecoder });
const work = fs.mkdtempSync(path.join(os.tmpdir(), 'unico-vao-'));

for (const name of files) {
  const file = path.join(DIR, name);
  const doc = await io.read(file), root = doc.getRoot();
  if (root.getExtras().vertexAo) { console.log(`${name}: 이미 구움 → 건너뜀`); continue; }
  const before = fs.statSync(file).size;
  const boxes = (d) => JSON.stringify(d.getRoot().getDefaultScene().listChildren().map((n) => [n.getName(), getBounds(n)]));
  const box0 = boxes(doc);

  // 1. 압축·양자화를 푼 사본을 Blender 에 넘김 (Blender 는 meshopt 압축을 읽지 못함)
  const plain = await io.read(file);
  await plain.transform(dequantize());
  for (const e of plain.getRoot().listExtensionsUsed()) if (/meshopt|quantization/.test(e.extensionName)) e.dispose();
  const tmp = path.join(work, name), out = tmp + '.json';
  await io.write(tmp, plain);
  execFileSync(PYTHON, [path.resolve('blender/bake_vertex_ao.py'), tmp, out], { stdio: ['ignore', 'ignore', 'inherit'] });
  const baked = JSON.parse(fs.readFileSync(out, 'utf8'));

  // 2. 자리(1.5mm 안)로 맞춰 색에 곱함. 같은 자리의 정점(각진 모서리에서 갈라진 것)은 평균 → 모서리에서 색이 끊기지 않음
  let done = 0, missed = 0, darkest = 1, sum = 0;
  for (const top of root.getDefaultScene().listChildren()) {
    const points = baked[top.getName()] || [];
    const find = lookup(points);
    const sorted = points.map((q) => q[3]).sort((x, y) => x - y);
    const open = Math.max(0.05, sorted[Math.floor(sorted.length * AO_OPEN_RANK)] ?? 1);
    top.traverse((node) => {
      const mesh = node.getMesh();
      if (!mesh) return;
      const m = node.getWorldMatrix();
      for (const prim of mesh.listPrimitives()) {
        if (SKIP_MATERIAL.test(prim.getMaterial()?.getName() || '')) continue;
        const pos = prim.getAttribute('POSITION'), old = prim.getAttribute('COLOR_0'), n = pos.getCount();
        const C = new Uint8Array(n * 3), p = [], c = [];
        for (let i = 0; i < n; i++) {
          pos.getElement(i, p);
          const hit = find(m[0] * p[0] + m[4] * p[1] + m[8] * p[2] + m[12], m[1] * p[0] + m[5] * p[1] + m[9] * p[2] + m[13], m[2] * p[0] + m[6] * p[1] + m[10] * p[2] + m[14]);
          if (hit === null) missed++;
          const ao = hit === null ? 1 : Math.min(1, hit / open), v = AO_FLOOR + (1 - AO_FLOOR) * ao;
          darkest = Math.min(darkest, v); sum += v; done++;
          if (old) old.getElement(i, c); else c[0] = c[1] = c[2] = 1;
          for (let k = 0; k < 3; k++) C[i * 3 + k] = Math.round(Math.min(1, c[k] * v) * 255);
        }
        prim.setAttribute('COLOR_0', doc.createAccessor().setType('VEC3').setArray(C).setNormalized(true).setBuffer(pos.getBuffer() || root.listBuffers()[0]));
        if (old && !old.listParents().some((x) => x !== root)) old.dispose();
      }
    });
  }
  if (missed > done * 0.01) throw new Error(`${name}: 자리를 못 맞춘 정점이 너무 많음 (${missed}/${done})`);
  root.setExtras({ ...root.getExtras(), vertexAo: { floor: AO_FLOOR, tool: 'blender/bake_vertex_ao.py' } });
  await doc.transform(dedup(), prune());
  await io.write(file, doc);
  const after = await io.read(file);
  if (boxes(after) !== box0) throw new Error(`${name}: 굽고 나서 모델 크기가 달라짐`);
  console.log(`${name}: 정점 ${done}개 (못 맞춤 ${missed}) · 평균 밝기 ${(sum / done).toFixed(3)} · 가장 어두운 곳 ${darkest.toFixed(2)} · ${(before / 1024).toFixed(0)}KB → ${(fs.statSync(file).size / 1024).toFixed(0)}KB`);
}
