# Przycina i normalizuje pobrane dźwięki do małych plików MP3 mono (biblioteka aud z Blendera).
# Użycie: blender --background --factory-startup --python art/blender/build_audio.py
from pathlib import Path

import aud
import numpy as np

ROOT = Path(__file__).resolve().parents[2]
SRC = ROOT / "art/source"
OUT = ROOT / "public/assets/audio"
MALLARD_LONG = "audio/Anas_platyrhynchos_-_Mallard_XC112828.mp3"
MALLARD_SHORT = "audio/Anas_platyrhynchos_-_Mallard_XC62258.mp3"

# nazwa: (plik, początek, koniec) w sekundach
CLIPS = {
    "quack1": (MALLARD_SHORT, 1.15, 1.62),
    "quack2": (MALLARD_SHORT, 1.65, 2.02),
    "quack3": (MALLARD_LONG, 6.86, 7.30),
    "quack4": (MALLARD_LONG, 7.33, 7.90),
    "splash1": ("splash/splash_06.ogg", 0, None),
    "splash2": ("splash/splash_09.ogg", 0, None),
    "splash3": ("splash/splash_10.ogg", 0, None),
    "splash4": ("splash/splash_15.ogg", 0, None),
    "ambient": ("audio/Gentle_breeze_and_birds_singing.ogg", 0, None),
}


def read(path):
    sound = aud.Sound(str(SRC / path))
    return sound.data().mean(axis=1), int(sound.specs[0])


OUT.mkdir(parents=True, exist_ok=True)
for name, (path, start, end) in CLIPS.items():
    mono, rate = read(path)
    mono = mono[int(start * rate): None if end is None else int(end * rate)].copy()
    if name == "ambient":
        # Pętla bez trzasku: koniec przenika w początek.
        n = rate * 2
        ramp = np.linspace(0, 1, n)
        mono[:n] = mono[:n] * ramp + mono[-n:] * (1 - ramp)
        mono = mono[:-n]
        peak = 0.5
    else:
        n = int(rate * 0.012)
        mono[:n] *= np.linspace(0, 1, n)
        mono[-n:] *= np.linspace(1, 0, n)
        peak = 0.8
    mono *= peak / max(np.abs(mono).max(), 1e-6)
    data = np.ascontiguousarray(mono.reshape(-1, 1), dtype=np.float32)
    aud.Sound.buffer(data, rate).write(
        str(OUT / f"{name}.mp3"), rate, aud.CHANNELS_MONO, aud.FORMAT_S16,
        aud.CONTAINER_MP3, aud.CODEC_MP3, 96000,
    )
    print(f"OUT {name} {len(mono) / rate:.2f} s")
