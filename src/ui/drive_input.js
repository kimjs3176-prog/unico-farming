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
