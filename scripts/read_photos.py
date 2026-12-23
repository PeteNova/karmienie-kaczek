"""Odczytuje ze zdjęć to, czego potrzebuje układ sceny: gęstość kamieni, paletę i liście.

python scripts/read_photos.py   (wymaga pillow i numpy; wynik w art/v2/)
Zdjęcie terenu nie trafia do gry: powstaje z niego tylko rozmyta mapa gęstości i lista kolorów.
"""
import pathlib

import numpy as np
from PIL import Image, ImageFilter

ROOT = pathlib.Path(__file__).resolve().parent.parent
OUT = ROOT / "art" / "v2"
photo = Image.open(ROOT / "art/images/terrain_2 (1).webp").convert("RGB")
a = np.asarray(photo).astype(float)
grey = a @ (0.3, 0.59, 0.11)


def box(x, r):
    p = np.pad(x, ((r + 1, r), (r + 1, r)), "edge").cumsum(0).cumsum(1)
    k = 2 * r + 1
    return (p[k:, k:] - p[:-k, k:] - p[k:, :-k] + p[:-k, :-k]) / k / k


# Gęstość: tam, gdzie kamieni jest dużo, jasność mocno zmienia się z miejsca na miejsce.
contrast = np.sqrt(np.maximum(0, box(grey * grey, 14) - box(grey, 14) ** 2))
density = np.clip((box(contrast, 14) - 15) / 17, 0, 1)
yy, xx = np.mgrid[0:756, 0:1344]
# Głazy i trawa ze zdjęcia nie mówią nic o otoczakach pod nimi.
for cx, cy, rx, ry in [(1155, 545, 120, 70), (190, 715, 140, 80), (60, 580, 110, 110), (1290, 600, 90, 120),
                       (300, 80, 70, 35), (150, 60, 190, 75), (1240, 70, 160, 70)]:
    hole = np.hypot((xx - cx) / rx, (yy - cy) / ry) < 1
    density[hole] = 0.3
np.save(OUT / "density.npy", (density[4::8, 4::8] * 255).astype(np.uint8))

# Paleta: jasne, gładkie środki kamieni w żwirowej części kadru.
smooth = np.asarray(photo.filter(ImageFilter.GaussianBlur(2))).astype(float)
local = smooth @ (0.3, 0.59, 0.11)
flat = np.abs(grey - local) < 6
pick = flat & (local > box(grey, 20) + 12) & (yy > 230) & (density > 0.35)
pixels = smooth[pick][::7]
r_b, r_g, lum = pixels[:, 0] / pixels[:, 2], pixels[:, 0] / pixels[:, 1], pixels @ (0.3, 0.59, 0.11)
for name, group in {"szare": r_b < 1.28, "beżowe": (r_b > 1.35) & (r_b < 1.6) & (lum > 130),
                    "brązowe": (r_b > 1.6) & (lum < 105), "rdzawe": (r_g > 1.33)}.items():
    g = pixels[group]
    levels = np.percentile(lum[group], [15, 50, 85])
    print(name, round(group.mean(), 3), [g[np.abs(lum[group] - v).argsort()[:60]].mean(0).round().astype(int).tolist() for v in levels])
Image.fromarray((density * 255).astype(np.uint8)).resize((672, 378)).save(OUT / "density_podglad.png")

# Liście klonu i dębu ze scene_2.jpeg: wycięte z tła i wyprostowane do widoku z góry.
LEAVES = [(425, 1160, 615, 1300), (1930, 1250, 2105, 1395), (2105, 1185, 2250, 1300), (1945, 1035, 2045, 1110),
          (630, 1265, 800, 1360), (250, 995, 390, 1070), (2385, 915, 2520, 990), (2005, 1120, 2125, 1180)]
scene = Image.open(ROOT / "art/images/scene_2.jpeg").convert("RGB")
CELL = 256
atlas = Image.new("RGBA", (CELL * 4, CELL * 2))
for n, box_ in enumerate(LEAVES):
    crop = scene.crop([int(v * 2688 / 2576) for v in box_])
    c = np.asarray(crop.filter(ImageFilter.GaussianBlur(0.8))).astype(float)
    warm = (c[..., 0] - c[..., 2] > 52) & (c[..., 0] > 105)
    # Tylko kawałek połączony ze środkiem wycinka.
    h, w = warm.shape
    region = np.zeros_like(warm)
    region[h // 2 - 6:h // 2 + 6, w // 2 - 6:w // 2 + 6] = True
    region &= warm
    while True:
        p = np.pad(region, 1)
        grown = (p[1:-1, 1:-1] | p[:-2, 1:-1] | p[2:, 1:-1] | p[1:-1, :-2] | p[1:-1, 2:]) & warm
        if (grown == region).all():
            break
        region = grown
    mask = Image.fromarray((region * 255).astype(np.uint8)).filter(ImageFilter.MaxFilter(5)).filter(ImageFilter.MinFilter(7))
    mask = mask.filter(ImageFilter.GaussianBlur(0.7))
    if n == 0:
        mask.paste(0, (0, h * 3 // 4, w // 5, h))  # główka ogonka
    x0, y0, x1, y1 = mask.point(lambda v: 255 if v > 100 else 0).getbbox()
    # Kolor liścia rozlany poza krawędź, żeby na brzegu nie było tła.
    keep = np.asarray(mask).astype(float)[..., None] / 255
    keep = np.where(keep > 0.95, 1.0, 0.0)
    src = np.asarray(crop).astype(float)
    spread, weight = src * keep, keep.copy()
    for r in (1, 2, 4, 8, 16, 40):
        s_ = np.stack([box(spread[..., i], r) for i in range(3)], -1)
        w_ = box(weight[..., 0], r)[..., None]
        fill = (weight < 0.5) & (w_ > 0.02)
        spread = np.where(fill, s_ / np.maximum(w_, 1e-6), spread)
        weight = np.where(fill, 1.0, weight)
    leaf = Image.fromarray(np.dstack([np.clip(spread, 0, 255), np.asarray(mask)]).astype(np.uint8), "RGBA").crop((x0, y0, x1, y1))
    # Kamera widzi wodę skosem, więc liść jest na zdjęciu spłaszczony.
    tall = leaf.resize((leaf.width, int(leaf.height * 1.4)), Image.LANCZOS)
    k = (CELL - 12) / max(tall.size)
    tall = tall.resize((int(tall.width * k), int(tall.height * k)), Image.LANCZOS)
    atlas.paste(tall, (n % 4 * CELL + (CELL - tall.width) // 2, n // 4 * CELL + (CELL - tall.height) // 2))
(ROOT / "public/assets/v2").mkdir(parents=True, exist_ok=True)
atlas.save(ROOT / "public/assets/v2/leaves.webp", quality=88, exact=True)
