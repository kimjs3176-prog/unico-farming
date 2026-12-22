import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

/**
 * 들판에 나오는 곤충 모형 (작고 가벼움: 몸 한 개 + 날개 한 쌍, 색은 꼭짓점에)
 *  앞 = +z, 위 = +y, 날개는 오른쪽(+x) 것만 만들고 왼쪽은 뒤집어 씀. 모양은 종류마다 한 번 만들어 같이 씀
 */
const DARK = 0x2b2320;
const KINDS = {
  bug_butterfly: { shape: 'butterfly', wing: 0xffffff, edge: 0x8d8a96 },
  bug_yellowbutterfly: { shape: 'butterfly', wing: 0xf8df55, edge: 0x7a5a1c },
  bug_swallowtail: { shape: 'butterfly', wing: 0xf7c948, edge: 0x241c1a, big: 1.2 },
  bug_moth: { shape: 'butterfly', wing: 0xcfb698, edge: 0x7c6248, body: 0x8a705a },
  bug_dragonfly: { shape: 'dragonfly', body: 0xd93a2b, wing: 0xe4f3f7 },
  bug_damselfly: { shape: 'dragonfly', body: 0x22a892, wing: 0xdff5f0 },
  bug_honeybee: { shape: 'bee', body: 0xf2b233, stripe: DARK, wing: 0xf2f8ff },
  bug_cicada: { shape: 'bee', body: 0x5d5236, stripe: 0x3a3322, wing: 0xdfe8d8, big: 1.3 },
  bug_firefly: { shape: 'firefly', body: 0x3a2f2a },
  bug_ladybug: { shape: 'beetle', body: 0xe2382c, spots: true },
  bug_beetle: { shape: 'beetle', body: 0x5a3420, horn: 1, big: 1.35 },
  bug_stag: { shape: 'beetle', body: 0x3a2116, horn: 2, big: 1.3 },
  bug_jewel: { shape: 'beetle', body: 0x22c37c, big: 1.1 },
  bug_grasshopper: { shape: 'hopper', body: 0x7cc04a },
  bug_cricket: { shape: 'hopper', body: 0x5a3a22 },
  bug_mantis: { shape: 'hopper', body: 0x4e9846, mantis: true },
};
export const BUG_SHAPES = Object.fromEntries(Object.entries(KINDS).map(([k, s]) => [k, s.shape]));

const _c = new THREE.Color(), _c2 = new THREE.Color();
/** 꼭짓점 색. at(x,y,z) 가 있으면 0..1 만큼 둘째 색을 섞음 */
function paint(geo, color, color2 = color, at = null) {
  const g = geo.index ? geo.toNonIndexed() : geo, p = g.attributes.position, a = new Float32Array(p.count * 3);
  for (let i = 0; i < p.count; i++) {
    _c.setHex(color);
    if (at) _c.lerp(_c2.setHex(color2), at(p.getX(i), p.getY(i), p.getZ(i)));
    _c.toArray(a, i * 3);
  }
  g.setAttribute('color', new THREE.BufferAttribute(a, 3));
  g.deleteAttribute('uv');
  return g;
}
const ball = (r, sx, sy, sz, x, y, z, seg = 10) => new THREE.SphereGeometry(r, seg, Math.max(6, seg - 3)).scale(sx, sy, sz).translate(x, y, z);
const stick = (a, b, r) => {
  const d = new THREE.Vector3(b[0] - a[0], b[1] - a[1], b[2] - a[2]);
  const g = new THREE.CylinderGeometry(r, r, d.length(), 5);
  g.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), d.normalize()));
  return g.translate((a[0] + b[0]) / 2, (a[1] + b[1]) / 2, (a[2] + b[2]) / 2);
};
/** 납작한 타원 날개 한 장: 가장자리로 갈수록 edge 색 */
function wingLobe(rx, rz, x, z, turn, color, edge) {
  const g = new THREE.CircleGeometry(1, 16).rotateX(-Math.PI / 2);
  const rim = paint(new THREE.RingGeometry(0.72, 1, 16, 1).rotateX(-Math.PI / 2), color, edge, (a, b, c) => (Math.hypot(a, c) > 0.9 ? 1 : 0.5));
  const mid = paint(g.scale(0.74, 1, 0.74), color);
  return mergeGeometries([mid, rim]).scale(rx, 1, rz).rotateY(turn).translate(x, 0, z);
}

function build(s) {
  const body = [], wing = [], B = s.body ?? 0x3a302c;
  if (s.shape === 'butterfly') {
    body.push(paint(ball(0.02, 1, 1, 3.4, 0, 0, 0), B), paint(ball(0.022, 1, 1, 1, 0, 0.004, 0.075), B));
    for (const x of [-1, 1]) body.push(paint(stick([0, 0.01, 0.085], [x * 0.035, 0.045, 0.14], 0.004), DARK));
    wing.push(wingLobe(0.09, 0.066, 0.09, 0.05, 0.35, s.wing, s.edge), wingLobe(0.068, 0.056, 0.07, -0.055, -0.4, s.wing, s.edge));
  } else if (s.shape === 'dragonfly') {
    body.push(paint(ball(0.014, 1, 1, 8, 0, 0, -0.08), B), paint(ball(0.026, 1, 1, 1.4, 0, 0.004, 0.035), B), paint(ball(0.026, 1.25, 0.9, 0.9, 0, 0.004, 0.08), DARK));
    wing.push(wingLobe(0.1, 0.022, 0.105, 0.045, 0.12, s.wing, 0xa9c4cc), wingLobe(0.095, 0.026, 0.1, -0.005, -0.12, s.wing, 0xa9c4cc));
  } else if (s.shape === 'bee') {
    body.push(paint(ball(0.036, 1, 1, 1.7, 0, 0, -0.03, 14), B, s.stripe, (x, y, z) => (Math.sin((z + 0.03) * 150) > 0.2 ? 1 : 0)));
    body.push(paint(ball(0.034, 1, 1, 1, 0, 0.004, 0.045), B === 0xf2b233 ? 0xd99a2b : B), paint(ball(0.026, 1.1, 1, 0.9, 0, 0, 0.082), DARK));
    wing.push(wingLobe(0.062, 0.028, 0.065, -0.012, 0.5, s.wing, 0xb9cad6));
  } else if (s.shape === 'firefly') {
    body.push(paint(ball(0.026, 1, 0.8, 1.6, 0, 0.004, 0.02), B), paint(ball(0.02, 1, 0.9, 1, 0, 0, 0.065), 0xb8402f));
    wing.push(paint(ball(0.032, 1, 0.9, 1.1, 0, 0, -0.035), 0xffffff)); // 빛나는 꽁무니 (날개 자리의 재질이 빛남)
  } else if (s.shape === 'beetle') {
    body.push(paint(new THREE.SphereGeometry(0.066, 16, 8, 0, Math.PI * 2, 0, Math.PI / 2).scale(1, 0.95, 1.18), B, DARK, (x, y) => (Math.abs(x) < 0.004 && y > 0.02 ? 1 : 0)));
    body.push(paint(ball(0.036, 1.1, 0.85, 0.85, 0, 0.014, 0.078), DARK));
    body.push(paint(stick([0, 0.0645, -0.02], [0, 0.034, -0.074], 0.0035), DARK), paint(stick([0, 0.0645, -0.02], [0, 0.05, 0.05], 0.0035), DARK)); // 등 가운데 금
    if (s.spots) {
      for (const [x, z] of [[0.03, 0.035], [0.043, -0.012], [0.024, -0.05]]) for (const k of [-1, 1]) {
        const y = 0.0627 * Math.sqrt(Math.max(0, 1 - (x / 0.066) ** 2 - (z / 0.078) ** 2));
        body.push(paint(ball(0.0125, 1, 0.6, 1, x * k, y, z, 8), DARK));
      }
      for (const k of [-1, 1]) body.push(paint(ball(0.01, 1, 1, 0.8, k * 0.022, 0.026, 0.1, 6), 0xffffff));
    }
    if (s.horn === 1) body.push(paint(stick([0, 0.03, 0.1], [0, 0.085, 0.16], 0.008), DARK));
    if (s.horn === 2) for (const k of [-1, 1]) body.push(paint(stick([k * 0.02, 0.018, 0.1], [k * 0.045, 0.02, 0.15], 0.007), DARK), paint(stick([k * 0.045, 0.02, 0.15], [k * 0.014, 0.02, 0.185], 0.006), DARK));
    for (const k of [-1, 1]) for (const z of [-0.045, 0.005, 0.05]) body.push(paint(stick([k * 0.045, 0.012, z], [k * 0.1, -0.024, z * 1.4], 0.006), DARK));
  } else { // 메뚜기·귀뚜라미·사마귀
    const up = s.mantis ? 0.5 : 0.12;
    const b = [paint(ball(0.028, 1, 1.05, 3.6, 0, 0.03, -0.01, 12), B)];
    if (!s.mantis) b.push(paint(ball(0.032, 0.95, 1.1, 1, 0, 0.034, 0.085), B)); else b.push(paint(ball(0.03, 1.35, 0.8, 0.8, 0, 0.034, 0.12), B));
    for (const g of b) g.rotateX(-up * 0.6);
    body.push(...b);
    const hy = 0.034 + (s.mantis ? 0.04 : 0.008), hz = s.mantis ? 0.12 : 0.09;
    for (const k of [-1, 1]) {
      body.push(paint(ball(0.009, 1, 1, 1, k * 0.024, hy + 0.012, hz + 0.018, 6), DARK));
      body.push(paint(stick([k * 0.01, hy + 0.02, hz + 0.01], [k * 0.045, hy + 0.075, hz + 0.08], 0.0035), DARK));
      // 뒷다리: 무릎이 몸보다 높은 ㅅ 자
      body.push(paint(stick([k * 0.025, 0.02, -0.01], [k * 0.055, 0.08, -0.07], 0.009), B), paint(stick([k * 0.055, 0.08, -0.07], [k * 0.065, -0.024, -0.105], 0.005), B));
      body.push(paint(stick([k * 0.02, 0.015, 0.04], [k * 0.07, -0.024, 0.06], 0.005), B));
      if (s.mantis) body.push(paint(stick([k * 0.02, 0.05, 0.09], [k * 0.035, 0.03, 0.155], 0.009), B), paint(stick([k * 0.035, 0.03, 0.155], [k * 0.028, 0.085, 0.13], 0.007), B)); // 낫 앞다리
    }
  }
  const all = (list) => { if (!list.length) return null; const g = mergeGeometries(list.map((x) => (x.index ? x.toNonIndexed() : x))); for (const x of list) x.dispose(); return g; };
  return { body: all(body), wing: all(wing) };
}

const cache = new Map();
/** 종류별 모양 { body, wing | null, shape, scale } (한 번 만들어 같이 씀) */
export function bugModel(kind) {
  const id = KINDS[kind] ? kind : 'bug_butterfly';
  if (!cache.has(id)) cache.set(id, { ...build(KINDS[id]), shape: KINDS[id].shape, scale: (KINDS[id].big || 1) * 1.35 });
  return cache.get(id);
}
/** 날갯짓: [빠르기, 폭, 쉬는 각] */
export const FLAP = { butterfly: [16, 0.85, 0.35], dragonfly: [55, 0.25, 0.05], bee: [70, 0.6, 0.2], firefly: [0, 0, 0], beetle: [0, 0, 0], hopper: [0, 0, 0] };
