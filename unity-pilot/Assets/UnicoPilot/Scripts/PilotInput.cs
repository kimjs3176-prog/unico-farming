using UnityEngine;
#if ENABLE_INPUT_SYSTEM
using UnityEngine.InputSystem;
#endif

namespace UnicoPilot
{
    /// <summary>
    /// 입력 한곳에서: 새 입력 시스템(Input System 패키지, Unity 6 템플릿 기본)과 예전 Input Manager 둘 다에서 동작
    /// (프로젝트 설정 Active Input Handling 이 무엇이든 컴파일·실행되게)
    /// </summary>
    public static class PilotInput
    {
#if ENABLE_INPUT_SYSTEM
        static bool K(Key k) { var kb = Keyboard.current; return kb != null && kb[k].isPressed; }
        static bool KD(Key k) { var kb = Keyboard.current; return kb != null && kb[k].wasPressedThisFrame; }
        public static Vector2 Move()
        {
            float x = (K(Key.D) || K(Key.RightArrow) ? 1 : 0) - (K(Key.A) || K(Key.LeftArrow) ? 1 : 0);
            float y = (K(Key.W) || K(Key.UpArrow) ? 1 : 0) - (K(Key.S) || K(Key.DownArrow) ? 1 : 0);
            return new Vector2(x, y);
        }
        public static bool Run => K(Key.LeftShift);
        public static bool Interact => KD(Key.E) || KD(Key.Space);
        public static bool TogglePost => KD(Key.P);
        public static bool ToggleLight => KD(Key.T);
        public static bool Cheer => KD(Key.F);
        public static bool RotLeft => K(Key.Z);
        public static bool RotRight => K(Key.C);
        public static int Digit()
        {
            if (KD(Key.Digit1)) return 1; if (KD(Key.Digit2)) return 2; if (KD(Key.Digit3)) return 3;
            if (KD(Key.Digit4)) return 4; if (KD(Key.Digit5)) return 5; return 0;
        }
        public static bool OrbitHeld => Mouse.current != null && Mouse.current.rightButton.isPressed;
        public static Vector2 MouseDelta => Mouse.current != null ? Mouse.current.delta.ReadValue() * 0.1f : Vector2.zero;
        public static float Scroll => Mouse.current != null ? Mouse.current.scroll.ReadValue().y / 120f : 0f;
#else
        public static Vector2 Move() => new Vector2(Input.GetAxisRaw("Horizontal"), Input.GetAxisRaw("Vertical"));
        public static bool Run => Input.GetKey(KeyCode.LeftShift);
        public static bool Interact => Input.GetKeyDown(KeyCode.E) || Input.GetKeyDown(KeyCode.Space);
        public static bool TogglePost => Input.GetKeyDown(KeyCode.P);
        public static bool ToggleLight => Input.GetKeyDown(KeyCode.T);
        public static bool Cheer => Input.GetKeyDown(KeyCode.F);
        public static bool RotLeft => Input.GetKey(KeyCode.Z);
        public static bool RotRight => Input.GetKey(KeyCode.C);
        public static int Digit()
        {
            for (int i = 1; i <= 5; i++) if (Input.GetKeyDown(KeyCode.Alpha0 + i)) return i;
            return 0;
        }
        public static bool OrbitHeld => Input.GetMouseButton(1);
        public static Vector2 MouseDelta => new Vector2(Input.GetAxis("Mouse X"), Input.GetAxis("Mouse Y"));
        public static float Scroll => Input.mouseScrollDelta.y;
#endif
    }
}
