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
