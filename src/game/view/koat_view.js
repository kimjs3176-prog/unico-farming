import { cloneMaterial } from '../surface.js';
import * as THREE from 'three';
import { LAYOUT } from '../world.js';
import { Unico, PALETTES } from '../unico.js';
import { DIVISIONS, divisionById, StampBook } from '../sim/koat.js';
import { TechBook } from '../sim/techbook.js';
import { makeLabel } from '../label.js';
import { greenhouseDisplay, seedDisplay, tractorDisplayBase } from './koat_exhibit.js';

/** 간판 텍스처 (캔버스) */
export function signTexture(text, sub, bg = '#ffffff', fg = '#231916', w = 1024, h = 192) {
  const c = document.createElement('canvas');
  c.width = w; c.height = h;
  const g = c.getContext('2d');
  g.fillStyle = bg; g.fillRect(0, 0, w, h);
  g.fillStyle = fg;
  g.textAlign = 'center'; g.textBaseline = 'middle';
  g.font = `900 ${sub ? 78 : 96}px 'Unico Coin', "Noto Sans KR", "Apple SD Gothic Neo", "Malgun Gothic", sans-serif`;
  g.fillText(text, w / 2, sub ? h * 0.38 : h / 2);
  if (sub) { g.font = `600 44px 'Unico Coin', "Noto Sans KR", "Apple SD Gothic Neo", sans-serif`; g.globalAlpha = 0.8; g.fillText(sub, w / 2, h * 0.78); }
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 8;
  return t;
}

/** 간판은 빛을 안 받는 재질이라 밤에 저 혼자 하얗게 빛나 번짐 → 어두울수록 낮춤 (글자는 여전히 읽힘) */
const SIGNS = [], SIGN_NIGHT = 0.55;
export const signLight = (daylight) => SIGN_NIGHT + (1 - SIGN_NIGHT) * Math.min(1, Math.max(0, daylight ?? 1));

/** 모델 안 SignBoard 박스 앞면에 글자 판을 붙임 (GLB 에 UV 가 없어 별도 평면) */
export function attachSign(model, tex, aspect) {
  const sb = model.getObjectByName('SignBoard');
  if (!sb) return;
  model.updateMatrixWorld(true);
  const box = new THREE.Box3().setFromObject(sb);
  const size = box.getSize(new THREE.Vector3());
  const wid = Math.max(size.x, size.z), hgt = size.y;
  const mat = new THREE.MeshBasicMaterial({ map: tex, toneMapped: false });
  SIGNS.push(mat);
  const plane = new THREE.Mesh(new THREE.PlaneGeometry(wid * 0.97, hgt * 0.9), mat);
  const c = box.getCenter(new THREE.Vector3());
  const fwd = new THREE.Vector3(0, 0, 1).applyQuaternion(model.quaternion);
  plane.position.copy(c).addScaledVector(fwd, (size.x > size.z ? size.z : size.x) / 2 + 0.012);
  plane.quaternion.copy(model.quaternion);
  model.parent.add(plane);
  void aspect;
}

const FAR_NPC = 35; // 담당 유니코를 덜 자주 움직이는 거리 (m)

/** 밤 본관 유리창 밝기 (더 세면 하얗게 탐) */
const GLASS_GLOW = 0.55;
/**
 * KOAT 체험관: 본관(기획운영본부·홍보관) + 본부별 체험 부스 6곳 + 안내데스크 + 스탬프 투어
 */
export class KoatView {
  constructor(game) {
    this.game = game;
    const K = LAYOUT.koat, W = game.world;
    this.book = new StampBook();
    this.tech = new TechBook(); // 농업기술 도감 (부스 통과마다 카드 한 장)
    // 본관
    this.hq = W.place('koat_hq', K.hq.x, K.hq.z, 0, 0.85); // 안쪽 부스 앞이 막히지 않게 조금 작게, 뒤로
    attachSign(this.hq, signTexture('한국농업기술진흥원 KOAT', '체험관 · 기획운영본부 · 홍보실', '#ffffff', '#1f6f69', 1536, 192));
    // 본관 유리창: 밤에는 안쪽 불이 켜짐 (이 건물만 쓰는 재질)
    this.hq.traverse((o) => { if (o.isMesh && o.material.name === 'hq_glass') { o.material = this.glass = cloneMaterial(o.material); this.glass.emissive.setHex(0xffc887); this.glass.emissiveIntensity = 0; } });
    // 입구 표지
    const gateSign = W.place('sign', K.gate.x + 2.2, K.gate.z, 0.15, 1.3, { collide: false });
    const gl = makeLabel('🏢 KOAT 체험관', { color: '#ffffff', bg: 'rgba(36,157,146,0.95)', size: 40 });
    gl.position.set(K.gate.x + 2.2, 2.2, K.gate.z + 0.6);
    W.scene.add(gl);
    this.gateLabel = gl;
    void gateSign;
    // 부스
    this.booths = K.booths.map((b) => {
      const d = divisionById(b.id);
      const m = W.place('booth', b.x, b.z, b.rot, 1);
      m.traverse((o) => {
        if (o.isMesh && o.parent?.name === 'RoofTint' || o.name === 'RoofTint') { o.material = cloneMaterial(o.material); o.material.color.setHex(d.color); }
      });
      const roof = m.getObjectByName('RoofTint');
      roof?.traverse((o) => { if (o.isMesh) { o.material = cloneMaterial(o.material); o.material.color.setHex(d.color); } });
      attachSign(m, signTexture(`${d.emoji} ${d.name}`, d.game.title, '#ffffff', '#231916'));
      const fwd = new THREE.Vector3(Math.sin(b.rot), 0, Math.cos(b.rot));
      // 부스 담당 유니코 (네 발, 본부 색 갈기). 이름표는 없음: 바로 뒤 간판과 같은 말이고 글자를 가림
      PALETTES[`koat_${d.id}`] = { body: 0xffffff, snout: 0xf7e1ec, mane: d.color, maneD: new THREE.Color(d.color).multiplyScalar(0.8).getHex(), hoof: new THREE.Color(d.color).multiplyScalar(0.75).getHex() };
      const npc = new Unico(game.assets, { palette: `koat_${d.id}`, outfit: OUTFIT[d.id] || {} });
      npc.group.position.set(b.x - fwd.x * 0.3, 0.16, b.z - fwd.z * 0.3);
      npc.facing = npc.yaw = b.rot;
      W.scene.add(npc.group);
      this.props(d.id, b, fwd);
      return { ...b, d, model: m, npc, front: new THREE.Vector3(b.x + fwd.x * 2.7, 0, b.z + fwd.z * 2.7), fwd, idle: Math.random() * 5 };
    });
    // 안내데스크 유니코 (기획운영본부)
    PALETTES.koat_desk = { body: 0xffffff, snout: 0xf7e1ec, mane: 0x30b6aa, maneD: 0x249d92, hoof: 0x2aa79b };
    this.desk = new Unico(game.assets, { name: '🏢 안내데스크 (기획운영본부)', labelColor: '#ffffff', labelBg: 'rgba(36,157,146,0.95)', palette: 'koat_desk', outfit: { scarf: 'green', sprout: true } });
    this.desk.group.position.set(K.desk.x, 0, K.desk.z);
    this.desk.facing = this.desk.yaw = 0;
    W.scene.add(this.desk.group);
    W.obstacles.push({ x: K.desk.x, z: K.desk.z, r: 0.7 });
    this.t = 0;
  }

  /** 부스 옆 소품 (본부 특징) */
  props(id, b, fwd) {
    const W = this.game.world;
    const side = new THREE.Vector3(fwd.z, 0, -fwd.x);
    const at = (s, f) => [b.x + side.x * s + fwd.x * f, b.z + side.z * s + fwd.z * f];
    const put = (name, s, f, scale = 1, rot = 0) => { const [x, z] = at(s, f); return W.place(name, x, z, b.rot + rot, scale, { collide: false, dynamic: true }); };
    // 전시는 양쪽 끝에만: 중앙의 부스 접근·상호작용 동선은 비워 둔다.
    const exhibit = (model, s, f, rot = 0) => { const [x, z] = at(s, f); return W.placeModel(model, x, z, b.rot + rot, 1, { collide: false, dynamic: true }); }; // 소품과 같은 땅 높이·배치 기록
    switch (id) {
      case 'tech': put('crate', 1.6, 1.0, 0.8); put('planter', -1.5, 1.2, 0.7); break;
      case 'venture': put('barrel', 1.6, 1.0, 0.8); put('crate', -1.6, 1.0, 0.7, 0.4); break;
      case 'seed': exhibit(seedDisplay(), 1.72, 2.05); break;
      case 'smart': { const dr = put('drone', 0, 1.2, 0.8); dr.position.y = 2.9; this.drone = dr; exhibit(greenhouseDisplay(), 1.67, 2.06, -0.12); break; }
      case 'machine': {
        const s = 1.82, f = 2.28, rot = -0.19;
        const base = exhibit(tractorDisplayBase(), s, f, rot);
        const tractor = put('tractor', s, f, 0.44, rot);
        tractor.position.y = base.position.y + 0.122;
        break;
      }
      case 'env': put('planter', 1.6, 1.1, 0.7); put('rock', -1.6, 1.1, 0.6); break;
    }
  }

  update(dt, playerPos) {
    this.t += dt;
    this.gateLabel.visible = !this.game.cinema?.locked; // 컷신에서는 부스 간판을 가리지 않게
    const sl = signLight(this.game.world?.daylight);
    if (Math.abs(sl - (this._sl ?? 1)) > 0.01) { this._sl = sl; for (const m of SIGNS) m.color.setScalar(sl); }
    if (this.glass) this.glass.emissiveIntensity = (this.game.world?.nightK || 0) * GLASS_GLOW;
    const cam = this.game.followCam.camera;
    let best = null;
    for (const b of this.booths) {
      const d = Math.hypot(b.front.x - playerPos.x, b.front.z - playerPos.z);
      if (d < 2.4) {
        const st = this.book.stamps[b.d.id] ? ' ✅' : '';
        if (!best || d < best.d) best = { d, label: `${b.d.emoji} ${b.d.name} 체험: ${b.d.game.title}${st}`, key: 'koat', onInteract: () => this.game.ui.openKoatBooth(b.d) };
      }
      // 담당 유니코: 가까이 오면 바라보고, 가끔 손님 맞이 동작
      const np = b.npc.group.position;
      const dn = Math.hypot(np.x - playerPos.x, np.z - playerPos.z);
      this._gaze(b.npc, b, dn, playerPos, b.rot, dt);
      b.idle += dt;
      if (b.idle > 9) { b.idle = Math.random() * 3; b.npc.playAction(dn < 6 ? 'heart' : 'present', 1.8); }
      // 멀리(35m 넘게) 있으면 시간을 모아 세 프레임에 한 번만 (화면에서 작아 티가 안 남)
      b.acc = (b.acc || 0) + dt;
      if (dn > FAR_NPC && (b.skip = ((b.skip || 0) + 1) % 3)) continue;
      b.npc.update(b.acc, cam);
      b.acc = 0;
    }
    if (this.drone) { this.drone.position.y = 2.9 + Math.sin(this.t * 2) * 0.15; if (!this._rotors?.length) { this._rotors = []; this.drone.traverse((o) => { if (/^Rotor/.test(o.name)) this._rotors.push(o); }); } for (const o of this._rotors) o.rotation.y += dt * 40; }
    const dp = this.desk.group.position;
    const dd = Math.hypot(dp.x - playerPos.x, dp.z - playerPos.z);
    this._gaze(this.desk, (this._deskG ||= {}), dd, playerPos, 0, dt);
    this.desk.update(dt, cam);
    if (dd < 2.4 && (!best || dd < best.d)) best = { d: dd, label: `🏢 KOAT 안내데스크 · 스탬프 ${this.book.count}/${DIVISIONS.length}`, key: 'koat', onInteract: () => this.game.ui.openKoatDesk() };
    return best;
  }

  /**
   * 담당 유니코 시선 (주민과 같은 식): 6m 안이면 고개로 플레이어 얼굴을 보고, 고개 한계(1.1rad)를 1.2초 넘게 넘으면 그때 몸을 천천히 돌림.
   * 멀어지면 원래 자리 방향(rest)으로 돌아감. st = 담당마다 상태 (타이머·돌릴 방향·시선 벡터)
   */
  _gaze(u, st, d, pp, rest, dt) {
    if (u.faceLock != null) { u.facing = u.faceLock; st.to = null; return; } // 컷신·대화 구도 (cinema.release 가 풂)
    const hy = (this.game.player?.position?.y ?? 0) + (this.game.player?.unico?.headH ?? 1.2);
    if (d < 6) u.lookTarget = (st.look ||= new THREE.Vector3()).set(pp.x, hy, pp.z);
    else if (d > 7) u.lookTarget = null;
    const p = u.group.position, toP = Math.atan2(pp.x - p.x, pp.z - p.z);
    if (u.lookTarget) {
      const off = Math.abs(Math.atan2(Math.sin(toP - u.yaw), Math.cos(toP - u.yaw)));
      st.t = off > 1.1 ? (st.t || 0) + dt : 0;
      if (st.t > 1.2) { st.to = toP; st.t = 0; }
    } else { st.t = 0; st.to = null; }
    const want = st.to ?? (u.lookTarget ? null : rest);
    if (want != null) { const e = Math.atan2(Math.sin(want - u.facing), Math.cos(want - u.facing)); u.facing += e * (1 - Math.exp(-dt * (st.to != null ? 3 : 1.5))); }
  }

  /** 체험 결과 반영: 스탬프·보상·퀘스트 */
  record(id, score) {
    const g = this.game;
    const r = this.book.record(id, score);
    if (r.passed) {
      g.economy.earn(Math.round((50 + Math.round(score / 2)) * (g.costume?.mult('koat_coins') ?? 1)));
      const done = r.newStamp && this.book.count >= DIVISIONS.length, pp = g.player.position; // 스탬프 투어 완주는 한 단계 더 큰 축하
      if (g.reward) g.reward(done ? 3 : 2, { x: pp.x, z: pp.z, label: '🏅' }); else g.audio.play('win');
      g.player.unico.playAction('cheer', 1.6);
    }
    else { g.audio.play('deny'); g.player.unico.playAction('think', 1.2); }
    if (r.newStamp) { g.onEvent('koatstamp', 1); g.onEvent('koatall', this.book.count); }
    if (r.passed) r.card = this.tech.unlockNext(id); // 통과할 때마다 그 본부 기술 카드 한 장 (결과 창이 알려 줌)
    return r;
  }

  /**
   * 외부 체험 부스(특허)를 엶: 처음이면 스탬프·보상, 그 뒤로는 누를 때마다 그 본부 카드 한 장 (코인은 처음만)
   * @returns { newStamp, card } card 는 새로 열린 카드 또는 null
   */
  visitLink(id) {
    if (!this.book.stamps[id]) return this.record(id, 100);
    const card = this.tech.unlockNext(id);
    if (card) this.game.saveTimer = Math.max(this.game.saveTimer || 0, 9);
    return { newStamp: false, card };
  }

  /** 기술 카드 하나를 엶 (드론 방제 미니게임 등) → 새로 열렸으면 카드, 알림 */
  unlockTech(id) {
    const c = this.tech.unlock(id);
    if (c) this.game.ui.toast(`🔬 기술 카드 「${c.icon} ${c.name}」 획득! KOAT 체험관 안내데스크의 농업기술 도감에서 퀴즈를 풀어 보세요`, { type: 'reward', key: 'techcard' });
    return c;
  }
  /** 퀴즈 답하기: 처음 맞히면 코인·경험치 → 답 결과 */
  answerTech(id, pick) {
    const g = this.game, r = this.tech.answer(id, pick);
    if (r?.reward) { g.economy.earn(r.reward.money); g.addXp?.(r.reward.xp, { float: false }); g.audio.play('coin'); g.saveTimer = Math.max(g.saveTimer || 0, 9); }
    else if (r && !r.ok) g.audio.play('deny', 0.6);
    return r;
  }

  toJSON() { return { ...this.book.toJSON(), tech: this.tech.toJSON() }; } // 예전 저장(스탬프만)과 같은 칸에 기술 도감을 더함
  load(d) { this.book.load(d); this.tech.load(d?.tech); }
}

const OUTFIT = {
  tech: { goggles: true, scarf: 'red' },
  venture: { scarf: 'red', sprout: true },
  seed: { hat: 'straw', scarf: 'green' },
  smart: { goggles: true, scarf: 'blue' },
  machine: { hat: 'helmet', scarf: 'green' },
  env: { scarf: 'blue', sprout: true },
};
