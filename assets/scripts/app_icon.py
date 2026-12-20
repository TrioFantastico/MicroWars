"""Android için katmanlı amblem ve açılış ekranı. render_ui.py ile üretilir."""

import numpy as np

import sheet
from ui_logo import LETTERS, swords


def emblem(colors, outline):
    image = swords(colors, outline, 128, 128, tip=58, direction=(3, 4), guard_at=37)
    y, x = np.indices((128, 128))
    dx = abs(x-63.5)
    # Altın çerçeveli kalkan. Çentikli yanlar kılıç kabzalarını açıkta bırakır.
    for inset, top, bottom in [(0, 0, 0), (3, 21, 6), (5, 20, 14),
                               (9, 9, 9), (11, 12, 11)]:
        shield = (y >= 22+inset+dx*.28) & (dx <= 39-inset)
        shield &= (y <= 113-inset-dx*.74) & (y <= 155-inset*2-dx*2.3)
        image[shield] = colors[top]
        image[shield & (y > 57)] = colors[bottom]
        if inset == 11:
            image[shield & (x >= 64) & (y > 57)] = colors[10]

    # Logodaki M, aynı çelik yüzey ve gölge basamaklarıyla.
    width, rows = LETTERS["M"]
    glyph = np.zeros_like(image)
    row, col = (y-44)//4, (x-41)//5
    face = (row >= 0) & (row < len(rows)) & (col >= 0) & (col < width)
    face &= ((np.array(rows)[row.clip(0, len(rows)-1)] >>
              (width-1-col).clip(0, width-1)) & 1) == 1
    glyph[np.roll(face, 4, 0)] = colors[23]
    glyph[np.roll(face, 2, 0)] = colors[24]
    glyph[face] = colors[25]
    glyph[face & (row < 4)] = colors[26]
    glyph[face & ~np.roll(face, 2, 0)] = colors[31]
    outline(glyph, 2)
    visible = glyph[..., 3] > 0
    image[visible] = glyph[visible]
    image[(abs(x-64)+1)*(abs(y-25)+1) <= 7] = colors[31]
    return image


def center(canvas, image):
    h, w = image.shape[:2]
    y, x = (canvas.shape[0]-h)//2, (canvas.shape[1]-w)//2
    visible = image[..., 3] > 0
    canvas[y:y+h, x:x+w][visible] = image[visible]
    return canvas


def generate(output, colors, outline, scale, title):
    output.mkdir(parents=True, exist_ok=True)
    mark = emblem(colors, outline)
    background = np.full((1024, 1024, 4), colors[22], dtype=np.uint8)
    icon = center(background.copy(), scale(mark, 8))
    foreground = center(np.zeros_like(background), scale(mark, 5))
    # Android'in 108 dp katmanında merkezdeki 66 dp çaplı daire.
    y, x = np.nonzero(foreground[..., 3])
    if np.hypot(abs(x-511.5)+.5, abs(y-511.5)+.5).max() > 1024*33/108:
        raise ValueError("Amblem güvenli alanı aşıyor")
    splash = np.full((2732, 2732, 4), colors[1], dtype=np.uint8)
    center(splash, scale(title, 4))
    data = sheet.png(icon)
    for filename in ("icon-1024.png", "icon-only.png"):
        (output / filename).write_bytes(data)
    for name, pixels in [("icon-foreground", foreground), ("icon-background", background),
                         ("splash", splash)]:
        (output / f"{name}.png").write_bytes(sheet.png(pixels))

    # Başlatıcının 72 dp görünür alanında daire ve yuvarlatılmış kare.
    adaptive = background.copy()
    visible = foreground[..., 3] > 0
    adaptive[visible] = foreground[visible]
    axis = np.floor((np.arange(256)+.5)*1024/384+1024/6).astype(int)
    crop = adaptive[axis[:, None], axis]
    y, x = np.abs(np.indices((256, 256))-127.5)/128
    circle, rounded = crop.copy(), crop.copy()
    circle[x*x+y*y > 1] = 0
    rounded[x**4+y**4 > 1] = 0
    return icon[::4, ::4], circle, rounded, splash[::10, ::10]
