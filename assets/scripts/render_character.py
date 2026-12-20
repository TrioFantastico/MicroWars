import importlib
import json
import sys
from math import radians
from pathlib import Path

import bpy
import numpy as np
from bpy_extras.object_utils import world_to_camera_view
from mathutils import Vector

SCRIPTS = Path(__file__).resolve().parent
ROOT = SCRIPTS.parents[1]
sys.path.insert(0, str(SCRIPTS))
import render_config as cfg
import sheet


def setup(n):
    bpy.ops.wm.read_factory_settings(use_empty=True)
    scene = bpy.context.scene
    render = scene.render
    render.engine = "CYCLES"
    render.resolution_x = render.resolution_y = n
    render.resolution_percentage = 100
    render.film_transparent = True
    render.image_settings.file_format = "PNG"
    render.image_settings.color_mode = "RGBA"
    render.image_settings.color_depth = "8"
    render.dither_intensity = 0
    scene.view_settings.view_transform = "Standard"
    cycles = scene.cycles
    cycles.device = "CPU"
    cycles.samples = 16
    cycles.seed = 42
    cycles.use_animated_seed = False
    cycles.use_denoising = cycles.use_adaptive_sampling = False
    cycles.pixel_filter_type = "BOX"
    render.filter_size = 0.01
    cycles.max_bounces = 0

    bpy.ops.object.camera_add(rotation=tuple(map(radians, cfg.CAMERA)))
    camera = scene.camera = bpy.context.object
    camera.location = camera.rotation_euler.to_matrix() @ Vector((0, 0, 10))
    camera.data.type = "ORTHO"
    camera.data.ortho_scale = n / cfg.PIXELS_PER_UNIT
    camera.data.shift_y = cfg.PIVOT[1] - 0.5
    bpy.context.view_layer.update()
    for point, dx in [((0, 0, 0), 0), ((1, 0, 0), 16), ((0, -1, 0), -16)]:
        x, y, _ = world_to_camera_view(scene, camera, Vector(point))
        expected = (n * cfg.PIVOT[0] + dx, n * cfg.PIVOT[1] + abs(dx) / 2)
        if not np.allclose((x*n, (1-y)*n), expected, atol=0.001):
            raise ValueError("Kamera izdüşümü hatalı")

    bpy.ops.object.light_add(type="SUN", rotation=tuple(map(radians, cfg.SUN)))
    bpy.context.object.data.energy = cfg.SUN_POWER
    scene.world = bpy.data.worlds.new("Fill")
    background = scene.world.node_tree.nodes.get("Background")
    background.inputs[0].default_value = (1, 1, 1, 1)
    background.inputs[1].default_value = cfg.FILL
    return scene


def materials():
    result = {}
    for key, color in cfg.MATERIALS.items():
        mat = bpy.data.materials.new(key)
        nodes = mat.node_tree.nodes
        diffuse = nodes.new("ShaderNodeBsdfDiffuse")
        diffuse.inputs[0].default_value = [((v/255 + .055)/1.055)**2.4
                                           for v in bytes.fromhex(color)] + [1]
        output = nodes.get("Material Output").inputs["Surface"]
        mat.node_tree.links.new(diffuse.outputs[0], output)
        result[key] = mat
    return result


def render(scene, path, mask):
    scene.render.filepath = str(path)
    bpy.ops.render.render(write_still=True)
    image = bpy.data.images.load(str(path), check_existing=False)
    try:
        image.colorspace_settings.name = "Non-Color"
        pixels = np.empty(len(image.pixels), dtype=np.float32)
        image.pixels.foreach_get(pixels)
        return sheet.quantize(pixels.reshape(*image.size[::-1], 4)[::-1], mask)
    finally:
        bpy.data.images.remove(image)


def main():
    args = sys.argv[sys.argv.index("--")+1:] if "--" in sys.argv else []
    balance = json.loads((ROOT / "packages/shared/data/balance.json").read_text())
    if len(args) != 1 or args[0] not in balance["champions"]:
        raise ValueError("balance.json champions içinde geçerli bir şampiyon kimliği gerekli")
    character = args[0]
    if not (SCRIPTS / "characters" / f"{character}.py").is_file():
        raise ValueError(f"{character} modeli bulunamadı")
    model = importlib.import_module("characters." + character)
    cache = ROOT / "assets/renders" / character
    cache.mkdir(parents=True, exist_ok=True)
    scene = setup(getattr(model, "FRAME_SIZE", 64))
    root, pose = model.build(materials())
    print("Üçgen:", sum(len(o.data.loop_triangles) for o in scene.objects if o.type == "MESH"))
    pieces = [obj for obj in scene.objects if obj.type == "MESH"
              and not obj.active_material.name.startswith("team")]
    frames = []
    for direction, angle in cfg.DIRECTIONS.items():
        root.rotation_euler.z = radians(angle)
        for anim, spec in cfg.ANIMATIONS.items():
            for i in range(spec["frames"]):
                name = f"{anim}_{direction}_{i:02d}"
                pose(anim, i)
                color = render(scene, cache / f"{name}.png", False)
                for obj in pieces:
                    obj.is_holdout = True
                mask = render(scene, cache / f"{name}_mask.png", True)
                for obj in pieces:
                    obj.is_holdout = False
                mask[color[..., 3] == 0] = 0
                frames.append((color, mask, name))
    sheet.save(character, frames, ROOT / "apps/client/public/assets/champions" / character, cache)
    print(f"{character}: {len(frames)} kare doğrulandı")


main()
