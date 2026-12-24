"""Wycina drzewo z niebieskiego tła (art/images/tree.jpeg) do public/assets/v2/tree.webp. Wymaga pillow i numpy."""
import numpy as np
from PIL import Image

pixels = np.asarray(Image.open('art/images/tree.jpeg').convert('RGB'), np.float32)
sky = np.median(pixels[:40].reshape(-1, 3), axis=0)
# Im bardziej niebieski piksel, tym więcej w nim tła.
blue = pixels[..., 2] - np.maximum(pixels[..., 0], pixels[..., 1])
alpha = np.clip(1 - (blue - 8) / (sky[2] - max(sky[0], sky[1]) - 30), 0, 1)
# Odejmujemy domieszkę tła i resztkę niebieskiej obwódki.
color = np.clip((pixels - (1 - alpha[..., None]) * sky) / np.maximum(alpha, 0.05)[..., None], 0, 255)
color[..., 2] = np.minimum(color[..., 2], np.maximum(color[..., 0], color[..., 1]))
image = Image.fromarray(np.dstack([color, alpha * 255]).round().astype(np.uint8), 'RGBA')
image = image.crop(Image.fromarray(((alpha > 0.2) * 255).astype(np.uint8)).getbbox())
image.thumbnail((1100, 900), Image.LANCZOS)
image.save('public/assets/v2/tree.webp', quality=90)
print(image.size)
