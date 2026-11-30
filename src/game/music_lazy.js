// 음악·장소 환경음 코드는 게임에 들어간 뒤 받음 (사양 최적화: 첫 화면 내려받기 줄이기)
// 받기 전에는 가벼운 대리(꺼져 있음)가 game.music 자리에 있고, 부른 일(attach·start·pause)은 기억했다가 받으면 진짜 Music 에 그대로 적용
/**
 * @param audio 효과음 장치 (audio.js, 입장 탭에서 만든 것)
 * @param load 시험용: [{ Music }, { Ambience }] 를 주는 함수
 */
export function lazyMusic(audio, load = () => Promise.all([import('./music.js'), import('./ambience.js')])) {
  let loading = null, real = null, want = false, paused = false, attachArgs = null;
  const get = () => (loading ||= load().then(([{ Music }, { Ambience }]) => {
    real = new Music(audio);
    if (attachArgs) {
      const [game, o] = attachArgs;
      // o.ambience: 환경음 설정({ layout }) → 여기서 만듦 (이미 만든 것을 주면 그대로)
      const amb = o.ambience && typeof o.ambience.update !== 'function' ? new Ambience(audio, o.ambience) : o.ambience;
      real.attach(game, { ...o, ambience: amb });
      if (game.music === stub) game.music = real;
    }
    if (want) { real.start(); if (paused) real.pause(); }
    return real;
  }).catch((e) => { loading = null; console.warn('음악 불러오기 실패', e); throw e; }));
  const stub = {
    on: false, lazy: true, ambience: null,
    attach(game, o = {}) { attachArgs = [game, o]; return stub; },
    /** 켜기: 받은 뒤 시작 (소리를 꺼 두었으면 부르지 않음 — boot·소리 단추가 정함) */
    start() { want = true; return get().catch(() => {}); },
    pause() { paused = true; real?.pause(); },
    resume() { paused = false; real?.resume(); },
    setScene() {},
    preview() { get().then((m) => m.preview?.(), () => {}); },
    /** 쉬는 동안 미리 받아 둠 */
    prefetch() { get().catch(() => {}); },
  };
  return stub;
}
