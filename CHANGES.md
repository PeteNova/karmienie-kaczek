# Zmiany

## 2026-12-24

Wszystko od wersji 2.0.

**Nowe**
- Grę na Windows uruchamia się dwuklikiem w `Uruchom gre.cmd`.
- W scenie stoi wiaderko z karmą (drobne płatki owsiane). Po kliknięciu przechyla się dnem do góry w stronę wskazanego miejsca.
- Kaczki ciekawią się wiaderkiem: najśmielsza płynie pierwsza, kilka dołącza powoli i z dystansu, a po chwili tracą zainteresowanie.
- Pod wodą widać nogi, stopy i zanurzony dziób. Kaczki wiosłują nogami, a od płetw i dzioba rozchodzą się kręgi.
- Po niebie odbitym w wodzie płyną chmury, a gdy wiatr cichnie, odbicie robi się wyraźne.
- Widok można obracać o 25 stopni w każdą stronę: prawym przyciskiem myszy, kółkiem albo dwoma palcami.

**Zmienione**
- W stawie są 4 samice i 2 kaczory (było odwrotnie).
- Karmić można na całej widocznej wodzie, także daleko w głębi.
- Myszą karmi tylko lewy przycisk. Samo ruszanie myszą nie sypie karmy.
- Pokaz jest domyślnie wyłączony.
- Zniknął daleki brzeg: w głębi woda staje się stopniowo głębsza. Na środku stawu jest niecka.
- Kaczki nurkują pionowo tylko tam, gdzie jest dość wody.
- Kaczki omijają się płynnie, bez kołysania na boki.
- Woda wygląda bliżej wzoru: zmarszczki i kręgi nakładają się na siebie, przy brzegu jest spokojnie, widać odbicia gałęzi i drzew oraz kamienie w oddali.
- Grafika automatyczna zaczyna od pełnej rozdzielczości i obniża ją tylko tyle, żeby było co najmniej 30 kl./s. Kaczki i efekty zostają w komplecie.

**Poprawione**
- Liście unoszą się i przechylają na falach oraz płyną popychane przez kręgi, kaczki i wiatr.
- Liście nie przenikają przez siebie; spadający może położyć się na innym.
- Na styku kaczki z wodą nie prześwituje już niebo.
- Esc od razu wychodzi z pełnego ekranu i gra sama do niego nie wraca. Po włączeniu klawiszem F11 gra podpowiada, że wyłącza się go tym samym klawiszem.
- Uruchomienie gry, gdy już działa, tylko otwiera przeglądarkę.

**Sprawdzone:** testy 20/20, kompilacja bez błędów; wszystkie sposoby karmienia (dotyk i rysik symulowane) działają. Na UHD 620: 56–59 kl./s przy 1366×768, 33–36 przy 1920×1080, 60 przy 768×1024.

**Niesprawdzone:** płynność ruchu na oko (nogi, omijanie, zachowanie przy wiaderku, liście na falach i lądowanie na liściu), prawdziwy tablet, dotyk i rysik, dźwięk, pełny ekran i Esc w zwykłym oknie.

Do commita: 0f1250d
