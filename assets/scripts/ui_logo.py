"""MicroWars için piksel harfler ve çapraz kılıçlar."""

import numpy as np

# Her satır bir bit maskesi. M ve W büyük baş harfler.
LETTERS = {
    "M": (9, [0x183, 0x1c7, 0x1ef, 0x1ff, 0x1bb, 0x193, 0x183, 0x183, 0x183]),
    "I": (4, [15, 15, 6, 6, 6, 6, 6, 15, 15]),
    "C": (7, [62, 127, 99, 96, 96, 96, 99, 127, 62]),
    "R": (7, [126, 127, 99, 99, 127, 126, 110, 103, 99]),
    "O": (7, [62, 127, 99, 99, 99, 99, 99, 127, 62]),
    "W": (9, [0x183, 0x183, 0x183, 0x193, 0x1bb, 0x1bb, 0x1ff, 0xee, 0xc6]),
    "A": (7, [28, 62, 119, 99, 99, 127, 127, 99, 99]),
    "S": (7, [63, 127, 96, 96, 126, 127, 3, 127, 126]),
}


def swords(colors, outline, width, height, tip=61, direction=(4, 3), guard_at=32):
    image = np.zeros((height, width, 4), dtype=np.uint8)
    y, x = np.indices(image.shape[:2])
    a, b = direction
    for side in (-1, 1):
        # Kılıcın boyuna ve enine yerel koordinatları.
        dx = side*(x-(width-1)/2)
        u = (dx*a - (y-height/2)*b)/5
        v = (dx*b + (y-height/2)*a)/5
        blade = (u > -guard_at-2) & (u < tip-abs(v)*2) & (abs(v) < 6)
        image[blade] = colors[24]
        image[blade & (v < 0)] = colors[26]
        image[blade & (v > 4)] = colors[23]
        image[(u < -guard_at-1) & (u > -52) & (abs(v) < 3)] = colors[5]
        image[(u < -guard_at-1) & (u > -52) & (abs(v) < 3) & (u % 4 < 1)] = colors[2]
        for start, end, length in [(-guard_at-5, -guard_at, 13), (-53, -49, 4)]:
            guard = (u >= start) & (u <= end) & (abs(v) <= length)
            image[guard] = colors[14]
            image[guard & (u > end-2)] = colors[21]
    return outline(image, 2)


def logo(colors, outline):
    image = swords(colors, outline, 256, 80)
    y, x = np.indices(image.shape[:2])

    letters = np.zeros_like(image)
    left = 14
    for index, char in enumerate("MICROWARS"):
        w, rows = LETTERS[char]
        height = 36 if char in "MW" else 27
        top = 23 + round(7*((left+w*1.5-128)/120)**2) - (height-27)*2//3
        col = (x-left)//3
        row = (y-top)*9//height
        bits = np.array(rows)[row.clip(0, 8)]
        face = (row >= 0) & (row < 9) & (col >= 0) & (col < w)
        face &= ((bits >> (w-1-col).clip(0, w-1)) & 1) == 1
        light, upper, lower, bevel, depth = ((31, 26, 25, 24, 23) if index < 5 else
                                             (21, 20, 14, 6, 4))
        letters[np.roll(face, 3, 0)] = colors[depth]
        letters[np.roll(face, 2, 0)] = colors[bevel]
        letters[face] = colors[lower]
        letters[face & (row < 4)] = colors[upper]
        letters[face & ~np.roll(face, 1, 0)] = colors[light]
        left += w*3 + (8 if char == "O" else 4)
    outline(letters, 3)
    visible = letters[..., 3] > 0
    image[(x >= 94) & (x < 142) & (y >= 23) & (y < 51)] = colors[0]
    image[visible] = letters[visible]
    for cx, cy in [(17, 22), (161, 17)]:
        sparkle = (abs(x-cx)+1)*(abs(y-cy)+1) <= 5
        image[sparkle] = colors[31]
    return image
