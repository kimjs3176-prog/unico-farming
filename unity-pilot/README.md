# UNICO Farm — Unity 시범판 (그래픽 비교용)

웹판(three.js)을 Unity 로 옮기면 그래픽이 얼마나 좋아지는지 **직접 비교해 보려고** 만든 작은 장면입니다.
게임 전체를 옮긴 것이 아니라, 비교에 필요한 것만 넣었습니다.

- 웹판과 **같은 모델**: 유니코 1명과 주민 6명(여우·너구리·강아지·곰·고양이·토끼)이 웹판처럼 뼈대와 정점 색을 갖고 있고, 밭·작물 3단계·울타리·나무·건물·장터·가로등도 들어 있습니다.
- 밭 6×3 칸 (칸 크기 2.4, 웹판과 같음). 씨앗 심기 → 물 주기 → 수확 → 코인. 작물 값은 웹판과 같고 자라는 시간만 ¼로 줄였습니다.
- Unity 그래픽: 부드러운 그림자(4단계), 하늘·안개, 3색 주변광, URP 후처리(ACES 톤매핑·블룸·색보정·비네트·심도), SMAA·MSAA 4×, SSAO(템플릿 기본).
- **T** 키로 한낮과 해질녘(가로등 켜짐)을 바꾸고, **P** 키로 후처리를 켜고 끄며 차이를 볼 수 있습니다.

> ⚠️ 이 시범판은 Unity 가 없는 곳에서 만들었습니다. C# 은 Unity 참조 DLL로 컴파일 검사를 통과했지만(새 입력 시스템·예전 입력 둘 다), **Unity 에디터에서 실제로 돌려 보지는 못했습니다.** 처음 열 때 생기는 오류는 아래 「문제가 생기면」을 봐 주세요.

## 여는 법 (10분쯤)

1. **Unity Hub**에서 **Unity 6 LTS**(6000.0 이상)를 설치합니다.
2. **New project**에서 **Universal 3D** 템플릿을 골라 새 프로젝트를 만듭니다 (예: `UnicoPilotProject`).
3. **Window → Package Manager → `+` → Add package by name…** 에 `com.unity.cloud.gltfast` 를 넣고 설치합니다. GLB 모델을 읽는 Unity 공식 패키지입니다.
4. 이 저장소의 `unity-pilot/Assets/UnicoPilot` 폴더를 통째로 새 프로젝트의 `Assets/` 안에 복사합니다. 가져오는 데 1~2분 걸립니다.
5. 위쪽 메뉴 **UNICO → 시범 장면 만들기** 를 누릅니다. `Assets/UnicoPilot/PilotScene.unity` 가 만들어지고 열립니다.
6. ▶ **재생**을 누릅니다. Game 창 크기는 1920×1080 이나 Full HD 를 권합니다.

## 조작

| 키 | 하는 일 |
|---|---|
| WASD / 방향키 | 걷기 (카메라 기준) |
| Shift | 달리기 |
| 오른쪽 마우스 끌기, Z / C | 카메라 돌리기 |
| 마우스 휠 | 가까이 / 멀리 |
| E 또는 Space | 가까운 밭: 심기 → 물 주기 → 수확 |
| 1 ~ 5 | 씨앗 (당근·양배추·토마토·딸기·옥수수) |
| F | 만세 |
| **T** | 한낮 ↔ 해질녘 |
| **P** | 후처리 켜기 / 끄기 |
| H | 도움말 숨기기 |

## 비교할 때 볼 것 (체크리스트)

웹판(`npm run dev` → 브라우저)과 Unity 를 같은 화면 크기로 나란히 띄우고, 같은 자리(밭 앞, 장터 앞)에서 스크린샷을 찍어 봅니다.

| 볼 것 | 웹판 | Unity | 메모 |
|---|---|---|---|
| 그림자 (캐릭터 발밑이 땅에 붙어 보이는지, 가장자리 부드러움) | | | |
| 구석 어둠(SSAO) — 밭 고랑·건물 아래 | | | |
| 하늘·안개·먼 산 깊이감 | | | |
| 해질녘 빛 색, 가로등 번짐(블룸) | | | |
| 캐릭터 털·피부 색감 (정점 색이 탁하거나 너무 밝은지) | | | |
| 계단 현상(안티에일리어싱) — 울타리·나뭇잎 | | | |
| 걷기 손맛 (웹판은 다듬은 걸음, 시범판은 단순한 흔들기) | | | 공정 비교 아님 |
| 프레임 (오른쪽 위 FPS) — PC·노트북 | | | |
| 폰에서 (Unity 는 앱 설치 / WebGL 빌드 필요) | | | 아래 참고 |

**결정에 같이 볼 것**
- **배포 방식**: 지금 웹판은 링크 하나로 폰·PC에서 바로 열립니다. Unity 는 **앱 설치**(스토어 심사)나 **WebGL 빌드**가 필요합니다. WebGL 은 첫 내려받기가 보통 수십 MB이고, 폰 브라우저에서는 무겁고 아이폰 지원이 제한적입니다.
- **옮기는 일의 양**: 웹판은 게임 코드가 아주 많습니다(시장·대화·축제·멀티플레이·미니게임 등, 시험 1000개 이상). 엔진을 바꾸면 이 코드를 C# 으로 다시 써야 합니다.
- **중간 길**: 비교해 보고 차이가 그림자·후처리·조명 쪽이라면, 웹판(three.js)에 같은 효과를 더하는 편이 훨씬 적은 일로 끝날 수 있습니다.

## 들어 있는 것

```
Assets/UnicoPilot/
  Models/Characters/   hero(유니코)·fox·raccoon·puppy·bear·cat·rabbit .glb  — 뼈 11개(body·head·legL/R·armL/R·tail…)
  Models/Environment/  밭·작물·울타리·나무·건물(q_farm)·자연(q_nature)·장터·가로등 등 .glb
  Scripts/             PilotInput(입력), PlayerController, FollowCamera, ProceduralRig(코드로 움직이는 뼈),
                       VillagerIdle, FarmPlot, FarmManager, CropData, LightingDirector, PilotHUD
  Editor/              PilotSceneBuilder — 메뉴 「UNICO / 시범 장면 만들기」
```

모델을 다시 뽑으려면 저장소 루트에서 아래 두 명령을 실행합니다. 웹판 캐릭터를 고친 뒤에 다시 뽑으면 됩니다.

```bash
npx vite --port 5174 &
```

```bash
node scripts/export-unity-pilot.cjs
```

## 문제가 생기면

- **메뉴에 UNICO 가 없음** → Console 창에 빨간 컴파일 오류가 있는지 봅니다. 오류 줄을 그대로 알려 주시면 고치겠습니다.
- **「hero.glb 를 GameObject 로 읽지 못했어요」** → glTFast 패키지가 설치되지 않았습니다 (여는 법 3번).
- **모델이 분홍색** → 프로젝트가 URP 가 아닙니다. **Universal 3D** 템플릿으로 다시 만들어 주세요.
- **키가 안 먹음** → *Edit → Project Settings → Player → Active Input Handling* 이 `Input System Package` 나 `Both` 인지 봅니다. 시범판은 둘 다 지원합니다.
- **한글이 네모로 나옴** → 화면 글자(OnGUI)는 운영체제 글꼴을 빌려 씁니다. Windows·macOS 에서는 보통 괜찮습니다. 네모가 나오면 알려 주세요.
- **캐릭터가 옆이나 뒤를 봄** → `ProceduralRig` 와 `PlayerController` 는 모델 앞쪽이 +Z 라고 가정합니다. 돌아가 있으면 `Unico` 의 자식 하나를 Y축으로 180° 돌려 주세요.
- **울타리가 띄엄띄엄 / 겹침** → 모델 길이를 경계 상자로 재서 늘어놓습니다. `PilotSceneBuilder.FenceLine` 에서 조절합니다.
