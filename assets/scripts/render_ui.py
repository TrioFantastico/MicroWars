"""blender -b --factory-startup --python-exit-code 1 -P assets/scripts/render_ui.py"""

import sys
from math import pi
from pathlib import Path

import numpy as np
from mathutils import Matrix, Vector

sys.path.insert(0, str(Path(__file__).resolve().parent))
import app_icon
import render_common
import render_config as cfg
import sheet
from render_terrain import read_png
import ui_effects
import ui_models
from ui_logo import logo
from characters.rig import Rig

ROOT = Path(__file__).resolve().parents[2]
OUTPUT = ROOT / "apps/client/public/assets/ui"
CACHE = ROOT / "assets/renders/ui"
COLORS = np.array([list(bytes.fromhex(c)) + [255] for c in cfg.PALETTE], dtype=np.uint8)
Y, X = np.mgrid[:64, :64]


def scale(image, factor):
    return image.repeat(factor, 0).repeat(factor, 1)


def outline(image, radius=1):
    visible = image[..., 3] > 0
    padded = np.pad(visible, radius)
    border = np.lib.stride_tricks.sliding_window_view(padded, (2*radius+1,)*2).any((-2, -1))
    image[border & ~visible] = COLORS[0]
    return image


def model(name, build, *args, size=64):
    scene = render_common.setup(size)
    rig = Rig(render_common.materials())
    rig.hip.location.z = -8
    width, center, yaw, pitch = build(rig, *args)
    # Kamerayı sabit tutup modeli kadraja yerleştir.
    rotation = scene.camera.rotation_euler.to_matrix()
    zoom = scene.camera.data.ortho_scale / width
    rig.root.scale = (zoom,)*3
    rig.root.rotation_euler = (rotation @ Matrix.Rotation(pitch-pi/2, 3, 'X')
                               @ Matrix.Rotation(yaw, 3, 'Z')).to_euler()
    rig.root.location = rotation @ Vector((0, size*(cfg.PIVOT[1]-.5)/cfg.PIXELS_PER_UNIT-center*zoom, 0))
    return render_common.render(scene, CACHE / f"{name}.png", False)


def save(name, image):
    (OUTPUT / f"{name}.png").write_bytes(sheet.png(image))


def fireball():
    rock = model("meteor", ui_models.meteor)
    image = np.zeros_like(rock)
    along, across = X-Y, X+Y-63
    for radius, tip, color in [(22, 55, 12), (20, 44, 13), (18, 30, 20)]:
        flame = (X-24)**2 + (Y-39)**2 < radius**2
        for offset, length, width in [(0, tip, 16), (-17, tip-19, 9), (17, tip-23, 9)]:
            flame |= (along > -15) & (abs(across-offset) < width*(length-along)/(length+15))
        image[flame] = COLORS[color]
    for x, y in [(24, 11), (51, 23), (39, 7), (55, 34)]:
        image[abs(X-x)+abs(Y-y) <= 2] = COLORS[14]
    visible = rock[..., 3] > 0
    image[visible] = rock[visible]
    return image


def sound(speaker, enabled):
    image = speaker.copy()
    if enabled:
        distance = np.hypot(X-31, Y-32)
        mark = (X > 41) & (abs(Y-32) < (X-31)*.8)
        mark &= (abs(distance-18) < 2) | (abs(distance-27) < 2)
    else:
        mark = (abs(X-53) <= 7) & (abs(Y-32) <= 7) & (abs(abs(X-53)-abs(Y-32)) <= 3)
    image[np.roll(mark, 2, 0)] = COLORS[23 if enabled else 10]
    image[mark] = COLORS[26 if enabled else 13]
    return image


def main():
    CACHE.mkdir(parents=True, exist_ok=True)
    (OUTPUT / "avatars").mkdir(parents=True, exist_ok=True)
    canvas = np.full((1400, 1272, 4), COLORS[22], dtype=np.uint8)

    def place(image, x, y):
        h, w = image.shape[:2]
        rgb = canvas[y:y+h, x:x+w, :3]
        alpha = image[..., 3:].astype(np.uint16)
        rgb[:] = (image[..., :3]*alpha + rgb*(255-alpha) + 127)//255

    canvas[330:498] = COLORS[1]
    y, x = np.mgrid[:96, :96]
    circle = (x-47.5)**2 + (y-47.5)**2 <= 48**2
    for i, spec in enumerate(ui_models.PORTRAITS):
        name = f"avatar_{i}"
        image = outline(model(name, ui_models.portrait, spec, size=96))
        image[~circle] = 0
        save("avatars/" + name, image)
        image[circle & (image[..., 3] == 0)] = COLORS[23]
        place(scale(image, 2), i*208+20, 532)
    title = logo(COLORS, outline)
    save("logo", scale(title, 4))
    save("logo_512", scale(title, 2))
    place(scale(title, 4), 124, 0)

    speaker = model("speaker", ui_models.speaker)
    icons = {b.__name__: model(b.__name__, b)
             for b in (ui_models.gold, ui_models.wood, ui_models.banner)}
    icons.update(meteor=fireball(), sound_on=sound(speaker, True), sound_off=sound(speaker, False))
    for i, (name, icon) in enumerate(icons.items()):
        image = scale(outline(icon), 2)
        save(name, image)
        place(image, i*208+52, 350)
    canvas[760:] = COLORS[1]
    effects = ui_effects.generate(OUTPUT.parent / "effects", COLORS)
    grass = read_png(OUTPUT.parent / "terrain/grass.png")
    place(scale(grass[:76, :156], 4), 0, 760)
    for i in range(4):
        place(scale(effects["arrow_trail"][i], 7), 64, 776+i*72)
        place(scale(effects["arrow"][0], 7), 400, 776+i*72)
        place(scale(effects["magic_orb"][i], 7), 650+i*160, 780)
        place(scale(effects["hit_spark"][i], 7), 650+i*160, 932)
    canvas[1064:] = COLORS[23]
    previews = app_icon.generate(ROOT / "assets/app-icon", COLORS, outline, scale, title)
    for i, image in enumerate(previews):
        place(image, 159+i*318-image.shape[1]//2, 1232-image.shape[0]//2)
    (ROOT / "docs/handoff/ui-preview.png").write_bytes(sheet.png(canvas))


if __name__ == "__main__":
    main()
