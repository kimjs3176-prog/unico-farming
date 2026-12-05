import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { MeshoptDecoder } from 'three/addons/libs/meshopt_decoder.module.js';
import { sph, ell, cap, rcone, rcyl, squashZ, smin, smoothArm, armRoot } from './sdf.js';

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
export const ARM_SHAPE = () => ({ root: 1.22, tip: 1.15, inset: 0.035 });
/** 몸통 어깨 공 반지름 = 팔 뿌리 반지름 × 이 값 (몸통 쪽이 살짝 작아 어깨가 혹처럼 부풀지 않음) */
export const SHOULDER_K = 0.95;
/** 어깨 받침(팔 뼈) 반지름 = 몸 어깨 공 × ARM_SKIRT, 팔과 녹이는 폭 ARM_FILLET (m) — 주민도 같은 값 (species_shapes.mjs V_ARM) */
export const ARM_SKIRT = 0.95, ARM_FILLET = 0.07;
/**
 * 두 발 유니코 팔·손 (12-05): 굵기는 ARM_R 배. 팔꿈치는 어깨→손의 elbowAt 자리에서 바깥 elbowOut·뒤 elbowBack(m)로 살짝 굽음,
 * 손목은 손 중심에서 wristBack 만큼 어깨 쪽. 손 = 벙어리장갑 타원 반지름 mitten(m, x 가 손바닥 두께) + 엄지 [안, 위, 앞, 반지름]
 */
export const HERO_ARM = { upper: [1.18, 0.98], fore: 0.86, elbowAt: 0.5, elbowOut: 0.02, elbowBack: 0.05, wristBack: 0.045,
  mitten: [0.068, 0.088, 0.082], mittenTilt: 0.15, thumb: [0.03, 0.02, 0.06, 0.04] };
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
    face: { snout: [0, -0.17, 0.34], eye: [0.36, 0.13, 0.92], cheek: [0.7, -0.22, 0.66], horn: [0, 1, 0.3], ear: [0.24, 0.38, -0.04] },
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
  push(sph([0, 0.52, 0.07], 0.235), 0.12, 'body', 'body'); // 배 아래를 조금 올려 다리가 더 보이게 (12-04)
  // 뒷목 채움 (12-04 자연스러움 리뷰: 옆에서 뒤통수가 목 위로 0.17H 튀어나와 공이 말뚝에 꽂힌 듯 — 주민 NAPE 와 같은 방식)
  push(ell([0, 1.06, -0.17], [0.21, 0.2, 0.19]), 0.14, 'body', 'body'); // 2차 리뷰: 0.13H 남음 → 더 크게. 12-05 Blender 시범: 뒤통수에서 등으로 비탈지게 (뒤로 4cm·위아래 +5cm)
  // 큰 머리: 몸통 위에 얹혀 부드럽게 이어짐. 둥근 이마를 더해 공처럼 (주민 강아지와 같은 방식)
  push(ell([Hb.x, Hb.y, Hb.z], [0.44, 0.42, 0.42]), 0.16, 'body', 'head');
  push(sph(add(Hb, [0, 0.12, 0.04]), 0.31), 0.2, 'body', 'head');
  // 주둥이: 말처럼 길지 않게 조금 작고 둥글게 (분홍 코끝은 유니코 표식이라 유지)
  push(ell(add(Hb, F.snout), [0.235, 0.175, 0.21]), 0.06, 'snout', 'head'); // 12-04: 앞으로 4cm 더 나오고(옆에서 주둥이가 보이게) 녹이는 폭을 줄여 경계를 또렷하게
  for (const sx of [-1, 1]) push(ell(add(Hb, [sx * F.ear[0], F.ear[1], F.ear[2]]), [0.075, 0.16, 0.06], sx * -0.45), 0.06, 'body', 'head');
  // 다리: 몸통 아래로 짧게 나온 기둥 (두 다리 사이를 띄워 걸을 때 허벅지가 들러붙지 않게) + 청록 발굽
  for (const [sx, bone] of [[-1, 'legL'], [1, 'legR']]) {
    push(rcone([sx * 0.135, 0.34, 0], [sx * 0.135, 0.11, 0.015], 0.112, 0.1), 0.08, 'body', bone);
    // 발굽: 납작한 원기둥 대신 앞으로 둥근 장화 모양 (주민 동물 발과 같은 크기·자리, 색은 청록 그대로)
    push(ell([sx * 0.135, 0.07, 0.05], [0.1, 0.07, 0.135]), 0.05, 'hoof', bone);
    push(rcyl([sx * 0.135, 0.028, 0.045], 0.13, 0.028, 0.018), 0.03, 'hoof', bone); // 발굽 밑을 살짝 넓혀 땅을 딛는 굽처럼 (12-04)
  }
  // 팔 전체를 하나의 둥근 테이퍼로 만든다. 청록 손끝은 같은 표면에 칠해 손목에 턱이 생기지 않는다.
  for (const [sx, bone] of [[-1, 'armL'], [1, 'armR']]) {
    const shoulder = bonePos('biped', bone).toArray();
    const handOffset = [sx * 0.43, 0.485, 0.065].map((v, i) => (v - shoulder[i]) * ARM_K);
    const hand = armOut(handOffset, sx).map((v, i) => shoulder[i] + v);
    // 몸통 쪽 어깨를 팔 안에 살짝 묻어 피벗은 덮고 겹친 구면의 돌출은 줄인다.
    push(sph(armRoot(shoulder, hand, ARM_SHAPE().inset), ARM_R * ARM_SHAPE().root * SHOULDER_K), 0.13, 'body', 'body'); // 어깨 공 = 팔 뿌리 자리·굵기 (팔이 몸에 꽂힌 관처럼 안 보이게)
    // 어깨 받침 (12-04 3차 리뷰: 팔은 몸과 따로 뽑는 닫힌 덩어리라 몸과 안 녹아 뿌리가 둥근 마개로 보임 — 주민 V_ARM.skirt 와 같은 방식):
    //  팔 뼈를 따르는 어깨 공을 몸 어깨 공 자리에 조금 작게 두고 팔을 ARM_FILLET 폭으로 녹여 붙여 몸 표면에서 비스듬히 빠져나오게
    P.push({ f: sph(armRoot(shoulder, hand, ARM_SHAPE().inset), ARM_R * ARM_SHAPE().root * SHOULDER_K * ARM_SKIRT), k: 0, slot: 'body', bone, skirt: true }); // skirt: 팔 웨이트 계산에서 뺌 (blender_refine.mjs)
    // 12-05 (사용자 "팔·손이 어색해", Blender 다듬기와 함께): 곧은 원통 + 공 손 → 팔꿈치가 살짝 굽어 가늘어지는 팔 + 벙어리장갑 손
    const A = HERO_ARM, root = armRoot(shoulder, hand, ARM_SHAPE().inset);
    const d = hand.map((v, i) => v - shoulder[i]), L = Math.hypot(...d), u = d.map((v) => v / L);
    const elbow = shoulder.map((v, i) => v + d[i] * A.elbowAt + [sx * A.elbowOut, 0, -A.elbowBack][i]);
    const wrist = hand.map((v, i) => v - u[i] * A.wristBack);
    P.push({
      f: (x, y, z) => Math.min(rcone(root, elbow, ARM_R * A.upper[0], ARM_R * A.upper[1])(x, y, z), rcone(elbow, wrist, ARM_R * A.upper[1], ARM_R * A.fore)(x, y, z)),
      k: ARM_FILLET, slot: 'body', bone,
      paint: { f: sph(hand, A.mitten[1] + 0.012), si: SLOTS.indexOf('hoof'), w: 0.014 }, // 손을 청록으로 (경계 폭 0.014: 더 좁으면 삼각형 단위로 톱니)
    });
    // 벙어리장갑 손: 손바닥이 몸 쪽(x)을 보는 납작한 타원 + 앞쪽 안으로 엄지 하나
    push(ell(hand, A.mitten, sx * A.mittenTilt), 0.035, 'hoof', bone);
    push(sph(hand.map((v, i) => v + [-sx * A.thumb[0], A.thumb[1], A.thumb[2]][i]), A.thumb[3]), 0.02, 'hoof', bone);
  }
  // 갈기 (2026-12-04 리뷰: 구슬 꿰미 → 한 덩어리): 정수리 → 뒤통수 → 등까지 굵기가 줄어드는 관 하나 + 다발 몇 개.
  //  구에서 구로 이어지는 원뿔(rcone)이라 마디가 생기지 않는다. 앞머리는 뿔·새싹(왼쪽)을 피해 오른쪽에서 이마로 쓸어내림.
  const chain = (pts, k0, slot) => pts.slice(1).forEach(([p, r, bone], i) => {
    const [q, rq] = pts[i];
    push(rcone(q, p, rq, r), i === 0 ? k0 : 0.07, slot, bone ?? pts[i][2]); // 마디 k 0.07: 꺾이는 곳이 구슬처럼 패지 않게
  });
  const h = (x, y, z) => add(Hb, [x, y, z]);
  // 갈기 (12-04, 사용자 "머리카락은 왜 저래"): 원본 그림(public/portraits side·idle)처럼 뿔 뒤에서 뒤통수·목덜미를 따라 내려가는
  //  한 줄 띠, 바깥선은 둥근 물결. 앞머리는 원본에 없음(정면에서는 뿔 뒤로 조금만 보임).
  //  예전: 굵은 관을 머리에 넓게 녹여(k 0.06~0.07) 가장자리 없는 젤리처럼 보였고, 가닥으로 나누면 가시·땋은 머리처럼 보였음
  //  → 옆으로 납작한 둥근 혹(폭 x 0.075, 높이·깊이 0.1)을 20°마다 겹쳐 놓고 서로·머리와 좁게(k 0.025) 이어 물결 윤곽이 살게
  const MANE_K = 0.025;
  // 등으로 이어지는 갈기 끝 [y, z, 반지름] — 12-05: 뒷목 채움 표면 위에 반쯤 묻히게 (안쪽에 두면 채움에 가려 갈기가 목에서 끊김)
  const MANE_BACK = [[1.0, -0.33, 0.085], [0.9, -0.31, 0.075], [0.8, -0.25, 0.06]];
  //  폭(x)은 높이의 1.5배: 좁으면 뒤에서 구슬 꿰미(애벌레)처럼 보임 — 뒤에서는 넓은 띠, 옆에서는 물결
  const MANE_W = 1.5;
  //  혹 사이 골은 바깥 물결에만 남기고 뒤에서는 메움(혹 사이 낮은 받침, 0.4 안쪽): 골이 깊으면 뒤에서 방석을 쌓은 것처럼 보임.
  //  혹을 좌우로 번갈아 0.025 비켜 놓아 너무 반듯하지 않게
  const SCAL = [[2, 0.1, 'head'], [24, 0.1, 'head'], [46, 0.105, 'head'], [68, 0.105, 'maneH'], [90, 0.1, 'maneH'], [112, 0.095, 'maneH'], [132, 0.088, 'maneN']];
  SCAL.forEach(([deg, r, bone], i) => {
    const a = deg * Math.PI / 180, x = (i % 2 ? -1 : 1) * 0.025;
    push(ell(h(x, 0.42 * Math.cos(a), 0.42 * -Math.sin(a)), [r * MANE_W, r, r], 0, -a), MANE_K, 'mane', bone);
    if (i) { // 앞 혹과의 사이 받침
      const b = (deg - 11) * Math.PI / 180;
      push(ell(h(0, 0.4 * Math.cos(b), 0.4 * -Math.sin(b)), [r * MANE_W * 0.95, r * 0.8, r * 0.8], 0, -b), 0.04, 'mane', bone);
    }
  });
  // 목을 따라 등 위까지 (원본 옆모습: 목 뒤로 이어짐), 아래로 갈수록 작게
  for (const [y, z, r] of MANE_BACK) push(ell([0, y, z], [r * MANE_W, r, r]), MANE_K, 'mane', 'maneN');
  // 꼬리: 엉덩이에서 뒤·위로 말리며 끝으로 갈수록 가늘게
  chain([[[0, 0.44, -0.3], 0.08, 'tail'], [[0, 0.42, -0.42], 0.08, 'tail'], [[0, 0.5, -0.53], 0.07, 'tail2'], [[0, 0.63, -0.57], 0.05, 'tail3'],
    [[0, 0.75, -0.53], 0.018, 'tail3']], 0.07, 'mane'); // 끝은 뾰족한 술, 몸 옆으로 안 나오게 뒤에서 말림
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
 * 주민 모양 객체 → 굽기 입력 (프리미티브·SDF·경계·뼈 이름·관절 폭·칠하기 층)
 * @param opts.thick 귀·꼬리 뼈 프리미티브를 이만큼 두껍게 (LOD 전용)
 */
export function shapeInputs(shape, { thick = 0 } = {}) {
  const P = thick ? shape.P.map((q) => (THIN_BONES.has(q.bone) ? { ...q, f: ((f) => (x, y, z) => f(x, y, z) - thick)(q.f) } : q)) : shape.P;
  return {
    P, sdf: thick || !shape.sdf ? unionSDF(P) : shape.sdf,
    bounds: shape.bounds, boneNames: shape.bones.map((b) => b[0]), sigma: { ...SIGMA, ...(shape.sigma || {}) },
    // 칠하기: 층 오름차순, 같은 층은 선언 순 (위 층이 아래 층을 덮음)
    PAINT: (shape.PAINT || []).map((q, i) => ({ ...q, i, si: SLOTS.indexOf(q.slot) })).sort((a, b) => (a.layer ?? 1) - (b.layer ?? 1) || a.i - b.i),
  };
}

/**
 * Surface Nets 로 메시 추출 + 부드러운 법선(SDF 기울기) + 색 슬롯 가중치 + 스킨 가중치
 * @param rig 'quad' | 'biped' (유니콘) 또는 모양 객체 { P, PAINT, bones, bounds, sigma, sdf } (주민 종, 굽기 전용)
 * @param opts.thick 모양 객체일 때 귀·꼬리 뼈 프리미티브를 이만큼 두껍게 (LOD 전용)
 * @returns { geometry (position, normal, skinIndex, skinWeight, index), slotWeights: Float32Array(n*5), sdf, stats }
 */
export function buildUnicoGeometry(step = 0.022, rig = 'quad', { thick = 0, joinArms = false } = {}) {
  const shape = typeof rig === 'string' ? null : rig;
  let P, sdf, bounds, boneNames, sigma, PAINT = [];
  if (!shape) {
    ({ P, sdf } = makeSDF(rig));
    bounds = RIGS[rig].bounds; boneNames = RIGS[rig].bones.map((b) => b[0]); sigma = rig === 'biped' ? { ...SIGMA, armL: 0.022, armR: 0.022 } : SIGMA;
    PAINT = P.filter((q) => q.paint).map((q) => q.paint);
  } else {
    ({ P, sdf, bounds, boneNames, sigma, PAINT } = shapeInputs(shape, { thick }));
  }
  const bake = (primitives, field) => extractSurface(step, primitives, field, bounds, boneNames, sigma, PAINT);
  // joinArms: 팔까지 한 덩어리로 (Blender 다듬기 입력 — scripts/lib/blender_refine.mjs 가 자동 웨이트로 다시 붙임)
  if (joinArms || !boneNames.includes('armL')) return bake(P, sdf);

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

/**
 * 표면 위 점마다 색 슬롯·스킨 가중치를 모양(프리미티브)에서 정함 — Surface Nets 굽기와
 * Blender 로 다시 짠 주민 메시(scripts/build-unico-mesh.mjs)가 같은 규칙을 씀
 * @param pos Float32Array(n*3) · P 프리미티브 · boneNames · sigma (뼈별 관절 경계 폭) · PAINT 칠하기 층(정렬된 것)
 */
export function shapeAttributes(pos, P, boneNames, sigma, PAINT = []) {
  const S = SLOTS.length, nV = pos.length / 3;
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
      const w = Math.exp(-(dist[q] - dmin) / 0.01);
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

  return { slotW, skinIndex, skinWeight };
}

function extractSurface(step, P, sdf, bounds, boneNames, sigma, PAINT) {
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

  const { slotW, skinIndex, skinWeight } = shapeAttributes(pos, P, boneNames, sigma, PAINT);

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  geo.setAttribute('normal', new THREE.BufferAttribute(nor, 3));
  geo.setAttribute('skinIndex', new THREE.Uint16BufferAttribute(skinIndex, 4));
  geo.setAttribute('skinWeight', new THREE.BufferAttribute(skinWeight, 4));
  geo.setIndex(idx);
  geo.computeBoundingSphere();
  return { geometry: geo, slotWeights: slotW, sdf, stats: { verts: nV, tris: idx.length / 3, grid: [nx, ny, nz], clip } };
}

/** 구운 주변 가림을 색에 얼마나 곱할지 (1 = 그대로, 0 = 안 씀) */
export const OCCLUSION_K = 0.7;
const smooth = (a, b, x) => { const t = clamp01((x - a) / (b - a)); return t * t * (3 - 2 * t); };

/**
 * 팔레트 색으로 꼭짓점 색 속성 생성 (위치·인덱스는 공유) → Uint16 정규화 ×3
 * @param slotWeights Uint8Array(n*5, 합 ≈255) 또는 Float32Array(n*5, 합 1)
 * @param opts.ao 가짜 AO (주민 종만): 아래를 향한 면을 살짝 어둡게. normals 는 법선 속성
 * @param opts.sharp 슬롯 경계를 또렷하게 (주민 종만): 가중치를 2.2 제곱한 뒤 다시 정규화 → 가면·패치·턱받이 가장자리가 번진 얼룩처럼 안 보임 (용량 0)
 * @param opts.occlusion Blender 로 구운 주변 가림 Uint8Array(n, 255 = 트인 곳) — 목 밑·겨드랑이·귀 사이를 부드럽게 어둡게 (OCCLUSION_K 만큼)
 */
export function colorAttribute(slotWeights, palette, { normals = null, ao = false, sharp = false, occlusion = null } = {}) {
  const S = SLOTS.length, n = slotWeights.length / S;
  const cols = SLOTS.map((s) => new THREE.Color(palette[s]));
  const u8 = slotWeights instanceof Uint8Array;
  const nrm = ao ? normals : null;
  const arr = new Uint16Array(n * 3);
  for (let i = 0; i < n; i++) {
    let r = 0, g = 0, b = 0, tot = 0;
    for (let s = 0; s < S; s++) { let w = slotWeights[i * S + s]; if (sharp) w = (u8 ? w / 255 : w) ** 2.2; r += cols[s].r * w; g += cols[s].g * w; b += cols[s].b * w; tot += w; }
    let k = u8 || sharp ? 1 / (tot || 1) : 1;
    if (nrm) k *= 0.82 + 0.18 * smooth(-0.6, 0.6, nrm.getY(i));
    if (occlusion) k *= 1 - OCCLUSION_K * (1 - occlusion[i] / 255);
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
 * build-unico-mesh.mjs 가 만든 바이너리 → { geometry, slotWeights: Uint8Array(n*5), occlusion: Uint8Array(n) | null, meta, shapeHash, lod }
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
  const occlusion = flags & 4 ? new Uint8Array(n) : null;
  for (let i = 0; i < n; i++) {
    if (occlusion) occlusion[i] = sl[i * 8 + 5];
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
  return { geometry: geo, slotWeights: slot, occlusion, meta, shapeHash, lod: !!(flags & 1) };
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
  return { geometry: geo, slotWeights: new Uint8Array(sl), occlusion: null, meta: null, shapeHash: 0, lod: false };
}

/** 주민 종 리그 등록: bin 의 meta(뼈대·앵커)로 RIGS[key] 를 만듦. 몸 모양 SDF 는 런타임에 없음 */
export function registerRig(key, meta) {
  RIGS[key] = { bones: meta.bones, legLen: meta.legLen, headR: meta.headR, bounds: meta.bounds, face: null, species: meta.species, meta };
  return RIGS[key];
}
