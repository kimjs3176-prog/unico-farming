// 창 내용을 다시 그린 뒤에도 키보드 초점을 같은 자리에 (사고판 뒤 처음부터 Tab 하지 않게)
const SEL = 'button, input, select, summary, [tabindex="0"]';

/** 다시 그린 뒤 초점을 줄 단추 번호: 같은 줄(data-k)의 같은 글 → 그 줄의 다른 단추 → 가까운 누를 수 있는 것 (없으면 -1) */
export function refocusIndex(list, was) {
  if (!list.length) return -1;
  const ok = (x) => !x.disabled;
  let i = list.findIndex((x) => ok(x) && x.row && x.row === was.row && x.text === was.text);
  if (i < 0) i = list.findIndex((x) => ok(x) && x.row && x.row === was.row);
  if (i >= 0) return i;
  const at = Math.min(was.index, list.length - 1);
  for (let d = 0; d < list.length; d++) for (const j of [at + d, at - d]) if (list[j] && ok(list[j])) return j;
  return -1;
}

const info = (e) => ({ disabled: !!e.disabled, row: e.closest('[data-k]')?.dataset.k || '', text: e.textContent });

/** root 안을 다시 그리는 draw 를 부르고, 그 안에 있던 초점을 되돌림 */
export function keepFocus(root, draw) {
  const a = document.activeElement;
  const had = a && a !== root && root.contains(a);
  const was = had ? { ...info(a), index: [...root.querySelectorAll(SEL)].indexOf(a) } : null;
  draw();
  if (!had || (root.contains(document.activeElement) && document.activeElement !== root)) return;
  const els = [...root.querySelectorAll(SEL)], i = refocusIndex(els.map(info), was);
  if (i < 0) return;
  // 하던 줄이 없어졌거나 누를 것이 없으면 단추가 아니라 줄에 멈춤: Enter 를 이어 눌러 옆 물건까지 팔지 않게 (Tab 하면 그 줄의 단추부터)
  const row = was.row && info(els[i]).row !== was.row ? [...root.querySelectorAll('[data-k]')].find((e) => e.dataset.k === was.row) || els[i].closest('[data-k]') : null;
  if (row) row.tabIndex = -1;
  (row || els[i]).focus({ preventScroll: true });
}
