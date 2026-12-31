"""모델 표면 음영(주변광 가림)을 정점마다 굽기 — Blender(Cycles)로 계산만 하고, 결과는 숫자로 내보냄.

    python blender/bake_vertex_ao.py <in.glb> <out.json>      (bpy 모듈이 있는 파이썬, 또는 blender -b -P ... -- in out)

scripts/bake-vertex-ao.mjs 가 부름: 압축을 푼 GLB 를 받아, 맨 위 노드(모델 하나)마다 따로
(다른 모델은 가리고) 자기 부품끼리 서로 가리는 정도를 정점 색으로 구운 뒤 [x, y, z, 밝기] 목록으로 씀.
모델 파일 자체는 이 스크립트가 다시 쓰지 않음 (좌표·이름·재질이 바뀌지 않게, 색만 node 쪽에서 붙임).
"""
import json
import sys

import bpy

SAMPLES = 96       # 정점마다 쏘는 광선 수
DISTANCE = 1.6     # 이보다 먼 면은 가리지 않는 것으로 (m): 나무 한 그루 안의 가지·잎 사이 거리


def main(src, dst):
    bpy.ops.wm.read_factory_settings(use_empty=True)
    bpy.ops.import_scene.gltf(filepath=src)
    scene = bpy.context.scene
    scene.render.engine = 'CYCLES'
    scene.cycles.device = 'CPU'
    scene.cycles.samples = SAMPLES
    scene.cycles.use_denoising = False
    scene.render.bake.target = 'VERTEX_COLORS'
    if scene.world is None:
        scene.world = bpy.data.worlds.new('World')
    scene.world.light_settings.distance = DISTANCE

    roots = [o for o in scene.objects if o.parent is None]
    tree = {r.name: [o for o in scene.objects if o == r or _root(o) == r] for r in roots}
    for o in scene.objects:
        o.hide_render = True
    out = {}
    for root in roots:
        group = tree[root.name]
        for o in group:
            o.hide_render = False
        points = []
        for o in group:
            if o.type != 'MESH' or not o.data.polygons:
                continue
            mesh = o.data
            layer = mesh.color_attributes.new('AO', 'FLOAT_COLOR', 'CORNER')
            mesh.color_attributes.active_color = layer
            mesh.color_attributes.render_color_index = mesh.color_attributes.find('AO')
            bpy.ops.object.select_all(action='DESELECT')
            o.select_set(True)
            bpy.context.view_layer.objects.active = o
            bpy.ops.object.bake(type='AO')
            total = [0.0] * len(mesh.vertices)
            count = [0] * len(mesh.vertices)
            data = mesh.color_attributes['AO'].data
            for loop in mesh.loops:
                total[loop.vertex_index] += data[loop.index].color[0]
                count[loop.vertex_index] += 1
            world = o.matrix_world
            for v in mesh.vertices:
                if not count[v.index]:
                    continue
                p = world @ v.co
                # Blender(Z 위) → glTF(Y 위): (x, y, z) → (x, z, -y)
                points.append([round(p.x, 5), round(p.z, 5), round(-p.y, 5), round(total[v.index] / count[v.index], 4)])
        for o in group:
            o.hide_render = True
        out[root.name] = points
        print(f'  {root.name}: {len(points)} verts', flush=True)
    with open(dst, 'w') as f:
        json.dump(out, f)


def _root(o):
    while o.parent is not None:
        o = o.parent
    return o


if __name__ == '__main__':
    args = sys.argv[sys.argv.index('--') + 1:] if '--' in sys.argv else sys.argv[1:]
    main(args[0], args[1])
