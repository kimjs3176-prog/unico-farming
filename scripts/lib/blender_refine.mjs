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
 * @returns { geometry: position·normal·skinIndex·skinWeight·index, slotWeights: Float32Array(n*S) }
 */
export function refineInBlender(src, bones, { faces = 4000, subdiv = 1 } = {}) {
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
  const input = Buffer.concat([head, bb, f32(P), Buffer.from(Uint32Array.from(I).buffer), f32(SW)]);
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'unico-refine-'));
  try {
    const inp = path.join(dir, 'in.bin'), out = path.join(dir, 'out.bin');
    fs.writeFileSync(inp, input);
    execFileSync(BPY_PYTHON, [SCRIPT, inp, out, String(faces), String(subdiv)], { stdio: ['ignore', process.env.UNICO_BPY_LOG ? 'inherit' : 'ignore', 'inherit'] });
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
