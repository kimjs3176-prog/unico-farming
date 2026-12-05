// 작물 표 — 웹판 src/game/sim/crops.js 와 같은 값 (씨앗 값·기본 판매가·자라는 시간·수확량)
// 시범판은 비교용이라 자라는 시간에 GrowScale 을 곱해 빨리 볼 수 있게 함
namespace UnicoPilot
{
    public struct Crop
    {
        public string id, name;
        public int seedPrice, basePrice, yield;
        public float growTime;
        public Crop(string id, string name, int seedPrice, int basePrice, float growTime, int yield)
        { this.id = id; this.name = name; this.seedPrice = seedPrice; this.basePrice = basePrice; this.growTime = growTime; this.yield = yield; }
    }

    public static class CropData
    {
        /** 시범판: 자라는 시간 배율 (웹판 그대로면 1) */
        public const float GrowScale = 0.25f;
        /** 물을 주면 자라는 속도 배율 */
        public const float WaterBoost = 2f;

        public static readonly Crop[] All =
        {
            new Crop("carrot", "당근", 12, 30, 60, 2),
            new Crop("cabbage", "양배추", 18, 48, 90, 2),
            new Crop("tomato", "토마토", 25, 42, 110, 3),
            new Crop("strawberry", "딸기", 40, 65, 150, 3),
            new Crop("corn", "옥수수", 30, 75, 180, 3),
        };
    }
}
