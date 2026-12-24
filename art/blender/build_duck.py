"""Dodaje kaczkom szkielet i animacje; eksportuje public/assets/duck_{male,female}.glb.

blender --background --factory-startup --python art/blender/build_duck.py [-- --preview folder]

Modele źródłowe stoją przodem w -Y (w glTF: +Z). Punkty stawów są w jednostkach
modelu źródłowego, względem środka jego prostopadłościanu (y: przód ujemny, z: góra).
"""
import math
import pathlib
import sys

import bpy
from mathutils import Vector

ROOT = pathlib.Path(__file__).resolve().parents[2]
SRC, OUT = ROOT / "art" / "source", ROOT / "public" / "assets"
FPS = 30

DUCKS = {
    "male": dict(
        file="duck/realistic_mallard_duck_-_game_ready_asset.glb", length=0.62,
        neck=(-0.20, 0.06), mid=(-0.25, 0.15), head=(-0.27, 0.23), tail=0.27, water=-0.11),
    "female": dict(
        file="duck_mariana/mariana_mallard.glb", length=0.57,
        neck=(-0.19, 0.04), mid=(-0.22, 0.18), head=(-0.22, 0.29), tail=0.27, water=-0.17,
        level=15),
}
TRIANGLES = 12000


def smooth(a, b, v):
    t = min(1.0, max(0.0, (v - a) / (b - a)))
    return t * t * (3 - 2 * t)


def level_body(duck, spec):
    """Model stoi z opuszczonym ogonem: obraca tułów do poziomu, a głowa zostaje prosto."""
    angle = math.radians(spec.get("level", 0))
    if not angle:
        return

    def turn(y, z, a):
        return y * math.cos(a) - z * math.sin(a), y * math.sin(a) + z * math.cos(a)

    joints = {k: turn(*spec[k], angle) for k in ("neck", "mid", "head")}
    base = spec["neck"][1]
    top = spec["head"][1]
    for v in duck.data.vertices:
        # Udział głowy: rośnie od podstawy szyi do głowy, tylko z przodu modelu.
        upper = smooth(base, top - 0.03, v.co.z) * (1 - smooth(-0.12, -0.02, v.co.y))
        y, z = turn(v.co.y, v.co.z, angle)
        py, pz = joints["mid"]
        dy, dz = turn(y - py, z - pz, -angle * upper)
        v.co.y, v.co.z = py + dy, pz + dz
    head_y, head_z = turn(joints["head"][0] - joints["mid"][0], joints["head"][1] - joints["mid"][1], -angle)
    joints["head"] = (joints["mid"][0] + head_y, joints["mid"][1] + head_z)
    spec.update(joints)


def load(spec):
    bpy.ops.wm.read_factory_settings(use_empty=True)
    bpy.context.scene.render.fps = FPS
    bpy.ops.import_scene.gltf(filepath=str(SRC / spec["file"]))
    meshes = [o for o in bpy.context.scene.objects if o.type == "MESH"]
    bpy.ops.object.select_all(action="DESELECT")
    for o in meshes:
        o.select_set(True)
    bpy.context.view_layer.objects.active = meshes[0]
    bpy.ops.object.parent_clear(type="CLEAR_KEEP_TRANSFORM")
    if len(meshes) > 1:
        bpy.ops.object.join()
    duck = bpy.context.view_layer.objects.active
    bpy.ops.object.transform_apply(location=True, rotation=True, scale=True)
    for o in list(bpy.context.scene.objects):
        if o != duck:
            bpy.data.objects.remove(o)
    pts = [v.co for v in duck.data.vertices]
    centre = Vector([(min(p[i] for p in pts) + max(p[i] for p in pts)) / 2 for i in range(3)])
    duck.data.transform(__import__("mathutils").Matrix.Translation(-centre))
    duck.name = "duck"
    level_body(duck, spec)

    bpy.ops.object.mode_set(mode="EDIT")
    bpy.ops.mesh.select_all(action="SELECT")
    bpy.ops.mesh.remove_doubles(threshold=1e-5)
    bpy.ops.object.mode_set(mode="OBJECT")
    duck.data.calc_loop_triangles()
    tris = len(duck.data.loop_triangles)
    if tris > TRIANGLES * 1.1:
        mod = duck.modifiers.new("d", "DECIMATE")
        mod.ratio = TRIANGLES / tris
        bpy.ops.object.modifier_apply(modifier=mod.name)
    for p in duck.data.polygons:
        p.use_smooth = True

    # Tylko kolor podstawowy: mapy normalnych po redukcji siatki nie są warte rozmiaru.
    for material in duck.data.materials:
        tree = material.node_tree
        bsdf = next(n for n in tree.nodes if n.type == "BSDF_PRINCIPLED")
        for name in ("Normal", "Roughness", "Metallic", "Alpha"):
            for link in list(bsdf.inputs[name].links):
                tree.links.remove(link)
        bsdf.inputs["Roughness"].default_value = 0.62
        bsdf.inputs["Metallic"].default_value = 0
        bsdf.inputs["Alpha"].default_value = 1
        for link in bsdf.inputs["Base Color"].links:
            node = link.from_node
            if node.type == "TEX_IMAGE" and max(node.image.size) > 1024:
                node.image.scale(1024, 1024)
    return duck


def rig(duck, spec):
    neck, mid, head = (Vector((0, *spec[k])) for k in ("neck", "mid", "head"))
    armature = bpy.data.armatures.new("rig")
    obj = bpy.data.objects.new("rig", armature)
    bpy.context.collection.objects.link(obj)
    bpy.context.view_layer.objects.active = obj
    bpy.ops.object.mode_set(mode="EDIT")
    water = spec["water"]
    bones = [("root", Vector((0, 0, water)), None), ("body", Vector((0, 0.02, water)), "root"),
             ("neck1", neck, "body"), ("neck2", mid, "neck1"), ("head", head, "neck2"),
             ("tail", Vector((0, spec["tail"], 0.0)), "body")]
    # Nogi: wszystko wyraźnie pod brzuchem (wysokości w metrach gry pod linią wody). Kości rusza gra.
    ys = [v.co.y for v in duck.data.vertices]
    unit = (max(ys) - min(ys)) / spec["length"]
    hip, knee = water - 0.04 * unit, water - 0.085 * unit
    bones += [("legL", Vector((0.04 * unit, 0, hip)), "body"), ("legR", Vector((-0.04 * unit, 0, hip)), "body")]
    # Stopa: dolne 3,5 cm; kostka tam, gdzie noga w nią przechodzi.
    ankle = min(v.co.z for v in duck.data.vertices) + 0.035 * unit
    for side, name in ((1, "footL"), (-1, "footR")):
        ring = [v.co for v in duck.data.vertices if v.co.x * side > 0 and abs(v.co.z - ankle) < 0.012 * unit]
        at = sum(ring, Vector()) / len(ring)
        bones.append((name, Vector((at.x, at.y, ankle)), "leg" + name[-1]))
    for name, at, parent in bones:
        bone = armature.edit_bones.new(name)
        # Wszystkie kości pionowo: X = pochylenie, Y = skręt, Z = przechył.
        bone.head, bone.tail, bone.roll = at, at + Vector((0, 0, 0.08)), 0
        if parent:
            bone.parent = armature.edit_bones[parent]
    bpy.ops.object.mode_set(mode="OBJECT")

    groups = {n: duck.vertex_groups.new(name=n) for n, _, _ in bones[1:]}
    axis1, axis2 = mid - neck, head - mid
    for v in duck.data.vertices:
        p = Vector((0, v.co.y, v.co.z))
        front = 1 - smooth(neck.y + 0.06, neck.y + 0.2, p.y)
        s1 = (p - neck).dot(axis1) / axis1.length_squared
        s2 = (p - mid).dot(axis2) / axis2.length_squared
        in_neck = smooth(-0.5, 0.45, s1) * front
        upper = smooth(-0.35, 0.35, s2)
        in_head = smooth(0.65, 1.2, s2)
        # Cały dziób należy do głowy, także jego dolna część.
        bill = smooth(0.0, 0.06, head.y - p.y) * smooth(mid.z - 0.03, mid.z + 0.02, p.z)
        in_neck, upper, in_head = max(in_neck, bill), max(upper, bill), max(in_head, bill)
        tail = smooth(spec["tail"] - 0.05, spec["tail"] + 0.1, v.co.y)
        weights = {
            "neck1": in_neck * (1 - upper), "neck2": in_neck * upper * (1 - in_head),
            "head": in_neck * upper * in_head, "tail": tail * (1 - in_neck),
        }
        leg = smooth(hip, knee, v.co.z)
        weights = {name: w * (1 - leg) for name, w in weights.items()}
        foot = smooth(ankle + 0.008 * unit, ankle - 0.008 * unit, v.co.z)
        side = "L" if v.co.x > 0 else "R"
        weights["leg" + side] = leg * (1 - foot)
        weights["foot" + side] = leg * foot
        weights["body"] = max(0.0, 1 - sum(weights.values()))
        for name, w in weights.items():
            if w > 0.001:
                groups[name].add([v.index], w, "REPLACE")
    modifier = duck.modifiers.new("rig", "ARMATURE")
    modifier.object = obj
    duck.parent = obj
    return obj


# Klucze: {czas w s: {kość: (pochylenie, skręt, przechył) w stopniach, "lift": wysokość}}.
# Dodatnie pochylenie opuszcza przód.
def cycle(length, sample, steps=24):
    return {length * i / steps: sample(i / steps * math.tau) for i in range(steps + 1)}


ANIMATIONS = {
    "swim": cycle(2.0, lambda a: {
        "lift": 0.006 * math.sin(2 * a), "body": (1.5 * math.sin(2 * a), 0, 2 * math.sin(a)),
        "neck1": (3 * math.sin(2 * a + 0.8), 4 * math.sin(a), 0), "head": (-3 * math.sin(2 * a + 0.8), 5 * math.sin(a + 1), 0),
        "tail": (0, 5 * math.sin(2 * a), 0)}),
    "eat": {
        0.0: {}, 0.12: {"neck1": (-8, 0, 0)},
        0.28: {"body": (34, 0, 0), "neck1": (46, 0, 0), "neck2": (22, 0, 0), "head": (-12, 0, 0), "tail": (-12, 0, 0)},
        0.36: {"body": (35, 0, 0), "neck1": (44, 0, 0), "neck2": (20, 0, 0), "head": (-2, 8, 0), "tail": (-12, 14, 0)},
        0.6: {},
    },
    "dive": {
        0.0: {}, 0.25: {"neck1": (35, 0, 0), "neck2": (30, 0, 0), "body": (10, 0, 0)},
        0.6: {"body": (95, 0, 0), "neck1": (25, 0, 0), "neck2": (15, 0, 0), "lift": -0.02},
        0.85: {"body": (100, 0, 4), "neck1": (22, 0, 0), "neck2": (15, 0, 0), "tail": (0, 20, 0), "lift": -0.02},
        1.1: {"body": (96, 0, -4), "neck1": (26, 0, 0), "neck2": (15, 0, 0), "tail": (0, -20, 0), "lift": -0.03},
        1.35: {"body": (100, 0, 3), "neck1": (22, 0, 0), "neck2": (15, 0, 0), "tail": (0, 20, 0), "lift": -0.02},
        1.75: {"body": (-6, 0, 0), "neck1": (-10, 0, 0), "lift": 0.02}, 2.0: {},
    },
    "preen": {
        0.0: {}, 0.45: {"neck1": (5, 70, 0), "neck2": (20, 60, 0), "head": (30, 30, 0), "body": (0, 0, -5)},
        0.7: {"neck1": (5, 72, 0), "neck2": (30, 62, 0), "head": (48, 30, 0), "body": (0, 0, -5)},
        0.95: {"neck1": (5, 68, 0), "neck2": (18, 58, 0), "head": (26, 34, 0), "body": (0, 0, -5)},
        1.2: {"neck1": (5, 74, 0), "neck2": (30, 62, 0), "head": (50, 28, 0), "body": (0, 0, -5)},
        1.5: {"neck1": (5, 70, 0), "neck2": (22, 60, 0), "head": (32, 32, 0), "body": (0, 0, -5), "tail": (0, 15, 0)},
        2.1: {},
    },
    "shake": {
        **{0.08 * i: {"body": (-4, 0, 11 * (-1) ** i), "neck1": (-10, 0, -6 * (-1) ** i), "head": (0, 9 * (-1) ** i, 0),
                      "tail": (-10, 28 * (-1) ** i, 0), "lift": 0.022 if i % 2 else 0.008} for i in range(1, 10)},
        0.0: {}, 0.9: {},
    },
    "quack": {
        0.0: {}, 0.1: {"neck1": (-9, 0, 0), "neck2": (-6, 0, 0), "head": (-18, 0, 0)},
        0.2: {"neck1": (-4, 0, 0), "head": (4, 0, 0)},
        0.32: {"neck1": (-10, 0, 0), "neck2": (-6, 0, 0), "head": (-20, 0, 0), "tail": (0, 14, 0)},
        0.6: {},
    },
}


def animate(rig_obj):
    bpy.context.view_layer.objects.active = rig_obj
    data = rig_obj.animation_data_create()
    bones = [b for b in rig_obj.pose.bones]
    for name, keys in ANIMATIONS.items():
        action = bpy.data.actions.new(name)
        data.action = action
        for time, pose in sorted(keys.items()):
            frame = 1 + round(time * FPS)
            for bone in bones:
                bone.rotation_mode = "XYZ"
                bone.rotation_euler = [math.radians(d) for d in pose.get(bone.name, (0, 0, 0))]
                bone.keyframe_insert("rotation_euler", frame=frame)
                if bone.name == "root":
                    bone.location = (0, pose.get("lift", 0), 0)
                    bone.keyframe_insert("location", frame=frame)
        track = data.nla_tracks.new()
        track.name = name
        track.strips.new(name, 1, action)
        track.mute = True
        data.action = None
    for bone in bones:
        bone.rotation_euler = (0, 0, 0)
        bone.location = (0, 0, 0)


def preview(rig_obj, folder, kind):
    scene = bpy.context.scene
    scene.render.engine = "BLENDER_WORKBENCH"
    scene.display.shading.color_type = "TEXTURE"
    scene.render.resolution_x, scene.render.resolution_y = 400, 300
    cam = bpy.data.objects.new("c", bpy.data.cameras.new("c"))
    scene.collection.objects.link(cam)
    scene.camera = cam
    cam.data.type = "ORTHO"
    cam.data.ortho_scale = 1.6
    cam.location, cam.rotation_euler = (4, 0, 0), (math.pi / 2, 0, math.pi / 2)
    data = rig_obj.animation_data
    for name, time in [("swim", 0), ("eat", 0.3), ("dive", 0.9), ("preen", 0.7), ("shake", 0.16), ("quack", 0.32)]:
        for track in data.nla_tracks:
            track.mute = track.name != name
        scene.frame_set(1 + round(time * FPS))
        scene.render.filepath = str(pathlib.Path(folder) / f"{kind}_{name}.png")
        bpy.ops.render.render(write_still=True)
    for track in data.nla_tracks:
        track.mute = True
    scene.frame_set(1)
    bpy.data.objects.remove(cam)


argv = sys.argv[sys.argv.index("--") + 1:] if "--" in sys.argv else []
# -- --only male buduje jeden model i nie rusza pozostałych.
only = argv[argv.index("--only") + 1] if "--only" in argv else None
for kind, spec in DUCKS.items():
    if only and kind != only:
        continue
    duck = load(spec)
    rig_obj = rig(duck, spec)
    animate(rig_obj)
    if "--preview" in argv:
        preview(rig_obj, argv[argv.index("--preview") + 1], kind)
    # Początek układu na linii wody, skala w metrach. Skaluje je węzeł szkieletu.
    pts = [v.co.y for v in duck.data.vertices]
    k = spec["length"] / (max(pts) - min(pts))
    rig_obj.scale = (k, k, k)
    rig_obj.location = (0, 0, -spec["water"] * k)
    for track in rig_obj.animation_data.nla_tracks:
        track.mute = False
    OUT.mkdir(parents=True, exist_ok=True)
    path = OUT / f"duck_{kind}.glb"
    bpy.ops.export_scene.gltf(filepath=str(path), export_format="GLB", export_animation_mode="NLA_TRACKS",
                              export_image_format="JPEG", export_image_quality=90, export_yup=True)
    duck.data.calc_loop_triangles()
    print("DUCK", kind, len(duck.data.loop_triangles), "tri", round(path.stat().st_size / 1e6, 2), "MB", flush=True)
