"""Skrzydła do public/assets/wings.glb.

blender --background --factory-startup --python-exit-code 1 --python art/blender/build_wings.py

Obrys, pióra i ich kolory pochodzą z rzutu z góry (art/images/female mallard_wings up.jpeg), spód
z rzutu z dołu („… under.jpeg.jpeg”, dopasowanego do wierzchu po punktach wspólnych), a wznios
skrzydła ze szkieletu, który Tripo dopasowało do modelu tej samej kaczki (art/source/tripo/female_wings.glb).
Siatka to gładka powierzchnia o dwóch stronach, z brzegiem wyciętym przezroczystością.
Kości: ramię, przedramię i dłoń. Cała szerokość płata idzie za tą samą kością, a przy stawach
przechodzi łagodnie w następną, więc powierzchnia nie rozpada się na pióra. Koniec każdej kości trafia
do pliku jako „tip”. Punkty niżej są w pikselach zdjęcia, z lewego skrzydła kaczki.
"""
import pathlib

import bpy
import numpy as np
from mathutils import Vector

ROOT = pathlib.Path(__file__).resolve().parents[2]
PHOTO = ROOT / "art" / "images" / "female mallard_wings up.jpeg"
UNDER = ROOT / "art" / "images" / "female mallard_wings under.jpeg.jpeg"
RIG = ROOT / "art" / "source" / "tripo" / "female_wings.glb"
OUT = ROOT / "public" / "assets" / "wings.glb"

CROP = (96, 624, 1088, 1232)  # x0, y0, x1, y1
CELL = 18  # piksele zdjęcia na oczko siatki

# Obrys skrzydła: punkty odczytane z dwukrotnie powiększonego wycinka od (80, 580).
OUTLINE = [(80 + x / 2, 580 + y / 2) for x, y in (
    # krawędź natarcia, od nasady do czubka
    (1975, 272), (1900, 268), (1800, 258), (1700, 245), (1640, 232), (1550, 205), (1450, 178), (1350, 152), (1240, 138),
    (1150, 125), (1090, 122), (1000, 135), (950, 150), (880, 145), (840, 152), (760, 160), (690, 168), (600, 176),
    (500, 188), (400, 205), (300, 222), (200, 235), (120, 252), (85, 266), (72, 278),
    # lotki 1. rzędu
    (78, 290), (100, 301), (140, 311), (180, 312), (240, 305), (292, 298), (240, 318), (150, 345), (90, 365), (61, 388),
    (65, 401), (100, 413), (150, 419), (200, 415), (270, 399), (200, 435), (140, 465), (105, 495), (102, 510), (130, 523),
    (180, 527), (230, 520), (277, 511), (240, 540), (200, 575), (193, 592), (215, 605), (260, 611), (320, 608), (367, 597),
    (330, 620), (305, 655), (303, 673), (330, 689), (380, 696), (440, 692), (472, 677), (445, 700), (431, 741), (450, 754),
    (500, 762), (540, 764), (586, 757), (579, 790), (580, 809), (600, 817), (660, 821), (731, 814), (727, 835), (735, 856),
    (770, 863), (830, 863), (871, 851), (867, 875), (880, 889), (940, 889), (1000, 876), (1010, 866),
    # białe końce lotek 2. rzędu
    (1030, 892), (1066, 914), (1098, 909), (1110, 916), (1146, 956), (1180, 949), (1191, 956), (1231, 996), (1262, 986),
    (1271, 991), (1311, 1028), (1345, 1016), (1356, 1023), (1396, 1059), (1430, 1046), (1441, 1053), (1479, 1091),
    (1510, 1076), (1521, 1083), (1563, 1119), (1598, 1101), (1609, 1109), (1676, 1148), (1714, 1126),
    # lotki wewnętrzne i nasada
    (1730, 1131), (1805, 1206), (1840, 1190), (1860, 1201), (1921, 1269), (1962, 1180), (1985, 1100), (1970, 900),
    (1900, 760), (1895, 450),
)]

# Obrys na zdjęciu spodu i pary punktów (wierzch, spód), które na obu zdjęciach są tym samym piórem.
UNDER_OUTLINE = [(80 + x / 2, 580 + y / 2) for x, y in (
    (1975, 262), (1900, 262), (1800, 255), (1700, 240), (1640, 228), (1550, 200), (1450, 172), (1350, 160), (1240, 145),
    (1150, 132), (1100, 130), (1040, 135), (975, 152), (900, 153), (840, 158), (760, 163), (690, 170), (600, 175),
    (500, 185), (400, 200), (300, 218), (200, 232), (120, 248), (80, 260), (68, 270),
    (75, 285), (100, 298), (150, 307), (220, 307), (300, 292), (240, 315), (150, 340), (80, 368), (55, 385), (65, 398),
    (100, 410), (170, 415), (230, 412), (285, 398), (200, 435), (130, 475), (100, 500), (105, 512), (140, 520),
    (200, 522), (280, 512), (240, 540), (200, 575), (192, 595), (215, 608), (280, 613), (370, 603), (335, 620),
    (310, 655), (305, 673), (330, 690), (390, 696), (450, 693), (475, 682), (445, 710), (436, 748), (460, 757),
    (520, 766), (575, 765), (600, 750), (585, 790), (580, 815), (610, 823), (680, 828), (735, 822), (732, 840),
    (738, 862), (780, 868), (840, 868), (880, 855), (880, 875), (885, 892), (930, 895), (990, 885), (1040, 872),
    (1066, 912), (1100, 915), (1120, 920), (1152, 955), (1190, 955), (1205, 955), (1240, 992), (1270, 990), (1285, 995),
    (1325, 1027), (1355, 1020), (1370, 1028), (1410, 1055), (1440, 1048), (1455, 1055), (1497, 1085), (1525, 1078),
    (1540, 1085), (1587, 1115), (1610, 1105), (1620, 1112), (1690, 1145), (1722, 1128), (1740, 1135), (1808, 1205),
    (1830, 1190), (1845, 1195), (1918, 1265), (1945, 1240), (1968, 1180), (1975, 1100), (1965, 900), (1895, 760),
    (1890, 450),
)]
MATCH = [
    ((72, 278), (68, 270)), ((61, 388), (55, 385)), ((102, 510), (100, 500)), ((193, 592), (192, 595)),
    ((303, 673), (305, 673)), ((431, 741), (436, 748)), ((580, 809), (580, 815)), ((735, 856), (738, 862)),
    ((880, 889), (885, 892)), ((1066, 914), (1066, 912)), ((1146, 956), (1152, 955)), ((1231, 996), (1240, 992)),
    ((1311, 1028), (1325, 1027)), ((1396, 1059), (1410, 1055)), ((1479, 1091), (1497, 1085)), ((1563, 1119), (1587, 1115)),
    ((1676, 1148), (1690, 1145)), ((1805, 1206), (1808, 1205)), ((1921, 1269), (1918, 1265)), ((1975, 272), (1975, 262)),
    ((1900, 268), (1900, 262)), ((1640, 232), (1640, 228)), ((1450, 178), (1450, 172)), ((1240, 138), (1240, 145)),
    ((1090, 122), (1100, 130)), ((880, 145), (900, 153)), ((600, 176), (600, 175)), ((300, 222), (300, 218)),
    ((1970, 900), (1965, 900)),
]

SHOULDER, ELBOW, WRIST, HANDTIP = (1040, 765), (850, 790), (640, 668), (425, 690)
W, H = CROP[2] - CROP[0], CROP[3] - CROP[1]


def smooth(a, b, x):
    t = np.clip((x - a) / (b - a), 0.0, 1.0)
    return t * t * (3 - 2 * t)


def inside(xs, ys, polygon):
    """Reguła parzystości dla całych tablic punktów."""
    hit = np.zeros(xs.shape, bool)
    for (ax, ay), (bx, by) in zip(polygon, polygon[1:] + polygon[:1]):
        if ay == by:
            continue
        crosses = (ay > ys) != (by > ys)
        hit ^= crosses & (xs < ax + (ys - ay) * (bx - ax) / (by - ay))
    return hit


def bleed(rgb, mask, steps):
    """Barwa wychodzi kilka pikseli poza brzeg, żeby nie było szarej obwódki."""
    filled = mask.copy()
    for _ in range(steps):
        for shift, axis in ((1, 0), (-1, 0), (1, 1), (-1, 1)):
            near = np.roll(filled, shift, axis) & ~filled
            rgb[near] = np.roll(rgb, shift, axis)[near]
            filled |= near


def warp(source, target):
    """Cienka płytka (thin plate spline): przenosi punkty `source` na `target`, a resztę gładko między nimi."""
    n = len(source)
    kernel = lambda a, b: (lambda r2: r2 * np.log(r2 + 1e-9))(((a[:, None] - b[None]) ** 2).sum(2))
    P = np.hstack([np.ones((n, 1)), source])
    system = np.block([[kernel(source, source) + np.eye(n) * 40, P], [P.T, np.zeros((3, 3))]])
    solved = np.linalg.solve(system, np.vstack([target, np.zeros((3, 2))]))
    return lambda p: kernel(p, source) @ solved[:n] + np.hstack([np.ones((len(p), 1)), p]) @ solved[n:]


def spread(mask, by):
    for _ in range(by):
        mask = mask | np.roll(mask, 1, 0) | np.roll(mask, -1, 0) | np.roll(mask, 1, 1) | np.roll(mask, -1, 1)
    return mask


bpy.ops.wm.read_factory_settings(use_empty=True)

# --- Wznios ze szkieletu Tripo: wysokość stawów nad barkiem wzdłuż rozpiętości. ---
bpy.ops.import_scene.gltf(filepath=str(RIG))
rig = next(o for o in bpy.context.scene.objects if o.type == "ARMATURE")
bones_in = rig.data.bones
chain = [rig.matrix_world @ bones_in[n].head_local for n in ("bone_9", "bone_10", "bone_11")]
chain.append(rig.matrix_world @ bones_in["bone_11"].tail_local)
SPAN = [p.y for p in chain]  # w tamtym modelu lewe skrzydło idzie w +y
RISE = [p.z - chain[0].z for p in chain]
for o in list(bpy.context.scene.objects):
    bpy.data.objects.remove(o)

K = (SPAN[-1] - SPAN[0] + 0.04) / (SHOULDER[0] - 112)  # jednostki modelu na piksel

# --- Tekstura: wierzch u góry, spód pod nim, brzeg w przezroczystości. ---
def pixels_of(path):
    """Zdjęcie jako tablica wierszy od góry."""
    photo = bpy.data.images.load(str(path))
    pw, ph = photo.size
    pixels = np.empty(pw * ph * 4, np.float32)
    photo.pixels.foreach_get(pixels)
    return pixels.reshape(ph, pw, 4)[::-1, :, :3].copy()


gx, gy = np.meshgrid(np.arange(W) + CROP[0] + 0.5, np.arange(H) + CROP[1] + 0.5)
rgb = pixels_of(PHOTO)[CROP[1]:CROP[3], CROP[0]:CROP[2]].copy()
mask = inside(gx, gy, OUTLINE)
alpha = mask.astype(np.float32)
alpha = (alpha * 4 + np.roll(alpha, 1, 0) + np.roll(alpha, -1, 0) + np.roll(alpha, 1, 1) + np.roll(alpha, -1, 1)) / 8
bleed(rgb, mask, 10)

# Spód: piksele drugiego zdjęcia przeniesione na układ wierzchu.
below = pixels_of(UNDER)[CROP[1]:CROP[3], CROP[0]:CROP[2]].copy()
bleed(below, inside(gx, gy, UNDER_OUTLINE), 16)
photo_at = lambda x, y: np.array([80 + x / 2, 580 + y / 2])
move = warp(np.array([photo_at(*a) for a, _ in MATCH]), np.array([photo_at(*b) for _, b in MATCH]))
points = np.stack([gx.ravel(), gy.ravel()], 1)
at = np.concatenate([move(points[n:n + 40000]) for n in range(0, len(points), 40000)])
x = np.clip(at[:, 0] - CROP[0] - 0.5, 0, W - 1.001)
y = np.clip(at[:, 1] - CROP[1] - 0.5, 0, H - 1.001)
x0, y0 = x.astype(int), y.astype(int)
fx, fy = (x - x0)[:, None], (y - y0)[:, None]
under = ((below[y0, x0] * (1 - fx) + below[y0, x0 + 1] * fx) * (1 - fy)
         + (below[y0 + 1, x0] * (1 - fx) + below[y0 + 1, x0 + 1] * fx) * fy).reshape(H, W, 3)

# Linia kości przy krawędzi natarcia.
lead_x = np.array([72, 300, 425, 640, 850, 1040, 1088], np.float32)
lead_y = np.array([718, 670, 655, 650, 705, 715, 715], np.float32)

atlas = np.zeros((H * 2, W, 4), np.float32)
atlas[:H, :, :3], atlas[H:, :, :3] = rgb, under
atlas[:H, :, 3] = atlas[H:, :, 3] = alpha
image = bpy.data.images.new("wing", W, H * 2, alpha=True)
image.pixels.foreach_set(atlas[::-1].ravel())
image.pack()

material = bpy.data.materials.new("wing")
material.use_nodes = True
tree = material.node_tree
bsdf = next(n for n in tree.nodes if n.type == "BSDF_PRINCIPLED")
node = tree.nodes.new("ShaderNodeTexImage")
node.image = image
tree.links.new(node.outputs["Color"], bsdf.inputs["Base Color"])
tree.links.new(node.outputs["Alpha"], bsdf.inputs["Alpha"])
bsdf.inputs["Roughness"].default_value = 0.8


# --- Siatka i wagi w pikselach zdjęcia, potem przeniesienie w przestrzeń. ---

wide = spread(mask, 3)
cols, rows = W // CELL + 1, H // CELL + 1
cells = []
for j in range(rows):
    for i in range(cols):
        if wide[j * CELL:(j + 1) * CELL, i * CELL:(i + 1) * CELL].any():
            cells.append((i, j))
corners = sorted({(i + a, j + b) for i, j in cells for a in (0, 1) for b in (0, 1)})
index = {c: n for n, c in enumerate(corners)}
px = np.array([(CROP[0] + min(i * CELL, W), CROP[1] + min(j * CELL, H)) for i, j in corners], float)

span = (SHOULDER[0] - px[:, 0]) * K + SPAN[0]
forward = (SHOULDER[1] - px[:, 1]) * K
chord = np.clip((px[:, 1] - np.interp(px[:, 0], lead_x, lead_y)) / 390, 0, 1)
height = np.interp(span, SPAN, RISE) + 0.016 * np.sin(np.pi * chord)
thick = 0.0035 * (1 - chord) + 0.0008
# Nasada: od barku do łokcia płat jest gruby i obły od przodu, jak mięsień pod piórami, a nie blaszka.
root = 1 - smooth(SPAN[0] + 0.02, (SHOULDER[0] - ELBOW[0]) * K + SPAN[0] + 0.05, span)
thick += 0.026 * root * np.sqrt(np.clip(chord * 5, 0, 1)) * (1 - smooth(0.35, 0.85, chord))
# Na samej krawędzi natarcia obie strony się schodzą; inaczej z boku widać szparę i wystający brzeg.
columns = np.clip((px[:, 0] - CROP[0]).astype(int), 0, W - 1)
edge = np.where(mask.any(0), mask.argmax(0), 0)[columns] + CROP[1]
thick *= smooth(4, 60, px[:, 1] - edge)

# Wagi zależą tylko od odległości wzdłuż rozpiętości, z przejściem po 0.07 w każdą stronę stawu.
names = ["Wing_Arm", "Wing_Fore", "Wing_Hand"]
elbow, wrist = ((SHOULDER[0] - joint[0]) * K + SPAN[0] for joint in (ELBOW, WRIST))
hand = smooth(wrist - 0.1, wrist + 0.1, span)
arm = 1 - smooth(elbow - 0.07, elbow + 0.07, span)
weights = np.stack([arm, np.clip(1 - arm - hand, 0, None), hand], 1)

joint_px = {"Wing_Arm": (SHOULDER, ELBOW, None), "Wing_Fore": (ELBOW, WRIST, "Wing_Arm"), "Wing_Hand": (WRIST, HANDTIP, "Wing_Fore")}


def place(p):
    s = (SHOULDER[0] - p[0]) * K + SPAN[0]
    return s, (SHOULDER[1] - p[1]) * K, float(np.interp(s, SPAN, RISE))


armature = bpy.data.armatures.new("wings")
skeleton = bpy.data.objects.new("skeleton", armature)
bpy.context.scene.collection.objects.link(skeleton)
bpy.context.view_layer.objects.active = skeleton
bpy.ops.object.mode_set(mode="EDIT")
tips = {}
for side, out in (("L", 1), ("R", -1)):
    for name, (a, b, parent) in joint_px.items():
        bone = armature.edit_bones.new(f"{name}_{side}")
        (sa, fa, ha), (sb, fb, hb) = place(a), place(b)
        # Gra: x w lewo kaczki, -y do przodu (w glTF +z), z w górę.
        bone.head, bone.tail = Vector((sa * out, -fa, ha)), Vector((sb * out, -fb, hb))
        if parent:
            bone.parent = armature.edit_bones[f"{parent}_{side}"]
        tips[bone.name] = [sb * out, hb, fb]  # w osiach glTF
bpy.ops.object.mode_set(mode="OBJECT")
for name, tip in tips.items():
    armature.bones[name]["tip"] = tip

verts, faces, uvs, skin = [], [], [], []
for side, out in (("L", 1), ("R", -1)):
    for layer, sign in ((0, 1), (1, -1)):  # wierzch, spód
        base = len(verts)
        verts += [(span[n] * out, -forward[n], height[n] + sign * thick[n]) for n in range(len(corners))]
        skin += [(side, weights[n]) for n in range(len(corners))]
        for i, j in cells:
            quad = [index[(i, j)], index[(i, j + 1)], index[(i + 1, j + 1)], index[(i + 1, j)]]
            # Ściana ma patrzeć w górę na wierzchu i w dół na spodzie, po obu stronach.
            if sign * out < 0:
                quad.reverse()
            faces.append([base + n for n in quad])
            uvs.append([((px[n][0] - CROP[0]) / W, 1 - ((px[n][1] - CROP[1]) + layer * H) / (2 * H)) for n in quad])

mesh = bpy.data.meshes.new("wings")
mesh.from_pydata(verts, [], faces)
mesh.materials.append(material)
layer = mesh.uv_layers.new()
for polygon, uv in zip(mesh.polygons, uvs):
    for loop, value in zip(polygon.loop_indices, uv):
        layer.data[loop].uv = value
    polygon.use_smooth = True
body = bpy.data.objects.new("wings", mesh)
bpy.context.scene.collection.objects.link(body)
groups = {f"{n}_{s}": body.vertex_groups.new(name=f"{n}_{s}") for s in "LR" for n in names}
for i, (side, values) in enumerate(skin):
    for n, w in enumerate(values):
        if w > 0.001:
            groups[f"{names[n]}_{side}"].add([i], float(w), "REPLACE")
body.parent = skeleton
body.modifiers.new("skin", "ARMATURE").object = skeleton

bpy.ops.export_scene.gltf(filepath=str(OUT), export_format="GLB", export_yup=True, export_tangents=False,
                          export_image_format="WEBP", export_image_quality=88, export_animations=False,
                          export_extras=True)
# Grzbiet przy rozłożonych skrzydłach: wycinek tułowia z tego samego rzutu z góry (src/scene/folded.ts).
back = pixels_of(PHOTO)[580:1450, 1000:1500]
crop = bpy.data.images.new("back", 500, 870, alpha=True)
crop.pixels.foreach_set(np.dstack([back, np.ones(back.shape[:2], np.float32)])[::-1].astype(np.float32).ravel())
crop.filepath_raw, crop.file_format = str(OUT.with_name("back.webp")), "WEBP"
crop.save()

mesh.calc_loop_triangles()
print("WINGS", len(mesh.loop_triangles), "tri", len(tips), "bones", round(OUT.stat().st_size / 1e6, 2), "MB", flush=True)
