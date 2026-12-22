# Roadmapa

| Etap | Zakres | Bramka | Stan |
|---|---|---|---|
| 0 | assety i szkielet | zgoda na pobranie | czeka na zgodę |
| 1 | grywalny prototyp | jedna akcja do nakarmienia w każdym trybie | - |
| 2 | próba wyglądu | akceptacja wyglądu i 30 kl./s | - |
| 3 | pełna scena | kaczki pasują do sceny | - |
| 4 | dźwięk i odporność na dziecko | 2 min losowych działań bez błędu | - |
| 5 | wydajność i wydanie | kryteria z PLAN.md, pkt 6 | - |

## Przyszłość: Tripo

Teraz korzystamy wyłącznie z darmowych assetów; Tripo nie jest używane. W przyszłości
posłuży do generowania modeli 3D, np. kolejnych gatunków kaczek i roślin. Żeby
podmiana była prosta:
- modele są w GLB, w metrach, osią Y do góry, przodem w stronę +Z;
- animacje mają stałe nazwy: `swim`, `eat`, `dive`, `preen`, `shake`, `quack`;
- ścieżki, skala i mapowanie animacji są w `src/config/models.ts`.

Przed użyciem Tripo trzeba sprawdzić aktualne warunki licencji i koszty.
