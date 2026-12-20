from math import cos, pi, sin

import bpy
from mathutils import Euler, Vector


class Model:
    # Yerel taban [-1,1]². Dönüşten sonra oyun ölçülerine geçir.
    def __init__(self, materials, width, depth):
        self.materials = materials
        self.scale = (width/2, depth/2, min(width, depth)/2)
        self.objects = []

    def solid(self, material, center, size, top=1, rot=(0, 0, 0), sides=4):
        x, y, z = (v/2 for v in size)
        ring = [(-x, -y), (x, -y), (x, y), (-x, y)]
        if sides != 4:
            ring = [(x*cos(i*2*pi/sides), y*sin(i*2*pi/sides)) for i in range(sides)]
        rotation = Euler(rot).to_matrix()
        vertices = []
        for height, scale in ((-z, 1), (z, top)):
            for a, b in ring:
                point = Vector(center) + rotation @ Vector((a*scale, b*scale, height))
                vertices.append(tuple(v*s for v, s in zip(point, self.scale)))
        faces = [list(reversed(range(sides))), list(range(sides, sides*2))]
        for i in range(sides):
            j = (i+1) % sides
            faces.append((i, j, j+sides, i+sides))
        mesh = bpy.data.meshes.new(material)
        mesh.from_pydata(vertices, [], faces)
        mesh.materials.append(self.materials[material])
        obj = bpy.data.objects.new(material, mesh)
        bpy.context.collection.objects.link(obj)
        self.objects.append(obj)

    def foundation(self, ruined):
        b = self.solid
        b("boot", (0, 0, .05), (2, 2, .10))
        b("leather" if ruined else "wood", (0, 0, .12), (1.98, 1.98, .08), .95)
        for x in (-.84, .84):
            for y in (-.84, .84):
                b("iron", (x, y, .15), (.28, .28, .19), .8)
        if ruined:
            b("dark", (0, 0, .18), (1.67, 1.66, .11), .86, sides=8)
            for i in range(9):
                a = i*2.4
                r = .23 + .065*i
                b(("iron", "boot", "leather")[i % 3], (r*cos(a), r*sin(a), .26),
                  (.46, .37, .43-.025*i), .64, (.25, -.31, a))
            b("wood", (-.2, .1, .47), (1.42, .18, .15), rot=(0, .23, -.48))
            b("team", (.25, -.48, .38), (.48, .35, .09), rot=(.46, .1, .2))

    def flag(self, x, y, z):
        self.solid("boot", (x, y, z+.35), (.07, .07, .85))
        self.solid("gold", (x, y, z+.8), (.13, .13, .16), .35)
        self.solid("team", (x+.26, y, z+.52), (.52, .06, .32))
        self.solid("team", (x+.58, y+.05, z+.47), (.19, .06, .31), rot=(0, 0, .5))
