// 나중에 받는 메서드: 껍데기에 건 이름 목록 = 나중 모듈이 주는 메서드 전부 (빠진 이름이 있으면 그 메서드를 부를 때 undefined)
import test from 'node:test';
import assert from 'node:assert/strict';

globalThis.localStorage ??= { getItem: () => null, setItem() {} };

test('다른 플레이어 상호작용: SOCIAL_NAMES = social_impl.js 의 메서드', async () => {
  const { SOCIAL_NAMES } = await import('../src/game/view/social_view.js');
  const { SocialMethods } = await import('../src/game/view/social_impl.js');
  assert.deepEqual([...SOCIAL_NAMES].sort(), Object.keys(SocialMethods).filter((k) => typeof SocialMethods[k] === 'function').sort());
});

test('양 몰이: HERD_NAMES = herding_game.js 의 메서드', async () => {
  const { HERD_NAMES } = await import('../src/game/view/herding.js');
  const { HerdingGame } = await import('../src/game/view/herding_game.js');
  assert.deepEqual([...HERD_NAMES].sort(), Object.keys(HerdingGame).sort());
});

test('컷신: 입구(game_story.js)의 컷신 메서드는 모두 story_scenes.js 에 진짜가 있고, 처음 가는 곳 안내(storyTick)는 첫 화면에', async () => {
  const { GameStory } = await import('../src/game/game_story.js');
  const { GameStoryScenes } = await import('../src/game/story_scenes.js');
  for (const n of ['introCutscene', 'koatCutscene', 'petEntrance']) { assert.equal(typeof GameStory[n], 'function', n); assert.equal(typeof GameStoryScenes[n], 'function', n); }
  assert.equal(typeof GameStory.storyTick, 'function');
  assert.equal(GameStoryScenes.storyTick, undefined, '매 프레임 안내는 나중 모듈에 두지 않음');
});
