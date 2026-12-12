// 버튼별 손가락을 따로 기억: 동시에 조향·전진하거나 반대 버튼을 놓아도 남은 입력을 유지.
export class DriveButtons {
  constructor(vector) {
    this.vector = vector;
    this.held = new Map();
  }
  press(pointerId, axis, value) {
    this.held.set(pointerId, { axis, value });
    this.sync();
  }
  release(pointerId) {
    this.held.delete(pointerId);
    this.sync();
  }
  has(axis, value) {
    for (const h of this.held.values()) if (h.axis === axis && h.value === value) return true;
    return false;
  }
  sync() {
    for (const a of ['x', 'y']) this.vector[a] = Number(this.has(a, 1)) - Number(this.has(a, -1));
  }
  clear() {
    this.held.clear();
    this.sync();
  }
}

const PAD_KEYS = new Set([' ', 'Enter']);
/**
 * 조작 패드의 한 번 누르는 버튼(쟁기·종·내리기): 포커스된 채 Space/Enter 를 누르면 버튼 클릭만 일어나게
 * 눌린 키를 창(window) 단축키로 보내지 않음 — 안 그러면 Space 단축키(쟁기 전환·따르릉)와 버튼 클릭이 둘 다 일어나
 * 쟁기가 내려갔다 바로 올라가고 종이 두 번 울림 (12-12). 키를 뗄 때는 막지 않음 (게임이 눌린 키를 계속 누른 것으로 알지 않게)
 */
export function guardPadKeys(button) {
  button.addEventListener('keydown', (e) => { if (PAD_KEYS.has(e.key)) e.stopPropagation(); });
  return button;
}

/**
 * 누르고 있는 패드 버튼(◀ ▶ ▲ ▼)을 키보드로: 포커스된 채 Space/Enter 를 누르는 동안 그 방향 입력 (held = DriveButtons)
 * 누를 때는 창 단축키로 보내지 않고(Space 종·쟁기), 뗄 때는 창에도 알림 — 다른 곳에서 누른 Space 를 여기서 떼도
 * 게임이 계속 눌린 것으로 알지 않게 (12-12)
 */
export function holdPadKeys(button, held, axis, value, paint = () => {}) {
  const ids = { Enter: Symbol('Enter'), ' ': Symbol('Space') };
  button.addEventListener('keydown', (e) => {
    const id = ids[e.key];
    if (!id) return;
    e.preventDefault?.();
    e.stopPropagation();
    if (!e.repeat) held.press(id, axis, value);
    paint();
  });
  button.addEventListener('keyup', (e) => {
    const id = ids[e.key];
    if (!id) return;
    e.preventDefault?.();
    held.release(id);
    paint();
  });
  button.addEventListener('blur', () => { for (const id of Object.values(ids)) held.release(id); paint(); });
  return button;
}
