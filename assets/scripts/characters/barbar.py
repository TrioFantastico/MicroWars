from math import cos, pi, radians, sin

from mathutils import Euler

import bpy


def build(materials):
    def joint(parent, position):
        obj = bpy.data.objects.new("Joint", None)
        bpy.context.collection.objects.link(obj)
        obj.parent = parent
        obj.location = position
        return obj

    def mesh(parent, material, position, vertices, faces):
        data = bpy.data.meshes.new(material)
        data.from_pydata(vertices, [], faces)
        data.materials.append(materials[material])
        obj = bpy.data.objects.new(material, data)
        bpy.context.collection.objects.link(obj)
        obj.parent = parent
        obj.location = position
        return obj

    def block(parent, material, position, size, taper=1, cut=0):
        x, y, z = (v/2 for v in size)
        ring = [(-x, -y), (x, -y), (x, y), (-x, y)]
        if cut:
            ring = [(-x+cut, -y), (x-cut, -y), (x, -y+cut), (x, y-cut),
                    (x-cut, y), (-x+cut, y), (-x, y-cut), (-x, -y+cut)]
        n = len(ring)
        vertices = [(a*taper, b*taper, -z) for a, b in ring] + [(a,b,z) for a,b in ring]
        faces = [list(reversed(range(n))), list(range(n, 2*n))]
        faces += [(i, (i+1)%n, (i+1)%n+n, i+n) for i in range(n)]
        return mesh(parent, material, position, vertices, faces)

    root = joint(None, (0, 0, 0))
    hip = joint(root, (0, 0, .45))
    body = joint(hip, (0, 0, 0))
    block(body, "skin", (0, 0, .29), (.68, .43, .54), .66, .09)
    block(body, "leather", (0, 0, .01), (.49, .36, .22), 1.19)
    block(body, "team", (0, 0, .12), (.59, .44, .15), .97)
    block(body, "gold", (0, -.235, .12), (.15, .05, .13))
    head = joint(body, (0, -.045, .55))
    block(head, "skin", (0, 0, .21), (.56, .52, .42), .93)
    block(head, "hair", (0, .015, .435), (.59, .55, .17), 1.06, .085)
    block(head, "beard", (0, .21, .20), (.60, .23, .44), .88)
    block(head, "hair", (0, .07, .525), (.23, .40, .12), 1.25).rotation_euler.x = .25
    block(head, "beard", (0, -.178, .005), (.54, .31, .34), .61)
    block(head, "nose", (0, -.304, .187), (.118, .115, .103), 1.2)
    arms, legs = [], []
    for side in (-1, 1):
        block(head, "dark", (.126*side, -.262, .24), (.067, .04, .096))
        block(head, "brow", (.126*side, -.278, .303), (.202, .05, .063)).rotation_euler.y = -.29*side
        block(head, "hair", (.113*side, -.342, .09), (.245, .093, .109)).rotation_euler.y = .32*side
        leg = joint(hip, (.151*side, 0, 0))
        legs.append(leg)
        block(leg, "skin", (0, 0, -.17), (.19, .19, .24))
        block(leg, "boot", (0, -.041, -.35), (.23, .32, .20))
        block(leg, "wood", (0, 0, -.254), (.241, .243, .066))
        arm = joint(body, (.395*side, 0, .45))
        arms.append(arm)
        block(arm, "skin", (0, 0, -.155), (.213, .23, .37), .86)
        block(arm, "team", (0, 0, .005), (.283, .351, .22), 1.14, .055)
        block(arm, "leather", (0, 0, -.282), (.23, .252, .124))
        block(arm, "skin", (0, -.027, -.403), (.215, .243, .18), .87)

    axe = joint(arms[0], (0, -.04, -.403))
    block(axe, "wood", (0, 0, .19), (.084, .084, .86))
    block(axe, "gold", (0, 0, -.222), (.123, .12, .077))
    block(axe, "iron", (0, .032, .515), (.174, .265, .204))
    block(axe, "gold", (0, 0, .517), (.189, .078, .224))
    # Balta ağzı sapa doğru daralır.
    for material, start, end, h1, h2 in [
        ("iron", -.08, -.30, .08, .185), ("edge", -.30, -.395, .185, .219)
    ]:
        vertices = [(x, y, z) for x in (-.07, .07) for y,z in
                    [(start,-h1), (start,h1), (end,h2), (end,-h2)]]
        mesh(axe, material, (0, 0, .515), vertices,
             [(3,2,1,0), (4,5,6,7), (0,1,5,4), (1,2,6,5), (2,3,7,6), (3,0,4,7)])

    def pose(anim, i):
        lift = lean = twist = fall = 0
        swing, free, blade = -34, -13, -12
        stride = 0
        if anim == "idle":
            breath = sin(i*pi/2)
            lift = .025*breath
            swing += 6*breath
            blade += 7*breath
            twist = 4*cos(i*pi/2)
        elif anim == "walk":
            phase = i*pi/3
            stride = 34*cos(phase)
            lift = -.033*cos(2*phase)
            lean = 9
            swing += .85*stride
            free -= stride
            twist = .25*stride
            blade += .32*stride
        elif anim == "attack":
            swing = [-84, -128, -78, -53, -42, -34][i]
            free = [-32, -50, 32, 24, 5, -13][i]
            blade = [-32, -63, 65, 89, 36, -12][i]
            lean = [-6, -13, 17, 21, 8, 0][i]
            twist = [-12, -16, 9, 10, 4, 0][i]
            lift = [0, .03, -.065, -.09, -.03, 0][i]
        elif anim == "death":
            fall = [6, 23, 49, 74, 94, 90][i]
            lift = [0, -.055, -.115, -.16, -.113, -.15][i]
            swing = [-46, -63, -45, -30, -12, -10][i]
            free = [-24, -48, -63, -36, -15, -7][i]
            blade = [-16, -32, -51, -59, -96, -103][i]
        # Ayakların temas düzlemi sabit kalırken gövde nefes alır.
        hip.location = (0, -.005*fall, .45 + (lift if fall else 0))
        body.location.z = 0 if fall else lift
        hip.rotation_euler.x = radians(-fall)
        body.rotation_euler = (radians(lean), 0, radians(twist))
        head.rotation_euler.x = radians(-lean*.55)
        for j, arm in enumerate(arms):
            arm.rotation_euler = (radians((swing, free)[j]),
                                  radians((1-2*j)*(10 + fall*.45)), 0)
            angle = radians((1-2*j)*stride)
            legs[j].rotation_euler.x = angle
            contact = .45*cos(angle) + (.119 if angle > 0 else .201)*abs(sin(angle))
            legs[j].location.z = contact - .45 + max(0, (1-2*j)*sin(i*pi/3))*.09 if anim == "walk" else 0

        # Bilek, balta açısını gövde ve omuz dönüşünden bağımsız tutar.
        axe.rotation_mode = "QUATERNION"
        hand = (hip.rotation_euler.to_quaternion()
                @ body.rotation_euler.to_quaternion()
                @ arms[0].rotation_euler.to_quaternion())
        tilt = -12 if anim != "attack" else [-14, -10, 0, 0, -8, -12][i]
        yaw = [-28, -15, -12, -18, -36, -48][i] if anim == "attack" else -48
        if fall:
            yaw = -48 + fall * .52
            tilt = -12 + fall * .13
        target = Euler(tuple(map(radians, (blade, tilt, yaw))), "ZXY")
        axe.rotation_quaternion = hand.inverted() @ target.to_quaternion()

    return root, pose
