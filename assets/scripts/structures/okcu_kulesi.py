from math import atan2, hypot, pi


def build(model, state, frame):
    b = model.solid
    if state == "destroyed":
        b("wood", (.35, .28, .43), (.31, 1.33, .26), rot=(.23, 0, .52))
        b("gold", (-.42, -.46, .39), (.16, .16, .43), .07, (0, -1.15, 0))
        return

    b("iron", (0, 0, .43), (1.64, 1.64, .54), .84)
    b("leather", (0, 0, 1.33), (1.31, 1.31, 1.41), .7)
    for x in (-.57, .57):
        for y in (-.57, .57):
            b("wood", (x, y, 1.4), (.23, .23, 1.59))
    for sign in (-1, 1):
        b("wood", (0, -.64, 1.35), (.14, .11, 1.68), rot=(0, sign*.71, 0))
        b("wood", (.64, 0, 1.35), (.11, .14, 1.68), rot=(sign*.71, 0, 0))
    b("boot", (0, 0, 2.1), (1.83, 1.83, .24))
    b("team", (0, 0, 2.31), (1.71, 1.71, .26))
    b("wood", (0, 0, 2.51), (1.86, 1.86, .15))
    for x in (-.77, .77):
        for y in (-.77, .77):
            b("boot", (x, y, 2.66), (.28, .28, .38))
            b("gold", (x, y, 2.89), (.29, .29, .21), .18)
    b("iron", (0, 0, 2.83), (.65, .65, .53), .66, sides=8)

    # Arbaletin iki kolu ve kiriş, çekiş mesafesine göre hareket eder.
    attack = state == "attack"
    draw = (.41, .77, .03, .13)[frame] if attack else .22
    b("leather", (0, 0, 3.12), (.26, 1.49, .22))
    for sign in (-1, 1):
        bend = .19 + draw*.51
        b("gold", (sign*.44, -.55+bend/2, 3.21), (hypot(.88, bend), .14, .16),
          rot=(0, 0, sign*atan2(bend, .88)))
        b("bone", (sign*.44, -.55+bend+draw/2, 3.21), (hypot(.88, draw), .05, .05),
          rot=(0, 0, -sign*atan2(draw, .88)))
    if not attack or frame < 3:
        y = -1.45 if attack and frame == 2 else -.38 + draw*1.51
        b("bone", (0, y-.52, 3.28), (.09, 1.04, .09))
        b("edge", (0, y-1.19, 3.28), (.31, .22, .39), .05, (pi/2, 0, 0))
