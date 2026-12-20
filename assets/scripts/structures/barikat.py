def build(model, state, frame):
    b = model.solid
    ruined = state == "destroyed"
    for i in range(6):
        x = (i-2.5)*.32
        h = .21 + .09*(i % 3) if ruined else 1.08 + .17*(i % 2)
        b("wood" if i % 2 else "leather", (x, 0, .16+h/2), (.31, .42, h))
        b("skin", (x, 0, .3+h), (.31, .42, .28), .04)
    if ruined:
        return
    for x in (-.65, .65):
        for side in (-1, 1):
            b("boot", (x, .51*side, .56), (.22, .2, 1.1), rot=(.71*side, 0, 0))
    for z in (.53, 1.04):
        b("wood", (0, -.26, z), (1.98, .16, .18))
        for x in (-.8, .8):
            b("edge", (x, -.36, z), (.1, .07, .1))
    b("iron", (0, -.38, .82), (.78, .16, .8), .85)
    b("team", (0, -.47, .82), (.62, .06, .64), .85)
    b("gold", (0, -.52, .82), (.23, .06, .23), rot=(0, .785, 0))
