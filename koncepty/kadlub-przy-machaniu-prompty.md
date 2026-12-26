# Prompty do Nano Banana 3: kadłub przy machaniu

Referencje do konceptu [kadlub-przy-machaniu.md](kadlub-przy-machaniu.md). Każdy prompt jest kompletny: wklej cały blok.
Prompty są po angielsku. Nie były jeszcze wypróbowane.

W grze liczba uderzeń (2–6) i wysokość są losowe. Referencje pokazują środkową odmianę, z 4 uderzeniami.

## Jak używać

1. Zacznij od promptu 1. Najlepszy wynik zapisz i dołączaj jako obraz wzorcowy do wszystkich następnych.
2. Dołącz też render samicy z podglądu Duck Rig oraz zdjęcia `09_przod_na_wodzie.jpg` i `10_piers_nasada.jpg` z `Duck Rig/ref/prawdziwe`.
   Wysyłasz je wtedy do Google; zdjęcia są na licencji CC BY-SA, autorzy są w `ZRODLA.md`.
3. Plansze z wymiarami: rozdzielczość 2K, format 16:9. Arkusze klatek: 16:9, 2K, a potem powiększenie do 4K.
4. Wyniki zapisuj w `Duck Rig/ref/nanobanana/` pod nazwami podanymi przy promptach.
5. Nano Banana 3 daje tylko obrazy nieruchome. GIF powstaje z arkusza: pociąć na 8 klatek, wyrównać do linii wody, złożyć.

## Skąd są wymiary

| Wymiar | Spoczynek | Najwyższy punkt | Źródło |
|---|---|---|---|
| Długość tułowia | 334 mm | 361 mm | pomiar modelu / **próbnie** +8% |
| Szerokość tułowia | 212 mm | 218 mm | pomiar modelu / **próbnie** +3% |
| Grubość pierś–grzbiet | 216 mm | 194 mm | pomiar modelu / **próbnie** −10% |
| Głębokość bruzdy | 0 mm | 5 mm | **próbnie** |
| Odchylenie tułowia | 0° | 62° | animacja z 4 uderzeniami |

Spoczynek to obrys tułowia obecnego modelu, bez szyi i głowy, więc nie są to wymiary żywej kaczki. Wartości „próbnie” są już
w modelu gry (oprócz bruzdy), dobrane tak, żeby objętość ciała prawie się nie zmieniła. Po pomiarze zdjęć trzeba je poprawić tu i w promptach.

**Nie mierz niczego z wygenerowanych obrazów.** Podpis „361 mm” nie znaczy, że linia ma właściwą długość.
Pewne wymiary nanosi dopiero program na render modelu.

## Plansze z wymiarami

### 1. Spoczynek, pięć rzutów (`01_spoczynek.png`)

```text
Create an orthographic turnaround sheet of a floating mallard hen at rest, wings folded.

Subject: one adult FEMALE mallard (Anas platyrhynchos), hen plumage: mottled warm brown, buff head with dark eye stripe and dark crown, orange-brown bill with dark centre, blue speculum bordered white, white underwing. Not a drake: no green head, no white collar, no curled tail feathers.
Style: realistic scientific reference, photographic feather detail, even soft studio light, plain light grey background (#D9D9DB). Orthographic projection, no perspective, no lens distortion.
Anatomy: exactly two wings, two legs, one head. The wing is one continuous surface of overlapping feathers. Neck of even width flowing smoothly into the breast, no bottle shape. The spine inside the trunk stays almost rigid; shape change comes from muscles, breast, belly, rump and feathers.

Layout: five views of the same bird at the same scale, aligned on common guide lines: LEFT SIDE, FRONT, BACK in the top row; TOP, BOTTOM in the bottom row. Trunk horizontal, body rounded and full, tail closed. No water drawn.

Technical drawing layer: thin dark dimension lines with end ticks, placed outside the bird, small clean sans-serif labels. Write ONLY the labels listed below, exactly as spelled, each one once. No other text, no logo.

Labels: "334 mm" trunk length, from the front of the breast to the rump, in the side view. "216 mm" trunk depth from breast to back, in the side view. "212 mm" trunk width, in the front view. View names: "SIDE", "FRONT", "BACK", "TOP", "BOTTOM".
```

### 2. Najwyższy punkt, pięć rzutów (`02_szczyt.png`)

```text
Create an orthographic turnaround sheet of the SAME mallard hen as in the attached reference, at the highest point of a wing-flapping rise from the water.

Subject: one adult FEMALE mallard (Anas platyrhynchos), hen plumage: mottled warm brown, buff head with dark eye stripe and dark crown, orange-brown bill with dark centre, blue speculum bordered white, white underwing. Not a drake: no green head, no white collar, no curled tail feathers.
Style: realistic scientific reference, photographic feather detail, even soft studio light, plain light grey background (#D9D9DB). Orthographic projection, no perspective, no lens distortion.
Anatomy: exactly two wings, two legs, one head. The wing is one continuous surface of overlapping feathers. Neck of even width flowing smoothly into the breast, no bottle shape. The spine inside the trunk stays almost rigid; shape change comes from muscles, breast, belly, rump and feathers.

Body state at the highest point: trunk pitched 62 degrees back from horizontal, back raised up and backward, neck reaching up, head level and looking forward. The whole trunk is longer and slimmer than at rest; breast and belly are flattened front to back. A minimal, very shallow vertical groove runs along the midline of the breast only, barely visible as a faint shadow under the feathers. Below it the belly and lower belly are flat: in side view a nearly straight line runs from the full breast down to the legs. Not a cut, not a cleavage, no hard edges, feathers stay continuous across it.

Wings: fully open, swept forward at the end of the downstroke, primaries spread. Water: a thin horizontal line. The tail and the lowest part of the rump are just below it, the rest of the trunk is above it. Legs: reaching down in front of the rump, webbed feet just below the line.

Layout: five views at the same scale, aligned on common guide lines: LEFT SIDE, FRONT, BACK in the top row; seen from ABOVE and seen from BELOW in the bottom row.

Technical drawing layer: thin dark dimension lines with end ticks, placed outside the bird, small clean sans-serif labels. Write ONLY the labels listed below, exactly as spelled, each one once. No other text, no logo.

Labels: "361 mm" trunk length measured along the tilted trunk axis, side view. "194 mm" trunk depth measured perpendicular to that axis, side view. "218 mm" trunk width, front view. "62°" angle between trunk axis and water line, side view. View names: "SIDE", "FRONT", "BACK", "TOP", "BOTTOM".
```

### 3. Porównanie kształtu (`03_porownanie.png`)

```text
Create a side-by-side body shape comparison of the SAME mallard hen as in the attached reference. Wings and legs are omitted and shown only as faint outlines, so the trunk is fully visible.

Subject: one adult FEMALE mallard (Anas platyrhynchos), hen plumage: mottled warm brown, buff head with dark eye stripe and dark crown, orange-brown bill with dark centre, blue speculum bordered white, white underwing. Not a drake: no green head, no white collar, no curled tail feathers.
Style: realistic scientific reference, photographic feather detail, even soft studio light, plain light grey background (#D9D9DB). Orthographic projection, no perspective, no lens distortion.
Anatomy: exactly two wings, two legs, one head. The wing is one continuous surface of overlapping feathers. Neck of even width flowing smoothly into the breast, no bottle shape. The spine inside the trunk stays almost rigid; shape change comes from muscles, breast, belly, rump and feathers.

Left half: trunk AT REST, rounded and full. Right half: trunk STRETCHED during flapping, about 8% longer, 10% thinner from breast to back, 3% wider. Both trunks are drawn upright, at the same scale, resting on the same base line. Each half shows a side view and a front view. Over the stretched trunk, draw the rest outline as a thin dashed line.

The difference is subtle and natural, like a living bird tensing its muscles, not like rubber.

Technical drawing layer: thin dark dimension lines with end ticks, placed outside the bird, small clean sans-serif labels. Write ONLY the labels listed below, exactly as spelled, each one once. No other text, no logo.

Labels: "REST", "STRETCHED", "334 mm", "361 mm" for length; "216 mm", "194 mm" for depth; "212 mm", "218 mm" for width.
```

### 4. Bruzda i przekrój (`04_bruzda.png`)

```text
Create an anatomical close-up plate of the front of the SAME mallard hen as in the attached reference, at the highest point of a wing-flapping rise.

Subject: one adult FEMALE mallard (Anas platyrhynchos), hen plumage: mottled warm brown, buff head with dark eye stripe and dark crown, orange-brown bill with dark centre, blue speculum bordered white, white underwing. Not a drake: no green head, no white collar, no curled tail feathers.
Style: realistic scientific reference, photographic feather detail, even soft studio light, plain light grey background (#D9D9DB). Orthographic projection, no perspective, no lens distortion.
Anatomy: exactly two wings, two legs, one head. The wing is one continuous surface of overlapping feathers. Neck of even width flowing smoothly into the breast, no bottle shape. The spine inside the trunk stays almost rigid; shape change comes from muscles, breast, belly, rump and feathers.

Body state at the highest point: trunk pitched 62 degrees back from horizontal, back raised up and backward, neck reaching up, head level and looking forward. The whole trunk is longer and slimmer than at rest; breast and belly are flattened front to back. A minimal, very shallow vertical groove runs along the midline of the breast only, barely visible as a faint shadow under the feathers. Below it the belly and lower belly are flat: in side view a nearly straight line runs from the full breast down to the legs. Not a cut, not a cleavage, no hard edges, feathers stay continuous across it.

Layout: left, a large front view of the breast and belly, lit softly from the upper left so the groove reads as a gentle shadow. Right, two horizontal cross-sections of the trunk outline at mid-breast, one above the other: the rest shape, evenly convex at the front; the tensed shape, flatter, with a shallow dip at the midline.

Technical drawing layer: thin dark dimension lines with end ticks, placed outside the bird, small clean sans-serif labels. Write ONLY the labels listed below, exactly as spelled, each one once. No other text, no logo.

Labels: "REST", "TENSED", "5 mm" for the depth of the dip.
```

## Arkusze klatek do GIF-ów

Te same 8 chwil w każdym rzucie, więc GIF-y można odtwarzać obok siebie. Czas klatek według animacji z 4 uderzeniami:

| Klatka | 1 | 2 | 3 | 4 | 5 | 6 | 7 | 8 |
|---|---|---|---|---|---|---|---|---|
| Czas (s) | 0,00 | 0,44 | 0,65 | 0,82 | 0,98 | 1,08 | 1,46 | 2,00 |
| Jak długo ją pokazać (ms) | 440 | 210 | 170 | 160 | 100 | 380 | 540 | 500 |

### 5. Bok (`05_bok.png` → `05_bok.gif`)

```text
Create an animation sprite sheet of the SAME mallard hen as in the attached reference, rising from calm water while flapping her wings, then settling again.

Camera for ALL eight cells: LEFT SIDE view, camera exactly perpendicular to the body, bird facing left.

Subject: one adult FEMALE mallard (Anas platyrhynchos), hen plumage: mottled warm brown, buff head with dark eye stripe and dark crown, orange-brown bill with dark centre, blue speculum bordered white, white underwing. Not a drake: no green head, no white collar, no curled tail feathers.
Style: realistic scientific reference, photographic feather detail, even soft studio light, plain light grey background (#D9D9DB). Orthographic projection, no perspective, no lens distortion.
Anatomy: exactly two wings, two legs, one head. The wing is one continuous surface of overlapping feathers. Neck of even width flowing smoothly into the breast, no bottle shape. The spine inside the trunk stays almost rigid; shape change comes from muscles, breast, belly, rump and feathers.

Eight frames of ONE continuous motion, in a strict grid of 4 columns and 2 rows, read left to right, top to bottom. Equal cells, no borders, no gaps, no text. Same bird, same scale, same camera, same light in every cell. The horizontal water line sits at the same height in every cell. Whole bird including both wingtips fits inside each cell with margin.
1: floating at rest, wings folded, trunk horizontal, rounded body.
2: end of first forward wingbeat, wings swept in front of the breast, trunk pitched 22 degrees, rising.
3: wings back behind the body, trunk 34 degrees, higher than frame 2.
4: end of second forward beat, wings in front, trunk 45 degrees, higher again, body getting longer and flatter.
5: wings back behind the body, trunk 50 degrees, slightly higher.
6: end of third forward beat, wings in front, trunk 57 degrees, higher, belly flattening.
7: end of last forward beat, wings in front, trunk 62 degrees, HIGHEST point of the sequence: breast and belly clear of the water, only the tail, the lowest part of the rump and the feet still in it, body longest and flattest, belly flat, groove barely visible.
8: settled back on the water, wings folded, same pose as frame 1.
From frame 1 to frame 7 the back moves along one smooth arc up and backward. The body never stays at the same height in two consecutive frames and never leaves the water completely.
```

### 6. Przód (`06_przod.png` → `06_przod.gif`)

```text
Create an animation sprite sheet of the SAME mallard hen as in the attached reference, rising from calm water while flapping her wings, then settling again.

Camera for ALL eight cells: FRONT view, camera exactly in front of the breast at body height. The midline groove is in the centre of the image.

Subject: one adult FEMALE mallard (Anas platyrhynchos), hen plumage: mottled warm brown, buff head with dark eye stripe and dark crown, orange-brown bill with dark centre, blue speculum bordered white, white underwing. Not a drake: no green head, no white collar, no curled tail feathers.
Style: realistic scientific reference, photographic feather detail, even soft studio light, plain light grey background (#D9D9DB). Orthographic projection, no perspective, no lens distortion.
Anatomy: exactly two wings, two legs, one head. The wing is one continuous surface of overlapping feathers. Neck of even width flowing smoothly into the breast, no bottle shape. The spine inside the trunk stays almost rigid; shape change comes from muscles, breast, belly, rump and feathers.

Eight frames of ONE continuous motion, in a strict grid of 4 columns and 2 rows, read left to right, top to bottom. Equal cells, no borders, no gaps, no text. Same bird, same scale, same camera, same light in every cell. The horizontal water line sits at the same height in every cell. Whole bird including both wingtips fits inside each cell with margin.
1: floating at rest, wings folded, trunk horizontal, rounded body.
2: end of first forward wingbeat, wings swept in front of the breast, trunk pitched 22 degrees, rising.
3: wings back behind the body, trunk 34 degrees, higher than frame 2.
4: end of second forward beat, wings in front, trunk 45 degrees, higher again, body getting longer and flatter.
5: wings back behind the body, trunk 50 degrees, slightly higher.
6: end of third forward beat, wings in front, trunk 57 degrees, higher, belly flattening.
7: end of last forward beat, wings in front, trunk 62 degrees, HIGHEST point of the sequence: breast and belly clear of the water, only the tail, the lowest part of the rump and the feet still in it, body longest and flattest, belly flat, groove barely visible.
8: settled back on the water, wings folded, same pose as frame 1.
From frame 1 to frame 7 the back moves along one smooth arc up and backward. The body never stays at the same height in two consecutive frames and never leaves the water completely.
```

### 7. Tył (`07_tyl.png` → `07_tyl.gif`)

```text
Create an animation sprite sheet of the SAME mallard hen as in the attached reference, rising from calm water while flapping her wings, then settling again.

Camera for ALL eight cells: BACK view, camera exactly behind the tail at body height. The back and rump are fully visible; the front groove is not visible.

Subject: one adult FEMALE mallard (Anas platyrhynchos), hen plumage: mottled warm brown, buff head with dark eye stripe and dark crown, orange-brown bill with dark centre, blue speculum bordered white, white underwing. Not a drake: no green head, no white collar, no curled tail feathers.
Style: realistic scientific reference, photographic feather detail, even soft studio light, plain light grey background (#D9D9DB). Orthographic projection, no perspective, no lens distortion.
Anatomy: exactly two wings, two legs, one head. The wing is one continuous surface of overlapping feathers. Neck of even width flowing smoothly into the breast, no bottle shape. The spine inside the trunk stays almost rigid; shape change comes from muscles, breast, belly, rump and feathers.

Eight frames of ONE continuous motion, in a strict grid of 4 columns and 2 rows, read left to right, top to bottom. Equal cells, no borders, no gaps, no text. Same bird, same scale, same camera, same light in every cell. The horizontal water line sits at the same height in every cell. Whole bird including both wingtips fits inside each cell with margin.
1: floating at rest, wings folded, trunk horizontal, rounded body.
2: end of first forward wingbeat, wings swept in front of the breast, trunk pitched 22 degrees, rising.
3: wings back behind the body, trunk 34 degrees, higher than frame 2.
4: end of second forward beat, wings in front, trunk 45 degrees, higher again, body getting longer and flatter.
5: wings back behind the body, trunk 50 degrees, slightly higher.
6: end of third forward beat, wings in front, trunk 57 degrees, higher, belly flattening.
7: end of last forward beat, wings in front, trunk 62 degrees, HIGHEST point of the sequence: breast and belly clear of the water, only the tail, the lowest part of the rump and the feet still in it, body longest and flattest, belly flat, groove barely visible.
8: settled back on the water, wings folded, same pose as frame 1.
From frame 1 to frame 7 the back moves along one smooth arc up and backward. The body never stays at the same height in two consecutive frames and never leaves the water completely.
```

### 8. Góra (`08_gora.png` → `08_gora.gif`)

```text
Create an animation sprite sheet of the SAME mallard hen as in the attached reference, rising from calm water while flapping her wings, then settling again.

Camera for ALL eight cells: TOP view, camera straight above looking down. There is no water line in this view: keep the feet at the same point of every cell instead. The trunk appears shorter as it pitches up.

Subject: one adult FEMALE mallard (Anas platyrhynchos), hen plumage: mottled warm brown, buff head with dark eye stripe and dark crown, orange-brown bill with dark centre, blue speculum bordered white, white underwing. Not a drake: no green head, no white collar, no curled tail feathers.
Style: realistic scientific reference, photographic feather detail, even soft studio light, plain light grey background (#D9D9DB). Orthographic projection, no perspective, no lens distortion.
Anatomy: exactly two wings, two legs, one head. The wing is one continuous surface of overlapping feathers. Neck of even width flowing smoothly into the breast, no bottle shape. The spine inside the trunk stays almost rigid; shape change comes from muscles, breast, belly, rump and feathers.

Eight frames of ONE continuous motion, in a strict grid of 4 columns and 2 rows, read left to right, top to bottom. Equal cells, no borders, no gaps, no text. Same bird, same scale, same camera, same light in every cell. The horizontal water line sits at the same height in every cell. Whole bird including both wingtips fits inside each cell with margin.
1: floating at rest, wings folded, trunk horizontal, rounded body.
2: end of first forward wingbeat, wings swept in front of the breast, trunk pitched 22 degrees, rising.
3: wings back behind the body, trunk 34 degrees, higher than frame 2.
4: end of second forward beat, wings in front, trunk 45 degrees, higher again, body getting longer and flatter.
5: wings back behind the body, trunk 50 degrees, slightly higher.
6: end of third forward beat, wings in front, trunk 57 degrees, higher, belly flattening.
7: end of last forward beat, wings in front, trunk 62 degrees, HIGHEST point of the sequence: breast and belly clear of the water, only the tail, the lowest part of the rump and the feet still in it, body longest and flattest, belly flat, groove barely visible.
8: settled back on the water, wings folded, same pose as frame 1.
From frame 1 to frame 7 the back moves along one smooth arc up and backward. The body never stays at the same height in two consecutive frames and never leaves the water completely.
```

### 9. Spód (`09_spod.png` → `09_spod.gif`)

```text
Create an animation sprite sheet of the SAME mallard hen as in the attached reference, rising from calm water while flapping her wings, then settling again.

Camera for ALL eight cells: BOTTOM view, camera straight below looking up, water invisible. Keep the feet at the same point of every cell instead of the water line. Belly and white underwings visible.

Subject: one adult FEMALE mallard (Anas platyrhynchos), hen plumage: mottled warm brown, buff head with dark eye stripe and dark crown, orange-brown bill with dark centre, blue speculum bordered white, white underwing. Not a drake: no green head, no white collar, no curled tail feathers.
Style: realistic scientific reference, photographic feather detail, even soft studio light, plain light grey background (#D9D9DB). Orthographic projection, no perspective, no lens distortion.
Anatomy: exactly two wings, two legs, one head. The wing is one continuous surface of overlapping feathers. Neck of even width flowing smoothly into the breast, no bottle shape. The spine inside the trunk stays almost rigid; shape change comes from muscles, breast, belly, rump and feathers.

Eight frames of ONE continuous motion, in a strict grid of 4 columns and 2 rows, read left to right, top to bottom. Equal cells, no borders, no gaps, no text. Same bird, same scale, same camera, same light in every cell. The horizontal water line sits at the same height in every cell. Whole bird including both wingtips fits inside each cell with margin.
1: floating at rest, wings folded, trunk horizontal, rounded body.
2: end of first forward wingbeat, wings swept in front of the breast, trunk pitched 22 degrees, rising.
3: wings back behind the body, trunk 34 degrees, higher than frame 2.
4: end of second forward beat, wings in front, trunk 45 degrees, higher again, body getting longer and flatter.
5: wings back behind the body, trunk 50 degrees, slightly higher.
6: end of third forward beat, wings in front, trunk 57 degrees, higher, belly flattening.
7: end of last forward beat, wings in front, trunk 62 degrees, HIGHEST point of the sequence: breast and belly clear of the water, only the tail, the lowest part of the rump and the feet still in it, body longest and flattest, belly flat, groove barely visible.
8: settled back on the water, wings folded, same pose as frame 1.
From frame 1 to frame 7 the back moves along one smooth arc up and backward. The body never stays at the same height in two consecutive frames and never leaves the water completely.
```

### 10. Trzy czwarte (`10_trzy_czwarte.png` → `10_trzy_czwarte.gif`)

```text
Create an animation sprite sheet of the SAME mallard hen as in the attached reference, rising from calm water while flapping her wings, then settling again.

Camera for ALL eight cells: THREE-QUARTER FRONT view, camera 45 degrees to the side and 15 degrees above, still orthographic, similar to a game camera.

Subject: one adult FEMALE mallard (Anas platyrhynchos), hen plumage: mottled warm brown, buff head with dark eye stripe and dark crown, orange-brown bill with dark centre, blue speculum bordered white, white underwing. Not a drake: no green head, no white collar, no curled tail feathers.
Style: realistic scientific reference, photographic feather detail, even soft studio light, plain light grey background (#D9D9DB). Orthographic projection, no perspective, no lens distortion.
Anatomy: exactly two wings, two legs, one head. The wing is one continuous surface of overlapping feathers. Neck of even width flowing smoothly into the breast, no bottle shape. The spine inside the trunk stays almost rigid; shape change comes from muscles, breast, belly, rump and feathers.

Eight frames of ONE continuous motion, in a strict grid of 4 columns and 2 rows, read left to right, top to bottom. Equal cells, no borders, no gaps, no text. Same bird, same scale, same camera, same light in every cell. The horizontal water line sits at the same height in every cell. Whole bird including both wingtips fits inside each cell with margin.
1: floating at rest, wings folded, trunk horizontal, rounded body.
2: end of first forward wingbeat, wings swept in front of the breast, trunk pitched 22 degrees, rising.
3: wings back behind the body, trunk 34 degrees, higher than frame 2.
4: end of second forward beat, wings in front, trunk 45 degrees, higher again, body getting longer and flatter.
5: wings back behind the body, trunk 50 degrees, slightly higher.
6: end of third forward beat, wings in front, trunk 57 degrees, higher, belly flattening.
7: end of last forward beat, wings in front, trunk 62 degrees, HIGHEST point of the sequence: breast and belly clear of the water, only the tail, the lowest part of the rump and the feet still in it, body longest and flattest, belly flat, groove barely visible.
8: settled back on the water, wings folded, same pose as frame 1.
From frame 1 to frame 7 the back moves along one smooth arc up and backward. The body never stays at the same height in two consecutive frames and never leaves the water completely.
```

## Prompty poprawkowe

Wpisuj w tej samej rozmowie, po jednym naraz.

**Kadłub stoi w miejscu:**

```text
Keep everything else identical. In frames 5, 6 and 7 raise the trunk step by step, each frame clearly higher and tilted further back than the one before.
```

**Bruzda za mocna:**

```text
Keep everything else identical. Make the vertical groove on the front half as deep and softer, a gentle shadow under continuous feathers with no hard edge.
```

**Ciało jak z gumy:**

```text
Keep everything else identical. Reduce the body stretch: the trunk is only 8% longer than at rest, with the same volume, head size and neck width.
```

**Klatki się rozjeżdżają:**

```text
Keep the poses identical. Redraw the sheet as a strict 4 by 2 grid of equal cells with the same bird scale and the same water line height in every cell.
```

**Zły podpis:**

```text
Keep the image identical. Correct only the label that should read "361 mm". Do not change or add any other text.
```

## Kontrola przed użyciem

- Samica, dwa skrzydła, dwie nogi, skrzydło jako jedna powierzchnia, szyja bez kształtu butelki.
- Klatki 2–7: każda wyżej od poprzedniej.
- Ta sama wielkość kaczki i wysokość wody w każdej klatce.
- Wszystkie podpisy zgodne z tabelą, bez dodatkowych.
- Poza i proporcje porównane z prawdziwymi zdjęciami. Gdy obraz przeczy zdjęciu, ważniejsze jest zdjęcie.

## Źródła o Nano Banana 3

- [Przewodnik Google Cloud](https://cloud.google.com/blog/topics/developers-practitioners/devs-guide-to-nano-banana-3): rozdzielczości, formaty, obrazy wzorcowe.
- [9to5Google](https://9to5google.com/2026/12/08/nano-banana-3/): gdzie jest dostępny.

Żadne z nich nie podaje limitu obrazów wzorcowych ani dokładności wymiarów, nie opisuje też arkuszy klatek.
