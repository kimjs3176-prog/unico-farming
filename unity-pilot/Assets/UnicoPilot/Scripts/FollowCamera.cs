using UnityEngine;

namespace UnicoPilot
{
    /// <summary>
    /// 웹판과 같은 3인칭 카메라: 오른쪽 마우스 끌기·Z/C = 돌리기, 휠 = 가까이/멀리, 부드럽게 따라감
    /// 기본 높이각·거리는 웹판 FollowCamera 와 비슷하게 (pitch 약 0.45rad, 거리 9)
    /// </summary>
    public class FollowCamera : MonoBehaviour
    {
        public Transform target;
        public float distance = 9f, minDistance = 4f, maxDistance = 18f;
        [Range(5f, 80f)] public float pitch = 26f;
        public float yaw = 0f;
        public float lookHeight = 1.0f;
        public float follow = 8f;

        Vector3 focus;

        void Start() { if (target) focus = target.position; }

        void LateUpdate()
        {
            if (!target) return;
            if (PilotInput.OrbitHeld)
            {
                var md = PilotInput.MouseDelta;
                yaw += md.x * 4f;
                pitch = Mathf.Clamp(pitch - md.y * 3f, 8f, 70f);
            }
            if (PilotInput.RotLeft) yaw -= 90f * Time.deltaTime;
            if (PilotInput.RotRight) yaw += 90f * Time.deltaTime;
            distance = Mathf.Clamp(distance - PilotInput.Scroll * 0.8f, minDistance, maxDistance);
            focus = Vector3.Lerp(focus, target.position, 1f - Mathf.Exp(-Time.deltaTime * follow));
            var rot = Quaternion.Euler(pitch, yaw, 0);
            var look = focus + Vector3.up * lookHeight;
            transform.position = look - rot * Vector3.forward * distance;
            transform.rotation = Quaternion.LookRotation(look - transform.position, Vector3.up);
        }
    }
}
