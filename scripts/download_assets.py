"""Pobiera zatwierdzone assety z ASSETS.md do art/source/ (poza gitem).

Model kaczki ze Sketchfab wymaga logowania, więc nie jest tu obsługiwany.
Uruchomienie: python -I scripts/download_assets.py
"""
import hashlib
import json
import pathlib
import urllib.parse
import urllib.request

OUT = pathlib.Path(__file__).resolve().parent.parent / "art" / "source"
UA = {"User-Agent": "karmienie-kaczek-assets/1.0"}

MODELS = ["island_tree_02", "grass_medium_01", "grass_medium_02", "shrub_04", "fern_02",
          "weed_plant_02", "rock_moss_set_01", "dead_tree_trunk"]
TEXTURES = ["brown_mud_leaves_01", "leafy_grass", "ganges_river_pebbles", "mossy_rock"]
HDRI = "epping_forest_01"
WIKIMEDIA = ["Anas platyrhynchos - Mallard XC62258.mp3", "Anas platyrhynchos - Mallard XC112828.mp3",
             "Ducks landing in water.ogg", "Gentle breeze and birds singing.ogg"]
OTHER = {
    "audio/water-splash-slime-sfx.zip": "https://opengameart.org/sites/default/files/water-splash-slime-sfx.zip",
    "tools/KTX-Software-4.4.2-Windows-x64.exe":
        "https://github.com/KhronosGroup/KTX-Software/releases/download/v4.4.2/KTX-Software-4.4.2-Windows-x64.exe",
}


def open_url(url):
    return urllib.request.urlopen(urllib.request.Request(url, headers=UA), timeout=300)


def api(url):
    with open_url(url) as r:
        return json.load(r)


def fetch(url, rel, md5=None):
    path = (OUT / rel).resolve()
    if not path.is_relative_to(OUT):
        raise SystemExit(f"ścieżka poza art/source: {rel}")
    if path.exists():
        return
    path.parent.mkdir(parents=True, exist_ok=True)
    with open_url(url) as r:
        data = r.read()
    if md5 and hashlib.md5(data).hexdigest() != md5:
        raise SystemExit(f"zła suma kontrolna: {rel}")
    path.write_bytes(data)
    print(f"{len(data) / 1e6:8.2f} MB  {rel}", flush=True)


def files(asset):
    return api(f"https://api.polyhaven.com/files/{asset}")


def main():
    f = files(HDRI)["hdri"]["4k"]["hdr"]
    fetch(f["url"], f"hdri/{HDRI}_4k.hdr", f["md5"])
    for name in MODELS:
        g = files(name)["gltf"]["1k"]["gltf"]
        fetch(g["url"], f"models/{name}/{name}.gltf", g["md5"])
        for rel, inc in g.get("include", {}).items():
            fetch(inc["url"], f"models/{name}/{rel}", inc["md5"])
    # Maski przezroczystości liści nie są częścią paczki glTF.
    for name in MODELS:
        maps = files(name)
        if "Alpha" in maps:
            a = maps["Alpha"]["1k"]["png"]
            fetch(a["url"], f"models/{name}/textures/{name}_alpha_1k.png", a["md5"])
    for name in TEXTURES:
        maps = files(name)
        for key in ("Diffuse", "nor_gl", "arm"):
            if key in maps:
                t = maps[key]["2k"]["jpg"]
                fetch(t["url"], f"textures/{name}/{key}.jpg", t["md5"])
    for title in WIKIMEDIA:
        q = urllib.parse.urlencode({"action": "query", "format": "json", "prop": "imageinfo",
                                    "iiprop": "url", "titles": f"File:{title}"})
        page = next(iter(api(f"https://commons.wikimedia.org/w/api.php?{q}")["query"]["pages"].values()))
        fetch(page["imageinfo"][0]["url"], f"audio/{title.replace(' ', '_')}")
    for rel, url in OTHER.items():
        fetch(url, rel)
    print("gotowe")


if __name__ == "__main__":
    main()
