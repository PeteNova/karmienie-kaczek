"""Kursor: płócienny woreczek z ziarnem dla kaczek (pszenica, jęczmień, owies, łamana kukurydza, groch).

blender --background --factory-startup --python art/blender/build_bag.py
Wynik: public/assets/v2/bag.webp (przezroczyste tło, otwór u góry po lewej, tam jest punkt klikania).
"""
import math
import pathlib

import bpy
import numpy as np
from mathutils import Vector, noise

ROOT = pathlib.Path(__file__).resolve().parents[2]
OUT = ROOT / "public" / "assets" / "v2" / "bag.webp"
rng = np.random.default_rng(7)

bpy.ops.wm.read_factory_settings(use_empty=True)
scene = bpy.context.scene


def linear(rgb):
    return tuple((c / 255) ** 2.2 for c in rgb) + (1,)


def material(name, color, rough, weave=0.0):
    m = bpy.data.materials.new(name)
    m.use_nodes = True
    nodes, links = m.node_tree.nodes, m.node_tree.links
    bsdf = nodes["Principled BSDF"]
    bsdf.inputs["Base Color"].default_value = linear(color)
    bsdf.inputs["Roughness"].default_value = rough
    if weave:
        # Splot płótna: dwa prążki w poprzek siebie (kolor i wypukłość) i plamki.
        coord = nodes.new("ShaderNodeTexCoord")
        waves = []
        for axis in ("X", "Z"):
            w = nodes.new("ShaderNodeTexWave")
            w.bands_direction = axis
            w.inputs["Scale"].default_value = weave
            w.inputs["Distortion"].default_value = 2.5
            w.inputs["Detail"].default_value = 3
            links.new(coord.outputs["Object"], w.inputs["Vector"])
            waves.append(w)
        mix = nodes.new("ShaderNodeMath")
        mix.operation = "MULTIPLY"
        links.new(waves[0].outputs["Fac"], mix.inputs[0])
        links.new(waves[1].outputs["Fac"], mix.inputs[1])
        ramp = nodes.new("ShaderNodeValToRGB")
        ramp.color_ramp.elements[0].color = linear([c * 0.72 for c in color])
        ramp.color_ramp.elements[1].color = linear([min(255, c * 1.14) for c in color])
        ramp.color_ramp.elements[1].position = 0.55
        links.new(mix.outputs[0], ramp.inputs["Fac"])
        links.new(ramp.outputs["Color"], bsdf.inputs["Base Color"])
        bump = nodes.new("ShaderNodeBump")
        bump.inputs["Strength"].default_value = 0.6
        bump.inputs["Distance"].default_value = 0.03
        links.new(mix.outputs[0], bump.inputs["Height"])
        links.new(bump.outputs["Normal"], bsdf.inputs["Normal"])
    return m


def add(name, verts, faces, mat, smooth=True):
    mesh = bpy.data.meshes.new(name)
    mesh.from_pydata(verts, [], faces)
    mesh.materials.append(mat)
    for p in mesh.polygons:
        p.use_smooth = smooth
    o = bpy.data.objects.new(name, mesh)
    scene.collection.objects.link(o)
    return o


bag = bpy.data.objects.new("bag", None)
scene.collection.objects.link(bag)

burlap = material("burlap", (176, 138, 88), 0.95, weave=9.0)
# Profil (promień, wysokość): pękate dno, zwężenie pod sznurkiem, wywinięty brzeg.
PROFILE = [(0.02, 0.0), (0.55, 0.02), (0.82, 0.18), (0.9, 0.45), (0.85, 0.78), (0.68, 1.08),
           (0.52, 1.3), (0.5, 1.42), (0.6, 1.6), (0.74, 1.74), (0.78, 1.82), (0.71, 1.83), (0.6, 1.72), (0.52, 1.56)]
SEG = 96
verts, faces = [], []
for i, (r, z) in enumerate(PROFILE):
    for k in range(SEG):
        a = k * math.tau / SEG
        fold = noise.noise(Vector((math.cos(a) * 2.2, math.sin(a) * 2.2, z * 1.6)))
        pleat = math.sin(a * 11 + z * 2) * 0.05 * math.exp(-((z - 1.4) / 0.25) ** 2)
        rr = r * (1 + 0.13 * fold + pleat)
        wavy = 0.07 * math.sin(a * 5 + 1) * max(0, z - 1.5) / 0.3
        verts.append((math.cos(a) * rr, math.sin(a) * rr, z + wavy))
    if i:
        for k in range(SEG):
            b, c = (i - 1) * SEG, i * SEG
            faces.append((b + k, b + (k + 1) % SEG, c + (k + 1) % SEG, c + k))
add("sack", verts, faces, burlap).parent = bag

# Sznurek: dwa zwoje i dwa luźne końce.
rope = material("rope", (112, 80, 48), 0.9, weave=30.0)


def cord(points, radius):
    curve = bpy.data.curves.new("cord", "CURVE")
    curve.dimensions, curve.bevel_depth, curve.use_fill_caps = "3D", radius, True
    spline = curve.splines.new("POLY")
    spline.points.add(len(points) - 1)
    for p, co in zip(spline.points, points):
        p.co = (*co, 1)
    curve.materials.append(rope)
    o = bpy.data.objects.new("cord", curve)
    scene.collection.objects.link(o)
    o.parent = bag


for z in (1.34, 1.43):
    cord([(math.cos(a) * 0.55, math.sin(a) * 0.55, z + 0.015 * math.sin(a * 3)) for a in np.linspace(0, math.tau, 65)], 0.042)
for side in (-1, 1):
    cord([(0.04 * side + 0.22 * side * t, -0.57 - 0.14 * math.sin(t * 2.4), 1.39 - 0.55 * t * t) for t in np.linspace(0, 1, 20)], 0.032)


# Ziarna: kopczyk w otworze i kilka wysypujących się.
def grain(name, color, size):
    bpy.ops.mesh.primitive_ico_sphere_add(subdivisions=3, radius=1)
    o = bpy.context.object
    mesh = o.data
    bpy.data.objects.remove(o)
    mesh.name = name
    for v in mesh.vertices:
        v.co = Vector((v.co.x * size[0], v.co.y * size[1], v.co.z * size[2]))
    for p in mesh.polygons:
        p.use_smooth = True
    mesh.materials.append(material(name, color, 0.55))
    return mesh


KINDS = [
    (grain("wheat", (206, 156, 84), (0.085, 0.048, 0.042)), 0.34),
    (grain("barley", (224, 190, 120), (0.1, 0.045, 0.036)), 0.28),
    (grain("oat", (232, 210, 160), (0.11, 0.038, 0.03)), 0.16),
    (grain("corn", (238, 172, 42), (0.07, 0.062, 0.048)), 0.14),
    (grain("pea", (138, 152, 70), (0.052, 0.052, 0.052)), 0.08),
]


def place(at, parent):
    mesh = KINDS[rng.choice(len(KINDS), p=[w for _, w in KINDS])][0]
    o = bpy.data.objects.new("grain", mesh)
    scene.collection.objects.link(o)
    o.location, o.parent = at, parent
    o.rotation_euler = (rng.uniform(-0.5, 0.5), rng.uniform(-0.5, 0.5), rng.uniform(0, math.tau))


for _ in range(520):
    a, r = rng.uniform(0, math.tau), 0.55 * math.sqrt(rng.random())
    place((math.cos(a) * r, math.sin(a) * r, 1.56 + 0.3 * (1 - (r / 0.55) ** 2) + rng.uniform(-0.05, 0.04)), bag)

# Przechył otworem w lewo, przodem do kamery.
bag.rotation_euler = (math.radians(8), math.radians(-38), 0)
bpy.context.view_layer.update()
mouth = bag.matrix_world @ Vector((-0.66, 0, 1.78))
for i in range(16):
    t = rng.random()
    place((mouth.x - 0.05 - 0.3 * t + rng.normal(0, 0.05), mouth.y + rng.normal(0, 0.12), mouth.z - 0.65 * t * t + rng.normal(0, 0.05)), None)


def look(o, target):
    o.rotation_euler = (Vector(target) - o.location).to_track_quat("-Z", "Y").to_euler()


center = bag.matrix_world @ Vector((0, 0, 0.95))
camera = bpy.data.objects.new("camera", bpy.data.cameras.new("camera"))
camera.data.type, camera.data.ortho_scale = "ORTHO", 3.05
camera.location = center + Vector((0, -5.5, 3.0))
look(camera, center)
scene.collection.objects.link(camera)
scene.camera = camera

for name, at, energy, color in (("sun", (-3, -3, 5), 3.6, (1.0, 0.92, 0.8)), ("fill", (4, -2, 1), 0.9, (0.75, 0.83, 1.0))):
    light = bpy.data.objects.new(name, bpy.data.lights.new(name, "SUN"))
    light.data.energy, light.data.color, light.data.angle = energy, color, math.radians(15)
    light.location = at
    look(light, (0, 0, 0))
    scene.collection.objects.link(light)
world = bpy.data.worlds.new("world")
world.use_nodes = True
world.node_tree.nodes["Background"].inputs["Color"].default_value = (0.75, 0.78, 0.85, 1)
world.node_tree.nodes["Background"].inputs["Strength"].default_value = 0.5
scene.world = world

scene.render.engine = "CYCLES"
scene.cycles.samples, scene.cycles.use_denoising = 96, True
scene.render.resolution_x = scene.render.resolution_y = 320
scene.render.film_transparent = True
scene.view_settings.view_transform = "Standard"
scene.render.image_settings.file_format = "WEBP"
scene.render.image_settings.color_mode = "RGBA"
scene.render.image_settings.quality = 92
scene.render.filepath = str(OUT)
bpy.ops.render.render(write_still=True)

# Gdzie na obrazku jest otwór (dla punktu klikania w index.html).
from bpy_extras.object_utils import world_to_camera_view  # noqa: E402

p = world_to_camera_view(scene, camera, mouth)
print(f"OTWOR {p.x:.3f} {1 - p.y:.3f}")
