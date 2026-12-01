# Raport programisty — Bilans

## Etap 162 — pełny E5 na telefonie (ZAKOŃCZONY, szczegóły: „Zakończenie etapu 162” niżej)
Użytkownik wybrał pełny multilingual-e5-base FP32 (około 1,13 GB), bez automatycznej zamiany na small/kwantyzację. Wdrożenie w istniejącej PWA, również po eksporcie na GitHub Pages. Telefon docelowy: **wszystkie nowoczesne telefony** (Android: Chrome/Edge/Firefox/Samsung Internet; iPhone/iPad: Safari 16.4+), nie tylko Motorola Edge 50 Ultra — zmiana zakresu od użytkownika z 01.12.2026. Publikacja nie jest zlecona.

### Plan do odhaczania
- [x] Rozpoznano obecną integrację lokalną i wymagania użytkownika.
- [x] Zweryfikować pełny model, przypiąć rewizję i sumy plików; dobrać runtime przeglądarkowy.
- [x] Dodać pobieranie na żądanie z rozmiarem, postępem, anulowaniem, kontrolą kompletności i usuwaniem samego modelu.
- [x] Przechowywać model poza cache wersji aplikacji, z kontrolą dostępnego miejsca i obsługą przerwania pobierania.
- [x] Uruchamiać pełny model w Web Workerze; brak zdalnego wysyłania opisów; zachować API lokalne na komputerze.
- [x] Podłączyć podpowiedzi kategorii/rodzaju do aktualnego podglądu; zachować jawne polecenia, brak zgadywania płatności i ochronę przed starymi odpowiedziami.
- [x] Zapewnić działanie modelu i runtime offline po pobraniu, także pod ścieżką repozytorium GitHub Pages.
- [x] Przetestować pełny model w prawdziwej przeglądarce, ponowne uruchomienie offline, awarie/pobieranie/anulowanie oraz dotychczasowe regresje.
- [x] Uaktualnić wersję, instrukcję, BUILD i eksport (bez modeli w projekcie/repozytorium, bez ZIP, bez publikacji).
- [x] Zamknąć raport: wyniki, ograniczenia i instrukcja testu na fizycznym telefonie.

### Założenia i granice weryfikacji
- Model źródłowy w Środowiska pozostaje tylko do odczytu. Cache, zależności narzędzi i profile testowe tylko w Środowiska\Bilans.
- Model dla PWA jest pobierany bezpośrednio z przypiętego publicznego źródła dopiero po kliknięciu użytkownika; nie trafia do Git ani paczki programu.
- Pamięć na pliki i RAM to różne wymagania. W razie braku RAM aplikacja ma wyświetlić konkretny komunikat i pozostawić parser, bez cichej zmiany modelu.
- Nie ma dostępu do fizycznych telefonów użytkownika; rzeczywistą inferencję sprawdzono w Chromium (widok mobilny 390 px). Test na fizycznych telefonach (Android i iPhone) pozostaje jawnie wskazanym krokiem odbioru.

---


## Cel bieżącej zmiany
Lokalne sugestie E5: kategoria i rodzaj firmowy/domowy na podstawie zatwierdzonych przykładów. Jawne polecenia mają pierwszeństwo. Brak płatności oznacza „nieokreślona”. Bez zgadywania płatności z historii, bez zmiany modelu wspólnego i bez ZIP-ów.

## Plan i stan
- [x] Sprawdzono kod 1.2.160, model ONNX FP32 i istniejące narzędzia w Środowiska.
- [x] Poprawić brakującą płatność w parserze, podglądzie, formularzach i imporcie.
- [x] Dodać lokalną usługę E5, ograniczoną do tego komputera; model tylko do odczytu.
- [x] Dodać sugestie kategorii/rodzaju z przykładem i ręcznym zastosowaniem.
- [x] Zachować działanie bez modelu, offline i na telefonie oraz ochronę przed spóźnionymi odpowiedziami.
- [x] Dostosować CMD, katalogi robocze i wynik BUILD (folder, bez ZIP).
- [x] Nadać wersję według czasu polskiego i odświeżyć zasoby PWA.
- [x] Testy parsera, płatności, sugestii, wyścigów, API i rzeczywistego modelu.
- [x] Uzupełnić instrukcję i wynik weryfikacji.

## Ustalenia techniczne
- Projekt jest edytowany na miejscu. Model: `D:\Users\Admin\Środowiska\Modele\multilingual-e5-base-d1287505` (nie modyfikować).
- Narzędzia już istnieją: Python311, Python 3.12.14 w podkatalogu Python, NodeJS.
- Własne zależności Bilansu i wyniki testów trafiają do `Środowiska\Bilans`.
- E5 nie jest trenowany ponownie. Porównuje teksty; sugestie wymagają zatwierdzenia.
- Nie zmieniamy historycznych płatności zapisanych jako gotówka: nie wiadomo, które były świadomym wyborem.
- Etap 161 nie obejmował modelu na telefonie (zrobione w etapie 162), wyszukiwania semantycznego ani automatycznego pomijania zewnętrznego AI.

## Zakończenie — 01.12.2026, Europe/Warsaw
Wdrożona wersja: **161 v01.12.26.1418**. Wszystkie punkty bieżącego zakresu wykonane.

### Dodatkowe naprawy wynikające z testów
- Zachowanie wybranej kategorii przed aliasami: Monitoring nie zmienia się na Elektronika podczas zapisu.
- Reguły uczą się dopiero po udanym zapisie; nieudany zapis nie uczy, a błąd nauki nie prowokuje duplikatu transakcji.
- Edycja, szybki wybór płatności i odrzucenie unieważniają oczekujące odpowiedzi; przycisk rozpoznawania zostaje odblokowany.
- Sprzeczne przykłady tej samej frazy z historii pozostają w zbiorze E5. Nie wolno ich usuwać przez deduplikację wyłącznie po tekście.

### Weryfikacja
- Parser: 22 przypadki bazowe oraz regresje blokady płatności i sortowania kategorii — OK.
- Podgląd i wszystkie pola — OK.
- Zapis i wyścigi: 7 przypadków, w tym błąd zapisu/błąd nauki — OK.
- E5 JS: ochrona jawnego rodzaju, kwoty/dat/płatności, nieznane/stare odpowiedzi, sprzeczne przykłady i awarie usługi — OK.
- Zachowanie wszystkich znanych kategorii przy normalizacji — OK.
- Python: 11 testów rankingu, ograniczeń wejścia, braku modelu oraz API (Host/Origin/token, brak cache, ograniczenie serwowanych plików) — OK.
- Spójność wersji, manifestów i plików cache PWA — OK.
- Rzeczywisty model CPU, dane syntetyczne: kable/monitoring → firmowe, zakupy jedzenia → domowe; sprzeczne przykłady „komputer” → bez sugestii rodzaju. Pierwsze uruchomienie i mała próbka: 2,690 s; powtórzenie z RAM poniżej 0,001 s. Nie jest to pomiar na całej historii ani ocena skuteczności produkcyjnej.
- Chromium: rzeczywisty E5 → ręczne zastosowanie → wybór BLIK → zapis → przeładowanie i kontrola IndexedDB — OK.
- Widok 390 px: bez poziomego przepełnienia. PWA offline rozpoznaje wpis bez płatności jako nieokreślony. API i token nie trafiają do cache — OK.
- BUILD.cmd uruchomiony z innego katalogu: OK. Gotowy folder również uruchomiono własnym URUCHOM.cmd i sprawdzono w przeglądarce.
- SHA-256 modelu ONNX zgodne z MODEL_INFO.txt: 84a4d426f7e87a6bf5bf195f0bae2c4a7d15f675b23ca96f42fab8326d7a77aa. Model bez zmian.
- Bez modeli, venv, logów, pyc i ZIP w źródłach. Projekt wraz z gotową kopią ma około 2,7 MiB.

### Gdzie są wyniki i narzędzia
- Gotowy program: `Bilans 161 v01.12.26.1418` obok BUILD.cmd. Dalszy rozwój w głównym folderze projektu, nie w gotowej kopii.
- Python bazowy: istniejący Python 3.12.14 w `Środowiska\Python`; zależności wyłącznie w `Środowiska\Bilans\venv`.
- Testy i instalacja: `Środowiska\Bilans\logs\testy.log`, `dependencies-install.log`, `e5-smoke.json`.
- Zrzuty kontrolne: `Środowiska\Bilans\logs\ui-final`. Użyto istniejących Playwright i Chromium w Środowiska, bez dodatkowej instalacji przeglądarki.
- Testy bez tworzenia kolejnego wyniku: `powershell -NoProfile -ExecutionPolicy Bypass -File tools\manage.ps1 -Mode Test`.
- Uzupełnione po pierwszym BUILD pliki narzędzi/test runnera i komunikat anulowania E5 skopiowano pojedynczo do gotowego folderu oraz stagingu; nie robiono ZIP ani kopii całego projektu.

### Ograniczenia i ewentualne kolejne etapy (poza bieżącym zakresem)
- Nie przeglądano ani nie zmieniano prywatnej historii finansowej użytkownika. Próby wykorzystują oddzielne profile testowe i sztuczne transakcje.
- Jakość podpowiedzi na rzeczywistej historii trzeba ocenić podczas używania; progi nie są skalibrowanym prawdopodobieństwem.
- Wyszukiwanie semantyczne oraz automatyczne zastępowanie zewnętrznego AI pozostają osobnymi możliwymi zadaniami (model mobilny: zrobione w etapie 162).
- Ustawiony zewnętrzny dostawca AI nadal otrzymuje tekst zgodnie z dotychczasową konfiguracją. Lokalny E5 nie wysyła swoich danych do chmury.

---

## Zakończenie etapu 162 — 01.12.2026, Europe/Warsaw
Wdrożona wersja: **162 v01.12.26.1627** (cache PWA `portfel-pro-162-0112261627`). Wszystkie punkty planu etapu 162 wykonane. Zakres rozszerzony zgodnie z decyzją użytkownika: wszystkie telefony, nie tylko Motorola.

### Co wdrożono
- **Model i źródła (przypięte):** `intfloat/multilingual-e5-base`, rewizja HF `d128750597153bb5987e10b1c3493a34e5a4502a` (ta sama co `Środowiska\Modele\multilingual-e5-base-d1287505`), pliki `onnx/model.onnx` (1 110 059 084 B, SHA-256 `84a4d426…a77aa` — identyczny z modelem komputera), `onnx/tokenizer.json` (17 082 660 B, `62c24cdc…75626`), `onnx/tokenizer_config.json` (418 B). Runtime: `onnxruntime-web` 1.31.1, plik `ort-wasm-simd-threaded.asyncify.wasm` (28 747 738 B, `ca319e95…944ec`) z jsDelivr — suma zgodna z tarballem npm. Razem ok. 1,16 GB. W `src/e5-core.js` zapisano rozmiary, SHA-256 całych plików i każdej części 32 MiB (34 części modelu); sumy części policzono z pliku o zweryfikowanej sumie LFS.
- **Runtime w projekcie (mały, bez zmian):** `src/vendor/onnxruntime-web-1.31.1/ort.webgpu.min.mjs` + `ort-wasm-simd-threaded.asyncify.mjs` (MIT) oraz `src/vendor/tokenizers-0.2.0/tokenizers.min.mjs` (`@huggingface/tokenizers`, Apache-2.0); razem ok. 160 kB, w cache PWA. Duży `.wasm` nie jest w projekcie — pobierany razem z modelem i podawany jako `wasmBinary`. Tokenizacja JS identyczna z Pythonem `tokenizers` (sprawdzone na tekstach z polskimi znakami).
- **Pobieranie na żądanie** (Ustawienia → Lokalne podpowiedzi E5 → „Pełny model E5 na tym urządzeniu”): nic nie jest pobierane przed kliknięciem; rozmiar, pasek postępu z prędkością, „Anuluj pobieranie”, „Wznów pobieranie (pozostało …)”, „Sprawdź kompletność plików” (ponowne SHA-256, usuwa tylko złe części), „Wczytaj i sprawdź model”, „Usuń model z urządzenia” (tylko model i wektory; wpisy, reguły i ustawienia bez zmian). Każda część: żądanie `Range`, kontrola `Content-Range`, długości i SHA-256; 3 ponowienia; serwer bez Range dla dużego pliku jest odrzucany. Ostrzeżenie przy sieci komórkowej/oszczędzaniu danych; Wake Lock ekranu w trakcie pobierania.
- **Przechowywanie poza cache wersji:** Cache Storage `bilans-e5-model-d1287505` (części + znacznik kompletności z identyfikatorem manifestu). Service worker i „Odśwież program” kasują tylko `portfel-pro-*`/`bilans-pwa-*`, więc model przeżywa aktualizacje. Reset fabryczny pyta osobno, czy usunąć model. Przed pobraniem `navigator.storage.estimate()` (brak miejsca → komunikat z liczbami) i `navigator.storage.persist()` (wynik pokazany użytkownikowi). Przerwane połączenie, `QuotaExceededError`, zamknięcie aplikacji → gotowe części zostają, wznowienie pobiera tylko brakujące.
- **Web Worker** `src/e5-worker.js` (moduł): wczytuje runtime, słownik i model wyłącznie z Cache Storage; WebGPU tylko gdy adapter ma limity bufora ≥ 733 MB (macierz słownika 250 002 × 768 × 4 B), w przeciwnym razie albo po błędzie WebGPU — ten sam model na WebAssembly (1 wątek bez cross-origin isolation, np. GitHub Pages). Tokenizacja i pooling jak `e5_service.py` (`query:` po obu stronach, 256 tokenów, mean pooling z maską, L2). Wektory: RAM (LRU 4096) + IndexedDB `bilans-e5-vectors-d1287505` (do 20 000, potem czyszczone). Worker nie ma żadnych wywołań sieciowych; opisy nigdzie nie są wysyłane.
- **Lokalne API komputera zachowane bez zmian:** przy `127.0.0.1/localhost` (URUCHOM.cmd) pierwszeństwo ma `/api/e5`; model w przeglądarce jest rezerwą tylko, gdy usługa jest niedostępna. `server.py` podaje `.mjs/.js` jako `text/javascript` i `.wasm` jako `application/wasm` niezależnie od rejestru Windows.
- **Podgląd:** te same funkcje `requestE5Suggestions` / `applyE5Suggestion` w `app.js` — jawne polecenia mają pierwszeństwo, płatność, kwota, data i typ nie są zmieniane, podpowiedź wymaga kliknięcia. Ochrona przed starymi odpowiedziami: licznik generacji + identyfikator zadania workera, „cancel” przy nowym rozpoznaniu/edycji (worker przerywa między partiami), pomijanie wyników o nieaktualnym id.
- **Telefony, RAM i ograniczenia przeglądarek:** `navigator.deviceMemory` < 4 GB → bez automatycznego wczytania, konkretny komunikat, parser działa (ręczna próba możliwa). Błąd alokacji/`RangeError`/OOM → komunikat „za mało pamięci RAM … model nie został zamieniony na mniejszy”. Zatrzymanie workera → komunikat i parser. Przeładowanie karty podczas wczytywania (typowe dla Safari na iPhonie przy braku pamięci) jest wykrywane przy następnym starcie (znacznik w localStorage) → brak automatycznej ponownej próby. Brak WebAssembly SIMD / modułowych workerów / Cache Storage (HTTP bez TLS) → konkretny komunikat. Na iPhonie/iPadzie dodatkowa notatka (limit pamięci karty, instalacja na ekranie początkowym, by iOS nie usuwał plików).
- **CSP** w `index.html`: `connect-src` dopuszcza `https://huggingface.co https://*.huggingface.co https://*.hf.co https://cdn.jsdelivr.net` (HF przekierowuje pliki LFS/Xet na `*.hf.co`), `script-src` dodano `'wasm-unsafe-eval'`. Bez tej zmiany pobieranie było blokowane — wykryte testem w przeglądarce.
- **Wersja i dokumentacja:** `162 v01.12.26.1627` w `version.json`, `APP_VERSION` (app.js, service-worker.js), `CACHE_NAME`, manifestach, `index.html`, `voice/index.html`, adresie workera i jego imporcie. README: sekcja „E5 na telefonie / w przeglądarce”, testy, poprawiona niespójność nazwy cache (historyczny wpis 158 podawał `portfel-pro-v1-2-v159`; poprawnie `v158`, od 161 schemat `portfel-pro-<numer>-<DDMMRRGGMM>`). Pomoc w programie: karta „3a. Podpowiedzi E5 na telefonie”.
- **BUILD/URUCHOM:** bez zmian w CMD (katalog z `%~dp0`). `tools\manage.ps1 -Mode Test/Build` sprawdza dodatkowo składnię `src\e5-core.js` i `src\e5-worker.js` (kopia `.mjs` w `Środowiska\Bilans\temp`, usuwana po sprawdzeniu) i uruchamia nowy `tests\e5-browser.test.mjs`. BUILD kopiuje `src` rekurencyjnie, więc `src\vendor` trafia do gotowego folderu. Model nie trafia do projektu ani do wyniku BUILD.

### Zmienione i dodane pliki
- Dodane: `src/e5-core.js`, `src/e5-worker.js`, `src/vendor/onnxruntime-web-1.31.1/` (`ort.webgpu.min.mjs`, `ort-wasm-simd-threaded.asyncify.mjs`, `LICENSE.txt`), `src/vendor/tokenizers-0.2.0/` (`tokenizers.min.mjs`, `LICENSE.txt`), `tests/e5-browser.test.mjs`, `tests/e5-browser-parity.mjs`, `tests/browser-e5-phone.cjs`.
- Zmienione: `src/e5.js`, `src/app.js` (wersja + pytanie o model przy resecie fabrycznym), `src/styles.css`, `index.html`, `service-worker.js`, `manifest.webmanifest`, `manifest-voice.webmanifest`, `voice/index.html`, `version.json`, `runtime/server.py`, `tools/manage.ps1`, `tests/release.test.mjs`, `tests/test_e5.py`, `.gitattributes` (`src/vendor/** -text -diff`, aby Git nie zmieniał bajtów plików z sumami), `README.md`, `RAPORT_PROGRAMISTY.md`.

### Weryfikacja (01.12.2026, ok. 16:27–16:29 Europe/Warsaw)
- JS: parser 30 kontroli, podgląd, zapis i wyścigi 7, E5 klient komputera 6, wersja/manifesty/cache — OK (bez regresji płatności karta/BLIK/gotówka/nieokreślona).
- Nowy `e5-browser.test.mjs` — OK: przypięcie rewizji, rozmiary i sumy części, brak plików small/kwantyzowanych, niezmienione pliki vendor, osobny cache, CSP; przerwanie → wznowienie tylko brakujących części, ponowienie uszkodzonej części, anulowanie, trwały błąd SHA-256, serwer bez Range, kontrola kompletności, usunięcie samego modelu; ranking 1:1 z Pythonem, obcinanie 256 tokenów; worker pod podścieżką GitHub Pages, ponowne użycie modelu, pomijanie starych odpowiedzi, awaria workera, brak RAM, urządzenie 2 GB, przerwane wczytywanie.
- Python: 12 testów (w tym nowy: typ MIME modułów workera) — OK.
- Zgodność numeryczna na prawdziwym modelu (`e5-browser-parity.mjs`): wektory onnxruntime-web WASM + tokenizers.js = `e5_service.py` (onnxruntime CPU), maks. różnica 1,15·10⁻⁷.
- Chromium (headless, trwały profil, widok telefonu 390 px, UA Android, aplikacja pod `/Bilans-PWA-/` jak GitHub Pages, lustro HTTPS pod adresami HF/jsDelivr z przekierowaniem jak HF CDN, wszystkie inne hosty zablokowane) — `browser-e5-phone.cjs` OK: brak pobierania przed kliknięciem; przerwanie sieci po 3 częściach → komunikat i „Wznów”; anulowanie przy ~300 MB i restart aplikacji → stan zachowany; wznowienie pobrało tylko 25 brakujących części; wczytanie w Web Workerze 13,4 s (WASM, 1 wątek; WebGPU niedostępne w headless → komunikat i procesor); podpowiedź Monitoring/firmowe 0,4 s, płatność „nieokreślona”; „prywatnie … karta” zostaje domowe/karta; stara odpowiedź nie pojawia się w nowym podglądzie; brak poziomego przepełnienia; **offline po restarcie** — aplikacja, runtime i model z urządzenia, podpowiedź po 14,5 s (z wczytaniem); urządzenie 2 GB → komunikat, parser; wykrycie przerwanego wczytywania; kontrola SHA-256; usunięcie modelu i wektorów, wpisy nietknięte; do serwerów plików wyłącznie GET przypiętych plików z Range (81 żądań), zero błędów JS.
- Dotychczasowy `browser-e5.cjs` (komputer, usługa `/api/e5` z prawdziwym modelem) — OK: E5 → zastosowanie → BLIK → zapis → przeładowanie; widok 390 px; offline PWA; API poza cache.
- Projekt: bez modeli, venv, logów, pyc, node_modules i ZIP; ok. 3,2 MiB razem ze starym gotowym folderem 161. Na tym etapie nie uruchamiano BUILD.cmd na Windows (brak Windows w środowisku testowym) — gotowy folder `Bilans 162 v01.12.26.1627` powstanie przy pierwszym BUILD.cmd u użytkownika (uruchamia też wszystkie testy).

### Ograniczenia
- **Nie testowano na fizycznych telefonach** (Android, iPhone) ani na prawdziwym GitHub Pages i prawdziwym pobieraniu 1,16 GB z Hugging Face na telefonie. Do odbioru przez użytkownika — instrukcja niżej.
- Pełny FP32 to ok. 1,1 GB danych w pamięci + bufor obliczeń: telefony z 4 GB RAM i mniej najpewniej się nie wczytają; iPhone (limit pamięci karty Safari) może nie wczytać modelu — wtedy komunikat i parser, model nie jest zamieniany. Wydajność WASM na telefonie będzie wyraźnie niższa niż w teście (1 wątek; pierwsze obliczenie 200 przykładów może trwać kilkadziesiąt sekund, potem wektory są w IndexedDB).
- WebGPU nie zostało sprawdzone na prawdziwym GPU (headless bez adaptera). Na większości telefonów limit bufora GPU jest mniejszy niż 733 MB — wtedy automatycznie procesor (ten sam model).
- Dane PWA (wpisy, model) są per adres strony; model pobrany na GitHub Pages nie jest widoczny pod `127.0.0.1` i odwrotnie. Przeglądarka może usunąć model przy braku miejsca, jeśli nie przyznała trwałego przechowywania — aplikacja to wykrywa i proponuje ponowne pobranie (wznowienie).
- Źródło modelu (Hugging Face) i runtime (jsDelivr) muszą być dostępne przy pierwszym pobraniu; zmiana po ich stronie nie przejdzie niezauważona (SHA-256), ale uniemożliwi pobranie do czasu aktualizacji manifestu.

### Jak przetestować na telefonie
1. Opublikuj (gdy zlecone) albo otwórz wersję 162 przez HTTPS, np. GitHub Pages; sprawdź w Ustawieniach wersję `162 v01.12.26.1627` (w razie potrzeby „Odśwież program”). Najlepiej zainstaluj aplikację na ekranie początkowym.
2. Wi-Fi, min. 1,5 GB wolnego miejsca. Więcej → Ustawienia → Lokalne podpowiedzi E5 → **Pobierz model (1,16 GB)**. Sprawdź pasek postępu; w połowie kliknij **Anuluj pobieranie**, zamknij i otwórz aplikację, kliknij **Wznów pobieranie** — pobieranie ma ruszyć od miejsca przerwania. Opcjonalnie wyłącz Wi-Fi w trakcie → komunikat „Pobieranie przerwane…”, potem wznów.
3. Po komunikacie „Model pobrany i sprawdzony” kliknij **Wczytaj i sprawdź model**. Zanotuj czas i tryb (GPU/procesor) albo treść komunikatu o braku RAM.
4. W Bilansie zapisz wpis z ręcznie wybraną kategorią (np. „przewód do monitoringu u klienta 40 zł”, kategoria Monitoring, firmowe), potem rozpoznaj podobny tekst bez płatności („nowy przewód do kamer u klienta 50 zł”) — ma pojawić się „Podpowiedź z podobnych wpisów”, a płatność zostać „nieokreślona”. Sprawdź też „prywatnie … karta” (rodzaj domowe, płatność karta).
5. Włącz tryb samolotowy, zamknij i uruchom aplikację ponownie, rozpoznaj tekst — podpowiedź ma działać offline.
6. **Sprawdź kompletność plików**, potem **Usuń model z urządzenia** — wpisy mają zostać, miejsce zwolnione (ustawienia przeglądarki → dane witryny).
7. Powtórzyć na co najmniej jednym Androidzie (np. Motorola Edge 50 Ultra, Chrome) i jednym iPhonie (Safari, aplikacja z ekranu początkowego). Wynik (czas wczytania, tryb, ewentualny komunikat) dopisać do tego raportu.

