# CHANGELOG — Bilans / Portfel PRO

Historia zmian. Aktualny stan projektu: [RAPORT_PROGRAMISTY.md](RAPORT_PROGRAMISTY.md).

## 3.0 v23.12.26.0933 (23.12.2026)

**Dopracowanie ekranu Start, nagłówka i menu „Więcej”**

- Usunięto napis „+ Nowy wpis” nad polem wpisu (pole, „Jak dyktować?”, Dyktuj i Rozpoznaj zostają; nagłówek pozostał tylko dla czytników ekranu).
- Wszystkie kafelki Startu mają ozdobny lewy pasek jak „W portfelu teraz”: Przychody – stonowany kolor przychodu, Wydatki – kolor wydatku, Wynik firmy – przygaszony akcent motywu.
- Nagłówek „Portfel PRO” przyjmuje kolory wybranego motywu (również rubinowego i ciemnego) zamiast stałej bieli.
- Menu „Więcej”: etykiety powiększone do 16 px i skalowane ustawieniem „Rozmiar czcionki” (np. 20,8 px przy bardzo dużej); dolna belka zakładek nadal mieści się bez przepełnienia.

## 3.0 v23.12.26.0913 (23.12.2026)

**Poprawki wyglądu, kontrastu pól i dolnej belki na Androidzie**

- **Dolna belka i bezpieczne marginesy (Android / PWA):** dodano obsługę wcięć systemowych w natywnym `tools/android/MainActivity.java` (`ViewCompat.setOnApplyWindowInsetsListener` dla paska stanu, wcięcia ekranu, paska nawigacji 3-przyciskowej i gestów oraz klawiatury, plus synchronizacja motywu pasków przez `BilansNativeUI`). W CSS wprowadzono zmienne `--safe-top` i `--safe-bottom`, dzięki czemu dolna belka zakładek, pływający pasek „Zatwierdź pozycję”, menu „Więcej” i komunikaty zawsze mieszczą się ponad nawigacją systemową i nie zachodzą na siebie.
- **Czytelność ekranu pozycji i kontrast w całej aplikacji:** naprawiono zbyt szeroką regułę stylowania przycisków w `src/styles.css`, która nadawała kafelkom pól pozycji (`.parse-tile-toggle`) i pustym dniom kalendarza (`.year-day`) ciemne tło akcentu. Pola „Kategoria”, „Ilość”, „Typ”, „Kwota”, „Data”, „Płatność”, „Rodzaj”, „Sklep”, „Magazyn” i „Opis” mają teraz jasne tło z wyraźnymi podpisami i wartościami (kontrast zgodny z WCAG AA w trybie jasnym i ciemnym), bez łamania słowa „Przychód” na dwie linie i bez ucinania daty.
- **Profesjonalna paleta kolorów i przyciski:** zastąpiono cukierkowe, jaskrawe odcienie stonowaną, profesjonalną paletą finansową we wszystkich motywach (w tym domyślnym klasycznym i diamentowym). Przyciski główne, pomocnicze, ostrzegawcze i aktywna zakładka zyskały subtelne gradienty, delikatny połysk górnej krawędzi i lekką głębię przy pełnej czytelności napisów.

## 3.0 v23.12.26.0718 (23.12.2026)

**Naprawa eksportu kopii danych (JSON) i odświeżenie wyglądu**

- **Eksport kopii JSON (PC, PWA i Android APK):** w trybie lokalnym usunięto blokadę brakujących lat bufora — pełna kopia lokalna zawsze się generuje bez komunikatu o połączeniu z internetem; w trybie Dropbox przy braku części lat offline pojawia się okno z opcją zapisania kopii lokalnej bez brakujących lat.
- **Okno zapisu kopii:** dodano awaryjny przycisk „Kopiuj JSON” do schowka, usunięto przedwczesne zamykanie okna przed arkuszem udostępniania, błędy eksportu pokazują się w oknie dialogowym, a w aplikacji Android APK zapis trafia bezpośrednio do folderu Pobrane przez natywny mostek (`BilansNativeExport`).
- **Wygląd i typografia:** nowa czysta paleta kolorów (neutralne jasne tło, białe karty, jeden kolor akcentu, kolor kafelka bilansu zawsze zgodny ze znakiem kwoty), spójna 6-stopniowa skala czcionek, czytelne nieaktywne przyciski, bardziej zwarty ekran Start (pole „Nowy wpis” widoczne bez przewijania), skrócone imieniny w nagłówku, czystsza Historia z menu akcji `⋯`, zwijane sekcje w Ustawieniach, brak nakładania się komunikatów na pasek Raportów oraz ograniczona szerokość na komputerze.
- **Porządki w kodzie:** usunięto 5 nieużywanych funkcji w `src/modules/parser.js` (ESLint: 0 błędów) i zlikwidowano zbędne zapytania `/api/embed/status` w aplikacji natywnej.

## 3.0 v17.12.26.0725 (17.12.2026)

Główny numer wersji: **3.0** (wcześniej 164). Android: `versionName 3.0`, `versionCode 165`, plik `Bilans-3.0.apk`.

**Ekran Start i Raporty (nowy układ)**

- Start: „W portfelu teraz” i „Ten miesiąc (bilans)”; niżej wynik firmy / wypłata, przychody, wydatki; „Paragon / szybkie AI” z przyciskiem 🎤 Dyktuj; „Ostatnie 3 wpisy”. Kafelek „Dzisiaj” usunięty, kafelki „Raportu głównego” zwinięte na dole.
- Raporty: jeden okres dla całej zakładki (`‹ Miesiąc RRRR ›`, Miesiąc / Rok), podsumowanie 2×2 z % zmiany względem poprzedniego okresu, portfel (Ustaw stan, Bankomat / Bank), kategorie z filtrem Wszystko / Firmowe / Domowe (wydatki i przychody osobno, paski, Suma, kliknięcie → Historia z filtrem), grupy i wnioski dla wybranego okresu (liczba wpisów „Inne” z przyciskiem Uporządkuj). Pusta sekcja „Raport główny” usunięta, dymek zakładki zaktualizowany.

**Portfel**

- „Ustaw stan” zamiast stałego „Stanu początkowego”: zapisuje korektę (cel − stan wyliczony) w historii z możliwością cofnięcia. „Bankomat / Bank” – wypłata (+) / wpłata do banku (−), poza przychodami i wydatkami, w kopii JSON (scalanie po identyfikatorach, usunięte pozostają usunięte).
- Liczenie według `entryDate` (nie `createdAt`); pełna migracja `portfel-pro-wallet-state-v2`.

**Płatność**

- Brak słowa o płatności → „gotówka” (w podglądzie „Gotówka (domyślnie)” + szybki wybór Karta / BLIK / Przelew). Jawne słowa zawsze wygrywają. Formularz domyślnie „Gotówka”.

**Grupy**

- Liczone na bieżąco: grupa wybrana ręcznie → pasująca reguła → kategoria. Zapisana „zamrożona” grupa nie jest już używana. Zawężona reguła „Antena satelitarna” (migracja tylko niezmienionej reguły). Wydatek bez rodzaju spoza kategorii firmowych = domowy.

**EmbeddingGemma 2 (z wersją tekstową bez modelu)**

- Naprawiony wyścig: przyjęcie sklepu / magazynu / tagów nie kasuje podpowiedzi kategorii (odcisk tylko pól użytkownika). Bez limitu 30 pozycji – porcje po 30.
- `inventoryProduct` rzeczywiście przekazywany do magazynu (ruch bez zewnętrznej AI).
- Podpowiedzi tagów, grupy i rodzaju z najbliższych wpisów historii; w formularzu ręcznym podpowiedzi kategorii i sklepu jako przyciski.
- Duplikaty: formularz ręczny, import kopii, ta sama partia „Rozpoznaj”.
- „Uporządkuj Inne”, łączenie podobnych opisów w Grupach, nietypowe kwoty i opisy niepasujące do kategorii we Wnioskach.
- Wyszukiwanie po znaczeniu w Magazynie i w Bazie tagów (z rezerwą tekstową).

**Testy**: nowy `tests/v30.test.mjs` (17 testów); zaktualizowane oczekiwania (domyślna gotówka, format wersji 3.0); testy UI 390×844 z modelem i bez.

## 164 (16.12.2026)

**Model znaczeniowy: EmbeddingGemma 2 zamiast E5**

- google/embeddinggemma-2 (ONNX: onnx-community/embeddinggemma-2-ONNX, rewizja przypięta `daa72c51…`, licencja Apache 2.0), wektory 768, prefiks `task: sentence similarity | query: `.
- Precyzja: **FP32** (1,15 GB do pobrania), gdy przeglądarka zgłasza ≥ 8 GB RAM; inaczej **FP16** (603 MB; wektory praktycznie identyczne z FP32, podobieństwo 0,9999997). Poniżej 3 GB – model wyłączony z komunikatem. Wariant q8 odrzucony: onnxruntime-web 1.31.1 nie ma operatora GatherBlockQuantized (sprawdzone w Chrome).
- SHA-256 każdej części 32 MiB i całych plików, pobieranie z wznowieniem, „Wczytaj i sprawdź”, Usuń – jak dotąd. Bez modelu wszystko działa na parserze i dopasowaniu tekstowym.
- Komputer (URUCHOM): `runtime/embed_service.py`, ten sam model FP32; API `/api/embed/status`, `/api/embed/vectors`. BUILD pyta, czy pobrać model.
- **E5 usunięty całkowicie** (kod, manifest, usługa, UI, testy). Ustawienia `bilans-e5-*` przenoszone automatycznie. Stary pobrany model E5 (Cache Storage, do 1,16 GB) – przycisk **Usuń stary model E5** z potwierdzeniem; nic nie jest usuwane samo.

**Nowe funkcje (każda działa także bez modelu)**

- **Sklep i magazyn w podglądzie** – kafelek z propozycją („Sklep: Biedronka? (podobna nazwa)”, Przyjmij / Zmień); ok. 48 znanych sklepów z aliasami („biedra”, „w Żabce”, „orlenie”), sklepy z historii, pozycje magazynu. Program uczy się z zapisanych wyborów (bez słów ogólnych, niejednoznaczne wyłączane).
- **Szukaj po znaczeniu** w Historii – łączy się z pozostałymi filtrami; wyniki od najlepszych z procentem podobieństwa (próg 87%). Wektory w IndexedDB z identyfikatorem modelu, liczone w tle, po zmianie modelu od nowa. Bez modelu – wyszukiwanie tekstowe z tolerancją literówek.
- **Duplikaty** – ostrzeżenie przy zapisie (pojedynczym i „Zatwierdź wszystkie”: zapisz wszystkie / pomiń duplikaty / anuluj) oraz narzędzie **Znajdź duplikaty** (Połącz / Usuń ten / To nie duplikat). Kwota ±1%, data ±3 dni, podobny opis; nic nie jest usuwane automatycznie; „To nie duplikat” zapamiętywane.

**Testy**: nowe `tests/semantic.test.mjs` i `tests/test_embed.py`; testy UI 390×844 z modelem i bez; ocena E5 kontra Gemma w RAPORT_PROGRAMISTY.md.

## 163 v16.12.26.2109 (16.12.2026)

**Funkcje dla użytkownika**

- Lepszy parser lokalny: przykład „Wydatki firmowy 13 zł karta spodnie” → Odzież, firmowe, karta, bez tagów „parser”/„ai”; kilka pozycji w jednym tekście; słowa „firmowe/domowe” tylko dla swojej linii (lub nagłówka); kwota bez „zł” w liście nie ginie; „tys/k/mln/50,-/zł gr”.
- „Zatwierdź wszystkie (N)” z dymkiem **Cofnij**.
- Pływający pasek zapisu nad dolnym menu (telefon) z liczbą pozycji i sumą.
- Edycja kafelków w miejscu (typ, kwota, data, płatność, rodzaj, kategoria, ilość, opis), obsługa klawiatury.
- Pasek „Jest nowa wersja – Odśwież”, ustawienia prywatności, diagnostyka (dziennik błędów), stronicowanie historii.

**Poprawki z audytu 162** (46 z 51 zrobionych; szczegóły i pozostałe w RAPORT_PROGRAMISTY.md)

- **P1** – SW: nawigacja network-first (limit 3,5 s), potem cache; pasek „Jest nowa wersja – Odśwież”, przeładowanie dopiero po kliknięciu (SKIP_WAITING + controllerchange). Test UI 390×844.
- **F1** – Ścisła walidacja RRRR-MM-DD / DD.MM.RRRR, lata 1900–2100, kontrola istnienia dnia (Date.UTC). Błędna data → wpis odrzucony albo „do sprawdzenia” w podglądzie. tests/import.test.mjs.
- **F2** – „Zastąp” w jednej transakcji IndexedDB (applyEntryChanges, abort przy błędzie), znaczniki usunięć w tej samej transakcji; automatyczna kopia przed zastąpieniem (kv + pobranie pliku).
- **F3** – Magazyn, portfel i znaczniki usunięć przeniesione do IndexedDB (kv-store, DB v5 z migracjami); błąd zapisu (np. QuotaExceededError) daje trwały komunikat zamiast cichej utraty.
- **S1** – Skrypty inline przeniesione do src/boot.js, manifest jako statyczny <link>; CSP bez 'unsafe-inline' w script-src. (GitHub Pages nie pozwala ustawić nagłówków – CSP w <meta>.)
- **S2** – Opcja „klucz AI tylko na czas sesji”, przycisk „Zapomnij klucze”, „Rozłącz Dropbox”; CSP bez 'unsafe-inline'. Ryzyko opisane w README (Prywatność). Token Dropboxa nadal w localStorage (potrzebny do automatycznej synchronizacji).
- **S3** – Osobna zgoda „Wysyłaj tekst do zewnętrznego AI” (domyślnie wyłączona); bez niej „Rozpoznaj” działa tylko lokalnie.
- **S4** – dropboxApiArg escapuje znaki spoza ASCII jako \uXXXX (test w tests/security.test.mjs).
- **F4** – Sumy liczone w groszach (money.js: toCents/fromCents/sumMoney), formatMoney bez „-0”. tests/money.test.mjs.
- **F5** – Typ z jawnego pola albo ze znaku kwoty (ujemna → wydatek); dodatnia kwota bez typu → wydatek oznaczony „do sprawdzenia” w podglądzie importu. Testy importu.
- **F6** – Walidacja createdAt/updatedAt (przyszłe daty odrzucane), paymentMethod, scope, tags, quantity; flagi importu usuwane przed zapisem.
- **F7** – Scalanie: najpierw licznik zmian rev, potem czas; znaczniki czasu > 1 dzień w przyszłości ignorowane; magazyn scalany per pozycja.
- **F8** – „2,5 tys”, „3 tys.”, „5k”, „1,2 mln”, „50,-”, „87 zł 98 gr” rozpoznawane poprawnie (tests/parser.test.mjs).
- **A1** – app.js podzielony na ~45 modułów ES w src/modules/ (parser, db, import, dropbox, magazyn, raporty, UI…); app.js tylko łączy moduły.
- **A2** – Brak pustych catch; błędy trafiają do dziennika (Więcej → Ustawienia → Diagnostyka: Kopiuj/Wyczyść).
- **A3** – detectCategory nie czyta formularza – typ, rodzaj i kategorię zapasową podaje wywołujący.
- **W2** – Historia renderuje po 100 wierszy („Pokaż kolejne”) i tylko jeden widok (karty na ekranie ≤ 640 px, tabela powyżej).
- **W3** – Import i synchronizacja roku zapisują wpisy jedną transakcją (addManyEntries/applyEntryChanges), jedno przeładowanie na końcu.
- **U1** – Wyraźny :focus-visible (obrys 2–3 px w kolorze akcentu) dla pól i przycisków.
- **T1** – Nowe testy: import, eksport/kopia, kwoty, storage/IndexedDB, bezpieczeństwo, „Zatwierdź wszystkie”; testy UI w Chrome (offline po SW, pasek aktualizacji).
- **B1** – upload_to_github.ps1 bez git config --global – autor ustawiany tylko w tymczasowej kopii repozytorium.
- **B2** – upload_to_github.ps1 i manage.ps1 zapisane jako UTF-8 z BOM (+CRLF); składnia sprawdzona parserem PowerShell 7 (Windows PowerShell 5.1 nie był dostępny).
- **B3** – Pozostały katalog roboczy po przerwanym BUILD jest usuwany na starcie; przy błędzie sprzątanie stagingu.
- **B4** – BUILD ma numerowane etapy [n/7] i wypisuje wyniki testów na ekran oraz do logu (Tee-Object); jasne komunikaty BŁĄD.
- **S5** – Klucz Gemini w nagłówku x-goog-api-key (także w magazynie/AI), nie w adresie URL.
- **S6** – Domyślnie lokalna lista imienin, API tylko po zgodzie „Imieniny z internetu”; przy mikrofonie informacja, że dyktowanie przetwarza dźwięk na serwerach dostawcy przeglądarki.
- **S7** – Opcjonalne szyfrowanie plików w Dropboxie: AES-GCM 256, klucz z hasła PBKDF2-SHA256 (310 000 iteracji); hasło nie jest zapisywane.
- **S9** – SW zapisuje dla nawigacji tylko czysty klucz ./index.html (bez parametrów, w tym code/state).
- **F9** – DB_VERSION 5 z krokowymi migracjami (DB_MIGRATIONS), obsługa onblocked i onversionchange (zamknięcie bazy).
- **P2** – Jedno źródło prawdy version.json; tools/bump_version.mjs ustawia wersję i ?v= we wszystkich plikach, --check w BUILD i w testach.
- **P3** – Ikony (także mikrofonu i w manifestach) mają ?v= jak reszta zasobów.
- **P4** – Manifest jako statyczny <link id=appManifest>, src/boot.js przełącza go dla ?action=voice (bez document.write).
- **P5** – SW rejestrowany zawsze jako ./service-worker.js (bez parametru), updateViaCache: 'none'.
- **A4** – Martwy kod usunięty; ESLint (recommended) czysty i uruchamiany w BUILD.
- **U2** – --muted przyciemniony do #556274 (ok. 5:1).
- **U4** – Menu „Więcej”: strzałki góra/dół, Home, End i Escape.
- **U5** – Przeniesienie wpisu i usuwanie przez okna programu (pole daty, potwierdzenie) zamiast window.prompt/confirm.
- **U6** – textarea#voiceText ma etykietę <label>.
- **T2** – Testy importują moduły ES bezpośrednio (node:test), bez wycinania kodu regexem i vm.
- **B5** – GRADLE_USER_HOME=Środowiska\Gradle, Maven w Środowiska\Maven\repository, PIP_CACHE_DIR i npm_config_cache w Środowiska.
- **B6** – Python 3.12.10 do Środowiska\Python312 (sprawdzany podpis instalatora), Node v22.24.0 do Środowiska\NodeJS22 (przypięty SHA-256).
- **B7** – Wynik w dist\Bilans-163: tylko aplikacja, runtime, URUCHOM.cmd i tools\manage.ps1 (bez testów, BUILD, uploadu i README programisty).
- **B8** – Wersja i ?v= czytane z version.json; commit „Portfel PRO <wersja>”.
- **B9** – .gitignore: *.zip, logs/, temp/, cache/, *.onnx, *.wasm, .env, dist/, build/, node_modules/.
- **D1** – RAPORT_PROGRAMISTY.md opisuje tylko stan 163; historia przeniesiona do CHANGELOG.md.
- **D3** – README: sekcje „Prywatność i przepływ danych” i „Format kopii JSON”.

**Pliki**: app.js podzielony na moduły `src/modules/`; nowe `src/boot.js`, `voice/redirect.js`, `tools/bump_version.mjs`, `eslint.config.mjs`, `CHANGELOG.md`, testy `approve-all`, `import`, `money`, `security`, `storage` (+ `tests/helpers/env.mjs`); usunięty `tests/parse-race.test.mjs` (testował wycinany regexem app.js).

## 162 v01.12.26.1627 (01.12.2026)

- **Pełny E5 na telefonie i w wersji internetowej (GitHub Pages).** W **Więcej → Ustawienia → Lokalne podpowiedzi E5** można pobrać ten sam pełny model `intfloat/multilingual-e5-base` FP32 (bez kwantyzacji, bez automatycznej zamiany na mniejszy). Dotyczy każdego nowoczesnego telefonu (Android: Chrome/Edge/Firefox/Samsung Internet; iPhone/iPad: Safari 16.4+), tabletu i komputera.
- Pobieranie wyłącznie po kliknięciu: rozmiar (ok. 1,16 GB), pasek postępu, **Anuluj pobieranie**, **Wznów pobieranie** (gotowe części 32 MiB zostają), kontrola SHA-256 każdej części, **Sprawdź kompletność plików**, **Usuń model z urządzenia** (usuwa tylko model i jego wektory).
- Przed pobraniem sprawdzane jest wolne miejsce (`navigator.storage.estimate`) i prośba o trwałe przechowywanie (`navigator.storage.persist`). Brak miejsca, przerwane połączenie lub zamknięcie aplikacji kończą się konkretnym komunikatem i możliwością wznowienia.
- Model działa w Web Workerze (`src/e5-worker.js`, onnxruntime-web 1.31.1, WebGPU gdy GPU przyjmie pełny model, inaczej WebAssembly na procesorze). Po pobraniu działa offline, także pod podścieżką repozytorium GitHub Pages. Opisy wpisów nie są nigdzie wysyłane.
- Za mało RAM (urządzenie zgłasza < 4 GB, błąd alokacji, zatrzymanie workera lub przeładowanie karty przez system — np. Safari na iPhonie) → komunikat i zwykły parser, bez cichej zmiany modelu. Ponowną próbę uruchamia przycisk **Wczytaj i sprawdź model**.
- Podpowiedzi trafiają do tego samego podglądu co na komputerze: jawne polecenia mają pierwszeństwo, płatność nie jest zgadywana, stare odpowiedzi są pomijane. Na komputerze przez URUCHOM.cmd nadal działa lokalna usługa E5 (bez zmian); model w przeglądarce jest dla niej rezerwą.
- Poprawiono README: historyczna nazwa cache wersji 158 i obecny schemat nazwy cache.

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

## Archiwum: raport programisty do wersji 162

Treść poprzedniego RAPORT_PROGRAMISTY.md (etapy 160–162), przeniesiona bez zmian merytorycznych.

### Raport programisty — Bilans

#### Etap 162 — pełny E5 na telefonie (ZAKOŃCZONY, szczegóły: „Zakończenie etapu 162” niżej)
Użytkownik wybrał pełny multilingual-e5-base FP32 (około 1,13 GB), bez automatycznej zamiany na small/kwantyzację. Wdrożenie w istniejącej PWA, również po eksporcie na GitHub Pages. Telefon docelowy: **wszystkie nowoczesne telefony** (Android: Chrome/Edge/Firefox/Samsung Internet; iPhone/iPad: Safari 16.4+), nie tylko Motorola Edge 50 Ultra — zmiana zakresu od użytkownika z 01.12.2026. Publikacja nie jest zlecona.

##### Plan do odhaczania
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

##### Założenia i granice weryfikacji
- Model źródłowy w Środowiska pozostaje tylko do odczytu. Cache, zależności narzędzi i profile testowe tylko w Środowiska\Bilans.
- Model dla PWA jest pobierany bezpośrednio z przypiętego publicznego źródła dopiero po kliknięciu użytkownika; nie trafia do Git ani paczki programu.
- Pamięć na pliki i RAM to różne wymagania. W razie braku RAM aplikacja ma wyświetlić konkretny komunikat i pozostawić parser, bez cichej zmiany modelu.
- Nie ma dostępu do fizycznych telefonów użytkownika; rzeczywistą inferencję sprawdzono w Chromium (widok mobilny 390 px). Test na fizycznych telefonach (Android i iPhone) pozostaje jawnie wskazanym krokiem odbioru.

---


#### Cel bieżącej zmiany
Lokalne sugestie E5: kategoria i rodzaj firmowy/domowy na podstawie zatwierdzonych przykładów. Jawne polecenia mają pierwszeństwo. Brak płatności oznacza „nieokreślona”. Bez zgadywania płatności z historii, bez zmiany modelu wspólnego i bez ZIP-ów.

#### Plan i stan
- [x] Sprawdzono kod 1.2.160, model ONNX FP32 i istniejące narzędzia w Środowiska.
- [x] Poprawić brakującą płatność w parserze, podglądzie, formularzach i imporcie.
- [x] Dodać lokalną usługę E5, ograniczoną do tego komputera; model tylko do odczytu.
- [x] Dodać sugestie kategorii/rodzaju z przykładem i ręcznym zastosowaniem.
- [x] Zachować działanie bez modelu, offline i na telefonie oraz ochronę przed spóźnionymi odpowiedziami.
- [x] Dostosować CMD, katalogi robocze i wynik BUILD (folder, bez ZIP).
- [x] Nadać wersję według czasu polskiego i odświeżyć zasoby PWA.
- [x] Testy parsera, płatności, sugestii, wyścigów, API i rzeczywistego modelu.
- [x] Uzupełnić instrukcję i wynik weryfikacji.

#### Ustalenia techniczne
- Projekt jest edytowany na miejscu. Model: `D:\Users\Admin\Środowiska\Modele\multilingual-e5-base-d1287505` (nie modyfikować).
- Narzędzia już istnieją: Python311, Python 3.12.14 w podkatalogu Python, NodeJS.
- Własne zależności Bilansu i wyniki testów trafiają do `Środowiska\Bilans`.
- E5 nie jest trenowany ponownie. Porównuje teksty; sugestie wymagają zatwierdzenia.
- Nie zmieniamy historycznych płatności zapisanych jako gotówka: nie wiadomo, które były świadomym wyborem.
- Etap 161 nie obejmował modelu na telefonie (zrobione w etapie 162), wyszukiwania semantycznego ani automatycznego pomijania zewnętrznego AI.

#### Zakończenie — 01.12.2026, Europe/Warsaw
Wdrożona wersja: **161 v01.12.26.1418**. Wszystkie punkty bieżącego zakresu wykonane.

##### Dodatkowe naprawy wynikające z testów
- Zachowanie wybranej kategorii przed aliasami: Monitoring nie zmienia się na Elektronika podczas zapisu.
- Reguły uczą się dopiero po udanym zapisie; nieudany zapis nie uczy, a błąd nauki nie prowokuje duplikatu transakcji.
- Edycja, szybki wybór płatności i odrzucenie unieważniają oczekujące odpowiedzi; przycisk rozpoznawania zostaje odblokowany.
- Sprzeczne przykłady tej samej frazy z historii pozostają w zbiorze E5. Nie wolno ich usuwać przez deduplikację wyłącznie po tekście.

##### Weryfikacja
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

##### Gdzie są wyniki i narzędzia
- Gotowy program: `Bilans 161 v01.12.26.1418` obok BUILD.cmd. Dalszy rozwój w głównym folderze projektu, nie w gotowej kopii.
- Python bazowy: istniejący Python 3.12.14 w `Środowiska\Python`; zależności wyłącznie w `Środowiska\Bilans\venv`.
- Testy i instalacja: `Środowiska\Bilans\logs\testy.log`, `dependencies-install.log`, `e5-smoke.json`.
- Zrzuty kontrolne: `Środowiska\Bilans\logs\ui-final`. Użyto istniejących Playwright i Chromium w Środowiska, bez dodatkowej instalacji przeglądarki.
- Testy bez tworzenia kolejnego wyniku: `powershell -NoProfile -ExecutionPolicy Bypass -File tools\manage.ps1 -Mode Test`.
- Uzupełnione po pierwszym BUILD pliki narzędzi/test runnera i komunikat anulowania E5 skopiowano pojedynczo do gotowego folderu oraz stagingu; nie robiono ZIP ani kopii całego projektu.

##### Ograniczenia i ewentualne kolejne etapy (poza bieżącym zakresem)
- Nie przeglądano ani nie zmieniano prywatnej historii finansowej użytkownika. Próby wykorzystują oddzielne profile testowe i sztuczne transakcje.
- Jakość podpowiedzi na rzeczywistej historii trzeba ocenić podczas używania; progi nie są skalibrowanym prawdopodobieństwem.
- Wyszukiwanie semantyczne oraz automatyczne zastępowanie zewnętrznego AI pozostają osobnymi możliwymi zadaniami (model mobilny: zrobione w etapie 162).
- Ustawiony zewnętrzny dostawca AI nadal otrzymuje tekst zgodnie z dotychczasową konfiguracją. Lokalny E5 nie wysyła swoich danych do chmury.

---

#### Zakończenie etapu 162 — 01.12.2026, Europe/Warsaw
Wdrożona wersja: **162 v01.12.26.1627** (cache PWA `portfel-pro-162-0112261627`). Wszystkie punkty planu etapu 162 wykonane. Zakres rozszerzony zgodnie z decyzją użytkownika: wszystkie telefony, nie tylko Motorola.

##### Co wdrożono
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

##### Zmienione i dodane pliki
- Dodane: `src/e5-core.js`, `src/e5-worker.js`, `src/vendor/onnxruntime-web-1.31.1/` (`ort.webgpu.min.mjs`, `ort-wasm-simd-threaded.asyncify.mjs`, `LICENSE.txt`), `src/vendor/tokenizers-0.2.0/` (`tokenizers.min.mjs`, `LICENSE.txt`), `tests/e5-browser.test.mjs`, `tests/e5-browser-parity.mjs`, `tests/browser-e5-phone.cjs`.
- Zmienione: `src/e5.js`, `src/app.js` (wersja + pytanie o model przy resecie fabrycznym), `src/styles.css`, `index.html`, `service-worker.js`, `manifest.webmanifest`, `manifest-voice.webmanifest`, `voice/index.html`, `version.json`, `runtime/server.py`, `tools/manage.ps1`, `tests/release.test.mjs`, `tests/test_e5.py`, `.gitattributes` (`src/vendor/** -text -diff`, aby Git nie zmieniał bajtów plików z sumami), `README.md`, `RAPORT_PROGRAMISTY.md`.

##### Weryfikacja (01.12.2026, ok. 16:27–16:29 Europe/Warsaw)
- JS: parser 30 kontroli, podgląd, zapis i wyścigi 7, E5 klient komputera 6, wersja/manifesty/cache — OK (bez regresji płatności karta/BLIK/gotówka/nieokreślona).
- Nowy `e5-browser.test.mjs` — OK: przypięcie rewizji, rozmiary i sumy części, brak plików small/kwantyzowanych, niezmienione pliki vendor, osobny cache, CSP; przerwanie → wznowienie tylko brakujących części, ponowienie uszkodzonej części, anulowanie, trwały błąd SHA-256, serwer bez Range, kontrola kompletności, usunięcie samego modelu; ranking 1:1 z Pythonem, obcinanie 256 tokenów; worker pod podścieżką GitHub Pages, ponowne użycie modelu, pomijanie starych odpowiedzi, awaria workera, brak RAM, urządzenie 2 GB, przerwane wczytywanie.
- Python: 12 testów (w tym nowy: typ MIME modułów workera) — OK.
- Zgodność numeryczna na prawdziwym modelu (`e5-browser-parity.mjs`): wektory onnxruntime-web WASM + tokenizers.js = `e5_service.py` (onnxruntime CPU), maks. różnica 1,15·10⁻⁷.
- Chromium (headless, trwały profil, widok telefonu 390 px, UA Android, aplikacja pod `/Bilans-PWA-/` jak GitHub Pages, lustro HTTPS pod adresami HF/jsDelivr z przekierowaniem jak HF CDN, wszystkie inne hosty zablokowane) — `browser-e5-phone.cjs` OK: brak pobierania przed kliknięciem; przerwanie sieci po 3 częściach → komunikat i „Wznów”; anulowanie przy ~300 MB i restart aplikacji → stan zachowany; wznowienie pobrało tylko 25 brakujących części; wczytanie w Web Workerze 13,4 s (WASM, 1 wątek; WebGPU niedostępne w headless → komunikat i procesor); podpowiedź Monitoring/firmowe 0,4 s, płatność „nieokreślona”; „prywatnie … karta” zostaje domowe/karta; stara odpowiedź nie pojawia się w nowym podglądzie; brak poziomego przepełnienia; **offline po restarcie** — aplikacja, runtime i model z urządzenia, podpowiedź po 14,5 s (z wczytaniem); urządzenie 2 GB → komunikat, parser; wykrycie przerwanego wczytywania; kontrola SHA-256; usunięcie modelu i wektorów, wpisy nietknięte; do serwerów plików wyłącznie GET przypiętych plików z Range (81 żądań), zero błędów JS.
- Dotychczasowy `browser-e5.cjs` (komputer, usługa `/api/e5` z prawdziwym modelem) — OK: E5 → zastosowanie → BLIK → zapis → przeładowanie; widok 390 px; offline PWA; API poza cache.
- Projekt: bez modeli, venv, logów, pyc, node_modules i ZIP; ok. 3,2 MiB razem ze starym gotowym folderem 161. Na tym etapie nie uruchamiano BUILD.cmd na Windows (brak Windows w środowisku testowym) — gotowy folder `Bilans 162 v01.12.26.1627` powstanie przy pierwszym BUILD.cmd u użytkownika (uruchamia też wszystkie testy).

##### Ograniczenia
- **Nie testowano na fizycznych telefonach** (Android, iPhone) ani na prawdziwym GitHub Pages i prawdziwym pobieraniu 1,16 GB z Hugging Face na telefonie. Do odbioru przez użytkownika — instrukcja niżej.
- Pełny FP32 to ok. 1,1 GB danych w pamięci + bufor obliczeń: telefony z 4 GB RAM i mniej najpewniej się nie wczytają; iPhone (limit pamięci karty Safari) może nie wczytać modelu — wtedy komunikat i parser, model nie jest zamieniany. Wydajność WASM na telefonie będzie wyraźnie niższa niż w teście (1 wątek; pierwsze obliczenie 200 przykładów może trwać kilkadziesiąt sekund, potem wektory są w IndexedDB).
- WebGPU nie zostało sprawdzone na prawdziwym GPU (headless bez adaptera). Na większości telefonów limit bufora GPU jest mniejszy niż 733 MB — wtedy automatycznie procesor (ten sam model).
- Dane PWA (wpisy, model) są per adres strony; model pobrany na GitHub Pages nie jest widoczny pod `127.0.0.1` i odwrotnie. Przeglądarka może usunąć model przy braku miejsca, jeśli nie przyznała trwałego przechowywania — aplikacja to wykrywa i proponuje ponowne pobranie (wznowienie).
- Źródło modelu (Hugging Face) i runtime (jsDelivr) muszą być dostępne przy pierwszym pobraniu; zmiana po ich stronie nie przejdzie niezauważona (SHA-256), ale uniemożliwi pobranie do czasu aktualizacji manifestu.

##### Jak przetestować na telefonie
1. Opublikuj (gdy zlecone) albo otwórz wersję 162 przez HTTPS, np. GitHub Pages; sprawdź w Ustawieniach wersję `162 v01.12.26.1627` (w razie potrzeby „Odśwież program”). Najlepiej zainstaluj aplikację na ekranie początkowym.
2. Wi-Fi, min. 1,5 GB wolnego miejsca. Więcej → Ustawienia → Lokalne podpowiedzi E5 → **Pobierz model (1,16 GB)**. Sprawdź pasek postępu; w połowie kliknij **Anuluj pobieranie**, zamknij i otwórz aplikację, kliknij **Wznów pobieranie** — pobieranie ma ruszyć od miejsca przerwania. Opcjonalnie wyłącz Wi-Fi w trakcie → komunikat „Pobieranie przerwane…”, potem wznów.
3. Po komunikacie „Model pobrany i sprawdzony” kliknij **Wczytaj i sprawdź model**. Zanotuj czas i tryb (GPU/procesor) albo treść komunikatu o braku RAM.
4. W Bilansie zapisz wpis z ręcznie wybraną kategorią (np. „przewód do monitoringu u klienta 40 zł”, kategoria Monitoring, firmowe), potem rozpoznaj podobny tekst bez płatności („nowy przewód do kamer u klienta 50 zł”) — ma pojawić się „Podpowiedź z podobnych wpisów”, a płatność zostać „nieokreślona”. Sprawdź też „prywatnie … karta” (rodzaj domowe, płatność karta).
5. Włącz tryb samolotowy, zamknij i uruchom aplikację ponownie, rozpoznaj tekst — podpowiedź ma działać offline.
6. **Sprawdź kompletność plików**, potem **Usuń model z urządzenia** — wpisy mają zostać, miejsce zwolnione (ustawienia przeglądarki → dane witryny).
7. Powtórzyć na co najmniej jednym Androidzie (np. Motorola Edge 50 Ultra, Chrome) i jednym iPhonie (Safari, aplikacja z ekranu początkowego). Wynik (czas wczytania, tryb, ewentualny komunikat) dopisać do tego raportu.
