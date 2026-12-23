"""Zestawia zrzut gry ze zdjęciem: obraz jeden nad drugim i liczby (średni kolor, kontrast) w wybranych polach.

python scripts/compare.py <zdjęcie> <zrzut 16:9> <wynik.jpg>
"""
import sys

import numpy as np
from PIL import Image

photo, shot = (Image.open(p).convert("RGB").resize((960, 540), Image.LANCZOS) for p in sys.argv[1:3])
both = Image.new("RGB", (960, 1090), "white")
both.paste(photo, (0, 0))
both.paste(shot, (0, 550))
both.save(sys.argv[3], quality=93)
AREAS = {"środek": (300, 180, 650, 480), "prawo": (700, 180, 950, 330), "lewo": (0, 120, 250, 300), "głąb": (330, 10, 700, 90),
         "trawa L": (0, 0, 150, 50), "trawa P": (840, 0, 960, 60), "muł": (500, 440, 600, 500), "głaz": (780, 360, 880, 415)}
for name, (x0, y0, x1, y1) in AREAS.items():
    row = []
    for im in (photo, shot):
        p = np.asarray(im).astype(float)[y0:y1, x0:x1].reshape(-1, 3)
        row.append(f"{p.mean(0).round().astype(int).tolist()} kontrast {(p @ (0.3, 0.59, 0.11)).std():.0f}")
    print(f"{name:8} zdjęcie {row[0]:32} gra {row[1]}")
