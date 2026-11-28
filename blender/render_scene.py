"""Render declarative geometry and animation with Blender 4.5+."""

import argparse
import json
import math
import os
from pathlib import Path
import sys
import traceback

import bpy
from mathutils import Vector


def linear_color(value):
    """Convert an upstream-validated sRGB hex color to Blender linear RGBA."""
    text = value.lstrip("#")
    if len(text) == 3:
        text = "".join(character * 2 for character in text)
    channels = [int(text[index:index + 2], 16) / 255.0 for index in (0, 2, 4)]
    return tuple(
        channel / 12.92 if channel <= 0.04045
        else ((channel + 0.055) / 1.055) ** 2.4
        for channel in channels
    ) + (1.0,)


def tint(color, factor):
    return tuple(min(1.0, max(0.0, channel * factor)) for channel in color[:3]) + (1.0,)


def color_ramp(nodes, stops):
    node = nodes.new("ShaderNodeValToRGB")
    ramp = node.color_ramp
    ramp.interpolation = "LINEAR"
    for index, (position, color) in enumerate(stops):
        element = ramp.elements[index] if index < 2 else ramp.elements.new(position)
        element.position = position
        element.color = color
    return node


def noise(nodes, links, coordinates, scale, detail=3.0, roughness=0.65):
    node = nodes.new("ShaderNodeTexNoise")
    node.noise_dimensions = "3D"
    node.inputs["Scale"].default_value = scale
    node.inputs["Detail"].default_value = detail
    node.inputs["Roughness"].default_value = roughness
    links.new(coordinates, node.inputs["Vector"])
    return node


def earth_surface(nodes, links, shader, coordinates, base):
    continents = noise(nodes, links, coordinates, 4.3, 5.0, 0.68)
    continents.inputs["Distortion"].default_value = 0.22
    palette = color_ramp(nodes, [
        (0.25, tint(base, 0.22)),
        (0.48, tint(base, 0.85)),
        (0.515, linear_color("#27969a")),
        (0.535, linear_color("#7c9460")),
        (0.58, linear_color("#365c38")),
        (0.68, linear_color("#978964")),
        (0.80, linear_color("#d6d7c9")),
    ])
    links.new(continents.outputs["Fac"], palette.inputs["Fac"])

    # Generated coordinates stay attached to the mesh while it orbits/spins.
    separate = nodes.new("ShaderNodeSeparateXYZ")
    links.new(coordinates, separate.inputs["Vector"])
    latitude = nodes.new("ShaderNodeMath")
    latitude.operation = "SUBTRACT"
    latitude.inputs[1].default_value = 0.5
    links.new(separate.outputs["Z"], latitude.inputs[0])
    absolute = nodes.new("ShaderNodeMath")
    absolute.operation = "ABSOLUTE"
    links.new(latitude.outputs[0], absolute.inputs[0])
    ice = color_ramp(nodes, [
        (0.405, (0.0, 0.0, 0.0, 1.0)),
        (0.475, (1.0, 1.0, 1.0, 1.0)),
    ])
    links.new(absolute.outputs[0], ice.inputs["Fac"])
    polar_mix = nodes.new("ShaderNodeMixRGB")
    polar_mix.blend_type = "MIX"
    polar_mix.inputs[2].default_value = linear_color("#e3eef0")
    links.new(ice.outputs["Color"], polar_mix.inputs[0])
    links.new(palette.outputs["Color"], polar_mix.inputs[1])
    links.new(polar_mix.outputs["Color"], shader.inputs["Base Color"])

    land = color_ramp(nodes, [
        (0.515, (0.0, 0.0, 0.0, 1.0)),
        (0.54, (1.0, 1.0, 1.0, 1.0)),
    ])
    links.new(continents.outputs["Fac"], land.inputs["Fac"])
    roughness = nodes.new("ShaderNodeMapRange")
    roughness.inputs["To Min"].default_value = 0.24
    roughness.inputs["To Max"].default_value = 0.78
    links.new(land.outputs["Color"], roughness.inputs["Value"])
    links.new(roughness.outputs["Result"], shader.inputs["Roughness"])
    relief = noise(nodes, links, coordinates, 65.0, 3.0)
    land_relief = nodes.new("ShaderNodeMath")
    land_relief.operation = "MULTIPLY"
    links.new(land.outputs["Color"], land_relief.inputs[0])
    links.new(relief.outputs["Fac"], land_relief.inputs[1])
    bump = nodes.new("ShaderNodeBump")
    bump.inputs["Strength"].default_value = 0.24
    bump.inputs["Distance"].default_value = 0.035
    links.new(land_relief.outputs[0], bump.inputs["Height"])
    links.new(bump.outputs["Normal"], shader.inputs["Normal"])


def moon_surface(nodes, links, shader, coordinates, base):
    broad = noise(nodes, links, coordinates, 5.0, 4.0, 0.72)
    palette = color_ramp(nodes, [
        (0.20, tint(base, 0.27)),
        (0.48, tint(base, 0.62)),
        (0.78, tint(base, 1.05)),
    ])
    links.new(broad.outputs["Fac"], palette.inputs["Fac"])
    links.new(palette.outputs["Color"], shader.inputs["Base Color"])
    shader.inputs["Roughness"].default_value = 0.88

    fine = noise(nodes, links, coordinates, 115.0, 3.0, 0.75)
    fine_bump = nodes.new("ShaderNodeBump")
    fine_bump.inputs["Strength"].default_value = 0.3
    fine_bump.inputs["Distance"].default_value = 0.025
    links.new(fine.outputs["Fac"], fine_bump.inputs["Height"])

    cells = nodes.new("ShaderNodeTexVoronoi")
    cells.voronoi_dimensions = "3D"
    cells.feature = "F1"
    cells.distance = "EUCLIDEAN"
    cells.inputs["Scale"].default_value = 24.0
    links.new(coordinates, cells.inputs["Vector"])
    craters = color_ramp(nodes, [
        (0.0, (0.06, 0.06, 0.06, 1.0)),
        (0.29, (0.16, 0.16, 0.16, 1.0)),
        (0.40, (0.68, 0.68, 0.68, 1.0)),
        (0.49, (0.47, 0.47, 0.47, 1.0)),
        (1.0, (0.47, 0.47, 0.47, 1.0)),
    ])
    links.new(cells.outputs["Distance"], craters.inputs["Fac"])
    crater_bump = nodes.new("ShaderNodeBump")
    crater_bump.inputs["Strength"].default_value = 0.38
    crater_bump.inputs["Distance"].default_value = 0.05
    links.new(craters.outputs["Color"], crater_bump.inputs["Height"])
    links.new(fine_bump.outputs["Normal"], crater_bump.inputs["Normal"])
    links.new(crater_bump.outputs["Normal"], shader.inputs["Normal"])


def make_material(spec):
    material = bpy.data.materials.new(spec["id"] + "_surface")
    material.use_nodes = True
    base = linear_color(spec["color"])
    material.diffuse_color = base
    nodes = material.node_tree.nodes
    links = material.node_tree.links
    nodes.clear()
    output = nodes.new("ShaderNodeOutputMaterial")
    shader = nodes.new("ShaderNodeBsdfPrincipled")
    shader.inputs["Base Color"].default_value = base
    shader.inputs["Roughness"].default_value = 0.34
    shader.inputs["Metallic"].default_value = 0.06
    links.new(shader.outputs["BSDF"], output.inputs["Surface"])
    surface = spec["surface"]
    if surface == "standard":
        return material
    shader.inputs["Metallic"].default_value = 0.0
    coordinates = nodes.new("ShaderNodeTexCoord").outputs["Generated"]
    {"earth": earth_surface, "moon": moon_surface}[surface](
        nodes, links, shader, coordinates, base
    )
    return material


def make_object(spec):
    shape = spec["shape"]
    if shape == "sphere":
        bpy.ops.mesh.primitive_uv_sphere_add(segments=64, ring_count=48, radius=1.0)
    elif shape == "box":
        bpy.ops.mesh.primitive_cube_add(size=2.0)
    elif shape == "cylinder":
        bpy.ops.mesh.primitive_cylinder_add(vertices=64, radius=1.0, depth=2.0)
    elif shape == "cone":
        bpy.ops.mesh.primitive_cone_add(vertices=64, radius1=1.0, radius2=0.0, depth=2.0)
    elif shape == "torus":
        bpy.ops.mesh.primitive_torus_add(
            major_segments=96, minor_segments=24, major_radius=1.0, minor_radius=0.25
        )
    else:
        raise ValueError("Unsupported shape: " + shape)
    obj = bpy.context.object
    obj.name = spec["id"]
    obj.data.name = spec["id"] + "_mesh"
    obj["declarative_id"] = spec["id"]
    obj.location = spec["position"]
    obj.scale = spec["scale"]
    obj.rotation_mode = "XYZ"
    obj.rotation_euler = tuple(math.radians(value) for value in spec["rotation"])
    for polygon in obj.data.polygons:
        polygon.use_smooth = shape in {"sphere", "torus"} or (
            shape in {"cylinder", "cone"} and len(polygon.vertices) <= 4
        )
    if shape in {"box", "cylinder", "cone"}:
        bevel = obj.modifiers.new("Soft edge highlights", "BEVEL")
        bevel.width = 0.045 if shape == "box" else 0.025
        bevel.segments = 3
        bevel.limit_method = "ANGLE"
    obj.data.materials.append(make_material(spec))
    return obj


def linear_keyframes(obj):
    """Use the layered Action API introduced before Blender 4.5."""
    if obj.animation_data is None or obj.animation_data.action is None:
        return
    action = obj.animation_data.action
    for layer in action.layers:
        for strip in layer.strips:
            for channelbag in strip.channelbags:
                for curve in channelbag.fcurves:
                    curve.extrapolation = "CONSTANT"
                    for keyframe in curve.keyframe_points:
                        keyframe.interpolation = "LINEAR"


def animate_object(obj, spec, frames, fps):
    orbit = spec.get("orbit")
    spin = spec.get("spin")
    if orbit is None and spin is None:
        return
    base_rotation = tuple(math.radians(value) for value in spec["rotation"])
    duration = frames / fps
    axis = {"x": 0, "y": 1, "z": 2}[spin["axis"]] if spin is not None else None
    for frame in range(1, frames + 1):
        time_seconds = (frame - 1) / fps
        progress = time_seconds / duration
        if orbit is not None:
            angle = math.radians(orbit["phase"]) + math.tau * orbit["turns"] * progress
            center = orbit["center"]
            obj.location = (
                center[0] + orbit["radius"] * math.cos(angle),
                center[1] + orbit["radius"] * math.sin(angle),
                center[2],
            )
            obj.keyframe_insert(data_path="location", frame=frame, group="Orbit")
        if spin is not None:
            rotation = list(base_rotation)
            # Keep unwrapped Euler angles: quaternion shortest paths would lose turns.
            rotation[axis] += math.tau * spin["turns"] * progress
            obj.rotation_euler = rotation
            obj.keyframe_insert(data_path="rotation_euler", frame=frame, group="Spin")
    linear_keyframes(obj)


def make_ring(spec, index):
    radius = spec["radius"]
    curve = bpy.data.curves.new("Orbit guide %02d" % index, "CURVE")
    curve.dimensions = "3D"
    curve.resolution_u = 1
    curve.bevel_depth = max(0.004, abs(radius) * 0.003)
    curve.bevel_resolution = 3
    spline = curve.splines.new("POLY")
    samples = 256
    spline.points.add(samples - 1)
    for index, point in enumerate(spline.points):
        angle = math.tau * index / samples
        point.co = (radius * math.cos(angle), radius * math.sin(angle), 0.0, 1.0)
    spline.use_cyclic_u = True
    obj = bpy.data.objects.new(curve.name, curve)
    bpy.context.scene.collection.objects.link(obj)
    material = bpy.data.materials.new(curve.name + " emission")
    material.use_nodes = True
    nodes = material.node_tree.nodes
    nodes.clear()
    output = nodes.new("ShaderNodeOutputMaterial")
    emission = nodes.new("ShaderNodeEmission")
    emission.inputs["Color"].default_value = linear_color(spec["color"])
    emission.inputs["Strength"].default_value = 2.8
    material.node_tree.links.new(emission.outputs[0], output.inputs["Surface"])
    curve.materials.append(material)


def scene_extent(spec, target):
    extent = 2.0
    shape_radii = {"sphere": 1.0, "box": math.sqrt(3), "cylinder": math.sqrt(2),
                   "cone": math.sqrt(2), "torus": 1.25}
    for item in spec["objects"]:
        size = max(abs(value) for value in item["scale"]) * shape_radii[item["shape"]]
        if item.get("orbit") is not None:
            orbit = item["orbit"]
            reach = (Vector(orbit["center"]) - target).length + abs(orbit["radius"])
        else:
            reach = (Vector(item["position"]) - target).length
        extent = max(extent, reach + size)
    for ring in spec["rings"]:
        extent = max(extent, target.length + abs(ring["radius"]))
    return extent


def aim(obj, target):
    direction = Vector(target) - obj.location
    if direction.length_squared == 0:
        raise ValueError("A camera/light position must differ from its target")
    obj.rotation_euler = direction.to_track_quat("-Z", "Y").to_euler()


def make_camera_and_lights(scene, spec, theme):
    camera_spec = spec["camera"]
    data = bpy.data.cameras.new("Camera")
    camera = bpy.data.objects.new("Camera", data)
    scene.collection.objects.link(camera)
    camera.location = camera_spec["position"]
    target = Vector(camera_spec["target"])
    aim(camera, target)
    data.lens = camera_spec["lens"]
    data.sensor_width = 36.0
    data.dof.use_dof = False
    extent = scene_extent(spec, target)
    distance = (camera.location - target).length
    data.clip_start = max(0.001, min(0.1, distance / 1000.0))
    data.clip_end = max(1000.0, extent * 30.0, distance + extent * 3.0)
    scene.camera = camera

    orientation = camera.rotation_euler.to_quaternion()
    right = orientation @ Vector((1.0, 0.0, 0.0))
    up = orientation @ Vector((0.0, 1.0, 0.0))
    toward_camera = orientation @ Vector((0.0, 0.0, 1.0))
    light_specs = [
        ("Key softbox", (-1.5, 2.0, 1.8), 220.0, 1.5, "#fff1dd", 0.5),
        ("Fill softbox", (1.8, 0.4, 1.3), 85.0, 2.0, theme["secondary"], 0.15),
        ("Rim softbox", (0.3, 1.3, -1.8), 260.0, 1.1, theme["accent"], 0.25),
    ]
    for name, offset, energy, size, color, saturation in light_specs:
        light_data = bpy.data.lights.new(name, "AREA")
        light_data.energy = energy * extent * extent
        light_data.shape = "DISK"
        light_data.size = size * extent
        light_data.use_shadow = True
        light_data.color = tuple(
            1.0 - saturation + channel * saturation for channel in linear_color(color)[:3]
        )
        light = bpy.data.objects.new(name, light_data)
        scene.collection.objects.link(light)
        light.location = target + extent * (
            right * offset[0] + up * offset[1] + toward_camera * offset[2]
        )
        aim(light, target)


def setup_render(scene, config, output_dir):
    scene.render.engine = "BLENDER_EEVEE_NEXT"
    eevee = getattr(scene, "eevee", None)
    if eevee is not None and hasattr(eevee, "taa_render_samples"):
        eevee.taa_render_samples = 32 if config["width"] <= 480 else 64
    if eevee is not None and hasattr(eevee, "use_raytracing"):
        eevee.use_raytracing = False
    scene.render.resolution_x = config["width"]
    scene.render.resolution_y = config["height"]
    scene.render.resolution_percentage = 100
    scene.render.pixel_aspect_x = 1.0
    scene.render.pixel_aspect_y = 1.0
    scene.render.fps = config["fps"]
    scene.render.fps_base = 1.0
    scene.render.film_transparent = False
    scene.render.use_border = False
    scene.render.image_settings.file_format = "PNG"
    scene.render.image_settings.color_mode = "RGB"
    scene.render.image_settings.color_depth = "8"
    scene.render.image_settings.compression = 15
    scene.render.use_file_extension = True
    scene.render.use_overwrite = True
    scene.render.use_placeholder = False
    scene.render.filepath = str(output_dir / "frame-")
    scene.frame_start = 1
    scene.frame_end = config["frames"]
    scene.frame_step = 1
    scene["duration_seconds"] = config["frames"] / config["fps"]
    scene["last_frame_time_seconds"] = (config["frames"] - 1) / config["fps"]
    scene.display_settings.display_device = "sRGB"
    scene.view_settings.view_transform = "AgX"
    scene.view_settings.exposure = 0.0
    scene.view_settings.gamma = 1.0

    world = bpy.data.worlds.new("Studio background")
    world.use_nodes = True
    world.node_tree.nodes["Background"].inputs["Color"].default_value = linear_color(
        config["theme"]["background"]
    )
    world.node_tree.nodes["Background"].inputs["Strength"].default_value = 0.4
    scene.world = world

    # Modern EEVEE no longer has the old bloom switch; use a compositor glow.
    scene.use_nodes = True
    nodes = scene.node_tree.nodes
    nodes.clear()
    render_layer = nodes.new("CompositorNodeRLayers")
    glow = nodes.new("CompositorNodeGlare")
    glow.glare_type = "FOG_GLOW"
    glow.quality = "HIGH"
    # Blender 4.5+ exposes these as sockets; older RNA properties are fallback.
    if "Threshold" in glow.inputs:
        glow.inputs["Threshold"].default_value = 1.5
    elif hasattr(glow, "threshold"):
        glow.threshold = 1.5
    if "Strength" in glow.inputs:
        glow.inputs["Strength"].default_value = 0.18
    elif hasattr(glow, "mix"):
        glow.mix = -0.85
    composite = nodes.new("CompositorNodeComposite")
    scene.node_tree.links.new(render_layer.outputs["Image"], glow.inputs["Image"])
    scene.node_tree.links.new(glow.outputs["Image"], composite.inputs["Image"])


def main():
    if bpy.app.version < (4, 5, 0):
        raise RuntimeError("This renderer requires Blender 4.5 or newer")
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--config", required=True, type=Path)
    arguments = sys.argv[sys.argv.index("--") + 1:] if "--" in sys.argv else []
    args = parser.parse_args(arguments)
    if not args.config.is_absolute():
        raise ValueError("--config must be an absolute path")
    with args.config.open("r", encoding="utf-8-sig") as handle:
        config = json.load(handle)
    output_dir = Path(config["outputDir"])
    if not output_dir.is_absolute():
        raise ValueError("outputDir must be an absolute path")
    output_dir.mkdir(parents=True, exist_ok=True)

    # The invocation is factory-startup, but explicitly discard its default objects.
    for obj in list(bpy.data.objects):
        bpy.data.objects.remove(obj, do_unlink=True)
    scene = bpy.context.scene
    setup_render(scene, config, output_dir)
    spec = config["scene"]
    for item in spec["objects"]:
        obj = make_object(item)
        animate_object(obj, item, config["frames"], config["fps"])
    for index, ring in enumerate(spec["rings"], start=1):
        make_ring(ring, index)
    make_camera_and_lights(scene, spec, config["theme"])
    scene.frame_set(1)
    bpy.context.view_layer.update()

    # Persist all animation before rendering so interrupted jobs remain editable.
    blend_path = output_dir / "scene.blend"
    result = bpy.ops.wm.save_as_mainfile(filepath=str(blend_path), check_existing=False)
    if "FINISHED" not in result:
        raise RuntimeError("Could not save the editable project: " + str(blend_path))
    print("Saved editable scene: " + str(blend_path), flush=True)
    result = bpy.ops.render.render(animation=True)
    if "FINISHED" not in result:
        raise RuntimeError("Blender did not finish rendering the PNG sequence")
    print("Rendered %d PNG frames to %s" % (config["frames"], output_dir), flush=True)


if __name__ == "__main__":
    try:
        main()
    except BaseException as error:
        if isinstance(error, SystemExit) and error.code in (None, 0):
            pass
        else:
            traceback.print_exc()
            sys.stdout.flush()
            sys.stderr.flush()
            # Blender can otherwise swallow Python failures and exit with code 0
            # when the caller has not supplied --python-exit-code.
            os._exit(1)
