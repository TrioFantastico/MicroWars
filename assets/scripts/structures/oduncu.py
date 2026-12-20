from math import pi


def build(model, state, frame):
    b = model.solid
    ruined = state == "destroyed"
    logs = [(.28, .35), (.67, .35), (.48, .7)]
    if not ruined:
        logs += [(.09, .7), (.29, 1.05)]
    for x, z in logs:
        b("leather", (x, .14, z), (.4, .4, 1.64), rot=(pi/2, 0, 0), sides=8)
        b("skin", (x, -.69, z), (.31, .31, .05), rot=(pi/2, 0, 0), sides=8)
        b("wood", (x, -.72, z), (.14, .14, .03), rot=(pi/2, 0, 0), sides=8)
    if ruined:
        return
    b("wood", (-.43, .25, .74), (.82, 1.23, 1.15))
    for y in (-.36, .84):
        for x in (-.82, -.04):
            b("boot", (x, y, .78), (.14, .14, 1.3))
    for i in range(5):
        b("team" if i == 2 else "hair", (-.42, -.45+i*.31, 1.47),
          (1.19, .3, .2), rot=(0, -.32, 0))
    b("leather", (-.5, -.68, .42), (.6, .6, .54), .86, sides=9)
    b("skin", (-.5, -.68, .7), (.46, .46, .05), sides=9)
    b("wood", (-.41, -.72, 1.12), (.1, .11, .99), rot=(0, .48, 0))
    b("edge", (-.72, -.72, .87), (.41, .17, .33), .63, (0, .21, 0))
