// 시험용 '동화책 비율' 스타일 — 미리보기(unico_preview.html?style=story)에서만 씀. 게임 본편·굽힌 bin 은 그대로.
// 굽기 없이, 불러온 주민 메시(parseUnicoBin 결과)를 제자리에서 변형한다:
//   1) 머리(머리·귀 뼈 가중치)를 머리 중심 기준으로 headS 배 → 머리가 작아짐
//   2) 높이 함수 f(y): 발(0~FOOT)은 그대로, 다리(FOOT~HIP)는 legK 배, 몸통(HIP~NECK)은 torsoK 배, 그 위는 같은 만큼 올림
//   3) 눈 기준점·눈꺼풀 선을 머리 중심 둘레로 eyeDrop(rad) 만큼 아래로 → 눈이 얼굴 가운데쯤
// 뼈 위치·legLen·옷 고리·앵커·경계도 같은 변형으로 옮겨 포즈·옷·얼굴 부품이 그대로 붙게 한다.
import * as THREE from 'three';

const FOOT = 0.12, HIP = 0.34, NECK = 1.0;
const HEAD_BONES = new Set(['head', 'earL', 'earR', 'earL2', 'earR2']);

export const STORY_PRESETS = {
  // 머리 몫(귀 빼고, 머리 뼈 가중치 0.5 넘는 정점 높이 / 정수리 높이) 목표 — 지금 주민 0.46~0.50
  story: { headS: 0.87, legK: 1.85, torsoK: 1.0, eyeDrop: 0.03 }, // 약 2.5등신
  face: { headS: 1, legK: 1, torsoK: 1, eyeDrop: 0 }, // 비율은 그대로(2등신), 얼굴만 동화풍 눈
  tall: { headS: 0.8, legK: 1.9, torsoK: 1.18, eyeDrop: 0.1 }, // 약 3등신
};

export function makeWarp({ legK, torsoK }) {
  const dLeg = (HIP - FOOT) * (legK - 1), dTorso = (NECK - HIP) * (torsoK - 1);
  const f = (y) => (y <= FOOT ? y : y <= HIP ? FOOT + (y - FOOT) * legK : y <= NECK ? HIP + dLeg + (y - HIP) * torsoK : y + dLeg + dTorso);
  const df = (y) => (y <= FOOT ? 1 : y <= HIP ? legK : y <= NECK ? torsoK : 1);
  return { f, df };
}

/**
 * parseUnicoBin 결과 r({ geometry, meta }) 를 제자리에서 변형. 주민 종 bin 만.
 * @returns r (같은 객체)
 */
export function warpVillager(r, opts) {
  const { headS, eyeDrop = 0, eyeK = 1.3 } = opts;
  const M = r.meta;
  if (!M?.species) return r;
  const { f, df } = makeWarp(opts);
  const names = M.bones.map((b) => b[0]);
  const parent = Object.fromEntries(M.bones.map((b) => [b[0], b[1]]));
  // 뼈 월드 위치 (쉬는 자세 루트 좌표)
  const world = {};
  for (const [n, p, at] of M.bones) world[n] = new THREE.Vector3(...at).add(p ? world[p] : new THREE.Vector3());
  const H = world.head.clone(), H2 = new THREE.Vector3(H.x, f(H.y), H.z);
  const isHead = (n) => n && (HEAD_BONES.has(n) || isHead(parent[n]));
  const warpBody = (p) => new THREE.Vector3(p.x, f(p.y), p.z);
  const warpHead = (p) => p.clone().sub(H).multiplyScalar(headS).add(H2);
  const nw = {};
  for (const n of names) nw[n] = isHead(n) ? warpHead(world[n]) : warpBody(world[n]);
  M.bones = M.bones.map(([n, p, at]) => [n, p, (p ? nw[n].clone().sub(nw[p]) : nw[n]).toArray().map((x) => Math.round(x * 1e4) / 1e4)]);
  const B = world.body, B2 = nw.body;

  // ---- 메시 정점·법선 ----
  const g = r.geometry, P = g.attributes.position, N = g.attributes.normal, SI = g.attributes.skinIndex, SW = g.attributes.skinWeight;
  const headIdx = names.map((n, i) => (isHead(n) ? i : -1)).filter((i) => i >= 0);
  const p = new THREE.Vector3(), n = new THREE.Vector3(), nb = new THREE.Vector3();
  let top = 0;
  for (let i = 0; i < P.count; i++) {
    p.fromBufferAttribute(P, i);
    n.fromBufferAttribute(N, i);
    let w = 0;
    for (let k = 0; k < 4; k++) if (headIdx.includes(SI.getComponent(i, k))) w += SW.getComponent(i, k);
    w = Math.min(1, w);
    const a = warpBody(p), b = warpHead(p);
    nb.set(n.x, n.y / df(p.y), n.z).normalize(); // 높이로 늘린 곳의 법선 (역전치)
    n.lerp(nb, 1 - w).normalize();
    a.lerp(b, w);
    P.setXYZ(i, a.x, a.y, a.z);
    N.setXYZ(i, n.x, n.y, n.z);
    top = Math.max(top, a.y);
  }
  P.needsUpdate = N.needsUpdate = true;
  g.computeBoundingSphere();
  g.computeBoundingBox();

  // ---- meta: 머리 기준 좌표 (앵커·선·머리 타원·머리 고리) ----
  const rot = new THREE.Matrix4().makeRotationX(eyeDrop); // +x 축 둘레 → 앞(+z)에 있는 점이 아래로
  const sc = (a) => a.map((x) => x * headS);
  const drop = (a) => new THREE.Vector3(...a).applyMatrix4(rot).toArray();
  const EYE = /^(eye|brow)/;
  for (const [k, A0] of Object.entries(M.anchors || {})) {
    if (k === 'chest') continue; // 몸통 기준
    for (const A of Array.isArray(A0) ? A0 : [A0]) { // 수염처럼 여러 점인 앵커도
      if (!A?.p) continue;
      A.p = sc(A.p);
      if (EYE.test(k)) { A.p = drop(A.p); A.n = drop(A.n); }
    }
  }
  for (const [k, L] of Object.entries(M.lines || {})) M.lines[k] = L.map((pl) => pl.map((q) => (k === 'lids' || k === 'crinkle' ? drop(sc(q)) : sc(q))));
  // 눈꺼풀·눈가 주름 선은 커진 눈(storyFace 의 세로 1.37배)에 맞춰 가까운 눈 기준점에서 바깥으로
  const eyes = ['eyeL', 'eyeR'].map((k) => M.anchors?.[k] && new THREE.Vector3(...M.anchors[k].p)).filter(Boolean);
  for (const k of ['lids', 'crinkle']) if (M.lines?.[k] && eyes.length) M.lines[k] = M.lines[k].map((pl) => pl.map((q) => {
    const v = new THREE.Vector3(...q), e = eyes.reduce((a, b) => (a.distanceTo(v) < b.distanceTo(v) ? a : b));
    return v.sub(e).multiplyScalar(eyeK).add(e).toArray();
  }));
  if (M.head) { M.head.c = sc(M.head.c); M.head.r = sc(M.head.r); }
  M.headR *= headS;
  // ---- meta: 몸통 기준 좌표 (가슴 앵커·고리·조각·경로) ----
  const bodyPt = (q) => { const y = q[1] + B.y; return [q[0], f(y) - B2.y, q[2]]; };
  const bodyN = (q, nn) => { const y = q[1] + B.y; return new THREE.Vector3(nn[0], nn[1] / df(y), nn[2]).normalize().toArray(); };
  if (M.anchors?.chest) { const c = M.anchors.chest; c.n = bodyN(c.p, c.n); c.p = bodyPt(c.p); }
  for (const R of Object.values(M.rings || {})) {
    if (R.loops) { R.loops = R.loops.map((l) => (Array.isArray(l[0]) ? l.map(bodyPt) : l)); continue; } // 몸빼 고리들
    if (!R.pts) continue;
    if (R.bone === 'head') { R.pts = R.pts.map(sc); continue; }
    if (R.ns) R.ns = R.ns.map((nn, i) => bodyN(R.pts[i], nn));
    R.pts = R.pts.map(bodyPt);
  }
  for (const Pa of Object.values(M.patches || {})) if (Pa.pts) Pa.pts = Pa.pts.map(bodyPt);
  for (const [k, Pa] of Object.entries(M.paths || {})) if (!k.endsWith('N')) M.paths[k] = Pa.map(bodyPt);
  // ---- 다리 (다리 뼈 기준) ----
  const hipY = world.legL.y, hip2 = nw.legL.y;
  if (M.limbs?.leg) {
    for (const k of ['a', 'b']) { const q = M.limbs.leg[k]; M.limbs.leg[k] = [q[0], f(q[1] + hipY) - hip2, q[2]]; }
    if (M.limbs.leg.fit) M.limbs.leg.fit.ys = M.limbs.leg.fit.ys.map(f); // 몸빼 맞춤 높이 (루트 좌표)
  }
  M.legLen = Math.round(f(M.legLen) * 1e4) / 1e4;
  M.top = Math.round(top * 1e4) / 1e4;
  return r;
}

/** 머리 몫 재기 (docs/CHARACTERS.md 방식: 귀 제외, 머리 뼈 가중치 0.5 넘는 정점 높이 / 정수리) */
export function headShare(r) {
  const names = r.meta.bones.map((b) => b[0]), hi = names.indexOf('head');
  const P = r.geometry.attributes.position, SI = r.geometry.attributes.skinIndex, SW = r.geometry.attributes.skinWeight;
  let lo = Infinity, hiY = 0;
  for (let i = 0; i < P.count; i++) {
    let w = 0;
    for (let k = 0; k < 4; k++) if (SI.getComponent(i, k) === hi) w += SW.getComponent(i, k);
    if (w > 0.5) { const y = P.getY(i); lo = Math.min(lo, y); hiY = Math.max(hiY, y); }
  }
  return { head: hiY - lo, crown: hiY, share: (hiY - lo) / hiY };
}

/** 동화책 얼굴: 세로로 긴 큰 눈 + 종마다 홍채 색 + 둥근 동공 (고양이는 원래 홍채·세로 동공 유지) */
// 어두운 털(곰·너구리 가면) 위에서도 보이게 밝은 호박·개암색, 토끼는 빨간 눈(알비노)으로 안 읽히게 장밋빛 갈색
const IRIS = { fox: 0xb5652a, raccoon: 0xb07a3a, puppy: 0x7a4a26, bear: 0xc08a40, cat: 0xc9a33a, rabbit: 0x9a5e4c };
export function storyFace(face, species) {
  const E = face.eye;
  const r = E.r * 1.12;
  face.eye = { ...E, r, s: [0.8, 1.22, 0.42], shine: [E.shine[0] * 1.25, E.shine[1] * 0.9], hl3: false }; // 큰 반짝임 하나 + 작은 것 하나 (점이 흩어져 보이지 않게)
  if (!face.iris) {
    face.iris = true;
    face.irisR = r * 0.8; // 홍채를 키워 검은 테두리를 얇게 (걱정하는 눈처럼 안 보이게)
    face.irisZ = 0.3;
    face.pupil = { r: r * 0.36, s: [0.85, 1.1, 0.3] };
  }
  face.irisColor = IRIS[species];
  face.lids = null; // 여우 눈꼬리 선은 커진 눈 위에서 찡그린 눈썹처럼 보여서 뺌
  return face;
}
