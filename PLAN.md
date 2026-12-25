# Karmienie kaczek: plan wdrożenia

Spokojna gra 3D w przeglądarce dla dzieci w wieku 2-3 lat. Bez punktów, tekstu,
limitu czasu i przegranej. Dziecko rzuca karmę na staw, kaczki podpływają i jedzą.

## 1. Stan wyjściowy

| Element | Stan |
|---|---|
| Folder projektu | pusty, bez repozytorium git |
| Node / npm / git | 24.15 / 11.14 / 2.54, gotowe |
| Blender | 5.2, zainstalowany w `C:\Program Files\Blender Foundation\Blender 5.2` |
| Połączenie MCP z Blenderem | nie działa; skrypty uruchamiamy przez `blender --background --python` |
| ffmpeg | brak w PATH; potrzebny tylko, jeśli dźwięki będą wymagały konwersji |
| Karta graficzna | Intel UHD 620, zintegrowana i słaba |

Karta wpływa na dwie decyzje:
- światło wypalamy na procesorze (Cycles), więc próby robimy w niskiej
  rozdzielczości, a pełną dopiero na końcu;
- ten komputer jest dolną granicą wydajności: co najmniej 30 kl./s tutaj,
  60 kl./s na mocniejszym sprzęcie.

## 2. Decyzje

| Obszar | Wybór | Powód |
|---|---|---|
| Silnik | Three.js, Vite, TypeScript, WebGL 2 | jedna wersja na komputer i tablet |
| Kamera | stała, z minimalnym ruchem | dziecko się nie gubi, a szczegóły dajemy tylko tam, gdzie je widać |
| Otoczenie | lightmapy z Blendera (światło, cienie, AO) | realizm przy małym koszcie |
| Kaczki | dynamiczne, HDRI i miękki cień kontaktowy | pasują do wypalonej sceny |
| Woda | własny shader: fale, odbicie z mapy środowiska, kręgi | pełne odbicia lustrzane są za drogie dla UHD 620 |
| Modele i tekstury | GLB z Meshopt, KTX2 | małe pliki, szybkie wczytywanie |
| Offline | PWA z pamięcią podręczną | gra działa bez internetu |

**Zmiana 2026-12-22 (decyzja użytkownika):** zamiast stawu z brzegiem cała przestrzeń gry
to przejrzysta woda: widoczne dno z kamykami, odbicie nieba i chmur, rośliny i kamienie
wystające z wody. Zamiast lightmap brzegu: obraz dna i światło w wierzchołkach z Blendera.

**Zmiana 2026-12-23, wersja 2.0 (decyzje użytkownika):** scena odwzorowuje zdjęcie
`art/images/scene_2.jpeg`: kamieniste dno, brzegi, głazy, gałęzie i pień (część z Tripo),
6 kaczek (2 kaczory, 4 samice). Wymagania bez zmian: co najmniej 30 kl./s na UHD 620.

**Zmiana 2026-12-24 (decyzja użytkownika):** bez dalekiego brzegu i trawy, w głębi kadru
głęboka woda z odbiciami drzew; widok można obracać o 25 stopni w każdą stronę i pochylać w pionie.

**Zmiana 2026-12-25, wersja 2.2 (decyzja użytkownika):** 5 kaczek: 3 samice (ruchomy model) i 2 kaczory.

## 3. Sterowanie

Wszystkie urządzenia wywołują jedną akcję: `rzućKarmę(miejsce, ilość)`.

| Tryb | Działanie |
|---|---|
| Dotyk | stuknięcie rzuca, przeciąganie rozsypuje, wiele palców naraz, dłoń ignorowana |
| Rysik | jak dotyk, nacisk zmienia ilość karmy |
| Mysz | kliknięcie rzuca, przeciąganie rozsypuje, wiaderko z ziarnem w scenie; gwałtowniejszy ruch sypie więcej i szerzej |
| Klawiatura | dowolny zwykły klawisz karmi blisko kaczek; strzałki przesuwają cel, spacja rzuca |

Sprawdzone rozwiązania z branży:
- **Wspomaganie celowania:** rzut poza staw ląduje w najbliższym miejscu na wodzie.
- **Jeden przycisk:** sama spacja wystarcza do całej zabawy.
- **Tryb demonstracyjny:** po 20 s bezczynności ziarno wpada samo i pokazuje, co robić (domyślnie wyłączony, włącza rodzic).
- **Ograniczenie powtórzeń:** przytrzymany klawisz sypie równym tempem, bez zalewania sceny.
- **Blokada rodzicielska:** ustawienia po przytrzymaniu rogu ekranu przez 3 s.

## 4. Etapy

### Etap 0: Assety i szkielet
- Repozytorium git, Vite, struktura folderów, README, ASSETS i ROADMAP.
- Wyszukanie darmowych assetów, najlepiej CC0: kaczka, trzciny, drzewa, brzeg,
  HDRI, dźwięki. Miejsca startowe: Poly Haven, ambientCG, Sketchfab (filtr
  licencji), Freesound (filtr CC0).
- Lista z autorem, licencją, źródłem i rozmiarem do zatwierdzenia.

**Bramka:** zgoda użytkownika na pobranie plików.

### Etap 1: Grywalny prototyp
- Staw, jedna kaczka (na razie może być uproszczona), karma i kręgi na wodzie.
- Wszystkie cztery tryby sterowania.
- Zachowanie kaczki: pływanie, zauważenie karmy, podpłynięcie, jedzenie, radość.

**Bramka:** od wczytania do nakarmienia wystarcza jedna akcja w każdym trybie.

### Etap 2: Próba wyglądu
- Jedna docelowa kaczka, fragment brzegu z próbnym wypaleniem i docelowa woda.
- Ocena zrzutów ekranu i pomiar kl./s na UHD 620.

**Bramka:** użytkownik akceptuje wygląd, a gra trzyma 30 kl./s. Dopiero potem
powstaje reszta otoczenia.

### Etap 3: Pełna scena
- Kompletne otoczenie i końcowe wypalenie lightmap skryptem, który można powtórzyć.
- 4-6 kaczek z różnicami w wyglądzie, bez wpadania na siebie.
- Animacje: pływanie, jedzenie, nurkowanie, czyszczenie piór, otrzepywanie, kwakanie.

**Bramka:** kaczki wyglądają na część tej samej sceny.

### Etap 4: Dźwięk i odporność na dziecko
- Kwakanie, plusk i tło natury z ogranicznikiem głośności, po pierwszej interakcji.
- Pełny ekran, blokada przewijania, powiększania i menu kontekstowego.
- Tryb demonstracyjny, ustawienia dla rodzica.

**Bramka:** 2 minuty losowych klawiszy, kliknięć i dotknięć bez błędu i zawieszenia.

### Etap 5: Wydajność i wydanie
- Automatyczna jakość: rozdzielczość, szczegóły wody, liczba kaczek.
- PWA, test offline, wersja produkcyjna.
- Test na prawdziwym tablecie z rysikiem, wykonany przez użytkownika.

**Bramka:** spełnione kryteria z punktu 6.

## 5. Ryzyka

| Ryzyko | Postępowanie |
|---|---|
| Brak darmowej, realistycznej kaczki z animacjami | wziąć dobry model statyczny, dodać szkielet i animacje w Blenderze; sprawdzić to jako pierwsze |
| Za słaba karta graficzna | najpierw uprościć otoczenie i wodę, kaczki na końcu |
| Długie wypalanie na procesorze | próby w niskiej rozdzielczości, odszumianie, mało lightmap |
| Kaczki odcinają się od tła | to samo HDRI w Blenderze i w grze, wspólna korekcja barw |
| Skróty systemowe (np. klawisz Windows) | przeglądarka ich nie zablokuje; README opisze tryb kiosku i dostęp nadzorowany |

## 6. Kryteria odbioru

- Każdy tryb sterowania osobno wystarcza do pełnej zabawy.
- Reakcja na działanie dziecka w czasie do 0,1 s.
- Co najmniej 30 kl./s na UHD 620 i na przeciętnym tablecie.
- Otoczenie ma wypalone światło, a kaczki do niego pasują.
- Pierwsze wczytanie do 40 MB, potem gra działa offline.
- Każdy asset ma w ASSETS.md potwierdzoną darmową licencję.
- Zapisano, co sprawdzono na prawdziwym urządzeniu, a co tylko w emulacji.

## 7. Tripo

Od wersji 2.0 Tripo służy do elementów otoczenia; każda generacja za zgodą użytkownika. Żeby
podmiana była prosta:
- modele są w GLB, w metrach, osią Y do góry, przodem w stronę +Z;
- animacje mają stałe nazwy: `swim`, `eat`, `dive`, `preen`, `shake`, `quack`;
- ścieżki, skala i mapowanie animacji są w jednym pliku konfiguracyjnym.

Przed publicznym wydaniem trzeba sprawdzić aktualne warunki licencji Tripo.
