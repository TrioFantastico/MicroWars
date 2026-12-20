from characters.rig import Rig, joint


def build(materials):
    rig = Rig(materials, scale=.86, height=.36, shoulder=.33, skin="iron")
    body, block = rig.body, rig.block
    block(body, "leather", (0, .04, .28), (.55, .46, .49), .7)
    block(body, "team", (0, 0, .08), (.52, .41, .2))
    block(body, "team", (0, .22, .32), (.48, .17, .37), 1.18)
    head = joint(body, (0, -.175, .43))
    block(head, "iron", (0, 0, .18), (.65, .53, .48), .76)
    block(head, "team", (0, 0, .38), (.68, .56, .135), 1, 8)
    block(head, "hair", (0, .06, .49), (.11, .4, .18), 1.55)
    rig.eyes(head, .25, "gold")
    rig.rod(head, "iron", (0, -.22, .18), (0, -.43, .07), .049, 3)
    for s in (-1, 1):
        rig.rod(head, "iron", (.24*s, 0, .2), (.63*s, .15, .45), .035, 7)
        rig.rod(head, "bone", (.13*s, -.24, -.02), (.155*s, -.28, .09), .025, 3)
    knife = joint(rig.arms[0], (0, 0, -.41))
    block(knife, "gold", (0, 0, .115), (.09, .29, .068))
    block(knife, "edge", (0, 0, .34), (.026, .035, .41), 4)
    move = rig.animate(head, (-53, -12), [
        (-24, -45, -8, -20, .02), (15, -67, -13, -34, .05),
        (-121, 14, 14, 32, -.065), (-102, 9, 12, 26, -.05),
        (-74, -4, 5, 10, -.02), (-53, -12, 0, 0, 0)
    ], hunch=29, step=45)

    def pose(anim, i):
        move(anim, i)
        angle = (12, -15, 97, 108, 73, 51)[i] if anim == "attack" else 51
        rig.orient(knife, (-93, 0, 0) if anim == "death" else (angle, -17, -18))

    return rig.root, pose
