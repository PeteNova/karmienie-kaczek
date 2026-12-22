"""Zmniejsza oryginały z art/source do plików wczytywanych przez grę.
blender --background --factory-startup --python art/blender/make_runtime_textures.py
"""
import pathlib
import bpy

ROOT = pathlib.Path(__file__).resolve().parents[2]
SRC, OUT = ROOT / "art" / "source", ROOT / "public" / "assets"


def resize(src, dst, size, fmt, quality=85):
    img = bpy.data.images.load(str(src))
    img.scale(*size)
    img.file_format = fmt
    img.filepath_raw = str(OUT / dst)
    img.save(quality=quality)
    bpy.data.images.remove(img)


OUT.mkdir(parents=True, exist_ok=True)
resize(SRC / "hdri" / "epping_forest_01_4k.hdr", "env_2k.hdr", (2048, 1024), "HDR")
resize(SRC / "textures" / "brown_mud_leaves_01" / "Diffuse.jpg", "ground_mud.jpg", (1024, 1024), "JPEG")
resize(SRC / "textures" / "leafy_grass" / "Diffuse.jpg", "ground_grass.jpg", (1024, 1024), "JPEG")
resize(SRC / "textures" / "ganges_river_pebbles" / "Diffuse.jpg", "ground_pebbles.jpg", (1024, 1024), "JPEG")
