# Plan wdrożenia: anatomia ruchomej kaczki

Koncept: [anatomia-kaczki.md](anatomia-kaczki.md). Ścieżki bez folderu dotyczą `D:\PROJECTS\Games\Duck Rig`.
Nie przechodzimy do następnego etapu, dopóki warunek „gotowe” nie jest spełniony.

## 0. Zabezpieczenie i punkt odniesienia

- **Cel:** móc wrócić do dzisiejszej wersji i porównać z nią zmiany.
- **Kroki:** kopia `tools`, `web`, `data`, `out` do datowanego folderu; próbna przebudowa bez zmian (`build.py`, `gra.py`);
  zrzuty pozy złożonej, rozłożonej i trzech pośrednich z pięciu stron.
- **Gotowe:** przebudowa odtwarza obecny model, a zrzuty „przed” są zapisane.

## 1. Prawdziwe wzorce i pomiary

- **Cel:** zamienić „jak prawdziwa kaczka” na liczby.
- **Kroki:**
  1. Lista zdjęć, klatek i rycin: źródło, licencja, rozmiar, co pokazują. **Bloker: zgoda użytkownika na pobranie.**
  2. Zapis w `ref/prawdziwe/` z plikiem źródeł. Filmy bez wolnej licencji tylko do oglądania.
  3. Pomiar względem długości ciała: szerokość i wysokość tułowia, szerokość grzbietu między skrzydłami, długość i spadek
     kupra, położenie barku i łopatki, osobno dla skrzydeł złożonych i rozłożonych.
  4. Potwierdzenie na rycinach i filmach: sztywny tułów i zakres ruchu łopatki.
- **Pliki:** `ref/prawdziwe/`, nowy `data/proporcje.json`, `README.md`.
- **Gotowe:** każda proporcja ma wartość, źródło i rozrzut, a tabela pokazuje różnicę wobec obecnego modelu.
  **Bloker dla etapów 2–6:** brak pewnych ujęć z góry lub z tyłu oznacza zakres zamiast liczby i pytanie do użytkownika.

## 2. Narzędzie do porównań

- **Cel:** oceniać kształt tak samo po każdej zmianie.
- **Kroki:** skrypt mierzący proporcje z GLB w dowolnej klatce; w podglądzie model obok zdjęcia z tej samej strony;
  test szczelin rozszerzony na wszystkie szwy i klatki.
- **Pliki:** nowy `tools/proporcje.py`, `tools/odstep.py`, `web/viewer.js`.
- **Gotowe:** jedno polecenie daje tabelę „model / prawdziwa kaczka” i największą szczelinę w całym ruchu.

## 3. Nowe punkty szkieletu

- **Cel:** układ ok. 17 nowych punktów bez zmiany wyglądu.
- **Kroki:** druga kość łopatki, trzy punkty piór barkowych, pierś z pachą i dwa punkty boku na każdą stronę; trzy punkty osi
  (nasada szyi, kuper, nasada ogona); wagi z łagodnym przejściem; punkty widoczne i numerowane w podglądzie.
- **Pliki:** `tools/build.py`, `tools/rig.py` (`Scapular`), `tools/torso.py`, `tools/v1.py`, `web/viewer.js`.
- **Gotowe:** w spoczynku model wygląda jak „przed”, każdy punkt rusza właściwym miejscem, wszystkie 11 animacji działa.

## 4. Smukły tułów i ruchome płaty

- **Cel:** prawdziwa różnica bryły na obecnej siatce.
- **Kroki:** `pos_open` według pomiarów: węższy grzbiet, widoczny kuper, pacha i napięta pierś; łatka barkowa i pióra boku
  prowadzone nowymi punktami; łagodne przejście kupra w ogon w obu pozach.
- **Pliki:** `tools/torso.py`, `tools/rig.py`, `tools/shoulder.py`, `tools/barkowe.py`.
- **Gotowe:** proporcje obu póz mieszczą się w rozrzucie z etapu 1, brak dziur na zielonym tle. Jeśli pomiar przeczy
  wcześniejszym ustaleniom o wyglądzie: porównanie i pytanie, bez zmiany na własną rękę.

## 5. Poprawne rozkładanie

- **Cel:** dobra anatomia także w połowie ruchu.
- **Kroki:** łopatka rusza razem z ramieniem, pióra barkowe i boku ustępują, zanim wysunie się lusterko; składanie w odwrotnej
  kolejności; w razie potrzeby kształty korygujące w połowie drogi.
- **Pliki:** `tools/unfold.py`, `tools/build.py`.
- **Gotowe:** plansza pięciu póz obok prawdziwych zdjęć i film `rozkladanie`; **akceptacja użytkownika**.

## 6. Pozostałe ruchy i lekka wersja do gry

- **Cel:** nowe plecy w grze.
- **Kroki:** kolejno `wstawanie`, czyszczenie pod skrzydłem, pływanie i jedzenie; w `gra.py` mniej punktów i trójkątów przy tym
  samym kształcie; podmiana pliku w grze i pomiar na przemian ze starą wersją, po kilka razy.
- **Pliki:** `tools/wstawanie.py`, `tools/podskrzydlo.py`, `tools/gra.py`; w grze `public/assets/duck_rigged.glb`, ew. `src/scene/duck.ts`.
- **Gotowe:** testy gry przechodzą, co najmniej 30 kl./s, użytkownik akceptuje wygląd w grze.
  Publikacja (push na `master`) tylko na prośbę.

## 7. Nowy tułów od podstaw

- **Cel:** ciało bez śladów siatki v1.
- **Kroki:** nowa siatka tułowia z przekrojów z etapu 1, z gęstszą siatką przy barkach i kuprze; ten sam układ punktów;
  dopasowanie szyi, głowy, nóg i ogona; przeniesienie tekstur i animacji.
- **Pliki:** nowy moduł obok `tools/torso.py` (stary zostaje do porównań), `tools/v1.py`, `tools/build.py`.
- **Gotowe:** wynik nie gorszy od etapu 6 w każdej proporcji i animacji; akceptacja użytkownika.

## 8. Całe ciało i pełna wersja w grze

- **Cel:** wszystkie widoczne części poruszają się razem.
- **Kroki:** szyja, ogon i nogi reagują na ruch skrzydeł i tułowia; aktualizacja `METODA.md` i `README.md`;
  próba pełnej wersji w grze.
- **Gotowe:** akceptacja całego ruchu. Pełna wersja wchodzi do gry tylko przy co najmniej 30 kl./s; inaczej zostaje lekka.

## Ryzyka

- Szpary na szwach w połowie ruchu: po każdej zmianie test z etapu 2.
- Węższy tułów odsłoni miejsca bez dobrej tekstury, głównie kuper i boki pod skrzydłem.
- Etap 7 może unieważnić część strojenia z etapu 4, dlatego układ punktów i pomiary są wspólne dla obu.

## Do rozstrzygnięcia przed startem

1. Zgoda na pobranie wzorców, po przedstawieniu listy (blokuje pomiary z etapu 1).
2. Po etapie 1: co robić, jeśli prawdziwe proporcje przeczą wcześniejszym ustaleniom o wyglądzie.
