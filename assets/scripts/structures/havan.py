from math import cos, sin


def build(model, state, frame):
    b = model.solid
    if state == "destroyed":
        b("iron", (.12, .35, .53), (.79, .79, .98), rot=(0, 1.32, 0), sides=10)
        b("dark", (.6, .35, .66), (.61, .61, .08), rot=(0, 1.32, 0), sides=10)
        return

    b("boot", (0, 0, .35), (1.85, 1.85, .4), .93, sides=10)
    b("team", (0, 0, .59), (1.72, 1.72, .22), sides=10)
    b("iron", (0, 0, .74), (1.66, 1.66, .16), .89, sides=10)
    for x in (-.67, .67):
        b("wood", (x, .06, .97), (.25, 1.1, .57), .72)
        b("gold", (x, .06, 1.16), (.36, .36, .4), rot=(0, 1.57, 0), sides=8)

    attack = state == "attack"
    recoil = (.03, .29, .16, .06)[frame] if attack else 0
    angle = .53

    def barrel(mat, distance, diameter, length, top=1):
        d = distance - recoil
        b(mat, (0, .18-d*sin(angle), 1+d*cos(angle)), (diameter, diameter, length),
          top, (angle, 0, 0), 12)

    barrel("iron", .62, 1.19, 1.46, .84)
    barrel("boot", .38, 1.22, .18)
    barrel("team", .89, 1.14, .21)
    barrel("gold", 1.19, 1.21, .26)
    barrel("dark", 1.35, .89, .06)
    if attack:
        barrel(("hair", "bone", "beard", "boot")[frame], 1.39, .74, .04)
        if frame == 1:
            barrel("hair", 1.69, 1.07, .58, .44)
            barrel("bone", 2.09, .86, .85, .07)
        elif frame >= 2:
            for i in range(3):
                s = .61 - .12*i - .16*(frame-2)
                b("edge" if i else "iron", ((i-1)*.39, -.86, 2.29+.28*i+.43*(frame-2)),
                  (s, s, s), .58, (.45, .56, i), 7)
