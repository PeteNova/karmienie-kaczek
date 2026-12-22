# Karmienie kaczek

Spokojna gra 3D w przeglądarce dla dzieci w wieku 2-3 lat. Plan: [PLAN.md](PLAN.md),
postęp: [ROADMAP.md](ROADMAP.md), assety i licencje: [ASSETS.md](ASSETS.md).

## Uruchomienie

```
npm install
npm run dev
```

Testy logiki: `npm test`. Bramka i kl./s (przy działającym serwerze): `node scripts/check.mjs`.

Pliki w `public/assets/` powstają z `art/source/`:

```
python -I scripts/download_assets.py
blender --background --factory-startup --python art/blender/make_runtime_textures.py
```

## Struktura

| Folder | Zawartość |
|---|---|
| `src/` | kod gry (TypeScript, Three.js) |
| `public/assets/` | gotowe pliki wczytywane przez grę |
| `art/source/` | pobrane oryginały (poza gitem) |
| `art/blender/` | skrypty Blendera (`blender --background --python`) |
| `scripts/` | konwersje i narzędzia |
