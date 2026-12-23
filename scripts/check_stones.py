"""Sprawdza ułożenie otoczaków: żaden nie wisi, a sąsiedzi się wyraźnie nie przenikają."""
import pathlib
import sys

import numpy as np

ROOT = pathlib.Path(__file__).resolve().parent.parent
sys.path.insert(0, str(ROOT / "art/blender"))
import layout  # noqa: E402

d = np.load(ROOT / "art/v2/placement.npz")
keep = np.char.startswith(d["names"], "pebble")
names, rows = d["names"][keep], d["rows"][keep].astype(float)
sizes = {k[5:]: v for k, v in d.items() if k.startswith("half_")}
half = np.array([sizes[n.split("_")[1]] for n in names]) * rows[:, 7:8]
x, y, z = rows[:, 0], rows[:, 1], rows[:, 2]
qx, qy, qz, qw = rows[:, 3:7].T[[1, 2, 3, 0]]
turn = np.arctan2(2 * (qw * qz + qx * qy), 1 - 2 * (qy * qy + qz * qz))
# Obrys kamienia tuż przy ziemi (0,75 półosi) na tle terenu.
gap = np.full(len(x), -9.0)
for a in np.arange(16) * np.pi / 8:
    u, v = np.cos(a) * half[:, 0] * 0.75, np.sin(a) * half[:, 1] * 0.75
    ex, ez = x + u * np.cos(turn) - v * np.sin(turn), z - (u * np.sin(turn) + v * np.cos(turn))
    gap = np.maximum(gap, y - half[:, 2] * 0.66 - layout.height(ex, ez))
print("kamienie", len(x), "| wiszące ponad 5 mm:", int((gap > 0.005).sum()), "| największa szpara", round(float(gap.max()), 4))
# Zachodzenie: odległość środków względem promieni elips w kierunku sąsiada.
worst, count = 0.0, 0
order = np.argsort(x)
for n, i in enumerate(order):
    for j in order[n + 1:]:
        if x[j] - x[i] > 0.4:
            break
        dx, dz = x[j] - x[i], z[j] - z[i]
        dist = np.hypot(dx, dz)
        if dist > 0.4:
            continue
        def radius(k):
            t = np.arctan2(-dz, dx) - turn[k]
            return 1 / np.sqrt((np.cos(t) / half[k, 0]) ** 2 + (np.sin(t) / half[k, 1]) ** 2)
        total = radius(i) + radius(j)
        overlap = 1 - dist / total
        worst = max(worst, overlap)
        count += overlap > 0.15
print("pary zachodzące o ponad 15%:", count, "| najwięcej", round(float(worst), 2))
