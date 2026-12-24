"""Układ sceny wersji 2, odczytany ze zdjęć w art/images (piksele obrazu 1344x756).

Oba zdjęcia mają tę samą kamerę. Jej położenie wynika z wielkości kaczek w scene_2.jpeg
(bliższa jest 1,65 raza większa od dalszej, więc horyzont leży tuż nad kadrem).
Współrzędne jak w grze: Y w górę, lustro wody na y = 0, kamera patrzy w stronę -Z.
Te same liczby kamery ma src/scene/view.ts.
"""
import math

import numpy as np

W, H = 1344, 756
CAMERA = (0.0, 2.0, 3.5)
FOV, PITCH = math.radians(50), math.radians(29)
# Na zdjęciu słońce jest nisko z prawej, lekko zza sceny; to samo w src/scene/sunlight.ts.
SUN = np.array((0.8, 0.56, -0.16)) / np.linalg.norm((0.8, 0.56, -0.16))

# Linia brzegu na zdjęciu, od strony kamery w głąb; poza kadrem dociągnięta.
SHORE_LEFT = [(-260, 260), (-90, 178), (0, 140), (60, 122), (110, 108), (200, 82), (250, 58), (300, 30), (335, 0)]
SHORE_RIGHT = [(1640, 260), (1440, 165), (1344, 128), (1275, 108), (1190, 92), (1140, 68), (1085, 38), (1050, 0)]

# Płaty mułu: środek i półosie na zdjęciu. Muł leży w zagłębieniach.
MUD = [(760, 650, 115, 48), (810, 455, 75, 42), (700, 250, 65, 16), (200, 320, 95, 17), (200, 585, 95, 38),
       (950, 610, 110, 40), (40, 470, 55, 20), (870, 375, 55, 20), (1130, 640, 120, 52), (90, 190, 150, 45),
       (1240, 140, 100, 18), (560, 160, 70, 10), (930, 180, 80, 12)]


def to_ground(px, py, y=0.0):
    """Punkt terenu na wysokości y widoczny w pikselu zdjęcia."""
    t = math.tan(FOV / 2)
    right = (np.asarray(px, float) / W * 2 - 1) * t * W / H
    up = (1 - np.asarray(py, float) / H * 2) * t
    dy = up * math.cos(PITCH) - math.sin(PITCH)
    dz = -(up * math.sin(PITCH) + math.cos(PITCH))
    k = (y - CAMERA[1]) / np.minimum(dy, -1e-3)
    return CAMERA[0] + right * k, CAMERA[2] + dz * k


def smooth(a, b, v):
    t = np.clip((v - a) / (b - a), 0, 1)
    return t * t * (3 - 2 * t)


def value_noise(x, z, seed):
    """Gładki szum 0..1 o okresie siatki 1."""
    def lattice(i, j):
        n = np.sin(i * 127.1 + j * 311.7 + seed * 74.7) * 43758.5453
        return n - np.floor(n)
    i, j = np.floor(x), np.floor(z)
    u, v = x - i, z - j
    u, v = u * u * (3 - 2 * u), v * v * (3 - 2 * v)
    return ((lattice(i, j) * (1 - u) + lattice(i + 1, j) * u) * (1 - v)
            + (lattice(i, j + 1) * (1 - u) + lattice(i + 1, j + 1) * u) * v)


def _shore_x(points, z):
    xs, zs = to_ground([p[0] for p in points], [p[1] for p in points])
    order = np.argsort(zs)
    return np.interp(z, zs[order], xs[order])


def inland(x, z):
    """To samo tylko dla brzegów po bokach."""
    wobble = (value_noise(x * 0.9, z * 0.9, 5) - 0.5) * 0.7
    left = _shore_x(SHORE_LEFT, z) - x
    right = x - _shore_x(SHORE_RIGHT, z)
    # Linia brzegu biegnie skosem, stąd współczynnik.
    return np.maximum(left, right) * 0.75 + wobble


def mud(x, z, inner=0.3, outer=1.6):
    """Udział mułu 0..1; szersze granice dają łagodniejsze przejście."""
    total = np.zeros_like(np.asarray(x, float))
    for px, py, rx, ry in MUD:
        cx, cz = to_ground(px, py)
        ex = abs(to_ground(px + rx, py)[0] - cx)
        ez = abs(to_ground(px, py + ry)[1] - to_ground(px, py - ry)[1]) / 2
        d = np.hypot((x - cx) / ex, (z - cz) / ez)
        if outer < 2:
            d += ((value_noise(x * 1.7, z * 1.7, 9) - 0.5) * 1.7 + (value_noise(x * 4.5, z * 4.5, 10) - 0.5) * 1.1
                  + (value_noise(x * 11, z * 11, 11) - 0.5) * 0.6)
        total = np.maximum(total, 1 - smooth(inner, outer, d))
    return total


# Łachy pod przednimi kępami: piksel przy linii wody na zdjęciu i promień.
TUSSOCKS = [(55, 655, 0.36), (1288, 668, 0.36), (8, 560, 0.26), (1338, 590, 0.26)]


def tussock(x, z):
    """0..1: łacha pod kępą trawy, wystająca tuż nad wodę; brzeg nierówny."""
    total = np.zeros_like(np.asarray(x, float))
    wobble = (value_noise(x * 6, z * 6, 51) - 0.5) * 0.7 + (value_noise(x * 15, z * 15, 52) - 0.5) * 0.3
    for px, py, radius in TUSSOCKS:
        cx, cz = to_ground(px, py)
        total = np.maximum(total, 1 - smooth(0.55, 1.45, np.hypot(x - cx, z - cz) / radius + wobble))
    return total


def sandy(x, z):
    """0..1: piaszczyste dołki. Woda wymywa drobny materiał ze wzniesień (zostają kamienie) i składa go w zagłębieniach."""
    x, z = np.asarray(x, float), np.asarray(z, float)
    around = sum(height(x + 0.5 * math.cos(a), z + 0.5 * math.sin(a)) for a in np.arange(8) * math.tau / 8) / 8
    ragged = (value_noise(x * 5, z * 5, 61) - 0.5) * 0.022 + (value_noise(x * 14, z * 14, 62) - 0.5) * 0.01
    return smooth(0.008, 0.04, around - height(x, z) + ragged) * (1 - smooth(-0.3, 0.1, inland(x, z)))


def height(x, z):
    """Rzeźba: łagodne dno z zagłębieniami, płycizny przy brzegach, brzegi w głębi kadru."""
    x, z = np.asarray(x, float), np.asarray(z, float)
    d = inland(x, z)
    bed = -0.40 * (1 - np.exp(np.minimum(d, 0) / 1.3))
    bank = 0.55 * (1 - np.exp(-np.maximum(d, 0) / 1.6))
    y = bed + bank
    # Przy kamerze dno się podnosi: tam na zdjęciu głazy i trawa stoją na płyciźnie.
    y += 0.13 * smooth(0.6, 2.6, z) * (0.5 + 0.5 * smooth(0.6, 2.0, np.abs(x)))
    y += (value_noise(x * 0.45, z * 0.45, 1) - 0.5) * 0.24
    y += (value_noise(x * 1.2, z * 1.2, 2) - 0.5) * 0.14
    y += (value_noise(x * 3.1, z * 3.1, 3) - 0.5) * 0.035
    y -= 0.07 * mud(x, z, 0.0, 2.4)
    # Brzeg jest nierówny: kępy i wykroty.
    y += smooth(0.0, 0.8, d) * ((value_noise(x * 1.6, z * 1.6, 31) - 0.5) * 0.22 + (value_noise(x * 4, z * 4, 32) - 0.5) * 0.08)
    mound = 0.035 + (value_noise(x * 9, z * 9, 53) - 0.5) * 0.06
    y += tussock(x, z) * np.maximum(mound - y, 0)
    # Za drugim brzegiem teren się wznosi i zasłania horyzont.
    # Poza brzegami dno zostaje pod wodą.
    return np.where(d < -0.25, np.minimum(y, -0.07), y)
