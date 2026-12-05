/**
 * 캐릭터 한 덩어리 메시를 미리 구워 저장 (런타임 생성 0.7초 → 로드만). 형식은 UNC2 (scripts/lib/unc2.mjs)
 *   유니콘: unico_body.bin(네 발, KOAT 담당) / unico_biped.bin(두 발, 주인공·접속자) + *_lod (멀리 있을 때, 삼각형 약 1/4)
 *   주민 동물: villager_<종>.bin (step 0.030) / villager_<종>_lod.bin (step 0.055, 귀·꼬리 +0.012 두껍게) + meta(뼈대·얼굴/옷 기준점)
 * 실행:
 *   node scripts/build-unico-mesh.mjs               # 주민 12개만 (유니콘 4개는 그대로 — 다시 구우면 모양은 같아도 바이트가 바뀌어 모두 다시 받음)
 *   node scripts/build-unico-mesh.mjs --only=v_fox,v_fox_lod
 *   node scripts/build-unico-mesh.mjs --unicorn     # 유니콘 4개만 다시 굽기 (유니콘 모양을 고쳤을 때만)
 *   node scripts/build-unico-mesh.mjs --only=biped,biped_lod   # 유니콘도 이름을 적으면 그것만
 *   node scripts/build-unico-mesh.mjs --convert     # 예전 v1 유니코 bin 4개 → UNC2 (모양 그대로, 한 번만)
 * Blender 가 필요 (bpy 가 든 python — 설치: python3.13 -m venv bpyenv && bpyenv/bin/pip install bpy):
 *   UNICO_BPY_PYTHON=/경로/bpyenv/bin/python node scripts/build-unico-mesh.mjs
 *   - 두 발 유니코(주인공): SDF 한 덩어리 몸 → Blender 다듬기(QuadriFlow 리메시·세분·자동 웨이트, scripts/lib/blender_refine.mjs) (12-05)
 *   - 주민 6종: 몸통·머리·귀·꼬리를 Blender 로 다시 짬 (리메시·세분·원본에 붙이기·귀 끝 당기기),
 *     색 슬롯·웨이트는 모양에서 (예전 규칙 그대로), 팔은 예전처럼 따로 뽑아 합침 (12-05, 사용자 "주민 6종도 블렌더로")
 *   - 두 발 유니코·주민 원본: Blender(Cycles)로 주변 가림(AO)을 구워 같이 담음 (scripts/lib/ao_bake.mjs)
 *   --no-blender: Blender 없이 (유니코는 예전 SDF 몸·따로 뽑는 팔, AO 없음 — 게임은 AO 가 없으면 예전 색 그대로)
 */
import fs from 'node:fs';
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import zlib from 'node:zlib';
import { buildUnicoGeometry, parseUnicoBin, unicoDecoderReady, shapeInputs, shapeAttributes } from '../src/game/unico_mesh.js';
import { encodeUNC2, ready as encoderReady } from './lib/unc2.mjs';
import { SPECIES_IDS, speciesShape, shapeHash, bakeMeta } from './lib/species_shapes.mjs';
import { bakeAO, bpyAvailable, BPY_PYTHON } from './lib/ao_bake.mjs';
import { RIGS, bonePos, armOut, ARM_K, makeSDF } from '../src/game/unico_mesh.js';
import { refineInBlender, heroBones, armWeightsFromShape } from './lib/blender_refine.mjs';
/** 두 발 유니코 Blender 다듬기: [QuadriFlow 목표 사각면, 세분 단계] — 세분 뒤 면은 ×4 (원본 약 1.55만 정점, LOD 약 3.6천) */
const HERO_REFINE = { biped: [4000, 1], biped_lod: [950, 1] };
/** Blender 다듬기 입력 SDF 간격(m): 면 수는 리메시가 정하므로 LOD 도 고운 모양에서 */
const HERO_SRC_STEP = 0.022;
/** 주민 몸통 Blender 다듬기: [QuadriFlow 목표 사각면, 세분 단계] — 따로 뽑는 팔까지 합쳐 예전 정점 수(원본 약 8.5천, LOD 약 2.6천)에 맞춰 주민 bin 예산 안에 */
const VILLAGER_REFINE = { full: [1700, 1], lod: [520, 1] };
/**
 * 종별 원본 사각면 (위 full 대신): 토끼는 거울로 못 맞추는(접힌 귀) 긴 귀라 1700 면에선 좌우 귀 정점이 182/146 (tests/species.test.js 10%).
 * QuadriFlow 는 seed 0 으로 결정적이라 같은 숫자면 같은 결과
 */
const VILLAGER_FACES = { rabbit: 1850 };

/**
 * 좌우 대칭 판정 허용(m): 원본 표면 점에서 sdf(−x) 와 sdf(x) 차가 이보다 작으면 대칭.
 * 대칭 모양도 스무스 유니온 순서(왼쪽 뒤 오른쪽) 때문에 3~4mm 어긋남 (여우·너구리·곰·고양이), 강아지 꼬리·토끼 접힌 귀는 16~25cm
 */
const MIRROR_TOL = 0.01;
/**
 * 모양이 좌우 대칭인지 (토끼 접힌 귀·강아지 말린 꼬리는 아님) — 원본 표면 정점을 x 로 뒤집어 sdf 를 비교.
 * 대칭이면 리메시를 반만 쓰고 거울로 붙여 좌우 정점을 정확히 맞춤 (색은 정점 위치에서 모양으로 다시 칠하므로 상관없음)
 */
function isSymmetric(sdf, geometry) {
  const P = geometry.attributes.position.array;
  for (let i = 0; i < P.length; i += 3) if (Math.abs(sdf(-P[i], P[i + 1], P[i + 2]) - sdf(P[i], P[i + 1], P[i + 2])) > MIRROR_TOL) return false;
  return true;
}

/**
 * 주민 한 벌 (12-05, 사용자 "주민 6종도 블렌더로"):
 *  - 몸통·머리·귀(·꼬리): SDF 한 덩어리 → Blender 리메시(고른 사각면)·세분·원본에 붙이기 → 귀 끝까지 당김.
 *    좌우 대칭이면 반만 쓰고 거울로 붙임. 색 슬롯·스킨 웨이트는 새 정점 위치에서 모양으로 다시 정함
 *    (Surface Nets 굽기와 같은 shapeAttributes)
 *  - 팔: 예전처럼 따로 뽑아 합침. 주민 팔은 쉬는 자세에서 몸통 옆 2cm 안에 붙어 있어, 한 덩어리로 이으면
 *    그 틈이 살로 메워져 만세 때 겨드랑이가 날개처럼 늘어남 (12-05 곰·너구리 시험)
 *  - 꼬리만 한쪽으로 말린 종(강아지)은 꼬리도 따로 뽑아, 나머지 몸을 거울로 맞춤 (안 그러면 좌우 귀 정점 수가 11% 다름)
 */
function refineVillager(shape, [faces, subdiv], thick = 0, partStep = 0.03) {
  const isArm = (q) => q.bone === 'armL' || q.bone === 'armR', isTail = (q) => /^tail/.test(q.bone);
  const solo = (keep) => ({ ...shape, sdf: null, P: shape.P.filter(keep) });
  const srcOf = (sh) => buildUnicoGeometry(HERO_SRC_STEP, sh, { joinArms: true, thick });
  let main = solo((q) => !isArm(q)), src = srcOf(main), inp = shapeInputs(main, { thick });
  let mirror = isSymmetric(inp.sdf, src.geometry), apart = isArm;
  if (!mirror) {
    const noTail = solo((q) => !isArm(q) && !isTail(q)), s2 = srcOf(noTail), i2 = shapeInputs(noTail, { thick });
    if (isSymmetric(i2.sdf, s2.geometry)) { main = noTail; src = s2; inp = i2; mirror = true; apart = (q) => isArm(q) || isTail(q); }
  }
  // 귀는 끝까지 당김 (고른 리메시 + 붙이기로는 폭 1~2cm 끝이 깎임)
  const si = src.geometry.attributes.skinIndex.array, fine = new Uint8Array(si.length / 4);
  for (let i = 0; i < fine.length; i++) fine[i] = /^ear/.test(inp.boneNames[si[i * 4]]) ? 1 : 0;
  const r = refineInBlender(src, [], { faces, subdiv, fine, mirror });
  const g = r.geometry;
  const a = shapeAttributes(g.attributes.position.array, inp.P, inp.boneNames, inp.sigma, inp.PAINT);
  g.setAttribute('skinIndex', new THREE.Uint16BufferAttribute(a.skinIndex, 4));
  g.setAttribute('skinWeight', new THREE.BufferAttribute(a.skinWeight, 4));
  // 따로 뽑는 부분: 덩어리마다 (팔 왼쪽·오른쪽은 한 SDF 에서 떨어진 두 덩어리, 꼬리는 하나)
  const part = buildUnicoGeometry(partStep, solo(apart), { joinArms: true, thick });
  const geometry = mergeGeometries([g, part.geometry]);
  const slotWeights = new Float32Array(a.slotW.length + part.slotWeights.length);
  slotWeights.set(a.slotW); slotWeights.set(part.slotWeights, a.slotW.length);
  return { geometry, slotWeights, mirror, stats: { verts: geometry.attributes.position.count, tris: geometry.index.count / 3, clip: src.stats.clip + part.stats.clip } };
}

const OUT = new URL('../public/models/', import.meta.url);
const UNICORN = [['quad', 'unico_body.bin', 0.032], ['biped', 'unico_biped.bin', 0.022], ['quad_lod', 'unico_body_lod.bin', 0.062], ['biped_lod', 'unico_biped_lod.bin', 0.046]];
const arg = (k) => process.argv.find((a) => a.startsWith(`--${k}`));
const only = arg('only')?.split('=')[1]?.split(',').filter(Boolean);
const unicorn = !!arg('unicorn');
/** 기본은 주민만. 유니콘은 --unicorn 또는 --only 로 이름을 적었을 때만 (D5: 유니콘 bin 은 제자리 변환본을 그대로 둠) */
const want = (key) => (only ? only.includes(key) : unicorn ? !key.startsWith('v_') : key.startsWith('v_'));
const kb = (n) => (n / 1000).toFixed(1) + 'KB';
const gz = (u8) => zlib.gzipSync(u8, { level: 9 }).length;
const withAO = !arg('no-blender');
if (withAO && !arg('convert') && !bpyAvailable()) {
  console.error(`Blender(bpy) 를 '${BPY_PYTHON}' 에서 찾지 못함 — UNICO_BPY_PYTHON 에 bpy 가 든 python 을 적거나 --no-blender 로 구우세요`);
  process.exit(1);
}
/** 두 발(팔 있음) 원본 메시만 AO 를 구움 — 네 발 유니코(KOAT 담당)는 예전 굽기 그대로, LOD(16 m 밖)는 AO 가 안 보여 용량만 늘어 뺌 */
const occ = (geometry, bones, lod = false) => (withAO && !lod && bones.includes('armL') ? bakeAO(geometry, bones) : null);

await encoderReady;
await unicoDecoderReady;

function write(file, u8, info) {
  fs.writeFileSync(new URL(file, OUT), u8);
  console.log(`${file}: ${info}, ${kb(u8.length)} (gz ${kb(gz(u8))})`);
}

if (arg('convert')) {
  // 다시 굽지 않고 제자리 변환: 위치·법선·가중치·슬롯을 그대로 옮겨 담음
  for (const [, file] of UNICORN) {
    const b = fs.readFileSync(new URL(file, OUT));
    const ab = b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength);
    if (b.readUInt32LE(0) !== 0x554e4943) { console.log(`${file}: 이미 UNC2`); continue; }
    const step = b.readUInt32LE(12) / 1e6;
    const r = parseUnicoBin(ab);
    write(file, encodeUNC2({ geometry: r.geometry, slotWeights: r.slotWeights, step, lod: file.includes('_lod') }), `${r.geometry.attributes.position.count} verts (변환)`);
  }
  process.exit(0);
}

for (const [key, file, step] of UNICORN) {
  if (!want(key)) continue;
  const t = Date.now();
  const rig = key.replace('_lod', '');
  const refine = withAO && HERO_REFINE[key];
  const r = refine
    ? refineInBlender(buildUnicoGeometry(HERO_SRC_STEP, rig, { joinArms: true }), heroBones(RIGS, bonePos, armOut, ARM_K), { faces: refine[0], subdiv: refine[1] })
    : buildUnicoGeometry(step, rig);
  if (refine) armWeightsFromShape(r.geometry, makeSDF(rig).P, RIGS[rig].bones.map((b) => b[0])); // 팔 웨이트는 모양으로 (만세에서 몸통이 끌려 올라가지 않게)
  const occlusion = occ(r.geometry, RIGS[rig].bones.map((b) => b[0]), key.endsWith('_lod'));
  write(file, encodeUNC2({ geometry: r.geometry, slotWeights: r.slotWeights, step, lod: key.endsWith('_lod'), occlusion }), `${r.stats.verts} verts, ${r.stats.tris} tris, ${Date.now() - t}ms${occlusion ? ' +AO' : ''}`);
}

for (const sp of SPECIES_IDS) {
  const key = 'v_' + sp;
  if (!want(key) && !want(key + '_lod')) continue;
  const hash = shapeHash(sp);
  const shape = speciesShape(sp);
  // 원본은 meta(top)에 필요해서 LOD 만 구울 때도 만듦
  let t = Date.now();
  const full = withAO ? refineVillager(shape, [VILLAGER_FACES[sp] ?? VILLAGER_REFINE.full[0], VILLAGER_REFINE.full[1]]) : buildUnicoGeometry(0.03, shape);
  if (full.stats.clip > 0) throw new Error(`${key}: 경계 밖으로 잘림 ${full.stats.clip}셀 — bounds 를 넓히세요`);
  const P = full.geometry.attributes.position.array;
  let top = -Infinity;
  for (let i = 1; i < P.length; i += 3) top = Math.max(top, P[i]);
  const meta = bakeMeta(sp, shape, { top });
  const bones = shape.bones.map((b) => b[0]);
  if (want(key)) write(`villager_${sp}.bin`, encodeUNC2({ geometry: full.geometry, slotWeights: full.slotWeights, step: 0.03, shapeHash: hash, meta, occlusion: occ(full.geometry, bones) }), `${full.stats.verts} verts, ${full.stats.tris} tris, ${Date.now() - t}ms${withAO ? ' +AO' : ''}`);
  if (want(key + '_lod')) {
    t = Date.now();
    const lod = withAO ? refineVillager(shape, VILLAGER_REFINE.lod, 0.012, 0.055) : buildUnicoGeometry(0.055, shape, { thick: 0.012 });
    if (lod.stats.clip > 0) throw new Error(`${key}_lod: 경계 밖으로 잘림 ${lod.stats.clip}셀`);
    write(`villager_${sp}_lod.bin`, encodeUNC2({ geometry: lod.geometry, slotWeights: lod.slotWeights, step: 0.055, shapeHash: hash, lod: true, meta }), `${lod.stats.verts} verts, ${lod.stats.tris} tris, ${Date.now() - t}ms`);
  }
}
