"""
3D 动效素材：程序化场景预设，直接渲染成循环 MP4。

用法：
    blender -b -P blender/plates.py -- --preset orbit-rings --out output/3d/orbit-rings.mp4
    blender -b -P blender/plates.py -- --preset dust-field --out ... --frames 96 --res 720

设计原则（与 style-cards.md 一致）：
  - 每个预设自包含，不依赖任何外部模型/贴图
  - 输出竖屏，默认 3 秒循环（72 帧 @24fps）
  - 全部用 EEVEE，采样数压到 24，保证可批量出片
  - 运动只有相机与少量自转，方便当"背景板"叠字
"""

import argparse
import math
import os
import sys

import bpy


def parse_args():
    argv = sys.argv
    argv = argv[argv.index('--') + 1:] if '--' in argv else []
    parser = argparse.ArgumentParser()
    parser.add_argument('--preset', default='orbit-rings')
    parser.add_argument('--out', default='')
    parser.add_argument('--frames', type=int, default=72)
    parser.add_argument('--res', type=int, default=720)
    parser.add_argument('--fps', type=int, default=24)
    parser.add_argument('--still', action='store_true')
    parser.add_argument('--frame', type=int, default=24)
    return parser.parse_args(argv)


def reset_scene():
    bpy.ops.wm.read_factory_settings(use_empty=True)
    scene = bpy.context.scene
    scene.render.engine = 'BLENDER_EEVEE_NEXT'
    scene.eevee.taa_render_samples = 24
    scene.render.film_transparent = False
    scene.view_settings.view_transform = 'Filmic'
    scene.view_settings.look = 'Medium High Contrast'
    return scene


def setup_render(scene, args):
    res = args.res
    # H.264 要求宽高都是偶数，否则渲染直接报错
    width = round(res * 9 / 16 / 2) * 2
    scene.render.resolution_x = width
    scene.render.resolution_y = res
    scene.render.resolution_percentage = 100
    scene.render.fps = args.fps
    scene.frame_start = 1
    scene.frame_end = args.frames
    scene.render.image_settings.file_format = 'FFMPEG'
    scene.render.ffmpeg.format = 'MPEG4'
    scene.render.ffmpeg.codec = 'H264'
    scene.render.ffmpeg.constant_rate_factor = 'HIGH'
    scene.render.ffmpeg.ffmpeg_preset = 'GOOD'
    scene.render.filepath = args.out or '//plate.mp4'


def world_color(color):
    world = bpy.data.worlds.new('World')
    world.use_nodes = True
    bg = world.node_tree.nodes['Background']
    bg.inputs[0].default_value = color
    bg.inputs[1].default_value = 1.0
    bpy.context.scene.world = world


def add_area_light(name, location, energy, size, color=(1, 1, 1)):
    data = bpy.data.lights.new(name, 'AREA')
    data.energy = energy
    data.size = size
    data.color = color
    obj = bpy.data.objects.new(name, data)
    obj.location = location
    bpy.context.collection.objects.link(obj)
    return obj


def emissive(name, color, strength=3.0):
    mat = bpy.data.materials.new(name)
    mat.use_nodes = True
    nodes = mat.node_tree.nodes
    nodes.clear()
    out = nodes.new('ShaderNodeOutputMaterial')
    emit = nodes.new('ShaderNodeEmission')
    emit.inputs[0].default_value = color
    emit.inputs[1].default_value = strength
    mat.node_tree.links.new(emit.outputs[0], out.inputs[0])
    return mat


def metal(name, color, roughness=0.25):
    mat = bpy.data.materials.new(name)
    mat.use_nodes = True
    bsdf = mat.node_tree.nodes['Principled BSDF']
    bsdf.inputs['Base Color'].default_value = color
    bsdf.inputs['Metallic'].default_value = 1.0
    bsdf.inputs['Roughness'].default_value = roughness
    return mat


def camera_at(location, look_at=(0, 0, 0), lens=50):
    """相机 + 一个空物体作为跟踪目标，用 TRACK_TO 约束保证永远看向目标。"""
    target = bpy.data.objects.new('CamTarget', None)
    target.location = look_at
    bpy.context.collection.objects.link(target)

    cam_data = bpy.data.cameras.new('Camera')
    cam_data.lens = lens
    cam_data.clip_start = 0.05
    cam_data.clip_end = 200
    cam = bpy.data.objects.new('Camera', cam_data)
    cam.location = location
    bpy.context.collection.objects.link(cam)

    constraint = cam.constraints.new('TRACK_TO')
    constraint.target = target
    constraint.track_axis = 'TRACK_NEGATIVE_Z'
    constraint.up_axis = 'UP_Y'
    bpy.context.scene.camera = cam
    return cam


def keyframe_orbit(cam, radius, z, frames, start_angle=0.0, turns=0.25):
    for f in (1, frames):
        t = (f - 1) / max(1, frames - 1)
        angle = start_angle + turns * 2 * math.pi * t
        cam.location = (math.cos(angle) * radius, math.sin(angle) * radius, z)
        cam.keyframe_insert('location', frame=f)


def keyframe_dolly(cam, near, far, frames, z=1.6):
    for f in (1, frames):
        t = (f - 1) / max(1, frames - 1)
        y = near + (far - near) * t
        cam.location = (0, -y, z)
        cam.keyframe_insert('location', frame=f)


def spin(obj, frames, turns=0.5, axis='Z'):
    idx = {'X': 0, 'Y': 1, 'Z': 2}[axis]
    obj.rotation_euler[idx] = 0
    obj.keyframe_insert('rotation_euler', index=idx, frame=1)
    obj.rotation_euler[idx] = turns * 2 * math.pi
    obj.keyframe_insert('rotation_euler', index=idx, frame=frames)


# ───────────────────────── 预设 ─────────────────────────

def preset_orbit_rings(args, scene):
    """三枚金属环 + 暖冷对置光，相机绕行。"""
    world_color((0.012, 0.016, 0.03, 1))
    add_area_light('key', (2.2, -2.4, 2.6), 320, 2.2, (1.0, 0.72, 0.45))
    add_area_light('fill', (-2.6, -1.4, 1.4), 160, 2.4, (0.35, 0.62, 1.0))
    rim = add_area_light('rim', (0, 3.2, 2.2), 240, 1.8, (0.55, 0.8, 1.0))

    for i, (radius, thick, tilt) in enumerate([(0.95, 0.085, 0.0), (0.72, 0.055, 0.5), (1.18, 0.045, -0.4)]):
        bpy.ops.mesh.primitive_torus_add(
            major_radius=radius, minor_radius=thick,
            major_segments=64, minor_segments=16,
            location=(0, 0, 0), rotation=(tilt, tilt * 0.6, 0),
        )
        ring = bpy.context.object
        ring.name = f'Ring{i}'
        ring.data.materials.append(metal(f'RingMat{i}', (0.55, 0.6, 0.72, 1), 0.18 + i * 0.05))
        spin(ring, args.frames, turns=0.16 + i * 0.07, axis='Y' if i % 2 else 'Z')

    bpy.ops.mesh.primitive_ico_sphere_add(subdivisions=3, radius=0.42, location=(0, 0, 0))
    core = bpy.context.object
    core.data.materials.append(emissive('CoreGlow', (0.35, 0.85, 1.0, 1), 2.6))
    spin(core, args.frames, turns=0.3, axis='X')

    cam = camera_at((0, -4.6, 1.35), lens=50)
    keyframe_orbit(cam, radius=4.6, z=1.35, frames=args.frames, turns=0.22)


def preset_dust_field(args, scene):
    """体积尘场 + 单一平行光，相机缓推。"""
    world_color((0.008, 0.009, 0.014, 1))
    sun = bpy.data.lights.new('Sun', 'SUN')
    sun.energy = 6.0
    sun.color = (1.0, 0.66, 0.36)
    sun_obj = bpy.data.objects.new('Sun', sun)
    sun_obj.rotation_euler = (math.radians(62), 0, math.radians(28))
    bpy.context.collection.objects.link(sun_obj)

    import random
    random.seed(7)
    for i in range(320):
        x = random.uniform(-3.4, 3.4)
        y = random.uniform(-3.4, 3.4)
        z = random.uniform(-1.6, 1.9)
        r = random.uniform(0.006, 0.022)
        bpy.ops.mesh.primitive_uv_sphere_add(segments=8, ring_count=6, radius=r, location=(x, y, z))
        dot = bpy.context.object
        shade = random.uniform(0.5, 1.0)
        dot.data.materials.append(emissive(f'Dust{i}', (1.0 * shade, 0.78 * shade, 0.5 * shade, 1), 2.2))

    cam = camera_at((0, -3.4, 0.6), lens=58)
    keyframe_dolly(cam, near=3.4, far=2.3, frames=args.frames, z=0.6)


def preset_wire_tunnel(args, scene):
    """线框隧道：立方体阵列加 Wireframe 修改器，相机前推。"""
    world_color((0.004, 0.006, 0.012, 1))
    add_area_light('key', (0, -1.2, 2.4), 200, 2.0, (0.4, 0.8, 1.0))

    for i in range(13):
        z = -i * 0.9
        size = 1.9 - i * 0.06
        bpy.ops.mesh.primitive_cube_add(size=size, location=(0, 0, z))
        cube = bpy.context.object
        cube.name = f'Frame{i}'
        cube.data.materials.append(emissive(f'Wire{i}', (0.22, 0.82, 1.0, 1), 2.6))
        mod = cube.modifiers.new('wire', 'WIREFRAME')
        mod.thickness = 0.018
        mod.use_even_offset = True
        cube.keyframe_insert('rotation_euler', frame=1)
        cube.rotation_euler[2] = math.radians(5 if i % 2 else -5)
        cube.keyframe_insert('rotation_euler', frame=args.frames)

    bpy.ops.mesh.primitive_plane_add(size=1.6, location=(0, 0, -12.2))
    glow = bpy.context.object
    glow.data.materials.append(emissive('TunnelGlow', (0.3, 0.9, 1.0, 1), 4.0))

    cam = camera_at((0, 0, 2.2), lens=68)
    for f in (1, args.frames):
        t = (f - 1) / max(1, args.frames - 1)
        cam.location = (0, 0, 2.2 - 0.9 * t)
        cam.keyframe_insert('location', frame=f)


PRESETS = {
    'orbit-rings': preset_orbit_rings,
    'dust-field': preset_dust_field,
    'wire-tunnel': preset_wire_tunnel,
}


def main():
    args = parse_args()
    if args.preset not in PRESETS:
        raise SystemExit(f'未知预设：{args.preset}，可选：{", ".join(PRESETS)}')
    scene = reset_scene()
    setup_render(scene, args)
    PRESETS[args.preset](args, scene)
    os.makedirs(os.path.dirname(os.path.abspath(args.out)) or '.', exist_ok=True)
    if args.still:
        scene.render.image_settings.file_format = 'PNG'
        scene.frame_set(args.frame)
        scene.render.filepath = args.out
        bpy.ops.render.render(write_still=True)
    else:
        bpy.ops.render.render(animation=True)


if __name__ == '__main__':
    main()
