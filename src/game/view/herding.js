import { LAYOUT } from '../world.js';
import { lazyMethods } from '../lazy.js';

/**
 * 미니게임: 양 몰이 (밭 남쪽 들판)
 *  흩어진 양 6마리를 70초 안에 우리(서쪽 입구)로 몰아넣기. 양은 플레이어와 반려견을 피해 달아나고
 *  무리를 지어 움직임(가까운 양 쪽으로 살짝 모임). 우리에 들어간 양은 그대로 머묾.
 *  보상: 넣은 양 1마리당 양털 1 + 25🪙, 모두 넣으면 남은 시간 보너스.
 */
export class Herding {
  constructor(game) {
    this.game = game;
    this.active = false;
    this.best = +(safeGet('unico.herd.best') || 0);
    this.hud = document.createElement('div');
    this.hud.className = 'herd-hud hidden';
    document.getElementById('ui').append(this.hud);
  }

  /** 시작 표지판 근처 안내 */
  prompt(pp) {
    if (this.active) return null;
    const S = LAYOUT.herd.sign, d = Math.hypot(S.x - pp.x, S.z - pp.z);
    return d < 2.4 ? { d, label: `🐑 양 몰이 미니게임 (최고 ${this.best}마리)`, key: 'herd', onInteract: () => this.begin() } : null;
  }

  /** 매 프레임: 쉬는 동안은 시작 안내만, 하는 중이면 놀이 (놀이 코드는 시작할 때 받음) */
  update(dt, pp) {
    if (!this.active) return this.prompt(pp);
    return this._run(dt, pp);
  }
}

function safeGet(k) { try { return localStorage.getItem(k); } catch { return null; } }

/** 놀이 메서드는 시작할 때 받음 (herding_game.js) — 첫 화면 내려받기에서 뺌 */
export const HERD_NAMES = ['begin', 'start', '_run', 'finish', 'quit', 'cleanup'];
export const prefetchHerding = lazyMethods(Herding.prototype, () => import('./herding_game.js').then((m) => m.HerdingGame), HERD_NAMES,
  function () { this.game?.ui?.toast?.('⚠️ 미니게임을 불러오지 못했어요. 인터넷 연결을 확인하고 다시 눌러 주세요'); });
