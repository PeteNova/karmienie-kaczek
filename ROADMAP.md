# Roadmapa

| Etap | Zakres | Bramka | Stan |
|---|---|---|---|
| 0 | assety i szkielet | zgoda na pobranie | gotowe (kaczkę ze Sketchfab pobiera użytkownik) |
| 1 | grywalny prototyp | jedna akcja do nakarmienia w każdym trybie | gotowe (tylko emulacja) |
| 2 | próba wyglądu | akceptacja wyglądu i 30 kl./s | gotowe |
| 3 | pełna scena | kaczki pasują do sceny | gotowe |
| 4 | dźwięk i odporność na dziecko | 2 min losowych działań bez błędu | gotowe w emulacji |
| 5 | wydajność i wydanie | kryteria z PLAN.md, pkt 6 | gotowe poza testem na tablecie |

## Do zrobienia w pierwszej kolejności

- [ ] **Karma lądująca na kaczce: wymaga naprawy** (zgłoszone 2026-12-26). Dokładny objaw do ustalenia z użytkownikiem.

## Sprawdzenia

**Etap 1, 2026-12-22** (`node scripts/check.mjs`, Chrome bez okna, Intel UHD 620):
- dotyk, rysik, mysz, litera, spacja, strzałki ze spacją: po jednej akcji kaczka je (1-3 s);
- kl./s: 59 przy 1366x768, 39 przy 1920x1080, 60 przy 768x1024.

Nie sprawdzono: prawdziwego ekranu dotykowego i rysika, ignorowania dłoni, wielu palców
naraz, przeciągania. Raz w trakcie serii przeglądarka zgłosiła błędy shaderów (wygląda na
utratę kontekstu WebGL), a gra się nie wczytała; powtórka przeszła bez błędów.

**Etap 2, 2026-12-22:**
- brzeg z próbnym wypaleniem, docelowa woda, kaczor z sześcioma animacjami (samica gotowa,
  pojawi się w etapie 3);
- po jednej akcji kaczka je we wszystkich sześciu wariantach;
- kl./s: 59-60 przy 1366x768, 1920x1080 i 768x1024 (Chrome bez okna, limit 60). Przy
  wcześniejszych seriach tego dnia bywało 36-46, prawdopodobnie przez tryb zasilania laptopa;
- pierwsze wczytanie: ok. 20 MB.

Znane braki: w pionie dużo pustej ziemi na pierwszym planie; odbicie kaczki jest udawane
(ciemna plama). Test w przeglądarce bez okna zawieszał się po kilku przeładowaniach, dlatego
każdy scenariusz dostaje świeżą przeglądarkę.

**Etap 2, druga wersja, 2026-12-22** (otwarta woda zamiast stawu z brzegiem):
- po jednej akcji kaczka je we wszystkich sześciu wariantach;
- kl./s (Chrome bez okna, UHD 620, limit 60): 60 przy 1366x768 i 768x1024, 50 przy 1920x1080;
- pierwsze wczytanie ok. 7 MB.

Znane braki: liście lilii są płaskie; chmury i niebo są generowane, nie fotograficzne.

**Etap 3, 2026-12-22/23:**
- pięć kaczek (3 kaczory, 2 samice, różne wielkości i odcienie), sześć animacji, bez wpadania na siebie;
- dno i rośliny w pełnej jakości (`sh scripts/build_water.sh --final`);
- po jednej akcji kaczki jedzą we wszystkich sześciu wariantach;
- kl./s (Chrome bez okna, UHD 620, limit 60): 60 przy 1366x768, 1920x1080 i 768x1024;
  renderujemy najwyżej ok. 1,45 mln pikseli (bez limitu przy 1920x1080 było 28 kl./s).

Nie sprawdzono: płynności animacji w ruchu na oko, zwykłego okna przeglądarki, pracy na baterii.

**Etap 4, 2026-12-23:**
- 2 minuty losowego wejścia (676 akcji: klawisze, mysz, wiele palców, rysik, kółko, rogi): bez błędów,
  gra działa i dalej karmi (`FUZZ=1 node scripts/check.mjs`, Chrome bez okna);
- ustawienia rodzica: przytrzymaj prawy górny róg przez 3 s;
- poprawiona samica: tułów wypoziomowany, ogon nad wodą.

Nie sprawdzono: brzmienia i głośności (nikt tego nie odsłuchał), pełnego ekranu i blokady Esc
(tryb bez okna ich nie włącza), prawdziwego dotyku i rysika.

**Etap 5, 2026-12-23:**
- automatyczna jakość: poniżej 34 kl./s gra obniża rozdzielczość, częstość odbić i liczbę kaczek
  (sprawdzone testem logiki, na słabszym urządzeniu jeszcze nie);
- offline: zbudowana gra po pierwszym wejściu startuje przy wyłączonym serwerze (`OFFLINE=1`);
- `dist/` 7,7 MB (limit 40 MB); pierwsze wczytanie z localhost 2,4–3,0 s na UHD 620;
- kl./s (Chrome bez okna): 60 / 54–60 / 60 (1366x768, 1920x1080, 768x1024).

Zostało: test na prawdziwym tablecie z rysikiem (wykonuje użytkownik) i wybór hostingu HTTPS.

## Wersja 2.0 (2026-12-23)

- nowa scena: teren z kamieniami, mokre głazy, gałęzie, pień, trawy, przejrzysta woda z odbiciami
  i załamaniem, pływające i spadające liście, ujście u góry;
- 6 kaczek (4 kaczory, 2 samice; modele z wersji 1), odbicia, cienie i drobne kręgi przy kadłubach;
- po jednej akcji kaczki jedzą we wszystkich sześciu wariantach, testy logiki 11/11;
- kl./s (Chrome bez okna, UHD 620, limit 60): 60 przy 1366x768, 50 przy 1920x1080, 60 przy 768x1024;
- 2 minuty losowego wejścia (877 akcji) bez błędów. Pierwsza próba przerwała się, bo przeglądarka
  bez okna przestała odpowiadać na zdarzenia; powtórka przeszła, przyczyny nie ustalono;
- offline: zbudowana gra startuje przy wyłączonym serwerze; `dist/` 13 MB, wczytanie 2,6 s z localhost.

Nie sprawdzono: prawdziwego tabletu, dotyku i rysika, brzmienia, ruchu wody w zwykłym oknie na oko.

## Wersja 2.1 (2026-12-24)

Gałąź `wersja-2.1`, kopia w publicznym repozytorium `PeteNova/karmienie-kaczek` na GitHubie. Zawiera
wszystko od wersji 2.0 (lista w [CHANGES.md](CHANGES.md)). Scalona z `master`, tag `v2.1`.

Stan 2026-12-24: testy logiki 37/37, kl./s (Chrome bez okna, UHD 620) 54 przy 1366x768, 33 przy
1920x1080, 60 przy 768x1024.

Do sprawdzenia na oko w dłuższej grze:
- ślad „V” i środki pierścieni przy kaczkach (poprawione, nieocenione w dłuższej grze);
- otrzepywanie i zasięg odbić przy pochylaniu kamery.

Do sprawdzenia na tablecie: obracanie i pochylanie dwoma palcami, dotyk, rysik, dźwięk.

Odłożone: rozkładane skrzydła. W grze są wyłączone, a w pełni ruchoma kaczka powstaje jako osobny projekt.

## Wersja 2.2 (od 2026-12-25)

Gałąź `wersja-2.2`, jeszcze niewydana.
- w stawie jest 5 kaczek: 3 samice (ruchomy model z projektu `Duck Rig`) i 2 kaczory; dawna samica została tylko w warsztacie
  (`lab.html`) i nie jest już pobierana do gry offline;
- kształt złożonych skrzydeł liczony raz, przy wczytaniu: ok. 2 ms mniej na klatkę na UHD 620.

Stan 2026-12-25: testy 39/39, start bez serwera działa, wszystkie sposoby karmienia działają, kl./s (Edge bez
okna, pojedynczy pomiar) 51 przy 1366x768, 33 przy 1920x1080, 58 przy 768x1024.

Nie sprawdzono: prawdziwego tabletu, dotyku i rysika, dłuższej gry na oko.

## Po wydaniu: kolejne scenerie

Pomysły do decyzji: jezioro z pomostem, rzeczka na łące. Każda wymaga własnego dna i roślin.

## Tripo

W wersji 2.0 z Tripo pochodzą głazy, gałęzie i pień ([ASSETS.md](ASSETS.md)). Kaczek z Tripo nie
używamy (decyzja użytkownika). Kolejne generacje tylko za zgodą. Żeby
podmiana była prosta:
- modele są w GLB, w metrach, osią Y do góry, przodem w stronę +Z;
- animacje mają stałe nazwy: `swim`, `eat`, `dive`, `preen`, `shake`, `quack`;
- ścieżki, skala i mapowanie animacji są w `src/config/models.ts`.

Przed użyciem Tripo trzeba sprawdzić aktualne warunki licencji i koszty.
