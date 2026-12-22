# Karmienie kaczek

Spokojna gra 3D w przeglądarce dla dzieci w wieku 2-3 lat. Plan: [PLAN.md](PLAN.md),
postęp: [ROADMAP.md](ROADMAP.md), assety i licencje: [ASSETS.md](ASSETS.md).

## Uruchomienie

Od etapu 1 (zależności nie są jeszcze zainstalowane):

```
npm install
npm run dev
```

## Struktura

| Folder | Zawartość |
|---|---|
| `src/` | kod gry (TypeScript, Three.js) |
| `public/assets/` | gotowe pliki wczytywane przez grę |
| `art/source/` | pobrane oryginały (poza gitem) |
| `art/blender/` | skrypty Blendera (`blender --background --python`) |
| `scripts/` | konwersje i narzędzia |
