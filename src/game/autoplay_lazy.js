// 오토플레이 코드는 처음 켤 때 받음 (사양 최적화: 첫 화면 내려받기 줄이기)
// 받기 전에는 가벼운 대리(꺼져 있음)가 game.autoplay 자리에 있고, 받으면 진짜 AutoPlay 로 바뀜
/** game.autoplay 자리에 둘 대리. toggle 은 받은 뒤 켜거나 끄는 약속을 돌려줌 */
export function lazyAutoPlay(game, load = () => import('./autoplay.js')) {
  let loading = null;
  const get = () => (loading ||= load().then(({ AutoPlay }) => {
    const real = new AutoPlay(game);
    if (game.autoplay === stub) game.autoplay = real;
    return real;
  }).catch((e) => { loading = null; throw e; }));
  const stub = {
    on: false, status: '', lazy: true,
    update() {},
    /** v=false(끄기)는 받기 전이면 할 일 없음 */
    toggle(v) {
      if (v === false) return Promise.resolve();
      return get().then((a) => a.toggle(v), (e) => {
        game.ui?.toast?.('⚠️ 자동 기능을 불러오지 못했어요. 인터넷 연결을 확인하고 다시 눌러 주세요');
        console.warn('오토플레이 불러오기 실패', e);
      });
    },
    /** 쉬는 동안 미리 받아 둠 (처음 켤 때 기다리지 않게) */
    prefetch() { get().catch(() => {}); },
  };
  return stub;
}
