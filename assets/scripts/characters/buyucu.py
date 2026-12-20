from characters.rig import Rig, joint


def build(materials):
    rig = Rig(materials)
    body, block = rig.body, rig.block
    block(body, "dark", (0, 0, .27), (.52, .35, .54), .74)
    block(body, "team", (0, 0, -.06), (.42, .36, .43), 1.65, 8)
    block(body, "gold", (0, 0, .12), (.49, .41, .08))
    head = joint(body, (0, -.04, .48))
    block(head, "skin", (0, 0, .17), (.5, .45, .37))
    block(head, "edge", (0, -.18, -.05), (.51, .28, .42), .24)
    block(head, "edge", (0, .17, .11), (.53, .2, .39))
    rig.eyes(head, .23)
    block(head, "dark", (0, 0, .335), (1, .96, .08), 1.07, 8)
    block(head, "team", (0, 0, .57), (.25, .25, .45), 2.9, 8)
    block(head, "gold", (0, 0, .42), (.63, .63, .09), 1.2, 8)
    rig.rod(head, "team", (0, 0, .74), (.15, .08, 1.01), .027, 10)
    staff = joint(rig.arms[1], (0, 0, -.41))
    block(staff, "wood", (0, 0, .15), (.09, .09, 1.25))
    block(staff, "gold", (0, 0, .75), (.23, .23, .16), .48)
    block(staff, "edge", (0, 0, .9), (.28, .28, .19), .42)
    block(staff, "edge", (0, 0, 1.08), (.03, .03, .18), 9.4)
    move = rig.animate(head, (-46, -19), [
        (-74, -65, -5, -9, .02), (-91, -119, -8, -13, .04),
        (-85, -83, 12, 15, -.05), (-72, -62, 10, 11, -.04),
        (-56, -37, 4, 4, -.01), (-46, -19, 0, 0, 0)
    ], step=26, right_hand=True)

    def pose(anim, i):
        move(anim, i)
        angle = (-13, -26, 41, 35, 18, 6)[i] if anim == "attack" else 6
        if anim == "death":
            angle = (-9, -30, -54, -76, -93, -90)[i]
        rig.orient(staff, (angle, 19 if anim != "death" else 0, 0))

    return rig.root, pose
