"""Buduje brzeg stawu, wypala światło w Cycles i eksportuje public/assets/bank.glb.

blender --background --factory-startup --python art/blender/build_bank.py [-- --final]

Teren dostaje lightmapę (lightmap.hdr), a rośliny i kamienie światło w atrybucie
wierzchołków _LIGHT. Współrzędne w skrypcie są jak w grze (Y w górę, kamera w +Z).
"""
import math
import pathlib
import random
import sys

import bpy
from mathutils import Euler, Matrix, Vector

ROOT = pathlib.Path(__file__).resolve().parents[2]
SRC, OUT = ROOT / "art" / "source", ROOT / "public" / "assets"
FINAL = "--final" in sys.argv
SAMPLES = 256 if FINAL else 48
LIGHTMAP = 1024 if FINAL else 512
POND_CZ, RX, RZ = -0.5, 2.5, 1.8  # zgodne z src/game/pond.ts
# Zakres lightmapy w płaszczyźnie XZ.
LM_X, LM_Z = (-9.0, 9.0), (-10.0, 5.0)

rng = random.Random(7)


def to_blender(x, y, z):
    return Vector((x, -z, y))


def ground_height(a, r):
    radii = [0, 0.5, 0.82, 0.94, 1.0, 1.05, 1.12, 1.22, 1.4, 1.7, 2.3, 3.5, 6, 12]
    heights = [-0.5, -0.42, -0.2, -0.08, -0.02, 0.03, 0.08, 0.11, 0.13, 0.14, 0.15, 0.16, 0.17, 0.18]
    for i in range(len(radii) - 1):
        if radii[i] <= r <= radii[i + 1]:
            h = heights[i] + (heights[i + 1] - heights[i]) * (r - radii[i]) / (radii[i + 1] - radii[i])
            break
    else:
        h = heights[-1]
    back = max(0.0, -math.sin(a))
    return h + back * max(0.0, r - 1.5) * (0.075 + 0.02 * math.sin(a * 9))


def ground_point(a, r):
    # Ten sam kształt linii brzegowej liczy shader wody (src/scene/water.ts).
    shore = 0.055 * math.sin(a * 3 + 0.5) + 0.035 * math.sin(a * 7) + 0.018 * math.sin(a * 17 + 1)
    wobble = 1 + shore * min(1, max(0, (r - 0.5) / 0.4)) * min(1, max(0, (3.5 - r) / 1.5))
    x = math.cos(a) * RX * r * wobble
    z = POND_CZ + math.sin(a) * RZ * r * wobble
    bump = 0.025 * math.sin(x * 3.1) * math.sin(z * 2.7) if r > 1.1 else 0
    return x, ground_height(a, r) + bump, z


def make_material(name, color):
    m = bpy.data.materials.new(name)
    m.use_nodes = True
    bsdf = m.node_tree.nodes["Principled BSDF"]
    bsdf.inputs["Base Color"].default_value = (*color, 1)
    bsdf.inputs["Roughness"].default_value = 1
    return m


def new_object(name, verts, faces, material):
    mesh = bpy.data.meshes.new(name)
    mesh.from_pydata(verts, [], faces)
    mesh.materials.append(material)
    obj = bpy.data.objects.new(name, mesh)
    bpy.context.collection.objects.link(obj)
    return obj


def terrain():
    radii = [0, 0.3, 0.5, 0.68, 0.82, 0.9, 0.94, 0.97, 1.0, 1.025, 1.05, 1.09, 1.12, 1.17, 1.22,
             1.3, 1.4, 1.55, 1.7, 2.0, 2.3, 2.8, 3.5, 4.5, 6, 8, 12]
    segments = 160
    verts, faces, ring = [], [], []
    for r in radii:
        for s in range(segments):
            verts.append(to_blender(*ground_point(s / segments * math.tau, r)))
            ring.append(r)
    for i in range(len(radii) - 1):
        for s in range(segments):
            a, b = i * segments + s, i * segments + (s + 1) % segments
            quad = [a, a + segments, b + segments, b]
            faces.append(quad if i else [a, a + segments, b + segments])
    obj = new_object("ground", verts, faces, make_material("ground", (0.12, 0.09, 0.05)))
    mesh = obj.data
    for p in mesh.polygons:
        p.use_smooth = True
    tiling = mesh.uv_layers.new(name="UVMap")
    light = mesh.uv_layers.new(name="light")
    for loop in mesh.loops:
        v = mesh.vertices[loop.vertex_index].co
        x, z = v.x, -v.y
        tiling.data[loop.index].uv = (x * 0.7, -z * 0.7)
        light.data[loop.index].uv = ((x - LM_X[0]) / (LM_X[1] - LM_X[0]), 1 - (z - LM_Z[0]) / (LM_Z[1] - LM_Z[0]))
    mesh.attributes.new("_ring", "FLOAT", "POINT").data.foreach_set("value", ring)
    mesh.update()
    return obj


def load_model(name, wanted=None, max_tris=None):
    """Zwraca siatki modelu z zastosowanym obrotem i skalą, bez przesunięcia."""
    before = set(bpy.data.objects)
    bpy.ops.import_scene.gltf(filepath=str(SRC / "models" / name / f"{name}.gltf"))
    added = [o for o in bpy.data.objects if o not in before]
    bpy.context.view_layer.update()
    meshes = []
    for o in added:
        if o.type != "MESH" or (wanted and not any(w in o.name for w in wanted)):
            continue
        mesh = o.data.copy()
        matrix = o.matrix_world.copy()
        matrix.translation = (0, 0, 0)
        mesh.transform(matrix)
        mesh.calc_loop_triangles()
        tris = len(mesh.loop_triangles)
        if max_tris and tris > max_tris:
            temp = bpy.data.objects.new("temp", mesh)
            bpy.context.collection.objects.link(temp)
            mod = temp.modifiers.new("d", "DECIMATE")
            mod.ratio = max_tris / tris
            graph = bpy.context.evaluated_depsgraph_get()
            mesh = bpy.data.meshes.new_from_object(temp.evaluated_get(graph))
            bpy.data.objects.remove(temp)
        meshes.append(mesh)
    for o in added:
        bpy.data.objects.remove(o)
    assert meshes, name
    alpha = SRC / "models" / name / "textures" / f"{name}_alpha_1k.png"
    if alpha.exists():
        add_alpha({m for mesh in meshes for m in mesh.materials}, alpha)
    return meshes


def add_alpha(materials, path):
    image = bpy.data.images.load(str(path))
    image.colorspace_settings.name = "Non-Color"
    for material in materials:
        tree = material.node_tree
        bsdf = next(n for n in tree.nodes if n.type == "BSDF_PRINCIPLED")
        texture = tree.nodes.new("ShaderNodeTexImage")
        texture.image = image
        for link in list(bsdf.inputs["Alpha"].links):
            tree.links.remove(link)
        tree.links.new(texture.outputs["Color"], bsdf.inputs["Alpha"])


def place(group, source, x, y, z, scale, turn=None, tilt=0.0):
    mesh = source.copy()
    turn = rng.uniform(0, math.tau) if turn is None else turn
    rot = Euler((rng.uniform(-tilt, tilt), rng.uniform(-tilt, tilt), turn)).to_matrix().to_4x4()
    mesh.transform(Matrix.Translation(to_blender(x, y, z)) @ rot @ Matrix.Scale(scale, 4))
    obj = bpy.data.objects.new(group, mesh)
    bpy.context.collection.objects.link(obj)
    groups.setdefault(group, []).append(obj)


def scatter(group, sources, count, radius, angle, scale, sink=0.01, tilt=0.12):
    for _ in range(count):
        a = math.radians(rng.uniform(*angle))
        r = rng.uniform(*radius)
        x, y, z = ground_point(a, r)
        place(group, rng.choice(sources), x, y - sink, z, rng.uniform(*scale), tilt=tilt)


def reeds():
    """Trzciny i pałki wodne: wstęgi liści i łodygi z brązowymi kolbami."""
    leaf = make_material("reed_leaf", (0.09, 0.17, 0.035))
    stem = make_material("reed_stem", (0.2, 0.22, 0.06))
    head = make_material("reed_head", (0.2, 0.08, 0.028))

    def tube(x, z, y0, y1, radius, material, group, sides=7):
        verts, faces = [], []
        for level, (y, k) in enumerate([(y0, 0.6), (y0 + 0.02, 1), (y1 - 0.02, 1), (y1, 0.3)]):
            for s in range(sides):
                a = s / sides * math.tau
                verts.append(to_blender(x + math.cos(a) * radius * k, y, z + math.sin(a) * radius * k))
            if level:
                for s in range(sides):
                    p, q = (level - 1) * sides + s, (level - 1) * sides + (s + 1) % sides
                    faces.append([p, q, q + sides, p + sides])
        groups.setdefault(group, []).append(new_object(group, verts, faces, material))

    def blade(x, z, height, bend, direction, width):
        verts, faces = [], []
        steps = 8
        for i in range(steps + 1):
            t = i / steps
            out = bend * t * t
            y = -0.05 + height * (t - 0.18 * t ** 3)
            w = width * (1 - t ** 2) + 0.001
            cx, cz = x + math.cos(direction) * out, z + math.sin(direction) * out
            sx, sz = -math.sin(direction) * w, math.cos(direction) * w
            verts += [to_blender(cx - sx, y, cz - sz), to_blender(cx + sx, y, cz + sz)]
            if i:
                n = i * 2
                faces.append([n - 2, n - 1, n + 1, n])
        groups.setdefault("reed_leaves", []).append(new_object("reed_leaves", verts, faces, leaf))

    # (kąt na brzegu w stopniach, rozrzut, liczba liści, liczba pałek)
    for degrees, spread, leaves, heads in [(222, 14, 90, 7), (318, 12, 80, 6), (262, 8, 30, 2), (190, 7, 25, 0)]:
        for _ in range(leaves):
            a = math.radians(degrees + rng.gauss(0, spread / 2))
            x, _, z = ground_point(a, rng.uniform(0.95, 1.1))
            blade(x, z, rng.uniform(0.3, 0.85), rng.uniform(0.03, 0.3), rng.uniform(0, math.tau), rng.uniform(0.008, 0.017))
        for _ in range(heads):
            a = math.radians(degrees + rng.gauss(0, spread / 3))
            x, _, z = ground_point(a, rng.uniform(0.97, 1.1))
            h = rng.uniform(0.55, 0.9)
            tube(x, z, -0.1, h, 0.007, stem, "reed_stems", 5)
            tube(x, z, h - 0.02, h + 0.13, 0.024, head, "reed_heads")
            tube(x, z, h + 0.13, h + 0.2, 0.004, stem, "reed_stems", 5)


def join(name, objects):
    bpy.ops.object.select_all(action="DESELECT")
    for o in objects:
        o.select_set(True)
    bpy.context.view_layer.objects.active = objects[0]
    if len(objects) > 1:
        bpy.ops.object.join()
    obj = bpy.context.view_layer.objects.active
    obj.name = obj.data.name = name
    return obj


def setup_render():
    scene = bpy.context.scene
    scene.render.engine = "CYCLES"
    scene.cycles.samples = SAMPLES
    scene.cycles.use_adaptive_sampling = True
    scene.cycles.sample_clamp_indirect = 3
    world = bpy.data.worlds.new("sky")
    scene.world = world
    world.use_nodes = True
    env = world.node_tree.nodes.new("ShaderNodeTexEnvironment")
    env.image = bpy.data.images.load(str(SRC / "hdri" / "epping_forest_01_4k.hdr"))
    world.node_tree.links.new(env.outputs["Color"], world.node_tree.nodes["Background"].inputs["Color"])


def select_only(obj):
    bpy.ops.object.select_all(action="DESELECT")
    obj.select_set(True)
    bpy.context.view_layer.objects.active = obj


def bake_lightmap(ground):
    image = bpy.data.images.new("lightmap", LIGHTMAP, LIGHTMAP, alpha=False, float_buffer=True)
    nodes = ground.data.materials[0].node_tree.nodes
    node = nodes.new("ShaderNodeTexImage")
    node.image = image
    nodes.active = node
    ground.data.uv_layers.active = ground.data.uv_layers["light"]
    select_only(ground)
    bpy.ops.object.bake(type="DIFFUSE", pass_filter={"DIRECT", "INDIRECT"}, target="IMAGE_TEXTURES",
                        margin=8, use_clear=True)
    pixels = [0.0] * (LIGHTMAP * LIGHTMAP * 4)
    image.pixels.foreach_get(pixels)
    mean = [sum(pixels[c::4]) / (LIGHTMAP * LIGHTMAP) for c in range(3)]
    image.file_format = "HDR"
    image.filepath_raw = str(OUT / "lightmap.hdr")
    image.save()
    nodes.remove(node)
    ground.data.uv_layers.active = ground.data.uv_layers["UVMap"]
    return mean


def bake_vertices(obj, ambient, share):
    mesh = obj.data
    attribute = mesh.color_attributes.new("bake", "FLOAT_COLOR", "POINT")
    mesh.color_attributes.active_color = attribute
    select_only(obj)
    bpy.ops.object.bake(type="DIFFUSE", pass_filter={"DIRECT", "INDIRECT"}, target="VERTEX_COLORS")
    values = [0.0] * (len(mesh.vertices) * 4)
    mesh.color_attributes["bake"].data.foreach_get("color", values)
    mesh.color_attributes.remove(mesh.color_attributes["bake"])
    light = mesh.attributes.new("_light", "FLOAT_VECTOR", "POINT")
    # Cienkie liście wypalają się prawie na czarno (zasłaniają same siebie), więc
    # mieszamy je ze średnim światłem brzegu; `share` to udział tego światła.
    light.data.foreach_set("vector", [v * (1 - share) + ambient[i % 4] * share
                                      for i, v in enumerate(values) if i % 4 != 3])


bpy.ops.wm.read_factory_settings(use_empty=True)
groups = {}
ground = terrain()

tufts = load_model("grass_medium_02", max_tris=800)
mid = load_model("grass_medium_01", ["mid_", "small_"], max_tris=800)
tall = load_model("grass_medium_01", ["tall_"])
ferns = load_model("fern_02")
weeds = load_model("weed_plant_02", max_tris=400)
shrub = load_model("shrub_04", max_tris=2500)
rocks = load_model("rock_moss_set_01", max_tris=600)
trunk = load_model("dead_tree_trunk", max_tris=4000)

# Kąty: 90 = przód (przy kamerze), 270 = przeciwległy brzeg.
scatter("grass_02", tufts, 55, (1.1, 1.5), (150, 390), (1.1, 2.0))
for corner in (38, 142):  # z przodu tylko dwie kępy w rogach, środek czysty
    scatter("grass_02", tufts, 9, (1.12, 1.42), (corner - 11, corner + 11), (0.8, 1.4))
    scatter("grass_01", mid, 10, (1.15, 1.6), (corner - 13, corner + 13), (0.9, 1.5))
scatter("grass_01", mid, 75, (1.15, 2.2), (140, 400), (1.2, 2.2))
scatter("grass_01", tall, 50, (1.3, 2.6), (195, 345), (0.9, 1.5))
scatter("ferns", ferns, 18, (1.45, 2.8), (190, 350), (0.6, 1.0))
scatter("ferns", ferns, 4, (1.35, 1.7), (140, 185), (0.45, 0.65))
scatter("weeds", weeds, 40, (1.1, 1.9), (140, 400), (1.0, 1.7), sink=0.0, tilt=0.05)
scatter("shrubs", shrub, 9, (1.7, 2.8), (200, 340), (1.0, 1.6))
# Kamienie w nierównych grupach, nie w wieńcu.
for degrees in (28, 118, 164, 205, 296, 338):
    scatter("rocks", rocks, rng.randint(2, 5), (1.0, 1.13), (degrees - 7, degrees + 7), (0.035, 0.1), sink=0.025, tilt=0.3)
    scatter("rocks", rocks, 1, (1.02, 1.12), (degrees - 4, degrees + 4), (0.11, 0.17), sink=0.07, tilt=0.2)
x, y, z = ground_point(math.radians(318), 1.55)
place("trunk", trunk[0], x, y + 0.03, z, 0.5, turn=math.radians(14))
reeds()

joined = [join(name, objects) for name, objects in groups.items()]
for obj in joined:
    obj.data.calc_loop_triangles()
    print("GROUP", obj.name, len(obj.data.loop_triangles), "tri", flush=True)

setup_render()
OUT.mkdir(parents=True, exist_ok=True)
ambient = bake_lightmap(ground)
print("BAKED lightmap, średnia", [round(v, 3) for v in ambient], flush=True)
for obj in joined:
    bake_vertices(obj, ambient, 0.25 if obj.name in ("rocks", "trunk") else 0.45)
    print("BAKED", obj.name, flush=True)

bpy.ops.object.select_all(action="SELECT")
bpy.ops.export_scene.gltf(filepath=str(OUT / "bank.glb"), export_format="GLB", use_selection=True,
                          export_attributes=True, export_image_format="AUTO", export_yup=True,
                          export_animations=False)
print("DONE", round((OUT / "bank.glb").stat().st_size / 1e6, 1), "MB", flush=True)
