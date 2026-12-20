import json
import struct
import zlib

import numpy as np

from render_config import ANIMATIONS, DIRECTIONS, GRAY, PALETTE, PIVOT


def chunk(tag, data):
    return (struct.pack(">I", len(data)) + tag + data
            + struct.pack(">I", zlib.crc32(tag + data)))


def png(pixels):
    height, width, channels = pixels.shape
    if channels != 4 or pixels.dtype != np.uint8:
        raise ValueError("RGBA8888 gerekli")
    header = struct.pack(">IIBBBBB", width, height, 8, 6, 0, 0, 0)
    rows = b"".join(b"\0" + row.tobytes() for row in pixels)
    return (b"\x89PNG\r\n\x1a\n" + chunk(b"IHDR", header)
            + chunk(b"IDAT", zlib.compress(rows, 9)) + chunk(b"IEND", b""))


def quantize(pixels, mask):
    colors = ([[v] * 3 for v in GRAY] if mask else
              [list(bytes.fromhex(color)) for color in PALETTE])
    palette = np.array(colors, dtype=np.int32)
    visible = pixels[:, :, 3] >= 0.5
    rgb = np.rint(pixels[visible, :3] * 255).astype(np.int32)
    distance = ((rgb[:, None] - palette) ** 2).sum(axis=2)
    result = np.zeros(pixels.shape, dtype=np.uint8)
    result[visible, :3] = palette[distance.argmin(axis=1)]
    result[visible, 3] = 255
    return result


def validate(atlas, sheets, files, structure):
    if structure:
        expected = ["intact_00", "destroyed_00"]
        if "attack" in atlas["meta"]["animations"]:
            expected.extend(f"attack_{i:02d}" for i in range(4))
    else:
        expected = [f"{anim}_{direction}_{i:02d}"
                    for direction in ("G", "GD", "D", "KD", "K")
                    for anim, count in (("idle", 4), ("walk", 6), ("attack", 6), ("death", 6))
                    for i in range(count)]
    if list(atlas["frames"]) != expected:
        raise ValueError("Atlas kare adları veya sırası hatalı")
    size = atlas["meta"]["size"]
    for data in files:
        if struct.unpack(">II", data[16:24]) != (size["w"], size["h"]):
            raise ValueError("PNG boyutu atlasla uyuşmuyor")
    color, mask = sheets
    alpha = sheets[..., 3]
    if not np.isin(alpha, [0, 255]).all() or (mask[..., 3] > color[..., 3]).any():
        raise ValueError("Alfa veya maske hatası")
    for name, item in atlas["frames"].items():
        rect = item["frame"]
        x, y, n = rect["x"], rect["y"], rect["w"]
        a, m = alpha[:, y:y+n, x:x+n]
        if not a.any() or a[[0, -1]].any() or a[:, [0, -1]].any():
            raise ValueError(f"{name} boş veya kenara taşıyor")
        if (structure or name.startswith("idle_")) and not m.any():
            raise ValueError(f"{name} takım maskesi boş")


def save(asset, frames, output, cache, *, structure_animations=None):
    structure = structure_animations is not None
    animations = structure_animations if structure else ANIMATIONS
    n = frames[0][0].shape[0]
    w = n * sum(anim["frames"] for anim in animations.values())
    h = n if structure else n * len(DIRECTIONS)
    sheets = np.zeros((2, h, w, 4), dtype=np.uint8)
    entries = {}
    for index, (color, mask, name) in enumerate(frames):
        y, x = divmod(index, w // n)
        y, x = y * n, x * n
        sheets[:, y:y+n, x:x+n] = color, mask
        entries[name] = {
            "frame": dict(x=x, y=y, w=n, h=n), "rotated": False, "trimmed": False,
            "spriteSourceSize": dict(x=0, y=0, w=n, h=n),
            "sourceSize": dict(w=n, h=n), "pivot": dict(x=PIVOT[0], y=PIVOT[1]),
        }
    atlas = {"frames": entries, "meta": {
        "image": asset + ".png", "format": "RGBA8888",
        "size": dict(w=w, h=h), "scale": "1", "animations": animations}}
    files = [png(pixels) for pixels in sheets]
    validate(atlas, sheets, files, structure)
    output.mkdir(parents=True, exist_ok=True)
    for suffix, data in zip((".png", "_mask.png"), files):
        (output / (asset + suffix)).write_bytes(data)
    (output / (asset + ".json")).write_text(json.dumps(atlas, indent=2) + "\n")

    color, mask = sheets
    teams = []
    for tint in ([40, 132, 255], [255, 48, 48]):
        team = color.copy()
        visible = mask[..., 3] > 0
        team[visible, :3] = mask[visible, :3] * tint // 255
        teams.append(team)
    preview = np.vstack(teams).repeat(4, axis=0).repeat(4, axis=1)
    (cache / "preview.png").write_bytes(png(preview))
