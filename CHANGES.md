# Zmiany

## 2026-12-24

Karmienie, płatki na kaczkach, kamera i liście.

**Nowe**
- Płatki lądują na grzbietach kaczek, leżą po kształcie ciała, zsuwają się i spadają. Zjada je właścicielka przy czyszczeniu piór albo sąsiadka, która dosięgnie szyją.
- Kaczka, na której uzbiera się więcej karmy, delikatnie się otrzepuje: płatki spadają tuż obok i słychać cichy plusk.
- Widok można pochylać w górę i w dół: prawym przyciskiem myszy, dwoma palcami albo Shift + kółko.
- Spada osiem nowych gatunków liści: brzoza, lipa, buk, osika, wierzba, kasztanowiec, jarzębina i miłorząb.

**Zmienione**
- Kubek sypie zgodnie z przechyłem: najpierw się przechyla, potem płatki wysypują się z krawędzi. Krótkie kliknięcie wyrzuca ich parę.
- Puszczony kubek stoi tym bardziej przechylony, im mniej w nim karmy.
- Karmić można aż po dolną krawędź kadru.
- Kaczki zbierają płatki z wody całym ciałem: po dalekie wyciągają szyję, po bliskie ją cofają, i kłapią dziobem przy samym płatku.
- Woda ma gęstsze zmarszczki i mocniejszy ślad za kaczkami.
- Liście spadają mniej więcej co sekundę.
- Odbicia drzew z niskiej kamery sięgają dalej ku przodowi.
- Głazy są suche w słońcu, bez mchu na wierzchu, z lekkim mchem od strony cienia.
- W lewym rogu jest płycizna pod kępą trawy, dno przy lewym głazie i dolnej krawędzi łagodniejsze, a głaz ma cień pod wodą.
- Gałęzie przy lewym brzegu leżą w nowych miejscach.
- Po F11 boki są mniej obcięte, a u dołu widać więcej obrazu.

**Poprawione**
- Kaczki opływają gałęzie i głazy, zamiast przez nie przepływać.
- Karma nie ląduje już w gałęzi przy krawędzi ekranu.
- Przy krawędziach odbić w wodzie znika niebieskawa obwódka.
- Wnętrze dzioba nie ma paska na linii wody.

**W warsztacie (w grze wyłączone)**
- Ruchome skrzydła samicy i plecy pod nimi, podgląd w `lab.html`. W pełni ruchoma kaczka powstaje jako osobny projekt.

**Sprawdzone:** testy 37/37, kompilacja i budowanie bez błędów, wszystkie sposoby karmienia działają. Kl./s: 54 przy 1366×768, 33 przy 1920×1080, 60 przy 768×1024 (pojedynczy pomiar).

**Niesprawdzone:** pochylanie dwoma palcami, prawdziwy tablet, dotyk i rysik, dźwięk, ruch na oko w dłuższej grze.

Do commita: 723e6c1

## 2026-12-24

Początek wersji 2.1: woda i ruch kaczek.

**Nowe**
- Kaczki poruszają ciałem przy manewrach: przy ruszaniu unoszą pierś i wysuwają szyję, w skręcie przechylają się, patrzą tam, dokąd płyną, i sterują ogonem, a po zatrzymaniu nim merdają.
- W skręcie kaczka mocniej wiosłuje zewnętrzną nogą.

**Zmienione**
- Kaczki pływają w naturalnym tempie: spokojnie ok. 0,25 m/s, do karmy do 0,7 m/s (wcześniej do 2,2). Rozpędzają się, hamują i skręcają płynnie. Do dalekiej karmy płyną przez to wyraźnie dłużej.
- Fale biegną jak na prawdziwej wodzie: długie szybciej niż krótkie. Kręgi, ślady kaczek i odbicia tworzą jedną taflę i nakładają się na siebie.
- Gałęzie i kamienie rozpraszają słabe fale tylko wtedy, gdy wieje.

**Poprawione**
- Ślad „V” wychodzi od piersi kaczki od razu po ruszeniu, trzyma się jej i stopniowo się wydłuża.
- Po ruszeniu kaczki nie zostaje krąg ze środkiem w miejscu startu, a płynąca kaczka nie zostawia za sobą kręgów od nóg.

**Sprawdzone:** testy 22/22, kompilacja i budowanie bez błędów. Ślad i kręgi porównane z położeniem kaczek na seriach klatek. Wszystkie sześć sposobów karmienia działa; po rzucie na daleki skraj wody pierwszy kęs był po 19 s, po bliskim po 1,4–4,2 s. Kl./s: 60 przy 1366×768, 37 przy 1920×1080, 60 przy 768×1024 (pojedynczy pomiar). Przy 1920×1080 nowa woda nie jest wolniejsza od poprzedniej.

**Niesprawdzone:** ruch wody i kaczek na oko w dłuższej grze, prawdziwy tablet, dotyk i rysik, dźwięk.

Do commita: e9606af

## 2026-12-24

Po dzienniku od wersji 2.0.

**Nowe**
- Za płynącą kaczką układa się ślad w kształcie „V” z kolejnymi grzbietami, który odbija się od gałęzi, kamieni i stojących kaczek.
- Kręgi od kaczek w spoczynku odbijają się od kadłubów sąsiadów.
- Gdy wieje, o gałęzie w wodzie rozbijają się słabe pierścienie.

**Zmienione**
- Zamiast wiaderka stoi blaszany kubek z uchem, jak z westernu.
- Kubek unosi się nad głowami kaczek i jest zwrócony uchem do patrzącego.
- Liście trzymają się brzegów i tylko sporadycznie wypływają dalej.
- Dno ma miejscami jaśniejsze, piaszczyste dołki.
- Woda na drugim planie jest spokojniejsza.

**Nadal źle**
- „V” nie nadąża za kaczką.
- Środki pierścieni nie pokrywają się w przestrzeni z kaczkami.

**Sprawdzone:** testy 21/21, kompilacja bez błędów, wszystkie sposoby karmienia działają. Kl./s po ostatniej zmianie: 59 przy 1366×768, 40 przy 1920×1080, 60 przy 768×1024 (pojedynczy pomiar, wyniki mocno się wahają).

**Niesprawdzone:** ruch wody na oko w dłuższej grze, prawdziwy tablet, dotyk i rysik, dźwięk.

Do commita: 3c84191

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
