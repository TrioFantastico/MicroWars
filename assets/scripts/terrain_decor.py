"""İzometrik zemin süsleri ve Phaser atlası."""

import json
from math import cos, sin, tau

import bpy
import numpy as np

import render_common
import render_config as cfg
import sheet

SIZES = {
    "dirt_patch": (112, 120, 144, 160),
    "tuft": (16, 20, 16, 24, 20, 24),
    "stone": (16, 20, 24, 24),
    "flower": (12, 12, 14),
}


def point(x, y, z):
    return ((x + 2*y)/32, (x - 2*y)/32, z / cfg.PIXELS_PER_UNIT)


def blades(rng, size, count, material):
    vertices, faces = [], []
    for spread in np.linspace(-1, 1, count):
        x = spread * size * .23
        y = rng.uniform(-1, 1)
        tip = spread * size * .40 + rng.uniform(-.6, .6)
        h = size * rng.uniform(.42, .63) * (1 - .44 * abs(spread))
        n = len(vertices)
        vertices.extend([point(x-1.3, y, 0), point(x+1.3, y, 0),
                         point((x+tip)/2, y+.8, h*.58), point(tip, y, h)])
        faces.extend([(n, n+1, n+2), (n, n+2, n+3), (n+2, n+1, n+3)])
    mesh = bpy.data.meshes.new("Leaves")
    mesh.from_pydata(vertices, [], faces)
    mesh.materials.append(material)
    bpy.context.scene.collection.objects.link(bpy.data.objects.new("Grass", mesh))


def pebble(x, y, z, radius, height, angle, material):
    bpy.ops.mesh.primitive_ico_sphere_add(subdivisions=1, location=point(x, y, z))
    obj = bpy.context.object
    obj.scale = tuple(s / cfg.PIXELS_PER_UNIT for s in (radius, radius*.8, height))
    obj.rotation_euler.z = angle
    obj.data.materials.append(material)


def model(kind, index, size, rng, material):
    if kind == "stone":
        radius = size * .39
        pebble(-.06*size, 0, .11*size, radius, radius*rng.uniform(.54, .92),
               rng.uniform(0, tau), material)
        if index % 2:
            pebble(.27*size, 1, 1, size*.16, size*.13, .5, material)
    elif kind == "tuft":
        blades(rng, size, 5+index, material)
    else:
        blades(rng, size*.83, 4, material)
        for j in range(index+1):
            x = (j-index/2)*3
            z = size * (.54 if j == 0 else .37)
            for angle in np.arange(5)*tau/5:
                pebble(x+cos(angle), 0, z+sin(angle), 1.3, 1.2, angle, material)


def sprite(kind, index, size, rng, cache):
    scene = render_common.setup(size)
    material = render_common.materials()["team"]
    model(kind, index, size, rng, material)
    light = render_common.render(scene, cache / "object.png", True)
    levels = np.searchsorted(cfg.GRAY, light[..., 0])
    colors = cfg.DECOR["tuft" if kind == "flower" else kind]
    rgb = np.array([list(bytes.fromhex(c)) for c in colors])
    pixels = np.zeros_like(light)
    visible = light[..., 3] > 0
    pixels[visible, :3] = rgb[levels[visible]]
    pixels[visible, 3] = 255
    if kind == "flower":
        # Çiçek başları yaprakların üstünde kalır.
        heads = visible & (np.indices(visible.shape)[0] < size*.52)
        petals = np.array([list(bytes.fromhex(c)) for c in cfg.DECOR["flower"]])
        pixels[heads, :3] = petals[levels[heads]]

    # Nesneler kameraya görünmeden aynı güneşle düzleme gölge düşürür.
    for obj in scene.objects:
        if obj.type == "MESH":
            obj.visible_camera = False
    bpy.ops.mesh.primitive_plane_add(size=8)
    bpy.context.object.data.materials.append(material)
    shadow = render_common.render(scene, cache / "shadow.png", True)
    shade = (~visible) & (shadow[..., 0] <= 168)
    shade[:, [0, -1]] = False
    pixels[shade] = [64, 39, 57, 55]
    return pixels


def patch(dirt, size, rng, field):
    y, x = np.indices((size, size))
    u, v = x/size - cfg.PIVOT[0], y/size - cfg.PIVOT[1]
    distance = np.hypot(u/.42, v/.18)
    noise = field(rng, 32)[:size, :size] + .55*field(rng, 8)[:size, :size]
    alpha = np.clip((1.10 - distance + .28*noise)*1.9, 0, 1)
    alpha *= np.clip((1.19-distance)*5, 0, 1)
    alpha *= np.where(alpha < rng.random(alpha.shape)*.55, 0, 1)
    top, left = rng.integers(0, len(dirt)-size, 2)
    pixels = dirt[top:top+size, left:left+size].copy()
    pixels[..., 3] = np.rint(alpha*198)
    pixels[pixels[..., 3] == 0] = 0
    return pixels


def build(output, cache, dirt, field):
    rng = np.random.default_rng(57)
    atlas = np.zeros((384, 512, 4), np.uint8)
    frames = {}
    x = y = row = 1
    for kind, sizes in SIZES.items():
        for index, size in enumerate(sizes):
            name = f"{kind}_{index:02}"
            pixels = (patch(dirt, size, rng, field) if kind == "dirt_patch"
                      else sprite(kind, index, size, rng, cache))
            rows, columns = np.nonzero(pixels[..., 3])
            if (not rows.size or min(rows.min(), columns.min()) == 0
                    or max(rows.max(), columns.max()) >= size-1):
                raise ValueError(name)
            if x + size >= atlas.shape[1]:
                x, y, row = 1, y + row + 2, 0
            atlas[y:y+size, x:x+size] = pixels
            frames[name] = dict(frame=dict(x=x, y=y, w=size, h=size),
                                rotated=False, trimmed=False,
                                spriteSourceSize=dict(x=0, y=0, w=size, h=size),
                                sourceSize=dict(w=size, h=size),
                                pivot=dict(x=cfg.PIVOT[0], y=cfg.PIVOT[1]))
            x += size+2
            row = max(row, size)
    atlas = atlas[:y+row+1]
    meta = dict(image="decor.png", format="RGBA8888",
                size=dict(w=atlas.shape[1], h=atlas.shape[0]), scale="1")
    (output / "decor.png").write_bytes(sheet.png(atlas))
    (output / "decor.json").write_text(json.dumps(dict(frames=frames, meta=meta), indent=2)+"\n")
    return atlas, frames
