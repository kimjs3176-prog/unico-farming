// 땅 음영 굽기: 장면의 삼각형(나무·건물·울타리·소품)이 땅 위 각 지점의 하늘을 얼마나 가리는지 계산.
//
//   c++ -O2 -std=c++17 -pthread tools/ground-ao/ground_ao.cpp -o ground_ao
//   ground_ao <scene.bin> <out.raw>      // out.raw: N×N 바이트, 0 = 안 가림 ~ 255 = 모두 가림
//   ground_ao --selftest                 // 작은 장면으로 스스로 점검 (실패하면 종료 코드 1)
//
// scene.bin (리틀 엔디언): 'UGAO' · int32 N · float32 extent(땅 한 변 m, 가운데가 원점) · int32 삼각형 수
//                          · float32 높이[N*N] (칸 가운데의 땅 높이, 행 = z) · float32 삼각형[수*9]
// 게임에서 쓰는 법은 scripts/bake-ground-ao.mjs 참고. 실행 중인 게임은 이 프로그램이 필요 없음 (결과 그림만 씀).
#include <algorithm>
#include <atomic>
#include <cmath>
#include <cstdint>
#include <cstdio>
#include <cstring>
#include <thread>
#include <vector>

namespace {

struct V3 { float x, y, z; };
inline V3 operator+(V3 a, V3 b) { return {a.x + b.x, a.y + b.y, a.z + b.z}; }
inline V3 operator-(V3 a, V3 b) { return {a.x - b.x, a.y - b.y, a.z - b.z}; }
inline V3 operator*(V3 a, float s) { return {a.x * s, a.y * s, a.z * s}; }
inline float dot(V3 a, V3 b) { return a.x * b.x + a.y * b.y + a.z * b.z; }
inline V3 cross(V3 a, V3 b) { return {a.y * b.z - a.z * b.y, a.z * b.x - a.x * b.z, a.x * b.y - a.y * b.x}; }
inline V3 vmin(V3 a, V3 b) { return {std::min(a.x, b.x), std::min(a.y, b.y), std::min(a.z, b.z)}; }
inline V3 vmax(V3 a, V3 b) { return {std::max(a.x, b.x), std::max(a.y, b.y), std::max(a.z, b.z)}; }
inline float axis(V3 v, int a) { return a == 0 ? v.x : a == 1 ? v.y : v.z; }

struct Tri { V3 a, e1, e2; }; // 꼭짓점 하나와 두 변 (광선 교차 계산용)

// ---- 굽기 설정 (바꾸면 결과 그림이 달라지니 다시 구울 것) ----
const float REACH = 6.0f;      // 이보다 먼 물체는 땅을 어둡게 하지 않음 (m)
const int RAYS = 144;          // 한 칸에서 쏘는 광선 수 (12×12 층화 표본)
const int RAYS_SIDE = 12;
const float LIFT = 0.03f;      // 땅에서 살짝 띄워 쏨 (땅에 묻힌 밑동에 걸리지 않게)
const int LEAF_TRIS = 4;

struct Node {
  V3 lo, hi;
  int32_t left;  // 잎이면 -1
  int32_t right; // 잎이면 삼각형 시작 번호
  int32_t count; // 잎의 삼각형 수
};

struct Bvh {
  std::vector<Tri> tris;
  std::vector<Node> nodes;

  void build(const std::vector<float>& soup) {
    const size_t n = soup.size() / 9;
    std::vector<V3> lo(n), hi(n), mid(n);
    std::vector<int32_t> order(n);
    std::vector<Tri> src(n);
    for (size_t i = 0; i < n; i++) {
      const float* p = &soup[i * 9];
      V3 a{p[0], p[1], p[2]}, b{p[3], p[4], p[5]}, c{p[6], p[7], p[8]};
      src[i] = {a, b - a, c - a};
      lo[i] = vmin(a, vmin(b, c));
      hi[i] = vmax(a, vmax(b, c));
      mid[i] = (lo[i] + hi[i]) * 0.5f;
      order[i] = (int32_t)i;
    }
    nodes.clear();
    nodes.reserve(n * 2 + 1);
    if (n) split(order, lo, hi, mid, 0, (int32_t)n);
    tris.resize(n);
    for (size_t i = 0; i < n; i++) tris[i] = src[order[i]];
  }

  // 가운데 값으로 나눔: 한 번만 만드는 도구라 만드는 속도보다 단순함을 택함
  int32_t split(std::vector<int32_t>& order, const std::vector<V3>& lo, const std::vector<V3>& hi, const std::vector<V3>& mid, int32_t from, int32_t to) {
    Node node;
    node.lo = {1e30f, 1e30f, 1e30f};
    node.hi = {-1e30f, -1e30f, -1e30f};
    V3 clo = node.lo, chi = node.hi;
    for (int32_t i = from; i < to; i++) {
      node.lo = vmin(node.lo, lo[order[i]]);
      node.hi = vmax(node.hi, hi[order[i]]);
      clo = vmin(clo, mid[order[i]]);
      chi = vmax(chi, mid[order[i]]);
    }
    const int32_t id = (int32_t)nodes.size();
    nodes.push_back(node);
    const V3 ext = chi - clo;
    const int ax = ext.x >= ext.y && ext.x >= ext.z ? 0 : ext.y >= ext.z ? 1 : 2;
    if (to - from <= LEAF_TRIS || axis(ext, ax) <= 0.0f) {
      nodes[id].left = -1; nodes[id].right = from; nodes[id].count = to - from;
      return id;
    }
    const int32_t half = (from + to) / 2;
    std::nth_element(order.begin() + from, order.begin() + half, order.begin() + to,
                     [&](int32_t p, int32_t q) { return axis(mid[p], ax) < axis(mid[q], ax); });
    const int32_t l = split(order, lo, hi, mid, from, half);
    const int32_t r = split(order, lo, hi, mid, half, to);
    nodes[id].left = l; nodes[id].right = r; nodes[id].count = 0;
    return id;
  }

  // 가장 가까운 교차 거리 (없으면 maxT 이상)
  float nearest(V3 o, V3 d, float maxT) const {
    if (nodes.empty()) return maxT;
    const V3 inv{1.0f / d.x, 1.0f / d.y, 1.0f / d.z};
    int32_t stack[64];
    int sp = 0;
    stack[sp++] = 0;
    float best = maxT;
    while (sp) {
      const Node& nd = nodes[stack[--sp]];
      float t0 = 0.0f, t1 = best;
      for (int a = 0; a < 3; a++) {
        const float oa = axis(o, a), ia = axis(inv, a);
        float n = (axis(nd.lo, a) - oa) * ia, f = (axis(nd.hi, a) - oa) * ia;
        if (n > f) std::swap(n, f);
        t0 = std::max(t0, n);
        t1 = std::min(t1, f);
      }
      if (t0 > t1) continue;
      if (nd.left < 0) {
        for (int32_t i = nd.right; i < nd.right + nd.count; i++) {
          const Tri& t = tris[i];
          const V3 p = cross(d, t.e2);
          const float det = dot(t.e1, p);
          if (std::fabs(det) < 1e-9f) continue;
          const float idet = 1.0f / det;
          const V3 s = o - t.a;
          const float u = dot(s, p) * idet;
          if (u < 0.0f || u > 1.0f) continue;
          const V3 q = cross(s, t.e1);
          const float v = dot(d, q) * idet;
          if (v < 0.0f || u + v > 1.0f) continue;
          const float dist = dot(t.e2, q) * idet;
          if (dist > 1e-4f && dist < best) best = dist;
        }
      } else if (sp < 62) {
        stack[sp++] = nd.left;
        stack[sp++] = nd.right;
      }
    }
    return best;
  }
};

inline uint32_t hash32(uint32_t x) {
  x ^= x >> 16; x *= 0x7feb352dU; x ^= x >> 15; x *= 0x846ca68bU; x ^= x >> 16;
  return x;
}
inline float unit(uint32_t& s) { s = hash32(s + 0x9e3779b9U); return (s >> 8) * (1.0f / 16777216.0f); }

struct Scene {
  int n = 0;
  float extent = 0;
  std::vector<float> height;
  Bvh bvh;
};

// 한 칸의 가림 정도 0~1: 코사인 가중 반구 표본, 가까운 물체일수록 크게 (REACH 에서 0)
float occlusionAt(const Scene& sc, int px, int pz) {
  const float cell = sc.extent / sc.n;
  const V3 o{(px + 0.5f) * cell - sc.extent * 0.5f, sc.height[(size_t)pz * sc.n + px] + LIFT, (pz + 0.5f) * cell - sc.extent * 0.5f};
  uint32_t seed = hash32((uint32_t)(pz * sc.n + px) * 2654435761U + 17U);
  const float turn = unit(seed) * 6.2831853f; // 칸마다 표본 무늬를 돌려 줄무늬를 없앰
  float sum = 0.0f;
  for (int i = 0; i < RAYS_SIDE; i++) {
    for (int j = 0; j < RAYS_SIDE; j++) {
      const float u = (i + unit(seed)) / RAYS_SIDE, v = (j + unit(seed)) / RAYS_SIDE;
      const float r = std::sqrt(u), phi = v * 6.2831853f + turn;
      const V3 d{r * std::cos(phi), std::sqrt(std::max(1e-4f, 1.0f - u)), r * std::sin(phi)};
      const float t = sc.bvh.nearest(o, d, REACH);
      if (t < REACH) { const float k = t / REACH; sum += 1.0f - k * k; }
    }
  }
  return sum / RAYS;
}

std::vector<float> bake(const Scene& sc) {
  std::vector<float> occ((size_t)sc.n * sc.n);
  std::atomic<int> row{0};
  const unsigned workers = std::max(1u, std::thread::hardware_concurrency());
  std::vector<std::thread> pool;
  for (unsigned w = 0; w < workers; w++) {
    pool.emplace_back([&] {
      for (int z; (z = row.fetch_add(1)) < sc.n;)
        for (int x = 0; x < sc.n; x++) occ[(size_t)z * sc.n + x] = occlusionAt(sc, x, z);
    });
  }
  for (auto& t : pool) t.join();
  // 3×3 부드럽게 (1-2-1): 남은 표본 잡음 제거
  std::vector<float> tmp(occ.size());
  const int n = sc.n;
  for (int pass = 0; pass < 2; pass++) {
    const std::vector<float>& src = pass ? tmp : occ;
    std::vector<float>& dst = pass ? occ : tmp;
    for (int z = 0; z < n; z++)
      for (int x = 0; x < n; x++) {
        const int a = pass ? std::max(z - 1, 0) * n + x : z * n + std::max(x - 1, 0);
        const int b = pass ? std::min(z + 1, n - 1) * n + x : z * n + std::min(x + 1, n - 1);
        dst[(size_t)z * n + x] = (src[a] + 2.0f * src[(size_t)z * n + x] + src[b]) * 0.25f;
      }
  }
  return occ;
}

void addBox(std::vector<float>& soup, V3 lo, V3 hi) {
  const V3 c[8] = {{lo.x, lo.y, lo.z}, {hi.x, lo.y, lo.z}, {hi.x, hi.y, lo.z}, {lo.x, hi.y, lo.z},
                   {lo.x, lo.y, hi.z}, {hi.x, lo.y, hi.z}, {hi.x, hi.y, hi.z}, {lo.x, hi.y, hi.z}};
  const int f[12][3] = {{0, 1, 2}, {0, 2, 3}, {4, 6, 5}, {4, 7, 6}, {0, 4, 5}, {0, 5, 1},
                        {3, 2, 6}, {3, 6, 7}, {0, 3, 7}, {0, 7, 4}, {1, 5, 6}, {1, 6, 2}};
  for (auto& t : f) for (int k : t) { soup.push_back(c[k].x); soup.push_back(c[k].y); soup.push_back(c[k].z); }
}

// 스스로 점검: 상자 하나가 놓인 평지. 빈 땅은 안 가려지고, 벽 바로 옆은 뚜렷이, 멀어질수록 덜 가려져야 함
int selftest() {
  Scene sc;
  sc.n = 64; sc.extent = 32.0f; // 한 칸 0.5m
  sc.height.assign((size_t)sc.n * sc.n, 0.0f);
  std::vector<float> soup;
  addBox(soup, {-2.0f, 0.0f, -2.0f}, {2.0f, 4.0f, 2.0f});
  sc.bvh.build(soup);
  const std::vector<float> occ = bake(sc);
  const auto at = [&](float x, float z) { return occ[(size_t)((z + 16.0f) / 0.5f) * sc.n + (size_t)((x + 16.0f) / 0.5f)]; };
  const float open = at(-14.0f, -14.0f), beside = at(2.3f, 0.0f), near = at(4.0f, 0.0f), far = at(7.0f, 0.0f), other = at(-2.3f, 0.0f);
  int bad = 0;
  const auto check = [&](bool ok, const char* what) { std::printf("  %s %s\n", ok ? "ok  " : "FAIL", what); if (!ok) bad++; };
  std::printf("selftest: open %.3f beside %.3f near %.3f far %.3f other-side %.3f\n", open, beside, near, far, other);
  check(open == 0.0f, "빈 땅은 가려지지 않음");
  check(beside > 0.3f && beside < 0.5f, "높은 벽 바로 옆은 하늘의 절반 가까이 가려짐");
  check(beside > near && near > far, "벽에서 멀어질수록 덜 가려짐");
  check(far < 0.05f, "닿는 거리(6m) 가까이에서는 거의 0");
  check(std::fabs(beside - other) < 0.05f, "반대쪽 벽도 같은 정도");
  return bad ? 1 : 0;
}

bool readAll(std::FILE* f, void* dst, size_t bytes) { return std::fread(dst, 1, bytes, f) == bytes; }

} // namespace

int main(int argc, char** argv) {
  if (argc == 2 && !std::strcmp(argv[1], "--selftest")) return selftest();
  if (argc != 3) { std::fprintf(stderr, "usage: ground_ao <scene.bin> <out.raw> | --selftest\n"); return 2; }
  std::FILE* f = std::fopen(argv[1], "rb");
  if (!f) { std::fprintf(stderr, "cannot open %s\n", argv[1]); return 2; }
  char magic[4];
  int32_t n = 0, count = 0;
  float extent = 0;
  if (!readAll(f, magic, 4) || std::memcmp(magic, "UGAO", 4) || !readAll(f, &n, 4) || !readAll(f, &extent, 4) || !readAll(f, &count, 4)
      || n < 2 || n > 8192 || count < 0 || !(extent > 0)) {
    std::fprintf(stderr, "bad header\n"); return 2;
  }
  Scene sc;
  sc.n = n; sc.extent = extent;
  sc.height.resize((size_t)n * n);
  std::vector<float> soup((size_t)count * 9);
  if (!readAll(f, sc.height.data(), sc.height.size() * 4) || !readAll(f, soup.data(), soup.size() * 4)) { std::fprintf(stderr, "short file\n"); return 2; }
  std::fclose(f);
  sc.bvh.build(soup);
  const std::vector<float> occ = bake(sc);
  std::vector<uint8_t> out(occ.size());
  double total = 0;
  for (size_t i = 0; i < occ.size(); i++) { out[i] = (uint8_t)std::lround(std::clamp(occ[i], 0.0f, 1.0f) * 255.0f); total += occ[i]; }
  std::FILE* o = std::fopen(argv[2], "wb");
  if (!o || std::fwrite(out.data(), 1, out.size(), o) != out.size()) { std::fprintf(stderr, "cannot write %s\n", argv[2]); return 2; }
  std::fclose(o);
  std::printf("ground_ao: %dx%d, %d triangles, %zu nodes, mean occlusion %.4f\n", n, n, count, sc.bvh.nodes.size(), total / occ.size());
  return 0;
}
