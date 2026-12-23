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
sh scripts/build_water.sh           # dno i rośliny; --final dla pełnej jakości
blender --background --factory-startup --python art/blender/build_audio.py
blender --background --factory-startup --python art/blender/build_duck.py
npx gltf-transform meshopt public/assets/duck_male.glb public/assets/duck_male.glb
npx gltf-transform meshopt public/assets/duck_female.glb public/assets/duck_female.glb
```

Kaczki wymagają ręcznie pobranych plików ze Sketchfab (ścieżki w `art/blender/build_duck.py`).

## Struktura

| Folder | Zawartość |
|---|---|
| `src/` | kod gry (TypeScript, Three.js) |
| `public/assets/` | gotowe pliki wczytywane przez grę |
| `art/source/` | pobrane oryginały (poza gitem) |
| `art/blender/` | skrypty Blendera (`blender --background --python`) |
| `scripts/` | konwersje i narzędzia |

## Dla rodzica

Ustawienia (głośność, liczba kaczek, odgłosy, pokaz, pełny ekran, autorzy): przytrzymaj
prawy górny róg ekranu przez 3 s. Przeglądarka nie zablokuje skrótów systemowych
(klawisz Windows, Alt+Tab): na komputerze użyj trybu kiosku, np. `chrome --kiosk <adres>`,
a na tablecie przypinania aplikacji lub „Dostępu nadzorowanego”.

## Wydanie i tablet

`npm run build` tworzy `dist/`. Offline i instalacja na ekranie głównym działają tylko przez
HTTPS (albo z localhost). Na próbę w domowej sieci: `npm run preview -- --host` i otwarcie
na tablecie adresu z konsoli (gra działa, ale bez trybu offline).

Do sprawdzenia na tablecie: rzut palcem i rysikiem (nacisk), oparta dłoń, kilka palców,
przeciąganie, głośność i brzmienie, pełny ekran, płynność, ustawienia z prawego górnego rogu.
