using System.Collections.Generic;
using UnityEditor;
using UnityEditor.SceneManagement;
using UnityEngine;
using UnityEngine.Rendering;
using UnityEngine.Rendering.Universal;

namespace UnicoPilot.EditorTools
{
    /// <summary>
    /// 메뉴 「UNICO / 시범 장면 만들기」: 웹판에서 내보낸 모델(GLB)로 비교용 장면을 한 번에 꾸밈.
    /// 해(부드러운 그림자)·하늘·안개·후처리 Volume·밭 6×3·울타리·나무·건물·유니코·주민 6명·따라가는 카메라·HUD.
    /// 다시 누르면 장면을 새로 만듦 (재질·Volume 프로필은 덮어씀)
    /// </summary>
    public static class PilotSceneBuilder
    {
        const string Root = "Assets/UnicoPilot";
        const string Env = Root + "/Models/Environment/";
        const string Chars = Root + "/Models/Characters/";
        const string Gen = Root + "/Generated";
        const float Tile = 2.4f;
        const int Cols = 6, Rows = 3;

        [MenuItem("UNICO/시범 장면 만들기")]
        public static void Build()
        {
            if (!EditorSceneManager.SaveCurrentModifiedScenesIfUserWantsTo()) return;
            if (AssetDatabase.LoadAssetAtPath<GameObject>(Chars + "hero.glb") == null)
            {
                EditorUtility.DisplayDialog("UNICO 시범판",
                    "hero.glb 를 GameObject 로 읽지 못했어요.\nPackage Manager 에서 glTFast(com.unity.cloud.gltfast)를 먼저 설치했는지 확인해 주세요.", "확인");
                return;
            }
            if (!AssetDatabase.IsValidFolder(Gen)) AssetDatabase.CreateFolder(Root, "Generated");

            var scene = EditorSceneManager.NewScene(NewSceneSetup.EmptyScene, NewSceneMode.Single);
            ConfigurePipeline();

            // ── 해·하늘·주변광·안개
            var sunGo = new GameObject("Sun");
            var sun = sunGo.AddComponent<Light>();
            sun.type = LightType.Directional;
            sun.shadows = LightShadows.Soft;
            sun.shadowStrength = 0.85f;
            sun.shadowBias = 0.03f; sun.shadowNormalBias = 0.3f;
            sunGo.transform.rotation = Quaternion.Euler(52, -35, 0);

            var sky = new Material(Shader.Find("Skybox/Procedural"));
            sky.SetFloat("_SunSize", 0.04f);
            sky.SetFloat("_AtmosphereThickness", 0.9f);
            sky.SetColor("_SkyTint", new Color(0.55f, 0.66f, 0.85f));
            sky.SetFloat("_Exposure", 1.15f);
            SaveAsset(sky, Gen + "/Sky.mat");
            RenderSettings.skybox = sky;
            RenderSettings.sun = sun;
            RenderSettings.fog = true;
            RenderSettings.fogMode = FogMode.Linear;
            RenderSettings.fogStartDistance = 35f;
            RenderSettings.fogEndDistance = 110f;

            // ── 땅
            var grass = LitMat("Grass", new Color(0.45f, 0.66f, 0.33f), 0.12f);
            var dirt = LitMat("Dirt", new Color(0.47f, 0.34f, 0.22f), 0.05f);
            var path = LitMat("Path", new Color(0.78f, 0.68f, 0.50f), 0.08f);
            var ground = GameObject.CreatePrimitive(PrimitiveType.Plane);
            ground.name = "Ground";
            ground.transform.localScale = new Vector3(16, 1, 16);
            ground.GetComponent<Renderer>().sharedMaterial = grass;
            Slab("FarmSoilBed", new Vector3(0, 0.005f, 0), new Vector3(Cols * Tile + 0.6f, 0.01f, Rows * Tile + 0.6f), dirt);
            Slab("PathToMarket", new Vector3(0, 0.004f, -7.5f), new Vector3(2.2f, 0.01f, 9f), path);
            Slab("PathCross", new Vector3(-6, 0.004f, -8.5f), new Vector3(12f, 0.01f, 2.2f), path);

            // ── 밭 6×3 (웹판과 같은 칸 크기 2.4)
            var plotsRoot = new GameObject("Plots").transform;
            var plotAsset = Load(Env + "plot.glb");
            var plots = new List<FarmPlot>();
            for (int r = 0; r < Rows; r++)
                for (int c = 0; c < Cols; c++)
                {
                    var pos = new Vector3((c - (Cols - 1) / 2f) * Tile, 0, (r - (Rows - 1) / 2f) * Tile);
                    GameObject go;
                    if (plotAsset)
                    {
                        go = Place(plotAsset, pos, 0, plotsRoot);
                        FitWidth(go, Tile * 0.92f);
                    }
                    else
                    {
                        go = Slab("Plot", pos + Vector3.up * 0.06f, new Vector3(Tile * 0.9f, 0.12f, Tile * 0.9f), dirt);
                        go.transform.SetParent(plotsRoot, true);
                    }
                    go.name = $"Plot_{r}_{c}";
                    plots.Add(go.AddComponent<FarmPlot>());
                }

            // 작물 단계 모양 원본 (꺼 둠)
            GameObject cropsTemplate = null;
            var cropsAsset = Load(Env + "crops.glb");
            if (cropsAsset)
            {
                cropsTemplate = (GameObject)PrefabUtility.InstantiatePrefab(cropsAsset);
                PrefabUtility.UnpackPrefabInstance(cropsTemplate, PrefabUnpackMode.Completely, InteractionMode.AutomatedAction);
                cropsTemplate.name = "CropStages (template)";
                cropsTemplate.SetActive(false);
            }

            // 미리 몇 칸 심어 두기 (첫 화면부터 비교가 되게): 런타임에 FarmPlot 이 모양을 만듦
            var preset = new (int idx, int crop, float g)[] { (0, 0, 1f), (1, 1, 0.6f), (2, 2, 0.2f), (6, 3, 1f), (7, 4, 0.5f), (13, 0, 0.7f), (14, 2, 1f) };
            foreach (var p in preset) { plots[p.idx].crop = p.crop; plots[p.idx].growth = p.g; }

            // ── 울타리 (앞쪽 가운데는 드나드는 문)
            var fenceAsset = Load(Env + "fence.glb");
            if (fenceAsset)
            {
                var fr = new GameObject("Fence").transform;
                float hx = Cols * Tile / 2f + 1.2f, hz = Rows * Tile / 2f + 1.2f;
                FenceLine(fenceAsset, fr, new Vector3(-hx, 0, hz), new Vector3(hx, 0, hz), 0);
                FenceLine(fenceAsset, fr, new Vector3(-hx, 0, -hz), new Vector3(hx, 0, -hz), 2.6f);
                FenceLine(fenceAsset, fr, new Vector3(-hx, 0, -hz), new Vector3(-hx, 0, hz), 0);
                FenceLine(fenceAsset, fr, new Vector3(hx, 0, -hz), new Vector3(hx, 0, hz), 0);
            }

            // ── 소품·건물·자연
            var props = new GameObject("Props").transform;
            Place(Load(Env + "scarecrow.glb"), new Vector3(0, 0, Rows * Tile / 2f + 0.2f), 180, props);
            Place(Load(Env + "market.glb"), new Vector3(-11, 0, -8.5f), 90, props);
            Place(Load(Env + "barrel.glb"), new Vector3(-9.2f, 0, -6.2f), 20, props);
            Place(Load(Env + "crate.glb"), new Vector3(-9.0f, 0, -11f), -15, props);
            Place(Load(Env + "crate.glb"), new Vector3(-8.4f, 0, -11.4f), 30, props);
            Place(Load(Env + "hay_bale.glb"), new Vector3(9.5f, 0, 1.5f), 70, props);
            Place(Load(Env + "hay_bale.glb"), new Vector3(10.4f, 0, -0.4f), 10, props);

            var lamps = new List<Light>();
            var lampAsset = Load(Env + "lamp.glb");
            foreach (var lp in new[] { new Vector3(1.6f, 0, -4.8f), new Vector3(-1.6f, 0, -9.5f), new Vector3(-7.5f, 0, -7f), new Vector3(1.6f, 0, -11.5f) })
            {
                var l = Place(lampAsset, lp, 0, props);
                var lg = new GameObject("LampLight").AddComponent<Light>();
                lg.type = LightType.Point; lg.range = 7f; lg.color = new Color(1f, 0.78f, 0.5f);
                lg.shadows = LightShadows.None; lg.intensity = 0; lg.enabled = false;
                lg.transform.position = lp + Vector3.up * 2.5f;
                lg.transform.SetParent(l ? l.transform : props, true);
                lamps.Add(lg);
            }

            var farmSet = Load(Env + "q_farm.glb");
            var nature = Load(Env + "q_nature.glb");
            PlacePart(farmSet, "big_barn", new Vector3(-4, 0, 14), 180, props);
            PlacePart(farmSet, "silo", new Vector3(3.5f, 0, 14.5f), 0, props);
            PlacePart(farmSet, "windmill", new Vector3(15, 0, 10), -120, props);
            PlacePart(farmSet, "coop", new Vector3(12, 0, -4), -90, props);
            PlacePart(farmSet, "well", new Vector3(5.5f, 0, -8.5f), 0, props);
            PlacePart(farmSet, "water_tower", new Vector3(-15, 0, 9), 40, props);

            var trees = new GameObject("Nature").transform;
            string[] treeNames = { "tree_1", "tree_2", "tree_3", "tree_4", "tree_5", "pine_1", "pine_2", "pine_3", "birch" };
            var rng = new System.Random(7);
            for (int i = 0; i < 34; i++)
            {
                // 가운데(밭·장터)를 비우고 둘레에 둥글게
                float a = (float)(rng.NextDouble() * Mathf.PI * 2), d = 20f + (float)rng.NextDouble() * 16f;
                var pos = new Vector3(Mathf.Cos(a) * d, 0, Mathf.Sin(a) * d);
                var t = PlacePart(nature, treeNames[rng.Next(treeNames.Length)], pos, rng.Next(360), trees);
                if (t) t.transform.localScale *= 0.85f + (float)rng.NextDouble() * 0.4f;
            }
            string[] small = { "bush_1", "bush_2", "rock_1", "rock_2", "rock_3", "flowers_q", "grass_q" };
            for (int i = 0; i < 40; i++)
            {
                float a = (float)(rng.NextDouble() * Mathf.PI * 2), d = 10.5f + (float)rng.NextDouble() * 10f;
                var pos = new Vector3(Mathf.Cos(a) * d, 0, Mathf.Sin(a) * d);
                if (pos.x < -6 && pos.z < -4) continue; // 장터 앞은 비움
                PlacePart(nature, small[rng.Next(small.Length)], pos, rng.Next(360), trees);
            }

            // ── 유니코 (조종)
            var hero = Place(Load(Chars + "hero.glb"), new Vector3(0, 0, -6.5f), 0, null);
            hero.name = "Unico";
            float h = Height(hero, 1.3f);
            var cc = hero.AddComponent<CharacterController>();
            cc.height = h; cc.center = new Vector3(0, h / 2f + 0.02f, 0); cc.radius = Mathf.Min(0.35f, h * 0.3f);
            cc.stepOffset = 0.3f; cc.skinWidth = 0.03f;
            hero.AddComponent<ProceduralRig>();
            var pc = hero.AddComponent<PlayerController>();
            SkinnedSettings(hero);

            // ── 주민 6명 (장터·밭 둘레)
            var villagers = new GameObject("Villagers").transform;
            var spots = new (string id, Vector3 pos, float yaw)[]
            {
                ("fox", new Vector3(-8.6f, 0, -8.8f), 90), ("raccoon", new Vector3(-7.8f, 0, -10.5f), 60),
                ("puppy", new Vector3(-3.2f, 0, -5.0f), 140), ("bear", new Vector3(9.0f, 0, 0.8f), -100),
                ("cat", new Vector3(3.4f, 0, -6.4f), -150), ("rabbit", new Vector3(-9.5f, 0, 2.5f), 80),
            };
            foreach (var v in spots)
            {
                var go = Place(Load(Chars + v.id + ".glb"), v.pos, v.yaw, villagers);
                if (!go) continue;
                go.name = "Villager_" + v.id;
                go.AddComponent<ProceduralRig>();
                go.AddComponent<VillagerIdle>().player = hero.transform;
                SkinnedSettings(go);
            }

            // ── 카메라 (후처리 켬, SMAA)
            var camGo = new GameObject("Main Camera") { tag = "MainCamera" };
            var cam = camGo.AddComponent<Camera>();
            cam.fieldOfView = 45; cam.nearClipPlane = 0.1f; cam.farClipPlane = 300f;
            cam.allowHDR = true; cam.allowMSAA = true;
            camGo.AddComponent<AudioListener>();
            var cd = cam.GetUniversalAdditionalCameraData();
            cd.renderPostProcessing = true;
            cd.antialiasing = AntialiasingMode.SubpixelMorphologicalAntiAliasing;
            cd.antialiasingQuality = AntialiasingQuality.High;
            cd.renderShadows = true;
            var fc = camGo.AddComponent<FollowCamera>();
            fc.target = hero.transform;
            camGo.transform.position = hero.transform.position + new Vector3(0, 5, -8);
            camGo.transform.LookAt(hero.transform.position + Vector3.up);
            pc.cameraTransform = camGo.transform;

            // ── 후처리
            var volGo = new GameObject("PostProcess");
            var vol = volGo.AddComponent<Volume>();
            vol.isGlobal = true;
            vol.sharedProfile = BuildProfile();

            // ── 진행 관리·화면 글자·조명 전환
            var sys = new GameObject("PilotSystems");
            var fm = sys.AddComponent<FarmManager>();
            fm.player = hero.transform; fm.cropsTemplate = cropsTemplate; fm.plots = plots.ToArray();
            var ld = sys.AddComponent<LightingDirector>();
            ld.sun = sun; ld.post = vol; ld.cam = cam; ld.lamps = lamps.ToArray();
            var hud = sys.AddComponent<PilotHUD>();
            hud.farm = fm; hud.lighting = ld;

            EditorSceneManager.MarkSceneDirty(scene);
            EditorSceneManager.SaveScene(scene, Root + "/PilotScene.unity");
            AssetDatabase.SaveAssets();
            Selection.activeGameObject = hero;
            Debug.Log("[UNICO] 시범 장면을 만들었어요: " + Root + "/PilotScene.unity — ▶ 재생을 눌러 보세요 (T 조명, P 후처리)");
        }

        // URP 설정: 그림자 거리·단계·부드러운 그림자·HDR·MSAA (Universal 3D 템플릿 PC 설정 기준)
        static void ConfigurePipeline()
        {
            var urp = (QualitySettings.renderPipeline ?? GraphicsSettings.defaultRenderPipeline) as UniversalRenderPipelineAsset;
            if (urp == null) { Debug.LogWarning("[UNICO] URP 가 아니에요 — Universal 3D 템플릿으로 만든 프로젝트인지 확인해 주세요"); return; }
            urp.shadowDistance = 60f;
            urp.shadowCascadeCount = 4;
            urp.supportsHDR = true;
            urp.msaaSampleCount = 4;
            var so = new SerializedObject(urp);
            foreach (var name in new[] { "m_SoftShadowsSupported", "m_MainLightShadowmapResolution" })
            {
                var p = so.FindProperty(name);
                if (p == null) continue;
                if (p.propertyType == SerializedPropertyType.Boolean) p.boolValue = true;
                else if (p.propertyType == SerializedPropertyType.Integer || p.propertyType == SerializedPropertyType.Enum) p.intValue = 4096;
            }
            so.ApplyModifiedPropertiesWithoutUndo();
            EditorUtility.SetDirty(urp);
        }

        static VolumeProfile BuildProfile()
        {
            string p = Gen + "/PilotPost.asset";
            AssetDatabase.DeleteAsset(p);
            var prof = ScriptableObject.CreateInstance<VolumeProfile>();
            AssetDatabase.CreateAsset(prof, p);

            var tm = prof.Add<Tonemapping>(true);
            tm.mode.Override(TonemappingMode.ACES);
            var bl = prof.Add<Bloom>(true);
            bl.threshold.Override(1.0f); bl.intensity.Override(0.55f); bl.scatter.Override(0.65f);
            var ca = prof.Add<ColorAdjustments>(true);
            ca.postExposure.Override(0.25f); ca.contrast.Override(12f); ca.saturation.Override(14f);
            var vg = prof.Add<Vignette>(true);
            vg.intensity.Override(0.22f); vg.smoothness.Override(0.45f);
            var dof = prof.Add<DepthOfField>(true);
            dof.mode.Override(DepthOfFieldMode.Gaussian);
            dof.gaussianStart.Override(22f); dof.gaussianEnd.Override(60f); dof.gaussianMaxRadius.Override(1f);

            foreach (var c in prof.components) { c.name = c.GetType().Name; AssetDatabase.AddObjectToAsset(c, prof); }
            EditorUtility.SetDirty(prof);
            return prof;
        }

        static Material LitMat(string name, Color c, float smooth)
        {
            var m = new Material(Shader.Find("Universal Render Pipeline/Lit"));
            m.SetColor("_BaseColor", c);
            m.SetFloat("_Smoothness", smooth);
            return SaveAsset(m, $"{Gen}/{name}.mat");
        }

        static T SaveAsset<T>(T obj, string path) where T : Object
        {
            AssetDatabase.DeleteAsset(path);
            AssetDatabase.CreateAsset(obj, path);
            return obj;
        }

        static GameObject Slab(string name, Vector3 pos, Vector3 size, Material m)
        {
            var go = GameObject.CreatePrimitive(PrimitiveType.Cube);
            go.name = name;
            go.transform.position = pos;
            go.transform.localScale = size;
            go.GetComponent<Renderer>().sharedMaterial = m;
            Object.DestroyImmediate(go.GetComponent<Collider>());
            return go;
        }

        static GameObject Load(string path)
        {
            var g = AssetDatabase.LoadAssetAtPath<GameObject>(path);
            if (!g) Debug.LogWarning("[UNICO] 모델을 못 읽었어요: " + path);
            return g;
        }

        static GameObject Place(GameObject asset, Vector3 pos, float yaw, Transform parent)
        {
            if (!asset) return null;
            var go = (GameObject)PrefabUtility.InstantiatePrefab(asset);
            PrefabUtility.UnpackPrefabInstance(go, PrefabUnpackMode.Completely, InteractionMode.AutomatedAction);
            go.transform.SetParent(parent, false);
            go.transform.position = pos;
            go.transform.rotation = Quaternion.Euler(0, yaw, 0);
            return go;
        }

        /// <summary>q_farm·q_nature 처럼 여러 모델이 든 GLB 에서 이름으로 하나만 꺼내 놓기</summary>
        static GameObject PlacePart(GameObject asset, string part, Vector3 pos, float yaw, Transform parent)
        {
            if (!asset) return null;
            var all = (GameObject)PrefabUtility.InstantiatePrefab(asset);
            PrefabUtility.UnpackPrefabInstance(all, PrefabUnpackMode.Completely, InteractionMode.AutomatedAction);
            Transform found = null;
            foreach (var t in all.GetComponentsInChildren<Transform>(true)) if (t.name == part) { found = t; break; }
            GameObject go = null;
            if (found)
            {
                found.SetParent(parent, false);
                found.position = pos;
                found.rotation = Quaternion.Euler(0, yaw, 0);
                found.localScale = Vector3.one;
                found.gameObject.SetActive(true);
                go = found.gameObject;
            }
            else Debug.LogWarning($"[UNICO] {asset.name} 안에 '{part}' 가 없어요");
            Object.DestroyImmediate(all);
            return go;
        }

        static void FenceLine(GameObject asset, Transform parent, Vector3 a, Vector3 b, float gap)
        {
            var probe = Place(asset, Vector3.zero, 0, null);
            var bb = GetBounds(probe);
            float seg = Mathf.Max(0.4f, Mathf.Max(bb.size.x, bb.size.z));
            bool alongZ = bb.size.z > bb.size.x; // 모델이 어느 축으로 긴지
            Object.DestroyImmediate(probe);

            var dir = b - a; float len = dir.magnitude; dir /= len;
            float yaw = Quaternion.LookRotation(dir).eulerAngles.y + (alongZ ? 0 : 90);
            int n = Mathf.Max(1, Mathf.RoundToInt(len / seg));
            float step = len / n;
            var mid = len / 2f;
            for (int i = 0; i < n; i++)
            {
                float d = (i + 0.5f) * step;
                if (gap > 0 && Mathf.Abs(d - mid) < gap / 2f) continue;
                var go = Place(asset, a + dir * d, yaw, parent);
                var s = go.transform.localScale;
                if (alongZ) s.z *= step / seg; else s.x *= step / seg;
                go.transform.localScale = s;
            }
        }

        static Bounds GetBounds(GameObject go)
        {
            var rs = go.GetComponentsInChildren<Renderer>();
            if (rs.Length == 0) return new Bounds(go.transform.position, Vector3.one);
            var b = rs[0].bounds;
            foreach (var r in rs) b.Encapsulate(r.bounds);
            return b;
        }

        static float Height(GameObject go, float fallback)
        {
            var b = GetBounds(go);
            return b.size.y > 0.3f && b.size.y < 5f ? b.size.y : fallback;
        }

        static void FitWidth(GameObject go, float width)
        {
            var b = GetBounds(go);
            float w = Mathf.Max(b.size.x, b.size.z);
            if (w > 0.05f) go.transform.localScale *= width / w;
        }

        static void SkinnedSettings(GameObject go)
        {
            foreach (var s in go.GetComponentsInChildren<SkinnedMeshRenderer>(true))
            {
                s.updateWhenOffscreen = true; // 코드로 뼈를 움직여서 경계 상자가 안 맞을 수 있음
                s.shadowCastingMode = ShadowCastingMode.On;
            }
        }
    }
}
