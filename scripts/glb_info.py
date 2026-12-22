"""Metadane i zawartość plików GLB (bez wykonywania czegokolwiek z pliku).  python -I scripts/glb_info.py plik..."""
import json
import struct
import sys

sys.stdout.reconfigure(encoding="utf-8")
for path in sys.argv[1:]:
    with open(path, "rb") as f:
        magic, _, _ = struct.unpack("<4sII", f.read(12))
        assert magic == b"glTF", path
        length, _ = struct.unpack("<I4s", f.read(8))
        g = json.loads(f.read(length))
    tris = sum(g["accessors"][p.get("indices", p["attributes"]["POSITION"])]["count"] // 3
               for m in g.get("meshes", []) for p in m["primitives"])
    print(path)
    print("  asset:", json.dumps(g["asset"].get("extras", g["asset"]), ensure_ascii=False)[:500])
    print("  trójkąty:", tris, "| animacje:", [a.get("name") for a in g.get("animations", [])],
          "| skiny:", len(g.get("skins", [])), "| obrazy:", [i.get("mimeType") for i in g.get("images", [])])
