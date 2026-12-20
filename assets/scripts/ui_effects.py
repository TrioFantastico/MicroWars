"""Okçu efektleri. render_ui.py ile ortak paletten üretilir."""

import json

import numpy as np

import sheet


def arrow(colors):
    image = np.zeros((8, 24, 4), dtype=np.uint8)
    # Kemik gövde, kızıl tüyler, bağ ve çelik uç.
    image[2:6, 3:20] = colors[0]
    image[3, 2:19] = colors[21]
    image[4, 2:19] = colors[20]
    image[3:5, 7:8] = colors[5]
    image[3:5, 16:17] = colors[17]
    for y, (left, right) in enumerate([(0, 5), (1, 6), (2, 7)]):
        for row, shade in [(y+1, 13), (6-y, 11)]:
            image[row, left:right] = colors[0]
            image[row, left+1:right-1] = colors[shade]
    for y, end in enumerate((18, 20, 22, 24)):
        for row, shade in [(y, 26), (7-y, 25)]:
            image[row, 16:end] = colors[0]
            image[row, 17:end-1] = colors[shade]
    return image


def trail(colors, phase):
    image = np.zeros((8, 48, 4), dtype=np.uint8)
    x = np.arange(48)
    for i, (start, opacity, shade) in enumerate([(0, 185, 21), (16, 78, 20), (34, 32, 14)]):
        alpha = np.maximum(x-start, 0)*opacity//(47-start)
        for row in (3-i, 4+i):
            image[row, alpha > 0] = colors[shade]
            image[row, :, 3] = alpha
    # Dört karede parıltılar okun arkasına doğru kayarak söner.
    for offset in (0, 16, 32):
        x = 45-offset-phase*4
        y = 1 if offset == 16 else 6
        image[y, x:x+3] = colors[21]
        image[y, x:x+3, 3] = np.arange(1, 4)*x*210//135
    return image


def orb(colors, phase):
    image = np.zeros((16, 16, 4), dtype=np.uint8)
    y, x = np.indices((16, 16))-7.5
    distance = np.hypot(x, y)
    for radius, shade, alpha in [(8, 25, 65), (6.5, 26, 175), (5.5, 23, 255),
                                 (4.5, 24, 255), (3.5, 26, 255)]:
        mask = distance < radius
        image[mask] = colors[shade]
        image[mask, 3] = alpha
    # Zıt iki ışık yayı çekirdeğin çevresinde döner.
    angle = np.arctan2(y, x) - phase*np.pi/4
    arc = (distance >= 4) & (distance < 6) & (np.cos(2*angle) > .25)
    image[arc] = colors[26]
    image[(distance > 5) & (distance < 7) & (np.cos(2*angle) > .96)] = colors[21]
    image[abs(x)+abs(y) <= (2, 3, 4, 3)[phase]] = colors[31]
    return image


def sparks(colors):
    y, x = np.abs(np.indices((16, 16))-7.5)
    frames = []
    for i in range(4):
        image = np.zeros((16, 16, 4), dtype=np.uint8)
        radius = (3, 6, 7, 7)[i]
        rays = (np.minimum(x, y) < 1) & (np.maximum(x, y) < radius)
        rays |= (x == y) & (x < radius-1)
        image[rays & (x+y > (0, 0, 4, 6)[i])] = colors[(20, 14, 13, 6)[i]]
        if i < 2:
            image[x+y <= 3+i] = colors[20]
            image[x+y <= 2+i] = colors[31]
        else:
            image[(x+y == 7+2*i) & (abs(x-y) == 2)] = colors[20]
        if i == 3:
            image[image[..., 3] > 0, 3] = 128
        frames.append(image)
    return frames


def generate(output, colors):
    output.mkdir(parents=True, exist_ok=True)
    groups = {
        "arrow": [arrow(colors)],
        "arrow_trail": [trail(colors, i) for i in range(4)],
        "magic_orb": [orb(colors, i) for i in range(4)],
        "hit_spark": sparks(colors),
    }
    entries, animations = {}, {}
    # Her kareyi bir piksel saydam kenarla paketle.
    rows = [[], []]
    for name, frames in groups.items():
        if len(frames) > 1:
            animations[name] = dict(frames=len(frames), fps=20, loop=name != "hit_spark")
        for i, frame in enumerate(frames):
            key = name if len(frames) == 1 else f"{name}_{i:02}"
            rows[0 if frame.shape[0] == 8 else 1].append((key, frame))
    width = max(sum(frame.shape[1]+2 for _, frame in row) for row in rows)
    height = sum(max(frame.shape[0] for _, frame in row)+2 for row in rows)
    pixels = np.zeros((height, width, 4), dtype=np.uint8)
    y = 1
    for row in rows:
        x = 1
        for key, frame in row:
            h, w = frame.shape[:2]
            pixels[y:y+h, x:x+w] = frame
            entries[key] = {
                "frame": dict(x=x, y=y, w=w, h=h), "rotated": False, "trimmed": False,
                "spriteSourceSize": dict(x=0, y=0, w=w, h=h),
                "sourceSize": dict(w=w, h=h), "pivot": dict(x=.5, y=.5),
            }
            x += w+2
        y += max(frame.shape[0] for _, frame in row)+2
    atlas = {"frames": entries, "meta": {
        "image": "effects.png", "format": "RGBA8888", "scale": "1",
        "size": dict(w=width, h=height), "animations": animations,
    }}
    (output / "effects.png").write_bytes(sheet.png(pixels))
    (output / "effects.json").write_text(json.dumps(atlas, indent=2) + "\n")
    return groups
