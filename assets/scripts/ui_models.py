"""Arayüz modelleri. Yerel eksenler sağ, derinlik ve yukarı."""

from math import pi

from characters import barbar, buyucu, dev, goblin, okcu
from characters.rig import Rig, joint


def knight(rig):
    head = joint(rig.root, (0, 0, 0))
    b = rig.block
    b(head, "iron", (0, 0, .31), (.53, .55, .42), 1.33, 8)
    b(head, "edge", (0, 0, .46), (.08, .58, .15))
    b(head, "gold", (0, 0, .55), (.17, .19, .12))
    b(head, "hair", (0, .08, .66), (.16, .36, .16), .68)
    b(head, "beard", (0, .29, .54), (.16, .16, .35), .6).rotation_euler.x = .45
    b(head, "dark", (0, -.06, .2), (.62, .6, .18), 1, 8)
    b(head, "edge", (0, -.05, .07), (.68, .69, .26), .69, 8)
    b(head, "gold", (0, -.04, .33), (.68, .68, .07), 1.1, 8)
    b(head, "gold", (0, -.4, .22), (.08, .065, .26), .6)
    for s in (-1, 1):
        b(head, "bone", (.135*s, -.36, .24), (.115, .03, .036)).rotation_euler.y = -.26*s
        b(head, "iron", (.095*s, -.37, .065), (.04, .035, .14)).rotation_euler.x = .38
    return head


# Şampiyon, omuz rengi, portre genişliği, göz hizasına göre merkez, dönüş
PORTRAITS = [
    (barbar, "iron", 1.08, .15, .36),
    (okcu, "iron", 1.00, .14, -.37),
    (dev, "leather", 1.32, .17, -.32),
    (goblin, "beard", 1.34, .18, .26),
    (buyucu, "iron", 1.52, .37, .24),
    (None, "iron", 1.21, .23, -.32),
]


def portrait(rig, spec):
    champion, cloth, width, center, yaw = spec
    rig.materials["team"] = rig.materials[cloth]
    if champion:
        root, _ = champion.build(rig.materials)
        body = root.children[0].children[0]
        # Gövdeye bağlı orta eklem baştır. Silahları kadraj dışında tut.
        head = max((o for o in body.children if o.type == "EMPTY" and o.location.x == 0), key=lambda o: o.location.z)
        head.parent = rig.root
        if champion == okcu:
            rig.rod(head, "bone", (.23, -.19, .34), (.35, -.08, .56), .035, 2)
            rig.block(head, "gold", (.23, -.21, .34), (.092, .08, .092)).rotation_euler.y = pi/4
        if champion == buyucu:
            for part in head.children:
                if part.location.z > .3:
                    part.location.z += .07
                elif part.active_material.name == "dark":
                    part.data.materials[0] = rig.materials["bone"]
        root.location.z = -8
    else:
        head = knight(rig)
    head.location = (0, 0, 0)
    b = rig.block
    b(rig.root, "boot", (0, 0, -.32), (.65, .47, .6), 1.4, 8)
    b(rig.root, cloth, (0, 0, -.09), (.75, .53, .15), .8, 8)
    b(rig.root, "gold", (0, -.285, -.15), (.12, .06, .12)).rotation_euler.y = pi/4
    for s in (-1, 1):
        x = s*.44
        b(rig.root, cloth, (x, 0, -.21), (.38, .57, .32), 1.32, 8)
        b(rig.root, "gold", (x, 0, -.18), (.44, .68, .055), 1.08, 8)
    return width, center, yaw, .01 if champion == buyucu else .12


def wood(rig):
    for x, z in ((-.46, -.35), (.46, -.35), (0, .44)):
        for mat, y, radius, length in [
            ("leather", 0, .92, 2.04), ("skin", -1.03, .76, .04),
            ("wood", -1.06, .51, .04), ("skin", -1.09, .32, .04),
            ("wood", -1.12, .13, .04),
        ]:
            rig.block(rig.root, mat, (x, y, z), (radius, radius, length),
                      1, 8).rotation_euler.x = pi/2
    return 3.1, .03, -.67, .45


def gold(rig):
    b = rig.block
    for x, y, count in ((-.42, .24, 5), (.45, -.22, 2)):
        for i in range(count):
            z = -.74 + i*.3
            b(rig.root, "wood", (x, y, z), (1.33, 1.33, .25), .93, 12)
            b(rig.root, "gold", (x, y, z+.1), (1.34, 1.34, .16), 1.03, 12)
        b(rig.root, "bone", (x, y, z+.18), (1.27, 1.27, .05), 1.05, 12)
        b(rig.root, "gold", (x, y, z+.21), (1.02, 1.02, .04), 1, 12)
        b(rig.root, "bone", (x, y, z+.25), (.5, .5, .07)).rotation_euler.z = pi/4
    return 2.72, 0, .06, .54


def banner(rig):
    b = rig.block
    b(rig.root, "wood", (-.83, 0, -.08), (.17, .17, 2.42))
    b(rig.root, "gold", (-.83, 0, 1.16), (.08, .08, .35), 5)
    for z in (-1.15, -.48, .87):
        b(rig.root, "gold", (-.83, 0, z), (.26, .26, .14))
    for x, y, z, angle, mat in [(.01, 0, .31, 0, "hair"), (.99, .16, .08, .51, "beard")]:
        w = 1.54 if not angle else .74
        for dz, color, h in [(0, mat, 1.25), (-.51, "gold", .085)]:
            b(rig.root, color, (x, y, z+dz), (w, .11 if not dz else .14, h)).rotation_euler.z = angle
    b(rig.root, "bone", (0, -.07, .38), (.54, .06, .54)).rotation_euler.y = pi/4
    b(rig.root, "beard", (0, -.12, .38), (.25, .06, .25)).rotation_euler.y = pi/4
    return 3.06, 0, -.22, .16


def speaker(rig):
    for mat, x, radius, length, taper in [
        ("iron", -.94, .86, .62, .94), ("gold", -.72, .95, .13, 1),
        ("edge", -.28, 1.93, .84, .42), ("iron", .14, 2, .16, 1),
        ("dark", .24, 1.63, .05, 1), ("gold", .32, .71, .24, 1.25),
    ]:
        rig.block(rig.root, mat, (x, 0, 0), (radius, radius, length),
                  taper, 10).rotation_euler.y = pi/2
    return 3.12, 0, -.38, .16


def meteor(rig):
    import bpy

    bpy.ops.mesh.primitive_ico_sphere_add(subdivisions=2, radius=.74)
    rock = bpy.context.object
    rock.parent = rig.root
    rock.location = (-.38, 0, -.38)
    for key in ("boot", "leather", "brow", "hair", "wood"):
        rock.data.materials.append(rig.materials[key])
    for face in rock.data.polygons:
        face.material_index = (0, 1, 2, 0, 4, 1, 3)[face.index % 7]
    return 3.2, 0, 0, 0
