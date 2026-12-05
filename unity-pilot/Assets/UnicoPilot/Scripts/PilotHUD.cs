using UnityEngine;

namespace UnicoPilot
{
    /// <summary>
    /// 간단한 화면 글자 (OnGUI): 코인·씨앗 고르기·지금 할 일·조명/후처리 상태·FPS·조작 안내.
    /// 비교 대상은 3D 그래픽이라 UI 는 일부러 단순하게 둠
    /// </summary>
    public class PilotHUD : MonoBehaviour
    {
        public FarmManager farm;
        public LightingDirector lighting;
        public bool showHelp = true;

        GUIStyle label, big, small, box;
        float fps, fpsT; int frames;

        void Update()
        {
            frames++; fpsT += Time.unscaledDeltaTime;
            if (fpsT >= 0.5f) { fps = frames / fpsT; frames = 0; fpsT = 0; }
            if (Input_H()) showHelp = !showHelp;
        }

        // H = 도움말 숨기기 (PilotInput 에 없는 키라 여기서만 처리)
        static bool Input_H()
        {
#if ENABLE_INPUT_SYSTEM
            var kb = UnityEngine.InputSystem.Keyboard.current;
            return kb != null && kb.hKey.wasPressedThisFrame;
#else
            return Input.GetKeyDown(KeyCode.H);
#endif
        }

        void Styles()
        {
            if (label != null) return;
            float s = Mathf.Max(1f, Screen.height / 900f);
            label = new GUIStyle(GUI.skin.label) { fontSize = Mathf.RoundToInt(17 * s), richText = true };
            label.normal.textColor = Color.white;
            big = new GUIStyle(label) { fontSize = Mathf.RoundToInt(22 * s), fontStyle = FontStyle.Bold, alignment = TextAnchor.MiddleCenter };
            small = new GUIStyle(label) { fontSize = Mathf.RoundToInt(14 * s) };
            var bg = new Texture2D(1, 1); bg.SetPixel(0, 0, new Color(0.08f, 0.1f, 0.12f, 0.62f)); bg.Apply();
            box = new GUIStyle { padding = new RectOffset(12, 12, 8, 8) };
            box.normal.background = bg;
        }

        void OnGUI()
        {
            Styles();
            float s = Mathf.Max(1f, Screen.height / 900f);

            // 왼쪽 위: 코인과 씨앗
            GUILayout.BeginArea(new Rect(16 * s, 16 * s, 300 * s, 260 * s));
            GUILayout.BeginVertical(box);
            if (farm)
            {
                GUILayout.Label($"<b>코인 {farm.coins}</b>", label);
                for (int i = 0; i < CropData.All.Length; i++)
                {
                    var c = CropData.All[i];
                    string line = $"{i + 1}. {c.name}  씨앗 {c.seedPrice} · 판매 {c.basePrice}×{c.yield}";
                    GUILayout.Label(i == farm.selected ? $"<color=#ffe27a><b>▶ {line}</b></color>" : $"   {line}", small);
                }
            }
            GUILayout.EndVertical();
            GUILayout.EndArea();

            // 오른쪽 위: 조명·후처리·FPS
            var st = $"조명 <b>{(lighting ? lighting.ModeName : "-")}</b>  ·  후처리 <b>{(lighting && lighting.postOn ? "켬" : "끔")}</b>  ·  {fps:0} FPS";
            var size = label.CalcSize(new GUIContent(st));
            GUI.Box(new Rect(Screen.width - size.x - 40 * s, 16 * s, size.x + 24 * s, size.y + 16 * s), GUIContent.none, box);
            GUI.Label(new Rect(Screen.width - size.x - 28 * s, 24 * s, size.x + 4, size.y), st, label);

            // 가운데 아래: 지금 할 일 / 알림
            string msg = farm ? (farm.Message ?? farm.Hint()) : null;
            if (!string.IsNullOrEmpty(msg))
            {
                var r = new Rect(Screen.width / 2f - 260 * s, Screen.height - 120 * s, 520 * s, 46 * s);
                GUI.Box(r, GUIContent.none, box);
                GUI.Label(r, msg, big);
            }

            // 왼쪽 아래: 조작 안내
            if (showHelp)
            {
                GUILayout.BeginArea(new Rect(16 * s, Screen.height - 200 * s, 420 * s, 190 * s));
                GUILayout.BeginVertical(box);
                GUILayout.Label("WASD 걷기 · Shift 달리기 · 오른쪽 마우스/Z·C 카메라 · 휠 확대", small);
                GUILayout.Label("E/Space 심기·물·수확 · 1~5 씨앗 · F 만세", small);
                GUILayout.Label("<b>T</b> 한낮↔해질녘 · <b>P</b> 후처리 켜기/끄기 · H 도움말", small);
                GUILayout.EndVertical();
                GUILayout.EndArea();
            }
        }
    }
}
