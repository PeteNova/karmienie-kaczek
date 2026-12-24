"""Atlas liści na wodzie: osiem wyciętych ze zdjęcia (leaves.webp) i osiem narysowanych gatunków.

python scripts/draw_leaves.py   (wymaga pillow i numpy; wynik: public/assets/v2/leaves_water.webp, 4 x 4 pola)
Kolejność nowych pól (8-15) musi zgadzać się ze SPECIES w src/scene/floating.ts.
"""
import math
import pathlib

import numpy as np
from PIL import Image, ImageDraw, ImageFilter

ROOT = pathlib.Path(__file__).resolve().parent.parent
CELL = 256
SS = 4  # rysujemy 4 razy większe i zmniejszamy
S = CELL * SS


def noise(rng, cells):
    small = Image.fromarray((rng.random((cells, cells)) * 255).astype(np.uint8))
    return np.asarray(small.resize((S, S), Image.BICUBIC)).astype(float) / 255


def spline(points, steps=24):
    """Gładka krzywa (Catmull-Rom) przez punkty."""
    p = [points[0], *points, points[-1]]
    out = []
    for a, b, c, d in zip(p, p[1:], p[2:], p[3:]):
        for k in range(steps):
            t = k / steps
            out.append(tuple(
                0.5 * (2 * b[i] + (c[i] - a[i]) * t + (2 * a[i] - 5 * b[i] + 4 * c[i] - d[i]) * t * t
                       + (3 * b[i] - a[i] - 3 * c[i] + d[i]) * t ** 3) for i in range(2)))
    out.append(points[-1])
    return out


def blade(rng, base, tip, half, teeth=0, depth=0.0, wave=0.0):
    """Blaszka od nasady do czubka. half: [(część długości, połowa szerokości jako część długości)]."""
    bx, by = base
    dx, dy = tip[0] - bx, tip[1] - by
    length = math.hypot(dx, dy)
    ux, uy = dx / length, dy / length
    sides = []
    for side in (1, -1):
        curve = spline([(t, w * (1 + rng.uniform(-0.06, 0.06))) for t, w in half])
        points = []
        for t, w in curve:
            fade = min(1.0, t * 8, (1 - t) * 6)
            # Ząbek narasta w stronę czubka i urywa się.
            w += depth * fade * (((t * teeth) % 1) - 0.5) if teeth else 0
            w += wave * fade * math.sin(t * math.pi * 14)
            x, y = t * length, max(w, 0) * length * side
            points.append((bx + ux * x - uy * y, by + uy * x + ux * y))
        sides.append(points)
    return sides[0] + sides[1][::-1]


def along(a, b, t):
    return (a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t)


def turned(origin, angle, length):
    """Punkt w odległości length od origin; kąt 0 to w górę pola."""
    return (origin[0] + math.sin(angle) * length, origin[1] - math.cos(angle) * length)


def pinnate_veins(base, tip, half, pairs, rise, width):
    """Nerw główny i boczne, ukośnie ku czubkowi."""
    veins = [([base, along(base, tip, 0.97)], width)]
    bx, by = base
    dx, dy = tip[0] - bx, tip[1] - by
    ts, ws = [t for t, _ in half], [w for _, w in half]
    for i in range(pairs):
        t = 0.08 + 0.72 * i / pairs
        end = min(0.96, t + rise)
        reach = float(np.interp(end, ts, ws)) * 0.93
        for side in (1, -1):
            start = along(base, tip, t)
            stop = along(base, tip, end)
            out = (stop[0] - dy * reach * side, stop[1] + dx * reach * side)
            bend = along(start, out, 0.5)
            bend = (bend[0] + dx * 0.02, bend[1] + dy * 0.02)
            veins.append((spline([start, bend, out], 8), width * 0.55 * (1 - 0.5 * i / pairs)))
    return veins


def birch(rng):
    half = [(0, 0), (0.07, 0.2), (0.3, 0.36), (0.55, 0.25), (0.78, 0.11), (1, 0)]
    base, tip = (0.5, 0.8), (0.52, 0.08)
    return ([blade(rng, base, tip, half, teeth=19, depth=0.035)], pinnate_veins(base, tip, half, 6, 0.16, 0.014),
            [(0.5, 0.79), (0.47, 0.96)])


def linden(rng):
    base, tip = (0.5, 0.72), (0.54, 0.06)
    # Sercowata nasada: brzeg schodzi poniżej ogonka.
    right = [(0.5, 0.72), (0.62, 0.82), (0.8, 0.8), (0.92, 0.62), (0.91, 0.42), (0.78, 0.24), (0.62, 0.17), (0.54, 0.05)]
    left = [(0.54, 0.05), (0.46, 0.17), (0.28, 0.23), (0.13, 0.4), (0.11, 0.59), (0.22, 0.76), (0.39, 0.8), (0.5, 0.72)]
    edge = spline(right) + spline(left)
    jagged = []
    for i, (x, y) in enumerate(edge):
        k = 1 + 0.028 * ((i % 11) / 11 - 0.5)
        jagged.append((0.52 + (x - 0.52) * k, 0.48 + (y - 0.48) * k))
    half = [(0, 0.55), (0.2, 0.62), (0.5, 0.45), (0.75, 0.2), (1, 0)]
    return ([jagged], pinnate_veins(base, tip, half, 5, 0.2, 0.015), [(0.5, 0.72), (0.48, 0.84), (0.53, 0.97)])


def beech(rng):
    half = [(0, 0), (0.1, 0.19), (0.32, 0.31), (0.6, 0.3), (0.83, 0.17), (1, 0)]
    base, tip = (0.5, 0.87), (0.5, 0.04)
    return ([blade(rng, base, tip, half, wave=0.011)], pinnate_veins(base, tip, half, 8, 0.13, 0.013),
            [(0.5, 0.86), (0.49, 0.97)])


def aspen(rng):
    half = [(0, 0), (0.05, 0.3), (0.25, 0.52), (0.55, 0.53), (0.82, 0.34), (0.95, 0.12), (1, 0)]
    base, tip = (0.5, 0.68), (0.5, 0.05)
    return ([blade(rng, base, tip, half, teeth=13, depth=0.05)], pinnate_veins(base, tip, half, 4, 0.2, 0.014),
            [(0.5, 0.67), (0.53, 0.84), (0.48, 0.98)])


def willow(rng):
    half = [(0, 0), (0.12, 0.06), (0.4, 0.1), (0.7, 0.07), (1, 0)]
    base, tip = (0.13, 0.85), (0.93, 0.08)
    return ([blade(rng, base, tip, half, teeth=36, depth=0.008)], pinnate_veins(base, tip, half, 10, 0.1, 0.012),
            [(0.14, 0.84), (0.06, 0.95)])


def chestnut(rng):
    centre = (0.5, 0.66)
    half = [(0, 0.012), (0.3, 0.07), (0.62, 0.16), (0.8, 0.17), (0.92, 0.08), (1, 0)]
    shapes, veins = [], []
    for angle, length in zip((-2.15, -1.45, -0.72, 0.0, 0.74, 1.46, 2.12), (0.27, 0.41, 0.53, 0.62, 0.52, 0.4, 0.28)):
        tip = turned(centre, angle + rng.uniform(-0.07, 0.07), length * rng.uniform(0.93, 1.03))
        shapes.append(blade(rng, centre, tip, half, teeth=22, depth=0.028))
        veins += pinnate_veins(centre, tip, half, 7, 0.12, 0.011)
    return shapes, veins, [centre, (0.51, 0.82), (0.46, 0.97)]


def rowan(rng):
    """Jarzębina: liść złożony z wielu wąskich listków."""
    low, high = (0.5, 0.95), (0.52, 0.2)
    half = [(0, 0), (0.15, 0.13), (0.5, 0.17), (0.82, 0.11), (1, 0)]
    shapes, veins = [], [([low, high], 0.012)]
    for i in range(5):
        at = along(low, high, 0.16 + 0.205 * i)
        for side in (1, -1):
            tip = turned(at, side * (1.22 - 0.13 * i) + rng.uniform(-0.1, 0.1), 0.36 - 0.012 * i)
            shapes.append(blade(rng, at, tip, half, teeth=11, depth=0.045))
            veins += pinnate_veins(at, tip, half, 4, 0.15, 0.007)
    end = (0.53, 0.02)
    shapes.append(blade(rng, high, end, half, teeth=11, depth=0.045))
    veins += pinnate_veins(high, end, half, 4, 0.15, 0.007)
    return shapes, veins, [high, low, (0.5, 0.99)]


def ginkgo(rng):
    """Miłorząb: wachlarz z wcięciem pośrodku i nerwami rozchodzącymi się od ogonka."""
    root = (0.5, 0.74)
    edge, veins = [root], []
    for k in range(81):
        angle = -1.18 + 2.36 * k / 80
        radius = 0.52 + 0.015 * math.sin(k * 0.9) + rng.uniform(-0.008, 0.008) - 0.14 * math.exp(-(angle / 0.09) ** 2)
        edge.append(turned(root, angle, radius * (1 - 0.1 * (angle / 1.18) ** 2)))
    for k in range(23):
        angle = -1.12 + 2.24 * k / 22
        veins.append(([root, turned(root, angle * 0.8, 0.23), turned(root, angle, 0.45)], 0.006))
    return [edge], veins, [root, (0.52, 0.88), (0.47, 0.98)]


# nazwa: (rysunek, kolory od nasady ku brzegom, kolor nerwów, brązowienie brzegu, liczba plamek)
SPECIES = [
    ("brzoza", birch, [(196, 168, 40), (232, 190, 38), (222, 160, 34)], (242, 215, 112), 0.35, 26),
    ("lipa", linden, [(150, 146, 46), (214, 180, 52), (204, 140, 40)], (226, 208, 116), 0.6, 40),
    ("buk", beech, [(176, 98, 36), (196, 112, 40), (150, 78, 34)], (214, 156, 82), 0.45, 30),
    ("osika", aspen, [(206, 170, 44), (228, 150, 36), (188, 82, 34)], (240, 204, 104), 0.4, 34),
    ("wierzba", willow, [(168, 160, 62), (206, 184, 70), (182, 140, 52)], (226, 212, 130), 0.3, 22),
    ("kasztanowiec", chestnut, [(188, 158, 46), (200, 132, 36), (122, 68, 30)], (224, 192, 98), 0.9, 46),
    ("jarzębina", rowan, [(204, 108, 34), (184, 54, 30), (134, 32, 30)], (226, 140, 70), 0.25, 18),
    ("miłorząb", ginkgo, [(198, 178, 46), (236, 196, 40), (240, 200, 46)], (246, 218, 104), 0.2, 8),
]


def paint(n, draw_shape, colours, vein_colour, scorch, spots):
    rng = np.random.default_rng(20261224 + n)
    shapes, veins, stalk = draw_shape(rng)
    px = lambda points: [(x * S, y * S) for x, y in points]

    mask = Image.new("L", (S, S))
    pen = ImageDraw.Draw(mask)
    for shape in shapes:
        pen.polygon(px(shape), fill=255)

    # Kolor: trzy barwy przechodzące plamami, od środka ku brzegom.
    yy, xx = np.mgrid[0:S, 0:S] / S
    soft = np.asarray(mask.resize((64, 64)).filter(ImageFilter.GaussianBlur(3)).resize((S, S), Image.BICUBIC)).astype(float) / 255
    t = np.clip((1 - soft) * 1.3 + (noise(rng, 5) - 0.5) * 1.5 + (noise(rng, 14) - 0.5) * 0.7, 0, 1)[..., None]
    a, b, c = (np.array(v, float) for v in colours)
    rgb = np.where(t < 0.5, a + (b - a) * t * 2, b + (c - b) * (t * 2 - 1))

    # Uschnięty, brązowy brzeg: tam, gdzie rozmyta maska słabnie.
    near = np.asarray(mask.filter(ImageFilter.GaussianBlur(S / 70))).astype(float) / 255
    dry = np.clip((0.92 - near) * 2.6 + (noise(rng, 11) - 0.62) * 2.2, 0, 1)[..., None] * scorch
    rgb = rgb * (1 - dry) + np.array((112, 66, 30), float) * dry

    dots = Image.new("L", (S, S))
    pen = ImageDraw.Draw(dots)
    for _ in range(spots):
        x, y, r = rng.random() * S, rng.random() * S, S * rng.uniform(0.004, 0.017)
        pen.ellipse((x - r, y - r * 0.8, x + r, y + r * 0.8), fill=int(rng.uniform(110, 230)))
    mark = np.asarray(dots.filter(ImageFilter.GaussianBlur(S / 260))).astype(float)[..., None] / 255
    rgb = rgb * (1 - mark) + np.array((96, 52, 26), float) * mark

    # Drobne ziarno i komórki blaszki, lekkie pofałdowanie.
    grain = (noise(rng, 190) - 0.5) * 0.16 + (noise(rng, 64) - 0.5) * 0.13 + (noise(rng, 9) - 0.5) * 0.17
    fold = np.where(xx > 0.5, 0.035, -0.035)
    rgb = rgb * (1 + grain + fold * (n != 12))[..., None]

    lines = Image.new("L", (S, S))
    pen = ImageDraw.Draw(lines)
    for path, width in veins:
        pts = px(path)
        for i, (p, q) in enumerate(zip(pts, pts[1:])):
            w = max(2, int(width * S * (1 - 0.6 * i / (len(pts) - 1))))
            pen.line((p, q), fill=215, width=w)
    line = np.asarray(lines.filter(ImageFilter.GaussianBlur(1.6))).astype(float)
    # Cień obok nerwu daje mu wypukłość.
    shade = np.roll(line, (SS * 2, SS * 2), (0, 1))
    rgb = rgb * (1 - 0.2 * np.clip(shade - line, 0, 255)[..., None] / 255)
    v = line[..., None] / 255 * 0.85
    rgb = rgb * (1 - v) + np.array(vein_colour, float) * v

    pen = ImageDraw.Draw(mask)
    stem = Image.new("L", (S, S))
    ImageDraw.Draw(stem).line(px(stalk), fill=255, width=int(S * 0.018), joint="curve")
    pen.bitmap((0, 0), stem, fill=255)
    s = np.asarray(stem).astype(float)[..., None] / 255
    rgb = rgb * (1 - s) + np.array((150, 98, 40), float) * s

    # Zgaszone tak jak liście ze zdjęcia: czysta żółć świeciła na wodzie jak naklejka.
    grey = (rgb @ (0.3, 0.59, 0.11))[..., None]
    rgb = (rgb * 0.84 + grey * 0.16) * 0.87
    rgba = np.dstack([np.clip(rgb, 0, 255), np.asarray(mask)]).astype(np.uint8)
    # Kolor zostaje też pod przezroczystymi pikselami, więc brzeg nie ma obwódki.
    colour = Image.fromarray(rgba[..., :3]).resize((CELL, CELL), Image.LANCZOS)
    alpha = Image.fromarray(rgba[..., 3]).resize((CELL, CELL), Image.LANCZOS)
    colour.putalpha(alpha)
    return colour


atlas = Image.new("RGBA", (CELL * 4, CELL * 4))
atlas.paste(Image.open(ROOT / "public/assets/v2/leaves.webp").convert("RGBA"), (0, 0))
for n, (name, draw_shape, colours, vein, scorch, spots) in enumerate(SPECIES, 8):
    atlas.paste(paint(n, draw_shape, colours, vein, scorch, spots), (n % 4 * CELL, n // 4 * CELL))
    print(n, name.encode('ascii', 'replace').decode())
atlas.save(ROOT / "public/assets/v2/leaves_water.webp", quality=90, exact=True)
