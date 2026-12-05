using UnityEngine;

namespace UnicoPilot
{
    /// <summary>
    /// 코드로 움직이는 뼈대 (웹판 unico.js 처럼 애니메이션 클립 없이): 걷기 팔다리 흔들기·몸 들썩·숨쉬기·꼬리 살랑.
    /// 뼈 이름은 웹판과 같음: body, head, armL, armR, legL, legR, tail, tail2, tail3, earL, earR
    /// </summary>
    public class ProceduralRig : MonoBehaviour
    {
        [Tooltip("0 = 서 있음, 1 = 걷는 빠르기 (PlayerController 가 채움)")]
        public float speed01;
        [Tooltip("걸음 주기 (초당 걸음 수)")]
        public float stepRate = 2.4f;
        [Tooltip("팔다리 흔드는 각도 (도)")]
        public float swing = 32f;
        public float bob = 0.045f;
        public bool cheer;

        Transform body, head, armL, armR, legL, legR, tail, tail2;
        Quaternion qArmL, qArmR, qLegL, qLegR, qHead, qTail, qTail2;
        Vector3 bodyPos;
        float phase, sp;

        static Transform Find(Transform root, string name)
        {
            foreach (var t in root.GetComponentsInChildren<Transform>(true)) if (t.name == name) return t;
            return null;
        }

        void Start()
        {
            body = Find(transform, "body"); head = Find(transform, "head");
            armL = Find(transform, "armL"); armR = Find(transform, "armR");
            legL = Find(transform, "legL"); legR = Find(transform, "legR");
            tail = Find(transform, "tail"); tail2 = Find(transform, "tail2");
            if (armL) qArmL = armL.localRotation; if (armR) qArmR = armR.localRotation;
            if (legL) qLegL = legL.localRotation; if (legR) qLegR = legR.localRotation;
            if (head) qHead = head.localRotation;
            if (tail) qTail = tail.localRotation; if (tail2) qTail2 = tail2.localRotation;
            if (body) bodyPos = body.localPosition;
            phase = Random.value * 10f;
        }

        void LateUpdate()
        {
            float dt = Time.deltaTime;
            sp = Mathf.Lerp(sp, Mathf.Clamp01(speed01), 1f - Mathf.Exp(-dt * 10f));
            phase += dt * Mathf.Lerp(0.6f, stepRate, sp) * Mathf.PI * 2f;
            float s = Mathf.Sin(phase), a = swing * sp;
            if (legL) legL.localRotation = qLegL * Quaternion.Euler(s * a, 0, 0);
            if (legR) legR.localRotation = qLegR * Quaternion.Euler(-s * a, 0, 0);
            if (cheer)
            {
                // 만세: 옆으로 넓게 벌린 V (웹판 cheer 와 같은 생각 — 손이 머리 밖)
                float w = Mathf.Sin(Time.time * 9f) * 8f;
                if (armL) armL.localRotation = qArmL * Quaternion.Euler(0, 0, -(100f + w));
                if (armR) armR.localRotation = qArmR * Quaternion.Euler(0, 0, 100f + w);
            }
            else
            {
                float idle = Mathf.Sin(phase * 0.5f) * 3f * (1f - sp);
                if (armL) armL.localRotation = qArmL * Quaternion.Euler(-s * a * 0.8f + idle, 0, 0);
                if (armR) armR.localRotation = qArmR * Quaternion.Euler(s * a * 0.8f + idle, 0, 0);
            }
            if (body)
            {
                float breathe = Mathf.Sin(Time.time * 2.2f) * 0.006f * (1f - sp);
                body.localPosition = bodyPos + new Vector3(0, Mathf.Abs(Mathf.Sin(phase)) * bob * sp + breathe, 0);
            }
            if (head) head.localRotation = qHead * Quaternion.Euler(Mathf.Sin(phase * 2f) * 2.5f * sp, 0, Mathf.Sin(Time.time * 0.9f) * 2f * (1f - sp));
            float tw = Mathf.Sin(Time.time * 2.6f) * (8f + 10f * sp);
            if (tail) tail.localRotation = qTail * Quaternion.Euler(0, tw, 0);
            if (tail2) tail2.localRotation = qTail2 * Quaternion.Euler(0, tw * 0.8f, 0);
        }
    }
}
