# Bilans / Portfel PRO — 3.0

PWA do bilansu i historii wydatków. Dane pozostają w IndexedDB na urządzeniu; Dropbox, zewnętrzne AI i imieniny online są opcjonalne i domyślnie wyłączone. Kod jest rozwijany na miejscu, bez paczek ZIP. Historia wcześniejszych wersji: [CHANGELOG.md](CHANGELOG.md). Stan prac i wyniki testów: [RAPORT_PROGRAMISTY.md](RAPORT_PROGRAMISTY.md).

## Zmiany tej wersji (3.0)

Główny numer wersji zmienia się z 164 na **3.0** (znacznik daty i godziny zostaje: `3.0 vDD.MM.RR.GGMM`). Aplikacja na Androida: `versionName 3.0`, `versionCode 165`.

**Dla użytkownika**

- **Nowy ekran Start**: u góry „W portfelu teraz” i „Ten miesiąc (bilans)”, niżej trzy kafelki: wynik firmy / wypłata, przychody, wydatki. Potem „Paragon / szybkie AI” z przyciskiem **🎤 Dyktuj** i **Ostatnie 3 wpisy**. Kafelki „Raportu głównego” (ustawiane w Kategoriach) są zwinięte na dole.
- **Nowe Raporty**: jeden wybór okresu dla całej zakładki (`‹ Miesiąc RRRR ›` i przełącznik Miesiąc / Rok), podsumowanie 2×2 ze zmianą w procentach względem poprzedniego okresu, portfel gotówkowy, kategorie (Wszystko / Firmowe / Domowe, wydatki i przychody osobno, od największych, cienkie paski i wiersz Suma; kliknięcie otwiera Historię z filtrem), grupy i wnioski dla wybranego okresu. Usunięto pustą sekcję „Raport główny”.
- **Portfel**: zamiast stałego pola „Stan początkowy” – **Ustaw stan** („Teraz mam w portfelu (zł)” + data). Program zapisuje różnicę jako korektę w historii, którą można cofnąć. **Bankomat / Bank**: wypłata (+) albo wpłata do banku (−) z kwotą, datą i notatką – nie liczy się do przychodów ani wydatków, jest w kopii JSON. Portfel liczy wpisy według daty wpisu. Stary stan (`portfel-pro-wallet-state-v2`) przenoszony automatycznie.
- **Domyślna płatność = gotówka**: wpis bez słowa o płatności dostaje „gotówka”, w podglądzie „Gotówka (domyślnie)” z szybkim wyborem Karta / BLIK / Przelew. Słowa karta, BLIK, przelew, z konta, bank zawsze wygrywają.
- **Grupy liczone na bieżąco** z reguł bazy tagów; wpis bez reguły trafia do grupy swojej kategorii; podobne opisy są łączone. Reguła „Antena satelitarna” zawężona (bez samego „antena”, „anteny”, „talerz”) – istniejąca reguła zmieniana tylko, jeśli nie była ręcznie edytowana. Wydatek bez rodzaju spoza kategorii firmowych liczy się jako domowy.
- **Model EmbeddingGemma 2 (i wersja tekstowa bez modelu)**: podpowiedzi kategorii nie znikają po przyjęciu sklepu czy pozycji magazynu; bez limitu 30 pozycji (porcje po 30); pozycja magazynu wybrana przy zapisie trafia do modułu magazynu; tagi, grupa i rodzaj z najbardziej podobnych wpisów historii; **Uporządkuj „Inne”** (we Wnioskach); nietypowe kwoty i opisy niepasujące do kategorii; wyszukiwanie po znaczeniu w Magazynie i w Bazie tagów.
- **Ręczne dodanie wpisu** (Historia → „＋ Dodaj ręcznie”) z podpowiedziami kategorii, sklepu, tagów i grupy jako przyciski do kliknięcia. **Duplikaty** sprawdzane w formularzu, przy imporcie kopii (Importuj wszystko / Pomiń podejrzane / Anuluj) i w obrębie jednej partii „Rozpoznaj”.

**Technicznie**: nowe moduły `report-calc.js` (czyste obliczenia raportów, grup i wniosków), `report-view.js` (zakładka Raporty), `wallet-calc.js` (model portfela v3: punkty „Ustaw stan”, ruchy gotówki, znaczniki usunięć, scalanie), `neighbors.js` (najbliżsi sąsiedzi), `tidy-other.js`, `entry-form-assist.js`. `tools/bump_version.mjs` przyjmuje numer z kropką (`node tools/bump_version.mjs 3.0`).

## Zmiany wersji 164

- Model znaczeniowy EmbeddingGemma 2 zamiast E5 (FP32 albo FP16), przycisk usunięcia starego modelu E5, sklep i magazyn w podglądzie, wyszukiwanie po znaczeniu w Historii, ostrzeganie o duplikatach i narzędzie „Znajdź duplikaty”. Szczegóły: [CHANGELOG.md](CHANGELOG.md).

## Prywatność i przepływ danych

Domyślnie **nic nie wychodzi z urządzenia**. Dane wysyłane są tylko po włączeniu danej funkcji:

| Funkcja | Co wychodzi | Dokąd | Jak włączyć / wyłączyć |
|---|---|---|---|
| Zewnętrzne AI (Gemini / OpenAI) | tekst wpisany do rozpoznania (opis, kwoty, nazwy sklepów); przy magazynie – opisy pozycji | Google (generativelanguage.googleapis.com) lub OpenAI (api.openai.com) | zgoda „Wysyłaj tekst do zewnętrznego AI” + własny klucz. Klucz idzie w nagłówku (nie w adresie). Opcja „tylko na czas sesji” trzyma klucz w pamięci karty. |
| Imieniny online | tylko bieżąca data (bez danych użytkownika) | nameday.abalin.net | zgoda „Imieniny z internetu”; bez niej program używa wbudowanej listy |
| Rozpoznawanie mowy | nagranie głosu | dostawca mowy przeglądarki (Chrome/Edge – serwery Google lub Microsoft; Safari – Apple) | tylko po naciśnięciu przycisku mikrofonu |
| Dropbox | pliki roczne z wpisami, ustawienia, magazyn | Twój folder aplikacji w Dropboxie | połączenie w zakładce Synchronizacja. Opcja „Szyfruj pliki w Dropboxie” (AES-GCM 256, klucz z hasła przez PBKDF2-SHA256, 310 000 iteracji); hasło nie jest nigdzie zapisywane – bez niego danych nie da się odczytać |
| Model znaczeniowy EmbeddingGemma 2 | nic – tylko pobranie plików modelu (bez danych użytkownika) | huggingface.co, cdn.jsdelivr.net | ręcznie w Ustawieniach (telefon) albo przez URUCHOM.cmd za zgodą (komputer); opisy, wyszukiwanie i duplikaty liczone wyłącznie lokalnie |

Klucz AI i token Dropboxa nigdy nie trafiają do kopii JSON ani do Dropboxa. „Zapomnij klucze” usuwa je z urządzenia.

## Format kopii JSON

Plik `portfel-pro-backup-RRRR-MM-DD.json` (Więcej → Kopia → Eksport). Obiekt JSON w UTF-8:

| Pole | Typ | Opis |
|---|---|---|
| `app` | tekst | zawsze „Portfel PRO” |
| `version` | tekst | wersja programu, np. „163 v16.12.26.2109” |
| `exportedAt` | tekst ISO 8601 | czas eksportu (UTC) |
| `deviceId`, `syncMode`, `completeBackup`, `dataYears` | tekst / tekst / bool / lista lat | informacje o źródle kopii |
| `entries` | lista | wpisy (niżej) |
| `deletedEntries` | lista | znaczniki usunięć (syncId, deletedAt) |
| `tagRules`, `learningRules`, `customCategories` (+ `…UpdatedAt`) | listy | reguły tagów, nauczone poprawki, własne kategorie |
| `walletState`, `walletYearSummaries` | obiekty | portfel i podsumowania lat. Od 3.0 \`walletState\` w wersji 3: \`anchors\` (ustawienia stanu: data, kwota, wyliczone, różnica), \`moves\` (bankomat / bank: data, rodzaj \`wyplata\`/\`wplata\`, kwota, notatka), \`removedIds\` (cofnięte pozycje); przy imporcie kopie są scalane |
| `inventoryItems`, `inventoryMovements`, `inventoryMovementTombstones`, `inventoryAnalysis`, `inventoryPending` | listy / obiekty | magazyn (`inventory` – kopia `inventoryItems` dla starszych wersji) |
| `mainReportSettings`, `theme`, `themeUpdatedAt` | obiekt / tekst | ustawienia widoku |
| `aiSettings` | obiekt | dostawca i model AI; tylko `apiKeySaved: true/false`, **bez klucza** |

Wpis (`entries[]`):

| Pole | Typ | Wartości |
|---|---|---|
| `syncId` | tekst | stały identyfikator wpisu |
| `entryDate` | tekst | RRRR-MM-DD (lata 1900–2100) |
| `entryType` | tekst | „wydatek” albo „przychód” |
| `amount` | liczba | kwota dodatnia w zł, maks. 2 miejsca po przecinku |
| `quantity`, `unitAmount` | liczba | ilość i cena jednostkowa |
| `category` | tekst | kategoria (np. „Jedzenie”, „Odzież”) |
| `scope` | tekst | „domowe”, „firmowe” albo „nieokreślone” |
| `paymentMethod` | tekst | „gotówka”, „karta”, „bank”, „blik”, „inne”, „nieokreślona” (od 3.0 brak słowa o płatności = „gotówka”) |
| `reportGroupManual` | prawda (opcjonalne) | grupa raportowa wybrana ręcznie (3.0); bez tego pola grupa liczy się na bieżąco z reguł |
| `description`, `originalText` | tekst | opis i tekst źródłowy |
| `tags` | lista tekstów | tagi |
| `store` | tekst (opcjonalny, do 80 znaków) | sklep przypisany do wpisu (164) |
| `inventoryProduct` | tekst (opcjonalny, do 120 znaków) | pozycja magazynu przypisana do wpisu (164) |
| `createdAt`, `updatedAt` | tekst ISO 8601 | czasy utworzenia i zmiany |
| `rev` | liczba | licznik zmian (rozstrzyga konflikty synchronizacji) |
| `sourceDeviceId`, `weekday` | tekst | urządzenie źródłowe, dzień tygodnia |

Import przyjmuje też starsze kopie i CSV z polskimi nazwami pól (`kwota`, `data`, `typ`, `kategoria`…). Wpisy z błędną datą, kwotą ≤ 0 lub nieznanym typem są pokazane w podglądzie jako odrzucone lub „do sprawdzenia” – nic nie jest zgadywane po cichu.

## Uruchomienie

Uruchom **URUCHOM.cmd**. Domyślny adres: `http://127.0.0.1:8000/`. Własny port: `URUCHOM.cmd -Port 8080` (także `URUCHOM.cmd 8080`). CMD ustala projekt przez `%~dp0`; PowerShell używa własnego położenia. Można uruchamiać z dowolnego folderu.

Skrypt najpierw sprawdza istniejące narzędzia w `D:\Users\Admin\Środowiska`. Własne środowisko i zależności Bilansu znajdują się w `Środowiska\Bilans\venv`, a logi w `Środowiska\Bilans\logs`. Pierwsza instalacja brakujących zależności wymaga internetu. Kolejne uruchomienia działają bez niego. Nie używamy winget ani Pythona z dysku C:.

Model znaczeniowy jest czytany z `Środowiska\Modele\embeddinggemma-2-onnx-daa72c51` (pliki `onnx/model.onnx`, `onnx/model.onnx_data`, `tokenizer.json`; FP32, 1,12 GB). Gdy go brakuje, URUCHOM.cmd **pyta**, czy go pobrać (z kontrolą SHA-256 każdego pliku, wznawianie przez `.part`); odpowiedź „nie” zapisuje `Środowiska\Bilans\model-pominiety.txt` i pytanie nie wraca, dopóki tego pliku nie usuniesz (albo nie uruchomisz `tools\manage.ps1 -Mode Setup`). Ręcznie: `python -B runtime\embed_service.py --download`. Można ustawić `SRODOWISKA_ROOT` (katalog poza C:) i `BILANS_EMBED_MODEL` (pełny katalog modelu). Komputer potrzebuje ok. 2,5 GB wolnego RAM na model.

Model jest domyślnie włączony przy lokalnym adresie. Wyłącznik: **Więcej → Ustawienia → Model znaczeniowy**. Analiza odbywa się w tle; „Ponów podpowiedzi modelu” pozwala ponowić próbę bez ponownego parsowania. Brak modelu, timeout lub awaria usługi pozostawiają działający parser i dopasowanie tekstowe. Zewnętrzne Gemini/OpenAI działa niezależnie według swoich ustawień.

**Historia zależy od adresu przeglądarki.** Dane z GitHub Pages lub innego portu nie pojawiają się automatycznie pod localhost. Użyj importu kopii lub synchronizacji Dropbox. Komputer nie jest udostępniany w sieci lokalnej.

### Model znaczeniowy na telefonie / w przeglądarce

1. Otwórz program z HTTPS (np. GitHub Pages) i najlepiej zainstaluj go jako aplikację. Połącz telefon z Wi-Fi.
2. **Więcej → Ustawienia → Model znaczeniowy → Pobierz model**. Program pokaże wybraną precyzję i rozmiar. Można anulować i później wznowić.
3. **Wczytaj i sprawdź model** — pierwsze wczytanie trwa od kilkunastu sekund do kilku minut; status pokaże GPU (WebGPU) albo procesor (WebAssembly).
4. Rozpoznaj tekst: pojawią się propozycje sklepu/magazynu i podpowiedź kategorii; w Historii działa „Szukaj po znaczeniu” i „Znajdź duplikaty”.

Precyzja i RAM (uczciwa kontrola `navigator.deviceMemory`): **FP32** (pełna precyzja, 1 145 511 508 B do pobrania) tylko gdy przeglądarka zgłasza ≥ 8 GB; inaczej **FP16** (603 430 747 B). Przeglądarki, które nie podają RAM (Safari na iPhonie/iPadzie, Firefox), dostają FP16. Wariant q8 nie jest używany: onnxruntime-web 1.31.1 nie obsługuje jego operatora GatherBlockQuantized. Poniżej 3 GB zgłoszonego RAM model w przeglądarce jest wyłączony z komunikatem. Wymuszenie FP32 na słabszym telefonie jest możliwe – gdy karta zostanie zamknięta z braku pamięci, program to wykryje przy następnym starcie i zaproponuje FP16. Pliki są w osobnym Cache Storage `bilans-embed-model-daa72c51` (przeżywa aktualizacje programu), wektory opisów w IndexedDB `bilans-vectors-v1` (z identyfikatorem modelu; po zmianie modelu liczone od nowa w tle). Reset fabryczny pyta osobno, czy usunąć model.

## Budowanie

**BUILD.cmd** (wywołuje `tools/manage.ps1 -Mode Build`) pokazuje numerowane etapy `[n/7]` i wypisuje wyniki testów na ekran oraz do logu w `Środowiska\Bilans\logs`:

1. narzędzia: Python 3.12 (`Środowiska\Python312`), Node 22 (`Środowiska\NodeJS22`, sprawdzany SHA-256), ESLint, fake-indexeddb i esbuild w `Środowiska\Bilans\cache\node-tools`,
2. zależności usługi modelu znaczeniowego (venv) i – tylko za zgodą – pobranie modelu,
3. spójność wersji (`node tools/bump_version.mjs --check`),
4. ESLint,
5. testy JS (`node --test`) i Python,
6. paczka w katalogu roboczym `Środowiska\Bilans\build\Bilans-3.0` – tylko pliki programu, JS i CSS zminifikowane (esbuild),
7. kopia wyniku do **`dist\Bilans-3.0`** obok BUILD.cmd (poprzedni wynik jest zastępowany tylko, gdy ma znacznik `.bilans-build`).

Przerwany BUILD nie blokuje kolejnego: pozostały katalog roboczy jest usuwany na starcie. Nie powstają ZIP-y. Cache: `PIP_CACHE_DIR` i `npm_config_cache` w Środowiska, `GRADLE_USER_HOME=Środowiska\Gradle`, Maven `Środowiska\Maven\repository` (JDK, Android SDK, Gradle i Maven nie są potrzebne tej aplikacji).

**URUCHOM.cmd** tylko uruchamia program (serwer + model znaczeniowy); niczego nie buduje.

**upload_to_github.ps1** (uruchamiany ręcznie) bierze wersję i `?v=` z `version.json`, ustawia autora commita tylko w tymczasowej kopii repozytorium (bez `git config --global`) i pomija `dist`, `node_modules`, `*.zip`, modele i logi.

**Nowa wersja**: `node tools/bump_version.mjs 3.1` (numer z kropką albo dawny całkowity) ustawia numer i znacznik czasu Europe/Warsaw we wszystkich plikach (APP_VERSION, `?v=`, manifesty, lista modułów w service-worker.js). `--check` sprawdza spójność.

## Dla programisty

Bieżący stan i wyniki: [RAPORT_PROGRAMISTY.md](RAPORT_PROGRAMISTY.md).

- `runtime/embed_service.py`: ONNX Runtime CPU + tokenizer, wyjście `sentence_embedding` (768 wymiarów, normalizacja L2), prefiks `task: sentence similarity | query: `, `<bos>…<eos>`, maks. 256 tokenów, dopełnienie `<pad>`=0, puste wejścia multimodalne `[0,512]`. Zwraca tylko wektory (float32, base64). `--download` / `--check`.
- `runtime/server.py`: pliki PWA i API na 127.0.0.1 (`GET /api/embed/status`, `POST /api/embed/vectors`, maks. 64 teksty); kontrola Host/Origin/tokena; brak CORS; API nie trafia do cache PWA.
- `src/embed-core.js`: przypięta rewizja `daa72c51243991dfcaf9f9137d2c573d8f7790c0` repozytorium onnx-community/embeddinggemma-2-ONNX, warianty fp32/fp16 (rozmiary, SHA-256 plików i części 32 MiB), pobieranie z Range i wznowieniem, `chooseVariant`, ranking podpowiedzi (próg 0,85, margines 0,02), `inspectLegacy`/`removeLegacy` dla starego E5. `src/embed-worker.js`: tokenizacja (`@huggingface/tokenizers` 0.2.0), onnxruntime-web 1.31.1 z `externalData`, WebGPU albo WASM. `src/embed.js`: klient (usługa komputera albo worker), ustawienia, migracja kluczy `bilans-e5-*`, UI pobierania.
- `src/modules/text-match.js` (dopasowanie tekstowe), `store-match.js` (sklepy z aliasami i odmianą nazw na „-ka”, magazyn, nauka aliasów), `vector-store.js` (IndexedDB z wektorami), `semantic-search.js` (tekst „Kategoria: opis sklep”, próg 0,87), `duplicates.js` (kwota ±1%, data ±3 dni, model ≥ 0,88 albo tekst ≥ 0,5, weto przy różnych sklepach), `semantic.js` (połączenie z UI, indeksowanie w tle).
- `src/app.js` tylko łączy moduły z `src/modules/`. `src/boot.js` ustawia motyw, skalę czcionki i manifest przed startem (CSP bez 'unsafe-inline').
- `src/vendor/`: niezmienione małe pliki JS runtime (licencje MIT/Apache-2.0). Plik `.wasm` (28,7 MB) pobiera aplikacja z jsDelivr (wersja przypięta, SHA-256 sprawdzane). CSP dopuszcza tylko `huggingface.co`, `*.hf.co` i `cdn.jsdelivr.net`.
- Ocena modeli: `tests/data/ocena-modeli.json` (polski zestaw z kategorii programu, sklepów, wyszukiwania i par duplikatów) i `node tools/ocena_modeli.mjs wektory.json` (wektory liczone osobno, poza projektem).
- Pamięć wektorów: komputer – RAM procesu (8192), telefon – RAM workera (4096) i IndexedDB `bilans-vectors-v1`. Nie są synchronizowane przez Dropbox ani zapisywane w kopiach.
- `version.json` zawiera wersję `<numer> vDD.MM.RR.GGMM` w czasie Europe/Warsaw; zmieniaj ją wyłącznie przez `tools/bump_version.mjs`.

Testy uruchamia BUILD. Ręcznie: `node --test` (z katalogu projektu; `BILANS_NODE_MODULES` wskazuje node_modules z ESLint i fake-indexeddb), `python -B tools/run_tests.py` (usługa modelu, bez pobierania) oraz ESLint (`eslint.config.mjs`). `tests/semantic.test.mjs` sprawdza manifest modelu, wybór precyzji, tokenizację, ranking, dopasowanie sklepów i magazynu, wyszukiwanie, duplikaty i pamięć wektorów.

Źródła implementacji: https://huggingface.co/google/embeddinggemma-2, https://huggingface.co/onnx-community/embeddinggemma-2-ONNX, https://onnxruntime.ai/docs/get-started/with-javascript/web.html oraz https://github.com/huggingface/tokenizers.js.
