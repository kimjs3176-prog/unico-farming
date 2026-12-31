// 구운 땅 음영(public/textures/ground_ao.png)을 써도 되는지 판단. 그림은 scripts/bake-ground-ao.mjs 가 만듦.
// 배치가 바뀌었는데 다시 굽지 않았으면 그림이 엉뚱한 자리에 그늘을 그리므로, 배치 열쇠가 다르면 쓰지 않음(둥근 얼룩으로 대신).

/** 움직이는 것: 굽는 음영에 넣지 않음 (제 그림자는 실시간으로 그려짐) */
export const AO_MOVERS = new Set(['tractor', 'drone', 'hen']);
/** 이보다 낮은 물체(풀·꽃)는 땅을 어둡게 하지 않음 (m). 둥근 얼룩과 같은 기준 */
export const AO_MIN_HEIGHT = 0.4;

const FNV_SEED = 0x811c9dc5, FNV_PRIME = 0x01000193;
const mix = (h, n) => Math.imul(h ^ (n & 0xff), FNV_PRIME) ^ 0;
const mixInt = (h, n) => mix(mix(mix(mix(h, n), n >>> 8), n >>> 16), n >>> 24);

/** 배치 열쇠의 시작값 */
export const aoKeyStart = () => FNV_SEED;

/** 물체 하나를 배치 열쇠에 더함: 이름·자리(5cm)·방향(0.01rad)·크기(1%) */
export function aoKeyAdd(key, name, x, z, rotY = 0, scale = 1) {
  let h = key;
  for (let i = 0; i < name.length; i++) h = mix(h, name.charCodeAt(i));
  for (const n of [Math.round(x * 20), Math.round(z * 20), Math.round(rotY * 100), Math.round(scale * 100)]) h = mixInt(h, n);
  return h;
}

/** 열쇠를 글자로 (파일 주소·기록용) */
export const aoKeyText = (key) => (key >>> 0).toString(16).padStart(8, '0');

/** 구운 그림을 쓸 수 있나: 그림이 받아졌고, 구울 때의 배치와 지금 배치가 같을 때만 */
export function groundAoUsable(meta, key, image) {
  return !!image && !!meta?.key && meta.key === aoKeyText(key) && meta.extent > 0;
}
