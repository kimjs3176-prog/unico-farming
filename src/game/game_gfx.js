// Game 믹스인: 그래픽 품질·절전 단계·UI 배율·화면 크기·셰이더 미리 준비
// main.js 에서 Object.assign(Game.prototype, …) 으로 붙임 (축약 메서드라 this 는 Game)
import { cullShadowCasters } from './shadow_cull.js';
import * as THREE from 'three';
import { DEFERRED_MODELS } from './assets.js';
import { fovFor } from './camera.js';
import { Unico } from './unico.js';
import { PostFX } from './postfx.js';
import { saveSettings, resolveQuality, uiScaleOf, LEVELS, autoNow, noteAutoDrop, sessionDrop } from './quality.js';
import { shadowRadiusFor } from './shadow_soft.js';

const HOME_WARM_RETRY = 2000; // 바쁠 때 다시 볼 때까지(ms)

export const GameGfx = {
  /** 환경설정에서 그래픽 설정을 바꿨을 때 (저장 + 즉시 적용) */
  setGraphics(settings) {
    this.saver = 0; // 설정을 바꾸면 절전 단계 풀림
    this.gfx = settings;
    saveSettings(settings); // 이번 접속에서만 낮춘 단계(sessionLevel)는 저장하지 않음
    const q = resolveQuality(settings);
    this.applyQuality(q, { rebuildPost: this.needRebuild(q) });
  },

  /** 화면 효과를 다시 만들어야 하는가 (env: 환경맵(IBL) 켜고 끄기) */
  needRebuild(q) {
    const prev = this.quality;
    return prev.post !== q.post || prev.ao !== q.ao || prev.tiltShift !== q.tiltShift || prev.env !== q.env;
  },

  /**
   * 자동 품질이 끊김을 보고 한 단계 내림: 이번 접속에만 (sessionLevel). 다른 접속에서도 같이 내려야 했으면 시작 단계로 저장(14일)
   * 이미 가장 낮으면 저장하지 않는 절전 단계. 내린 단계(없으면 null)
   */
  autoStepDown() {
    const i = LEVELS.indexOf(autoNow(this.gfx));
    if (i <= 0) { this.lighten(); return null; }
    const level = LEVELS[i - 1];
    const { settings } = noteAutoDrop(this.gfx, level, Date.now(), (this._dropSess ||= {}));
    const next = sessionDrop(settings, level); // 세부 항목도 내린 단계 값으로 (환경설정 표시·항목 하나 바꾸기)
    this.saver = 0;
    this.gfx = next;
    saveSettings(next); // 내린 기록(autoDrop)과, 두 번째 접속이면 시작 단계(autoLevel)
    const q = resolveQuality(next);
    this.applyQuality(q, { rebuildPost: this.needRebuild(q) });
    return level;
  },

  applyQuality(q, { rebuildPost = false } = {}) {
    this.quality = q;
    this.world.quality = q;
    Unico.setQuality(q.level); // 낮음이면 NPC·다른 접속자는 저해상도 몸·실제 그림자 끔
    this.renderer.setPixelRatio(q.pixelRatio);
    // 그림자: 끄기/켜기, 해상도 바꾸면 그림자 맵 다시 만들기
    const sun = this.world.sun;
    sun.castShadow = q.shadows !== 'off';
    sun.shadow.radius = shadowRadiusFor(q.level); // 낮음 = 1탭(계단 없는 경계, 비용은 예전과 같음), 보통·높음 = 5탭 반그림자
    if (sun.shadow.mapSize.x !== q.shadowMap) {
      sun.shadow.mapSize.set(q.shadowMap, q.shadowMap);
      sun.shadow.map?.dispose();
      sun.shadow.map = null;
    }
    // 그림자 맵은 loop 에서 한 프레임에 한 번만 갱신 (자동 갱신이면 GTAO·반사 연못의 추가 render 마다 똑같이 다시 그림)
    this.renderer.shadowMap.autoUpdate = false;
    // 그림자 그리는 물체 줄이기: 납작한 것은 늘, 낮음은 작은 것도 (새로 놓인 꾸미기·건물도 잡게 8초마다 다시)
    const low = q.level === 'low';
    cullShadowCasters(this.world.scene, low);
    clearInterval(this._cullIv);
    this._cullIv = setInterval(() => { if (cullShadowCasters(this.world.scene, this.quality?.level === 'low')) this.renderer.shadowMap.needsUpdate = true; }, 8000);
    this.renderer.shadowMap.needsUpdate = true;
    this.world.scenery?.setDensity(q.grass);
    this.fx?.setQuality(q); // 입자 상한
    if (rebuildPost) {
      this.world.scenery?._water(); // 반사 연못은 높음(주변광 차폐가 켜진 품질)에서만
      this.postfx.dispose();
      this.postfx = new PostFX(this.renderer, this.world.scene, this.camera, q);
    }
    this.postfx.enabled = q.post;
    this.resize();
    this.ui?.updateFps?.();
    this.applyUiScale();
  },

  /** 자동 품질이 이미 가장 낮은데도 끊길 때: 저장하지 않는 절전 단계 (새로 고치거나 설정을 바꾸면 원래대로) */
  /** 조절기가 가벼운 기준(평균 32fps)으로 볼 때: 자동이 이미 가장 낮고 절전 단계가 남았을 때 */
  lightGovern() {
    return this.gfx?.preset === 'auto' && autoNow(this.gfx) === LEVELS[0] && (this.saver || 0) < 2;
  },

  lighten() {
    if ((this.saver || 0) >= 2) return;
    this.saver = (this.saver || 0) + 1;
    this.applyQuality(this.withSaver(resolveQuality(this.gfx)));
    if (this.saver === 1) this.ui.toast('⚙️ 화면이 끊겨서 풀과 그림자 갱신을 줄여 더 가볍게 했어요');
  },

  /** 절전 단계: 1) 풀 절반 + 그림자 갱신 덜 자주 2) 해상도 80% (셰이더를 다시 만들지 않는 항목만) */
  withSaver(q) {
    const s = this.saver || 0;
    if (!s) return q;
    return {
      ...q,
      grass: q.grass * 0.5,
      shadowEvery: q.shadowEvery > 0 ? Math.max(q.shadowEvery, 6) : q.shadowEvery,
      pixelRatio: s >= 2 ? Math.max(0.5, q.pixelRatio * 0.8) : q.pixelRatio,
    };
  },

  /** 글자·버튼 크기: 화면 UI 요소마다 배율 (환경설정) */
  applyUiScale() {
    const v = uiScaleOf(this.gfx);
    document.getElementById('ui')?.style.setProperty('--ui-zoom', String(v));
    document.body.classList.toggle('ui-big', v > 1);
    this.ui?.syncHudBottom?.();
  },

  resize() {
    const w = innerWidth, h = innerHeight;
    // 낮음 단계는 화면 넓이로 해상도를 정함 → 창 크기가 바뀌면 다시 맞춤 (가로·세로 돌리기는 넓이가 같아 그대로)
    const pr = this.gfx && this.withSaver(resolveQuality(this.gfx)).pixelRatio;
    if (pr && Math.abs(pr - this.renderer.getPixelRatio()) > 0.01) { this.renderer.setPixelRatio(pr); this.quality.pixelRatio = pr; }
    this.renderer.setSize(w, h, false);
    this.camera.aspect = w / h;
    this.camera.fov = fovFor(w / h); // 세로 폰: 주변이 보이도록 시야를 넓힘
    this.camera.updateProjectionMatrix();
    this.postfx?.setSize(w, h);
  },

  /** 로딩 화면 뒤에서 인트로 전경 시점으로 한 번 그려 둠: 처음 화면에 들어오는 물체·그림자를 미리 준비해 인트로 첫 몇 초의 끊김을 줄임 */
  warmUp() {
    if (this.flags.intro) return; // 인트로를 이미 본 저장이면 생략
    const cam = this.camera, p = cam.position.clone(), q = cam.quaternion.clone();
    try {
      for (const [pos, look] of [[[10, 22, 30], [0, 0, 0]], [[16, 16, 26], [0, 0, 0]]]) {
        cam.position.set(...pos); cam.lookAt(...look); cam.updateMatrixWorld();
        this.renderer.shadowMap.needsUpdate = true;
        this.postfx.render();
      }
    } catch { /* 첫 프레임에 준비 */ }
    cam.position.copy(p); cam.quaternion.copy(q); cam.updateMatrixWorld();
  },

  /** 화면에 아직 안 나온 그림(간판·이름표 등)을 쉬는 동안 하나씩 그래픽 메모리에 올려 둠 → 처음 둘러볼 때 한꺼번에 올리느라 끊기지 않게 */
  uploadTextures() {
    const r = this.renderer, list = new Set();
    if (!r?.initTexture) return;
    this.world.scene.traverseVisible((o) => {
      for (const m of o.material ? [].concat(o.material) : []) { const t = m.map; if (t?.isTexture && t.version > 0 && t.image && !t.isRenderTargetTexture) list.add(t); }
    });
    const todo = [...list], later = globalThis.requestIdleCallback ? (f) => requestIdleCallback(f, { timeout: 300 }) : (f) => setTimeout(f, 60);
    const next = () => {
      const t = todo.pop();
      if (!t) return;
      if (t.image) try { r.initTexture(t); } catch { return; } // 이미 올라간 그림은 바로 끝남
      later(next);
    };
    later(next);
  },

  /** 집 안 셰이더: 처음 문을 열 때 말고, 조용할 때(창·대화·컷신이 없고 동물까지 다 받은 뒤) 미리 준비 */
  warmHome() {
    const busy = this.cinema?.locked || this.dialogue?.active || this.ui?.panel || !this._warmedDeferred || document.hidden;
    if (busy) return void setTimeout(() => this.warmHome(), HOME_WARM_RETRY);
    this.home?._warmRoom?.();
  },

  /**
   * 뒤에서 받은 동물(말·당나귀·알파카·늑대·여우)의 셰이더를 미리 준비 → 처음 화면에 나올 때 끊기지 않게 (가능하면 병렬).
   * 도착한 것 중 아직 안 한 것만 (여러 번 불러도 모델마다 한 번). 준비가 끝나면 풀리는 약속, 할 것이 없으면 null
   */
  warmDeferred() {
    const r = this.renderer, A = this.assets;
    if (this._warmedDeferred) return null;
    if (!r?.compileAsync) { this._warmedDeferred = true; return null; }
    const done = (this._warmedNames ||= new Set());
    const batch = new THREE.Object3D();
    for (const n of DEFERRED_MODELS.flat()) {
      if (done.has(n) || !A.has(n)) continue;
      done.add(n);
      batch.add(A.anims.get(n)?.length ? A.cloneAnimated(n).root : A.clone(n)); // 실제로 놓을 때와 같은 복제 (재질 공유)
    }
    if (A.deferredDone || done.size === DEFERRED_MODELS.flat().length) this._warmedDeferred = true; // 더 올 것이 없음
    if (!batch.children.length) return null;
    const prevRT = r.getRenderTarget?.() ?? null;
    try {
      // 화면 효과가 켜져 있으면 그 버퍼에 그리므로(톤매핑·색 공간이 다름) 그 대상으로 준비, 불빛·안개는 실제 장면 것
      r.setRenderTarget?.(this.postfx?.enabled ? this.postfx.composer.readBuffer : null);
      return r.compileAsync(batch, this.camera, this.world.scene).catch(() => {});
    } catch { return null; /* 처음 나올 때 준비 */ } finally { r.setRenderTarget?.(prevRT); }
  },
};
