using UnityEngine;

namespace UnicoPilot
{
    /// <summary>
    /// 밭 한 칸: 비어 있음 → 심기 → (물 주면 빨리) 자람 0·1·2단계 → 수확.
    /// 단계 모양은 crops.glb 의 crop_&lt;id&gt;_&lt;0..2&gt; (웹판과 같은 모델)
    /// </summary>
    public class FarmPlot : MonoBehaviour
    {
        public int crop = -1;
        [Range(0, 1)] public float growth;
        public bool watered;
        [Tooltip("물 주면 어둡게 할 흙 렌더러 (비우면 자식 첫 렌더러)")]
        public Renderer soil;

        GameObject visual;
        int shownStage = -1;
        float pop;
        Vector3 baseScale = Vector3.one;
        MaterialPropertyBlock mpb;
        Color dryColor = Color.white;
        string colorProp;

        public bool Empty => crop < 0;
        public bool Ready => crop >= 0 && growth >= 1f;
        public int Stage => growth >= 1f ? 2 : growth >= 0.45f ? 1 : 0;

        void Start()
        {
            if (!soil) soil = GetComponentInChildren<Renderer>();
            if (soil && soil.sharedMaterial)
            {
                // URP Lit 은 _BaseColor, glTFast 셰이더는 baseColorFactor
                foreach (var p in new[] { "_BaseColor", "baseColorFactor", "_Color" })
                    if (soil.sharedMaterial.HasProperty(p)) { colorProp = p; dryColor = soil.sharedMaterial.GetColor(p); break; }
            }
            Refresh(); // 장면에 미리 심어 둔 칸
            ApplyWet();
        }

        public void Plant(int id)
        {
            crop = id; growth = 0; watered = false; shownStage = -1;
            Refresh(); ApplyWet();
        }

        public void Water() { watered = true; ApplyWet(); }

        public void Harvest()
        {
            crop = -1; growth = 0; watered = false; shownStage = -1;
            if (visual) Destroy(visual);
            ApplyWet();
        }

        void Update()
        {
            if (crop >= 0 && growth < 1f)
            {
                float t = CropData.All[crop].growTime * CropData.GrowScale;
                growth = Mathf.Min(1f, growth + Time.deltaTime / t * (watered ? CropData.WaterBoost : 1f));
                Refresh();
            }
            if (visual)
            {
                // 단계가 바뀌면 살짝 튀어오르듯 커짐
                pop = Mathf.MoveTowards(pop, 0, Time.deltaTime * 3f);
                float s = 1f + Mathf.Sin(pop * Mathf.PI) * 0.18f;
                if (Ready) s += Mathf.Sin(Time.time * 4f) * 0.02f;
                visual.transform.localScale = baseScale * s;
            }
        }

        void Refresh()
        {
            if (crop < 0 || Stage == shownStage) return;
            shownStage = Stage;
            if (visual) Destroy(visual);
            var fm = FarmManager.Instance;
            visual = fm ? fm.MakeStage(CropData.All[crop].id, shownStage, transform) : null;
            if (visual) baseScale = visual.transform.localScale;
            pop = 1f;
        }

        void ApplyWet()
        {
            if (!soil || colorProp == null) return;
            mpb ??= new MaterialPropertyBlock();
            soil.GetPropertyBlock(mpb);
            mpb.SetColor(colorProp, watered && crop >= 0 ? dryColor * 0.62f : dryColor);
            soil.SetPropertyBlock(mpb);
        }
    }
}
