import { decodeLook } from './sim/costume.js';
import { RemoteRide } from './view/remote_ride.js';
import { titleById } from './sim/titles.js';
import { Unico } from './unico.js';
import { jumpStep, JUMP_V } from './player.js';

const SEND_HZ = 5;
const PROBE_AFTER = 15000; // 이보다 오래 숨겨졌다 돌아오면 소켓이 살아 있는지 확인
const PROBE_WAIT = 4000;   // 확인(ping) 뒤 이 안에 pong 이 안 오면 끊긴 것으로 봄
/** 함께 수확: 이 행동이 목표에 보태는 수 (수확 1개 = 1, 주문 납품 1건 = 3) */
export const CONTRIB_EVENTS = { harvest: 1, order: 3 };
export const CONTRIB_EVERY = 3000; // 이 간격(ms)보다 자주 보내지 않음 (서버는 10초에 6번까지)
export const CONTRIB_MAX = 10;     // 한 번에 보내는 최대 수 (남은 것은 다음에)

/** 다른 접속자 이름표 글: 친구 ⭐ · 칭호 🏅 */
export function nameTag(r, friend = false) {
  return `${friend ? '⭐' : '👤'} ${r.name}${r.title ? ` · 🏅${r.title}` : ''}`;
}

const CHAT_MAX = 5, CHAT_WINDOW = 10000; // 서버의 채팅 한도와 같게
/** 각도를 ±π 로 (탈것 방향은 돌수록 쌓이는데 서버가 ±20 에서 자름) */
const wrapPi = (a) => Math.atan2(Math.sin(a), Math.cos(a));

/** 멀티플레이 클라이언트: 위치/포즈/채팅 릴레이 (서버 없으면 오프라인) */
export class Net {
  constructor(game) {
    this.game = game;
    this.ws = null;
    this.id = null;
    this.room = '';
    this.remote = new Map();
    this.acc = 0;
    this.last = '';
    this.count = 0;
    this.connected = false;
    this.fails = 0;
    this.reconnect = 0;
    this.probeTimer = 0;
    this.hiddenAt = 0;
    this.lastRecv = 0; // 마지막으로 무엇이든 받은 시각
    this.goal = null;      // 방 공동 목표 (서버가 알려 줌)
    this.ghosts = new Map(); // 그리지 않는 옛 접속 번호 → { now: 같은 사람의 새 접속 번호, x, z: 마지막 자리 }
    this.awake = new Set();  // 같은 농장이지만 움직이는(살아 있는) 접속
    this.contribQ = 0;     // 아직 보내지 않은 기여
    this.contribAt = 0;    // 마지막으로 보낸 시각
    this.shares = {};      // 목표 열쇠 → 내가 보낸 수 (표시용)
  }

  /**
   * 함께 수확에 보탤 행동 (onEvent 에서 부름): 수확·주문 납품만 세어 두었다가 3초에 한 번 묶어 보냄
   * 접속해 있고 목표를 받았을 때만 (오프라인 플레이는 세지 않음)
   */
  noteContrib(event, n = 1) {
    const w = CONTRIB_EVENTS[event];
    if (!w || !this.connected || !this.goal || this.goal.done) return;
    const v = Math.floor(Number(n) || 0) * w;
    if (v > 0) this.contribQ = Math.min(200, this.contribQ + v);
  }

  /** 이 목표에 내가 보낸 수 */
  myShare(key) { return this.shares[key] || 0; }

  /** 모아 둔 기여 보내기 (update 에서, 접속 중일 때만) */
  flushContrib(now = Date.now()) {
    if (this.contribQ <= 0 || now - this.contribAt < CONTRIB_EVERY || !this.goal || this.goal.done) return;
    const n = Math.min(CONTRIB_MAX, this.contribQ);
    if (!this.send({ t: 'contrib', n })) return;
    this.contribAt = now;
    this.contribQ -= n;
    this.shares = { [this.goal.key]: (this.shares[this.goal.key] || 0) + n };
  }

  /** 서버가 알려 준 목표 (모양 검사 후) */
  setGoal(m) {
    const ok = m && typeof m.key === 'string' && Number.isFinite(m.target) && Number.isFinite(m.progress);
    const prev = this.goal?.key;
    this.goal = ok ? { key: m.key, seq: +m.seq || 1, of: +m.of || 3, target: m.target, progress: Math.min(m.target, m.progress), done: !!m.done, share: +m.share || 0 } : null;
    if (prev && this.goal && prev !== this.goal.key) this.contribQ = 0; // 새 목표: 지난 목표 몫은 버림
    this.game.coopGoal?.set(this.goal);
  }

  connect(room = '') {
    this.listen();
    const proto = location.protocol === 'https:' ? 'wss' : 'ws';
    const base = import.meta.env?.VITE_WS_URL || `${proto}://${location.host}/ws`;
    const url = room ? `${base}?room=${encodeURIComponent(room)}` : base;
    this.wantRoom = room;
    this.detach(); // 옛 소켓은 버림: 늦게 오는 이벤트가 새 소켓 상태를 건드리지 않게
    let ws;
    try { ws = this.ws = new WebSocket(url); } catch { return; }
    this.welcomeAt = 0;
    ws.onopen = () => {
      if (ws !== this.ws) return;
      this.connected = true;
      this.last = ''; // 다시 들어가면 서 있어도 첫 위치는 꼭 보냄
      this.lookSent = this.game.look?.() || '';
      this.send({ t: 'join', name: this.game.playerName, l: this.lookSent, clientId: this.game.social?.giftClientId });
    };
    ws.onmessage = (e) => {
      if (ws !== this.ws) return;
      this.lastRecv = Date.now(); // 확인(probe)은 pong 으로만 끝냄: 복귀 때 늦게 오는 옛 메시지로는 살아 있다고 보지 않음
      try { this.handle(JSON.parse(e.data)); } catch {}
    };
    ws.onclose = () => { if (ws === this.ws) this.lost(); };
    ws.onerror = () => {};
  }

  /** 지금 소켓을 놓음: 이벤트를 떼고 닫음 (방 이동·다시 접속·응답 없음) */
  detach() {
    const ws = this.ws;
    this.ws = null;
    clearTimeout(this.reconnect); this.reconnect = 0;
    clearTimeout(this.probeTimer); this.probeTimer = 0;
    if (ws) { ws.onopen = ws.onmessage = ws.onclose = null; try { ws.close(); } catch {} }
    if (ws || this.connected || this.remote.size) { this.connected = false; this.clearRemote(); this.game.ui.setOnline(0, ''); } // 한 번도 못 붙었어도 오프라인 표시
    if (this.goal) { this.goal = null; this.contribQ = 0; this.game.coopGoal?.set(null); } // 오프라인: 함께 수확 줄 숨김
  }

  /** 끊김 → 다시 접속 예약. 잘 붙어 있다가 끊겼으면(앱 전환·망 바뀜) 바로, 숨김 중이면 화면으로 돌아올 때(wake) */
  lost() {
    const stable = this.welcomeAt > 0 && Date.now() - this.welcomeAt > 10000;
    this.detach();
    if (document.hidden) return; // 숨김 중에는 다시 접속하지 않음 (서버 요청 수 절약)
    this.retryIn(stable && !(this.blockedUntil > Date.now()) ? 300 + Math.random() * 700 : this.retryDelay());
  }

  retryIn(ms) {
    clearTimeout(this.reconnect);
    this.reconnect = setTimeout(() => { this.reconnect = 0; if (!document.hidden) this.connect(this.wantRoom); }, ms); // 숨김 중이면 돌아올 때(wake)
  }

  /** 화면 복귀·망 복구: 끊겨 있으면 기다리지 않고 바로 다시 접속, 붙어 있으면 살아 있는지 확인 */
  wake(online = false) {
    if (document.hidden) return;
    if (online) this.fails = 0;
    const rs = this.ws?.readyState;
    if (rs === 0) return; // 접속 중
    if (rs === 1) { if (this.connected && (online || Date.now() - this.hiddenAt > PROBE_AFTER)) this.probe(); return; }
    if (this.blockedUntil > Date.now()) { if (!this.reconnect) this.retryIn(this.retryDelay()); return; } // 오늘 사용량이 다 참 → 초기화 뒤에
    this.connect(this.wantRoom);
  }

  /** 반쯤 끊긴 소켓 찾기: ping 을 보내고 PROBE_WAIT 안에 pong 이 안 오면 끊긴 것으로 보고 다시 접속 (pong 을 아는 서버에, 붙어 있을 때만) */
  probe() {
    if (!this.pongOk || this.probeTimer || !this.connected || this.ws?.readyState !== 1) return;
    const ws = this.ws;
    this.send({ t: 'ping' });
    this.probeTimer = setTimeout(() => { this.probeTimer = 0; if (ws === this.ws) this.lost(); }, PROBE_WAIT);
  }

  /** 화면 복귀·망 복구 때 바로 다시 접속 (모바일: 앱 전환·지하철 뒤 최대 5분씩 기다리지 않게) */
  listen() {
    if (this.listening) return;
    this.listening = true;
    document.addEventListener('visibilitychange', () => { if (document.hidden) this.hiddenAt = Date.now(); else this.wake(); });
    window.addEventListener('online', () => this.wake(true));
    window.addEventListener('pageshow', (e) => { if (e.persisted) this.wake(); });
  }

  /** 다시 접속할 때까지 기다릴 시간: 실패할수록 길게(5초→5분), 오늘 무료 사용량이 다 찼으면 초기화(한국 오전 9시) 뒤로 — 서버 요청 수 절약 */
  retryDelay() {
    const now = Date.now();
    if (this.blockedUntil > now) return this.blockedUntil - now + Math.random() * 300000;
    this.fails = (this.fails || 0) + 1;
    return Math.min(300000, 5000 * 2 ** Math.min(6, this.fails - 1)) * (0.8 + Math.random() * 0.4);
  }

  /** 다른 플레이어에게 상호작용 보내기 (인사·하이파이브·선물·친구): 보냈으면 true */
  sendAct(to, k, extra = {}) {
    if (!this.connected || this.ws?.readyState !== 1) return false;
    return this.send({ t: 'act', to, k, ...extra });
  }

  /** 가까운 다른 플레이어 안내 (E: 상호작용 창) */
  prompt(pp) {
    let best = null, bd = 2.4;
    for (const [id, r] of this.remote) {
      const p = r.unico.group.position, d = Math.hypot(p.x - pp.x, p.z - pp.z);
      if (d < bd) { bd = d; best = [id, r]; }
    }
    if (!best) return null;
    const [id, r] = best;
    return { d: bd, label: `${this.game.social?.isFriend(r.name) ? '⭐' : '👤'} ${r.name} · 인사·하이파이브·선물`, key: 'player', onInteract: () => this.game.socialView.open(id) };
  }

  /** 이름표 (친구면 ⭐, 금색 · 칭호가 실려 오면 이름 뒤에 — decodeLook 이 정해진 칭호만 돌려줌) */
  labelOf(r) {
    const fr = this.game.social?.isFriend(r.name);
    r.unico.setName(nameTag(r, fr), '#ffffff', fr ? 'rgba(214,150,20,0.92)' : 'rgba(74,144,217,0.9)');
  }

  switchRoom(name) {
    if (name === this.room && this.connected) return;
    if (name === this.wantRoom && this.ws?.readyState === 0) return; // 이미 그 방으로 접속 중
    if (this.blockedUntil > Date.now()) { // 오늘 사용량이 다 참: 지금은 접속하지 않고, 다시 열리면 그 방으로
      this.wantRoom = name;
      if (!this.reconnect) this.retryIn(this.retryDelay());
      this.game.ui.toast(this.quotaReason === 'unavailable' ? `🌙 서버 사용량 확인을 기다리는 중이에요. 잠시 뒤 ${name}으로 다시 접속해요` : `🌙 오늘 멀티플레이 서버 사용량이 다 찼어요. 오전 9시에 다시 열리면 ${name}으로 들어가요`);
      return;
    }
    this.connect(name);
    this.game.ui.toast(`🏡 ${name}으로 이동 중…`);
  }

  send(o) {
    if (this.ws?.readyState !== 1) return false;
    try { this.ws.send(JSON.stringify(o)); return true; } catch { return false; }
  }
  /** 옷을 갈아입으면 다른 접속자에게 알림 (같은 옷은 다시 보내지 않음: 세트 입기처럼 한 번에 두 번 불려도 한 번만) */
  sendLook() {
    if (!this.connected) return; // 다시 접속하면 join 에 지금 옷이 실려 감
    const l = this.game.look();
    if (l === this.lookSent) return;
    this.lookSent = l;
    this.send({ t: 'look', l });
  }

  sendChat(text) {
    if (!this.connected) { this.game.ui.chatLine(this.game.playerName, text, true); this.game.player.unico.say(text); return true; }
    // 서버는 10초에 5번을 넘으면 말없이 버림 → 여기서 먼저 알리고 글은 남김
    const now = Date.now();
    this.chatTimes = (this.chatTimes || []).filter((t) => now - t < CHAT_WINDOW);
    if (this.chatTimes.length >= CHAT_MAX) { this.game.ui.toast('💬 조금 천천히 말해 주세요. 잠시 뒤 다시 보낼 수 있어요'); return false; }
    this.chatTimes.push(now);
    this.send({ t: 'chat', text });
    return true;
  }

  handle(m) {
    const g = this.game;
    switch (m.t) {
      case 'welcome':
        this.fails = 0; this.welcomeAt = Date.now();
        if (!this.pongOk) this.send({ t: 'ping' }); // 이 서버가 ping 에 답하는지 한 번 확인 (옛 서버면 probe 를 쓰지 않음)
        this.id = m.id; this.room = m.room; this.count = m.count; g.ui.setOnline(m.count, m.room); for (const p of m.players) this.upsert(p);
        if (this.wantRoom && m.room && m.room !== this.wantRoom) { // 고른 방이 꽉 차 다른 방으로: 알려 주고, 다시 접속해도 지금 방으로
          g.ui.toast(`🚪 ${this.wantRoom}은 자리가 없어서 ${m.room}으로 들어왔어요`);
          this.wantRoom = m.room;
        }
        if (m.goal) this.setGoal(m.goal); // Cloudflare 릴레이는 welcome 에, Node 서버는 바로 뒤 'goal' 로
        break;
      case 'joined': this.upsert(m.p); this.count = m.count; g.ui.setOnline(m.count, this.room); g.coopGoal?.room(m.count); g.ui.toast(g.social?.isFriend(m.p.name) ? `⭐ 친구 ${m.p.name} 님이 들어왔어요!` : `🦄 ${m.p.name} 님이 입장했어요`); break;
      case 'left': this.removeRemote(m.id); this.ghosts.delete(m.id); this.awake.delete(m.id); for (const [old, gh] of this.ghosts) if (gh.now === m.id) this.ghosts.delete(old); this.count = m.count; g.ui.setOnline(m.count, this.room); g.coopGoal?.room(m.count); break;
      case 'state': for (const p of m.players) this.upsert(p); break;
      case 'chat': { const r = this.remote.get(m.id); if (m.id === this.id) { g.ui.chatLine(g.playerName, m.text, true); g.player.unico.say(m.text); } else { g.ui.chatLine(m.name, m.text); r?.unico.say(m.text); } break; }
      case 'full': g.ui.toast('⚠️ 모든 방이 가득 찼어요. 혼자 플레이하다가 자리가 나면 다시 들어가요'); break;
      case 'quota': // 무료 서버의 오늘 사용량이 다 참 → 초기화 시각까지 다시 접속하지 않음
        this.quotaReason = m.reason;
        this.blockedUntil = Math.max(Date.now() + 60000, +m.until || 0);
        if (!this.quotaShown) { this.quotaShown = true; g.ui.toast(m.reason === 'unavailable' ? '🌙 서버 사용량을 확인할 수 없어 잠시 혼자 플레이해요. 잠시 뒤 다시 연결할게요' : '🌙 오늘 멀티플레이 서버 사용량이 다 찼어요. 오전 9시에 다시 열려요 (농장은 계속 혼자 플레이할 수 있어요)'); }
        break;
      case 'gift': g.socialView?.onGift(m); break;
      case 'gift_ack': g.socialView?.onGiftAck(m); break;
      case 'act': g.socialView?.onAct(m); break;
      case 'act_fail': g.socialView?.onActFail?.(m); break; // 선물을 전하지 못함 → 돌려받기
      case 'goal': this.setGoal(m); break; // 함께 수확 진행 (모르는 옛 클라이언트는 그냥 넘김)
      case 'goal_done': if (typeof m.key === 'string') { if (!this.goal || m.key === this.goal.key) this.contribQ = 0; g.coopGoal?.done({ key: m.key, target: +m.target || 0, mine: Math.max(0, Math.floor(+m.mine || 0)) }); } break;
      case 'pong': this.pongOk = true; clearTimeout(this.probeTimer); this.probeTimer = 0; break; // 살아 있음
    }
  }

  upsert(p) {
    if (p.id === this.id) return;
    const gh = this.ghosts.get(p.id);
    if (gh) { // 움직이면 끊긴 옛 접속이 아니라 같은 농장을 다른 기기에서 함께 연 것 → 그림
      if (p.x === undefined || (p.x === gh.x && p.z === gh.z)) return;
      this.ghosts.delete(p.id); this.awake.add(p.id);
    }
    // 망이 바뀌어 다시 붙으면 옛 접속이 잠시 남음: 내 옛 접속은 그리지 않고, 다른 사람은 나중 접속만 (선물·인사가 옛 접속으로 가지 않게)
    if (p.clientId && !this.awake.has(p.id)) {
      const older = p.clientId === this.game.social?.giftClientId ? p.id : [...this.remote].find(([id, o]) => id !== p.id && o.clientId === p.clientId && !this.awake.has(id))?.[0];
      if (older !== undefined) { const drop = older === p.id ? p.id : Math.min(older, p.id); const at = drop === p.id ? p : this.remote.get(drop).target; this.ghosts.set(drop, { now: older === p.id ? this.id : Math.max(older, p.id), x: at.x, z: at.z }); this.removeRemote(drop); if (drop === p.id) return; }
    }
    let r = this.remote.get(p.id);
    if (!r) {
      const u = new Unico(this.game.assets, { name: `👤 ${p.name}`, labelColor: '#ffffff', labelBg: 'rgba(74,144,217,0.9)', rig: 'biped', outfit: { scarf: ['red', 'green', 'blue'][p.id % 3] } });
      if (this.game.social?.isFriend(p.name)) setTimeout(() => this.labelOf(r), 0);
      this.game.world.scene.add(u.group);
      r = { unico: u, target: { x: p.x ?? 0, z: p.z ?? 9 }, name: p.name };
      u.group.position.set(r.target.x, 0, r.target.z);
      this.remote.set(p.id, r);
    }
    if (p.clientId) { r.clientId = p.clientId; r.giftV = p.giftV; }
    if (p.l && p.l !== r.l) { // 정해진 옷 이름·칭호만 (decodeLook)
      r.l = p.l;
      const look = decodeLook(p.l);
      r.unico.setOutfit(look);
      if ((look.ride || null) !== (r.ride?.id || null)) { r.ride?.dispose(); r.ride = look.ride ? new RemoteRide(this.game, r.unico, look.ride) : null; }
      const t = titleById(look.title)?.name ?? ''; // 받은 것은 칭호 id → 표시 이름 (모르는 id 는 비움)
      if (t !== (r.title || '')) { r.title = t; this.labelOf(r); }
    }
    if (p.x !== undefined) { r.target.x = p.x; r.target.z = p.z; }
    if (p.f !== undefined) r.unico.facing = p.f;
    if (p.a !== undefined) {
      // 'jump' 은 동작이 아니라 점프 신호: 받는 쪽에서 같은 점프를 그려 냄 (위치는 초당 5번이라 높이를 보내면 끊겨 보임)
      if (p.a === 'jump') { if (!(r.jumpY > 0) && !r.jumped) { r.jumpY = 1e-4; r.jumpV = JUMP_V; } r.jumped = true; if (r.unico.action) r.unico.clearAction(); }
      else { r.jumped = false; if (!p.a) r.unico.clearAction(); else if (p.a !== r.a || r.unico.action !== p.a) r.unico.playAction(p.a, 0); } // 같은 동작이 이어지면 처음부터 다시 하지 않음
      r.a = p.a;
    }
  }

  removeRemote(id) { const r = this.remote.get(id); if (r) { r.ride?.dispose(); this.game.world.scene.remove(r.unico.group); r.unico.dispose(); this.remote.delete(id); } }
  clearRemote() { this.ghosts.clear(); this.awake.clear(); for (const id of [...this.remote.keys()]) this.removeRemote(id); }

  update(dt) {
    const g = this.game;
    for (const r of this.remote.values()) {
      const p = r.unico.group.position;
      const dx = r.target.x - p.x, dz = r.target.z - p.z, d = Math.hypot(dx, dz);
      // 위치는 초당 SEND_HZ 번 오므로, 남은 거리를 다음 수신까지 일정한 속도로 걸어감
      // (지수 보간은 받을 때마다 빨라졌다 느려져 고무줄처럼 보임). 너무 멀면 순간이동
      if (d > 8) { p.x = r.target.x; p.z = r.target.z; r.spd = 0; }
      else if (d > 0.001) {
        const want = Math.min(r.ride ? 13 : 9, d * SEND_HZ * 1.1);
        r.spd = (r.spd || 0) + (want - (r.spd || 0)) * (1 - Math.exp(-dt * 10));
        const step = Math.min(d, Math.max(r.spd, 0.6) * dt);
        p.x += (dx / d) * step; p.z += (dz / d) * step;
      } else r.spd = 0;
      r.unico.moving = d > 0.08 && (r.spd || 0) > 0.4;
      r.unico.swimming = g.world.inSwimWater(r.unico.group.position.x, r.unico.group.position.z, 0.4);
      if (r.jumpY > 0) { const j = jumpStep(r.jumpY, r.jumpV, dt); r.jumpY = j.y; r.jumpV = j.v; if (j.landed) { r.unico._squash = 0.1; r.unico._landed = true; } }
      r.unico.jumpY = r.jumpY || 0;
      r.ride?.pose(dt, r.spd > 0.05 ? (dx * Math.sin(r.unico.yaw) + dz * Math.cos(r.unico.yaw) < 0 ? -r.spd : r.spd) : 0);
      r.unico.update(dt, g.followCam.camera, g.world.daylight);
    }
    if (!this.connected) return;
    g.socialView?.flushGift?.();
    this.flushContrib();
    this.acc += dt;
    if (this.acc < 1 / SEND_HZ) return;
    this.acc = 0;
    const pos = g.ride.driving ? g.ride.riderGroup.position : g.home?.inside ? g.home.outPos : g.player.position; // 집 안이면 다른 사람에게는 문 앞으로
    const u = g.player.unico;
    const facing = g.ride.driving ? wrapPi(g.ride.vehicle.heading) : u.facing; // 타는 중 유니코는 탈것 안에서 앞만 봄 → 가는 쪽
    const msg = { t: 'pos', x: +pos.x.toFixed(2), z: +pos.z.toFixed(2), f: +facing.toFixed(2), a: g.player.airborne ? 'jump' : u.action || '' }; // 공중이면 'jump' (받는 쪽이 점프를 그림)
    const key = JSON.stringify(msg);
    if (key !== this.last) { this.last = key; this.send(msg); }
  }
}
