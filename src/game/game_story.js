// Game 믹스인: 처음 가는 곳 안내(매 프레임) + 컷신 입구 — 컷신 내용(인트로·KOAT 첫 방문·반려견 등장)은 처음 부를 때 받음 (story_scenes.js)
// main.js 에서 Object.assign(Game.prototype, …) 으로 붙임 (축약 메서드라 this 는 Game)
import { LAYOUT } from './world.js';
import { sendLetter } from '../ui/letters.js';

/** 목장 문에서 이만큼 가까이 오면 목장 팁 */
export const RANCH_TIP_R = 6;
/** 체험관 문에서 이만큼 가까이 오면 KOAT 컷신 */
export const KOAT_GATE_R = 4;

/** 인트로를 못 받았을 때 다시 받는 횟수와 간격 */
const INTRO_RETRIES = 2, INTRO_RETRY_MS = 1500;

let scenesP = null;
/** 컷신 내용 받기 (실패하면 다음에 다시) */
export const loadScenes = () => (scenesP ||= import('./story_scenes.js').then((m) => m.GameStoryScenes).catch((e) => { scenesP = null; throw e; }));
const failed = (g, e) => { g.ui?.toast?.('⚠️ 장면을 불러오지 못했어요. 인터넷 연결을 확인해 주세요'); console.warn('컷신 불러오기 실패', e); };

export const GameStory = {
  /** 처음 접속 인트로 (받은 뒤 재생, 약속) */
  introCutscene() {
    const get = (left) => loadScenes().catch((e) => { if (left <= 0) throw e; return new Promise((r) => setTimeout(r, INTRO_RETRY_MS)).then(() => get(left - 1)); });
    return get(INTRO_RETRIES).then((S) => S.introCutscene.call(this), (e) => {
      // 끝내 못 받으면 인트로 없이 시작 (기다리는 상태로 두면 농장이 계속 저장되지 않음)
      Object.assign(this.flags, { intro: true, petIntro: true, marketTip: false, ranchTip: false }); this._introPending = false;
      sendLetter(this, 'star0');
      failed(this, e);
      this.save?.();
    });
  },

  /** KOAT 체험관 첫 방문 — 받는 동안 매 프레임 또 부르지 않게 먼저 표시 */
  koatCutscene() {
    this._koatCine = true;
    return loadScenes().then((S) => S.koatCutscene.call(this), (e) => { this._koatCine = false; failed(this, e); });
  },

  /** 인트로의 반려견 등장 (인트로 안에서 부름 — 그때는 이미 받아 둠) */
  petEntrance() { return loadScenes().then((S) => S.petEntrance.call(this), () => {}); },

  /** 처음 가는 곳 한 줄 안내 (카메라는 잡지 않음): 목장 문 가까이 → 팁, 체험관 문으로 걸어 들어오면 KOAT 컷신 */
  storyTick(pp) {
    const f = this.flags;
    if (!f.intro || this.cinema.locked || this.dialogue.active || this.ui.panel) return;
    const R = LAYOUT.ranch.gate;
    if (!f.ranchTip && !this.ride?.driving && Math.hypot(pp.x - R.x, pp.z - R.z) < RANCH_TIP_R) {
      f.ranchTip = true;
      const t = '🐄 여기는 목장이에요! 사료를 주면 우유와 달걀이 생기고, 사료는 장터에서 살 수 있어요';
      if (this.ui.tip) this.ui.tip('ranch', t); else this.ui.toast(t);
    }
    const K = LAYOUT.koat.gate;
    if (!f.koatIntro && !this._koatCine && !this.ride?.driving && Math.hypot(pp.x - K.x, pp.z - K.z) < KOAT_GATE_R) this.koatCutscene();
  },
};
