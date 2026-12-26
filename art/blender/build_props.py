"""Modele do powielania i ich rozmieszczenie na suchym terenie.

blender --background --factory-startup --python art/blender/build_props.py -- [models | tufts] [place] [shadow] [--final]

models: public/assets/v2/props.glb (otoczaki w 3 gęstościach siatki, głazy, gałąź, kępy trawy)
place:  public/assets/v2/placement.json (stałe ziarno losowości) i art/v2/placement.npz dla cieni
shadow: public/assets/v2/shadow.jpg (miękkie zaciemnienie terenu przy modelach; cienie od słońca liczy gra)
"""
import json
import math
import pathlib
import sys

import bpy
import numpy as np
from mathutils import Euler, Matrix, Quaternion, Vector

ROOT = pathlib.Path(__file__).resolve().parents[2]
sys.path.insert(0, str(ROOT / "art" / "blender"))
import layout  # noqa: E402

SRC, OUT, WORK = ROOT / "art" / "source", ROOT / "public" / "assets" / "v2", ROOT / "art" / "v2"
ARGS = sys.argv[sys.argv.index("--") + 1:]
FINAL = "--final" in ARGS
SEED = 20261223
# Zakres mapy cieni; te same liczby ma src/scene/terrain.ts.
SX, SZ = (-8.5, 8.5), (-9.0, 4.5)
LODS = (240, 100, 40)
SHAPES = 16

# Kolory odczytane ze zdjęcia (scripts/read_photos.py), z udziałem; ciemne szarości dobrane do cieni.
COLORS = [((132, 126, 114), 18), ((148, 141, 127), 12), ((166, 158, 142), 4), ((104, 103, 97), 20), ((82, 86, 86), 14),
          ((112, 118, 118), 9), ((112, 114, 92), 7), ((118, 98, 90), 5), ((78, 88, 98), 5), ((146, 112, 62), 3), ((176, 168, 152), 3), ((145, 129, 106), 8), ((155, 138, 112), 5), ((172, 153, 124), 2),
          ((106, 88, 66), 6), ((120, 99, 73), 5), ((129, 92, 62), 2), ((142, 101, 70), 2), ((112, 74, 53), 1)]


def linear(rgb):
    c = np.asarray(rgb, float) / 255
    return np.where(c <= 0.04045, c / 12.92, ((c + 0.055) / 1.055) ** 2.4)


def link(name, mesh):
    o = bpy.data.objects.new(name, mesh)
    bpy.context.collection.objects.link(o)
    return o


def coords(mesh):
    co = np.empty(len(mesh.vertices) * 3)
    mesh.vertices.foreach_get("co", co)
    return co.reshape(-1, 3)


def set_coords(mesh, co):
    mesh.vertices.foreach_set("co", co.ravel())
    mesh.polygons.foreach_set("use_smooth", np.ones(len(mesh.polygons), bool))
    mesh.update()


def decimate(mesh, tris):
    mesh.calc_loop_triangles()
    if len(mesh.loop_triangles) <= tris:
        return mesh.copy()
    o = link("temp", mesh)
    mod = o.modifiers.new("d", "DECIMATE")
    mod.ratio = tris / len(mesh.loop_triangles)
    bpy.context.view_layer.update()
    result = bpy.data.meshes.new_from_object(o.evaluated_get(bpy.context.evaluated_depsgraph_get()))
    bpy.data.objects.remove(o)
    return result


def import_meshes(path):
    before = set(bpy.data.objects)
    bpy.ops.import_scene.gltf(filepath=str(path))
    bpy.context.view_layer.update()
    result = []
    for o in [o for o in bpy.data.objects if o not in before]:
        if o.type == "MESH":
            mesh = o.data.copy()
            mesh.transform(o.matrix_world)
            result.append(mesh)
    for o in [o for o in bpy.data.objects if o not in before]:
        bpy.data.objects.remove(o)
    return result


def weld(mesh):
    import bmesh
    bm = bmesh.new()
    bm.from_mesh(mesh)
    bmesh.ops.remove_doubles(bm, verts=bm.verts, dist=1e-4)
    bm.to_mesh(mesh)
    bm.free()


# ---------------------------------------------------------------- modele

def make_pebbles():
    """Otoczaki z kamieni rock_moss_set_01: owinięta siatka, wygładzona i zbliżona do elipsoidy."""
    rng = np.random.default_rng(SEED)
    sources = import_meshes(SRC / "models/rock_moss_set_01/rock_moss_set_01.gltf")
    for i in range(SHAPES):
        source = sources[i % len(sources)].copy()
        source.materials.clear()
        co = coords(source)
        co -= (co.min(0) + co.max(0)) / 2
        co /= np.abs(co).max(0)
        set_coords(source, co)
        # Kula naciągnięta na kamień: gładka powierzchnia bez krawędzi i dziur oryginału.
        bpy.ops.mesh.primitive_ico_sphere_add(subdivisions=4, radius=1)
        ball = bpy.context.object
        target = link("target", source)
        bpy.context.view_layer.update()
        turn = Euler(rng.random(3) * math.tau).to_matrix() if i >= len(sources) else Matrix.Identity(3)
        shape = coords(ball.data)
        unit = shape / np.linalg.norm(shape, axis=1, keepdims=True)
        radius = np.empty(len(unit))
        for k, d in enumerate(unit):
            hit, where, _, _ = target.ray_cast(turn @ Vector(d) * 4, -(turn @ Vector(d)))
            radius[k] = where.length if hit else 0.8
        shape = unit * np.clip(radius, 0.45, 1.5)[:, None]
        set_coords(ball.data, shape)
        smooth = ball.modifiers.new("s", "SMOOTH")
        smooth.factor, smooth.iterations = 0.5, int(rng.integers(5, 20))
        bpy.context.view_layer.update()
        mesh = bpy.data.meshes.new_from_object(ball.evaluated_get(bpy.context.evaluated_depsgraph_get()))
        co = coords(mesh)
        co -= (co.min(0) + co.max(0)) / 2
        co /= np.abs(co).max(0)
        unit = co / np.linalg.norm(co, axis=1, keepdims=True)
        rounding = rng.uniform(0.12, 0.5)
        co = co * (1 - rounding) + unit * rounding
        # Jak na zdjęciach: płaskie płytki, wydłużone i kilka krąglejszych; najdłuższy bok = 1.
        co *= np.array((1, rng.uniform(0.5, 0.95), rng.uniform(0.4, 0.55) if i % 5 == 4 else rng.uniform(0.17, 0.36))) * 0.5
        set_coords(mesh, co)
        bpy.data.objects.remove(ball)
        bpy.data.objects.remove(target)
        for lod, tris in enumerate(LODS):
            m = decimate(mesh, tris)
            m.materials.clear()
            m.polygons.foreach_set("use_smooth", np.ones(len(m.polygons), bool))
            link(f"pebble_{i}_{lod}", m)


def image_of(mesh):
    for m in mesh.materials:
        for n in m.node_tree.nodes:
            if n.type == "TEX_IMAGE":
                return n.image


def rock_textures():
    """Skała mossy_rock: kolor przygaszony do szarości (żółte porosty nie mogą udawać mchu) i mapa normalnych."""
    for source, name, size in (("Diffuse", "rock", 1024), ("nor_gl", "rock_nor", 1024)):
        im = bpy.data.images.load(str(SRC / f"textures/mossy_rock/{source}.jpg"))
        if name == "rock_nor":
            im.colorspace_settings.name = "Non-Color"
        im.scale(size, size)
        if name == "rock":
            px = pixels_of(im)
            grey = px[..., :3] @ (0.3, 0.59, 0.11)
            px[..., :3] = np.clip(px[..., :3] * 0.22 + grey[..., None] * np.array((1.02, 1.0, 0.95)) * 0.78, 0, 1)
            im.pixels.foreach_set(px.ravel().astype(np.float32))
        im.filepath_raw, im.file_format = str(OUT / f"{name}.webp"), "WEBP"
        im.save(quality=90)


def bark_normals(name):
    """Mapa nierówności kory z modelu Tripo; gra nakłada ją na gałąź o tej samej nazwie."""
    before = set(bpy.data.images)
    import_meshes(SRC / f"tripo/{name}.glb")
    im = next(i for i in bpy.data.images if i not in before and "normal" in i.name)
    im.colorspace_settings.name = "Non-Color"
    im.scale(1024, 1024)
    im.filepath_raw, im.file_format = str(OUT / f"{name}_nor.webp"), "WEBP"
    im.save(quality=90)


def paint(mesh, colors):
    attribute = mesh.color_attributes.new("Color", "FLOAT_COLOR", "POINT")
    attribute.data.foreach_set("color", np.column_stack([colors, np.ones(len(colors))]).astype(np.float32).ravel())
    mesh.color_attributes.active_color = attribute


def cavity(mesh):
    """Przyciemnienie zagłębień i pęknięć, rozjaśnienie krawędzi: różnica między siatką a jej wygładzoną kopią."""
    co = coords(mesh)
    edges = np.array([e.vertices for e in mesh.edges])
    count = np.maximum(np.bincount(edges.ravel(), minlength=len(co)), 1)[:, None]
    smooth = co.copy()
    for _ in range(6):
        total = np.zeros_like(co)
        np.add.at(total, edges[:, 0], smooth[edges[:, 1]])
        np.add.at(total, edges[:, 1], smooth[edges[:, 0]])
        smooth = total / count
    normals = np.array([v.vector for v in mesh.vertex_normals])
    depth = ((co - smooth) * normals).sum(1)
    value = np.clip(1 + depth / (depth.std() + 1e-6) * 0.2, 0.45, 1.3)
    paint(mesh, np.repeat(value[:, None], 3, 1))


def moss_on(mesh, rng, seed):
    """Miękki mech: płaty drobnych, stojących listków na wierzchu głazu."""
    mesh.calc_loop_triangles()
    co = coords(mesh)
    tri = np.array([t.vertices for t in mesh.loop_triangles])
    a, b, c = co[tri[:, 0]], co[tri[:, 1]], co[tri[:, 2]]
    cross = np.cross(b - a, c - a)
    area = np.linalg.norm(cross, axis=1)
    normal = cross / np.maximum(area, 1e-9)[:, None]
    pick = rng.choice(len(tri), 90000, p=area / area.sum())
    u, v = rng.random(len(pick)), rng.random(len(pick))
    over = u + v > 1
    u[over], v[over] = 1 - u[over], 1 - v[over]
    at = a[pick] + (b - a)[pick] * u[:, None] + (c - a)[pick] * v[:, None]
    n = normal[pick]
    x, y = at[:, 0] + at[:, 2] * 0.6, at[:, 1] - at[:, 2] * 0.4
    patch = (layout.value_noise(x * 4.5 + seed, y * 4.5, 81) * 0.65 + layout.value_noise(x * 13, y * 13 + seed, 82) * 0.35
             + (n[:, 2] - 0.8) * 0.55 + (at[:, 2] / co[:, 2].max() - 0.75) * 0.75)
    keep = np.flatnonzero((n[:, 2] > 0.35) & (patch > 0.66))[:6000]
    verts, faces, colors = [], [], []
    tones = [linear(t) for t in ((86, 94, 28), (104, 104, 34), (64, 74, 24), (122, 108, 40), (90, 78, 30))]
    for i in keep:
        thick = min((patch[i] - 0.66) * 9, 1)
        # Poduszka: im bliżej środka płatu, tym wyżej nad skałą.
        foot = at[i] + n[i] * (0.016 * thick + rng.uniform(-0.003, 0.003))
        up = n[i] + rng.normal(0, 0.45, 3)
        up /= np.linalg.norm(up)
        side = np.cross(up, rng.normal(0, 1, 3))
        side /= np.linalg.norm(side)
        other = np.cross(up, side)
        r, h = rng.uniform(0.0045, 0.0075), rng.uniform(0.004, 0.009)
        base = len(verts)
        for k in range(3):
            turn = k * math.tau / 3
            verts.append(foot + (side * math.cos(turn) + other * math.sin(turn)) * r - n[i] * 0.004)
        verts.append(foot + up * h)
        tone = tones[rng.integers(len(tones))] * rng.uniform(0.75, 1.25)
        colors += [tone * (0.75 + 0.2 * thick)] * 3 + [tone * 1.12]
        faces += [(base, base + 1, base + 3), (base + 1, base + 2, base + 3), (base + 2, base, base + 3)]
    moss = bpy.data.meshes.new("moss")
    moss.from_pydata(verts, [], faces)
    paint(moss, np.array(colors))
    return moss


def make_boulders():
    """Głazy z jednego modelu Tripo (art/images/rock_2.jpeg): każdy inaczej obrócony, spłaszczony i pofałdowany.
    Szerokość 1, dolna ćwiartka pod ziemią; ziarno i pęknięcia dokłada gra (rock.webp), mech rośnie tutaj."""
    source = import_meshes(SRC / "tripo/rock2.glb")[0]
    image = image_of(source)
    image.scale(1024, 1024)
    image.name = "boulder"
    material = textured("boulder", pixels_of(image))
    rng = np.random.default_rng(SEED + 1)
    rock_textures()
    # nazwa, obrót (nachylenie i kierunek), wysokość i głębokość względem szerokości, liczba trójkątów
    for name, turn, tall, deep, tris in [
            ("boulder_0", (0, 0, 0), 0.54, 0.8, 7000), ("boulder_1", (8, -10, 115), 0.52, 0.86, 7000),
            ("boulder_2", (-12, 6, 230), 0.52, 0.76, 3000), ("grey_0", (0, 14, 70), 0.54, 0.8, 2500),
            ("grey_1", (180, 0, 20), 0.5, 0.72, 1800), ("grey_2", (90, 0, 160), 0.56, 0.74, 1800)]:
        m = decimate(source, tris)
        co = coords(m)
        co -= (co.min(0) + co.max(0)) / 2
        co = co @ np.array(Euler([math.radians(a) for a in turn]).to_matrix()).T
        co -= (co.min(0) + co.max(0)) / 2
        co /= np.ptp(co, axis=0)
        # Nierówne wypukłości i płaskie załamania: kamień ze zdjęcia jest zbyt gładki.
        unit = co / np.maximum(np.linalg.norm(co, axis=1, keepdims=True), 1e-6)
        seed = int(rng.integers(1000))
        u, v = co[:, 0] + co[:, 2] * 0.7, co[:, 1] - co[:, 2] * 0.5
        lumps = layout.value_noise(u * 5 + seed, v * 5, 90) - 0.5
        rough = layout.value_noise(u * 17, v * 17 + seed, 91) - 0.5
        co += unit * (lumps * 0.05 + rough * 0.022)[:, None]
        co /= np.ptp(co, axis=0)
        co *= (1, deep, tall)
        co[:, 2] += tall * 0.25
        set_coords(m, co)
        cavity(m)
        m.materials.clear()
        m.materials.append(material)
        link(name, m)
        if name.startswith("boulder"):
            link(f"moss_{name}", moss_on(m, rng, int(rng.integers(100))))


def make_branch():
    mesh = decimate(import_meshes(SRC / "tripo/branch.glb")[0], 3500)
    co = coords(mesh)
    co[:, :2] -= (co[:, :2].min(0) + co[:, :2].max(0)) / 2
    set_coords(mesh, co)
    image_of(mesh).name = "branch"
    link("branch", mesh)
    make_driftwood_branch()
    make_dry_branch()


def make_dry_branch():
    """Sucha, rozgałęziona gałąź: model z Tripo ze zdjęcia art/images/dry driftwood branch_2.jpeg."""
    source = import_meshes(SRC / "tripo/branch3.glb")[0]
    weld(source)
    # Cienkie gałązki znikają przy mocniejszym upraszczaniu.
    mesh = decimate(source, 14000)
    co = coords(mesh)
    co[:, :2] -= (co[:, :2].min(0) + co[:, :2].max(0)) / 2
    set_coords(mesh, co)
    px = pixels_of(image_of(mesh))
    mesh.materials.clear()
    mesh.materials.append(textured("branch3", px))
    bark_normals("branch3")
    link("branch3", mesh)


def make_driftwood_branch():
    """Omszała gałąź przy ujściu: model z Tripo ze zdjęcia art/images/weathered driftwood branch_1.jpeg."""
    source = import_meshes(SRC / "tripo/branch2.glb")[0]
    # Jak przy pniu: szwy tekstury trzeba zespawać przed upraszczaniem.
    weld(source)
    mesh = decimate(source, 8000)
    co = coords(mesh)
    co[:, :2] -= (co[:, :2].min(0) + co[:, :2].max(0)) / 2
    set_coords(mesh, co)
    px = pixels_of(image_of(mesh))
    mesh.materials.clear()
    mesh.materials.append(textured("branch2", px))
    bark_normals("branch2")
    link("branch2", mesh)


def make_tufts():
    """Kępy trawy o wysokości ok. 1: ciemna nasada, oliwkowy środek, złote i rdzawe czubki; źdźbła wygięte w łuk."""
    rng = np.random.default_rng(SEED + 2)
    material = bpy.data.materials.new("grass")
    tips = [(212, 168, 100), (186, 130, 66), (156, 98, 46), (150, 126, 62), (222, 186, 126), (112, 112, 50)]
    # Niskie poszycie między kępami: szerokie, oliwkowozielone, miejscami zeschnięte.
    greens = [(108, 100, 44), (88, 86, 36), (134, 112, 54), (110, 84, 42), (152, 112, 60), (80, 78, 34)]
    middles = [(150, 116, 54), (126, 104, 46), (166, 114, 52), (112, 100, 42), (142, 96, 44), (174, 132, 70)]
    for name, blades, steps, width, reach in [
            ("tuft_0", 150, 7, 0.0125, 0.15), ("tuft_1", 130, 7, 0.0125, 0.17), ("tuft_2", 105, 7, 0.014, 0.14),
            ("tuft_far_0", 36, 3, 0.024, 0.17), ("tuft_far_1", 30, 4, 0.024, 0.2),
            ("tuft_low_0", 34, 2, 0.05, 0.62), ("tuft_low_1", 30, 3, 0.085, 0.6)]:
        low = name.startswith("tuft_low")
        verts, faces, colors = [], [], []
        for _ in range(blades):
            a, r = rng.random() * math.tau, reach * math.sqrt(rng.random())
            x, y = math.cos(a) * r, math.sin(a) * r
            lean = a + rng.normal(0, 0.7)
            height = rng.uniform(0.35, 1.0) ** 0.8 * (1 - r * 0.2 / reach)
            bend = (rng.uniform(0.75, 1.15) if rng.random() < 0.28 else rng.uniform(0.12, 0.8)) * height * (0.5 + r * 0.51 / reach)
            curl = rng.uniform(1.6, 2.8)
            side = lean + math.pi / 2 + rng.normal(0, 0.5)
            w = width * rng.uniform(0.7, 1.25)
            tip = linear((greens if low else tips)[rng.integers(6)]) * rng.uniform(0.55, 1.35)
            root = linear((48, 38, 18)) * rng.uniform(0.6, 1.1)
            middle = linear((greens if low else middles)[rng.integers(6)]) * rng.uniform(0.7, 1.2)
            leafy = name == "tuft_low_1"
            base = len(verts)
            for k in range(steps + 1):
                t = k / steps
                out = bend * t ** curl
                z = -0.08 + (height + 0.08) * (t - 0.22 * (bend / height) * t ** 3)
                ww = w * (math.sin(math.pi * min(t * 0.9 + 0.05, 1)) if leafy else 1 - t ** 1.7) * 0.5 + (0.0035 if steps < 5 else 0.0014)
                cx, cy = x + math.cos(lean) * out, y + math.sin(lean) * out
                verts += [(cx - math.cos(side) * ww, cy - math.sin(side) * ww, z), (cx + math.cos(side) * ww, cy + math.sin(side) * ww, z)]
                shade = root + (middle - root) * min(t / 0.35, 1) if t < 0.35 else middle + (tip - middle) * ((t - 0.35) / 0.65) ** 0.8
                colors += [(*shade, 1)] * 2
                if k:
                    i = base + 2 * k
                    faces.append((i - 2, i - 1, i + 1, i))
        mesh = bpy.data.meshes.new(name)
        mesh.from_pydata(verts, [], faces)
        attribute = mesh.color_attributes.new("Color", "FLOAT_COLOR", "POINT")
        attribute.data.foreach_set("color", np.array(colors).ravel())
        mesh.materials.append(material)
        link(name, mesh)


def make_litter():
    """Drobiazgi na mule: grudki ziemi, patyczki i zwinięte liście (rysunek liści w leaves.webp, 4 x 2 pola)."""
    rng = np.random.default_rng(SEED + 4)
    plain = bpy.data.materials.new("litter")
    for i in range(3):
        bpy.ops.mesh.primitive_ico_sphere_add(subdivisions=2, radius=0.5)
        ball = bpy.context.object
        co = coords(ball.data) * (1 + rng.normal(0, 0.16, (len(ball.data.vertices), 1))) * (1, rng.uniform(0.6, 0.9), rng.uniform(0.45, 0.7))
        mesh = ball.data.copy()
        set_coords(mesh, co)
        bpy.data.objects.remove(ball)
        mesh.materials.clear()
        link(f"clod_{i}", mesh)
    for i in range(3):
        verts, faces = [], []
        steps = 6
        side = np.cumsum(rng.normal(0, 0.035, (steps + 1, 2)), axis=0)
        for k in range(steps + 1):
            w = 0.022 * (1 - 0.6 * k / steps)
            for a in range(4):
                verts.append((k / steps - 0.5, side[k, 0] + math.cos(a * math.pi / 2) * w, side[k, 1] * 0.4 + math.sin(a * math.pi / 2) * w))
                if k:
                    b = (a + 1) % 4
                    faces.append((4 * k - 4 + a, 4 * k - 4 + b, 4 * k + b, 4 * k + a))
        mesh = bpy.data.meshes.new(f"twig_{i}")
        mesh.from_pydata(verts, [], [f[::-1] for f in faces])
        mesh.polygons.foreach_set("use_smooth", np.ones(len(mesh.polygons), bool))
        mesh.update()
        link(f"twig_{i}", mesh)
    n = 5
    for i in range(8):
        u, v = np.meshgrid(np.linspace(0, 1, n), np.linspace(0, 1, n))
        x, y = u - 0.5, v - 0.5
        z = x * x * rng.uniform(0.2, 0.7) + y * y * rng.uniform(-0.2, 0.6) + x * y * rng.uniform(-0.5, 0.5) + 0.02
        mesh = bpy.data.meshes.new(f"leaf_{i}")
        k = np.arange((n - 1) * n).reshape(n - 1, n)[:, :-1].ravel()
        mesh.from_pydata(np.stack([x, y, z], -1).reshape(-1, 3), [], np.stack([k, k + 1, k + n + 1, k + n], 1))
        mesh.polygons.foreach_set("use_smooth", np.ones(len(mesh.polygons), bool))
        layer = mesh.uv_layers.new(name="UVMap")
        index = np.empty(len(mesh.loops), int)
        mesh.loops.foreach_get("vertex_index", index)
        uv = np.stack([(i % 4 + 0.02 + 0.96 * u) / 4, 1 - (i // 4 + 0.98 - 0.96 * v) / 2], -1).reshape(-1, 2)
        layer.data.foreach_set("uv", uv[index].ravel())
        mesh.materials.append(plain)
        link(f"leaf_{i}", mesh)


def textured(name, pixels):
    """Materiał z jedną teksturą (kolor i przezroczystość) z tablicy wiersze x kolumny x 4."""
    h, w = pixels.shape[:2]
    im = bpy.data.images.new(name, w, h, alpha=True)
    im.pixels.foreach_set(pixels.ravel().astype(np.float32))
    im.pack()
    m = bpy.data.materials.new(name)
    m.use_nodes = True
    node = m.node_tree.nodes.new("ShaderNodeTexImage")
    node.image = im
    bsdf = m.node_tree.nodes["Principled BSDF"]
    m.node_tree.links.new(node.outputs["Color"], bsdf.inputs["Base Color"])
    if pixels[..., 3].min() < 0.99:
        m.node_tree.links.new(node.outputs["Alpha"], bsdf.inputs["Alpha"])
    return m


def pixels_of(image):
    w, h = image.size
    return np.array(image.pixels[:]).reshape(h, w, 4)


def make_stump():
    """Pień ścięty przez bobra, z korzeniami: model z Tripo ze zdjęcia art/images/Pień drzewa z korzeniami.jpeg."""
    source = import_meshes(SRC / "tripo/stump_beaver.glb")[0]
    # Siatka z Tripo jest rozcięta na szwach tekstury: bez zespawania upraszczanie otwiera w nich dziury.
    weld(source)
    mesh = decimate(source, 14000)
    # Środek w poziomie w zerze, żeby obrót nie przesuwał pnia.
    v = np.array([p.co for p in mesh.vertices])
    mesh.transform(Matrix.Translation((*-(v.min(0) + v.max(0))[:2] / 2, -v[:, 2].min())))
    px = pixels_of(image_of(mesh))[::2, ::2]
    mesh.materials.clear()
    mesh.materials.append(textured("stump_beaver", px))
    link("stump", mesh)


def make_plants():
    """Kłoda, paprocie i rośliny brzegu z Poly Haven oraz pałki wodne."""
    rng = np.random.default_rng(SEED + 6)
    log = decimate(import_meshes(SRC / "models/dead_tree_trunk/dead_tree_trunk.gltf")[0], 3200)
    px = pixels_of(image_of(log))
    grey = px[..., :3] @ (0.3, 0.59, 0.11)
    # Wybielona słońcem, ale cieplejsza od karpy.
    px[..., :3] = np.clip((px[..., :3] * 0.55 + grey[..., None] * np.array((1.02, 0.97, 0.88)) * 0.45) ** 0.72, 0, 1)
    co = coords(log)
    co -= (co.min(0) + co.max(0)) / 2
    co /= np.ptp(co[:, 0])
    co[:, 2] -= co[:, 2].min()
    set_coords(log, co)
    log.materials.clear()
    log.materials.append(textured("log", px))
    link("log", log)

    for plant, picks, tris in [("fern_02", (0, 2, 3), 1100), ("weed_plant_02", (0, 1, 2), 800)]:
        name = plant.split("_")[0]
        meshes = import_meshes(SRC / f"models/{plant}/{plant}.gltf")
        px = pixels_of(image_of(meshes[0]))[::2, ::2].copy()
        mask = bpy.data.images.load(str(SRC / f"models/{plant}/textures/{plant}_alpha_1k.png"))
        px[..., 3] = pixels_of(mask)[::2, ::2, 0]
        material = textured(name, px)
        for i, k in enumerate(picks):
            m = decimate(meshes[k], tris)
            co = coords(m)
            co[:, :2] -= (co[:, :2].min(0) + co[:, :2].max(0)) / 2
            co[:, 2] -= max(co[:, 2].min(), 0)
            set_coords(m, co / np.ptp(co, axis=0).max())
            m.materials.clear()
            m.materials.append(material)
            link(f"{name}_{i}", m)

    grass = bpy.data.materials.get("grass") or bpy.data.materials.new("grass")
    for i in range(2):
        verts, faces, colors = [], [], []

        def strip(foot, lean, height, bend, width, root, tip, steps=5):
            base = len(verts)
            side = np.array((-math.sin(lean), math.cos(lean), 0))
            for k in range(steps + 1):
                t = k / steps
                p = np.array((*foot, 0.0)) + np.array((math.cos(lean), math.sin(lean), 0)) * bend * t ** 2.2 + np.array((0, 0, height * (t - 0.12 * bend * t ** 3)))
                w = width * (1 - t ** 2.5) * 0.5 + 0.0015
                verts.extend([tuple(p - side * w), tuple(p + side * w)])
                colors.extend([(*(root + (tip - root) * t ** 0.7), 1)] * 2)
                if k:
                    b = base + 2 * k
                    faces.append((b - 2, b - 1, b + 1, b))
            return p

        for _ in range(24):
            foot = rng.normal(0, 0.055, 2)
            strip(foot, rng.random() * math.tau, rng.uniform(0.6, 0.95), rng.uniform(0.05, 0.42), 0.012, linear((66, 58, 28)),
                  linear([(170, 138, 72), (138, 126, 58), (196, 160, 92)][rng.integers(3)]) * rng.uniform(0.7, 1.15))
        for _ in range(6):
            foot, lean = rng.normal(0, 0.06, 2), rng.random() * math.tau
            top = strip(foot, lean, rng.uniform(0.75, 1.0), rng.uniform(0.02, 0.12), 0.008, linear((92, 82, 42)), linear((168, 140, 84)), 3)
            # Brązowa pałka: sześciokątny walec.
            base, brown = len(verts), linear((92, 54, 30)) * rng.uniform(0.75, 1.25)
            for z, r in ((-0.17, 0.004), (-0.16, 0.014), (-0.03, 0.013), (-0.015, 0.003)):
                for a in range(6):
                    verts.append((top[0] + math.cos(a * math.tau / 6) * r, top[1] + math.sin(a * math.tau / 6) * r, top[2] + z))
                    colors.append((*(brown * (0.8 + 0.4 * (a % 2))), 1))
            for k in range(3):
                for a in range(6):
                    b = (a + 1) % 6
                    faces.append((base + 6 * k + a, base + 6 * k + b, base + 6 * k + 6 + b, base + 6 * k + 6 + a))
        mesh = bpy.data.meshes.new(f"tuft_reed_{i}")
        mesh.from_pydata(verts, [], faces)
        mesh.color_attributes.new("Color", "FLOAT_COLOR", "POINT").data.foreach_set("color", np.array(colors, float).ravel())
        mesh.materials.append(grass)
        link(f"tuft_reed_{i}", mesh)


def build_models():
    if "models" in ARGS:
        bpy.ops.wm.read_factory_settings(use_empty=True)
        make_pebbles()
        make_boulders()
        make_branch()
    else:
        # Sama trawa: kamienie zostają z ostatniej budowy.
        bpy.ops.wm.open_mainfile(filepath=str(WORK / "props.blend"))
        for o in [o for o in bpy.data.objects if o.name.startswith(("tuft", "clod", "twig", "leaf", "stump", "log", "fern", "weed"))]:
            bpy.data.meshes.remove(o.data)
    make_tufts()
    make_litter()
    make_stump()
    make_plants()
    bpy.ops.wm.save_as_mainfile(filepath=str(WORK / "props.blend"), compress=True)
    bpy.ops.export_scene.gltf(filepath=str(OUT / "props.glb"), export_format="GLB", export_yup=True,
                              export_vertex_color="ACTIVE", export_all_vertex_colors=False,
                              export_image_format="AUTO", export_image_quality=88, export_animations=False)
    print("MODELS", len(bpy.data.objects), round((OUT / "props.glb").stat().st_size / 1e6, 2), "MB", flush=True)


# ---------------------------------------------------------------- rozmieszczenie

def pixel_to_terrain(px, py):
    y = 0.0
    for _ in range(12):
        x, z = layout.to_ground(px, py, y)
        y = float(layout.height(x, z))
    return float(x), float(z)


def view_depth(x, z):
    """Odległość wzdłuż osi kamery."""
    return (layout.CAMERA[2] - z) * math.cos(layout.PITCH) + layout.CAMERA[1] * math.sin(layout.PITCH)


def units_per_pixel(x, z):
    return view_depth(x, z) * 2 * math.tan(layout.FOV / 2) / layout.H


def density_at(x, z):
    """Zagęszczenie kamieni ze zdjęcia w punktach terenu; poza kadrem płaty z szumu."""
    grid = np.load(WORK / "density.npy") / 255
    dx, dy, dz = x - layout.CAMERA[0], -0.3 - layout.CAMERA[1], z - layout.CAMERA[2]
    c, s = math.cos(layout.PITCH), math.sin(layout.PITCH)
    forward, up = np.maximum(-dz * c - dy * s, 0.05), dy * c - dz * s
    t = math.tan(layout.FOV / 2)
    px = (dx / forward / (t * layout.W / layout.H) + 1) / 2 * grid.shape[1]
    py = (1 - up / forward / t) / 2 * grid.shape[0]
    inside = (px >= 0) & (px < grid.shape[1]) & (py >= 0) & (py < grid.shape[0])
    outside = 0.25 + 0.75 * layout.smooth(0.35, 0.65, layout.value_noise(x * 0.9, z * 0.9, 50))
    i = np.clip(py, 0, grid.shape[0] - 1).astype(int)
    j = np.clip(px, 0, grid.shape[1] - 1).astype(int)
    return np.where(inside, grid[i, j], outside)


def undergrowth(items):
    """Poszycie na brzegach i pod kępami; część kęp dostaje zielony odcień. Osobne losowanie nie rusza kamieni."""
    rng = np.random.default_rng(SEED + 9)
    boulders = [(i[1], i[3], i[5][0] * (0.2 if i[0] in ("stump", "log") else 0.42)) for i in items if i[0].startswith(("boulder", "grey", "stump", "log"))]
    spots = []
    for n, (name, x, y, z, q, s, c) in enumerate(items):
        if name.startswith("tuft_far"):
            # Płaty zieleni, złota i rdzy zamiast jednego koloru; wysokość też nierówna.
            patch = float(layout.value_noise(x * 0.8, z * 0.8, 71)) + rng.normal(0, 0.16)
            tint = (0.6, 0.86, 0.6) if patch < 0.36 else (0.95, 0.74, 0.62) if patch > 0.72 else (1.05, 1.02, 0.95)
            grow = rng.uniform(0.7, 1.2)
            items[n] = (name, x, y, z, q, tuple(v * grow for v in s), tuple(np.array(c) * tint))
        elif name in ("tuft_0", "tuft_1", "tuft_2"):
            spots.append((x, z, 0.16))
            items[n] = (name, x, y, z, q, s, tuple(np.array(c) * (0.85, 0.72, 0.6)))
    placed = {}
    z = 0.8 - 22 * rng.random(30000) ** 1.4
    half = 0.85 * view_depth(0, z) * 1.3
    x = rng.uniform(-half, half)
    d = layout.inland(x, z) + rng.normal(0, 0.05, len(x))
    for px, pz in zip(x[d > 0.0].tolist(), z[d > 0.0].tolist()):
        gap = 0.17 + 0.014 * max(0.0, -pz - 3)
        cx, cz = int(px // gap_cell), int(pz // gap_cell)
        near = [p for i in range(cx - 1, cx + 2) for j in range(cz - 1, cz + 2) for p in placed.get((i, j), ())]
        if any((px - a) ** 2 + (pz - b) ** 2 < gap * gap for a, b in near):
            continue
        if any(math.hypot(px - a, pz - b) < r for a, b, r in boulders):
            continue
        placed.setdefault((cx, cz), []).append((px, pz))
        spots.append((px, pz, rng.uniform(0.2, 0.36) * (1 + 0.03 * max(0.0, -pz - 3))))
        if len(spots) >= 1400:
            break
    out = []
    for px, pz, tall in spots:
        turn = Euler((0, 0, rng.random() * math.tau)).to_quaternion()
        tone = rng.uniform(0.6, 1.15) * np.array((rng.uniform(0.85, 1.25), 1, rng.uniform(0.8, 1.05)))
        out.append((f"tuft_low_{rng.integers(2)}", px, float(layout.height(px, pz)), pz, turn, (tall * 1.15, tall * 1.15, tall), tuple(tone)))
    print("PLACED poszycie:", len(out))
    return out


gap_cell = 0.45


def litter(items):
    """Grudki w mule i przy brzegach, patyczki i pojedyncze suche liście; osobne losowanie nie rusza kamieni."""
    rng = np.random.default_rng(SEED + 12)
    boulders = [(i[1], i[3], i[5][0] * 0.5) for i in items if i[0].startswith(("boulder", "grey"))]
    out = []
    for kind, models, count, low, high, near, far in [("clod", 3, 1500, 0.02, 0.075, 3.3, -9), ("twig", 3, 230, 0.1, 0.34, 3.0, -10),
                                                      ("leaf", 8, 80, 0.13, 0.21, 2.6, -8)]:
        placed = 0
        while placed < count:
            z = near - (near - far) * rng.random() ** 1.5
            x = rng.uniform(-1, 1) * (0.83 * view_depth(0, z) * 1.12 + 0.2)
            wet, land = float(layout.mud(x, z)), float(layout.inland(x, z))
            chance = {"clod": 0.04 + wet, "twig": 0.35 + 0.4 * wet + (0.5 if land > -0.6 else 0), "leaf": 0.3 + 0.3 * wet + (0.6 if land > -0.8 else 0)}[kind]
            if land > 0.35 or rng.random() > chance or any(math.hypot(x - a, z - b) < r for a, b, r in boulders):
                continue
            s = low + (high - low) * rng.random() ** 1.7
            e = 0.05
            nx = float(layout.height(x - e, z) - layout.height(x + e, z)) / (2 * e)
            nz = float(layout.height(x, z - e) - layout.height(x, z + e)) / (2 * e)
            tilt = 0.25 if kind == "leaf" else 0.06
            q = (Vector((0, 0, 1)).rotation_difference(Vector((nx, -nz, 1)).normalized())
                 @ Euler((rng.normal(0, tilt), rng.normal(0, tilt), rng.random() * math.tau)).to_quaternion())
            lift = {"clod": 0.08 * s, "twig": 0.02 * s + 0.006, "leaf": 0.022}[kind]
            tone = {"clod": linear((98, 74, 52)), "twig": linear((112, 88, 64)), "leaf": np.array((0.8, 0.74, 0.66))}[kind] * rng.uniform(0.55, 1.15)
            out.append((f"{kind}_{rng.integers(models)}", x, float(layout.height(x, z)) + lift, z, q, (s, s, s), tuple(tone)))
            placed += 1
    print("PLACED drobiazgi:", len(out))
    return out


def drop_overlaps(items, half_size, limit=0.14):
    """Usuwa mniejszy kamień z każdej pary, której obrysy zachodzą na siebie mocniej niż limit."""
    stones = [i for i, item in enumerate(items) if item[0].startswith("pebble")]
    stones.sort(key=lambda i: items[i][1])

    def radius(i, angle):
        h, q = half_size[int(items[i][0].split("_")[1])] * items[i][5][0], items[i][4]
        t = angle - math.atan2(2 * (q.w * q.z + q.x * q.y), 1 - 2 * (q.y * q.y + q.z * q.z))
        return 1 / math.hypot(math.cos(t) / h[0], math.sin(t) / h[1])

    gone = set()
    for n, i in enumerate(stones):
        for j in stones[n + 1:]:
            dx, dz = items[j][1] - items[i][1], items[j][3] - items[i][3]
            if dx > 0.4 or i in gone:
                break
            if j in gone or abs(dz) > 0.4:
                continue
            angle = math.atan2(-dz, dx)
            if math.hypot(dx, dz) < (1 - limit) * (radius(i, angle) + radius(j, angle)):
                gone.add(i if items[i][5][0] < items[j][5][0] else j)
    print("PLACED usunięte zachodzące:", len(gone))
    return [item for i, item in enumerate(items) if i not in gone]


def quaternion(q):
    """Blender (Z w górę) -> gra (Y w górę)."""
    return [q.x, q.z, -q.y, q.w]


def build_placement():
    rng = np.random.default_rng(SEED)
    items = []      # (model, x, y, z, obrót Blendera, skala Blendera, kolor)
    taken = []      # zajęte koła: x, z, promień
    cells = {}

    def free(x, z, r, gap=1.0):
        ci, cj = int(x // 0.5), int(z // 0.5)
        for i in range(ci - 3, ci + 4):
            for j in range(cj - 3, cj + 4):
                for k in cells.get((i, j), ()):
                    ox, oz, o = taken[k]
                    if (x - ox) ** 2 + (z - oz) ** 2 < ((r + o) * gap) ** 2:
                        return False
        return True

    def occupy(x, z, r):
        cells.setdefault((int(x // 0.5), int(z // 0.5)), []).append(len(taken))
        taken.append((x, z, r))

    def ground(x, z, r):
        """Najniższy punkt terenu pod kamieniem: dzięki temu żaden brzeg nie wisi."""
        a = np.arange(8) * math.tau / 8
        return float(min(layout.height(x, z), layout.height(x + np.cos(a) * r * 0.7, z + np.sin(a) * r * 0.7).min()))

    # Głazy: środek podstawy i szerokość na zdjęciu.
    for model, px, py, wide, turn in [
            ("boulder_0", 1155, 556, 205, -138), ("boulder_1", 188, 738, 240, -82), ("boulder_2", 300, 98, 126, -80),
            ("grey_0", 156, 80, 108, -85), ("grey_1", 55, 133, 78, -70), ("grey_2", 252, 63, 60, -95),
            ("grey_1", 1227, 104, 76, -140), ("grey_0", 1110, 50, 56, -125)]:
        x, z = pixel_to_terrain(px, py)
        s = wide * units_per_pixel(x, z) * 1.12  # część szerokości schodzi pod ziemię
        q = Euler((0, 0, math.radians(turn))).to_quaternion()
        foot = ground(x, z, s * 0.45)
        y, tall = foot - s * 0.05, s
        # Na płyciźnie i głębiej głaz sięga dna, a wierzch i tak wystaje nad wodę (y = 0).
        height = coords(bpy.data.objects[model].data)[:, 2]
        low, high = float(height.min()), float(height.max())
        if y + high * s < 0.24 * s:
            tall = (0.24 * s - foot + 0.02) / (high - low)
            y = foot - 0.02 - low * tall
        tone = (0.7, 0.68, 0.64) if model.startswith("grey") else (0.86, 0.85, 0.82)
        if py < 200:
            tone = (1.12, 1.08, 0.98)
        items.append((model, x, y, z, q, (s, s, tall), tone))
        occupy(x, z, s * 0.43)

    # Gałęzie: cienkie, rozgałęzione w miejscach ze scene_2.jpeg, grube omszałe po bokach (środek, długość, kierunek,
    # obrót wokół własnej osi, uniesienie końca).
    for model, px, py, wide, turn, roll, tilt in [
            ("branch3", 1010, 640, 340, -90, 0, 0), ("branch3", 190, 560, 300, 88, 0, 0), ("branch3", 135, 325, 250, -112, 40, 6),
            ("branch2", 270, 290, 230, -20, -30, 10), ("branch2", 1225, 345, 250, 112, 0, 0)]:
        x, z = pixel_to_terrain(px, py)
        s = wide * units_per_pixel(x, z)
        q = Euler((math.radians(tilt), math.radians(roll), math.radians(turn))).to_quaternion()
        world = np.array([q @ Vector(v) for v in coords(bpy.data.objects[model].data)]) * s
        # Opuszczona, aż najniższe miejsca wejdą w podłoże.
        y = float((layout.height(x + world[:, 0], z - world[:, 1]) - world[:, 2]).max())
        gaps = np.sort(world[:, 2] + y - layout.height(x + world[:, 0], z - world[:, 1]))
        y -= float(gaps[int(len(gaps) * 0.06)])
        # Zalana gałąź wypływa: górna część zostaje nad wodą.
        y = max(y, -float(np.quantile(world[:, 2], 0.3 if model == "branch2" else 0.55)))
        items.append((model, x, y, z, q, (s, s, s), (1.0, 0.95, 0.88)))
        for t in (-0.35, -0.12, 0.12, 0.35):
            p = q @ Vector((0, t * s, 0))
            occupy(x + p.x, z - p.y, 0.05 * s)

    # Drewno wyrzucone na brzeg: karpa z korzeniami i kłoda.
    for model, px, py, wide, turn, roll in [("stump", 1232, 166, 290, 0, 0), ("log", 70, 205, 300, 62, 0.4)]:
        x, z = pixel_to_terrain(px, py)
        s = wide * units_per_pixel(x, z)
        # Pień pochylony wierzchołkiem w stronę wody (w lewo na ekranie).
        lean = Euler((0, math.radians(-14 if model == "stump" else 0), 0)).to_matrix()
        q = (lean @ Euler((0, 0, math.radians(turn))).to_matrix() @ Euler((roll, 0, 0)).to_matrix()).to_quaternion()
        world = np.array([q @ Vector(v) for v in coords(bpy.data.objects[model].data)]) * s
        gaps = world[:, 2] - layout.height(x + world[:, 0], z - world[:, 1])
        # Wciśnięte w muł: poniżej ziemi zostaje kilkanaście procent siatki.
        y = -float(np.sort(gaps)[int(len(gaps) * (0.1 if model == "stump" else 0.2))])
        # Zalana kłoda wypływa; zajęte miejsca liczą się jak dla leżącej na dnie, więc kamienie zostają na miejscu.
        lift = max(y, -float(np.quantile(world[:, 2], 0.45 if model == "log" else 0.25)))
        items.append((model, x, lift, z, q, (s, s, s), (0.95, 0.92, 0.86) if model == "stump" else (1.25, 1.15, 1.0)))
        low = world[(gaps + y > -0.05) & (gaps + y < 0.1)]
        for cx, cy in {(round(a / 0.08), round(b / 0.08)) for a, b in low[:, :2]}:
            occupy(x + cx * 0.08, z - cy * 0.08, 0.05)

    # Pałki wodne, paprocie i drobne rośliny brzegu.
    extra = np.random.default_rng(SEED + 15)
    for px, py, tall in [(205, 40, 95), (232, 36, 80), (22, 100, 120), (1145, 48, 85), (1296, 100, 125), (1326, 92, 110)]:
        x, z = pixel_to_terrain(px, py)
        s = tall * units_per_pixel(x, z)
        items.append((f"tuft_reed_{extra.integers(2)}", x, ground(x, z, 0.1) - 0.02, z, Euler((0, 0, extra.random() * 6)).to_quaternion(), (s, s, s), (1, 1, 1)))
        occupy(x, z, 0.1)
    for kind, wanted, low, high, near, far, inner, outer in [("fern", 22, 0.55, 0.95, 0.5, -11, 0.15, 2.5), ("weed", 46, 0.16, 0.32, 2.5, -9, -0.55, 0.5)]:
        placed = 0
        while placed < wanted:
            z = near - (near - far) * extra.random() ** 1.3
            x = extra.uniform(-1, 1) * 0.85 * view_depth(0, z) * 1.15
            if not inner < float(layout.inland(x, z)) < outer or not free(x, z, 0.12):
                continue
            s = extra.uniform(low, high)
            # Jesień: od zieleni po żółć i brąz.
            tone = np.array([(1.7, 1.5, 1.1), (2.6, 1.7, 0.8), (2.8, 1.45, 0.7)][extra.integers(3)]) * extra.uniform(0.75, 1.1)
            items.append((f"{kind}_{extra.integers(3)}", x, ground(x, z, 0.08) - 0.01, z, Euler((0, 0, extra.random() * 6.28)).to_quaternion(), (s, s, s), tuple(tone)))
            occupy(x, z, 0.35 * s if kind == "fern" else 0.05)
            placed += 1

    # Kępy trawy ze zdjęć: podstawa i wysokość.
    def tuft(x, z, tall, far):
        turn = Euler((0, 0, rng.random() * math.tau)).to_quaternion()
        spread = rng.uniform(0.9, 1.25)
        name = f"tuft_far_{rng.integers(2)}" if far else f"tuft_{rng.integers(3)}"
        tone = rng.uniform(0.8, 1.15) * np.array((1, rng.uniform(0.93, 1.05), rng.uniform(0.85, 1.05)))
        foot = ground(x, z, 0.1)
        # Kępa stojąca w wodzie przy kamerze musi z niej wystawać.
        high = max(tall, 0.4 - foot) if z > -3 else tall
        items.append((name, x, foot, z, turn, (tall * spread, tall * spread, high), tuple(tone)))

    for px, py, tall in [(52, 648, 165), (18, 640, 150), (88, 652, 120), (1292, 668, 175), (1325, 640, 150), (1262, 672, 120),
                         (366, 90, 62), (378, 91, 48), (95, 112, 75), (110, 108, 60), (1160, 88, 66), (1178, 90, 55), (1212, 80, 52)]:
        x, z = pixel_to_terrain(px, py)
        tuft(x, z, tall * units_per_pixel(x, z), z < -3)
        if z > -3:
            occupy(x, z, 0.07)
    # Porośnięte brzegi.
    planted = 0
    for _ in range(16000):
        z = 0.5 - 24 * rng.random() ** 1.3
        half = 0.85 * view_depth(0, z) * 1.35
        x = rng.uniform(-half, half)
        d = float(layout.inland(x, z))
        if d < 0.02 or rng.random() > layout.smooth(0.0, 0.5, d) * 0.9 + 0.1 or not free(x, z, 0.09):
            continue
        tuft(x, z, rng.uniform(0.4, 0.95), True)
        occupy(x, z, 0.075 + 0.010 * max(0.0, -z - 4))
        planted += 1
        if planted >= 950:
            break

    # Otoczaki: od największych do najmniejszych, bez nakładania się.
    probability = np.array([w for _, w in COLORS], float)
    probability /= probability.sum()
    palette = np.array([linear(c) for c, _ in COLORS])
    # Kamienie ze zdjęcia są przybrudzone mułem: wszystkie odcienie ciągną do wspólnego brązu.
    palette = palette * 0.7 + linear((114, 97, 74)) * 0.3
    shapes = [coords(bpy.data.objects[f"pebble_{i}_0"].data) for i in range(SHAPES)]
    half_size = [np.ptp(s, axis=0) / 2 for s in shapes]
    stats = {}
    for low, high, wanted, near, far, power in [(0.20, 0.27, 380, 3.2, -9, 0.9), (0.18, 0.31, 1600, -5.0, -21, 0.7),
                                                (0.11, 0.21, 2100, 3.4, -9, 0.9), (0.07, 0.13, 2300, 3.6, -8, 0.9),
                                                (0.05, 0.09, 2200, 3.6, -4.5, 0.9)]:
        placed = 0
        # Losowanie w układzie kadru: równomiernie na ekranie, więc w głębi kamienie są rzadsze na metr.
        tries = wanted * 16
        zs = near - (near - far) * rng.random(tries) ** 1.5
        xs = rng.uniform(-1, 1, tries) * (0.83 * view_depth(0, zs) * 1.12 + 0.2)
        chance = np.maximum(density_at(xs, zs) ** power * (1 - 0.9 * layout.mud(xs, zs)), 0.03)
        # W piaszczystych dołkach kamieni jest mniej (dużych najbardziej); tyle samo trafia na resztę dna.
        chance = chance * (1 - (0.93 if low >= 0.1 else 0.6) * layout.sandy(xs, zs))
        good = (layout.inland(xs, zs) < 0.15) & (rng.random(tries) < chance)
        # Na zdjęciu kamienie leżą kępami: ciasno, a obok luźno z prześwitami mułu.
        clump = np.clip(density_at(xs, zs) * 0.55 + layout.value_noise(xs * 2.1, zs * 2.1, 61) * 0.75, 0, 1)
        gaps = 0.95 + 0.6 * (1 - layout.smooth(0.3, 0.75, clump))
        for x, z, gap in zip(xs[good].tolist(), zs[good].tolist(), gaps[good].tolist()):
            s = low + (high - low) * rng.random() ** 1.6
            k = int(rng.integers(SHAPES))
            hx, hy, hz = half_size[k] * s
            r = math.sqrt(hx * hy)
            if not free(x, z, r, gap):
                continue
            # Kamień leży zgodnie ze spadkiem terenu, lekko przechylony.
            e = max(r, 0.05)
            nx = float(layout.height(x - e, z) - layout.height(x + e, z)) / (2 * e)
            nz = float(layout.height(x, z - e) - layout.height(x, z + e)) / (2 * e)
            up = Vector((nx, -nz, 1)).normalized()
            tilt_x, tilt_y, yaw = rng.normal(0, 0.13), rng.normal(0, 0.13), rng.random() * math.tau
            q = Vector((0, 0, 1)).rotation_difference(up) @ Euler((tilt_x, tilt_y, yaw)).to_quaternion()
            # Obrys kamienia przy ziemi: najniższy punkt terenu wzdłuż całej krawędzi.
            a = np.arange(16) * math.tau / 16
            u, v = np.cos(a) * hx * 0.75, np.sin(a) * hy * 0.75
            rim = float(layout.height(x + u * math.cos(yaw) - v * math.sin(yaw), z - u * math.sin(yaw) - v * math.cos(yaw)).min())
            # Zagłębiony na 20-42% wysokości.
            sink = rng.uniform(0.2, 0.42)
            y = min(ground(x, z, r), ground(x, z, r * 0.6)) + hz * (1 - 2 * sink) - 0.035 * s
            y = min(y, rim + 0.66 * hz)  # Żaden brzeg nie wisi nad ziemią.
            pixels = s / units_per_pixel(x, z) * 1080 / layout.H
            lod = 0 if pixels > 52 else 1 if pixels > 24 else 2
            tone = palette[rng.choice(len(palette), p=probability)] * rng.uniform(0.5, 1.2) * rng.uniform(0.97, 1.03, 3)
            items.append((f"pebble_{k}_{lod}", x, y, z, q, (s, s, s), tuple(tone)))
            occupy(x, z, r)
            placed += 1
            if placed >= wanted:
                break
        stats[f"{low}-{high}"] = placed

    items = drop_overlaps(items, half_size)

    # Bujne kępy w przednich rogach (scene_2.jpeg): po kilka na jedno miejsce, wysoko nad wodę; osobne losowanie.
    front = np.random.default_rng(SEED + 23)
    for px, py, above, count in [(15, 645, 0.55, 11), (1288, 668, 0.6, 12), (8, 560, 0.4, 5), (1338, 590, 0.42, 5)]:
        cx, cz = (float(v) for v in layout.to_ground(px, py, 0.0))
        for _ in range(count):
            x, z = cx + front.normal(0, 0.08), cz + front.normal(0, 0.06)
            # Kępa stoi obok głazu, a nie z niego wyrasta.
            for bx, bz, r in [(i[1], i[3], i[5][0] * 0.5 + 0.14) for i in items if i[0].startswith("boulder")]:
                d = math.hypot(x - bx, z - bz)
                if d < r:
                    x, z = bx + (x - bx) * r / d, bz + (z - bz) * r / d
            foot = float(layout.height(x, z))
            high = above * front.uniform(0.65, 1.15) - foot
            wide = front.uniform(0.45, 0.7)
            tone = front.uniform(0.85, 1.25) * np.array((1, front.uniform(0.88, 1.02), front.uniform(0.8, 1.0)))
            items.append((f"tuft_{front.integers(3)}", x, foot, z, Euler((0, 0, front.random() * math.tau)).to_quaternion(),
                          (wide, wide, high), tuple(tone)))

    # Górne rogi (scene_2.jpeg): gęste, nierówne kępy przy samej wodzie i kilka szarych kamieni; osobne losowanie.
    bank = np.random.default_rng(SEED + 21)
    tufts, stones = 0, 0
    for _ in range(20000):
        z = -5.0 - 20.0 * bank.random() ** 1.1
        x = bank.uniform(-1, 1) * 1.15 * view_depth(0, z)
        d = float(layout.inland(x, z))
        turn = Euler((0, 0, bank.random() * math.tau)).to_quaternion()
        if 0.0 < d < 0.25 and stones < 0 and bank.random() < 0.02:
            size = 0.35 + 0.9 * bank.random() ** 2
            items.append((f"grey_{stones % 3}", x, max(float(layout.height(x, z)), -0.1) - 0.04, z, turn,
                          (size, size, size * bank.uniform(0.7, 1.1)), (0.7, 0.68, 0.64)))
            stones += 1
        elif 0.02 < d < 1.8 and tufts < 130 and bank.random() < 0.3:
            tall, spread = 0.25 + 0.9 * bank.random() ** 1.6, bank.uniform(1.0, 1.6)
            tone = bank.uniform(0.7, 1.2) * np.array((1, bank.uniform(0.85, 1.05), bank.uniform(0.7, 1.05)))
            items.append((f"tuft_far_{bank.integers(2)}", x, float(layout.height(x, z)), z, turn,
                          (tall * spread, tall * spread, tall), tuple(tone)))
            tufts += 1
    items += undergrowth(items)
    items += litter(items)
    # Brzegi w głębi są trochę rzadziej porośnięte (prawy bardziej), a między kępami leżą liście.
    thin = np.random.default_rng(SEED + 25)
    items = [i for i in items if not (i[0].startswith(("tuft_far", "tuft_low")) and i[3] < -4.5
                                      and thin.random() > (0.6 if i[1] > 0 else 0.75))]
    # Po prawej bez pałek wodnych przy brzegu w głębi.
    items = [i for i in items if not (i[0].startswith("tuft_reed") and i[1] > 0 and i[3] < -4.5)]
    for side, wanted in ((1, 230), (-1, 180)):
        placed = 0
        while placed < wanted:
            z = -4.0 - 19.0 * thin.random() ** 1.2
            x = side * thin.random() * 1.15 * view_depth(0, z)
            if not -0.3 < float(layout.inland(x, z)) < 1.6:
                continue
            s = thin.uniform(0.28, 0.48)
            q = Euler((thin.normal(0, 0.2), thin.normal(0, 0.2), thin.random() * math.tau)).to_quaternion()
            tone = np.array((1.25, 1.0, 0.75)) * thin.uniform(0.75, 1.25)
            items.append((f"leaf_{thin.integers(8)}", x, max(float(layout.height(x, z)) + 0.04, 0.012), z, q, (s, s, s), tuple(tone)))
            placed += 1
    groups = {}
    for model, x, y, z, q, s, c in items:
        # Skala Blendera (x, y, z) to w grze (x, z, y).
        row = [x, y, z, *quaternion(q), s[0], s[2], s[1], *c]
        groups.setdefault(model, []).extend(round(float(v), 4 if n < 3 or 6 < n < 10 else 3) for n, v in enumerate(row))
    (OUT / "placement.json").write_text(json.dumps(groups, separators=(",", ":")))
    np.savez(WORK / "placement.npz", **{f"half_{i}": h for i, h in enumerate(half_size)}, names=[i[0] for i in items],
             rows=[[i[1], i[2], i[3], *i[4], *i[5]] for i in items])
    tris = 0
    for model, rows in groups.items():
        mesh = bpy.data.objects[model].data
        mesh.calc_loop_triangles()
        tris += len(mesh.loop_triangles) * len(rows) // 13
    print("PLACED", len(items), stats, "trawa", planted, "trójkąty", tris, flush=True)


# ---------------------------------------------------------------- cienie na terenie

def build_shadow():
    data = np.load(WORK / "placement.npz")
    scene = bpy.context.scene
    n = 420
    xs, zs = np.linspace(SX[0] - 1, SX[1] + 1, n), np.linspace(SZ[0] - 1, SZ[1] + 0.6, n)
    gx, gz = np.meshgrid(xs, zs)
    verts = np.stack([gx, -gz, layout.height(gx, gz)], -1).reshape(-1, 3)
    i = np.arange((n - 1) * n).reshape(n - 1, n)[:, :-1].ravel()
    mesh = bpy.data.meshes.new("bed")
    mesh.from_pydata(verts, [], np.stack([i, i + n, i + n + 1, i + 1], 1))
    mesh.polygons.foreach_set("use_smooth", np.ones(len(mesh.polygons), bool))
    white = bpy.data.materials.new("white")
    white.use_nodes = True
    white.node_tree.nodes["Principled BSDF"].inputs["Base Color"].default_value = (0.5, 0.5, 0.5, 1)
    white.node_tree.nodes["Principled BSDF"].inputs["Roughness"].default_value = 1
    white.node_tree.nodes["Principled BSDF"].inputs["Specular IOR Level"].default_value = 0
    mesh.materials.append(white)
    link("bed", mesh)
    props = []
    for o in list(scene.objects):
        if o.name != "bed":
            o.hide_render = True
    for name, row in zip(data["names"], data["rows"]):
        if str(name).startswith(("leaf", "fern", "weed")):
            continue  # płaskie karty z wyciętym kształtem
        if not (SX[0] - 1 < row[0] < SX[1] + 1 and SZ[0] - 1 < row[2]):
            continue
        o = link("s", bpy.data.objects[str(name)].data)
        o.matrix_world = (Matrix.Translation((row[0], -row[2], row[1])) @ Quaternion(row[3:7]).to_matrix().to_4x4()
                          @ Matrix.Diagonal((*row[7:10], 1)))
        o.visible_camera = False
        props.append(o)

    world = bpy.data.worlds.new("sky")
    scene.world = world
    world.use_nodes = True
    world.node_tree.nodes["Background"].inputs["Strength"].default_value = 1
    world.node_tree.nodes["Background"].inputs["Color"].default_value = (1, 1, 1, 1)
    # Samo światło nieba: cienie od słońca liczy gra (src/scene/sunlight.ts).
    camera = bpy.data.objects.new("top", bpy.data.cameras.new("top"))
    scene.collection.objects.link(camera)
    scene.camera = camera
    camera.data.type, camera.data.ortho_scale = "ORTHO", SX[1] - SX[0]
    camera.location = (sum(SX) / 2, -sum(SZ) / 2, 8)
    scene.render.engine = "CYCLES"
    scene.cycles.max_bounces = 2
    scene.cycles.use_denoising = True
    scene.view_settings.view_transform = "Raw"
    scene.render.image_settings.file_format = "OPEN_EXR"

    def render(width, samples, name):
        scene.cycles.samples = samples
        scene.render.resolution_x = width
        scene.render.resolution_y = round(width * (SZ[1] - SZ[0]) / (SX[1] - SX[0]))
        scene.render.filepath = str(WORK / name)
        bpy.ops.render.render(write_still=True)
        im = bpy.data.images.load(str(WORK / name))
        w, h = im.size
        value = np.array(im.pixels[:]).reshape(h, w, 4)[..., 1]
        (WORK / name).unlink()
        return value

    width = 1920 if FINAL else 1280
    shaded = render(width, 32 if FINAL else 12, "shaded.exr")
    for o in props:
        o.hide_render = True
    clear = render(width // 8, 48, "clear.exr")
    h, w = shaded.shape
    yy = np.linspace(0, clear.shape[0] - 1, h)
    xx = np.linspace(0, clear.shape[1] - 1, w)
    y0, x0 = np.minimum(yy.astype(int), clear.shape[0] - 2), np.minimum(xx.astype(int), clear.shape[1] - 2)
    fy, fx = (yy - y0)[:, None], (xx - x0)[None]
    clear = ((clear[y0][:, x0] * (1 - fx) + clear[y0][:, x0 + 1] * fx) * (1 - fy)
             + (clear[y0 + 1][:, x0] * (1 - fx) + clear[y0 + 1][:, x0 + 1] * fx) * fy)
    ratio = np.clip(shaded / np.maximum(clear, 1e-3), 0, 1)
    out = bpy.data.images.new("shadow", w, h)
    out.file_format = "JPEG"
    out.colorspace_settings.name = "Non-Color"
    out.pixels.foreach_set(np.dstack([ratio] * 3 + [np.ones_like(ratio)]).ravel().astype(np.float32))
    out.filepath_raw = str(OUT / "shadow.jpg")
    out.save(quality=88)
    print("SHADOW", w, h, "średnio", round(float(ratio.mean()), 2), flush=True)


if "models" in ARGS or "tufts" in ARGS:
    build_models()
else:
    bpy.ops.wm.open_mainfile(filepath=str(WORK / "props.blend"))
if "place" in ARGS:
    build_placement()
if "shadow" in ARGS:
    build_shadow()
