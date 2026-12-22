# Raport programisty — Bilans / Portfel PRO 3.0

Stan na 17.12.2026 (Europe/Warsaw), wersja **3.0 v17.12.26.0725**. Historia: [CHANGELOG.md](CHANGELOG.md). Sekcje o wersjach 164 i 163 zostają niżej.

## Zakres wersji 3.0

1. **Wersja**: `version.json` → `3.0 vDD.MM.RR.GGMM`, cache `3.0-DDMMRRGGMM`. `tools/bump_version.mjs` i `tools/manage.ps1` przyjmują numer z kropką; parametr `?v=` dopuszcza kropkę. Android: `pl.tomaszwolak.bilans`, `versionName "3.0"`, `versionCode 165`.
2. **Portfel v3** (`wallet-calc.js`, czyste funkcje): `anchors` (Ustaw stan), `moves` (bankomat / bank), `removedIds`. Wpis liczy się po punkcie, gdy `entryDate` > data punktu albo ten sam dzień i zapisany po chwili ustawienia (`at` – tylko gdy ustawiono stan na dziś). Stan v2 → punkt `stan-poczatkowy` (legacy, z korektą). Podsumowania lat kluczowane `anchorKey`. Import scala kopie (suma po id).
3. **Raporty** (`report-calc.js` + `report-view.js`): `state.reportMode` (month / year), `state.reportMonth`, `state.reportScope` (all / firm / home). Grupy: `resolveReportGroup` (ręczna → reguła → kategoria), skupiska podobnych opisów w obrębie kategorii (tekst ≥ 0,72 albo ten sam pierwszy rzeczownik; model ≥ 0,86). Wnioski: nietypowe kwoty (≥ 3 podobne, ×2,5 lub ×0,4 i ≥ 50 zł), opisy niepasujące do kategorii (≥ 3 podobne, ≥ 80% w innej kategorii).
4. **Najbliżsi sąsiedzi** (`neighbors.js`): k = 7, 1500 najnowszych wpisów, próg tekst 0,62 / model 0,82, głosowanie min. 2 głosy i ≥ 60%.
5. **Wyścig podpowiedzi**: `draftFingerprint` obejmuje tylko tekst, opis, typ, rodzaj, kategorię, kwotę i datę; zmiany sklepu, magazynu i tagów nie unieważniają żądania. `suggestInBatches` dzieli zapytania na porcje po 30 (limit `embed.js`).
6. **Domyślna gotówka**: `parseNaturalText` ustawia `gotówka` + pomocnicze `paymentDefaulted` (usuwane przed zapisem w `prepareEntryForStorage`).

## Wyniki testów 3.0

- `node --test tests/*.test.mjs`: **79/79** (62 dotychczasowe + 17 nowych w `tests/v30.test.mjs`).
- `tests/test_embed.py` (unittest): **8/8**.
- ESLint: **0 błędów**. `node tools/bump_version.mjs --check`: spójne.
- UI w Chrome bez okna 390×844: z modelem EmbeddingGemma 2 FP16 **36/36**, bez modelu **31/31** (Start, Raporty, Ustaw stan, Bankomat / Bank, domyślna gotówka, Grupy, Uporządkuj „Inne”, duplikaty, wyszukiwanie w bazie tagów, brak błędów w konsoli).

## Uwagi na przyszłą wersję (nie zmieniane w 3.0)

- Parser (bez zmian od 164): w tekście z kilkoma liniami, gdy pierwsza linia zaczyna się od „zarobek”, kolejna linia „zarobek 250 zł …” bywa rozpoznana jako wydatek, a dalsze linie tracą opis („Wpis z tekstu”). Pojedyncze linie są rozpoznawane poprawnie.
- Wydatek domowy bez rozpoznanej kategorii trafia do „Dom”, nie do „Inne” – „Uporządkuj Inne” dotyczy głównie wpisów z importu i z AI.

## Zakres wersji 164
1. **EmbeddingGemma 2** zamiast E5 (E5 usunięty całkowicie). google/embeddinggemma-2 istnieje i jest dostępny bez logowania (Apache 2.0); używana wersja ONNX `onnx-community/embeddinggemma-2-ONNX` @ `daa72c51243991dfcaf9f9137d2c573d8f7790c0`. Wejścia: `input_ids`, `attention_mask` + puste `image_features`/`video_features`/`audio_features` [0,512]; wyjście `sentence_embedding` [B,768] (znormalizowane). Prefiks `task: sentence similarity | query: `, `<bos>…<eos>`, maks. 256 tokenów.
2. **Precyzja i RAM**: FP32 (`model.onnx` + `model.onnx_data`, razem z tokenizerem i wasm 1 145 511 508 B) przy zgłoszonych ≥ 8 GB; inaczej FP16 (603 430 747 B); < 3 GB – wyłączony. Telefon potrzebuje ok. 3 GB wolnej pamięci na FP32 i ok. 1,5 GB na FP16 (wagi + sesja ONNX). Pomiar zgodności FP16 z FP32 (ten sam tekst w Chrome): podobieństwo 0,9999997; w ocenie niżej – te same wyniki. **q8 nie działa** w onnxruntime-web 1.31.1 (`GatherBlockQuantized` – brak implementacji w WASM), dlatego nie jest oferowany.
3. **Sklep/magazyn** w kafelku podglądu, **wyszukiwanie po znaczeniu**, **duplikaty** – opis w README.md.

## Ocena E5 kontra EmbeddingGemma 2 (jednorazowo, na komputerze roboczym)

Zestaw `tests/data/ocena-modeli.json` (po polsku: zapytania kategorii z przykładami, 51 nazw sklepów, wyszukiwanie, pary duplikatów). Skrypt `node tools/ocena_modeli.mjs wektory.json…`. Wektory E5 liczone tylko na potrzeby tej oceny (E5 nie ma w projekcie).

| Miara | Tylko tekst | E5 (multilingual-e5) | Gemma 2 FP32 | Gemma 2 FP16 |
|---|---|---|---|---|
| Kategorie top-1 | 42,4% | 68,2% | **80,3%** | 80,3% |
| Próg przy precyzji ≥ 90%: pokrycie | 3,0% | 24,2% (próg 0,913) | **77,3%** (próg 0,877) | 77,3% |
| Sklepy (sam model / z tekstem) | 94,1% | 88,2% / 94,1% | 90,2% / 94,1% | 90,2% / 94,1% |
| Wyszukiwanie MAP (zapytanie/dokument) | 33,5% | 60,1% | 66,8% | 66,8% |
| Wyszukiwanie MAP (symetrycznie) | – | 52,3% | **73,7%** | 73,6% |
| Duplikaty AUC | 95,8% | 93,8% | **97,2%** | 97,2% |

Wnioski (uczciwie): Gemma jest wyraźnie lepsza od E5 w kategoriach, wyszukiwaniu i duplikatach. W sklepach sam model nie wygrywa z tekstem – dlatego sklepy dopasowuje głównie tekst z aliasami i odmianą („w Żabce”, „w Biedronce”), a model tylko pomaga (0,5·tekst + 0,5·model ≥ 0,77). Dopasowanie sklepów z aliasami: tekst 46/51 bez pomyłek, z modelem 48/51 bez pomyłek.

Próg wyszukiwania: dla samych opisów podobieństwa były zbyt zbliżone (np. „jedzenie na mieście”: kebab 0,849, paliwo 0,835, pizza 0,829). Wektor liczony z tekstu „Kategoria: opis sklep” rozdziela je wyraźnie (pizza/kebab ≥ 0,879, paliwo/kurtka/zakupy ≤ 0,862), stąd próg 0,87. Zestaw jest mały – progi warto obserwować na prawdziwej historii.

## Progi (164)

- Kategoria z modelu: ≥ 0,85 i margines 0,02.
- Wyszukiwanie: model ≥ 0,87 (tekst „Kategoria: opis sklep”), bez modelu tekst ≥ 0,6; wpis zawierający dosłownie zapytanie zawsze w wynikach.
- Duplikaty: kwota ±1%, data ±3 dni, opis: model ≥ 0,88 albo tekst ≥ 0,5; różne rozpoznane sklepy = nie duplikat.
- Sklep: tekst ≥ 0,7 (margines 0,03), z modelem 0,5·tekst + 0,5·model ≥ 0,77. Magazyn: 0,8.

## Architektura (skrót)

- `src/app.js` – tylko start i podpięcie zdarzeń; logika w `src/modules/*.js` (moduły ES z `?v=<cache>`). Wspólny stan w `state.js`, elementy w `dom.js`.
- IndexedDB `bilans-pwa-etap1`, DB_VERSION 5 z krokowymi migracjami; magazyn kluczy `kv-store.js` (portfel, magazyn, znaczniki usunięć) z pamięcią podręczną w RAM.
- Kwoty w groszach (`money.js`). Import: `import-validate.js`, `import-normalize.js`, `import.js` (jedna transakcja `applyEntryChanges`).
- Prywatność: `privacy.js` (zgody, domyślnie wyłączone), `crypto-box.js` (AES-GCM + PBKDF2), `privacy-ui.js` (ustawienia, diagnostyka).
- PWA: `service-worker.js` (nawigacja network-first 3,5 s, cache tylko czystego `./index.html`, lista modułów generowana przez `tools/bump_version.mjs` między `// MODULY-START` i `// MODULY-KONIEC`), `pwa.js` (rejestracja bez parametru, pasek aktualizacji).
- Wersja: wyłącznie `node tools/bump_version.mjs <numer>` (czas Europe/Warsaw), kontrola `--check`.

## Status 51 poprawek

| Nr | Stan | Opis |
|---|---|---|
| P1 | zrobione | SW: nawigacja network-first (limit 3,5 s), potem cache; pasek „Jest nowa wersja – Odśwież”, przeładowanie dopiero po kliknięciu (SKIP_WAITING + controllerchange). Test UI 390×844. |
| F1 | zrobione | Ścisła walidacja RRRR-MM-DD / DD.MM.RRRR, lata 1900–2100, kontrola istnienia dnia (Date.UTC). Błędna data → wpis odrzucony albo „do sprawdzenia” w podglądzie. tests/import.test.mjs. |
| F2 | zrobione | „Zastąp” w jednej transakcji IndexedDB (applyEntryChanges, abort przy błędzie), znaczniki usunięć w tej samej transakcji; automatyczna kopia przed zastąpieniem (kv + pobranie pliku). |
| F3 | zrobione | Magazyn, portfel i znaczniki usunięć przeniesione do IndexedDB (kv-store, DB v5 z migracjami); błąd zapisu (np. QuotaExceededError) daje trwały komunikat zamiast cichej utraty. |
| S1 | zrobione | Skrypty inline przeniesione do src/boot.js, manifest jako statyczny <link>; CSP bez 'unsafe-inline' w script-src. (GitHub Pages nie pozwala ustawić nagłówków – CSP w <meta>.) |
| S2 | zrobione | Opcja „klucz AI tylko na czas sesji”, przycisk „Zapomnij klucze”, „Rozłącz Dropbox”; CSP bez 'unsafe-inline'. Ryzyko opisane w README (Prywatność). Token Dropboxa nadal w localStorage (potrzebny do automatycznej synchronizacji). |
| S3 | zrobione | Osobna zgoda „Wysyłaj tekst do zewnętrznego AI” (domyślnie wyłączona); bez niej „Rozpoznaj” działa tylko lokalnie. |
| S4 | zrobione | dropboxApiArg escapuje znaki spoza ASCII jako \uXXXX (test w tests/security.test.mjs). |
| F4 | zrobione | Sumy liczone w groszach (money.js: toCents/fromCents/sumMoney), formatMoney bez „-0”. tests/money.test.mjs. |
| F5 | zrobione | Typ z jawnego pola albo ze znaku kwoty (ujemna → wydatek); dodatnia kwota bez typu → wydatek oznaczony „do sprawdzenia” w podglądzie importu. Testy importu. |
| F6 | zrobione | Walidacja createdAt/updatedAt (przyszłe daty odrzucane), paymentMethod, scope, tags, quantity; flagi importu usuwane przed zapisem. |
| F7 | zrobione | Scalanie: najpierw licznik zmian rev, potem czas; znaczniki czasu > 1 dzień w przyszłości ignorowane; magazyn scalany per pozycja. |
| F8 | zrobione | „2,5 tys”, „3 tys.”, „5k”, „1,2 mln”, „50,-”, „87 zł 98 gr” rozpoznawane poprawnie (tests/parser.test.mjs). |
| A1 | zrobione | app.js podzielony na ~45 modułów ES w src/modules/ (parser, db, import, dropbox, magazyn, raporty, UI…); app.js tylko łączy moduły. |
| A2 | zrobione | Brak pustych catch; błędy trafiają do dziennika (Więcej → Ustawienia → Diagnostyka: Kopiuj/Wyczyść). |
| A3 | zrobione | detectCategory nie czyta formularza – typ, rodzaj i kategorię zapasową podaje wywołujący. |
| W1 | **częściowo / nie** | Częściowo: program nie ma mniejszego modelu E5, więc w przeglądarce E5 uruchamia się tylko przy deviceMemory ≥ 8 GB (inaczej komunikat i parser, bez ryzyka zamknięcia karty). Bufor 1,1 GB i kopia ONNX Runtime na mocnych urządzeniach zostają – wymagałoby to modelu skwantyzowanego/podzielonego, czego właściciel nie chciał (pełny FP32). |
| W2 | zrobione | Historia renderuje po 100 wierszy („Pokaż kolejne”) i tylko jeden widok (karty na ekranie ≤ 640 px, tabela powyżej). |
| W3 | zrobione | Import i synchronizacja roku zapisują wpisy jedną transakcją (addManyEntries/applyEntryChanges), jedno przeładowanie na końcu. |
| U1 | zrobione | Wyraźny :focus-visible (obrys 2–3 px w kolorze akcentu) dla pól i przycisków. |
| T1 | zrobione | Nowe testy: import, eksport/kopia, kwoty, storage/IndexedDB, bezpieczeństwo, „Zatwierdź wszystkie”; testy UI w Chrome (offline po SW, pasek aktualizacji). |
| B1 | zrobione | upload_to_github.ps1 bez git config --global – autor ustawiany tylko w tymczasowej kopii repozytorium. |
| B2 | zrobione | upload_to_github.ps1 i manage.ps1 zapisane jako UTF-8 z BOM (+CRLF); składnia sprawdzona parserem PowerShell 7 (Windows PowerShell 5.1 nie był dostępny). |
| B3 | zrobione | Pozostały katalog roboczy po przerwanym BUILD jest usuwany na starcie; przy błędzie sprzątanie stagingu. |
| B4 | zrobione | BUILD ma numerowane etapy [n/7] i wypisuje wyniki testów na ekran oraz do logu (Tee-Object); jasne komunikaty BŁĄD. |
| S5 | zrobione | Klucz Gemini w nagłówku x-goog-api-key (także w magazynie/AI), nie w adresie URL. |
| S6 | zrobione | Domyślnie lokalna lista imienin, API tylko po zgodzie „Imieniny z internetu”; przy mikrofonie informacja, że dyktowanie przetwarza dźwięk na serwerach dostawcy przeglądarki. |
| S7 | zrobione | Opcjonalne szyfrowanie plików w Dropboxie: AES-GCM 256, klucz z hasła PBKDF2-SHA256 (310 000 iteracji); hasło nie jest zapisywane. |
| S8 | **częściowo / nie** | Nie zrobione w 163: helper html z automatycznym escapowaniem wymagałby przepisania ~46 szablonów UI. Obecne interpolacje używają escapeHtml (audyt 162 nie znalazł luki), a CSP bez 'unsafe-inline' (S1) blokuje wykonanie wstrzykniętych skryptów. Do zrobienia w 164. |
| S9 | zrobione | SW zapisuje dla nawigacji tylko czysty klucz ./index.html (bez parametrów, w tym code/state). |
| F9 | zrobione | DB_VERSION 5 z krokowymi migracjami (DB_MIGRATIONS), obsługa onblocked i onversionchange (zamknięcie bazy). |
| P2 | zrobione | Jedno źródło prawdy version.json; tools/bump_version.mjs ustawia wersję i ?v= we wszystkich plikach, --check w BUILD i w testach. |
| P3 | zrobione | Ikony (także mikrofonu i w manifestach) mają ?v= jak reszta zasobów. |
| P4 | zrobione | Manifest jako statyczny <link id=appManifest>, src/boot.js przełącza go dla ?action=voice (bez document.write). |
| P5 | zrobione | SW rejestrowany zawsze jako ./service-worker.js (bez parametru), updateViaCache: 'none'. |
| A4 | zrobione | Martwy kod usunięty; ESLint (recommended) czysty i uruchamiany w BUILD. |
| W4 | **częściowo / nie** | Częściowo: BUILD minifikuje JS i CSS esbuildem (lokalnie ok. 1,0 MB → 0,8 MB w src). Ikony PNG nie zostały zoptymalizowane – pliki binarne nie mogły zostać wgrane do Dropboxa z tego środowiska. |
| U2 | zrobione | --muted przyciemniony do #556274 (ok. 5:1). |
| U3 | **częściowo / nie** | Częściowo: objaśnienia powiązane przez aria-describedby (ukryte opisy dla czytników ekranu). Widoczne ikony „?” przy kluczowych funkcjach nie zostały dodane. |
| U4 | zrobione | Menu „Więcej”: strzałki góra/dół, Home, End i Escape. |
| U5 | zrobione | Przeniesienie wpisu i usuwanie przez okna programu (pole daty, potwierdzenie) zamiast window.prompt/confirm. |
| U6 | zrobione | textarea#voiceText ma etykietę <label>. |
| T2 | zrobione | Testy importują moduły ES bezpośrednio (node:test), bez wycinania kodu regexem i vm. |
| B5 | zrobione | GRADLE_USER_HOME=Środowiska\Gradle, Maven w Środowiska\Maven\repository, PIP_CACHE_DIR i npm_config_cache w Środowiska. |
| B6 | zrobione | Python 3.12.10 do Środowiska\Python312 (sprawdzany podpis instalatora), Node v22.24.0 do Środowiska\NodeJS22 (przypięty SHA-256). |
| B7 | zrobione | Wynik w dist\Bilans-163: tylko aplikacja, runtime, URUCHOM.cmd i tools\manage.ps1 (bez testów, BUILD, uploadu i README programisty). |
| B8 | zrobione | Wersja i ?v= czytane z version.json; commit „Portfel PRO <wersja>”. |
| B9 | zrobione | .gitignore: *.zip, logs/, temp/, cache/, *.onnx, *.wasm, .env, dist/, build/, node_modules/. |
| D1 | zrobione | RAPORT_PROGRAMISTY.md opisuje tylko stan 163; historia przeniesiona do CHANGELOG.md. |
| D2 | **częściowo / nie** | BUILD.cmd nie był uruchomiony na Windows (brak dostępu do komputera właściciela z tego środowiska). Składnia PowerShell sprawdzona, etap minifikacji przećwiczony na kopii. Do uruchomienia przez właściciela. |
| D3 | zrobione | README: sekcje „Prywatność i przepływ danych” i „Format kopii JSON”. |

## Weryfikacja 164 (16.12.2026, ok. 23:20 Europe/Warsaw, Linux, Node 24, Python 3, Chrome headless)

- `node --test`: **62/62** (w tym nowy `tests/semantic.test.mjs`: 16/16).
- Python (`tools/run_tests.py`): 8/8 (`tests/test_embed.py`; usługa FP32 daje te same wektory co skrypt oceny – podobieństwo 1,0).
- ESLint: 0 błędów, 0 ostrzeżeń. `node tools/bump_version.mjs --check`: OK. Składnia `tools/manage.ps1`: parser PowerShell 7 – 0 błędów.
- **UI 390×844 – 17/17**: migracja ustawień E5, usunięcie starego E5 dopiero po potwierdzeniu, „biedra” → Biedronka i Przyjmij, ostrzeżenie o duplikacie i „Nie zapisuj”, „Znajdź duplikaty” + „To nie duplikat”, wyszukiwanie tekstowe „kebap”; z modelem: pobranie FP16 (20 żądań, SHA-256 części), wczytanie w Web Workerze (WASM, ok. 6 s), „jedzenie na mieście” → pizza, kebab (bez paliwa i kurtki), „żabce” → Żabka; brak błędów w konsoli. Pliki modelu podawane lokalnie (te same bajty co z Hugging Face).
- Regresja UI z wersji 163 na 164: **20/22** – jedyne znane różnice to odpowiedzi 404 z `/api/embed/status` na serwerze testowym bez API (na komputerze z URUCHOM API jest).
- Zrzuty (poza projektem): `/workspace/bilans-164/screens/20-…31-*.png` i `regresja-*.png`.

## Czego nie sprawdzono

- Prawdziwe telefony: pobranie 0,6–1,15 GB i wczytanie modelu na urządzeniu (pamięć!), WebGPU (testy szły na procesorze/WASM).
- BUILD.cmd / URUCHOM.cmd na Windows (pobranie modelu przez `embed_service.py --download` sprawdzone tylko na Linuksie).
- S8 z listy poprawek nadal otwarte.

## Jak przetestować na telefonie

1. Otwórz nową wersję (pasek „Jest nowa wersja – Odśwież”). Jeśli był pobrany E5 – Ustawienia → Model znaczeniowy → **Usuń stary model E5** → potwierdź.
2. Na Wi-Fi: **Pobierz model** (sprawdź, jaką precyzję wybrał program: FP32 czy FP16), potem **Wczytaj i sprawdź**.
3. Wpisz „żabce 12 zł”, „biedra 45 zł karta” → Rozpoznaj: kafelek Sklep z propozycją → Przyjmij.
4. Zapisz dwa razy ten sam wydatek innymi słowami (np. „zakupy lidl 45,20” i „spożywcze w lidlu 45,20”) – ma pojawić się ostrzeżenie.
5. Historia → „Szukaj po znaczeniu”: „jedzenie na mieście”, „paliwo” – wyniki z procentami, filtry (miesiąc, kategoria) działają razem.
6. Historia → **Znajdź duplikaty** → sprawdź Połącz / Usuń / To nie duplikat (zawsze z potwierdzeniem).
7. Tryb samolotowy: bez modelu podpowiedzi sklepu i wyszukiwanie tekstowe nadal działają.

## Archiwum: weryfikacja 163


- `node --test`: **53/53** (parser, import, kopia, kwoty, storage/IndexedDB z fake-indexeddb, bezpieczeństwo, „Zatwierdź wszystkie”, E5, wersjonowanie).
- Python (`tools/run_tests.py`): **12/12**.
- ESLint 10 (recommended, `eslint.config.mjs`): **0 błędów, 0 ostrzeżeń**. `node tools/bump_version.mjs --check`: OK.
- Składnia `tools/manage.ps1` i `upload_to_github.ps1`: parser PowerShell 7.4 – 0 błędów; oba pliki UTF-8 z BOM.
- Minifikacja esbuild 0.28.2 przećwiczona na kopii (50 plików JS/CSS, `src` 1,0 MB → 0,8 MB).
- **Testy UI w Chrome, widok telefonu 390×844** (`isMobile`, dotyk): **22/22**. Kilka pozycji → „Zatwierdź wszystkie (6)” → zapis 6 wpisów → Cofnij → ponowny zapis; pasek stały nad menu przy przewijaniu (3 pozycje przewinięcia); edycja kategorii i płatności w miejscu, klawiatura; offline po instalacji SW (start i rozpoznanie); pasek „Jest nowa wersja – Odśwież”, brak samoczynnego przeładowania, aktywacja po kliknięciu; brak błędów w konsoli.
- Zrzuty ekranu (poza projektem): `/workspace/bilans-163/screens/00-start.png` … `11-po-odswiezeniu.png`, wyniki `wyniki.json`.

## Czego nie sprawdzono

- **BUILD.cmd / URUCHOM.cmd / upload_to_github.ps1 na Windows** (D2) – brak dostępu do komputera docelowego; nie było Windows PowerShell 5.1. Pobieranie Pythona/Node i instalacja npm w Środowiskach nie były uruchomione.
- Synchronizacja Dropbox (w tym szyfrowanie) na prawdziwym koncie – testy obejmują tylko szyfrowanie/odszyfrowanie i nagłówek API.
- Prawdziwe telefony (Android/iPhone), instalacja PWA, dyktowanie, E5 w przeglądarce na urządzeniu z ≥ 8 GB.

## Jak przetestować na telefonie

1. Po publikacji otwórz stronę; przy starej wersji powinien pojawić się pasek „Jest nowa wersja – Odśwież” → kliknij.
2. Wpisz kilka linii (np. „Dino 45,90 zł karta”, „Wydatki firmowy 13 zł karta spodnie”, „biedronka 32,50 karta”) → Rozpoznaj. Sprawdź: osobne pozycje, Odzież przy spodniach, „firmowe” tylko w tej linii.
3. Przewiń podgląd – pasek „Zatwierdź wszystkie (N)” ma stać nad dolnym menu.
4. Dotknij kafelka Kategoria i Płatność, zmień wartość – kafelek ma się zwinąć z nową wartością.
5. „Zatwierdź wszystkie” → Cofnij → sprawdź Historię, potem zatwierdź ponownie.
6. Tryb samolotowy → zamknij i otwórz aplikację – ma działać offline.
7. Więcej → Ustawienia → Prywatność: zgody AI/imieniny, klucz tylko na sesję, szyfrowanie Dropboxa (zapamiętaj hasło!).
8. Eksport kopii JSON i import „Zastąp” na kopii testowej.
