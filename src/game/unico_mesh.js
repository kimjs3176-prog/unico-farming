import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { MeshoptDecoder } from 'three/addons/libs/meshopt_decoder.module.js';
import { sph, ell, cap, rcone, rcyl, squashZ, smin, smoothArm } from './sdf.js';

/**
 * 유니코 '한 덩어리' 메시 생성기
 * 몸·목·머리·주둥이·귀·다리·발굽·갈기·꼬리를 부호 거리 함수(SDF)로 정의하고
 * 스무스 유니온으로 녹여 이음새 없는 하나의 표면을 만든 뒤(Surface Nets 로 메시 추출),
 * 부위별 뼈(몸통·머리·다리 4·꼬리)에 부드러운 스킨 가중치를 줘서 관절이 자연스럽게 휘게 한다.
 * 좌표: 발바닥 y=0, 정면 +Z, 단위 m.
 */

// ------------------------------------------------------------------ 뼈 (unico.js 의 피벗과 동일한 위치)
export const BODY_Y = 0.8;
export const HEAD_AT = new THREE.Vector3(0, 0.78, 0.66); // 몸통 기준
export const LEG_AT = [[-0.25, -0.2, 0.36], [0.25, -0.2, 0.36], [-0.25, -0.2, -0.38], [0.25, -0.2, -0.38]];
export const TAIL_AT = new THREE.Vector3(0, 0.12, -0.56);
export const BONES = ['body', 'head', 'legFL', 'legFR', 'legBL', 'legBR', 'tail'];
/** 두 발 유니코(주인공) 팔 길이 배율: 어깨→손을 이만큼으로 (주민 동물은 1 그대로) */
export const ARM_K = 0.8;
/** 두 발 유니코 어깨·팔 굵기(반지름 m): 팔 뿌리의 기준 굵기 */
export const ARM_R = 0.076;
/**
 * 팔 벌림(rad): 어깨(팔 뼈 자리)는 그대로 두고 팔이 늘어지는 방향만 바깥으로 이만큼 돌림 — 모든 종·유니코 같은 값.
 * 팔 안쪽이 몸통에 묻히면 그 자리에 정점이 없어 팔을 들 때 몸통 쪽 피부가 막처럼 늘어남(만세·손 인사에서 울퉁불퉁) → 2026-11-27 9°
 * 손 위치(unico.js HAND_R)·코스튬 소매(unico_costume.js)도 armOut() 으로 같이 돌림
 */
export const ARM_OUT = 9 * Math.PI / 180;
/** 팔 모양 (sdf.js smoothArm) — 주민 동물도 같은 값. 막대처럼 안 보이게 굵고, 울퉁불퉁하지 않게 한 덩어리:
 *  어깨 뿌리 root 배 굵기에서 끝 tip 배(손 쪽 반지름 기준)까지 한 방향으로만 가늘어짐, 뿌리는 어깨 안쪽으로 inset(m) 묻음 */
export const ARM_SHAPE = () => ({ root: 1.42, tip: 1.15, inset: 0.035 }); // 뿌리를 굵게(1.22→1.42): 끝보다 확실히 굵어야 막대가 아니라 어깨에서 흘러내린 팔로 읽힘
/**
 * 어깨 덩어리 (2026-12-05, '팔과 몸통 연결이 어색해'): 몸통 원뿔은 위가 가장 가늘어(어깨 높이 반지름 ≈0.17~0.2) 팔 뿌리(x 0.27)가
 * 몸통 밖에 관처럼 꽂혀 보였음 → 어깨 관절보다 dx 안쪽·dy 아래에 팔 기본 반지름 × r 크기 공을 몸통에 넓게(k) 녹여
 * 턱 밑 → 어깨 비탈 → 팔이 이어지게. 피벗·어깨→손 벡터는 그대로 (손 도구·포즈가 그대로 맞음)
 */
export const SHOULDER = { r: 1.5, dx: 0.055, dy: -0.02, k: 0.13 };
/** 어깨 덩어리 공의 중심·반지름. J: 어깨 관절, sx: 왼 -1 / 오른 +1, armR: 팔 기본 반지름 */
export const shoulderBall = (J, sx, armR) => ({ c: [J[0] - sx * SHOULDER.dx, J[1] + SHOULDER.dy, J[2]], r: armR * SHOULDER.r });
/** 팔 ↔ 몸통 녹임 폭 (스무스 유니온 k): 좁으면 겨드랑이·어깨 위에 접힌 금이 생겨 팔이 꽂힌 막대처럼 보임 */
export const ARM_BLEND = 0.08;
/** 몸통 윗끝(목 자리)을 이만큼 높이고 넓힘 (m) — 머리 밑이 가는 목처럼 보이지 않게 (2026-11-30, 사용자 요청 '목 줄이기'). 주민 종은 종마다 윗끝 값에 더함 */
export const NECK_DT = 0.05, NECK_DR = 0.05;
export const NECK_TOP = 0.95 + NECK_DT, NECK_R = 0.14 + NECK_DR;
/** 어깨 기준 팔 방향 벡터 d 를 앞에서 본 평면(z 축)에서 바깥으로 ARM_OUT 만큼 돌림. sx: 오른팔 +1, 왼팔 -1 */
export function armOut(d, sx) {
  const a = sx * ARM_OUT, c = Math.cos(a), s = Math.sin(a);
  return [d[0] * c - d[1] * s, d[0] * s + d[1] * c, d[2]];
}

/**
 * 리그: quad = 네 발 (NPC 주민), biped = 두 발 두 손으로 선 유니코 (주인공·접속자, 원본 일러스트처럼)
 * bones: [이름, 부모, 부모 기준 위치]
 */
export const RIGS = {
  quad: {
    bones: [['body', null, [0, 0.8, 0]], ['head', 'body', [0, 0.78, 0.66]], ['legFL', 'body', [-0.25, -0.2, 0.36]], ['legFR', 'body', [0.25, -0.2, 0.36]],
      ['legBL', 'body', [-0.25, -0.2, -0.38]], ['legBR', 'body', [0.25, -0.2, -0.38]], ['tail', 'body', [0, 0.12, -0.56]],
      // 꼬리 사슬(뿌리→중간→끝)과 갈기(뒤통수·목덜미): 스프링으로 따라 움직이는 2차 동작용
      ['tail2', 'tail', [0, 0.28, -0.25]], ['tail3', 'tail2', [0, 0.16, 0.04]], ['maneH', 'head', [0, 0.2, -0.3]], ['maneN', 'body', [0, 0.62, 0.42]]],
    legLen: 0.6, headR: 0.42, bounds: [[-0.66, -0.03, -1.02], [0.66, 2.2, 1.28]],
    face: null,
  },
  // 이등신: 머리 높이 ≈ 몸통+다리 높이. 머리 중심 1.3m, 정수리 1.72m
  biped: {
    bones: [['body', null, [0, 0.38, 0]], ['head', 'body', [0, 0.92, 0.04]], ['legL', 'body', [-0.14, -0.06, 0]], ['legR', 'body', [0.14, -0.06, 0]],
      ['armL', 'body', [-0.27, 0.44, 0.02]], ['armR', 'body', [0.27, 0.44, 0.02]], ['tail', 'body', [0, 0.04, -0.25]],
      ['tail2', 'tail', [0, 0, -0.3]], ['tail3', 'tail2', [0, 0.13, -0.06]], ['maneH', 'head', [0, 0.3, -0.25]], ['maneN', 'body', [0, 0.62, -0.22]]],
    legLen: 0.32, headR: 0.44, bounds: [[-0.7, -0.03, -0.82], [0.7, 1.88, 0.86]],
    // 얼굴 배치 (머리 중심 기준): 주둥이 중심, 눈 방향, 볼 방향
    face: { snout: [0, -0.17, 0.3], eye: [0.36, 0.13, 0.92], cheek: [0.7, -0.22, 0.66], horn: [0, 1, 0.3], ear: [0.24, 0.38, -0.04] },
  },
};
/** 뼈의 루트 기준 위치 */
export function bonePos(rig, name) {
  const b = RIGS[rig].bones.find((x) => x[0] === name);
  const p = new THREE.Vector3(...b[2]);
  return b[1] ? p.add(bonePos(rig, b[1])) : p;
}
export const SLOTS = ['body', 'snout', 'mane', 'maneD', 'hoof'];
/** 관절 경계 폭(m): 작을수록 단단한 관절. 팔은 아주 좁게 (몸통이 따라 늘어나지 않게) */
const SIGMA = { armL: 0.01, armR: 0.01, legL: 0.018, legR: 0.018, head: 0.03, tail: 0.02, tail2: 0.02, tail3: 0.02, maneH: 0.025, maneN: 0.025, body: 0.035 };

const B = new THREE.Vector3(0, BODY_Y, 0);
const H = B.clone().add(HEAD_AT); // 머리 중심 (월드, 루트 기준)
const T = B.clone().add(TAIL_AT);

const add = (v, o) => [v.x + o[0], v.y + o[1], v.z + o[2]];

/** 프리미티브 목록: f(SDF), k(녹이는 정도), slot(색), bone(뼈) */
function primitives() {
  const P = [];
  const push = (f, k, slot, bone) => P.push({ f, k, slot, bone });
  // 몸통: 길쭉한 타원 + 가슴 + 엉덩이 → 둥근 콩 모양
  push(ell([0, BODY_Y, 0], [0.43, 0.39, 0.58]), 0, 'body', 'body');
  push(sph([0, 0.75, 0.3], 0.33), 0.16, 'body', 'body');
  push(sph([0, 0.84, -0.34], 0.33), 0.16, 'body', 'body');
  // 목: 가슴에서 머리까지 굵게 이어짐
  push(cap([0, 0.98, 0.36], [0, 1.4, 0.6], 0.2), 0.16, 'body', 'body');
  // 머리 + 주둥이
  push(ell([H.x, H.y, H.z], [0.42, 0.4, 0.41]), 0.14, 'body', 'head');
  push(ell(add(H, [0, -0.15, 0.3]), [0.25, 0.21, 0.27]), 0.1, 'snout', 'head');
  // 귀 (바깥으로 기울어진 잎 모양)
  for (const sx of [-1, 1]) push(ell(add(H, [sx * 0.24, 0.36, -0.04]), [0.075, 0.16, 0.06], sx * -0.45), 0.06, 'body', 'head');
  // 다리 + 발굽
  LEG_AT.forEach(([lx, ly, lz], i) => {
    const hip = [lx, BODY_Y + ly, lz];
    const bone = BONES[2 + i];
    push(cap([hip[0], hip[1] + 0.06, hip[2]], [hip[0], 0.16, hip[2]], 0.125), 0.11, 'body', bone);
    push(rcyl([hip[0], 0.075, hip[2] + 0.01], 0.142, 0.075, 0.035), 0.03, 'hoof', bone);
  });
  // 갈기: 정수리 → 뒤통수 → 목 뒤로 흐르는 곱슬 (머리/몸통 뼈)
  const headMane = [[0, 0.37, -0.1, 0.17], [0, 0.25, -0.29, 0.17], [0, 0.06, -0.38, 0.16], [0.14, 0.33, 0.17, 0.1], [0.03, 0.39, 0.1, 0.095], [-0.12, 0.34, 0.03, 0.09]];
  headMane.forEach(([x, y, z, r], i) => push(sph(add(H, [x, y, z]), r), 0.05, i % 2 ? 'maneD' : 'mane', i === 1 || i === 2 ? 'maneH' : 'head'));
  const neckMane = [[0, 0.7, 0.46, 0.15], [0, 0.56, 0.38, 0.15], [0, 0.42, 0.3, 0.14], [0, 0.29, 0.22, 0.12]];
  neckMane.forEach(([x, y, z, r], i) => push(sph(add(B, [x, y, z]), r), 0.05, i % 2 ? 'maneD' : 'mane', 'maneN'));
  // 꼬리: 엉덩이에서 뒤로 나와 위로 말림
  const tail = [[0, 0, -0.06, 0.13], [0, 0.11, -0.19, 0.145], [0, 0.28, -0.25, 0.13], [0, 0.44, -0.21, 0.105], [0, 0.55, -0.12, 0.075]];
  tail.forEach(([x, y, z, r], i) => push(sph(add(T, [x, y, z]), r), i === 0 ? 0.08 : 0.05, i % 2 ? 'maneD' : 'mane', ['tail', 'tail', 'tail2', 'tail3', 'tail3'][i]));
  return P;
}

function primitivesBiped() {
  const P = [];
  const push = (f, k, slot, bone) => P.push({ f, k, slot, bone });
  const Hb = bonePos('biped', 'head');
  const F = RIGS.biped.face;
  // 몸통: 원본 일러스트처럼 어깨는 좁고 엉덩이 쪽이 넓은 종 모양 (목 없이 머리 밑으로 녹아듦) + 살짝 나온 배
  //  (주민 동물 공통 몸과 같은 결: 배를 조금 앞으로 내밀어 서양배 모양)
  push(squashZ(rcone([0, 0.46, 0.01], [0, NECK_TOP, 0], 0.28, NECK_R), 0.9), 0, 'body', 'body'); // 몸통 윗끝을 넓고 높게 → 머리 밑이 가는 목처럼 보이지 않게
  push(sph([0, 0.5, 0.07], 0.25), 0.12, 'body', 'body');
  // 큰 머리: 몸통 위에 얹혀 부드럽게 이어짐. 둥근 이마를 더해 공처럼 (주민 강아지와 같은 방식)
  push(ell([Hb.x, Hb.y, Hb.z], [0.44, 0.42, 0.42]), 0.16, 'body', 'head');
  push(sph(add(Hb, [0, 0.12, 0.04]), 0.31), 0.2, 'body', 'head');
  // 주둥이: 말처럼 길지 않게 조금 작고 둥글게 (분홍 코끝은 유니코 표식이라 유지)
  push(ell(add(Hb, F.snout), [0.23, 0.17, 0.2]), 0.09, 'snout', 'head');
  for (const sx of [-1, 1]) push(ell(add(Hb, [sx * F.ear[0], F.ear[1], F.ear[2]]), [0.075, 0.16, 0.06], sx * -0.45), 0.06, 'body', 'head');
  // 발목과 넓은 발가락을 이어 주고, 둥근 테두리를 남긴 채 밑창은 지면에 맞춘다.
  for (const [sx, bone] of [[-1, 'legL'], [1, 'legR']]) {
    const x = sx * 0.135;
    push(rcone([x, 0.34, 0], [x, 0.128, 0.012], 0.112, 0.094), 0.066, 'body', bone);
    const foot = ell([x, 0.061, 0.046], [0.116, 0.09, 0.15]);
    push((x, y, z) => -smin(-foot(x, y, z), y, 0.032), 0.048, 'hoof', bone);
  }
  // 팔 전체를 하나의 둥근 테이퍼로 만든다. 청록 손끝은 같은 표면에 칠해 손목에 턱이 생기지 않는다.
  for (const [sx, bone] of [[-1, 'armL'], [1, 'armR']]) {
    const shoulder = bonePos('biped', bone).toArray();
    const handOffset = [sx * 0.43, 0.485, 0.065].map((v, i) => (v - shoulder[i]) * ARM_K);
    const hand = armOut(handOffset, sx).map((v, i) => shoulder[i] + v);
    // 몸통 쪽 어깨를 팔 안에 살짝 묻어 피벗은 덮고 겹친 구면의 돌출은 줄인다.
    const sb = shoulderBall(shoulder, sx, ARM_R);
    push(sph(sb.c, sb.r), SHOULDER.k, 'body', 'body'); // 어깨 덩어리: 몸통에 넓게 녹아 비탈을 만듦 (팔이 몸에 꽂힌 관처럼 안 보이게)
    P.push({
      f: smoothArm(shoulder, hand, ARM_R * ARM_SHAPE().root, 0.067 * ARM_SHAPE().tip, ARM_SHAPE().inset), k: ARM_BLEND, slot: 'body', bone,
      paint: { f: sph(hand, 0.067 * ARM_SHAPE().tip + 0.016), si: SLOTS.indexOf('hoof'), w: 0.032 }, // 삼각형 한 줄 이상에 걸쳐 손끝 색을 보간
    });
  }
  // 앞머리 세 갈래는 이마를 따라 옆으로 쓸어 내리고 정수리와 뒤통수는 한 줄기로 잇는다.
  const tuft = (p, r, angle, slot) => push(ell(add(Hb, p), r, angle), 0.041, slot, 'head');
  tuft([0.087, 0.344, 0.211], [0.179, 0.097, 0.115], -0.58, 'mane');
  tuft([-0.072, 0.393, 0.133], [0.138, 0.086, 0.117], 0.52, 'maneD');
  tuft([-0.018, 0.394, 0.018], [0.16, 0.122, 0.16], 0.12, 'mane');
  push(ell(add(Hb, [0.015, 0.329, -0.211]), [0.167, 0.127, 0.239], -0.13, -0.52), 0.067, 'mane', 'maneH');
  push(ell(add(Hb, [-0.022, 0.112, -0.393]), [0.162, 0.234, 0.132], -0.22, 0.38), 0.06, 'maneD', 'maneH');
  push(ell(add(Hb, [0.022, -0.071, -0.387]), [0.128, 0.188, 0.106], 0.34, -0.36), 0.055, 'mane', 'maneH');
  push(rcone([0, 1.11, -0.31], [-0.04, 0.725, -0.263], 0.127, 0.078), 0.075, 'maneD', 'maneN');
  push(ell([0.047, 0.907, -0.32], [0.085, 0.18, 0.079], -0.31, -0.11), 0.04, 'mane', 'maneN');

  // 원호를 세 뼈에 나눠 배정한다. 구간 중점을 기준으로 각도를 풀어 ±π 경계에서도 가까운 끝을 고른다.
  push(rcone([0, 0.416, -0.29], [0, 0.36, -0.455], 0.079, 0.082), 0.065, 'maneD', 'tail');
  const curl = (start, end, bone, slot) => {
    const mid = (start + end) / 2;
    push((x, y, z) => {
      let a = Math.atan2(-z - 0.455, 0.526 - y);
      if (a < mid - Math.PI) a += 2 * Math.PI;
      a = Math.max(start, Math.min(end, a));
      const r = 0.082 + 0.019 * Math.sin(a) - 0.061 * smooth(1.45, 3, a);
      return Math.hypot(x, y - 0.526 + 0.166 * Math.cos(a), z + 0.455 + 0.166 * Math.sin(a)) - r;
    }, 0.016, slot, bone);
  };
  curl(0, 0.65, 'tail', 'maneD');
  curl(0.65, 1.7, 'tail2', 'mane');
  curl(1.7, 2.94, 'tail3', 'mane');
  return P;
}

/** 프리미티브 목록을 스무스 유니온으로 합친 SDF */
function unionSDF(P) {
  return (x, y, z) => {
    let d = P[0].f(x, y, z);
    for (let i = 1; i < P.length; i++) { const k = P[i].k; d = smin(d, P[i].f(x, y, z), typeof k === 'function' ? k(x, y, z) : k); }
    return d;
  };
}

/** 리그 이름 → 유니콘 몸 프리미티브. 주민 종(bin 의 meta 로 등록된 리그)은 모양을 굽기 때만 만들 수 있음 */
function rigPrims(rig) {
  if (RIGS[rig]?.species) throw new Error('종 SDF 는 굽기 전용 (scripts/lib/species_shapes.mjs)');
  return rig === 'biped' ? primitivesBiped() : primitives();
}

export function makeSDF(rig = 'quad') {
  const P = rigPrims(rig);
  return { P, sdf: unionSDF(P) };
}

/** 몸통만의 SDF (갈기·머리·팔다리 제외, 어깨 공 관절 포함) — 코스튬 옷 껍데기를 몸에 맞출 때 */
export function makeBodySDF(rig = 'biped') {
  return unionSDF(rigPrims(rig).filter((q) => q.bone === 'body' && q.slot === 'body'));
}

/** 표면 위 점: 시작점에서 dir 방향으로 진행해 표면(0)을 찾음 */
export function surfacePoint(sdf, from, dir) {
  const d = dir.clone().normalize();
  let a = 0, b = 0, p = from.clone();
  for (b = 0.01; b < 2; b += 0.01) { p.copy(from).addScaledVector(d, b); if (sdf(p.x, p.y, p.z) > 0) break; a = b; }
  for (let i = 0; i < 20; i++) { const m = (a + b) / 2; p.copy(from).addScaledVector(d, m); if (sdf(p.x, p.y, p.z) > 0) b = m; else a = m; }
  return from.clone().addScaledVector(d, (a + b) / 2);
}

export function normalAt(sdf, p, e = 0.004) {
  return new THREE.Vector3(
    sdf(p.x + e, p.y, p.z) - sdf(p.x - e, p.y, p.z),
    sdf(p.x, p.y + e, p.z) - sdf(p.x, p.y - e, p.z),
    sdf(p.x, p.y, p.z + e) - sdf(p.x, p.y, p.z - e),
  ).normalize();
}

/** LOD 에서만 두껍게 하는 얇은 부위의 뼈 (귀·꼬리) */
export const THIN_BONES = new Set(['earL', 'earR', 'earL2', 'earR2', 'tail', 'tail2', 'tail3']);
const clamp01 = (v) => (v < 0 ? 0 : v > 1 ? 1 : v);

/**
 * Surface Nets 로 메시 추출 + 부드러운 법선(SDF 기울기) + 색 슬롯 가중치 + 스킨 가중치
 * @param rig 'quad' | 'biped' (유니콘) 또는 모양 객체 { P, PAINT, bones, bounds, sigma, sdf } (주민 종, 굽기 전용)
 * @param opts.thick 모양 객체일 때 귀·꼬리 뼈 프리미티브를 이만큼 두껍게 (LOD 전용)
 * @returns { geometry (position, normal, skinIndex, skinWeight, index), slotWeights: Float32Array(n*5), sdf, stats }
 */
export function buildUnicoGeometry(step = 0.022, rig = 'quad', { thick = 0 } = {}) {
  const shape = typeof rig === 'string' ? null : rig;
  let P, sdf, bounds, boneNames, sigma, PAINT = [];
  if (!shape) {
    ({ P, sdf } = makeSDF(rig));
    bounds = RIGS[rig].bounds; boneNames = RIGS[rig].bones.map((b) => b[0]); sigma = rig === 'biped' ? { ...SIGMA, armL: 0.022, armR: 0.022 } : SIGMA;
    PAINT = P.filter((q) => q.paint).map((q) => q.paint);
  } else {
    P = thick ? shape.P.map((q) => (THIN_BONES.has(q.bone) ? { ...q, f: ((f) => (x, y, z) => f(x, y, z) - thick)(q.f) } : q)) : shape.P;
    sdf = thick || !shape.sdf ? unionSDF(P) : shape.sdf;
    bounds = shape.bounds; boneNames = shape.bones.map((b) => b[0]); sigma = { ...SIGMA, ...(shape.sigma || {}) };
    // 칠하기: 층 오름차순, 같은 층은 선언 순 (위 층이 아래 층을 덮음)
    PAINT = (shape.PAINT || []).map((q, i) => ({ ...q, i, si: SLOTS.indexOf(q.slot) })).sort((a, b) => (a.layer ?? 1) - (b.layer ?? 1) || a.i - b.i);
  }
  // 유니코 갈기·발굽 경계의 색 전이가 원거리 격자보다 좁아 톱니처럼 보이지 않게 한다.
  const blend = rig === 'biped' ? Math.max(0.016, step * 0.6) : 0.01;
  const bake = (primitives, field) => extractSurface(step, primitives, field, bounds, boneNames, sigma, PAINT, blend);
  if (!boneNames.includes('armL')) return bake(P, sdf);

  // 겨드랑이를 가로지르는 삼각형은 팔을 들면 뒤집힌다. 같은 피벗에서 겹치는
  // 닫힌 어깨와 둥근 팔을 따로 추출하고, 그리기와 UNC2 저장에는 한 메시로 합친다.
  const isArm = (q) => q.bone === 'armL' || q.bone === 'armR';
  const torso = P.filter((q) => !isArm(q)), arms = P.filter(isArm);
  const bodyPart = bake(torso, unionSDF(torso)), armPart = bake(arms, unionSDF(arms));
  const geometry = mergeGeometries([bodyPart.geometry, armPart.geometry]);
  geometry.computeBoundingSphere();
  const slotWeights = new Float32Array(bodyPart.slotWeights.length + armPart.slotWeights.length);
  slotWeights.set(bodyPart.slotWeights);
  slotWeights.set(armPart.slotWeights, bodyPart.slotWeights.length);
  const stats = { ...bodyPart.stats, verts: geometry.attributes.position.count, tris: geometry.index.count / 3,
    clip: bodyPart.stats.clip + armPart.stats.clip };
  return { geometry, slotWeights, sdf, stats };
}

function extractSurface(step, P, sdf, bounds, boneNames, sigma, PAINT, blend) {
  const [min, max] = bounds;
  const nx = Math.ceil((max[0] - min[0]) / step) + 1, ny = Math.ceil((max[1] - min[1]) / step) + 1, nz = Math.ceil((max[2] - min[2]) / step) + 1;
  const field = new Float32Array(nx * ny * nz);
  const id = (i, j, k) => i + nx * (j + ny * k);
  for (let k = 0; k < nz; k++) for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) field[id(i, j, k)] = sdf(min[0] + i * step, min[1] + j * step, min[2] + k * step);
  // 경계면에 모양이 닿으면(바닥 제외) 잘린 것 → 굽기 쪽에서 실패 처리
  let clip = 0;
  for (let k = 0; k < nz; k++) for (let j = 2; j < ny; j++) for (let i = 0; i < nx; i++) {
    if ((i === 0 || k === 0 || i === nx - 1 || j === ny - 1 || k === nz - 1) && field[id(i, j, k)] < 0) clip++;
  }

  // 셀마다 꼭짓점 1개 (부호가 바뀌는 모서리 교차점의 평균)
  const cellVert = new Int32Array((nx - 1) * (ny - 1) * (nz - 1)).fill(-1);
  const cid = (i, j, k) => i + (nx - 1) * (j + (ny - 1) * k);
  const pos = [];
  const corners = [[0, 0, 0], [1, 0, 0], [0, 1, 0], [1, 1, 0], [0, 0, 1], [1, 0, 1], [0, 1, 1], [1, 1, 1]];
  const edges = [[0, 1], [2, 3], [4, 5], [6, 7], [0, 2], [1, 3], [4, 6], [5, 7], [0, 4], [1, 5], [2, 6], [3, 7]];
  const v = new Float32Array(8);
  for (let k = 0; k < nz - 1; k++) for (let j = 0; j < ny - 1; j++) for (let i = 0; i < nx - 1; i++) {
    let inside = 0;
    for (let c = 0; c < 8; c++) { v[c] = field[id(i + corners[c][0], j + corners[c][1], k + corners[c][2])]; if (v[c] < 0) inside++; }
    if (inside === 0 || inside === 8) continue;
    let sx = 0, sy = 0, sz = 0, n = 0;
    for (const [a, b] of edges) {
      if ((v[a] < 0) === (v[b] < 0)) continue;
      const t = v[a] / (v[a] - v[b]);
      sx += corners[a][0] + (corners[b][0] - corners[a][0]) * t;
      sy += corners[a][1] + (corners[b][1] - corners[a][1]) * t;
      sz += corners[a][2] + (corners[b][2] - corners[a][2]) * t;
      n++;
    }
    cellVert[cid(i, j, k)] = pos.length / 3;
    pos.push(min[0] + (i + sx / n) * step, min[1] + (j + sy / n) * step, min[2] + (k + sz / n) * step);
  }
  // 부호가 바뀌는 격자 모서리마다 주변 4셀의 꼭짓점으로 사각형
  const idx = [];
  const quad = (a, b, c, d, flip) => {
    if (a < 0 || b < 0 || c < 0 || d < 0) return;
    if (flip) idx.push(a, c, b, a, d, c); else idx.push(a, b, c, a, c, d);
  };
  for (let k = 1; k < nz - 1; k++) for (let j = 1; j < ny - 1; j++) for (let i = 0; i < nx - 1; i++) {
    const a = field[id(i, j, k)] < 0, b = field[id(i + 1, j, k)] < 0;
    if (a !== b) quad(cellVert[cid(i, j - 1, k - 1)], cellVert[cid(i, j, k - 1)], cellVert[cid(i, j, k)], cellVert[cid(i, j - 1, k)], b);
  }
  for (let k = 1; k < nz - 1; k++) for (let j = 0; j < ny - 1; j++) for (let i = 1; i < nx - 1; i++) {
    const a = field[id(i, j, k)] < 0, b = field[id(i, j + 1, k)] < 0;
    if (a !== b) quad(cellVert[cid(i - 1, j, k - 1)], cellVert[cid(i - 1, j, k)], cellVert[cid(i, j, k)], cellVert[cid(i, j, k - 1)], b);
  }
  for (let k = 0; k < nz - 1; k++) for (let j = 1; j < ny - 1; j++) for (let i = 1; i < nx - 1; i++) {
    const a = field[id(i, j, k)] < 0, b = field[id(i, j, k + 1)] < 0;
    if (a !== b) quad(cellVert[cid(i - 1, j - 1, k)], cellVert[cid(i, j - 1, k)], cellVert[cid(i, j, k)], cellVert[cid(i - 1, j, k)], b);
  }

  const nV = pos.length / 3;
  const p = new THREE.Vector3();
  // 꼭짓점을 실제 표면으로 한 번 끌어당겨(뉴턴 1스텝) 더 매끈하게 + 법선
  const nor = new Float32Array(nV * 3);
  for (let i = 0; i < nV; i++) {
    p.set(pos[i * 3], pos[i * 3 + 1], pos[i * 3 + 2]);
    const n = normalAt(sdf, p);
    const d = sdf(p.x, p.y, p.z);
    p.addScaledVector(n, -d);
    pos[i * 3] = p.x; pos[i * 3 + 1] = p.y; pos[i * 3 + 2] = p.z;
    const n2 = normalAt(sdf, p);
    nor[i * 3] = n2.x; nor[i * 3 + 1] = n2.y; nor[i * 3 + 2] = n2.z;
  }
  // 삼각형 방향을 법선과 맞춤
  const A = new THREE.Vector3(), Bv = new THREE.Vector3(), Cv = new THREE.Vector3(), fn = new THREE.Vector3();
  for (let t = 0; t < idx.length; t += 3) {
    A.fromArray(pos, idx[t] * 3); Bv.fromArray(pos, idx[t + 1] * 3); Cv.fromArray(pos, idx[t + 2] * 3);
    fn.subVectors(Bv, A).cross(Cv.sub(A));
    const vn = new THREE.Vector3(nor[idx[t] * 3], nor[idx[t] * 3 + 1], nor[idx[t] * 3 + 2]);
    if (fn.dot(vn) < 0) { const tmp = idx[t + 1]; idx[t + 1] = idx[t + 2]; idx[t + 2] = tmp; }
  }

  // 색 슬롯 / 스킨 가중치
  const S = SLOTS.length;
  const slotW = new Float32Array(nV * S);
  const skinIndex = new Uint16Array(nV * 4), skinWeight = new Float32Array(nV * 4);
  const dist = new Float32Array(P.length);
  const pSlot = P.map((q) => SLOTS.indexOf(q.slot)), pBone = P.map((q) => boneNames.indexOf(q.bone));
  const bw = new Float32Array(boneNames.length), bd = new Float32Array(boneNames.length);
  for (let i = 0; i < nV; i++) {
    const x = pos[i * 3], y = pos[i * 3 + 1], z = pos[i * 3 + 2];
    let dmin = Infinity;
    for (let q = 0; q < P.length; q++) { dist[q] = P[q].f(x, y, z); if (dist[q] < dmin) dmin = dist[q]; }
    // 색: 가장 가까운 프리미티브 색, 경계는 살짝 부드럽게
    let tot = 0;
    for (let q = 0; q < P.length; q++) {
      const w = Math.exp(-(dist[q] - dmin) / blend);
      slotW[i * S + pSlot[q]] += w;
      tot += w;
    }
    for (let s = 0; s < S; s++) slotW[i * S + s] /= tot;
    // 칠하기 층: 안쪽(경계 ±0.01m 부드럽게, 층마다 w 로 넓힘)이면 그 슬롯으로 덮음 — 모양·스킨에는 영향 없음
    for (const q of PAINT) {
      const a = clamp01(0.5 - q.f(x, y, z) / (q.w || 0.02));
      if (a <= 0) continue;
      for (let s = 0; s < S; s++) slotW[i * S + s] *= 1 - a;
      slotW[i * S + q.si] += a;
    }
    // 스킨: 뼈마다 가장 가까운 프리미티브 거리로 가중치. 관절 경계 폭(σ)은 뼈 쌍 중 좁은 쪽을 사용
    //  → 팔을 들어도 어깨 옆 몸통 정점은 몸통에 남고(늘어남 없음), 팔은 팔만 돈다
    bd.fill(Infinity);
    for (let q = 0; q < P.length; q++) { const bi = pBone[q]; if (dist[q] < bd[bi]) bd[bi] = dist[q]; }
    let nb = 0;
    for (let k2 = 1; k2 < boneNames.length; k2++) if (bd[k2] < bd[nb]) nb = k2;
    for (let k2 = 0; k2 < boneNames.length; k2++) {
      const sig = Math.min(sigma[boneNames[k2]] ?? 0.035, sigma[boneNames[nb]] ?? 0.035);
      bw[k2] = bd[k2] === Infinity ? 0 : Math.exp(-Math.max(0, bd[k2] - bd[nb]) / sig);
    }
    const order = [...bw.keys()].sort((a, b) => bw[b] - bw[a]).slice(0, 4);
    const sum = order.reduce((s, b) => s + bw[b], 0);
    order.forEach((b, o) => { skinIndex[i * 4 + o] = b; skinWeight[i * 4 + o] = bw[b] / sum; });
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  geo.setAttribute('normal', new THREE.BufferAttribute(nor, 3));
  geo.setAttribute('skinIndex', new THREE.Uint16BufferAttribute(skinIndex, 4));
  geo.setAttribute('skinWeight', new THREE.BufferAttribute(skinWeight, 4));
  geo.setIndex(idx);
  geo.computeBoundingSphere();
  return { geometry: geo, slotWeights: slotW, sdf, stats: { verts: nV, tris: idx.length / 3, grid: [nx, ny, nz], clip } };
}

const smooth = (a, b, x) => { const t = clamp01((x - a) / (b - a)); return t * t * (3 - 2 * t); };

/**
 * 메시 1-링 이웃 평균과의 내적으로 오목한 주름·관절 틈(턱 밑·목·겨드랑이·귀 뿌리·갈기 골)을 자동 음영 처리.
 * 볼록·평면은 1.0, 깊은 오목 틈은 최대 0.78 (정점 수 O(V+T), 로드 시 리그당 1회만 계산)
 */
export function creaseAO(geometry) {
  const pos = geometry?.attributes?.position, nor = geometry?.attributes?.normal, idx = geometry?.index;
  if (!pos || !nor) return null;
  const n = pos.count;
  const sx = new Float32Array(n), sy = new Float32Array(n), sz = new Float32Array(n), cnt = new Uint16Array(n);
  const addEdge = (a, b) => {
    sx[a] += pos.getX(b); sy[a] += pos.getY(b); sz[a] += pos.getZ(b); cnt[a]++;
    sx[b] += pos.getX(a); sy[b] += pos.getY(a); sz[b] += pos.getZ(a); cnt[b]++;
  };
  if (idx) {
    for (let t = 0; t < idx.count; t += 3) {
      const a = idx.getX(t), b = idx.getX(t + 1), c = idx.getX(t + 2);
      addEdge(a, b); addEdge(b, c); addEdge(c, a);
    }
  } else {
    for (let t = 0; t + 2 < n; t += 3) { addEdge(t, t + 1); addEdge(t + 1, t + 2); addEdge(t + 2, t); }
  }
  const out = new Float32Array(n);
  for (let i = 0; i < n; i++) {
    const c = cnt[i];
    if (!c) { out[i] = 1; continue; }
    const dx = sx[i] / c - pos.getX(i), dy = sy[i] / c - pos.getY(i), dz = sz[i] / c - pos.getZ(i);
    const nx = nor.getX(i), ny = nor.getY(i), nz = nor.getZ(i);
    const nl = Math.hypot(nx, ny, nz) || 1;
    const conc = (dx * nx + dy * ny + dz * nz) / nl; // > 0 이면 오목한 주름 안쪽
    out[i] = 1 - clamp01(conc / 0.012) * 0.22;
  }
  return out;
}

/**
 * 팔레트 색으로 꼭짓점 색 속성 생성 (위치·인덱스는 공유) → Uint16 정규화 ×3
 * @param slotWeights Uint8Array(n*5, 합 ≈255) 또는 Float32Array(n*5, 합 1)
 * @param opts.ao 가짜 AO (주민 종): 아래를 향한 면을 살짝 어둡게. normals 는 법선 속성
 * @param opts.heroAo 유니코용 부드러운 AO: 흰 털 밝기를 지키면서 턱 밑·주름 입체감 보강
 * @param opts.crease creaseAO(geometry) 결과 (오목한 관절·갈기 틈 음영)
 * @param opts.sharp 슬롯 경계를 또렷하게 (주민 종만): 가중치를 2.2 제곱한 뒤 다시 정규화 → 가면·패치·턱받이 가장자리가 번진 얼룩처럼 안 보임 (용량 0)
 */
export function colorAttribute(slotWeights, palette, { normals = null, ao = false, heroAo = false, crease = null, sharp = false } = {}) {
  const S = SLOTS.length, n = slotWeights.length / S;
  const cols = SLOTS.map((s) => new THREE.Color(palette[s]));
  const u8 = slotWeights instanceof Uint8Array;
  const nrm = (ao || heroAo) ? normals : null;
  const arr = new Uint16Array(n * 3);
  for (let i = 0; i < n; i++) {
    let r = 0, g = 0, b = 0, tot = 0;
    for (let s = 0; s < S; s++) { let w = slotWeights[i * S + s]; if (sharp) w = (u8 ? w / 255 : w) ** 2.2; r += cols[s].r * w; g += cols[s].g * w; b += cols[s].b * w; tot += w; }
    let k = u8 || sharp ? 1 / (tot || 1) : 1;
    if (nrm) k *= ao ? 0.84 + 0.16 * smooth(-0.6, 0.6, nrm.getY(i)) : 0.91 + 0.09 * smooth(-0.6, 0.6, nrm.getY(i));
    if (crease) {
      const ca = crease[i];
      k *= ao ? ca : 1 - (1 - ca) * 0.72; // 유니코 흰 털은 잿빛이 되지 않게 부드럽게
    }
    arr[i * 3] = Math.round(clamp01(r * k) * 65535); arr[i * 3 + 1] = Math.round(clamp01(g * k) * 65535); arr[i * 3 + 2] = Math.round(clamp01(b * k) * 65535);
  }
  return new THREE.BufferAttribute(arr, 3, true);
}

// ------------------------------------------------------------------ 바이너리 읽기 (v1 'UNIC' / UNC2)
export const UNC1_MAGIC = 0x554e4943, UNC2_MAGIC = 0x32434e55;
let DECODER_OK = false;
/** UNC2 를 풀기 전에 기다릴 것 (assets.js 의 GLTFLoader 와 같은 디코더 → 번들 증가 없음).
 *  WebAssembly 가 없는 환경(일부 보안 모드)에서는 디코더에 ready 가 없음 → 바로 끝내고, 풀 때 알기 쉬운 오류 */
export const unicoDecoderReady = MeshoptDecoder.supported ? MeshoptDecoder.ready.then(() => { DECODER_OK = true; }) : Promise.resolve();

/**
 * build-unico-mesh.mjs 가 만든 바이너리 → { geometry, slotWeights: Uint8Array(n*5), meta, shapeHash, lod }
 *  v1('UNIC'): Float32 위치 그대로. UNC2: meshopt 정점 코덱 v0 + 14비트 위치 + 8면체 법선 (scripts/lib/unc2.mjs)
 */
export function parseUnicoBin(ab) {
  const dv = new DataView(ab);
  const magic = dv.getUint32(0, true);
  if (magic === UNC1_MAGIC) return parseV1(ab, dv);
  if (magic !== UNC2_MAGIC) throw new Error('bad unico mesh');
  const ver = dv.getUint16(4, true);
  if (ver !== 1) throw new Error('UNC2 버전 ' + ver + ' 은 읽을 수 없음');
  if (!DECODER_OK) throw new Error(MeshoptDecoder.supported ? 'MeshoptDecoder.ready 를 먼저 기다리세요' : 'WebAssembly 가 없어 캐릭터 메시(UNC2)를 풀 수 없음');
  const bits = dv.getUint16(6, true), n = dv.getUint32(8, true), ni = dv.getUint32(12, true);
  const mn = [0, 1, 2].map((k) => dv.getFloat32(20 + k * 4, true)), mx = [0, 1, 2].map((k) => dv.getFloat32(32 + k * 4, true));
  const len = [0, 1, 2, 3, 4, 5].map((k) => dv.getUint32(44 + k * 4, true));
  const shapeHash = dv.getUint32(68, true), flags = dv.getUint32(72, true);
  const u8 = new Uint8Array(ab);
  let o = 80;
  const take = (k) => { const s = u8.subarray(o, o + len[k]); o += (len[k] + 3) & ~3; return s; };
  const q = new Uint16Array(n * 4); MeshoptDecoder.decodeVertexBuffer(new Uint8Array(q.buffer), n, 8, take(0));
  const nr = new Int8Array(n * 4); MeshoptDecoder.decodeVertexBuffer(new Uint8Array(nr.buffer), n, 4, take(1), 'OCTAHEDRAL');
  const sk = new Uint8Array(n * 8); MeshoptDecoder.decodeVertexBuffer(sk, n, 8, take(2));
  const sl = new Uint8Array(n * 8); MeshoptDecoder.decodeVertexBuffer(sl, n, 8, take(3));
  const index = n > 65535 ? new Uint32Array(ni) : new Uint16Array(ni);
  MeshoptDecoder.decodeIndexBuffer(new Uint8Array(index.buffer), ni, index.BYTES_PER_ELEMENT, take(4));
  const metaBytes = len[5] ? take(5) : null;
  const Q = (1 << bits) - 1;
  const sc = [0, 1, 2].map((k) => (mx[k] - mn[k]) / Q);
  const pos = new Float32Array(n * 3), nor = new Int8Array(n * 3), si = new Uint8Array(n * 4), sw = new Uint8Array(n * 4), slot = new Uint8Array(n * SLOTS.length);
  for (let i = 0; i < n; i++) {
    for (let k = 0; k < 3; k++) { pos[i * 3 + k] = mn[k] + q[i * 4 + k] * sc[k]; nor[i * 3 + k] = nr[i * 4 + k]; }
    for (let k = 0; k < 4; k++) { si[i * 4 + k] = sk[i * 8 + k]; sw[i * 4 + k] = sk[i * 8 + 4 + k]; }
    for (let s = 0; s < SLOTS.length; s++) slot[i * SLOTS.length + s] = sl[i * 8 + s];
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  geo.setAttribute('normal', new THREE.BufferAttribute(nor, 3, true));
  geo.setAttribute('skinIndex', new THREE.BufferAttribute(si, 4));
  geo.setAttribute('skinWeight', new THREE.BufferAttribute(sw, 4, true));
  geo.setIndex(new THREE.BufferAttribute(index, 1));
  geo.computeBoundingSphere();
  const meta = metaBytes && flags & 2 ? JSON.parse(new TextDecoder().decode(metaBytes)) : null;
  return { geometry: geo, slotWeights: slot, meta, shapeHash, lod: !!(flags & 1) };
}

/** 예전 형식(헤더 Uint32[4] + Float32 위치 …) — 옛 bin·개발용 */
function parseV1(ab, dv) {
  const n = dv.getUint32(4, true), ni = dv.getUint32(8, true);
  let o = 16;
  const pos = new Float32Array(ab.slice(o, o + n * 12)); o += n * 12;
  const nor = new Int8Array(ab, o, n * 3); o += n * 3;
  const si = new Uint8Array(ab, o, n * 4); o += n * 4;
  const sw = new Uint8Array(ab, o, n * 4); o += n * 4;
  const sl = new Uint8Array(ab, o, n * SLOTS.length); o += n * SLOTS.length;
  const wide = n > 65535;
  if (o % (wide ? 4 : 2)) o += (wide ? 4 : 2) - (o % (wide ? 4 : 2));
  const index = wide ? new Uint32Array(ab.slice(o, o + ni * 4)) : new Uint16Array(ab.slice(o, o + ni * 2));
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  geo.setAttribute('normal', new THREE.BufferAttribute(new Int8Array(nor), 3, true));
  geo.setAttribute('skinIndex', new THREE.BufferAttribute(new Uint8Array(si), 4));
  geo.setAttribute('skinWeight', new THREE.BufferAttribute(new Uint8Array(sw), 4, true));
  geo.setIndex(new THREE.BufferAttribute(index, 1));
  geo.computeBoundingSphere();
  return { geometry: geo, slotWeights: new Uint8Array(sl), meta: null, shapeHash: 0, lod: false };
}

/** 주민 종 리그 등록: bin 의 meta(뼈대·앵커)로 RIGS[key] 를 만듦. 몸 모양 SDF 는 런타임에 없음 */
export function registerRig(key, meta) {
  RIGS[key] = { bones: meta.bones, legLen: meta.legLen, headR: meta.headR, bounds: meta.bounds, face: null, species: meta.species, meta };
  return RIGS[key];
}
