import test from 'node:test';
import assert from 'node:assert/strict';
import { heightAt, HILLS, CHESTS, normalAt } from '../src/game/terrain.js';
import { LAYOUT } from '../src/game/world.js';

test('마을·밭·목장·체험관·연못·논은 평지', () => {
  const L = LAYOUT;
  const pts = [[0, 0], [0, 9], [L.market.x, L.market.z], [L.well.x, L.well.z], [L.pond.x, L.pond.z], [L.smartfarm.x, L.smartfarm.z],
    [L.windmill.x, L.windmill.z], [L.barn.x, L.barn.z], [L.tractorHome.x, L.tractorHome.z], [25, -29], [0, -21]];
  for (let x = L.ranch.x0; x <= L.ranch.x1; x += 2) for (let z = L.ranch.z0; z <= L.ranch.z1; z += 2) pts.push([x, z]);
  for (let x = L.field.x0; x <= L.field.x0 + L.field.cols * L.field.cell; x += 2) for (let z = L.field.z0; z <= L.field.z0 + L.field.rows * L.field.cell; z += 2) pts.push([x, z]);
  for (const [x, z] of pts) assert.equal(heightAt(x, z), 0, `(${x},${z})`);
});

test('언덕 꼭대기는 높고, 경사는 걸어 오를 만함', () => {
  for (const H of HILLS) {
    assert.ok(heightAt(H.x, H.z) > H.h * 0.95, H.id);
    let maxSlope = 0;
    for (let a = 0; a < 6.28; a += 0.5) for (let d = 0; d < H.r; d += 0.25) {
      const n = normalAt(H.x + Math.cos(a) * d, H.z + Math.sin(a) * d);
      maxSlope = Math.max(maxSlope, Math.acos(n[1]) * 180 / Math.PI);
    }
    assert.ok(maxSlope < 45, `${H.id} 최대 경사 ${maxSlope.toFixed(1)}°`);
  }
});

test('보물 상자는 맵 안(경계 39m)에', () => {
  for (const c of CHESTS) assert.ok(Math.abs(c.x) < 39 && Math.abs(c.z) < 39, c.id);
});

test('물가 굴곡: ±15% 안, 부두 뿌리는 뭍·데크 끝은 물 위, 낚시 데크는 물가에', async () => {
  const { shoreR, shoreDist, shorePolygon } = await import('../src/game/terrain.js');
  const K = LAYOUT.lake, P = LAYOUT.pond;
  for (const W of [K, P]) {
    let lo = 9, hi = 0;
    for (let i = 0; i < 720; i++) { const r = shoreR(W, (i / 720) * Math.PI * 2) / W.r; lo = Math.min(lo, r); hi = Math.max(hi, r); }
    assert.ok(lo >= 0.85 && hi <= 1.15, `${W.id} ${lo.toFixed(3)}~${hi.toFixed(3)}`);
    assert.ok(hi - lo > 0.15, `${W.id} 굴곡이 너무 작음`);
    assert.equal(shorePolygon(W, 32).length, 32);
  }
  assert.ok(shoreDist(K, -12.5, 23.4) < 0, '부두 뿌리는 뭍');
  for (const b of K.pier) assert.ok(shoreDist(K, (b.x0 + b.x1) / 2, b.z1) > 0.5, '부두 끝은 물 위');
  assert.ok(shoreDist(K, (K.pier[1].x0 + K.pier[1].x1) / 2, (K.pier[1].z0 + K.pier[1].z1) / 2) > 0.5);
  assert.ok(Math.abs(shoreDist(P, LAYOUT.dock.x, LAYOUT.dock.z)) < 0.3, '낚시 데크는 연못 물가에');
  assert.ok(shoreDist(K, K.entry.x, K.entry.z) < -0.8, '호수 입구는 뭍');
  // 호수로 가는 길(부두 뿌리 전까지)·연못 옆 길은 물에 닿지 않음
  const path = LAYOUT.paths.find((p) => p.pts.at(-1)[0] === -12.5);
  for (const [x, z] of path.pts.slice(0, -1)) assert.ok(shoreDist(K, x, z) < -1.1 && shoreDist(P, x, z) < -1.1, `길 (${x},${z})`);
  // 물가 벤치·가로등·낚시꾼 자리·버드나무는 뭍
  for (const [x, z] of [[-17.6, 27.2], [-17.4, 34.6], [-10.4, 23.4], [-6.9, 25.6], [LAYOUT.npcs.fisher.x, LAYOUT.npcs.fisher.z]]) assert.ok(shoreDist(K, x, z) < 0, `호수가 (${x},${z})`);
  for (const [x, z] of [[-17.6, 15.5], [-16.5, 21.8]]) assert.ok(shoreDist(P, x, z) < -0.6, `연못가 (${x},${z})`);
});

test('물가 모래 폭: 어디서나 0.8m 이상, 호수 부두 옆(서남쪽 -1.15rad)은 넓은 모래 물굽이', async () => {
  const { sandWidth } = await import('../src/game/terrain.js');
  const pond = { id: 'pond', r: 4.5 }, lake = { id: 'lake', r: 6 };
  for (let i = 0; i < 64; i++) {
    const a = (i / 64) * Math.PI * 2;
    assert.ok(sandWidth(pond, a) >= 0.8 && sandWidth(pond, a) <= 1.3, `연못 ${a.toFixed(2)}`);
  }
  assert.ok(sandWidth(lake, -1.15) > sandWidth(pond, -1.15) + 1.2, `물굽이 ${sandWidth(lake, -1.15)}`);
});

// 2026-12-05 품질 검토 1순위①: 낮은 컷신 카메라에서 맵 바깥 솟은 땅의 윗선(안개색 띠)이 하늘을 가로지르는 회색 호로 보임
test('맵 바깥 솟은 땅은 먼 산(안개 낀 산 띠)보다 낮음 → 스폰에서 눈높이로 봐도 하늘에 회색 호가 걸리지 않음', async () => {
  const { RIM_MAX } = await import('../src/game/terrain.js');
  const EYE = 1.6, HILL_NEAR = { r: 125, base: 10 }; // world.js 먼 산 첫 겹 (반지름·가장 낮은 높이)
  const hillDeg = Math.atan2(HILL_NEAR.base - EYE, HILL_NEAR.r) * 180 / Math.PI;
  let worst = -90, at = null;
  for (let a = 0; a < 360; a += 5) for (let d = 42; d <= 100; d += 2) {
    const x = Math.cos(a * Math.PI / 180) * d, z = 9 + Math.sin(a * Math.PI / 180) * d;
    if (Math.abs(x) > 70 || Math.abs(z) > 70) continue; // 지형 판(140m) 밖
    if (HILLS.some((H) => Math.hypot(x - H.x, z - H.z) < H.r)) continue; // 이름 있는 언덕(오르는 곳)은 따로
    const deg = Math.atan2(heightAt(x, z) - EYE, Math.hypot(x, z - 9)) * 180 / Math.PI;
    if (deg > worst) { worst = deg; at = [x.toFixed(0), z.toFixed(0)]; }
  }
  assert.ok(worst < hillDeg, `가장 높이 보이는 땅 ${worst.toFixed(1)}° at (${at}) — 먼 산 아랫선 ${hillDeg.toFixed(1)}°`);
  assert.equal(heightAt(0, -95 + 0), RIM_MAX, `가장자리 높이 ${heightAt(0, -95)}`);
});
