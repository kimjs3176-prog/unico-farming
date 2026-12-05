using UnityEngine;

namespace UnicoPilot
{
    /// <summary>주민: 제자리에서 숨쉬기·꼬리, 플레이어가 가까이 오면 그쪽으로 천천히 돌아봄 (웹판 주민처럼)</summary>
    public class VillagerIdle : MonoBehaviour
    {
        public Transform player;
        public float lookRange = 6f;
        Quaternion rest;

        void Start() { rest = transform.rotation; }

        void Update()
        {
            var want = rest;
            if (player)
            {
                var d = player.position - transform.position; d.y = 0;
                if (d.magnitude < lookRange && d.sqrMagnitude > 0.01f) want = Quaternion.LookRotation(d);
            }
            transform.rotation = Quaternion.Slerp(transform.rotation, want, 1f - Mathf.Exp(-Time.deltaTime * 3f));
        }
    }
}
