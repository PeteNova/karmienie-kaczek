# Anatomia ruchomej kaczki: plecy i bryła ciała

Przebudowa ruchomej samicy krzyżówki (`D:\PROJECTS\Games\Duck Rig`) tak, żeby ciało wyglądało jak u prawdziwej
kaczki w każdej chwili ruchu, a nie tylko w pozach końcowych. Zaczynamy od pleców i różnicy bryły między skrzydłami
złożonymi i rozłożonymi, a docelowo powstaje nowy tułów i całe widoczne ciało poruszające się jak u żywego ptaka.

## Stan dzisiejszy

- 52 kości, z tego cały tułów to jedna (`body`), a na plecach jest po jednym punkcie łopatki na stronę.
- Tułów ma dwa kształty (`pos`, `pos_open` w `tools/torso.py`). Różnią się o ok. 1 cm przy piersi, pasze i boku,
  a linia grzbietu celowo stoi w miejscu. Od tyłu szerokość ciała jest prawie taka sama w obu pozach.
- Z tyłu kuper opada stromo, bez wyraźnego przejścia w nasadę ogona.
- Tułów pochodzi z siatki v1, w której skrzydła były namalowane na bokach i zostały wygładzone.

## Koncept

**Zasada: sztywny tułów, ruchome to, co na nim leży.** Kręgosłup ptaka w obrębie tułowia prawie się nie zgina.
Zmianę bryły robią łopatki, barki, mięśnie piersiowe i płaty piór. Nowe punkty trafiają więc tam,
a nie w „gnący się” grzbiet.

**Dwie warstwy.** Pod spodem smukły tułów, taki jak widać przy skrzydłach w górze. Na nim osobne, ruchome płaty:
pióra barkowe, najbliższe ciału pióra skrzydła, pióra boku. Złożona kaczka jest szeroka i zaokrąglona, bo skrzydła i pióra
leżą na tułowiu. Po rozłożeniu odjeżdżają razem ze skrzydłem i zostaje węższy grzbiet z widocznym kuprem.

**Nowe punkty szkieletu** (liczby wstępne, ok. 17 nowych, razem ok. 70):

| Miejsce | Punkty | Co robią |
|---|---|---|
| Łopatka | 2 na stronę zamiast 1 | ślizga się wzdłuż żeber i obraca, gdy ramię się unosi |
| Pióra barkowe | 3 na stronę | płat rozciąga się od grzbietu na skrzydło i wraca bez zapadania |
| Pierś i pacha | 1 na stronę | napina się przy uderzeniu w dół, pod skrzydłem powstaje wgłębienie |
| Bok | 2 na stronę | pióra boku przykrywają złożone skrzydło i opadają, gdy się wysuwa |
| Oś ciała | 3 | nasada szyi, kuper i nasada ogona: łagodne przejścia zamiast ścianki |

**Dwa etapy.**
1. Obecna siatka: nowe punkty i ruchome płaty, mocniejsza różnica bryły, poprawne `rozkladanie`. To także próba,
   czy układ punktów działa.
2. Nowy tułów zbudowany od podstaw według prawdziwych proporcji, z tym samym układem punktów. Potem reszta ciała:
   szyja, ogon i nogi włączone w ruch oraz przeniesienie pozostałych animacji.

**Kolejność ruchów.** Najpierw czyste rozłożenie i złożenie skrzydeł. Dopiero po akceptacji wstawanie z machaniem,
czyszczenie piór i pływanie.

**Wzorzec.** O bryle i ruchu decydują prawdziwe zdjęcia i filmy samic oraz ryciny szkieletu ptaka. Obrazy AI z `ref/img`
zostają tylko źródłem tekstury piór.

**Kryterium.** Model obok prawdziwego zdjęcia w tej samej pozie i ujęciu (góra, tył, bok, przód), dla pozy złożonej,
rozłożonej i co najmniej trzech pośrednich. Do tego zmierzone proporcje: szerokość i wysokość ciała, szerokość grzbietu
między skrzydłami, długość kupra. Na końcu akceptacja użytkownika.

**Wersje.** Model wzorcowy powstaje w Duck Rig bez oszczędzania na punktach. Do gry trafia najpierw wersja lekka
o tym samym kształcie, a docelowo pełna.

## Decyzje

- Najpierw bryła i nowe punkty na obecnej siatce, docelowo nowy tułów.
- Zakres docelowy: całe ciało widoczne z zewnątrz, bez wnętrza.
- Wzór: prawdziwe zdjęcia i filmy oraz ryciny szkieletu.
- Do gry lekka wersja, w przyszłości pełna.
- Pierwszy ruch: `rozkladanie`.
- Ocena: porównanie ze zdjęciami, pomiary, akceptacja użytkownika.
- Wcześniejsze ustalenia zostają (długość skrzydła, stała szerokość szyi, granica piór barkowych nad lusterkiem,
  wspólny układ piór na grzbiecie). Gdy zdjęcia im przeczą: porównanie i pytanie przed zmianą.
- Pobieranie zdjęć i rycin na wolnej licencji: najpierw lista ze źródłem, licencją i rozmiarem, potem zgoda.

## Założenia

- Chodzi o samicę z Duck Rig; kaczory i samica v1 w grze bez zmian.
- Skrzydło zostaje jednym płatem, bez osobnych lotek.
- W grze nadal co najmniej 30 kl./s na karcie użytkownika.
- Nazwy animacji używane przez grę się nie zmieniają.
- Duck Rig nie ma gita, więc przed startem powstaje kopia `tools`, `web` i `out`.
- Sztywność tułowia i praca łopatki to wiedza ogólna; do potwierdzenia na rycinach i filmach przed budową.

## Otwarte pytania i ryzyka

- **Proporcje w liczbach.** Nie wiemy jeszcze, o ile węższy jest grzbiet prawdziwej samicy z otwartymi skrzydłami.
  Bez tego pomiaru nie da się ustalić kształtu docelowego.
- **Mało ujęć z góry i z tyłu.** Prawdziwe zdjęcia są głównie z przodu i z boku; połowę ruchu być może pokażą tylko klatki filmu.
- **Szwy.** Tułów, łącznik, łatka barkowa i skrzydło muszą zmieniać się w tej samej chwili. Każdy nowy punkt to nowe
  miejsce na szparę, najczęściej w połowie ruchu.
- **Ustalenia kontra zdjęcia.** Węższy grzbiet może ruszyć granicę piór nad lusterkiem albo wspólny układ piór.
- **Nowy tułów** wymaga ponownego dopasowania szyi, głowy i animacji z v1.
- **Płynność.** Pełna wersja w grze zależy od pomiaru; obecnie w grze są trzy takie samice.

## Non-goals

- Kości i mięśnie pod piórami jako osobne, widoczne modele.
- Zmiany kaczorów, wody i sceny w grze.
- Nowe generacje w Tripo.
- Nowe rodzaje ruchu (np. lot), dopóki obecne nie są poprawne.
