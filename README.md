# Karmienie kaczek

Spokojna gra 3D w przeglądarce dla dzieci w wieku 2-3 lat. Plan: [PLAN.md](PLAN.md),
postęp: [ROADMAP.md](ROADMAP.md), assety i licencje: [ASSETS.md](ASSETS.md).

## Uruchomienie

Na Windows: dwuklik w `Uruchom gre.cmd`, potem wybór wersji strzałkami `↑`/`↓` i `Enter` (na górze listy jest najnowsze wydanie ze znaczników gita, np. `v2.2`, a na dole „robocza”, czyli bieżący stan folderu). Każda wersja ma własny adres, więc kilka może działać naraz.
Po uruchomieniu to samo okno konsoli przechodzi w stałe menu ustawień sterowane strzałkami, `Enter` i `Esc` (grafika z rozwijaną listą trybów, liczba kaczek, głośność, odgłosy natury, pokaz po bezczynności, pełny ekran i zakończenie gry). Pierwszy wiersz u samej góry pokazuje wczytywane pliki podczas startu, a potem na bieżąco liczbę kl./s, rozdzielczość obrazu i wybrany tryb grafiki.
Zmiany zatwierdzone w konsoli działają również w trakcie wczytywania gry i zapisują się w przeglądarce. Przy uruchomieniu z samego linku ustawienia nadal otwiera przytrzymanie prawego górnego rogu przez 3 s.

Do pracy nad kodem:

```
npm install
npm run dev
```

Testy logiki: `npm test`. Bramka i kl./s (przy działającym serwerze): `node scripts/check.mjs`;
`FUZZ=1` to 2 minuty losowego wejścia, `OFFLINE=1` (po `npm run build`) to start bez serwera.

Pliki w `public/assets/` powstają z `art/source/` i zdjęć w `art/images/`:

```
python -I scripts/download_assets.py
python scripts/read_photos.py          # gęstość kamieni, paleta, liście (pillow, numpy)
python scripts/draw_leaves.py          # liście na wodzie: te ze zdjęcia i osiem narysowanych
sh scripts/build_terrain.sh --final    # rzeźba terenu i kafle podłoża
sh scripts/build_props.sh --final      # kamienie, głazy, gałęzie, pień, rośliny, cienie
blender --background --factory-startup --python art/blender/build_audio.py
blender --background --factory-startup --python art/blender/build_duck.py
npx gltf-transform meshopt public/assets/duck_male.glb public/assets/duck_male.glb
npx gltf-transform meshopt public/assets/duck_female.glb public/assets/duck_female.glb
blender --background --factory-startup --python art/blender/build_wings.py   # skrzydła (w grze wyłączone)
npx gltf-transform meshopt "../Duck Rig/out/duck_game.glb" public/assets/duck_rigged.glb   # ruchoma samica
```

Kaczki wymagają ręcznie pobranych plików ze Sketchfab (ścieżki w `art/blender/build_duck.py`),
a głazy, gałęzie i pień plików z Tripo w `art/source/tripo/` (lista w [ASSETS.md](ASSETS.md)).

## Struktura

| Folder | Zawartość |
|---|---|
| `src/` | kod gry (TypeScript, Three.js) |
| `public/assets/` | gotowe pliki wczytywane przez grę |
| `art/source/` | pobrane oryginały (poza gitem) |
| `art/blender/` | skrypty Blendera (`blender --background --python`) |
| `scripts/` | konwersje i narzędzia |

## Obracanie i pochylanie widoku

Przeciągnij prawym przyciskiem myszy, na tablecie przesuń dwa palce. W bok jest po 25 stopni
w każdą stronę (także kółkiem), w pionie kamera zjeżdża o 8 stopni albo wjeżdża o 16 (także Shift + kółko).

## Płynność

Domyślnie gra rysuje w pełnej rozdzielczości ekranu, a gdy klatek jest mniej niż 30, sama ją
obniża (i podnosi z powrotem, gdy karta ma zapas). Kaczki i efekty zostają bez zmian. Poziom można
ustawić na stałe w ustawieniach rodzica.

## Karmienie

Karmić można na całej widocznej wodzie, także daleko w głębi (tam płatki są trochę powiększone).
Przytrzymanie (mysz, palec, rysik albo klawisz) stopniowo przechyla blaszany kubek; płatki sypią się,
gdy ich powierzchnia sięgnie krawędzi. Potrząsanie na boki daje małe porcje. Po puszczeniu kubek się
prostuje, a pusty sam się napełnia. Krótkie kliknięcie przechyla kubek na chwilę i wysypuje parę płatków. Kaczki kępkę skubią spokojnie z powierzchni (ok. 2 s, dziób zanurza się na parę centymetrów i marszczy wodę), a rozsypane
płatki zbierają z powierzchni: celują w konkretny płatek całym ciałem, po dalszy wyciągają szyję i
kładą dziób płasko na wodzie, po ten tuż przed piersią cofają szyję i sięgają dziobem z góry, szybko go
otwierając. Modele nie mają szczęki, więc dolną połówkę dzioba wycina `src/scene/bill.ts` (linia
dzioba każdej płci jest w `src/config/models.ts`). Karma nie spada na kamienie, trawę ani gałęzie. Kaczki też przez nie nie przepływają:
trzymają z dala dziób, tułów i ogon (`src/game/pond.ts`), a dalej płyną dookoła (`src/game/route.ts`).
Stałe kubka są w `src/game/cup.ts` (pełny mieści 1440 płatków). W środku leży tyle płatków, ile naprawdę zostało, i wypadają te, które leżą przy wylewie: tak samo obrócone, duże i ubarwione (`src/game/pile.ts`). Karma jest sypka, nie płynna: stok trzyma się kubka, osuwa się dopiero, gdy jest za stromy, a po wyprostowaniu zostaje skos. Im mniej karmy, tym bardziej kubek pokazuje wnętrze. Puszczony kubek stoi tym bardziej przechylony, im mniej w nim karmy.

W spokoju spada pojedynczy liść co 4–9 s, przeważnie na pierwszym planie. Gęsto sypią się tylko w podmuchach wiatru: co 35–70 s przez 7–11 s (`src/game/leaf-fall.ts`).
Wiatr niesie je szybko i ukosem, koziołkujące (`wind` w `src/game/leaf-path.ts`); gdy słabnie, ostatnie opadają już spokojnie.
Opadają pięcioma torami: wahadło, długi ślizg, spirala, koziołkowanie i wirowanie, a około połowa jest wyraźnie wygięta (`src/game/leaf-path.ts`).
Padają w kadrze na całej wodzie, także za bliższym głazem. Po kilkunastu sekundach namakają, powoli opadają i leżą na dnie, aż po pół minuty bledną
(`sink` w `src/scene/floating.ts`; wysokość dna: `src/scene/bed.ts`).
Najjaśniejsze wzory z atlasu (pola 0, 3, 6 i 7) są pominięte, bo w słońcu wyglądały nienaturalnie.

Płatki, które spadną na kaczkę, leżą na grzbiecie i z czasem się zsuwają (`src/game/perch.ts`).
Gdy uzbiera się ich więcej, kaczka najpierw próbuje się lekko otrząsnąć, a gdy płatki nie spadną (albo przy dużym zasypaniu), samica wstaje lekko do pionu i strzepuje je skrzydłami. Od czasu do czasu jedna z kaczek podpływa bez zwłoki i jednym szybkim, dokładnym dziobnięciem zdejmuje płatek z cudzego grzbietu (z góry albo płasko, przekręcając lekko głowę na bok). Gdy tamta kaczka akurat odpłynie, dziób chybia, a chętna przyspiesza za uciekającym płatkiem albo się cofa.
Pływającą karmę rozsuwa kadłub: płatki dotykają prawdziwego obrysu na linii wody, zmierzonego na modelu każdej kaczki (`waterlineOf` w `src/scene/back.ts`). Przy stojącej kaczce leżą tuż przy piórach, a płynąca rozpycha je piersią i ściąga za kuprem (`part` w `src/game/food.ts`).

## Zachowanie kaczek

Ciała są twarde: dwie kaczki nigdy na siebie nie wchodzą (`src/game/bump.ts`), a przed otwarciem skrzydeł kaczka czeka na wolne miejsce obok (`WING_ROOM`).
Każda ma swój charakter (`src/game/character.ts`): przerwy, tempo, zakres prędkości, siłę machania i ulubione ruchy. Prędkość pływania losuje co kilkanaście sekund
ze swojego zakresu, a czasem przyspiesza i wtedy głowa ledwo widocznie porusza się w przód i w tył w rytm nóg (`BOB` w `src/scene/duck.ts`).
Takich samych ruchów dwie kaczki nie zaczynają naraz (`Turns`).

## Skrzydła (warsztat)

Wszystkie trzy samice to ruchomy model z projektu `Duck Rig` (`duck_rigged.glb`, `DUCKS.rigged`). Każda z nich
sama rozkłada skrzydła, macha nimi i dziobie plecy, unosi lekko jedno skrzydło i czyści pod nim pióra (raz z lewej, raz z prawej, często po kolei z obu stron), a machaniem strząsa też karmę. Pierwszy raz robi to 3–6 s po wejściu do gry.
Czasem prostuje tylko jedno skrzydło, przytrzymuje je krótko (za każdym razem inaczej, `SPREAD_HOLD`) i przechyla się lekko w drugą stronę.
Potem macha średnio co ok. pół minuty, a pod skrzydłem czyści rzadko (`src/game/idle.ts`).
Każde podrywanie się jest inne (`src/game/rise.ts`): losuje się od 2 do 6 uderzeń skrzydeł, tempo i drobna różnica wysokości.
Każde uderzenie jest szybsze i szersze od poprzedniego. Przed czwartym kaczka przyciska się do wody i gwałtownie wybija.
Unoszą dopiero uderzenia szybsze niż 700 stopni na sekundę (`THRESHOLD` w `Duck Rig/tools/wstawanie.py`): po dwóch lub trzech kaczka zostaje na wodzie, po sześciu wznosi się najwyżej.
Ciało idzie w górę dokładnie w chwili, gdy skrzydła odpychają się od powietrza. Przy kilku mocnych uderzeniach staje prawie w pionie, z szyją w jednej linii z grzbietem i dziobem poziomo.
Pierś się wtedy zapada i schodzi z szyi jednym łagodnym łukiem (`SINK` w `Duck Rig/tools/napiecie.py`).
Woda odpowiada na ruch: podmuch skrzydeł ją marszczy, ich końce robią kręgi i rozbryzg, wynurzony kadłub zostawia zapadającą się wodę, a siadanie wypycha falę (`src/scene/wing-wash.ts`, krople: `src/game/spray.ts`).
Opada tym dłużej, im wyżej się wzniosła (`SITS`), czasem (co piąty raz) rezygnuje, zanim się rozpędzi, i składa skrzydła (`QUITS`), a siada trochę dalej w tył i w bok, zależnie od siły machania (`PUSHED` w `src/game/rise.ts`).
Z wysokością rośnie wydłużenie kadłuba, a płetwy zwisają luźno ze stawów (`dangle` w `src/scene/duck.ts`).
Póki skrzydła są złożone, gra rysuje lżejszą siatkę z ich kształtem policzonym raz przy wczytaniu (`src/scene/calm.ts`).

Kaczory skrzydeł nie rozkładają (`WINGS = false` w `src/game/duck-brain.ts`). Niedokończoną próbę
można oglądać pod `/lab.html` przy włączonym `npm run dev`; do zbudowanej gry ten podgląd nie trafia.

## Dla rodzica

Pełny ekran można włączyć w ustawieniach rodzica, a Esc z niego wychodzi (pełny ekran włączony
klawiszem F11 wyłącza się tylko przez F11).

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
