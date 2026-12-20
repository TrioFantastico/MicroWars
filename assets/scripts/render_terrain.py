"""blender -b --factory-startup --python-exit-code 1 -P assets/scripts/render_terrain.py -- grass"""

import argparse
import json
import sys
from pathlib import Path

import bpy
import numpy as np

sys.path.insert(0, str(Path(__file__).resolve().parent))
import render_common
import render_config as cfg
import sheet

ROOT = Path(__file__).resolve().parents[2]
PUBLIC = ROOT / "apps/client/public/assets"
SIZE = 512


def field(rng, step):
    """Periyodik değer gürültüsü, zeminin 2:1 izdüşümünde."""
    grid = rng.uniform(-1, 1, (2 * SIZE // step, SIZE // step))
    y, x = np.indices((SIZE, SIZE))
    y, x = 2 * y / step, x / step
    i, j = y.astype(int), x.astype(int)
    u, v = x - j, y - i
    right = (j + 1) % grid.shape[1]
    below = (i + 1) % grid.shape[0]
    return ((1-v) * ((1-u)*grid[i, j] + u*grid[i, right])
            + v * ((1-u)*grid[below, j] + u*grid[below, right]))


def relief(scene, cache, rng, count):
    # Ortografik kamerayı geniş zeminin ön kenarından geriye taşı.
    camera = scene.camera
    camera.location *= 4
    bpy.ops.mesh.primitive_plane_add(size=100)
    material = render_common.materials()["team"]
    bpy.context.object.data.materials.append(material)
    vertices, faces = [], []

    def point(x, y, z):
        # Ekran pikselinden zemin düzlemine, z dünya yüksekliğidir.
        x -= SIZE * cfg.PIVOT[0]
        y -= SIZE * cfg.PIVOT[1]
        return ((x + 2*y)/32, (x - 2*y)/32, z)

    for x, y in rng.uniform(0, SIZE, (count, 2)):
        for _ in range(rng.integers(2, 5)):
            a, b = x + rng.uniform(-3, 3), y + rng.uniform(-1, 1)
            width, lean = rng.uniform(.6, 1.4), rng.uniform(-3, 3)
            height = rng.uniform(.07, .23)
            # Komşu karoda görünen uçlar ve gölgeler aynı geometriyi kullanır.
            for dx in (-SIZE, 0, SIZE):
                for dy in (-SIZE, 0, SIZE):
                    u, v = a + dx, b + dy
                    if -12 <= u <= SIZE+12 and -12 <= v <= SIZE+12:
                        n = len(vertices)
                        vertices.extend([point(u-width, v, 0), point(u+width, v, 0),
                                         point(u+lean, v, height)])
                        faces.append((n, n+1, n+2))
    mesh = bpy.data.meshes.new("Blades")
    mesh.from_pydata(vertices, [], faces)
    mesh.materials.append(material)
    scene.collection.objects.link(bpy.data.objects.new("Tufts", mesh))
    light = render_common.render(scene, cache / "light.png", True)
    if not np.all(light[..., 3] == 255):
        raise ValueError("Zemin kamerayı kaplamıyor")
    return (light[..., 0].astype(float) - 216) / 48


def read_png(path):
    image = bpy.data.images.load(str(path), check_existing=False)
    try:
        image.colorspace_settings.name = "Non-Color"
        data = np.empty(len(image.pixels), dtype=np.float32)
        image.pixels.foreach_get(data)
        return np.rint(data.reshape(*image.size[::-1], 4)[::-1]*255).astype(np.uint8)
    finally:
        bpy.data.images.remove(image)


def preview(tile):
    canvas = np.tile(tile, (3, 3, 1))
    barbarians(canvas)
    return canvas


def barbarians(canvas):
    folder = PUBLIC / "champions/barbar"
    frames = json.loads((folder / "barbar.json").read_text())["frames"]
    color = read_png(folder / "barbar.png")
    mask = read_png(folder / "barbar_mask.png")
    for side, tint in [(-1, [40, 132, 255]), (1, [255, 48, 48])]:
        for index, (dx, dy, direction) in enumerate([(44, 0, "D"), (92, -36, "GD"), (92, 36, "KD")]):
            frame = frames[f"idle_{direction}_{index:02}"]["frame"]
            x, y, w, h = (frame[k] for k in ("x", "y", "w", "h"))
            sprite = color[y:y+h, x:x+w].copy()
            team = mask[y:y+h, x:x+w]
            visible = team[..., 3] > 0
            sprite[visible, :3] = team[visible, :3] * tint // 255
            if side > 0:
                sprite = sprite[:, ::-1]
            left = canvas.shape[1]//2 + side*dx - w//2
            top = canvas.shape[0]//2 + dy - h//2
            opaque = sprite[..., 3] > 0
            canvas[top:top+h, left:left+w][opaque] = sprite[opaque]


def overview():
    import terrain_decor

    output = PUBLIC / "terrain"
    cache = ROOT / "assets/renders/decor"
    cache.mkdir(parents=True, exist_ok=True)
    atlas, frames = terrain_decor.build(output, cache, read_png(output / "dirt.png"), field)
    panels = []
    for name in cfg.TERRAIN:
        tile = read_png(output / (name + ".png"))
        canvas = np.tile(tile, (2, 2, 1))[282:742, 302:722].copy()
        positions = [(88, 90), (338, 110), (100, 351), (325, 380),
                     (45, 140), (161, 71), (240, 367), (354, 212), (151, 319), (62, 262),
                     (83, 100), (359, 310), (262, 94), (82, 384),
                     (150, 78), (367, 219), (162, 324)]
        for info, (cx, cy) in zip(frames.values(), positions, strict=True):
            rect = info["frame"]
            x, y, w, h = (rect[k] for k in ("x", "y", "w", "h"))
            src = atlas[y:y+h, x:x+w]
            left, top = cx - w//2, cy - round(.75*h)
            dst = canvas[top:top+h, left:left+w, :3]
            alpha = src[..., 3:] / 255
            dst[:] = np.rint(src[..., :3]*alpha + dst*(1-alpha))
        barbarians(canvas)
        panels.append(canvas)
    (cache / "preview.png").write_bytes(sheet.png(np.hstack(panels)))


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("terrain", choices=[*cfg.TERRAIN, "decor"])
    name = parser.parse_args(sys.argv[sys.argv.index("--")+1:]).terrain
    if name == "decor":
        return overview()
    settings = cfg.TERRAIN[name]
    cache = ROOT / "assets/renders" / name
    cache.mkdir(parents=True, exist_ok=True)
    rng = np.random.default_rng(42)
    scene = render_common.setup(SIZE)
    light = relief(scene, cache, rng, settings["tufts"])
    variation = 1.25*field(rng, 32) + field(rng, 8) + .7*field(rng, 4)
    palette = np.array([list(bytes.fromhex(c)) + [255] for c in settings["palette"]], np.uint8)
    levels = np.rint(len(palette)//2 + variation + light).astype(int)
    tile = palette[levels.clip(0, len(palette)-1)]
    for axis in (0, 1):
        diff = np.abs(tile.astype(int) - np.roll(tile, 1, axis=axis))[..., :3]
        seam = diff.take(0, axis=axis).mean()
        interior = diff.take(range(1, SIZE), axis=axis).mean()
        print(f"Eksen {axis}: sınır {seam:.2f}, iç {interior:.2f}")
        if seam > 1.3 * interior:
            raise ValueError("Karo sınırında aşırı kontrast")
    path = PUBLIC / "terrain" / (name + ".png")
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_bytes(sheet.png(tile))
    if not np.array_equal(read_png(path), tile):
        raise ValueError("PNG doğrulanamadı")
    (cache / "preview.png").write_bytes(sheet.png(preview(tile)))


if __name__ == "__main__":
    main()
