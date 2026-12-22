"""Scena otwartej wody: dno widziane z góry i elementy natury wystające z wody.

blender --background --factory-startup --python art/blender/build_water.py [-- --final]

Zapisuje public/assets/bottom.jpg (dno z kamykami, ze światłem i cieniami) oraz
public/assets/props.glb (światło w atrybucie wierzchołków _LIGHT).
Współrzędne w skrypcie są jak w grze: Y w górę, kamera w +Z.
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
# Zakres dna w płaszczyźnie XZ; te same liczby ma src/scene/water.ts.
BX, BZ = (-11.0, 11.0), (-11.0, 4.0)
BOTTOM_SIZE = (3072, 2096)
CX, CZ, RX, RZ = 0.0, -0.8, 3.3, 2.5  # pole zabawy, zgodne z src/game/pond.ts
SUN = Vector((0.45, 0.8, 0.35)).normalized()  # kierunek do słońca (układ gry)

rng = random.Random(11)


def to_blender(x, y, z):
    return Vector((x, -z, y))


def reset():
    bpy.ops.wm.read_factory_settings(use_empty=True)
    scene = bpy.context.scene
    scene.render.engine = "CYCLES"
    scene.cycles.samples = 96 if FINAL else 32
    world = bpy.data.worlds.new("sky")
    scene.world = world
    world.use_nodes = True
    background = world.node_tree.nodes["Background"]
    background.inputs["Color"].default_value = (0.36, 0.55, 0.85, 1)
    background.inputs["Strength"].default_value = 0.85
    sun = bpy.data.objects.new("sun", bpy.data.lights.new("sun", "SUN"))
    sun.data.energy = 3.2
    sun.data.color = (1.0, 0.93, 0.82)
    sun.data.angle = math.radians(2)
    sun.rotation_euler = to_blender(*SUN).to_track_quat("Z", "Y").to_euler()
    scene.collection.objects.link(sun)
    return scene


def make_material(name, color, roughness=0.9):
    m = bpy.data.materials.new(name)
    m.use_nodes = True
    bsdf = m.node_tree.nodes["Principled BSDF"]
    bsdf.inputs["Base Color"].default_value = (*color, 1)
    bsdf.inputs["Roughness"].default_value = roughness
    return m


def link(name, mesh):
    obj = bpy.data.objects.new(name, mesh)
    bpy.context.collection.objects.link(obj)
    return obj


def new_object(name, verts, faces, material):
    mesh = bpy.data.meshes.new(name)
    mesh.from_pydata(verts, [], faces)
    mesh.materials.append(material)
    return link(name, mesh)


def add_alpha(materials, path):
    image = bpy.data.images.load(str(path))
    image.colorspace_settings.name = "Non-Color"
    for material in materials:
        tree = material.node_tree
        bsdf = next(n for n in tree.nodes if n.type == "BSDF_PRINCIPLED")
        texture = tree.nodes.new("ShaderNodeTexImage")
        texture.image = image
        for old in list(bsdf.inputs["Alpha"].links):
            tree.links.remove(old)
        tree.links.new(texture.outputs["Color"], bsdf.inputs["Alpha"])


def load_model(name, wanted=None, max_tris=None):
    """Siatki modelu z zastosowanym obrotem i skalą, wyśrodkowane w XY."""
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
            temp = link("temp", mesh)
            mod = temp.modifiers.new("d", "DECIMATE")
            mod.ratio = max_tris / tris
            mesh = bpy.data.meshes.new_from_object(temp.evaluated_get(bpy.context.evaluated_depsgraph_get()))
            bpy.data.objects.remove(temp)
        meshes.append(mesh)
    for o in added:
        bpy.data.objects.remove(o)
    assert meshes, name
    alpha = SRC / "models" / name / "textures" / f"{name}_alpha_1k.png"
    if alpha.exists():
        add_alpha({m for mesh in meshes for m in mesh.materials}, alpha)
    return meshes


def transform(x, y, z, scale, turn=None, tilt=0.0):
    turn = rng.uniform(0, math.tau) if turn is None else turn
    rot = Euler((rng.uniform(-tilt, tilt), rng.uniform(-tilt, tilt), turn)).to_matrix().to_4x4()
    return Matrix.Translation(to_blender(x, y, z)) @ rot @ Matrix.Diagonal((*scale, 1))


# ---------------------------------------------------------------- dno

def render_bottom():
    scene = reset()
    width, depth = BX[1] - BX[0], BZ[1] - BZ[0]
    mid_x, mid_z = sum(BX) / 2, sum(BZ) / 2

    sand = make_material("bed", (1, 1, 1))
    tree = sand.node_tree
    bsdf = tree.nodes["Principled BSDF"]
    texture = tree.nodes.new("ShaderNodeTexImage")
    texture.image = bpy.data.images.load(str(SRC / "textures" / "ganges_river_pebbles" / "Diffuse.jpg"))
    mapping = tree.nodes.new("ShaderNodeMapping")
    mapping.inputs["Scale"].default_value = (width / 2.2, depth / 2.2, 1)
    coords = tree.nodes.new("ShaderNodeTexCoord")
    tree.links.new(coords.outputs["UV"], mapping.inputs["Vector"])
    tree.links.new(mapping.outputs["Vector"], texture.inputs["Vector"])
    tree.links.new(texture.outputs["Color"], bsdf.inputs["Base Color"])
    bpy.ops.mesh.primitive_plane_add(size=1, location=to_blender(mid_x, 0, mid_z))
    plane = bpy.context.object
    plane.scale = (width, depth, 1)
    plane.data.materials.append(sand)

    # Otoczaki: kilka kształtów, kilka odcieni.
    shapes = load_model("rock_moss_set_01", max_tris=500)
    tints = [(0.42, 0.36, 0.27), (0.3, 0.3, 0.29), (0.5, 0.4, 0.26), (0.2, 0.17, 0.13),
             (0.55, 0.52, 0.45), (0.36, 0.22, 0.14)]
    pebbles = []
    for shape in shapes:
        size = max(max(v.co[i] for v in shape.vertices) - min(v.co[i] for v in shape.vertices) for i in range(3))
        for tint in tints:
            mesh = shape.copy()
            mesh.transform(Matrix.Scale(1 / size, 4))
            mesh.materials.clear()
            mesh.materials.append(make_material("pebble", tint, 0.75))
            for p in mesh.polygons:
                p.use_smooth = True
            pebbles.append(mesh)
    for count, low, high in [(2600, 0.05, 0.11), (650, 0.11, 0.22), (70, 0.25, 0.45)]:
        for _ in range(count):
            obj = link("pebble", rng.choice(pebbles))
            s = rng.uniform(low, high)
            obj.matrix_world = transform(rng.uniform(*BX), s * 0.08, rng.uniform(*BZ),
                                         (s, s * rng.uniform(0.7, 1), s * rng.uniform(0.45, 0.7)), tilt=0.2)

    camera = bpy.data.objects.new("top", bpy.data.cameras.new("top"))
    scene.collection.objects.link(camera)
    scene.camera = camera
    camera.data.type = "ORTHO"
    camera.data.ortho_scale = width
    camera.location = to_blender(mid_x, 20, mid_z)  # domyślny obrót patrzy w dół, góra obrazu = -Z gry
    scene.render.resolution_x, scene.render.resolution_y = BOTTOM_SIZE
    scene.view_settings.view_transform = "Standard"
    scene.render.image_settings.file_format = "JPEG"
    scene.render.image_settings.quality = 86
    scene.render.filepath = str(OUT / "bottom.jpg")
    bpy.ops.render.render(write_still=True)
    print("BOTTOM gotowe", flush=True)


# ---------------------------------------------------------------- elementy nad wodą

groups = {}


def place(group, source, x, y, z, scale, turn=None, tilt=0.0):
    mesh = source.copy()
    mesh.transform(transform(x, y, z, (scale, scale, scale), turn, tilt))
    groups.setdefault(group, []).append(link(group, mesh))


def around(degrees, r):
    a = math.radians(degrees)
    return CX + math.cos(a) * RX * r, CZ + math.sin(a) * RZ * r


def reed_clump(x, z, spread, leaves, heads):
    leaf = bpy.data.materials.get("reed_leaf") or make_material("reed_leaf", (0.12, 0.23, 0.045))
    stem = bpy.data.materials.get("reed_stem") or make_material("reed_stem", (0.26, 0.28, 0.08))
    head = bpy.data.materials.get("reed_head") or make_material("reed_head", (0.2, 0.08, 0.028))

    def tube(tx, tz, y0, y1, radius, material, group, sides=7):
        verts, faces = [], []
        for level, (y, k) in enumerate([(y0, 0.6), (y0 + 0.02, 1), (y1 - 0.02, 1), (y1, 0.3)]):
            for s in range(sides):
                a = s / sides * math.tau
                verts.append(to_blender(tx + math.cos(a) * radius * k, y, tz + math.sin(a) * radius * k))
            if level:
                for s in range(sides):
                    p, q = (level - 1) * sides + s, (level - 1) * sides + (s + 1) % sides
                    faces.append([p, q, q + sides, p + sides])
        groups.setdefault(group, []).append(new_object(group, verts, faces, material))

    for _ in range(leaves):
        bx, bz = x + rng.gauss(0, spread), z + rng.gauss(0, spread * 0.6)
        height, bend = rng.uniform(0.35, 1.0), rng.uniform(0.04, 0.38)
        direction, width = rng.uniform(0, math.tau), rng.uniform(0.01, 0.022)
        verts, faces = [], []
        for i in range(9):
            t = i / 8
            out = bend * t * t
            y = -0.05 + height * (t - 0.2 * t ** 3)
            w = width * (1 - t ** 2) + 0.001
            cx, cz = bx + math.cos(direction) * out, bz + math.sin(direction) * out
            sx, sz = -math.sin(direction) * w, math.cos(direction) * w
            verts += [to_blender(cx - sx, y, cz - sz), to_blender(cx + sx, y, cz + sz)]
            if i:
                faces.append([i * 2 - 2, i * 2 - 1, i * 2 + 1, i * 2])
        groups.setdefault("reed_leaves", []).append(new_object("reed_leaves", verts, faces, leaf))
    for _ in range(heads):
        hx, hz = x + rng.gauss(0, spread * 0.8), z + rng.gauss(0, spread * 0.5)
        h = rng.uniform(0.65, 1.05)
        tube(hx, hz, -0.1, h, 0.008, stem, "reed_stems", 5)
        tube(hx, hz, h - 0.02, h + 0.15, 0.028, head, "reed_heads")
        tube(hx, hz, h + 0.15, h + 0.23, 0.004, stem, "reed_stems", 5)


def lily_pads(x, z, count, spread):
    """Liście lilii z wcięciem, leżące na wodzie; czasem biały kwiat."""
    greens = [bpy.data.materials.get(f"pad{i}") or make_material(f"pad{i}", c, 0.5)
              for i, c in enumerate([(0.1, 0.22, 0.035), (0.16, 0.27, 0.04), (0.2, 0.22, 0.04)])]
    petal = bpy.data.materials.get("petal") or make_material("petal", (0.85, 0.82, 0.75), 0.6)
    heart = bpy.data.materials.get("heart") or make_material("heart", (0.9, 0.6, 0.05), 0.6)
    for i in range(count):
        px, pz = x + rng.gauss(0, spread), z + rng.gauss(0, spread * 0.7)
        radius, turn, y = rng.uniform(0.1, 0.24), rng.uniform(0, math.tau), 0.006 + i * 0.0007
        # Pierścienie wierzchołków: podwinięty brzeg i żyłki (atrybut „shade” po wypaleniu).
        sides, rings = 44, [(0.45, 0.0, 1.0), (0.86, 0.002, 1.0), (1.0, 0.016, 0.7)]
        verts, shade, faces = [to_blender(px, y, pz)], [1.35], []
        for k, (part, lift, tone) in enumerate(rings):
            for s_ in range(sides + 1):
                a = turn + 0.2 + s_ / sides * (math.tau - 0.4)
                r = radius * part * (1 + 0.045 * math.sin(a * 5) * part)
                wave = 0.006 * math.sin(a * 3 + turn) * part
                verts.append(to_blender(px + math.cos(a) * r, y + 0.005 + lift + wave, pz + math.sin(a) * r))
                vein = 1.3 if s_ % 5 == 2 and k < 2 else 1.0
                shade.append(tone * vein * rng.uniform(0.85, 1.12))
        row = sides + 1
        for s_ in range(sides):
            faces.append([0, s_ + 2, s_ + 1])
            for k in range(len(rings) - 1):
                inner, outer = 1 + k * row + s_, 1 + (k + 1) * row + s_
                faces.append([inner, inner + 1, outer + 1, outer])
        pad = new_object("pad", verts, faces, greens[i % 3])
        pad.data.attributes.new("shade", "FLOAT", "POINT").data.foreach_set("value", shade)
        groups.setdefault(f"pad{i % 3}", []).append(pad)
        if i == 1:
            for ring, (n, length, lift, material) in enumerate(
                    [(11, 0.1, 0.035, petal), (8, 0.07, 0.065, petal), (6, 0.025, 0.05, heart)]):
                pv, pf = [], []
                for k in range(n):
                    a = k / n * math.tau + ring * 0.3
                    side = Vector((-math.sin(a), math.cos(a))) * length * 0.25
                    base = len(pv)
                    mx, mz = px + math.cos(a) * length * 0.55, pz + math.sin(a) * length * 0.55
                    pv += [to_blender(px, y + 0.015, pz), to_blender(mx + side.x, y + lift * 0.6, mz + side.y),
                           to_blender(px + math.cos(a) * length, y + lift, pz + math.sin(a) * length),
                           to_blender(mx - side.x, y + lift * 0.6, mz - side.y)]
                    pf.append([base, base + 1, base + 2, base + 3])
                name = "flower_heart" if material == heart else "flower"
                groups.setdefault(name, []).append(new_object(name, pv, pf, material))


def build_props():
    reset()
    rocks = load_model("rock_moss_set_01", max_tris=1400)
    tufts = load_model("grass_medium_02", max_tris=800)
    ferns = load_model("fern_02")
    trunk = load_model("dead_tree_trunk", max_tris=4000)

    # Kąty: 90 = przód (przy kamerze), 270 = w głębi. Środek zostaje wolny.
    for degrees, r, leaves, heads in [(216, 1.12, 110, 7), (322, 1.15, 90, 6), (262, 1.55, 60, 4),
                                      (172, 1.18, 40, 2), (10, 1.2, 45, 3), (240, 2.1, 70, 5), (298, 2.3, 60, 3)]:
        reed_clump(*around(degrees, r), 0.2, leaves, heads)

    # Kamienie wystające z wody, na niektórych trawa albo paproć.
    for degrees, r, size, green in [(197, 1.12, 0.3, True), (338, 1.1, 0.34, True), (285, 1.3, 0.26, False),
                                    (48, 1.12, 0.22, False), (133, 1.14, 0.24, True), (232, 1.75, 0.5, True),
                                    (305, 1.9, 0.42, True), (178, 1.6, 0.3, False), (2, 1.6, 0.36, False),
                                    (258, 2.6, 0.55, True)]:
        x, z = around(degrees, r)
        place("rocks", rng.choice(rocks), x, -size * 0.12, z, size, tilt=0.2)
        for _ in range(rng.randint(1, 3)):
            ox, oz = x + rng.uniform(-size, size) * 0.9, z + rng.uniform(-size, size) * 0.7
            place("rocks", rng.choice(rocks), ox, -0.05, oz, size * rng.uniform(0.3, 0.5), tilt=0.4)
        if green:
            for _ in range(3):
                place("grass", rng.choice(tufts), x + rng.uniform(-0.2, 0.2), -0.02,
                      z + rng.uniform(-0.2, 0.2), rng.uniform(0.9, 1.5), tilt=0.1)
            place("ferns", rng.choice(ferns), x - 0.1, size * 0.12, z - 0.1, size * 1.1, tilt=0.1)

    x, z = around(285, 1.75)
    place("trunk", trunk[0], x, 0.015, z, 0.75, turn=math.radians(12))

    for degrees, r, count in [(202, 0.98, 7), (335, 1.0, 6), (268, 1.2, 5), (55, 1.18, 4), (125, 1.2, 4),
                              (245, 1.8, 6), (315, 1.55, 5)]:
        lily_pads(*around(degrees, r), count, 0.28)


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


def bake_vertices(obj, ambient, share):
    mesh = obj.data
    attribute = mesh.color_attributes.new("bake", "FLOAT_COLOR", "POINT")
    mesh.color_attributes.active_color = attribute
    bpy.ops.object.select_all(action="DESELECT")
    obj.select_set(True)
    bpy.context.view_layer.objects.active = obj
    bpy.ops.object.bake(type="DIFFUSE", pass_filter={"DIRECT", "INDIRECT"}, target="VERTEX_COLORS")
    values = [0.0] * (len(mesh.vertices) * 4)
    mesh.color_attributes["bake"].data.foreach_get("color", values)
    mesh.color_attributes.remove(mesh.color_attributes["bake"])
    if "shade" in mesh.attributes:
        shade = [0.0] * len(mesh.vertices)
        mesh.attributes["shade"].data.foreach_get("value", shade)
        for i, k in enumerate(shade):
            for c in range(3):
                values[i * 4 + c] *= k
        mesh.attributes.remove(mesh.attributes["shade"])
    light = mesh.attributes.new("_light", "FLOAT_VECTOR", "POINT")
    # Cienkie liście zasłaniają same siebie, więc część światła to stałe światło otoczenia.
    light.data.foreach_set("vector", [v * (1 - share) + ambient[i % 4] * share
                                      for i, v in enumerate(values) if i % 4 != 3])


OUT.mkdir(parents=True, exist_ok=True)
render_bottom()

build_props()
joined = [join(name, objects) for name, objects in groups.items()]
# Woda jako przeszkoda dla światła od dołu (nie jest eksportowana).
water = new_object("water", [to_blender(x, -0.02, z) for x, z in
                             [(BX[0], BZ[0]), (BX[1], BZ[0]), (BX[1], BZ[1]), (BX[0], BZ[1])]],
                   [[0, 3, 2, 1]], make_material("water", (0.05, 0.08, 0.06)))
ambient = (0.75, 0.82, 0.9)
for obj in joined:
    obj.data.calc_loop_triangles()
    bake_vertices(obj, ambient, 0.15 if obj.name in ("rocks", "trunk") else 0.35)
    print("BAKED", obj.name, len(obj.data.loop_triangles), "tri", flush=True)

bpy.data.objects.remove(water)
bpy.ops.object.select_all(action="DESELECT")
for o in joined:
    o.select_set(True)
bpy.ops.export_scene.gltf(filepath=str(OUT / "props.glb"), export_format="GLB", use_selection=True,
                          export_attributes=True, export_yup=True, export_animations=False)
print("DONE", round((OUT / "props.glb").stat().st_size / 1e6, 1), "MB", flush=True)
