"""Goły teren wersji 2: rzeźba (terrain.glb) i trzy bezszwowe kafle podłoża.

blender --background --factory-startup --python art/blender/build_terrain.py -- mesh
blender --background --factory-startup --python art/blender/build_terrain.py -- mud|sand|gravel [--final]

Kafel powstaje z modeli: ziemia z rzeźbą i drobne kamyki, wyrenderowane z góry razem z cieniami.
"""
import math
import pathlib
import sys

import bpy
import numpy as np
from mathutils import Euler, Matrix, Vector

ROOT = pathlib.Path(__file__).resolve().parents[2]
sys.path.insert(0, str(ROOT / "art" / "blender"))
import layout  # noqa: E402

SRC, OUT = ROOT / "art" / "source", ROOT / "public" / "assets" / "v2"
ARGS = sys.argv[sys.argv.index("--") + 1:]
FINAL = "--final" in ARGS
TILE = 2.0  # bok kafla w jednostkach gry; to samo w src/scene/terrain.ts
OUT.mkdir(parents=True, exist_ok=True)

# Kolory (sRGB 0-255) odczytane z terrain_2 (1).webp.
PEBBLES = [(132, 122, 105), (112, 104, 92), (150, 128, 96), (146, 126, 98), (104, 80, 56), (122, 84, 60), (92, 88, 82), (152, 140, 120)]
KINDS = {
    #         ziemia jasna      ziemia ciemna    nierówność, kamyki: (liczba, najmniejszy, największy)
    "mud": dict(light=(94, 73, 53), dark=(62, 47, 34), bump=0.030, stones=[(260, 0.010, 0.022)]),
    "sand": dict(light=(120, 99, 72), dark=(90, 72, 51), bump=0.014, stones=[(4200, 0.008, 0.018), (600, 0.018, 0.034)]),
    "gravel": dict(light=(104, 84, 61), dark=(72, 57, 41), bump=0.016, stones=[(9000, 0.012, 0.024), (4200, 0.022, 0.042)]),
}


def linear(rgb):
    c = np.asarray(rgb, float) / 255
    return np.where(c <= 0.04045, c / 12.92, ((c + 0.055) / 1.055) ** 2.4)


def to_blender(x, y, z):
    return Vector((x, -z, y))


def periodic(n, cells, rng):
    """Szum gładki, który powtarza się na brzegach kafla."""
    grid = rng.random((cells, cells))
    t = np.arange(n) / n * cells
    i = t.astype(int)
    f = t - i
    f = f * f * (3 - 2 * f)
    j = (i + 1) % cells
    rows = grid[:, i] * (1 - f) + grid[:, j] * f
    return rows[i] * (1 - f)[:, None] + rows[j] * f[:, None]


def rounded(mesh, amount=0.7):
    """Otoczak z kanciastego kamienia: wierzchołki zbliżone do elipsoidy, wielkość 1."""
    co = np.empty(len(mesh.vertices) * 3)
    mesh.vertices.foreach_get("co", co)
    co = co.reshape(-1, 3)
    co -= (co.min(0) + co.max(0)) / 2
    co /= np.abs(co).max(0)
    unit = co / np.maximum(np.linalg.norm(co, axis=1, keepdims=True), 1e-6)
    co = (co * (1 - amount) + unit * amount) * 0.5
    mesh.vertices.foreach_set("co", co.ravel())
    for p in mesh.polygons:
        p.use_smooth = True
    mesh.update()


def rock_shapes(max_tris):
    before = set(bpy.data.objects)
    bpy.ops.import_scene.gltf(filepath=str(SRC / "models/rock_moss_set_01/rock_moss_set_01.gltf"))
    shapes = []
    for o in [o for o in bpy.data.objects if o not in before]:
        if o.type == "MESH":
            o.data.calc_loop_triangles()
            mod = o.modifiers.new("d", "DECIMATE")
            mod.ratio = min(1, max_tris / len(o.data.loop_triangles))
            bpy.context.view_layer.update()
            mesh = bpy.data.meshes.new_from_object(o.evaluated_get(bpy.context.evaluated_depsgraph_get()))
            mesh.materials.clear()
            rounded(mesh)
            shapes.append(mesh)
        bpy.data.objects.remove(o)
    return shapes


def link(name, mesh):
    o = bpy.data.objects.new(name, mesh)
    bpy.context.collection.objects.link(o)
    return o


def grid_faces(rows, cols):
    i = np.arange((rows - 1) * cols).reshape(rows - 1, cols)[:, :-1].ravel()
    return np.stack([i, i + cols, i + cols + 1, i + 1], 1)


def color_material(name):
    m = bpy.data.materials.new(name)
    m.use_nodes = True
    bsdf = m.node_tree.nodes["Principled BSDF"]
    bsdf.inputs["Roughness"].default_value = 0.85
    bsdf.inputs["Specular IOR Level"].default_value = 0.25
    return m, bsdf


def build_tile(kind):
    spec = KINDS[kind]
    rng = np.random.default_rng({"mud": 3, "sand": 4, "gravel": 5}[kind])
    bpy.ops.wm.read_factory_settings(use_empty=True)
    scene = bpy.context.scene
    n = 640
    bumps = sum(periodic(n, c, rng) * w for c, w in [(5, 0.55), (11, 0.6), (26, 0.4), (60, 0.28), (150, 0.2)]) / 2.03
    grain = rng.random((n, n))
    ground_y = (bumps - 0.5) * 2 * spec["bump"] + (grain - 0.5) * 0.0022
    tone = np.clip((bumps - 0.5) * 2.2 + 0.5 + (periodic(n, 9, rng) - 0.5) * 0.7 + (grain - 0.5) * 0.35, 0, 1)

    # Podłoże o jedną kratkę większe z każdej strony, żeby cienie na brzegu były ciągłe.
    pad = 40
    idx = np.arange(-pad, n + pad + 1)
    wrap = idx % n
    xs = idx / n * TILE
    gx, gz = np.meshgrid(xs, xs)
    verts = np.stack([gx, -gz, ground_y[np.ix_(wrap, wrap)]], -1).reshape(-1, 3)
    mesh = bpy.data.meshes.new("ground")
    mesh.from_pydata(verts, [], grid_faces(len(idx), len(idx)))
    mesh.polygons.foreach_set("use_smooth", np.ones(len(mesh.polygons), bool))
    t = tone[np.ix_(wrap, wrap)].reshape(-1, 1)
    color = mesh.color_attributes.new("tone", "FLOAT_COLOR", "POINT")
    rgb = linear(spec["dark"]) * (1 - t) + linear(spec["light"]) * t
    color.data.foreach_set("color", np.hstack([rgb, np.ones_like(t)]).ravel())
    material, bsdf = color_material("ground")
    node = material.node_tree.nodes.new("ShaderNodeVertexColor")
    node.layer_name = "tone"
    material.node_tree.links.new(node.outputs["Color"], bsdf.inputs["Base Color"])
    mesh.materials.append(material)
    link("ground", mesh)

    pebbles = []
    for shape in rock_shapes(260):
        for c in PEBBLES:
            m = shape.copy()
            mat, b = color_material("pebble")
            b.inputs["Base Color"].default_value = (*linear(c), 1)
            m.materials.append(mat)
            pebbles.append(m)
    # Kamyki układają się kępami, a między nimi widać ziemię.
    cluster = periodic(n, 7, rng) * 0.6 + periodic(n, 17, rng) * 0.4
    for count, low, high in spec["stones"]:
        for _ in range(count):
            for _try in range(6):
                x, z = rng.random(2) * TILE
                i, j = int(z / TILE * n) % n, int(x / TILE * n) % n
                if rng.random() < np.clip((cluster[i, j] - 0.28) * 3, 0.05, 1):
                    break
            s = low + (high - low) * rng.random() ** 1.8
            scale = np.array((1, rng.uniform(0.65, 0.95), rng.uniform(0.4, 0.65))) * s
            rot = Euler((rng.normal(0, 0.18), rng.normal(0, 0.18), rng.random() * math.tau))
            mesh_ = pebbles[rng.integers(len(pebbles))]
            for dx in (-TILE, 0, TILE):
                for dz in (-TILE, 0, TILE):
                    if -0.1 < x + dx < TILE + 0.1 and -0.1 < z + dz < TILE + 0.1:
                        o = link("p", mesh_)
                        # Około jednej trzeciej wysokości jest zagłębione.
                        o.matrix_world = (Matrix.Translation((x + dx, -(z + dz), ground_y[i, j] + scale[2] * 0.18))
                                          @ rot.to_matrix().to_4x4() @ Matrix.Diagonal((*scale, 1)))

    world = bpy.data.worlds.new("sky")
    scene.world = world
    world.use_nodes = True
    world.node_tree.nodes["Background"].inputs["Color"].default_value = (0.72, 0.8, 0.95, 1)
    world.node_tree.nodes["Background"].inputs["Strength"].default_value = 0.75
    sun = bpy.data.objects.new("sun", bpy.data.lights.new("sun", "SUN"))
    sun.data.energy = 2.5 / layout.SUN[1]  # tyle samo światła na płaskim przy każdej wysokości słońca
    sun.data.color = (1, 0.93, 0.82)
    sun.data.angle = math.radians(4)
    sun.rotation_euler = to_blender(*layout.SUN).to_track_quat("Z", "Y").to_euler()
    scene.collection.objects.link(sun)
    cam = bpy.data.objects.new("top", bpy.data.cameras.new("top"))
    scene.collection.objects.link(cam)
    scene.camera = cam
    cam.data.type, cam.data.ortho_scale = "ORTHO", TILE
    cam.location = (TILE / 2, -TILE / 2, 5)
    scene.render.engine = "CYCLES"
    scene.cycles.samples = 32 if FINAL else 20
    scene.cycles.use_denoising = False  # odszumianie rozmywa ziarno piasku
    scene.cycles.max_bounces = 3
    scene.render.resolution_x = scene.render.resolution_y = 1536 if FINAL else 1024
    scene.render.filter_size = 1.0
    scene.view_settings.view_transform = "Standard"
    scene.render.image_settings.file_format = "JPEG"
    scene.render.image_settings.quality = 88
    scene.render.filepath = str(OUT / f"bed_{kind}.jpg")
    bpy.ops.render.render(write_still=True)
    print("TILE", kind, flush=True)


def build_mesh():
    bpy.ops.wm.read_factory_settings(use_empty=True)
    # Siatka gęsta przy kamerze i rzadsza w głębi; wychodzi poza kadr z każdej strony.
    rows, cols = 230, 200
    depth = np.linspace(0, 1, rows)
    z = 4.6 - 1.6 * depth - 50 * depth ** 3.2 - 5 * depth ** 1.5
    half = 5.5 + np.maximum(0, 3.5 - z) * 1.25
    s = np.linspace(-1, 1, cols)
    x = half[:, None] * (0.55 * s + 0.45 * s ** 3)
    z = np.broadcast_to(z[:, None], x.shape)
    y = layout.height(x, z)

    # Światło rzeźby względem płaskiego podłoża (kafle mają już własne słońce i cienie).
    e = 0.04
    nx = -(layout.height(x + e, z) - layout.height(x - e, z)) / (2 * e)
    nz = -(layout.height(x, z + e) - layout.height(x, z - e)) / (2 * e)
    length = np.sqrt(nx ** 2 + 1 + nz ** 2)
    lambert = np.maximum(0, (nx * layout.SUN[0] + layout.SUN[1] + nz * layout.SUN[2]) / length) / layout.SUN[1]
    # Zagłębienia są ciemniejsze: porównanie wysokości ze średnią okolicy.
    around = sum(layout.height(x + 0.45 * math.cos(a), z + 0.45 * math.sin(a)) for a in np.arange(8) * math.tau / 8) / 8
    light = np.clip(lambert * 0.9 + 0.1, 0.2, 1.5) * np.clip(1 + (y - around) * 5, 0.55, 1.2)

    sand = layout.sandy(x, z)
    land = np.maximum(layout.smooth(-0.25, 0.35, layout.inland(x, z)), layout.tussock(x, z) * 0.8)
    mud = np.maximum(layout.mud(x, z), 0) * (1 - land) * (1 - sand)
    # Dołki z piaskiem są jasne, zamiast ciemnieć jak reszta zagłębień.
    light = light * (1 - sand) + lambert * 2.7 * sand
    patches = layout.value_noise(x * 0.8, z * 0.8, 21) * 0.4 + layout.value_noise(x * 2.4, z * 2.4, 22) * 0.35 + layout.value_noise(x * 6, z * 6, 23) * 0.25
    gravel = layout.smooth(0.22, 0.62, patches) * (1 - mud) * (1 - land) * (1 - sand)

    mesh = bpy.data.meshes.new("terrain")
    mesh.from_pydata(np.stack([x, -z, y], -1).reshape(-1, 3), [], grid_faces(rows, cols)[:, ::-1])
    mesh.polygons.foreach_set("use_smooth", np.ones(len(mesh.polygons), bool))
    # _WEIGHTS: światło, muł, żwir, ląd. Reszta to piasek.
    attribute = mesh.attributes.new("_weights", "FLOAT_COLOR", "POINT")
    attribute.data.foreach_set("color", np.stack([light, mud, gravel, land], -1).ravel())
    obj = link("terrain", mesh)
    obj.select_set(True)
    bpy.ops.export_scene.gltf(filepath=str(OUT / "terrain.glb"), export_format="GLB", use_selection=True, export_yup=True,
                              export_attributes=True, export_normals=False, export_texcoords=False, export_materials="NONE")
    mesh.calc_loop_triangles()
    print("MESH", len(mesh.loop_triangles), "tri, y", round(float(y.min()), 2), round(float(y.max()), 2), flush=True)


for name in ARGS:
    if name == "mesh":
        build_mesh()
    elif name in KINDS:
        build_tile(name)
