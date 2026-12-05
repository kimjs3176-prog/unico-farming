"""
캐릭터 몸 메시(유니코·주민)의 주변 가림(AO)을 Blender Cycles 로 정점마다 굽는다.
scripts/lib/ao_bake.mjs 가 부름 — 혼자 쓸 일은 없음.

    python3 blender/bake_ao.py <입력.bin> <출력.bin> [거리 m] [샘플 수]

입력 (리틀엔디언): u32 정점 수 n · u32 삼각형 수 t · u32 그룹 수 g
                   · f32 위치 n×3 · u32 인덱스 t×3 · u8 그룹 n (정점마다 0..g-1)
출력: f32 AO n (1 = 트인 곳, 0 = 완전히 가려진 곳)

그룹마다 따로 굽는다 (그룹끼리는 서로 가리지 않음): 팔은 몸과 따로 뽑는 닫힌 덩어리라
몸 속에 묻힌 팔 뿌리가 까맣게 구워지면 팔을 들 때 어깨에 검은 얼룩이 드러난다.
Cycles 시드 고정 → 같은 입력이면 같은 출력.
"""
import struct
import sys

import bpy
import numpy as np


def read_input(path):
    with open(path, "rb") as f:
        buf = f.read()
    n, t, g = struct.unpack_from("<3I", buf, 0)
    o = 12
    pos = np.frombuffer(buf, dtype="<f4", count=n * 3, offset=o).reshape(n, 3); o += n * 12
    idx = np.frombuffer(buf, dtype="<u4", count=t * 3, offset=o).reshape(t, 3); o += t * 12
    grp = np.frombuffer(buf, dtype="u1", count=n, offset=o)
    return pos, idx, grp, g


def setup_scene(distance, samples):
    bpy.ops.wm.read_factory_settings(use_empty=True)
    sc = bpy.context.scene
    sc.render.engine = "CYCLES"
    sc.cycles.device = "CPU"
    sc.cycles.samples = samples
    sc.cycles.seed = 0
    sc.cycles.use_denoising = False
    if sc.world is None:
        sc.world = bpy.data.worlds.new("World")
    sc.world.light_settings.distance = distance
    return sc


def bake_group(pos, tris):
    """pos (m×3, 게임 좌표 y 위) · tris (k×3) → AO (m,)"""
    me = bpy.data.meshes.new("ao")
    # 게임 y-위 → Blender z-위 (AO 는 회전에 상관없지만 법선 방향을 맞춰 둠)
    v = np.stack([pos[:, 0], -pos[:, 2], pos[:, 1]], axis=1).astype(np.float32)
    me.vertices.add(len(v))
    me.vertices.foreach_set("co", v.ravel())
    me.loops.add(len(tris) * 3)
    me.loops.foreach_set("vertex_index", tris.astype(np.int32).ravel())
    me.polygons.add(len(tris))
    me.polygons.foreach_set("loop_start", np.arange(0, len(tris) * 3, 3, dtype=np.int32))
    me.polygons.foreach_set("use_smooth", np.ones(len(tris), dtype=bool))
    me.update(calc_edges=True)
    me.validate()
    attr = me.color_attributes.new("ao", "FLOAT_COLOR", "POINT")
    me.color_attributes.active_color = attr
    ob = bpy.data.objects.new("ao", me)
    bpy.context.scene.collection.objects.link(ob)
    mat = bpy.data.materials.new("ao")
    me.materials.append(mat)
    for o in bpy.context.scene.objects:
        o.select_set(o == ob)
    bpy.context.view_layer.objects.active = ob
    bpy.ops.object.bake(type="AO", target="VERTEX_COLORS")
    col = np.empty(len(v) * 4, dtype=np.float32)
    attr.data.foreach_get("color", col)
    bpy.data.objects.remove(ob)
    bpy.data.meshes.remove(me)
    return col.reshape(-1, 4)[:, 0]


def main(src, dst, distance=0.15, samples=64):
    pos, idx, grp, g = read_input(src)
    setup_scene(distance, samples)
    ao = np.ones(len(pos), dtype=np.float32)
    for k in range(g):
        keep = grp == k
        if not keep.any():
            continue
        tri = idx[keep[idx].all(axis=1)]
        remap = np.full(len(pos), -1, dtype=np.int64)
        ids = np.nonzero(keep)[0]
        remap[ids] = np.arange(len(ids))
        ao[ids] = bake_group(pos[ids], remap[tri])
    with open(dst, "wb") as f:
        f.write(np.clip(ao, 0, 1).astype("<f4").tobytes())


if __name__ == "__main__":
    a = sys.argv[sys.argv.index("--") + 1:] if "--" in sys.argv else sys.argv[1:]
    main(a[0], a[1], *(float(x) for x in a[2:3]), *(int(x) for x in a[3:4]))
