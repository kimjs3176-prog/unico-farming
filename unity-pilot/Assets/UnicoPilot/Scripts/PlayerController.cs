using UnityEngine;

namespace UnicoPilot
{
    /// <summary>
    /// 유니코 걷기: WASD·방향키 (카메라 기준), 왼쪽 Shift 달리기. 웹판처럼 가속해서 움직이고 가는 쪽으로 몸을 돌림
    /// </summary>
    [RequireComponent(typeof(CharacterController))]
    public class PlayerController : MonoBehaviour
    {
        public float walkSpeed = 4.2f, runSpeed = 6.5f, accel = 10f, turn = 12f;
        public Transform cameraTransform;
        ProceduralRig rig;
        CharacterController cc;
        Vector3 vel;
        float vy;

        void Start()
        {
            cc = GetComponent<CharacterController>();
            rig = GetComponentInChildren<ProceduralRig>();
            if (!cameraTransform && Camera.main) cameraTransform = Camera.main.transform;
        }

        void Update()
        {
            var input = PilotInput.Move();
            if (input.sqrMagnitude > 1f) input.Normalize();
            Vector3 fwd = Vector3.forward, right = Vector3.right;
            if (cameraTransform)
            {
                fwd = cameraTransform.forward; fwd.y = 0; fwd.Normalize();
                right = cameraTransform.right; right.y = 0; right.Normalize();
            }
            float max = PilotInput.Run ? runSpeed : walkSpeed;
            var want = (fwd * input.y + right * input.x) * max;
            vel = Vector3.Lerp(vel, want, 1f - Mathf.Exp(-Time.deltaTime * accel));
            vy = cc.isGrounded ? -1f : vy - 20f * Time.deltaTime;
            cc.Move((vel + Vector3.up * vy) * Time.deltaTime);
            var flat = new Vector3(vel.x, 0, vel.z);
            if (flat.sqrMagnitude > 0.05f)
                transform.rotation = Quaternion.Slerp(transform.rotation, Quaternion.LookRotation(flat), 1f - Mathf.Exp(-Time.deltaTime * turn));
            if (rig) rig.speed01 = flat.magnitude / walkSpeed;
        }
    }
}
