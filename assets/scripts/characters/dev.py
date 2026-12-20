from characters.rig import Rig, joint

FRAME_SIZE = 96


def build(materials):
    rig = Rig(materials, scale=1.45, shoulder=.49, width=.315, stance=.18)
    block, body = rig.block, rig.body
    block(body, "skin", (0, 0, .31), (.92, .6, .65), .68, 8)
    block(body, "leather", (0, 0, .01), (.62, .47, .24), 1.14)
    block(body, "team", (0, 0, .13), (.75, .56, .17))
    block(body, "gold", (0, -.29, .13), (.18, .065, .15))
    head = joint(body, (0, -.12, .58))
    block(head, "skin", (0, 0, .19), (.59, .52, .41), 1.08)
    block(head, "nose", (0, -.29, .135), (.19, .14, .11))
    block(head, "iron", (0, 0, .41), (.48, .46, .21), 1.5, 8)
    block(head, "gold", (0, 0, .33), (.72, .67, .072), 1, 8)
    rig.eyes(head, .275)
    for s, arm in zip((-1, 1), rig.arms):
        rig.rod(head, "bone", (.28*s, 0, .39), (.51*s, 0, .56), .065, 2.3)
        block(arm, "iron", (0, 0, -.37), (.4, .41, .29), 1.09)
        block(arm, "gold", (0, 0, -.26), (.418, .43, .07))
    # İki yumrukla yere vurur.
    pose = rig.animate(head, (-27, -27), [
        (-88, -88, -6, 0, .02), (-148, -148, -14, 0, .045),
        (-65, -65, 41, 0, -.18), (-53, -53, 38, 0, -.18),
        (-37, -37, 15, 0, -.08), (-27, -27, 0, 0, 0)
    ], step=27)
    return rig.root, pose
