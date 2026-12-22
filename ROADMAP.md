# Roadmapa

| Etap | Zakres | Bramka | Stan |
|---|---|---|---|
| 0 | assety i szkielet | zgoda na pobranie | gotowe (kaczkę ze Sketchfab pobiera użytkownik) |
| 1 | grywalny prototyp | jedna akcja do nakarmienia w każdym trybie | gotowe (tylko emulacja) |
| 2 | próba wyglądu | akceptacja wyglądu i 30 kl./s | - |
| 3 | pełna scena | kaczki pasują do sceny | - |
| 4 | dźwięk i odporność na dziecko | 2 min losowych działań bez błędu | - |
| 5 | wydajność i wydanie | kryteria z PLAN.md, pkt 6 | - |

## Sprawdzenia

**Etap 1, 2026-12-22** (`node scripts/check.mjs`, Chrome bez okna, Intel UHD 620):
- dotyk, rysik, mysz, litera, spacja, strzałki ze spacją: po jednej akcji kaczka je (1-3 s);
- kl./s: 59 przy 1366x768, 39 przy 1920x1080, 60 przy 768x1024.

Nie sprawdzono: prawdziwego ekranu dotykowego i rysika, ignorowania dłoni, wielu palców
naraz, przeciągania. Raz w trakcie serii przeglądarka zgłosiła błędy shaderów (wygląda na
utratę kontekstu WebGL), a gra się nie wczytała; powtórka przeszła bez błędów.

## Przyszłość: Tripo

Teraz korzystamy wyłącznie z darmowych assetów; Tripo nie jest używane. W przyszłości
posłuży do generowania modeli 3D, np. kolejnych gatunków kaczek i roślin. Żeby
podmiana była prosta:
- modele są w GLB, w metrach, osią Y do góry, przodem w stronę +Z;
- animacje mają stałe nazwy: `swim`, `eat`, `dive`, `preen`, `shake`, `quack`;
- ścieżki, skala i mapowanie animacji są w `src/config/models.ts`.

Przed użyciem Tripo trzeba sprawdzić aktualne warunki licencji i koszty.
