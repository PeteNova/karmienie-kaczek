# Plan wdrożenia: kadłub samicy przy machaniu

Na podstawie [konceptu](kadlub-przy-machaniu.md). Praca toczy się w `D:\PROJECTS\Games\Duck Rig`, chyba że podano inaczej.

## Stan (2026-12-25)

| Etap | Stan |
|---|---|
| 1. Kopia | zrobiony (`wersje/v2_2026-12-25_przed_losowym_machaniem`) |
| 2. Referencje z Nano Banana 3 | czeka na generowanie przez użytkownika |
| 3. Pomiar prawdziwych wzorców | do zrobienia |
| 4. Tor ruchu | zrobiony, z losową liczbą uderzeń i wysokością; czeka na ocenę użytkownika |
| 5. Kształt i bruzda | zrobione: wydłużenie (wartości próbne), płaski brzuch, minimalna bruzda; czeka na ocenę użytkownika |
| 6. Porównanie i akceptacja | do zrobienia |
| 7. Gra | w grze, bez commita |

**Do decyzji:** wielkość odkształceń i bruzdy po etapie 3. Wysokość jest rozstrzygnięta: za każdym razem inna.

## Etap 1. Kopia i punkt odniesienia

- **Cel:** możliwość powrotu i porównania „przed i po”.
- **Kroki:** skopiować `tools`, `web` i `out` do `wersje/`; zapisać wykres wysokości i odchylenia tułowia w czasie oraz rendery 8 chwil z tabeli w promptach.
- **Gotowe:** kopia istnieje, a postój 0,8–1,4 s sprzed zmiany jest zapisany w koncepcie.

## Etap 2. Referencje z Nano Banana 3

- **Cel:** wspólny obraz zamierzonego kształtu i ruchu.
- **Kroki:**
  1. użytkownik generuje plansze 1–4 i arkusze 5–10 z [promptów](kadlub-przy-machaniu-prompty.md) i zapisuje je w `ref/nanobanana/`;
  2. sprawdzić je listą kontrolną, poprawić promptami poprawkowymi;
  3. nowy skrypt `tools/arkusz_gif.py`: tnie arkusz 4×2, wyrównuje klatki do linii wody (w rzutach z góry i spodu do stóp) i składa GIF z czasami z tabeli;
  4. ten sam skrypt składa planszę GIF ze wszystkimi rzutami naraz.
- **Gotowe:** 4 plansze i 6 GIF-ów przeszły kontrolę, a rzuty pokazują tę samą chwilę ruchu.

## Etap 3. Pomiar prawdziwych wzorców

- **Cel:** liczby, na których można oprzeć model.
- **Kroki:** zmierzyć proporcje tułowia na zdjęciach 01, 02, 09, 10 (machanie) oraz 13–15 (spoczynek); z filmu F9N0VjV0TVI odczytać tor grzbietu
  i zmianę obrysu; dopisać wyniki do `data/proporcje.json`; poprawić wartości próbne w promptach i w razie dużej różnicy powtórzyć plansze 2–4.
- **Gotowe:** tabela „zdjęcia, obraz AI, model” i decyzja użytkownika o wielkości odkształceń i bruzdy.

## Etap 4. Tor ruchu (zrobiony)

- **Cel:** plecy idą jednym łukiem w górę i do tyłu do ostatniego uderzenia, za każdym razem trochę inaczej.
- **Pliki:** `tools/wstawanie.py` (`RISES`, `beats`, `_climb`), w grze `src/game/rise.ts` i `src/scene/duck.ts`.
- **Zostało:** ocena użytkownika w ruchu, w tym wydłużonych nóg przy wysokim wznoszeniu i tempa siadania.

## Etap 5. Kształt ciała i bruzda (do oceny)

- **Zrobione:** wydłużenie i spłaszczenie z lekkim pulsem (`STRETCH` w `tools/gra.py`, `PULSE` w `tools/wstawanie.py`). Działa tylko w modelu do gry,
  nie w `duck_rig.glb`.
- **Zostało:**
  1. poprawić wartości po pomiarze z etapu 3;
  2. ~~bruzda i płaski brzuch~~: zrobione w `tools/napiecie.py`;
  3. sprawdzić szpary przy barkach i naciąganie wzoru piór (`piers.py`);
  4. przenieść wydłużenie do `duck_rig.glb`, żeby podgląd pokazywał to samo co gra.
- **Gotowe:** rendery z wymiarami naniesionymi przez program mieszczą się w ustalonych wartościach, nie ma szpar, a spoczynek wygląda jak przedtem.

## Etap 6. Porównanie i akceptacja

- **Kroki:** plansza: prawdziwe zdjęcie, klatka z Nano Banana, model przed, model po; GIF modelu w tych samych sześciu rzutach.
- **Gotowe:** akceptacja użytkownika.

## Etap 7. Gra

- **Pliki:** `public/assets/duck_rigged.glb`, `src/scene/duck.ts`, w razie potrzeby `src/scene/calm.ts`.
- **Kroki:** przenieść model skillem `duck-rig-do-gry`; dopasować kręgi na wodzie do nowego ruchu; uruchomić testy, kompilację i `scripts/check.mjs`;
  porównać kl./s przed i po kilka razy; zaktualizować `METODA.md` i `README.md` w Duck Rig.
- **Gotowe:** testy przechodzą, co najmniej 30 kl./s, bruzda widoczna z kamery gry, płatki nadal leżą na grzbiecie i zsuwają się poprawnie.

## Ryzyka

- Arkusze klatek mogą być niespójne między rzutami. Wtedy generować po jednej klatce z poprzednią jako wzorem.
- Obrazy AI mogą sugerować złą anatomię. Przy sprzeczności decydują prawdziwe zdjęcia, a potem użytkownik.
- Nowy kształt powiększa plik i może kosztować klatki przy trzech samicach.
- Wyższe wznoszenie w tym samym czasie może wyglądać na szarpnięcie, zwłaszcza przy siadaniu.
