// Blender 로 구운 주변 가림(AO): UNC2 에 담기·읽기, 색에 곱하기, 두 발 캐릭터 bin 에 들어 있음
// (blender/bake_ao.py · scripts/lib/ao_bake.mjs · src/game/unico_mesh.js colorAttribute)
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';

globalThis.self ??= globalThis;
const { parseUnicoBin, unicoDecoderReady, colorAttribute, OCCLUSION_K, SLOTS } = await import('../src/game/unico_mesh.js');
const { encodeUNC2, ready } = await import('../scripts/lib/unc2.mjs');
await unicoDecoderReady;
await ready;

const bin = (f) => { const b = fs.readFileSync(new URL('../public/models/' + f, import.meta.url)); return b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength); };
const SPECIES = ['fox', 'raccoon', 'puppy', 'bear', 'cat', 'rabbit'];
const MODELS = ['unico_biped', ...SPECIES.map((s) => 'villager_' + s)];
const BAKED = MODELS.map((m) => m + '.bin');
/** 정수리처럼 트인 곳의 평균 가림 하한 (255 = 완전히 트임) */
const OPEN_MIN = 240;
/** 구운 가림이 실제로 있는지: 이 값 이하(눈에 띄게 어두운) 정점이 이 비율 이상 */
const DARK_AT = 200, DARK_SHARE = 0.001;

test('UNC2: 가림을 넣어 구우면 정점마다 ×255 로 그대로 읽히고, 안 넣으면 null', () => {
  // 준비: 이미 있는 주민 메시를 가림 값만 바꿔 다시 담음
  const r = parseUnicoBin(bin('villager_fox_lod.bin'));
  const n = r.geometry.attributes.position.count;
  const occlusion = Float32Array.from({ length: n }, (_, i) => (i % 11) / 10); // 0, 0.1 … 1, 0 …
  // 실행
  const withAO = parseUnicoBin(encodeUNC2({ geometry: r.geometry, slotWeights: r.slotWeights, occlusion }).buffer);
  const without = parseUnicoBin(encodeUNC2({ geometry: r.geometry, slotWeights: r.slotWeights }).buffer);
  // 확인: 정점 순서가 바뀌므로 위치로 짝지음
  assert.equal(without.occlusion, null);
  const key = (g, i) => [g.getX(i), g.getY(i), g.getZ(i)].map((v) => v.toFixed(4)).join();
  const want = new Map();
  for (let i = 0; i < n; i++) want.set(key(r.geometry.attributes.position, i), Math.round(occlusion[i] * 255));
  const P = withAO.geometry.attributes.position;
  let bad = 0;
  for (let i = 0; i < P.count; i++) if (want.get(key(P, i)) !== withAO.occlusion[i]) bad++;
  assert.equal(bad, 0, `가림 값이 다른 정점 ${bad}개`);
});

test('색: 가림 255 는 그대로, 0 은 (1 − OCCLUSION_K) 배로 어둡게', () => {
  const S = SLOTS.length;
  const w = new Uint8Array(2 * S); w[0] = 255; w[S] = 255; // 두 정점 모두 body 슬롯만
  const pal = Object.fromEntries(SLOTS.map((s) => [s, 0xffffff]));
  const c = colorAttribute(w, pal, { occlusion: Uint8Array.of(255, 0) });
  assert.equal(c.getX(0), 1);
  assert.ok(Math.abs(c.getX(1) - (1 - OCCLUSION_K)) < 1e-4, `가린 정점 ${c.getX(1)} (기대 ${1 - OCCLUSION_K})`);
  assert.equal(colorAttribute(w, pal).getX(1), 1, '가림을 안 주면 예전 색 그대로');
});

test('두 발 유니코·주민 6종 원본 bin 7개: 구운 가림이 있고, 정수리는 트이고, 어두운 주름이 있음 (LOD 는 가림 없음 — 16 m 밖이라 용량만 늚)', () => {
  for (const m of MODELS) assert.equal(parseUnicoBin(bin(m + '_lod.bin')).occlusion, null, m + '_lod');
  for (const f of BAKED) {
    const { geometry: g, occlusion: o } = parseUnicoBin(bin(f));
    assert.ok(o, `${f} 에 가림 없음 — UNICO_BPY_PYTHON 으로 다시 굽기`);
    const P = g.attributes.position, N = g.attributes.normal;
    let top = -Infinity;
    for (let i = 0; i < P.count; i++) top = Math.max(top, P.getY(i));
    let sum = 0, cnt = 0, dark = 0;
    for (let i = 0; i < P.count; i++) {
      if (P.getY(i) > top - 0.12 && N.getY(i) > 0.5) { sum += o[i]; cnt++; }
      if (o[i] <= DARK_AT) dark++;
    }
    assert.ok(cnt > 0 && sum / cnt >= OPEN_MIN, `${f} 정수리 평균 ${(sum / cnt).toFixed(1)} < ${OPEN_MIN}`);
    assert.ok(dark / P.count >= DARK_SHARE, `${f} 어두운 정점 ${(dark / P.count * 100).toFixed(2)}% < ${DARK_SHARE * 100}%`);
  }
});
