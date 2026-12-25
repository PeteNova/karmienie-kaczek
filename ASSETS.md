# Assety

Stan: **zatwierdzone i pobrane 2026-12-22** (`python -I scripts/download_assets.py`), poza
kaczką: Sketchfab wymaga logowania. Licencje i rozmiary sprawdzone 2026-12-22.

## Model kaczki

| Plik | Autor | Licencja | MB |
|---|---|---|---|
| [Realistic Mallard Duck - Game Ready Asset](https://sketchfab.com/3d-models/realistic-mallard-duck-game-ready-asset-dd33cd2e30944a4aae2de1a06a828f4f) (GLB, ok. 12 tys. trójkątów, bez animacji) | Hdjusj (3Dima) | CC BY 4.0 | 5,8 |

| [Mariana Mallard](https://sketchfab.com/3d-models/mariana-mallard-c105037651e44050b7e82ffcc212bec3) (samica, ok. 1 mln trójkątów przed redukcją) | curatorium | CC BY 4.0 | 57,6 |

Oba pliki pobrał użytkownik ze Sketchfab (2026-12-22); autor i licencja zgadzają się z zapisem
w samych plikach (`python -I scripts/glb_info.py`). Zmiany własne: redukcja siatki, szkielet,
sześć animacji, zmniejszone tekstury (`art/blender/build_duck.py`).

Trzeci dostarczony plik, [Realistic (Stag) Deer](https://sketchfab.com/3d-models/realistic-stag-deer-animal-3d-model-free-f27d14c45f2848059377cb9d7d35334f)
(iRahulRajput, CC BY 4.0), nie jest używany w grze.

Odrzucone: [Mallard Duck (Male)](https://sketchfab.com/3d-models/mallard-duck-male-16c14682b3414f34b26bf4d558d40a0f)
i [Duck_Walk](https://sketchfab.com/3d-models/duck-walk-free-415584bc3224484fba20a482592e2157)
(CC BY, z animacją, ale mniej realistyczne).

## Otoczenie (Poly Haven, CC0)

| Asset | Autor | Do czego | MB |
|---|---|---|---|
| [epping_forest_01](https://polyhaven.com/a/epping_forest_01), HDR 4K | Andreas Mischok | światło i tło | 29,8 |
| [island_tree_02](https://polyhaven.com/a/island_tree_02) 1K | Rob Tuytel, Rico Cilliers | drzewa (tylko do renderu) | 46,2 |
| [grass_medium_01](https://polyhaven.com/a/grass_medium_01) 1K | Rob Tuytel, Rico Cilliers | trawa | 3,1 |
| [grass_medium_02](https://polyhaven.com/a/grass_medium_02) 1K | Rico Cilliers | trawa | 0,8 |
| [shrub_04](https://polyhaven.com/a/shrub_04) 1K | Rico Cilliers | krzewy | 1,9 |
| [fern_02](https://polyhaven.com/a/fern_02) 1K | Rob Tuytel, Rico Cilliers | paprocie | 1,1 |
| [weed_plant_02](https://polyhaven.com/a/weed_plant_02) 1K | Rob Tuytel, Rico Cilliers | rośliny brzegu | 2,0 |
| [rock_moss_set_01](https://polyhaven.com/a/rock_moss_set_01) 1K | Kless Gyzen | kamienie | 1,9 |
| [dead_tree_trunk](https://polyhaven.com/a/dead_tree_trunk) 1K | Rob Tuytel | pień | 4,8 |
| [brown_mud_leaves_01](https://polyhaven.com/a/brown_mud_leaves_01) 2K | Rob Tuytel | ziemia | 13,9 |
| [leafy_grass](https://polyhaven.com/a/leafy_grass) 2K | Charlotte Baglioni | ziemia | 14,9 |
| [ganges_river_pebbles](https://polyhaven.com/a/ganges_river_pebbles) 2K | Amal Kumar | dno przy brzegu | 10,7 |
| [mossy_rock](https://polyhaven.com/a/mossy_rock) 2K | Rob Tuytel | kamienie | 12,4 |

Do roślin dochodzą maski przezroczystości z tych samych stron (CC0, ok. 1,1 MB).

Razem ok. 145 MB materiału źródłowego; do gry trafiają wypalone i skompresowane pliki.

W wersji 2.0 w grze są użyte: rock_moss_set_01 (kamyki i szare kamienie), mossy_rock (faktura
kamienia), dead_tree_trunk (kłoda), fern_02 i weed_plant_02 (rośliny brzegu). Trawa, pałki wodne,
muł, woda, niebo i odbicia drzew powstają w skryptach i w kodzie. Reszta zostaje w `art/source/`.

## Modele z Tripo (wersja 2.0)

Wygenerowane na koncie Tripo autora gry ze zdjęć z `art/images/` (poza gitem).

| Model | Zdjęcie | Do czego |
|---|---|---|
| `rock2.glb` | rock_2.jpeg | trzy głazy |
| `branch3.glb` | dry driftwood branch_2.jpeg | sucha gałąź |
| `branch2.glb` | weathered driftwood branch_1.jpeg | omszała gałąź |
| `stump_beaver.glb` | Pień drzewa z korzeniami.jpeg | pień |
| `female_wings.glb` | female mallard_wings spread.jpeg | tylko wznios skrzydła dla `art/blender/build_wings.py` |

Skrzydła (`public/assets/wings.glb`) mają pióra ze zdjęć `female mallard_wings up.jpeg` i `… under.jpeg.jpeg`.

Ruchoma samica (`public/assets/duck_rigged.glb`) powstaje w osobnym projekcie `Duck Rig` z modelu samicy z tej gry
(to samo źródło i licencja) i zdjęć z `art/images/`.

Klon w odbiciu (`tree.webp`) to obraz wygenerowany przez użytkownika w Nano Banana
(`art/images/tree.jpeg`), wycięty przez `scripts/cut_tree.py`.

Liście klonu i dębu (`leaves.webp`) są wycięte ze zdjęcia wzorcowego `scene_2.jpeg`. Na wodę trafia
`leaves_water.webp`: te same oraz osiem gatunków narysowanych przez `scripts/draw_leaves.py`.
Warunki korzystania z modeli Tripo zależą od planu konta, a prawa do zdjęć od ich źródła:
jedno i drugie trzeba sprawdzić przed publicznym wydaniem.

Wiaderko z ziarnem to własny model projektu, budowany w kodzie (`src/scene/bucket.ts`).

## Dźwięki

| Dźwięk | Autor | Licencja | MB |
|---|---|---|---|
| [Kwakanie XC62258](https://commons.wikimedia.org/wiki/File:Anas_platyrhynchos_-_Mallard_XC62258.mp3) | Jonathon Jongsma | CC BY-SA 3.0 | 0,06 |
| [Kwakanie XC112828](https://commons.wikimedia.org/wiki/File:Anas_platyrhynchos_-_Mallard_XC112828.mp3) | Jonathon Jongsma | CC BY-SA 3.0 | 0,27 |
| [Ducks landing in water](https://commons.wikimedia.org/wiki/File:Ducks_landing_in_water.ogg) | U.S. Fish and Wildlife Service | domena publiczna | 0,08 |
| [Gentle breeze and birds singing](https://commons.wikimedia.org/wiki/File:Gentle_breeze_and_birds_singing.ogg) | ezwa | domena publiczna | 0,42 |
| [40 CC0 water / splash SFX](https://opengameart.org/content/40-cc0-water-splash-slime-sfx) | rubberduck | CC0 | 2,3 |

Nagrań nie odsłuchałem. Przy CC BY i CC BY-SA trzeba podać autora (tu i w ustawieniach
rodzica), a przerobione dźwięki CC BY-SA pozostają na CC BY-SA.

Ikony w `public/icons/` to własny rysunek projektu.

## Narzędzia

| Pakiet | Licencja | MB |
|---|---|---|
| npm: three, @types/three, vite, typescript, vite-plugin-pwa, meshoptimizer, @gltf-transform/cli | MIT, Apache-2.0 (typescript) | ok. 29 bez zależności pośrednich |
| [KTX-Software 4.4.2](https://github.com/KhronosGroup/KTX-Software/releases) (kompresja KTX2) | Apache-2.0 | 6,4 |
