# Bilans / Portfel PRO — 162 v01.12.26.1627

PWA do bilansu i historii wydatków. Dane pozostają w IndexedDB; Dropbox jest opcjonalny. Kod jest rozwijany na miejscu, bez paczek ZIP.

## Zmiany tej wersji (162)

- **Pełny E5 na telefonie i w wersji internetowej (GitHub Pages).** W **Więcej → Ustawienia → Lokalne podpowiedzi E5** można pobrać ten sam pełny model `intfloat/multilingual-e5-base` FP32 (bez kwantyzacji, bez automatycznej zamiany na mniejszy). Dotyczy każdego nowoczesnego telefonu (Android: Chrome/Edge/Firefox/Samsung Internet; iPhone/iPad: Safari 16.4+), tabletu i komputera.
- Pobieranie wyłącznie po kliknięciu: rozmiar (ok. 1,16 GB), pasek postępu, **Anuluj pobieranie**, **Wznów pobieranie** (gotowe części 32 MiB zostają), kontrola SHA-256 każdej części, **Sprawdź kompletność plików**, **Usuń model z urządzenia** (usuwa tylko model i jego wektory).
- Przed pobraniem sprawdzane jest wolne miejsce (`navigator.storage.estimate`) i prośba o trwałe przechowywanie (`navigator.storage.persist`). Brak miejsca, przerwane połączenie lub zamknięcie aplikacji kończą się konkretnym komunikatem i możliwością wznowienia.
- Model działa w Web Workerze (`src/e5-worker.js`, onnxruntime-web 1.31.1, WebGPU gdy GPU przyjmie pełny model, inaczej WebAssembly na procesorze). Po pobraniu działa offline, także pod podścieżką repozytorium GitHub Pages. Opisy wpisów nie są nigdzie wysyłane.
- Za mało RAM (urządzenie zgłasza < 4 GB, błąd alokacji, zatrzymanie workera lub przeładowanie karty przez system — np. Safari na iPhonie) → komunikat i zwykły parser, bez cichej zmiany modelu. Ponowną próbę uruchamia przycisk **Wczytaj i sprawdź model**.
- Podpowiedzi trafiają do tego samego podglądu co na komputerze: jawne polecenia mają pierwszeństwo, płatność nie jest zgadywana, stare odpowiedzi są pomijane. Na komputerze przez URUCHOM.cmd nadal działa lokalna usługa E5 (bez zmian); model w przeglądarce jest dla niej rezerwą.
- Poprawiono README: historyczna nazwa cache wersji 158 i obecny schemat nazwy cache.

## Uruchomienie

Uruchom **URUCHOM.cmd**. Domyślny adres: `http://127.0.0.1:8000/`. Własny port: `URUCHOM.cmd -Port 8080` (także `URUCHOM.cmd 8080`). CMD ustala projekt przez `%~dp0`; PowerShell używa własnego położenia. Można uruchamiać z dowolnego folderu.

Skrypt najpierw sprawdza istniejące narzędzia w `D:\Users\Admin\Środowiska`. Własne środowisko i zależności Bilansu znajdują się w `Środowiska\Bilans\venv`, a logi w `Środowiska\Bilans\logs`. Pierwsza instalacja brakujących zależności wymaga internetu. Kolejne uruchomienia działają bez niego. Nie używamy winget ani Pythona z dysku C:.

Model jest czytany z `Środowiska\Modele\multilingual-e5-base-d1287505`. Nie jest kopiowany, modyfikowany ani pobierany automatycznie. Można ustawić `SRODOWISKA_ROOT` (rzeczywisty katalog poza C:) oraz `BILANS_E5_MODEL` (pełny katalog modelu).

E5 jest domyślnie włączone przy lokalnym adresie. Wyłącznik: **Więcej → Ustawienia → Lokalne podpowiedzi E5**. Analiza odbywa się w tle. „Ponów podpowiedzi E5” pozwala ponowić próbę bez ponownego parsowania. Brak modelu, timeout lub awaria usługi pozostawiają działający parser. Zewnętrzne Gemini/OpenAI nadal działa według istniejących ustawień; E5 nie wyłącza wysyłania tekstu do wybranego dostawcy AI.

**Historia zależy od adresu przeglądarki.** Dane z GitHub Pages lub innego portu nie pojawiają się automatycznie pod localhost. Użyj istniejącego importu kopii lub skonfigurowanej synchronizacji Dropbox. E5 nie odczytuje danych z innych aplikacji ani profili przeglądarki.

Telefon i publiczna wersja PWA (GitHub Pages) mogą pobrać pełny model do pamięci przeglądarki — patrz niżej „E5 na telefonie”. Bez pobranego modelu korzystają z parsera oraz ustawionego zewnętrznego AI. Komputer nie jest udostępniany w sieci lokalnej.

### E5 na telefonie / w przeglądarce

1. Otwórz program z HTTPS (np. GitHub Pages) i najlepiej zainstaluj go jako aplikację. Połącz telefon z Wi-Fi.
2. **Więcej → Ustawienia → Lokalne podpowiedzi E5 → Pobierz model (1,16 GB)**. Można anulować i później wznowić.
3. **Wczytaj i sprawdź model** — pierwsze wczytanie trwa od kilkunastu sekund do kilku minut; status pokaże GPU (WebGPU) albo procesor (WebAssembly).
4. Rozpoznaj tekst; podpowiedź kategorii/rodzaju pojawi się pod podglądem i wymaga kliknięcia **Zastosuj podpowiedź**.

Wymagania: ok. 1,2 GB wolnego miejsca, ok. 3 GB wolnego RAM podczas wczytywania (zalecane 6 GB RAM i więcej), przeglądarka z WebAssembly SIMD i modułowymi Web Workerami. Na iPhonie Safari ogranicza pamięć karty — wczytanie może się nie udać; aplikacja to wykrywa i zostaje przy parserze. Pliki: model, słownik i `ort-wasm-simd-threaded.asyncify.wasm` są w osobnym Cache Storage `bilans-e5-model-d1287505` (nie w cache wersji programu, więc przeżywają aktualizacje i „Odśwież program”); wektory przykładów w IndexedDB `bilans-e5-vectors-d1287505`. Reset fabryczny pyta osobno, czy usunąć model.

## Budowanie

**BUILD.cmd** wykonuje sprawdzenie składni oraz testy JS/Python. Roboczy wynik powstaje w `Środowiska\Bilans\build`, a gotowy folder **Bilans 162 v01.12.26.1627** obok BUILD.cmd. Zawiera uruchamialną aplikację, bez modelu, venv i cache. Nie tworzy ZIP-ów. Ponowne budowanie istniejącej wersji wymaga nadania nowej wersji, aby nie nadpisać poprzedniego wyniku.

Pip i npm mają wspólne cache w Środowiska. Zmienne Gradle/Maven także wskazują cache poza C:. JDK, Android SDK, Gradle, Maven i FFmpeg nie są potrzebne do tej aplikacji i nie są instalowane.

## Dla programisty

Bieżący stan i wyniki: [RAPORT_PROGRAMISTY.md](RAPORT_PROGRAMISTY.md).

- `runtime/e5_service.py`: ONNX Runtime CPU + tokenizer, mean pooling z maską, normalizacja L2, 768 wymiarów, prefiks `query:` po obu stronach porównania podobnych opisów.
- `runtime/server.py`: pliki PWA i API na 127.0.0.1; kontrola Host/Origin/tokena; brak CORS; API nie trafia do cache PWA. Wspólny model wyłącznie do odczytu.
- `src/e5.js`: opcjonalny klient (usługa komputera z limitem 60 s albo Web Worker), przełącznik, status, pobieranie/usuwanie modelu w przeglądarce. `src/app.js`: wybór przykładów, sprawdzanie aktualności podglądu i ręczne zastosowanie sugestii.
- `src/e5-core.js`: przypięty manifest (rewizja HF `d128750597153bb5987e10b1c3493a34e5a4502a`, rozmiary, SHA-256 całych plików i części 32 MiB), pobieranie z Range i wznowieniem, kontrola kompletności, ranking 1:1 z `e5_service.py`. `src/e5-worker.js`: tokenizacja (`@huggingface/tokenizers` 0.2.0), ONNX (onnxruntime-web 1.31.1), mean pooling, wektory w IndexedDB.
- `src/vendor/`: niezmienione małe pliki JS runtime (ok. 160 kB, licencje MIT/Apache-2.0). Duży plik `.wasm` (28,7 MB) nie jest w projekcie — pobiera go aplikacja z jsDelivr (wersja przypięta, SHA-256 sprawdzane). CSP w `index.html` dopuszcza tylko `huggingface.co`, `*.hf.co` (CDN przekierowań HF) i `cdn.jsdelivr.net`.
- Maksymalnie 200 przykładów: najpierw aktualne korekty, potem najnowsza wczytana historia. Wyłączone reguły są pomijane. Sprzeczne przykłady historyczne zostają zachowane; korekta identycznej frazy ma pierwszeństwo. Archiwalne lata trzeba wcześniej wczytać w Historii.
- Progi podobieństwa 0,82 i przewagi 0,03 są heurystykami, nie procentową pewnością. Sprzeczne bliskie wyniki wstrzymują sugestię danego pola. Wymagana ocena na rzeczywistych przykładach użytkownika przed ewentualną automatyzacją.
- Komputer: wektory są przechowywane tylko w RAM procesu (limit 4096), po restarcie liczone ponownie. Przeglądarka: RAM workera (limit 4096) + IndexedDB urządzenia (limit 20 000, potem czyszczone). Nie są synchronizowane przez Dropbox.
- `version.json` zawiera wersję `<numer> vDD.MM.RR.GGMM` w czasie Europe/Warsaw. Przy wydaniu trzeba zaktualizować też APP_VERSION w JS, etykiety HTML, manifesty i identyfikator/cache URL PWA.

Testy bez modelu uruchamia BUILD. Dodatkowe kontrole (korzystają z narzędzi już zainstalowanych w Środowiska):

```text
Środowiska\Bilans\venv\Scripts\python.exe -B tests/e5-smoke.py
node tests/browser-e5.cjs
node tests/e5-browser-parity.mjs      (BILANS_E5_MODEL, BILANS_E5_WASM, BILANS_PYTHON)
node tests/browser-e5-phone.cjs       (BILANS_TEST_DIR, BILANS_E5_MODEL_DIR, BILANS_E5_WASM, BILANS_TEST_KEY/CERT)
```

`tests/e5-browser-parity.mjs` porównuje wektory ścieżki przeglądarkowej z usługą komputera na prawdziwym modelu. `tests/browser-e5-phone.cjs` uruchamia aplikację w Chromium w widoku telefonu 390 px pod podścieżką jak GitHub Pages, z lokalnym lustrem HTTPS pod adresami HF/jsDelivr (wymaga testowego certyfikatu poza projektem): przerwanie/anulowanie/wznowienie pobierania, wczytanie w workerze, podpowiedź, offline po restarcie, mało RAM, przerwane wczytywanie, kontrola SHA-256 i usunięcie modelu.

Test przeglądarkowy wymaga działającego serwera testowego na porcie 8766, Playwright przez NODE_PATH, istniejącej przeglądarki przez BILANS_TEST_CHROME oraz BILANS_TEST_DIR poza projektem. TEMP/TMP i PLAYWRIGHT_BROWSERS_PATH ustaw na Środowiska. Używa izolowanych danych syntetycznych, bez profilu i historii użytkownika.

Źródła implementacji: https://huggingface.co/intfloat/multilingual-e5-base, https://onnxruntime.ai/docs/get-started/with-python.html, https://onnxruntime.ai/docs/get-started/with-javascript/web.html oraz https://github.com/huggingface/tokenizers.js.

## Historia wcześniejszych wersji

## Zmiany wersji 161

- Lokalne E5 podpowiada kategorię i rodzaj firmowy/domowy na podstawie zatwierdzonych wpisów oraz korekt. W podglądzie pokazuje podobny przykład i przyciski **Zastosuj podpowiedź / Pomiń**. Nie zmienia nic automatycznie.
- Jawny rodzaj ma pierwszeństwo. E5 nie zmienia kwot, dat, typu przychód/wydatek ani płatności.
- Brak podanej płatności oznacza **nieokreślona**. W podglądzie są szybkie przyciski Karta, BLIK, Gotówka, Przelew. Nieokreślona płatność nie wpływa na portfel gotówkowy. Historyczne wpisy pozostają bez zmian.
- Rozpoznawanie nie uznaje samego słowa „online” za przelew.
- Ręcznie wybrana kategoria, np. Monitoring, nie jest już zamieniana na Elektronika przy zapisie.
- Nauka następuje dopiero po udanym zapisie; jej błąd nie powoduje powtórnego zapisu transakcji.
- Spóźnione sugestie nie nadpisują edycji ani zapisanego/odrzuconego podglądu.

## Najważniejsze zmiany wersji 160

- Naprawiono równoczesne zatwierdzanie kilku rozpoznanych wpisów: podczas zapisu wszystkie przyciski zatwierdzania i odrzucania, pola edycji i ponowne rozpoznanie są zablokowane. W efekcie nie da się powtórzyć zapisu ani pomylić indeksów kart.
- Zablokowano odrzucanie pozycji podczas jej zapisywania. Po zakończeniu operacji wszystkie elementy są odblokowywane (również po błędzie walidacji lub bazy).
- Spóźnione odpowiedzi AI nie nadpisują podglądu po rozpoczęciu zapisywania; podgląd usuwany jest dopiero po zatwierdzeniu transakcji.
- Poprawiono informowanie o błędzie odświeżenia historii: zakończony zapis nie jest błędnie zgłaszany jako nieudany.
- Dodano testy regresyjne `node tests/parse-race.test.mjs` dla szybkich kliknięć, odrzucania, zapisu zbiorczego i ponowienia po błędzie.
- Zmieniono wersję i cache PWA na 160, bez zmiany formatu danych.

## Zmiany wersji 159

- Przeprojektowano podgląd rozpoznanych wydatków/przychodów według pierwszego mockupu: kwota i opis na pierwszym planie, cztery kafelki danych, osobne szczegóły, tagi oraz tekst źródłowy.
- Dotknięcie kafelka otwiera i przewija do właściwego pola edycji; rozwijany panel „Edytuj szczegóły” zachowuje wszystkie 10 istniejących pól.
- Dane w podsumowaniu aktualizują się na bieżąco podczas korekt, bez tracenia fokusu w formularzu.
- „Odrzuć” usuwa pozycję tylko z podglądu, „Zatwierdź” zapisuje wybraną pozycję; przy wielu pozycjach nadal dostępne jest „Zatwierdź wszystkie”.
- Zmieniono numer wersji i pamięć podręczną PWA na 159, aby urządzenia pobierały nowe style i kod.
- Zasady rozpoznawania, baza danych, import/eksport, Dropbox, raporty i pozostałe zakładki bez zmian.

## Zmiany wersji 158

- raport główny: na telefonie i tablecie kafelek zmienia kolejność po długim przytrzymaniu i przeciągnięciu; na komputerze (mysz) tylko po złapaniu uchwytu ⠿; kolejność jest zapamiętywana po restarcie; poprawiono opis nad raportem;
- ikona programu: wszystkie ikony PWA (192, 512, maskable 192/512 z marginesem bezpiecznej strefy, apple-touch-icon 180, favicon.ico oraz 16/32/48) wygenerowano z `icons/logo-portfel-pro.png`; ikony mikrofonu bez zmian; nowa nazwa cache service workera (`portfel-pro-v1-2-v158`) usuwa stare ikony (od wersji 161 nazwa cache ma postać `portfel-pro-<numer>-<DDMMRRGGMM>`, zgodnie z `version.json`);
- usunięto z zakładki Raporty „Wydatki cykliczne” oraz „Raport grup” (zapisane wpisy, kopie i baza tagów/grup bez zmian);
- kolejność w menu „Więcej”: Magazyn → Kopie → Kategorie i raport → Ustawienia → Pomoc (Pomoc zawsze ostatnia);
- nowa kategoria „Telefony” (słowa: telefon, smartfon, iPhone, Samsung Galaxy, Redmi, karta SIM…); pojawia się też u istniejących użytkowników, bez zmiany danych;
- wszystkie listy kategorii (rozwijane listy, podgląd rozpoznania, grupy/tagi) są sortowane alfabetycznie wg polskich reguł; kategorie własne trafiają na właściwe miejsce;
- ujednolicono numer wersji (wcześniej README i cache miały 156, program 157);
- testy: `node tests/parser.test.mjs` (22 przypadki, w tym Telefony i blokada płatności).

## Zmiany wersji 156–157

- nowa nawigacja: na telefonie dolne menu Bilans · Historia · Raporty · Kalendarz · Więcej; „Więcej” zawiera Magazyn, Kopie, Kategorie i raport, Pomoc, Ustawienia; na tablecie górne menu z rozwijanym „Więcej”, na komputerze pełne menu w jednym wierszu;
- nowa sekcja „Kategorie i raport” (raport główny, kategorie, baza tagów, samouczenie) — przeniesiona z Ustawień bez zmiany danych; Ustawienia zawierają wyłącznie konfigurację programu (aplikacja, AI, wygląd);
- ustawienie rozmiaru czcionki: mała / standardowa / duża / bardzo duża (zapis lokalny, stosowane przed pierwszym renderowaniem);
- czytelniejsze pole „Paragon / szybkie AI” (białe tło, mocniejsza ramka, jaśniejszy placeholder, przykłady pod polem);
- po „Rozpoznaj” program czeka na wynik końcowy (także AI) i jednorazowo przewija do wyniku z uwzględnieniem przyklejonego menu;
- jawne słowa płatności (karta, gotówka, BLIK, przelew, z konta) i rodzaju (firmowe, do firmy, na firmę, służbowe / domowe, prywatne, prywatnie, do domu, dla domu) zawsze wygrywają z AI i z nauką;
- potok rozpoznawania: tekst → jawne polecenia → parser lokalny → AI → ponowne nałożenie jawnych poleceń → walidacja → wynik;
- kwoty bez „zł” (np. „Dino 13,50 karta”) i liczebniki słowne („dwóch routerów po 150”);
- usunięto przeskakiwanie strony przy starcie (stała wysokość linii daty/imienin, data wpisywana od razu, rezerwacja miejsca w kafelkach i podglądzie);
- nowa ikona programu we wszystkich rozmiarach (favicon, apple-touch-icon, PWA any/maskable, skróty), nowa wersja cache service workera;
- testy rozpoznawania: `node tests/parser.test.mjs`;
- `BUILD.cmd` i `URUCHOM.cmd` korzystają ze wspólnych narzędzi w `D:\Users\Admin\Środowiska\` (można nadpisać zmienną `SRODOWISKA_ROOT`).

## Zmiany wersji 155

- kafelek „Całość” zastąpiono „Wypłatą” z bieżącego miesiąca: przychody firmowe minus koszty firmowe, bez wydatków domowych;
- raport główny można konfigurować z pełnej listy kategorii, a kolejność widocznych kafelków zmieniać długim przytrzymaniem i przeciągnięciem;
- dodano zwykłe kategorie `Telewizja`, `Internetowe` i `Kamery`, bez usuwania dotychczasowych `TV` i `Monitoring`;
- raport kategorii i raport grup mają własny wybór miesiąca i nie dziedziczą filtrów Historii;
- Historia pozwala zaznaczyć interesujące lata, pobierając archiwalne lata dopiero wtedy, gdy są potrzebne;
- synchronizacja Dropbox używa osobnego pliku ustawień, ciągłego pliku magazynu i osobnego pliku wpisów dla każdego roku;
- starszy `bilans_dane.json` pozostaje nietkniętą kopią migracyjną, a nowe pliki są scalane z kontrolą rewizji Dropbox;
- poprawiono kafelki raportu na telefonach: opis zawija się po lewej, a kwota pozostaje widoczna po prawej bez poziomego przewijania.

## Zmiany odziedziczone z wersji 154

- działanie local-first: uruchomienie, przeglądanie, dodawanie i edycja danych nie wymagają internetu;
- Dropbox nie blokuje startu, nie zgłasza błędu przy braku sieci i synchronizuje oczekujące zmiany automatycznie po odzyskaniu połączenia;
- pliki PWA są otwierane najpierw z pamięci urządzenia i aktualizowane w tle;
- zewnętrzne AI jest automatycznie pomijane offline, a parser lokalny nadal przygotowuje wpisy;
- mały status offline i wszystkie komunikaty są nakładkami, więc nie przesuwają interfejsu;
- poprawione samouczenie: nowsza korekta zastępuje sprzeczną starszą regułę dla tego samego sformułowania;
- naprawione końcowe reguły responsywności okna edycji i zakładki Kopie.

## Zmiany odziedziczone z wersji 153

- uproszczony ekran główny: bez ręcznego formularza, banerów skrótów i przycisków technicznych;
- dodawanie wpisów przez sekcję „Paragon / szybkie AI”, z możliwością poprawy wszystkich pól przed zapisem;
- osobna aplikacja PWA „Mikrofon”, instalowana z Ustawień;
- instalacja Portfel PRO jest proponowana tylko wtedy, gdy przeglądarka faktycznie udostępni zdarzenie instalacyjne;
- ciągły portfel gotówkowy, bez zerowania przy zmianie miesiąca;
- poprawiona obsługa słów oznaczających przychód, w tym „dochód”, „zysk”, „utarg”, „wynagrodzenie” i „pensja”;
- samouczenie typu, rodzaju, kategorii oraz metody płatności po zapisaniu poprawionego podglądu;
- opcjonalna klasyfikacja wpisów przez skonfigurowane Gemini lub OpenAI, z bezpiecznym powrotem do parsera lokalnego przy błędzie API;
- responsywny układ bez poziomego przepełnienia na telefonie, tablecie i komputerze;
- edycja istniejącego wpisu odbywa się w osobnym oknie otwieranym z Historii.
- rutynowa synchronizacja Dropbox nie wyświetla globalnego banera i nie przesuwa zawartości ekranu; jej stan jest widoczny tylko w zakładce Kopie, natomiast błędy nadal są pokazywane globalnie.

