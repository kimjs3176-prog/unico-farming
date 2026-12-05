using System.Collections;
using UnityEngine;

namespace UnicoPilot
{
    /// <summary>
    /// 농사 흐름: 1~5 = 씨앗 고르기, E(또는 Space) = 가까운 밭에 심기 → 물 주기 → 수확.
    /// 웹판처럼 수확하면 코인이 오르고 유니코가 만세.
    /// </summary>
    public class FarmManager : MonoBehaviour
    {
        public static FarmManager Instance { get; private set; }

        public Transform player;
        [Tooltip("crops.glb 를 꺼 둔(비활성) 채로 장면에 둔 것 — 단계 모양을 여기서 복사")]
        public GameObject cropsTemplate;
        public FarmPlot[] plots;
        public int coins = 120;
        public int selected;
        public float reach = 1.7f;
        public float cropScale = 1.15f;

        public string Message { get; private set; }
        float msgUntil;

        void Awake() { Instance = this; }

        void Update()
        {
            int d = PilotInput.Digit();
            if (d > 0) selected = d - 1;
            if (PilotInput.Interact) Interact();
            if (PilotInput.Cheer) Cheer();
            if (Time.time > msgUntil) Message = null;
        }

        public FarmPlot Nearest()
        {
            if (!player || plots == null) return null;
            FarmPlot best = null; float bd = reach * reach;
            foreach (var p in plots)
            {
                if (!p) continue;
                var v = p.transform.position - player.position; v.y = 0;
                if (v.sqrMagnitude < bd) { bd = v.sqrMagnitude; best = p; }
            }
            return best;
        }

        /// <summary>HUD 에 띄울 '지금 E 를 누르면' 안내</summary>
        public string Hint()
        {
            var p = Nearest();
            if (!p) return null;
            var c = CropData.All[selected];
            if (p.Empty) return coins >= c.seedPrice ? $"E: {c.name} 심기 ({c.seedPrice}코인)" : $"코인이 모자라요 ({c.name} {c.seedPrice}코인)";
            var cur = CropData.All[p.crop];
            if (p.Ready) return $"E: {cur.name} 수확 (+{cur.basePrice * cur.yield}코인)";
            if (!p.watered) return $"E: 물 주기 ({cur.name} {Mathf.RoundToInt(p.growth * 100)}%)";
            return $"{cur.name} 자라는 중 {Mathf.RoundToInt(p.growth * 100)}%";
        }

        void Interact()
        {
            var p = Nearest();
            if (!p) { Say("밭 가까이 가서 눌러요"); return; }
            if (p.Empty)
            {
                var c = CropData.All[selected];
                if (coins < c.seedPrice) { Say("코인이 모자라요"); return; }
                coins -= c.seedPrice; p.Plant(selected); Say($"{c.name} 심었어요!");
            }
            else if (p.Ready)
            {
                var c = CropData.All[p.crop];
                int gain = c.basePrice * c.yield;
                coins += gain; p.Harvest(); Say($"{c.name} 수확! +{gain}코인"); Cheer();
            }
            else if (!p.watered) { p.Water(); Say("물을 줬어요 — 두 배 빨리 자라요"); }
            else Say("아직 자라는 중이에요");
        }

        void Say(string s) { Message = s; msgUntil = Time.time + 2.2f; }

        void Cheer()
        {
            var rig = player ? player.GetComponentInChildren<ProceduralRig>() : null;
            if (rig) StartCoroutine(CheerFor(rig, 1.2f));
        }

        static IEnumerator CheerFor(ProceduralRig rig, float t)
        {
            rig.cheer = true;
            yield return new WaitForSeconds(t);
            rig.cheer = false;
        }

        public GameObject MakeStage(string id, int stage, Transform parent)
        {
            if (!cropsTemplate) return null;
            string want = $"crop_{id}_{stage}";
            foreach (var t in cropsTemplate.GetComponentsInChildren<Transform>(true))
            {
                if (t.name != want) continue;
                var go = Instantiate(t.gameObject, parent);
                go.SetActive(true);
                go.transform.localPosition = Vector3.up * 0.08f;
                go.transform.localRotation = Quaternion.Euler(0, Random.Range(0f, 360f), 0);
                go.transform.localScale = Vector3.one * cropScale;
                return go;
            }
            return null;
        }
    }
}
