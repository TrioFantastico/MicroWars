from math import cos, pi, radians, sin

import bpy
from mathutils import Euler, Vector


def joint(parent, position):
    obj = bpy.data.objects.new("Joint", None)
    bpy.context.collection.objects.link(obj)
    obj.parent = parent
    obj.location = position
    return obj


class Rig:
    def __init__(self, materials, *, scale=1, shoulder=.32, height=.45,
                 skin="skin", width=.17, stance=.135):
        self.materials = materials
        self.root = joint(None, (0, 0, 0))
        self.root.scale = (scale,) * 3
        self.hip = joint(self.root, (0, 0, height))
        self.height = height
        self.body = joint(self.hip, (0, 0, 0))
        self.arms, self.legs = [], []
        for side in (-1, 1):
            leg = joint(self.hip, (side*stance, 0, 0))
            self.legs.append(leg)
            self.block(leg, "leather", (0, 0, -height*.42), (stance*1.4, .2, height*.83))
            self.block(leg, "boot", (0, -.04, .09-height), (stance*1.65, .32, .18))
            arm = joint(self.body, (shoulder*side, 0, .44))
            self.arms.append(arm)
            self.block(arm, skin, (0, 0, -.19), (width, width, .42))
            self.block(arm, "team", (0, 0, 0), (width+.08, width+.14, .23), 1.15)
            self.block(arm, "leather", (0, 0, -.285), (width+.04, width+.04, .115))
            self.block(arm, skin, (0, 0, -.41), (width+.03, width+.05, .18))

    def block(self, parent, color, position, size, taper=1, sides=4):
        x, y, z = (v/2 for v in size)
        ring = [(cos((2*i+1)*pi/sides)/cos(pi/sides),
                 sin((2*i+1)*pi/sides)/cos(pi/sides)) for i in range(sides)]
        vertices = [(a*x*t, b*y*t, h) for t,h in ((taper, -z), (1, z)) for a,b in ring]
        n = sides
        faces = [list(reversed(range(n))), list(range(n, 2*n))]
        faces += [(i, (i+1)%n, (i+1)%n+n, i+n) for i in range(n)]
        data = bpy.data.meshes.new(color)
        data.from_pydata(vertices, [], faces)
        data.materials.append(self.materials[color])
        obj = bpy.data.objects.new(color, data)
        bpy.context.collection.objects.link(obj)
        obj.parent = parent
        obj.location = position
        return obj

    def rod(self, parent, color, start, end, width, taper=1):
        a, b = Vector(start), Vector(end)
        part = self.block(parent, color, (a+b)/2, (width, width, (b-a).length), taper)
        part.rotation_euler = (b-a).to_track_quat("Z", "Y").to_euler()
        return part

    def eyes(self, head, depth, color="dark"):
        for s in (-1, 1):
            self.block(head, color, (.12*s, -depth, .21), (.08, .05, .09))
            self.block(head, "brow", (.12*s, -.02-depth, .275),
                       (.18, .05, .052)).rotation_euler.y = -.32*s

    def animate(self, head, rest, attack, *, hunch=0, step=34, right_hand=False):
        def pose(anim, i):
            left, right = rest
            lift = lean = twist = stride = fall = 0
            if anim == "idle":
                lift = .028*sin(i*pi/2)
                twist = 5*cos(i*pi/2)
                left += 6*sin(i*pi/2)
                right -= 5*sin(i*pi/2)
            elif anim == "walk":
                stride = step*cos(i*pi/3)
                lift = -.035*cos(2*i*pi/3)
                lean, twist = 8, stride*.3
            elif anim == "attack":
                left, right, lean, twist, lift = attack[i]
            else:
                fall = (6, 23, 49, 74, 94, 90)[i]
                lift = (0, -.05, -.10, -.14, -.09, -.13)[i]
                left = right = -12
            if right_hand:
                left, right = right, left
            left += .62*stride
            right -= .62*stride
            self.hip.location = (0, -.005*fall, self.height + (lift if fall else 0))
            self.hip.rotation_euler.x = radians(-fall)
            self.body.location.z = 0 if fall else lift
            pitch = lean + hunch*(1-fall/90)
            self.body.rotation_euler = (radians(pitch), 0, radians(twist))
            head.rotation_euler.x = radians(-pitch*.65)
            for j, arm in enumerate(self.arms):
                sign = 1-2*j
                arm.rotation_euler = (radians((left, right)[j]), radians(sign*(8+.38*fall)), 0)
                angle = radians(sign*stride)
                leg = self.legs[j]
                leg.rotation_euler.x = angle
                contact = self.height*cos(angle) + (.12 if angle > 0 else .20)*abs(sin(angle))
                leg.location.z = contact-self.height + max(0, sign*sin(i*pi/3))*.09 if anim == "walk" else 0
        return pose

    def orient(self, prop, angles):
        hand = (self.hip.rotation_euler.to_quaternion()
                @ self.body.rotation_euler.to_quaternion()
                @ prop.parent.rotation_euler.to_quaternion())
        prop.rotation_mode = "QUATERNION"
        prop.rotation_quaternion = hand.inverted() @ Euler(tuple(map(radians, angles)), "ZXY").to_quaternion()
