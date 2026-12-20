from characters.rig import Rig, joint


def build(materials):
    rig = Rig(materials, shoulder=.29, width=.145, stance=.12)
    body, block = rig.body, rig.block
    block(body, "leather", (0, 0, .255), (.48, .35, .5), .72)
    block(body, "team", (0, 0, .085), (.43, .37, .17))
    block(body, "team", (0, .185, .15), (.42, .135, .69), 1.42).rotation_euler.x = .18
    head = joint(body, (0, -.045, .49))
    block(head, "skin", (0, -.05, .195), (.46, .44, .4))
    block(head, "hair", (0, .075, .225), (.57, .39, .48), .95, 8)
    block(head, "team", (0, 0, .425), (.48, .45, .25), 1.39, 8)
    block(head, "hair", (0, .34, .265), (.21, .22, .47), .55).rotation_euler.x = .65
    rig.eyes(head, .27)
    for s in (-1, 1):
        block(head, "hair", (s*.242, -.18, .18), (.09, .18, .46), .72)
    arm = rig.arms[1]
    block(arm, "leather", (0, 0, -.45), (.16, .17, .3))
    block(arm, "skin", (0, 0, -.61), (.18, .19, .17))
    bow = joint(arm, (0, 0, -.61))
    block(bow, "leather", (0, 0, 0), (.095, .11, .32))
    arrow = joint(bow, (0, 0, .07))
    rig.rod(arrow, "bone", (0, 0, 0), (0, -.81, 0), .048)
    rig.rod(arrow, "edge", (0, -.78, 0), (0, -.94, 0), .024, 5)
    strings = []
    for s in (-1, 1):
        mid, tip = (0, .135, s*.445), (0, .46, s*.77)
        rig.rod(bow, "gold", (0, 0, s*.12), mid, .102, 1.22)
        rig.rod(bow, "wood", mid, tip, .075, 1.48)
        block(bow, "gold", tip, (.085, .085, .09))
        strings.append(rig.rod(bow, "bone", tip, (0, .46, 0), .043))
    move = rig.animate(head, (-81, -25), [
        (-88, -72, -4, 8, .02), (-95, -104, -7, 19, .035),
        (-94, -116, -2, 23, .01), (-87, -82, 2, 18, 0),
        (-77, -47, 1, 9, -.01), (-81, -25, 0, 0, 0)
    ], right_hand=True)

    def pose(anim, i):
        move(anim, i)
        arm.rotation_euler.z = .45 if anim in ("idle", "walk") else 0
        draw = (0, .24, 0, 0, 0, 0)[i] if anim == "attack" else 0
        arrow.location.y = .46 + draw - (.18 if i == 2 else 0)
        arrow.scale = (1 if anim == "attack" and i <= 2 else 0,) * 3
        for s, string in zip((-1, 1), strings):
            string.location.y = .46 + draw/2
            string.rotation_euler.x = s*.32 if draw else 0
            string.scale.z = 1.055 if draw else 1
        rig.arms[0].rotation_euler.z = (.65, .93, .15, 0, 0, 0)[i] if anim == "attack" else 0
        tilt, yaw = (8, 8) if anim == "attack" and i < 4 else (6, 34)
        angle = 0
        if anim == "death":
            arm.rotation_euler.x = (-1.18, -1.42, -1.56, -1.28, -.62, -.25)[i]
            angle = (37, 55, 77, 90, 90, 90)[i]
            tilt, yaw = 0, 24
        rig.orient(bow, (angle, tilt, yaw))

    return rig.root, pose
