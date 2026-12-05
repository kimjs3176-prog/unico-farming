using System;
using UnityEngine;
using UnityEngine.Rendering;
using UnityEngine.Rendering.Universal;

namespace UnicoPilot
{
    /// <summary>
    /// 조명 비교용: T = 한낮 ↔ 해질녘 (부드럽게 넘어감), P = 후처리(블룸·톤매핑·색보정·비네트·심도) 켜기/끄기
    /// </summary>
    public class LightingDirector : MonoBehaviour
    {
        [Serializable]
        public struct Preset
        {
            public Vector3 sunEuler;
            public Color sunColor;
            public float sunIntensity;
            public Color sky, equator, ground, fog;
            public float lamps;
        }

        public Light sun;
        public Volume post;
        public Camera cam;
        public Light[] lamps;
        public bool sunset;
        public bool postOn = true;
        public float blendTime = 1.2f;

        public Preset noon = new Preset
        {
            sunEuler = new Vector3(52, -35, 0),
            sunColor = new Color(1f, 0.96f, 0.88f), sunIntensity = 1.6f,
            sky = new Color(0.62f, 0.76f, 0.95f), equator = new Color(0.68f, 0.72f, 0.62f), ground = new Color(0.36f, 0.33f, 0.24f),
            fog = new Color(0.74f, 0.84f, 0.93f), lamps = 0f,
        };

        public Preset dusk = new Preset
        {
            sunEuler = new Vector3(9, -70, 0),
            sunColor = new Color(1f, 0.62f, 0.36f), sunIntensity = 1.15f,
            sky = new Color(0.45f, 0.42f, 0.62f), equator = new Color(0.78f, 0.52f, 0.40f), ground = new Color(0.22f, 0.17f, 0.15f),
            fog = new Color(0.86f, 0.58f, 0.46f), lamps = 2.2f,
        };

        float t, target;

        public string ModeName => sunset ? "해질녘" : "한낮";

        void Start()
        {
            t = target = sunset ? 1f : 0f;
            Apply(t);
            ApplyPost();
        }

        void Update()
        {
            if (PilotInput.ToggleLight) { sunset = !sunset; target = sunset ? 1f : 0f; }
            if (PilotInput.TogglePost) { postOn = !postOn; ApplyPost(); }
            if (!Mathf.Approximately(t, target))
            {
                t = Mathf.MoveTowards(t, target, Time.deltaTime / Mathf.Max(0.01f, blendTime));
                Apply(Mathf.SmoothStep(0, 1, t));
            }
        }

        void Apply(float k)
        {
            if (sun)
            {
                sun.transform.rotation = Quaternion.Slerp(Quaternion.Euler(noon.sunEuler), Quaternion.Euler(dusk.sunEuler), k);
                sun.color = Color.Lerp(noon.sunColor, dusk.sunColor, k);
                sun.intensity = Mathf.Lerp(noon.sunIntensity, dusk.sunIntensity, k);
            }
            RenderSettings.ambientMode = AmbientMode.Trilight;
            RenderSettings.ambientSkyColor = Color.Lerp(noon.sky, dusk.sky, k);
            RenderSettings.ambientEquatorColor = Color.Lerp(noon.equator, dusk.equator, k);
            RenderSettings.ambientGroundColor = Color.Lerp(noon.ground, dusk.ground, k);
            RenderSettings.fogColor = Color.Lerp(noon.fog, dusk.fog, k);
            if (lamps != null)
            {
                float li = Mathf.Lerp(noon.lamps, dusk.lamps, k);
                foreach (var l in lamps) if (l) { l.intensity = li; l.enabled = li > 0.01f; }
            }
        }

        void ApplyPost()
        {
            if (post) post.enabled = postOn;
            if (cam)
            {
                var d = cam.GetUniversalAdditionalCameraData();
                if (d) d.renderPostProcessing = postOn;
            }
        }
    }
}
