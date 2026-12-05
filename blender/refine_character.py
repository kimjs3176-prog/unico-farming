"""
캐릭터 몸 메시를 Blender 로 다듬는다 — scripts/lib/blender_refine.mjs 가 부름 (혼자 쓸 일은 없음).

    python3 blender/refine_character.py <입력.bin> <출력.bin> <목표 사각면 수> <세분 단계>

하는 일 (12-05, 사용자 "팔·손 / 목·머리 연결 / 말랑한 덩어리 / 움직일 때 어색함"):
 1. SDF 로 뽑은 한 덩어리 몸(팔까지 이어짐)을 QuadriFlow 로 고른 사각면으로 다시 짠다 (리메시)
 2. 세분(Subdivision Surface)으로 매끈하게 → 원본 표면에 붙여(Shrinkwrap) 모양을 지킴
 3. 색 슬롯 가중치를 원본에서 가장 가까운 면의 무게중심 보간으로 옮김
 4. 뼈대를 만들어 자동 웨이트(뼈 열 확산)로 몸에 붙임 → 어깨·목·엉덩이가 부드럽게 휨

입력 (리틀엔디언): u32 n · u32 t · u32 뼈 수 b · u32 슬롯 수 s
   · 뼈 b 개: 이름 32바이트(UTF-8, 0 채움) · i32 부모(-1) · f32 머리 3 · f32 꼬리 3
   · f32 위치 n×3 · u32 인덱스 t×3 · f32 슬롯 n×s
출력: u32 n · u32 t · f32 위치 n×3 · f32 법선 n×3 · u32 인덱스 t×3 · u8 뼈 n×4 · f32 가중치 n×4 · f32 슬롯 n×s
좌표는 게임 좌표(y 위) 그대로 주고받는다 (안에서만 Blender z 위로 바꿈).
"""
import struct
import sys

import bpy  # noqa: I001 — bpy 를 먼저 (pip bpy 모듈은 bmesh·mathutils 를 bpy 가 올린 뒤에야 찾음)
import bmesh
import numpy as np
from mathutils import Vector
from mathutils.bvhtree import BVHTree


# 자동 웨이트 고르기 (세기, 반복) — 팔을 들 때 겨드랑이 살 접힘 줄이기
WEIGHT_SMOOTH = (0.5, 6)

# 복셀 리메시 크기(m): 캐릭터 키 1.8 m 에서 귀·발굽 끝까지 남는 굵기
VOXEL = 0.008


def to_b(p):
    """게임(y 위) → Blender(z 위)"""
    return np.stack([p[:, 0], -p[:, 2], p[:, 1]], axis=1)


def to_g(p):
    return np.stack([p[:, 0], p[:, 2], -p[:, 1]], axis=1)


def read_input(path):
    with open(path, "rb") as f:
        buf = f.read()
    n, t, b, s = struct.unpack_from("<4I", buf, 0)
    o = 16
    bones = []
    for _ in range(b):
        name = buf[o:o + 32].split(b"\0")[0].decode(); o += 32
        parent, = struct.unpack_from("<i", buf, o); o += 4
        hx = struct.unpack_from("<6f", buf, o); o += 24
        bones.append((name, parent, hx[:3], hx[3:]))
    pos = np.frombuffer(buf, "<f4", n * 3, o).reshape(n, 3).astype(np.float64); o += n * 12
    idx = np.frombuffer(buf, "<u4", t * 3, o).reshape(t, 3).astype(np.int64); o += t * 12
    slots = np.frombuffer(buf, "<f4", n * s, o).reshape(n, s).astype(np.float64)
    return bones, pos, idx, slots


def make_mesh(name, verts, tris):
    me = bpy.data.meshes.new(name)
    me.from_pydata(verts.tolist(), [], tris.tolist())
    me.update()
    ob = bpy.data.objects.new(name, me)
    bpy.context.scene.collection.objects.link(ob)
    return ob


def activate(ob):
    for o in bpy.context.scene.objects:
        o.select_set(False)
    ob.select_set(True)
    bpy.context.view_layer.objects.active = ob


def apply_mod(ob, kind, **kw):
    activate(ob)
    m = ob.modifiers.new(kind.lower(), kind)
    for k, v in kw.items():
        setattr(m, k, v)
    bpy.ops.object.modifier_apply(modifier=m.name)


def clean_manifold(ob):
    """QuadriFlow 입력 정리: 가장 큰 덩어리만 남기고, 비다양체 모서리를 지우고, 면 방향을 바깥으로 맞춤"""
    bm = bmesh.new()
    bm.from_mesh(ob.data)
    # 연결 덩어리 중 가장 큰 것만 (복셀 리메시가 남긴 작은 조각·안쪽 빈 공간 껍질 제거)
    seen, parts = set(), []
    for f in bm.faces:
        if f.index in seen:
            continue
        stack, part = [f], []
        seen.add(f.index)
        while stack:
            g = stack.pop(); part.append(g)
            for e in g.edges:
                for h in e.link_faces:
                    if h.index not in seen:
                        seen.add(h.index); stack.append(h)
        parts.append(part)
    parts.sort(key=len, reverse=True)
    drop = [f for part in parts[1:] for f in part]
    bmesh.ops.delete(bm, geom=drop, context="FACES")
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces[:])
    bad = sum(1 for e in bm.edges if not e.is_manifold)
    badv = [v for v in bm.verts if not v.is_manifold]
    print(f"refine: 덩어리 {len(parts)}개 중 1개 남김, 비다양체 모서리 {bad} 꼭짓점 {len(badv)}", file=sys.stderr)
    bm.to_mesh(ob.data)
    bm.free()
    ob.data.update()


def triangulate(ob):
    bm = bmesh.new()
    bm.from_mesh(ob.data)
    bmesh.ops.triangulate(bm, faces=bm.faces[:])
    bm.to_mesh(ob.data)
    bm.free()
    ob.data.update()


def transfer_slots(src_pos, src_tris, src_slots, dst_pos):
    """dst 정점마다 원본 표면에서 가장 가까운 점 → 그 삼각형의 무게중심 보간 슬롯"""
    tree = BVHTree.FromPolygons([Vector(v) for v in src_pos], src_tris.tolist())
    out = np.zeros((len(dst_pos), src_slots.shape[1]))
    for i, p in enumerate(dst_pos):
        loc, _, fi, _ = tree.find_nearest(Vector(p))
        a, b, c = (src_pos[k] for k in src_tris[fi])
        v0, v1, v2 = b - a, c - a, np.array(loc) - a
        d00, d01, d11 = v0 @ v0, v0 @ v1, v1 @ v1
        d20, d21 = v2 @ v0, v2 @ v1
        den = d00 * d11 - d01 * d01 or 1e-12
        w1 = (d11 * d20 - d01 * d21) / den
        w2 = (d00 * d21 - d01 * d20) / den
        w = np.clip([1 - w1 - w2, w1, w2], 0, 1)
        w /= w.sum() or 1
        out[i] = w @ src_slots[src_tris[fi]]
    return out


def main(src_path, dst_path, target_faces=4000, subdiv=1):
    bones, pos, idx, slots = read_input(src_path)
    bpy.ops.wm.read_factory_settings(use_empty=True)
    src_b = to_b(pos)
    src = make_mesh("src", src_b, idx)
    work = make_mesh("work", src_b, idx)

    # 1. 리메시: 고른 사각면 (좌우 대칭 — 캐릭터는 x 축 대칭)
    activate(work)
    # Surface Nets 결과는 비다양체 모서리가 조금 있어 QuadriFlow 가 거절함 → 먼저 복셀 리메시로 닫힌 다양체로
    work.data.remesh_voxel_size = VOXEL
    bpy.ops.object.voxel_remesh()
    clean_manifold(work)
    # QuadriFlow 는 면이 많은(약 1만 개 넘는) 복셀 메시를 다양체가 아니라며 거절함 (bpy 5.3) → 먼저 줄임.
    # 모양은 마지막 Shrinkwrap 으로 원본 표면에 다시 붙으므로 여기서 잃는 것은 면 흐름뿐
    ratio = min(1.0, target_faces * 2 / max(1, len(work.data.polygons)))
    if ratio < 1:
        apply_mod(work, "DECIMATE", ratio=ratio)
        activate(work)
    ret = bpy.ops.object.quadriflow_remesh(use_mesh_symmetry=True, use_preserve_sharp=False, use_preserve_boundary=False,
                                     smooth_normals=True, mode="FACES", target_faces=int(target_faces), seed=0)
    print(f"refine: 원본 {len(src.data.polygons)}면 → QuadriFlow {len(work.data.polygons)}면 {ret}", file=sys.stderr)
    if len(work.data.polygons) > target_faces * 1.5:
        raise SystemExit("QuadriFlow 가 리메시하지 못함 (목표보다 면이 훨씬 많음)")
    # 2. 세분 → 원본 표면에 붙이기
    if subdiv > 0:
        apply_mod(work, "SUBSURF", levels=int(subdiv), render_levels=int(subdiv))
    apply_mod(work, "SHRINKWRAP", target=src, wrap_method="NEAREST_SURFACEPOINT")
    triangulate(work)

    # 3. 뼈대 + 자동 웨이트
    arm_data = bpy.data.armatures.new("rig")
    rig = bpy.data.objects.new("rig", arm_data)
    bpy.context.scene.collection.objects.link(rig)
    activate(rig)
    bpy.ops.object.mode_set(mode="EDIT")
    eb = []
    for name, parent, head, tail in bones:
        e = arm_data.edit_bones.new(name)
        e.head = Vector(to_b(np.array([head]))[0])
        e.tail = Vector(to_b(np.array([tail]))[0])
        eb.append(e)
    for (name, parent, _, _), e in zip(bones, eb):
        if parent >= 0:
            e.parent = eb[parent]
    bpy.ops.object.mode_set(mode="OBJECT")
    for o in bpy.context.scene.objects:
        o.select_set(o in (work, rig))
    bpy.context.view_layer.objects.active = rig
    bpy.ops.object.parent_set(type="ARMATURE_AUTO")
    # 뼈 열 웨이트는 겨드랑이에서 경계가 급해 팔을 들면 살이 접힘 → 모든 뼈 웨이트를 이웃과 고르게
    activate(work)
    bpy.ops.object.mode_set(mode="EDIT")
    bpy.ops.mesh.select_all(action="SELECT")
    bpy.ops.object.vertex_group_smooth(group_select_mode="ALL", factor=WEIGHT_SMOOTH[0], repeat=WEIGHT_SMOOTH[1])
    bpy.ops.object.mode_set(mode="OBJECT")

    me = work.data
    n = len(me.vertices)
    P = np.empty(n * 3); me.vertices.foreach_get("co", P); P = P.reshape(n, 3)
    tris = np.empty(len(me.polygons) * 3, dtype=np.int64); me.polygons.foreach_get("vertices", tris)
    N = np.empty(n * 3); me.vertices.foreach_get("normal", N); N = N.reshape(n, 3)
    names = [b[0] for b in bones]
    gi = {g.index: names.index(g.name) for g in work.vertex_groups if g.name in names}
    W = np.zeros((n, len(bones)))
    for v in me.vertices:
        for g in v.groups:
            if g.group in gi:
                W[v.index, gi[g.group]] = g.weight
    # 가중치가 하나도 없는 정점(뼈 열이 못 닿음)은 가장 가까운 뼈 하나
    heads = to_b(np.array([b[2] for b in bones])); tails = to_b(np.array([b[3] for b in bones]))
    for i in np.nonzero(W.sum(1) <= 1e-6)[0]:
        d = [seg_dist(P[i], heads[k], tails[k]) for k in range(len(bones))]
        W[i, int(np.argmin(d))] = 1
    top = np.argsort(-W, axis=1)[:, :4]
    tw = np.take_along_axis(W, top, axis=1)
    tw /= tw.sum(1, keepdims=True)
    top[tw <= 0] = 0

    out_slots = transfer_slots(src_b, idx, slots, P)
    Pg, Ng = to_g(P), to_g(N)
    with open(dst_path, "wb") as f:
        f.write(struct.pack("<2I", n, len(tris) // 3))
        f.write(Pg.astype("<f4").tobytes())
        f.write(Ng.astype("<f4").tobytes())
        f.write(tris.astype("<u4").tobytes())
        f.write(top.astype("u1").tobytes())
        f.write(tw.astype("<f4").tobytes())
        f.write(out_slots.astype("<f4").tobytes())


def seg_dist(p, a, b):
    ab = b - a
    t = np.clip((p - a) @ ab / (ab @ ab or 1), 0, 1)
    return np.linalg.norm(p - (a + ab * t))


if __name__ == "__main__":
    a = sys.argv[sys.argv.index("--") + 1:] if "--" in sys.argv else sys.argv[1:]
    main(a[0], a[1], *(int(x) for x in a[2:4]))
