/**
 * 캐릭터 몸 메시의 주변 가림(AO)을 Blender(Cycles)로 굽는다 — blender/bake_ao.py 를 부름.
 * 팔(armL·armR 뼈를 가중치 1 로 따르는 닫힌 덩어리)은 몸과 따로 굽는다: 몸 속에 묻힌 팔 뿌리가 까맣게
 * 구워지면 팔을 들 때 어깨에 검은 얼룩이 드러남.
 *
 * Blender 파이썬: 환경 변수 UNICO_BPY_PYTHON (bpy 모듈이 든 python, 예: venv/bin/python) → 없으면 python3.
 * 설치: python3.13 -m venv bpyenv && bpyenv/bin/pip install bpy
 */
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const SCRIPT = fileURLToPath(new URL('../../blender/bake_ao.py', import.meta.url));
/**
 * AO 를 재는 거리(m)와 샘플 수: 캐릭터 키 약 1.8 m — 목 밑·겨드랑이·귀 사이 정도의 가림만.
 * smooth·levels·open: 잡음 걷기 (이웃 평균 횟수, 단계 수, 이 값 이상은 완전히 트인 것으로) — 주민 bin 예산(560KB) 안에 들게
 */
export const AO_BAKE = { distance: 0.3, samples: 64, smooth: 4, levels: 16, open: 0.92 };
export const BPY_PYTHON = process.env.UNICO_BPY_PYTHON || 'python3';

/** bpy 를 쓸 수 있는지 (없으면 굽기 스크립트가 알기 쉬운 오류로 멈춤) */
export function bpyAvailable() {
  try { execFileSync(BPY_PYTHON, ['-c', 'import bpy'], { stdio: 'ignore' }); return true; } catch { return false; }
}

/**
 * @param geometry position·index·skinIndex·skinWeight 를 가진 BufferGeometry (쉬는 자세)
 * @param boneNames 뼈 이름 (skinIndex 순서)
 * @returns Float32Array(n) — 1 트인 곳, 0 완전히 가려진 곳
 */
export function bakeAO(geometry, boneNames) {
  const P = geometry.attributes.position.array, I = geometry.index.array;
  const SI = geometry.attributes.skinIndex, SW = geometry.attributes.skinWeight;
  const n = P.length / 3, t = I.length / 3;
  const armL = boneNames.indexOf('armL'), armR = boneNames.indexOf('armR');
  const grp = new Uint8Array(n);
  for (let i = 0; i < n; i++) {
    if (SW.getX(i) < 0.999) continue; // 팔 정점은 팔 뼈 하나를 가중치 1 로 따름 (tests/unc2.test.js)
    const b = SI.getX(i);
    grp[i] = b === armL && armL >= 0 ? 1 : b === armR && armR >= 0 ? 2 : 0;
  }
  const buf = Buffer.alloc(12 + n * 12 + t * 12 + n);
  buf.writeUInt32LE(n, 0); buf.writeUInt32LE(t, 4); buf.writeUInt32LE(3, 8);
  let o = 12;
  for (let i = 0; i < n * 3; i++, o += 4) buf.writeFloatLE(P[i], o);
  for (let i = 0; i < t * 3; i++, o += 4) buf.writeUInt32LE(I[i], o);
  Buffer.from(grp.buffer).copy(buf, o);
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'unico-ao-'));
  try {
    const src = path.join(dir, 'in.bin'), dst = path.join(dir, 'out.bin');
    fs.writeFileSync(src, buf);
    execFileSync(BPY_PYTHON, [SCRIPT, src, dst, String(AO_BAKE.distance), String(AO_BAKE.samples)], { stdio: ['ignore', 'ignore', 'inherit'] });
    const out = fs.readFileSync(dst);
    if (out.length !== n * 4) throw new Error(`AO 굽기 결과 크기가 다름: ${out.length} ≠ ${n * 4}`);
    return tidy(new Float32Array(out.buffer.slice(out.byteOffset, out.byteOffset + out.length)), I, grp);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
}

/**
 * 샘플 잡음 걷기: 이웃 정점(같은 그룹)과 smooth 번 평균 → open 이상은 1, 나머지는 levels 단계로 맞춤.
 * 잡음이 줄어 얼룩이 안 보이고, bin 압축도 잘 됨 (12-05: 잡음 그대로면 주민 12개 gzip +22KB 로 예산 초과)
 */
export function tidy(ao, index, grp) {
  const n = ao.length, nb = Array.from({ length: n }, () => new Set());
  for (let t = 0; t < index.length; t += 3) for (let j = 0; j < 3; j++) {
    const a = index[t + j], b = index[t + (j + 1) % 3];
    if (grp[a] === grp[b]) { nb[a].add(b); nb[b].add(a); }
  }
  let cur = Float32Array.from(ao);
  for (let it = 0; it < AO_BAKE.smooth; it++) {
    const next = new Float32Array(n);
    for (let i = 0; i < n; i++) { let s = cur[i], c = 1; for (const j of nb[i]) { s += cur[j]; c++; } next[i] = s / c; }
    cur = next;
  }
  const L = AO_BAKE.levels - 1;
  for (let i = 0; i < n; i++) cur[i] = cur[i] >= AO_BAKE.open ? 1 : Math.round(Math.max(0, cur[i]) * L) / L;
  return cur;
}
