from math import sqrt

PIVOT = (0.5, 0.75)
PIXELS_PER_UNIT = 32 / sqrt(2)
CAMERA = (60, 0, 45)
SUN = (36, 18, -22)
SUN_POWER = 2.45
FILL = 0.4
DIRECTIONS = {"G": 45, "GD": 90, "D": 135, "KD": 180, "K": 225}
ANIMATIONS = {
    "idle": {"frames": 4, "fps": 6, "loop": True},
    "walk": {"frames": 6, "fps": 10, "loop": True},
    "attack": {"frames": 6, "fps": 10, "loop": False},
    "death": {"frames": 6, "fps": 10, "loop": False},
}

# sRGB, gölgelerden parlak yüzeylere
PALETTE = """
181526 282038 402739 60313a 874239 b65c3b dd804a ffa962 ffd18a
441d2b 76252a a93623 d94c20 ff7526 ffac3b
332235 553342 77453c a56a42 d79955 ffd767 fff2af
30314c 495573 7287a1 acc4cf e2f6ff
494949 787878 a8a8a8 d8d8d8 ffffff
""".split()
GRAY = [73, 120, 168, 216, 255]
MATERIALS = {
    "team": "e4e4e4", "skin": "ffab68", "nose": "ee8649",
    "hair": "ea521b", "beard": "c53915", "brow": "541823",
    "leather": "66383a", "boot": "402638", "wood": "aa6030",
    "iron": "687f9d", "edge": "d5eeff", "gold": "ffbe32",
    "dark": "201927", "bone": "fff0aa",
}

# Sprite paletini değiştirmeden zemin için yakın tonlar.
TERRAIN = {
    "grass": {
        "palette": "709453 789c57 80a35b 86a95e 8caf61 93b565 9bbc6a".split(),
        "tufts": 1850,
    },
    "dry": {
        "palette": "aa925d b29a63 baa169 c1a76e c7ad73 cdb377 d5bb7d".split(),
        "tufts": 1050,
    },
    "dirt": {
        "palette": "816443 886c49 90734e 977953 9d7f58 a4855d ac8d63".split(),
        "tufts": 0,
    },
}

# Ot, taş ve çiçeklerde gölgeden ışığa.
DECOR = {
    "tuft": "657544 748949 899d51 a0ae60 b7bf72".split(),
    "stone": "736858 847965 978e79 aaa28c bdb49c".split(),
    "flower": "ad8651 c69e5a d9b767 e6cf8b f1dfab".split(),
}
