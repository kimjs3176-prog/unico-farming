/**
 * 캐릭터 몸을 Blender 로 다듬기 — blender/refine_character.py 를 부름 (굽기 전용).
 * SDF 한 덩어리 몸 → QuadriFlow 리메시 + 세분 + 원본에 붙이기 + 색 슬롯 옮기기 + 자동 웨이트(뼈 열)
 * Blender 파이썬은 ao_bake.mjs 와 같음 (UNICO_BPY_PYTHON).
 */
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import * as THREE from 'three';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { BPY_PYTHON } from './ao_bake.mjs';

const SCRIPT = fileURLToPath(new URL('../../blender/refine_character.py', import.meta.url));

/**
 * @param src { geometry (position·index), slotWeights Float32Array(n*S) } — 팔까지 이어진 한 덩어리 (buildUnicoGeometry joinArms)
 * @param bones [{ name, parent: 부모 번호 | -1, head: [x,y,z], tail: [x,y,z] }] — 순서 = skinIndex (게임 리그와 같게)
 * @param opts.faces QuadriFlow 목표 사각면 수 · opts.subdiv 세분 단계
 * @param opts.mirror 리메시 뒤 x>0 반을 거울로 붙여 좌우를 정확히 맞춤
 * @param opts.fine Uint8Array(n) — 1 인 원본 정점(귀처럼 가는 곳)까지 새 메시 끝을 당김 (blender/refine_character.py reach_tips)
 * @returns { geometry: position·normal·skinIndex·skinWeight·index, slotWeights: Float32Array(n*S) }
 */
export function refineInBlender(src, bones, { faces = 4000, subdiv = 1, fine = null, mirror = false } = {}) {
  const P = src.geometry.attributes.position.array, I = src.geometry.index.array, SW = src.slotWeights;
  const n = P.length / 3, t = I.length / 3, S = SW.length / n;
  const head = Buffer.alloc(16);
  head.writeUInt32LE(n, 0); head.writeUInt32LE(t, 4); head.writeUInt32LE(bones.length, 8); head.writeUInt32LE(S, 12);
  const bb = Buffer.alloc(bones.length * 60);
  bones.forEach((b, k) => {
    const o = k * 60;
    bb.write(b.name, o, 32, 'utf8');
    bb.writeInt32LE(b.parent, o + 32);
    [...b.head, ...b.tail].forEach((v, j) => bb.writeFloatLE(v, o + 36 + j * 4));
  });
  const f32 = (a) => Buffer.from(Float32Array.from(a).buffer);
  const input = Buffer.concat([head, bb, f32(P), Buffer.from(Uint32Array.from(I).buffer), f32(SW), ...(fine ? [Buffer.from(fine)] : [])]);
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'unico-refine-'));
  try {
    const inp = path.join(dir, 'in.bin'), out = path.join(dir, 'out.bin');
    fs.writeFileSync(inp, input);
    execFileSync(BPY_PYTHON, [SCRIPT, inp, out, String(faces), String(subdiv), mirror ? '1' : '0'], { stdio: ['ignore', process.env.UNICO_BPY_LOG ? 'inherit' : 'ignore', 'inherit'] });
    const b = fs.readFileSync(out);
    const ab = b.buffer.slice(b.byteOffset, b.byteOffset + b.length);
    const dv = new DataView(ab);
    const m = dv.getUint32(0, true), k = dv.getUint32(4, true);
    let o = 8;
    const take = (Ctor, len) => { const a = new Ctor(ab.slice(o, o + len * Ctor.BYTES_PER_ELEMENT)); o += len * Ctor.BYTES_PER_ELEMENT; return a; };
    const pos = take(Float32Array, m * 3), nor = take(Float32Array, m * 3), idx = take(Uint32Array, k * 3);
    const si = take(Uint8Array, m * 4), sw = take(Float32Array, m * 4), slots = take(Float32Array, m * S);
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    g.setAttribute('normal', new THREE.BufferAttribute(nor, 3));
    g.setAttribute('skinIndex', new THREE.BufferAttribute(si, 4));
    g.setAttribute('skinWeight', new THREE.BufferAttribute(sw, 4));
    g.setIndex(new THREE.BufferAttribute(idx, 1));
    return { geometry: g, slotWeights: slots, stats: { verts: m, tris: k } };
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
}

/**
 * 두 발 유니코 뼈의 자동 웨이트용 선분 (머리→꼬리, 게임 좌표). 순서·이름은 RIGS.biped.bones 그대로.
 * 뼈 열 웨이트는 선분에서 퍼지므로 실제 몸 부위를 따라 둠: 몸통 골반→목, 머리 목→정수리, 팔 어깨→손, 다리 엉덩이→발,
 * 갈기 뼈는 뒤통수·목덜미 갈기 안쪽 (12-05)
 */
export function heroBones(RIGS, bonePos, armOut, ARM_K) {
  const names = RIGS.biped.bones.map((b) => b[0]);
  const W = (n) => bonePos('biped', n).toArray();
  const hand = (sx) => {
    const s = W(sx < 0 ? 'armL' : 'armR');
    return armOut([sx * 0.43, 0.485, 0.065].map((v, i) => (v - s[i]) * ARM_K), sx).map((v, i) => s[i] + v);
  };
  const SEG = {
    body: [[0, 0.40, 0.02], [0, 0.98, 0]], head: [[0, 1.02, 0.04], [0, 1.70, 0.04]],
    legL: [[-0.135, 0.34, 0], [-0.135, 0.06, 0.04]], legR: [[0.135, 0.34, 0], [0.135, 0.06, 0.04]],
    armL: [W('armL'), hand(-1)], armR: [W('armR'), hand(1)],
    tail: [W('tail'), W('tail2')], tail2: [W('tail2'), W('tail3')], tail3: [W('tail3'), W('tail3').map((v, i) => v + [0, 0.12, -0.04][i])],
    maneH: [[0, 1.45, -0.37], [0, 1.15, -0.37]], maneN: [[0, 1.04, -0.3], [0, 0.88, -0.24]],
  };
  return RIGS.biped.bones.map(([n, p]) => ({ name: n, parent: p ? names.indexOf(p) : -1, head: SEG[n][0], tail: SEG[n][1] }));
}

/**
 * 팔 웨이트가 어깨 이음새에서 섞이는 폭(m): 팔 표면과 몸 표면까지 거리 차가 ±ARM_BAND/2 안이면 섞임.
 * ARM_SMOOTH: 이음새 안(거리 차 ARM_BAND 이내)의 몫을 메시 이웃과 평균하는 횟수 — 정점마다 거리로만 정하면
 * 몫이 들쭉날쭉해, 팔을 들 때 어깨에 가는 줄무늬로 늘어남 (12-05 만세 확대 사진).
 * 이음새 밖(분명히 팔·분명히 몸)은 0·1 그대로 고정해 평균이 몸통으로 번지지 않음
 */
export const ARM_BAND = 0.1, ARM_SMOOTH = 8;

/**
 * 팔 웨이트를 원래 모양(SDF)으로 다시 정함 (12-05, 사용자 "팔을 들고 점프할 때 인체 연결이 매우 어색해"):
 * 뼈 열 자동 웨이트는 팔 영향을 몸통 옆·목까지 넓게 퍼뜨려, 만세에서 몸통 윗부분이 팔과 함께 끌려 올라감.
 * → 팔 몫 = 0.5 + (몸까지 거리 − 팔까지 거리) / ARM_BAND (0..1) 를 이웃과 ARM_SMOOTH 번 평균.
 *   팔 위는 1, 몸통 위는 0, 이음새 몇 cm 만 섞임.
 *   나머지 몫은 Blender 웨이트(팔 뼈 뺀 것)를 그대로 비율대로 — 목·엉덩이·꼬리·갈기는 자동 웨이트 그대로.
 * @param P 모양 프리미티브 (bone, f, skirt) — 어깨 받침(skirt)은 팔 거리에서 뺌
 */
export function armWeightsFromShape(geometry, P, boneNames) {
  const pos = geometry.attributes.position.array, SI = geometry.attributes.skinIndex.array, SW = geometry.attributes.skinWeight.array;
  const I = geometry.index.array;
  const n = pos.length / 3, B = boneNames.length;
  const arms = ['armL', 'armR'].map((name) => ({ bi: boneNames.indexOf(name), prims: P.filter((q) => q.bone === name && !q.skirt) }));
  const rest = P.filter((q) => q.bone !== 'armL' && q.bone !== 'armR');
  const body = boneNames.indexOf('body');
  // 1) 정점마다 거리로 팔 몫
  let share = arms.map(() => new Float32Array(n));
  const fixed = new Uint8Array(n); // 이음새 밖: 평균하지 않음
  for (let i = 0; i < n; i++) {
    const x = pos[i * 3], y = pos[i * 3 + 1], z = pos[i * 3 + 2];
    let dRest = Infinity;
    for (const q of rest) dRest = Math.min(dRest, q.f(x, y, z));
    let near = Infinity;
    arms.forEach((a, k) => {
      let d = Infinity;
      for (const q of a.prims) d = Math.min(d, q.f(x, y, z));
      share[k][i] = Math.min(1, Math.max(0, 0.5 + (dRest - d) / ARM_BAND));
      near = Math.min(near, Math.abs(dRest - d));
    });
    fixed[i] = near > ARM_BAND ? 1 : 0;
  }
  // 2) 이음새 안만 메시 이웃과 평균 (줄무늬 걷기)
  const nb = Array.from({ length: n }, () => new Set());
  for (let t = 0; t < I.length; t += 3) for (let j = 0; j < 3; j++) { const a = I[t + j], b = I[t + (j + 1) % 3]; nb[a].add(b); nb[b].add(a); }
  for (let it = 0; it < ARM_SMOOTH; it++) {
    share = share.map((s) => {
      const out = new Float32Array(n);
      for (let i = 0; i < n; i++) {
        if (fixed[i]) { out[i] = s[i]; continue; }
        let v = s[i], c = 1; for (const j of nb[i]) { v += s[j]; c++; } out[i] = v / c;
      }
      return out;
    });
  }
  // 3) 팔 몫 + 나머지를 Blender 비팔 웨이트에 나눔
  const w = new Float32Array(B);
  for (let i = 0; i < n; i++) {
    w.fill(0);
    let armSum = 0;
    arms.forEach((a, k) => { const v = share[k][i] > 0.999 ? 1 : share[k][i] < 0.001 ? 0 : share[k][i]; w[a.bi] = v; armSum += v; });
    if (armSum > 1) { for (const a of arms) w[a.bi] /= armSum; armSum = 1; }
    let other = 0;
    for (let k = 0; k < 4; k++) { const b = SI[i * 4 + k]; if (b !== arms[0].bi && b !== arms[1].bi) other += SW[i * 4 + k]; }
    const left = 1 - armSum;
    if (other > 1e-6) for (let k = 0; k < 4; k++) { const b = SI[i * 4 + k]; if (b !== arms[0].bi && b !== arms[1].bi) w[b] += SW[i * 4 + k] / other * left; }
    else w[body] += left;
    const order = [...w.keys()].sort((a, b) => w[b] - w[a]).slice(0, 4);
    const sum = order.reduce((s, b) => s + w[b], 0);
    order.forEach((b, o) => { SI[i * 4 + o] = w[b] > 0 ? b : 0; SW[i * 4 + o] = w[b] / sum; });
  }
  geometry.attributes.skinIndex.needsUpdate = geometry.attributes.skinWeight.needsUpdate = true;
  return geometry;
}
