# Kadłub samicy przy machaniu skrzydłami

Ruchoma samica (projekt `D:\PROJECTS\Games\Duck Rig`), która podrywa się na wodzie i macha skrzydłami, ma wyglądać
jak ptak wchodzący w fazę lotu. Kadłub nie zawisa w jednym punkcie: przez całe machanie idzie w górę, a jego kształt
reaguje na siłę skrzydeł i ciężar ciała.

## Stan wdrożenia (2026-12-25, bez commita)

Zrobione w grze i w Duck Rig:

- Gra losuje przy każdym podrywaniu się 2–6 uderzeń, nigdy dwa razy z rzędu tyle samo, tempo ±8% i wysokość od −1,5 do +1 cm (`src/game/rise.ts`).
- Plecy idą w górę do ostatniego uderzenia, bez postoju.
- Kadłub wydłuża się o 8%, cieńczeje o 10% i poszerza o 3% (przy 4 uderzeniach), z lekkim pulsem. To wartości próbne.

| Uderzenia | 2 | 3 | 4 | 5 | 6 |
|---|---|---|---|---|---|
| Najwyższy punkt (s) | 0,92 | 1,24 | 1,46 | 1,68 | 1,90 |
| Wysokość tułowia (cm) | 5,9 | 7,9 | 9,9 | 10,7 | 11,4 |
| Spód tułowia pod taflą (cm) | 3,8 | 3,3 | 2,3 | 1,7 | 1,2 |

Pomiar na `Duck Rig/out/duck_game.glb`, w skali modelu, przy tafli na wysokości 0 i bez losowej poprawki wysokości.

- Brzuch z podbrzuszem spłaszcza się do prostej linii, a środkiem klatki biegnie minimalna bruzda (5 mm, `Duck Rig/tools/napiecie.py`).

- Masa kadłuba przy podnoszeniu opada i rozkłada się na długość ciała (użytkownik, 2026-12-25): dół tułowia pełniejszy, pierś szczuplejsza.

Zostało: pomiar wydłużenia na zdjęciach i ocena użytkownika w ruchu.

**Porównanie ze wzorem z boku** (klatki filmu od użytkownika, samica na wodzie): linia brzucha 25–26° od pionu, w modelu 23° (przed zmianami 34°),
odchyłka od prostej 3% długości (przed zmianą 5%). Różnice, które zostały: na wzorze widać tylko skrawek nóg tuż nad wodą, a w grze nogi są
wyraźnie dłuższe; ogon na wzorze leży płasko na wodzie, a w modelu zwisa pod taflę.

## Stan przed zmianą

Odczytane z `tools/wstawanie.py` (wersja na wodę) przed wdrożeniem:

- Machanie to 4 uderzenia, od 0,17 s do ok. 1,61 s. Skrzydła wracają, a kaczka zaczyna siadać od ok. 1,41 s.
- Główna część prostowania i podnoszenia kończy się po ok. 0,8–0,9 s. Potem, do początku siadania, kadłub prawie stoi:
  między 0,8 a 1,4 s tułów podnosi się tylko o ok. 3 mm (pomiar na `out/duck_game.glb`).
- Tułów odchyla się o 62°, wynurza o ok. 9,5 cm (w skali modelu) i kołysze na boki o ok. 2°.
- Kształt tułowia zmienia się między skrzydłami złożonymi i rozłożonymi, ale nie od siły uderzeń. Pionowej bruzdy nie ma.
- W najwyższym punkcie spód tułowia jest ok. 28 mm pod taflą, a koniec ogona ok. 105 mm (przy tafli na wysokości 0 w modelu).

## Koncept

**Tor ruchu.** Plecy idą jednym łukiem w górę i do tyłu, od pierwszego do ostatniego uderzenia. Każde uderzenie do przodu
dokłada wysokości i odchylenia. Przy powrocie skrzydeł wznoszenie zwalnia, ale się nie zatrzymuje.
Najwyższy punkt wypada przy ostatnim uderzeniu i od razu przechodzi w siadanie, bez postoju.

**Wysokość.** Za każdym razem inna: im więcej uderzeń, tym wyżej kaczka się wznosi i tym mocniej prostuje. Kuper zostaje przy wodzie,
stopy też, a kaczka się od niej nie odrywa.

**Rotacja.** Główny obrót to odchylanie kadłuba, które prowadzi plecy w górę i do tyłu, z lekkim pochyleniem w rytmie uderzeń.
Mały przechył na boki zostaje jako dodatek. Kaczka nie skręca się wokół pionowej osi.

**Kształt ciała.** Razem z unoszeniem:

- cały kadłub się wydłuża i smukleje,
- pierś z brzuchem się spłaszcza,
- każde uderzenie delikatnie to wzmacnia, a przy powrocie skrzydeł ciało lekko oddaje,
- przy siadaniu kształt płynnie wraca do okrągłego.

**Bruzda.** Minimalna, tylko środkiem klatki (użytkownik, 2026-12-25). Najmocniejsza jest przy uderzeniu do przodu, a po złożeniu skrzydeł znika.
Niżej nie ma bruzdy: brzuch i podbrzusze się spłaszczają.

**Kryterium.**

- Na wykresie wysokości i odchylenia nie ma postoju między pierwszym a ostatnim uderzeniem.
- Kolejne podrywania się różnią się liczbą uderzeń i wysokością, a stopy zawsze sięgają tafli.
- Kształt w kilku chwilach ruchu zgadza się z prawdziwymi zdjęciami i klatkami filmu w tym samym ujęciu.
- Bruzda jest ledwo zauważalna, a brzuch od piersi do nóg prawie prosty.
- Na końcu akceptacja użytkownika.

**Referencje z Nano Banana 3.** Prompty są w [kadlub-przy-machaniu-prompty.md](kadlub-przy-machaniu-prompty.md):
plansze z wymiarami (spoczynek, najwyższy punkt, porównanie, bruzda) i arkusze klatek w sześciu rzutach, z których powstają GIF-y.
Pokazują zamierzony kształt i ruch. Nie są dowodem anatomicznym ani źródłem wymiarów: liczby wpisujemy do promptu,
a model graficzny może narysować je niedokładnie.

## Decyzje

- Wysokość, liczba uderzeń i tempo są za każdym razem trochę inne (użytkownik, 2026-12-25). Zastępuje to wcześniejszy wybór
  „cały kadłub nad wodą”.
- Najważniejszy jest ruch pleców w górę i do tyłu.
- Kształt narasta z unoszeniem i lekko pulsuje z uderzeniami.
- Bruzda jest minimalna i biegnie środkiem klatki, a brzuch z podbrzuszem się spłaszcza.
- Wielkości ustalamy z pomiaru na prawdziwych zdjęciach i filmach krzyżówek. Gdy przeczą opisowi: porównanie i decyzja użytkownika.
- Powstają referencje z Nano Banana 3: plansze z wymiarami i GIF-y z rzutami.
- Taka praca ciała obowiązuje wszędzie, gdzie ruch jej wymaga. Dziś to jeden ruch: podrywanie się z machaniem.

## Założenia

- Ten sam ruch gra odtwarza w dwóch miejscach: jako samo machanie (`flap`) i z późniejszym dziobaniem pleców (`stretch`).
  Oba powstają z jednego kodu, więc zmienią się razem.
- Wersja lądowa w podglądzie dostaje ten sam kształt ciała, ale stopy stoją na ziemi.
- Zostają wcześniejsze ustalenia: jeden płynny łuk, skrzydła bez zmian, szyja o stałej szerokości, brak przenikania.
- Kaczory zostają bez zmian.
- „Nano Banana 3” tworzy tylko obrazy nieruchome, więc GIF-y składamy sami z wygenerowanych klatek.
- Pobieranie nowych zdjęć i filmów tylko za zgodą.

## Otwarte pytania i ryzyka

- **Wielkość odkształceń.** O ile ciało się wydłuża i spłaszcza oraz jak głęboka jest bruzda, będzie wiadomo dopiero po pomiarze.
  Na zdjęciu 09
  (przód, na wodzie) tułów jest wyraźnie smukły i wydłużony, ale bruzdy nie widać, prawdopodobnie przez pióra.
- **Sztywny tułów.** Koncept `anatomia-kaczki.md` zakłada, że kręgosłup w tułowiu prawie się nie zgina. Wydłużenie powinno więc
  wynikać głównie z mięśni, piór, piersi i kupra, a nie z rozciągania całej bryły.
- **Wysokość.** Nawet przy 6 uderzeniach spód tułowia zostaje tuż pod taflą. Zgadza się to z prawdziwymi zdjęciami machających
  krzyżówek (01, 02, 09, 10 w `ref/prawdziwe`), na których kuper jest w wodzie.
- **Zasięg nóg.** Przy wysokim wznoszeniu gra wydłuża nogi do 1,25 raza, żeby stopy sięgały tafli. Trzeba ocenić na oko, czy tego nie widać.
- **Siadanie.** Kaczka opada z większej wysokości w tym samym czasie, więc ruch może wyglądać na zbyt szybki.
- **Szwy i tekstura.** Zmiana tułowia może otworzyć szpary przy barkach i skrzydłach albo rozciągnąć wzór piór na piersi.
- **Czytelność bruzdy.** Przy obniżonej rozdzielczości na słabej karcie płytkie wgłębienie może zniknąć.
- **Koszt.** Dodatkowy kształt trzeba dodać do trzech samic; po zmianie potrzebny jest pomiar kl./s.
- **Obrazy AI jako wzór.** Bruzda na obrazie z promptu nie potwierdza, że istnieje u żywej kaczki: model rysuje to, o co prosimy.

## Non-goals

- Prawdziwy lot, odrywanie się od wody i lądowanie z pluskiem.
- Skręcanie kaczki w inną stronę podczas machania.
- Przebudowa skrzydeł, szyi i pozostałych animacji.
- Zmiany kaczorów, wody i sceny.
