# Poprawki – Bilans / Portfel PRO 162 → 163

Lista z audytu wersji 162 v01.12.26.1627 (16.12.2026). Odhaczaj `[x]` po naprawie.

Stan po wersji 163 v16.12.26.2109: zrobione 46 z 51, niezrobione/częściowe: W1, S8, W4, U3, D2 (powody przy pozycjach).

Razem: 51

## Wersja 164 (16.12.2026)

- EmbeddingGemma 2 zamiast E5 (E5 usunięty), sklep/magazyn w podglądzie, wyszukiwanie po znaczeniu, duplikaty – szczegóły w CHANGELOG.md i RAPORT_PROGRAMISTY.md.
- Z listy 163 nadal otwarte: W1, S8, W4, U3, D2 (S8 – nie starczyło czasu w 164).


## Wysokie (4)

- [x] **P1** (PWA / offline) – Service worker zawsze najpierw podaje plik z pamięci (cache.match z ignoreSearch: true), a nowy kod tylko dociąga w tle. Aplikacja nie nasłuchuje controllerchange/updatefound i nie proponuje odświeżenia.
  - Gdzie: `service-worker.js:80-89; src/app.js:7259-7267`
  - Ryzyko: Po publikacji nowej wersji telefon pokazuje starą co najmniej do następnego uruchomienia, czasem dłużej. To jest bezpośrednia przyczyna objawu „program pokazuje starą wersję”. Dopisek ?v= nie pomaga, bo ignoreSearch go pomija.
  - Naprawa: Dla nawigacji (index.html) stosować network-first z krótkim limitem czasu i dopiero potem cache. W app.js obsłużyć registration.waiting/updatefound i pokazać pasek „Jest nowa wersja – Odśwież” (postMessage SKIP_WAITING, a potem reload po controllerchange).
  - Zrobione w 163: SW: nawigacja network-first (limit 3,5 s), potem cache; pasek „Jest nowa wersja – Odśwież”, przeładowanie dopiero po kliknięciu (SKIP_WAITING + controllerchange). Test UI 390×844.

- [x] **F1** (Dane finansowe) – normalizeImportedDate po cichu przekłamuje daty. Sprawdziłem na kodzie: „1999-05-01” → 2026-01-05, „2026-13-01” → 2026-01-13. Przechodzą też nieistniejące daty („2026-02-31”, „31.02.2026”), a pusta data staje się dzisiejszą.
  - Gdzie: `src/app.js:5971-5989`
  - Ryzyko: Import starszych kopii lub CSV przenosi wpisy do złych miesięcy i lat. Raporty, kalendarz i podział na pliki roczne w Dropboxie są wtedy błędne, a użytkownik nie dostaje żadnego ostrzeżenia.
  - Naprawa: Ścisła walidacja RRRR-MM-DD lub DD.MM.RRRR, sprawdzenie, czy dzień istnieje (round-trip przez Date.UTC), i dowolny rok 1900-2100. Wpis z błędną lub pustą datą odrzucić albo oznaczyć w podglądzie importu zamiast zgadywać.
  - Zrobione w 163: Ścisła walidacja RRRR-MM-DD / DD.MM.RRRR, lata 1900–2100, kontrola istnienia dnia (Date.UTC). Błędna data → wpis odrzucony albo „do sprawdzenia” w podglądzie. tests/import.test.mjs.

- [x] **F2** (Dane finansowe) – Import w trybie „zastąp” najpierw zapisuje wszystkie obecne wpisy jako usunięte (rememberDeletedEntries), potem czyści magazyn (clearEntries / clearEntriesForYear), a nowe wpisy dodaje w pętli, każdy w osobnej transakcji.
  - Gdzie: `src/app.js:6970-6987, 6993-7023`
  - Ryzyko: Błąd w połowie (brak miejsca, zamknięta karta, wyjątek) zostawia bazę częściowo pustą. Znaczniki usunięcia mogą przy następnej synchronizacji rozesłać to usunięcie do Dropboxa i na inne urządzenia, a wtedy dane giną nieodwracalnie.
  - Naprawa: Robić wszystko w jednej transakcji readwrite IndexedDB (clear + put w tej samej transakcji). Przed zastąpieniem automatycznie zapisać kopię JSON. Znaczniki usunięcia zapisywać dopiero po udanym commicie.
  - Zrobione w 163: „Zastąp” w jednej transakcji IndexedDB (applyEntryChanges, abort przy błędzie), znaczniki usunięć w tej samej transakcji; automatyczna kopia przed zastąpieniem (kv + pobranie pliku).

- [x] **F3** (Dane finansowe) – Magazyn, portfel, znaczniki usunięć i ustawienia są w localStorage, a setJsonLocalStorage i saveWalletState połykają każdy błąd (catch (_) {}).
  - Gdzie: `src/app.js:8098-8100, 4633, 8291-8341`
  - Ryzyko: Po przekroczeniu limitu ok. 5 MB (rosnąca historia ruchów magazynu i znaczników) zapis po cichu przestaje działać. Użytkownik widzi dane w pamięci, a po restarcie ich nie ma. Synchronizacja może wtedy rozesłać stary stan.
  - Naprawa: Przenieść magazyn, portfel i znaczniki do IndexedDB. Do czasu przeniesienia nie połykać QuotaExceededError, tylko pokazać trwały komunikat i zablokować synchronizację. Okresowo przycinać stare znaczniki usunięć.

## Średnie (21)
  - Zrobione w 163: Magazyn, portfel i znaczniki usunięć przeniesione do IndexedDB (kv-store, DB v5 z migracjami); błąd zapisu (np. QuotaExceededError) daje trwały komunikat zamiast cichej utraty.

- [x] **S1** (Bezpieczeństwo) – CSP ma script-src 'unsafe-inline', bo index.html zawiera 4 skrypty inline (w tym document.write).
  - Gdzie: `index.html:8`
  - Ryzyko: CSP nie chroni przed XSS. Jeśli kiedyś trafi się jedno niezabezpieczone innerHTML, skrypt odczyta klucz AI i token Dropboxa (S2).
  - Naprawa: Przenieść skrypty inline do pliku (np. src/boot.js) i usunąć 'unsafe-inline' ze script-src. Na serwerze lokalnym i Pages dodać CSP również jako nagłówek.
  - Zrobione w 163: Skrypty inline przeniesione do src/boot.js, manifest jako statyczny <link>; CSP bez 'unsafe-inline' w script-src. (GitHub Pages nie pozwala ustawić nagłówków – CSP w <meta>.)

- [x] **S2** (Bezpieczeństwo) – Klucz API OpenAI/Gemini oraz refresh token Dropboxa są trzymane jawnym tekstem w localStorage.
  - Gdzie: `src/app.js:20, 8107-8115`
  - Ryzyko: Każdy skrypt działający na stronie (XSS, złośliwe rozszerzenie, współdzielony komputer) może je przechwycić. Refresh token daje długotrwały dostęp do plików aplikacji w Dropboxie.
  - Naprawa: Usunąć 'unsafe-inline' (S1). Dodać przycisk „Wyloguj Dropbox / usuń klucz”, a na urządzeniach współdzielonych opcję trzymania klucza AI tylko w sesji. Opisać ryzyko w Pomocy.
  - Zrobione w 163: Opcja „klucz AI tylko na czas sesji”, przycisk „Zapomnij klucze”, „Rozłącz Dropbox”; CSP bez 'unsafe-inline'. Ryzyko opisane w README (Prywatność). Token Dropboxa nadal w localStorage (potrzebny do automatycznej synchronizacji).

- [x] **S3** (Bezpieczeństwo) – Gdy klucz AI jest zapisany, każde „Rozpoznaj” automatycznie wysyła tekst wpisu (opisy, kwoty, kontrahentów) do OpenAI lub Google.
  - Gdzie: `src/app.js:3554-3563`
  - Ryzyko: Dane finansowe trafiają do zewnętrznego dostawcy bez wyraźnej zgody przy każdym użyciu. To ryzyko prywatności i RODO, jeśli wpisy dotyczą klientów firmy.
  - Naprawa: Dodać osobny przełącznik „Używaj zewnętrznego AI” (domyślnie wyłączony) i widoczną informację, że tekst wychodzi poza urządzenie. Rozważyć domyślne korzystanie z lokalnego E5.
  - Zrobione w 163: Osobna zgoda „Wysyłaj tekst do zewnętrznego AI” (domyślnie wyłączona); bez niej „Rozpoznaj” działa tylko lokalnie.

- [x] **S4** (Bezpieczeństwo) – Nagłówek Dropbox-API-Arg powstaje przez JSON.stringify bez escapowania znaków spoza ASCII. Ścieżkę folderu Dropbox ustawia użytkownik (normalizeDropboxPath).
  - Gdzie: `src/app.js:6559, 6575, 6600`
  - Ryzyko: Ścieżka z polskimi znakami (np. „/Wydatki/Środki”) powoduje TypeError w fetch (znaki powyżej 0xFF w nagłówku) albo przekłamanie nazwy po stronie Dropboxa. Synchronizacja przestaje działać.
  - Naprawa: Escapować znaki powyżej 0x7F do \uXXXX (zalecenie Dropboxa) albo walidować ścieżkę do ASCII z czytelnym komunikatem. Dodać test.
  - Zrobione w 163: dropboxApiArg escapuje znaki spoza ASCII jako \uXXXX (test w tests/security.test.mjs).

- [x] **F4** (Dane finansowe) – Sumy są liczone na liczbach zmiennoprzecinkowych bez zaokrąglania. Test: 10 × 0,10 zł przychodu minus 1,00 zł wydatku daje saldo −1,1e−16, które formatMoney pokazuje jako „-0,00 zł” w kolorze wydatku.
  - Gdzie: `src/app.js:4371-4381, 4913, 5666`
  - Ryzyko: Kosmetyczne błędy znaku i klasy (balance >= 0), a przy porównaniach i progach także błędne decyzje (np. ostrzeżenia o ujemnym saldzie).
  - Naprawa: Przechowywać i sumować kwoty w groszach (liczby całkowite: amountCents), a na złote zamieniać tylko przy wyświetlaniu. Na czas przejścia zaokrąglać każdą sumę Math.round(x*100)/100.
  - Zrobione w 163: Sumy liczone w groszach (money.js: toCents/fromCents/sumMoney), formatMoney bez „-0”. tests/money.test.mjs.

- [x] **F5** (Dane finansowe) – normalizeImportedEntryType bez jawnego typu zawsze zwraca „wydatek”: obie gałęzie (kwota ujemna i dodatnia) dają to samo, a znak kwoty jest gubiony (parseLooseAmount("-50") = 50).
  - Gdzie: `src/app.js:5957-5969`
  - Ryzyko: Import z banku lub arkusza bez kolumny typu zamienia przychody w wydatki, co odwraca saldo.
  - Naprawa: Kwota ujemna to wydatek, dodatnia bez typu ma być pokazana w podglądzie jako „do potwierdzenia”. Usunąć martwą gałąź.
  - Zrobione w 163: Typ z jawnego pola albo ze znaku kwoty (ujemna → wydatek); dodatnia kwota bez typu → wydatek oznaczony „do sprawdzenia” w podglądzie importu. Testy importu.

- [x] **F6** (Dane finansowe) – Import nie waliduje pól pomocniczych: updatedAt/createdAt (dowolny tekst, także przyszła data), paymentMethod (dowolny tekst), tags (tablica obiektów zamienia się w „[object Object]”), weekday, reportGroup. Sprawdzone na kodzie.
  - Gdzie: `src/app.js:6078-6118`
  - Ryzyko: Wpis z updatedAt = 2099 zawsze wygrywa scalanie (F7) i nie da się go nadpisać z innego urządzenia. Śmieciowe wartości trafiają do raportów i filtrów.
  - Naprawa: Schemat walidacji (ręczny lub np. zod/valibot): dozwolone wartości paymentMethod, tagi jako krótkie stringi, daty ISO nie późniejsze niż teraz + 1 dzień, długości pól.
  - Zrobione w 163: Walidacja createdAt/updatedAt (przyszłe daty odrzucane), paymentMethod, scope, tags, quantity; flagi importu usuwane przed zapisem.

- [x] **F7** (Dane finansowe) – Konflikty wpisów rozstrzyga reguła „ostatni zapis wygrywa” według updatedAt z zegara urządzenia. Magazyn jest scalany całym snapshotem (incomingWins), a snapshot bez wersji zawsze wygrywa.
  - Gdzie: `src/app.js:5941-5946, 9590-9596`
  - Ryzyko: Telefon ze źle ustawionym zegarem nadpisuje nowsze zmiany z komputera. Równoległe zmiany różnych pól tego samego wpisu gubią jedną z nich.
  - Naprawa: Dodać licznik wersji per wpis (np. lamport/rev) obok updatedAt. W magazynie scalać na poziomie pozycji, a nie całego snapshotu. Odrzucać znaczniki czasu z przyszłości.
  - Zrobione w 163: Scalanie: najpierw licznik zmian rev, potem czas; znaczniki czasu > 1 dzień w przyszłości ignorowane; magazyn scalany per pozycja.

- [x] **F8** (Dane finansowe) – „paliwo 2,5 tys zł karta” jest rozpoznawane jako 2,50 zł, a parseLooseAmount("2,5 tys") zwraca 25. Sprawdzone na kodzie.
  - Gdzie: `src/app.js:2372 (parseLooseAmount) i parser tekstu`
  - Ryzyko: Kwota w podglądzie jest 1000 razy za mała. Jeśli użytkownik zatwierdzi bez czytania, saldo jest błędne.
  - Naprawa: Obsłużyć mnożniki „tys”, „tys.”, „k”, „mln” w MONEY_NUMBER_PATTERN i dodać przypadki do tests/parser.test.mjs.
  - Zrobione w 163: „2,5 tys”, „3 tys.”, „5k”, „1,2 mln”, „50,-”, „87 zł 98 gr” rozpoznawane poprawnie (tests/parser.test.mjs).

- [x] **A1** (Architektura) – Cała logika (parser, IndexedDB, Dropbox, AI, magazyn, raporty, kalendarz, UI) jest w jednym pliku o rozmiarze 493 KB i współdzieli globalny stan (allEntries, filteredEntries, parsedDrafts…).
  - Gdzie: `src/app.js (10 195 linii, 514 funkcji, 30 globalnych let)`
  - Ryzyko: Każda zmiana grozi regresją w odległym miejscu. Testy muszą wycinać kod regexem i ładować go w vm (T2). Trudno o review i podział pracy.
  - Naprawa: Stopniowo wydzielać moduły ES bez frameworka: money.js, dates.js, import.js, db.js, sync-dropbox.js, parser.js, ui/*.js. Zacząć od czystych funkcji (parser, daty, kwoty), które od razu da się testować.
  - Zrobione w 163: app.js podzielony na ~45 modułów ES w src/modules/ (parser, db, import, dropbox, magazyn, raporty, UI…); app.js tylko łączy moduły.

- [x] **A2** (Architektura) – 38 pustych bloków catch, a console.error jest użyty tylko w 4 miejscach. Nie ma żadnego dziennika błędów.
  - Gdzie: `src/app.js (38 × catch (_) {})`
  - Ryzyko: Błędy zapisu, parsowania i synchronizacji znikają bez śladu (patrz F3), więc diagnozowanie zgłoszeń jest praktycznie niemożliwe.
  - Naprawa: Wspólna funkcja reportError(context, error): console.warn plus lokalny bufor ostatnich 50 błędów (IndexedDB) widoczny w Ustawieniach → „Diagnostyka” do skopiowania.
  - Zrobione w 163: Brak pustych catch; błędy trafiają do dziennika (Więcej → Ustawienia → Diagnostyka: Kopiuj/Wyczyść).

- [x] **A3** (Architektura) – detectCategory czyta stan formularza (el.entryType.value, el.category.value), a wywołuje ją też import (normalizeImportedCategory, linia 6024).
  - Gdzie: `src/app.js:2559-2561`
  - Ryzyko: Wynik importu zależy od tego, co akurat jest w formularzu edycji, a poza przeglądarką funkcja rzuca wyjątek (sprawdzone w Node).
  - Naprawa: Przekazywać entryType i scope jako parametry. Logika domenowa nie powinna sięgać do DOM.
  - Zrobione w 163: detectCategory nie czyta formularza – typ, rodzaj i kategorię zapasową podaje wywołujący.

- [ ] **W1** (Wydajność) – Model E5 FP32 (1,11 GB) jest w całości składany w jednym Uint8Array, a ONNX Runtime robi własną kopię.
  - Gdzie: `src/e5-core.js:256-269; src/e5-worker.js:71-73`
  - Ryzyko: Szczyt pamięci przekracza 2 GB, co na większości telefonów kończy się błędem RangeError lub zamknięciem karty. Kod obsługuje RangeError łagodnie, ale funkcja w praktyce nie działa na telefonie. Pobranie 1,16 GB przez sieć komórkową też jest problemem.
  - Naprawa: Przejść na wariant skwantyzowany (int8, ok. 280 MB) lub mniejszy model (multilingual-e5-small) z tym samym mechanizmem SHA-256. Ostrzegać przed pobraniem bez Wi-Fi.
  - Niezrobione / częściowo w 163: Częściowo: program nie ma mniejszego modelu E5, więc w przeglądarce E5 uruchamia się tylko przy deviceMemory ≥ 8 GB (inaczej komunikat i parser, bez ryzyka zamknięcia karty). Bufor 1,1 GB i kopia ONNX Runtime na mocnych urządzeniach zostają – wymagałoby to modelu skwantyzowanego/podzielonego, czego właściciel nie chciał (pełny FP32).

- [x] **W2** (Wydajność) – renderEntries generuje HTML dla wszystkich przefiltrowanych wpisów, i to dwa razy (tabela i karty mobilne), bez paginacji ani wirtualizacji.
  - Gdzie: `src/app.js:5775-5840`
  - Ryzyko: Przy kilku tysiącach wpisów każde odświeżenie historii blokuje główny wątek i zużywa dużo pamięci DOM, szczególnie na telefonie.
  - Naprawa: Paginacja lub „pokaż więcej” po 100 wpisów. Renderować tylko widok właściwy dla szerokości ekranu (matchMedia).
  - Zrobione w 163: Historia renderuje po 100 wierszy („Pokaż kolejne”) i tylko jeden widok (karty na ekranie ≤ 640 px, tabela powyżej).

- [x] **W3** (Wydajność) – Import i synchronizacja roku zapisują każdy wpis osobnym await saveEntry (osobna transakcja), a na końcu przeładowują wszystkie wpisy.
  - Gdzie: `src/app.js:6993-7023`
  - Ryzyko: Wolny import dużych kopii i brak atomowości (F2).
  - Naprawa: Zbiorczy zapis w jednej transakcji, a potem jedno reloadEntries().
  - Zrobione w 163: Import i synchronizacja roku zapisują wpisy jedną transakcją (addManyEntries/applyEntryChanges), jedno przeładowanie na końcu.

- [x] **U1** (Dostępność / UX) – Pola formularza mają outline: none, a zamiast tego tylko cień o przezroczystości 0,12.
  - Gdzie: `src/styles.css:273, 276-279`
  - Ryzyko: Przy obsłudze klawiaturą fokus jest prawie niewidoczny (wymóg WCAG 2.4.7, kontrast wskaźnika 3:1).
  - Naprawa: Dodać :focus-visible { outline: 2px solid var(--accent); outline-offset: 2px } dla pól i przycisków.
  - Zrobione w 163: Wyraźny :focus-visible (obrys 2–3 px w kolorze akcentu) dla pól i przycisków.

- [x] **T1** (Testy) – Testy obejmują parser, wyścigi zapisu, E5, wersjonowanie i serwer lokalny. Brakuje testów importu i eksportu JSON, normalizacji dat, sum, scalania i synchronizacji Dropbox (CAS, znaczniki usunięć), IndexedDB i service workera.
  - Gdzie: `tests/`
  - Ryzyko: Błędy F1, F4, F5, F6 i F8 wykryłem w kilka minut prostą sondą. Testy by je złapały.
  - Naprawa: Dodać testy jednostkowe czystych funkcji (daty, kwoty, import, merge) i test SW (np. Playwright offline/update).
  - Zrobione w 163: Nowe testy: import, eksport/kopia, kwoty, storage/IndexedDB, bezpieczeństwo, „Zatwierdź wszystkie”; testy UI w Chrome (offline po SW, pasek aktualizacji).

- [x] **B1** (Budowanie i porządek) – Skrypt ustawia git config --global user.name i user.email.
  - Gdzie: `upload_to_github.ps1:42-45`
  - Ryzyko: Zmienia globalną tożsamość Gita dla wszystkich repozytoriów na komputerze, bez pytania.
  - Naprawa: Ustawiać tożsamość lokalnie w klonie tymczasowym (git -C $RepoWorkPath config user.name …) albo przez zmienne GIT_AUTHOR_* tylko dla commita.
  - Zrobione w 163: upload_to_github.ps1 bez git config --global – autor ustawiany tylko w tymczasowej kopii repozytorium.

- [x] **B2** (Budowanie i porządek) – Plik nie ma BOM UTF-8 (manage.ps1 ma), a zawiera ścieżkę „D:\Users\Admin\Środowiska”. Windows PowerShell 5.1 czyta taki plik w kodowaniu ANSI.
  - Gdzie: `upload_to_github.ps1:29 (brak BOM)`
  - Ryzyko: Przy braku SRODOWISKA_ROOT ścieżka zamienia się w „ĹšrodowiskaBilans…”, więc skrypt tworzy i czyści katalog tymczasowy w złym miejscu. Nie zweryfikowano na Windows, ale wynika to z zachowania PS 5.1.
  - Naprawa: Zapisać plik jako UTF-8 z BOM (jak manage.ps1) i dodać *.ps1 do kontroli kodowania w teście release.
  - Zrobione w 163: upload_to_github.ps1 i manage.ps1 zapisane jako UTF-8 z BOM (+CRLF); składnia sprawdzona parserem PowerShell 7 (Windows PowerShell 5.1 nie był dostępny).

- [x] **B3** (Budowanie i porządek) – Katalog roboczy Środowiska\Bilans\build\Bilans <wersja> nigdy nie jest usuwany, a BUILD odmawia pracy, gdy istnieje.
  - Gdzie: `tools/manage.ps1:136-138`
  - Ryzyko: Po przerwanym BUILD albo po ręcznym usunięciu wyniku z projektu ponowne zbudowanie tej samej wersji wymaga ręcznego sprzątania w Środowiskach. To kłóci się z zasadą „automatycznie zbudować”.
  - Naprawa: Staging czyścić na początku (to katalog roboczy w Środowiskach, nie wynik). Ochronę przed nadpisaniem zostawić tylko dla wyniku w projekcie.
  - Zrobione w 163: Pozostały katalog roboczy po przerwanym BUILD jest usuwany na starcie; przy błędzie sprzątanie stagingu.

- [x] **B4** (Budowanie i porządek) – BUILD wypisuje tylko „GOTOWE” lub „BŁĄD” i nie ma numerowanych etapów. Wyniki testów idą wyłącznie do pliku logu. Gdy instalacja zależności E5 się nie uda, jest tylko ostrzeżenie i build idzie dalej.
  - Gdzie: `tools/manage.ps1:93-100, 108-143`
  - Ryzyko: Nie spełnia zasady „jasno informować o kolejnych etapach”. Wynik może zostać zbudowany bez działających testów Pythona/E5.
  - Naprawa: Komunikaty „[1/6] Sprawdzam Python…”, „[2/6] Zależności…”, „[3/6] Składnia…”, „[4/6] Testy JS…”, „[5/6] Testy Python…”, „[6/6] Kopiuję wynik…” z czasem i ścieżką logu. W trybie Build błąd zależności przerywa budowanie.

## Niskie (26)
  - Zrobione w 163: BUILD ma numerowane etapy [n/7] i wypisuje wyniki testów na ekran oraz do logu (Tee-Object); jasne komunikaty BŁĄD.

- [x] **S5** (Bezpieczeństwo) – Klucz Gemini jest przekazywany w adresie URL (?key=).
  - Gdzie: `src/app.js:8207, 8536`
  - Ryzyko: Adresy URL częściej trafiają do logów pośredników i narzędzi diagnostycznych niż nagłówki.
  - Naprawa: Wysyłać klucz w nagłówku x-goog-api-key.
  - Zrobione w 163: Klucz Gemini w nagłówku x-goog-api-key (także w magazynie/AI), nie w adresie URL.

- [x] **S6** (Bezpieczeństwo) – Przy każdym starcie aplikacja odpytuje zewnętrzne API imienin (nameday.abalin.net). Rozpoznawanie mowy korzysta z Web Speech API, które w Chrome przetwarza dźwięk na serwerach Google.
  - Gdzie: `src/app.js:173-177, 7989-7993`
  - Ryzyko: Wyciek metadanych (IP, godziny użycia) i nagrań głosowych z opisami finansowymi do usług zewnętrznych. Użytkownik nie jest o tym informowany.
  - Naprawa: Dodać lokalną listę imienin (jest getLocalNamedays) jako domyślną, a API jako opcję. W Pomocy i przy mikrofonie zaznaczyć, że dyktowanie może korzystać z serwera dostawcy przeglądarki.
  - Zrobione w 163: Domyślnie lokalna lista imienin, API tylko po zgodzie „Imieniny z internetu”; przy mikrofonie informacja, że dyktowanie przetwarza dźwięk na serwerach dostawcy przeglądarki.

- [x] **S7** (Bezpieczeństwo) – Pliki roczne, ustawienia i magazyn trafiają do Dropboxa jako jawny JSON.
  - Gdzie: `src/app.js:6595-6604`
  - Ryzyko: Przejęcie konta Dropbox oznacza pełny wgląd w finanse.
  - Naprawa: Opcjonalne szyfrowanie kopii hasłem użytkownika (WebCrypto AES-GCM + PBKDF2) przed wysłaniem.
  - Zrobione w 163: Opcjonalne szyfrowanie plików w Dropboxie: AES-GCM 256, klucz z hasła PBKDF2-SHA256 (310 000 iteracji); hasło nie jest zapisywane.

- [ ] **S8** (Bezpieczeństwo) – Interfejs jest budowany szablonami HTML przez innerHTML w 46 miejscach. Przejrzałem wszystkie interpolacje: dane użytkownika przechodzą przez escapeHtml, a pozostałe to liczby i stałe. Nie znalazłem podatności XSS.
  - Gdzie: `src/app.js (46 × innerHTML), escapeHtml: 3659`
  - Ryzyko: Bezpieczeństwo zależy od pamiętania o escapeHtml przy każdej zmianie. Jedno przeoczenie w połączeniu z S1/S2 da wyciek kluczy.
  - Naprawa: Dodać mały helper „html” z automatycznym escapowaniem (tagged template) albo regułę lint (np. eslint-plugin-no-unsanitized). Pola tekstowe ustawiać przez textContent.
  - Niezrobione / częściowo w 163: Nie zrobione w 163: helper html z automatycznym escapowaniem wymagałby przepisania ~46 szablonów UI. Obecne interpolacje używają escapeHtml (audyt 162 nie znalazł luki), a CSP bez 'unsafe-inline' (S1) blokuje wykonanie wstrzykniętych skryptów. Do zrobienia w 164.

- [x] **S9** (Bezpieczeństwo) – SW zapisuje do cache każdą odpowiedź GET z własnej domeny, również nawigacje z unikalnymi parametrami (np. powrót z Dropbox OAuth z ?code=).
  - Gdzie: `service-worker.js:54-61, 86-88`
  - Ryzyko: Kod autoryzacji (jednorazowy, chroniony PKCE) i przypadkowe adresy zostają w Cache Storage, a cache rośnie bez limitu.
  - Naprawa: Dla nawigacji zapisywać tylko klucz ./index.html bez parametrów. Pomijać adresy z code/state.
  - Zrobione w 163: SW zapisuje dla nawigacji tylko czysty klucz ./index.html (bez parametrów, w tym code/state).

- [x] **F9** (Dane finansowe) – DB_VERSION = 4, ale onupgradeneeded tylko tworzy brakujące magazyny i nie ma migracji per wersja. openDB nie obsługuje onblocked, a połączenie nie obsługuje onversionchange (jest to tylko przy usuwaniu bazy, linia 7784).
  - Gdzie: `src/app.js:1-2, 3957-3986`
  - Ryzyko: Przyszła zmiana schematu przy otwartej drugiej karcie zawiesi otwieranie bazy bez komunikatu. Nie ma miejsca na transformację istniejących danych.
  - Naprawa: Dodać switch(oldVersion) z migracjami krokowymi, onblocked z komunikatem i db.onversionchange = () => db.close().
  - Zrobione w 163: DB_VERSION 5 z krokowymi migracjami (DB_MIGRATIONS), obsługa onblocked i onversionchange (zamknięcie bazy).

- [x] **P2** (PWA / offline) – Numer wersji jest wpisany ręcznie w kilkunastu miejscach. Dziś wszystkie są spójne (test release.test.mjs przechodzi), ale każda wersja wymaga ręcznej podmiany.
  - Gdzie: `version.json:2; src/app.js:3; service-worker.js:1-2; index.html (wiele ?v=); manifesty; voice/index.html; src/e5.js; src/e5-worker.js`
  - Ryzyko: Łatwo pominąć plik, a wtedy dostajemy mieszankę starego i nowego kodu na urządzeniu.
  - Naprawa: Jedno źródło prawdy: version.json. BUILD (lub osobny krok bump) generuje z niego stałe i ?v=. Test release zostaje jako bezpiecznik.
  - Zrobione w 163: Jedno źródło prawdy version.json; tools/bump_version.mjs ustawia wersję i ?v= we wszystkich plikach, --check w BUILD i w testach.

- [x] **P3** (PWA / offline) – Ikony mikrofonu nie mają dopisku ?v=, w przeciwieństwie do reszty zasobów.
  - Gdzie: `service-worker.js:30-31; manifest.webmanifest:46; manifest-voice.webmanifest:16, 22`
  - Ryzyko: Po zmianie ikony urządzenia mogą długo pokazywać starą.
  - Naprawa: Ujednolicić z resztą ikon.
  - Zrobione w 163: Ikony (także mikrofonu i w manifestach) mają ?v= jak reszta zasobów.

- [x] **P4** (PWA / offline) – Manifest jest wstawiany przez document.write w zależności od ?action=voice.
  - Gdzie: `index.html:10-15`
  - Ryzyko: document.write jest przestarzały, wymusza 'unsafe-inline' (S1), a przeglądarki mogą go blokować.
  - Naprawa: Dwa statyczne pliki HTML (voice/index.html już istnieje) z własnym <link rel=manifest> zamiast przełączania w locie.
  - Zrobione w 163: Manifest jako statyczny <link id=appManifest>, src/boot.js przełącza go dla ?action=voice (bez document.write).

- [x] **P5** (PWA / offline) – SW jest rejestrowany pod adresem service-worker.js?v=162 v01.12.26.1627 (ze spacjami), czyli pod innym URL w każdej wersji.
  - Gdzie: `src/app.js:7262`
  - Ryzyko: Zmiana adresu skryptu SW to antywzorzec: aktualizacja zależy od starego SW, który podaje stary app.js (P1).
  - Naprawa: Rejestrować zawsze ./service-worker.js (bez parametru), bo przeglądarka sama porównuje treść skryptu przy update().
  - Zrobione w 163: SW rejestrowany zawsze jako ./service-worker.js (bez parametru), updateViaCache: 'none'.

- [x] **A4** (Architektura) – ESLint wskazuje martwy kod: nieużywane funkcje getImportedSyncIds, sanitizeEntryKey, summarizeGroup, getCashEntriesFromDatabase, zmienne nextPayment, yearPayout, editIndex oraz zawsze prawdziwe wyrażenia „szablon || '/plik'” w ścieżkach Dropbox.
  - Gdzie: `src/app.js:1104, 1199, 2167, 4476, 4671, 7554, 9324, 6540, 6544`
  - Ryzyko: Mylący kod i niedziałające „zabezpieczenia” (fallback ścieżki nigdy się nie wykona).
  - Naprawa: Usunąć martwy kod i włączyć ESLint (recommended) w BUILD.
  - Zrobione w 163: Martwy kod usunięty; ESLint (recommended) czysty i uruchamiany w BUILD.

- [ ] **W4** (Wydajność) – Kod jest ładowany bez minifikacji (app.js 493 KB, CSS 89 KB, index.html 54 KB), a icon-512.png ma 259 KB.
  - Gdzie: `src/app.js, src/styles.css, icons/icon-512.png`
  - Ryzyko: Wolniejszy pierwszy start i instalacja SW na słabym łączu. Później cache to łagodzi.
  - Naprawa: W BUILD dodać opcjonalną minifikację (esbuild z NodeJS w Środowiskach) do folderu wynikowego. Ikony przepuścić przez optymalizację PNG.
  - Niezrobione / częściowo w 163: Częściowo: BUILD minifikuje JS i CSS esbuildem (lokalnie ok. 1,0 MB → 0,8 MB w src). Ikony PNG nie zostały zoptymalizowane – pliki binarne nie mogły zostać wgrane do Dropboxa z tego środowiska.

- [x] **U2** (Dostępność / UX) – Kolor pomocniczego tekstu --muted #64748b na tle #f6f3ea ma kontrast 4,29:1.
  - Gdzie: `src/styles.css:2, 6`
  - Ryzyko: Poniżej progu WCAG AA 4,5:1 dla małego tekstu, co utrudnia czytanie w słońcu na telefonie.
  - Naprawa: Przyciemnić do ok. #556274 (ok. 5:1) i sprawdzić pozostałe motywy.
  - Zrobione w 163: --muted przyciemniony do #556274 (ok. 5:1).

- [ ] **U3** (Dostępność / UX) – Objaśnienia są dostępne tylko jako tooltip: najechanie lub fokus z opóźnieniem 700 ms albo przytrzymanie palcem 560 ms. Tooltip ma role=tooltip, ale elementy nie mają aria-describedby.
  - Gdzie: `src/app.js:3758-3940; 39 × data-help w index.html`
  - Ryzyko: Czytniki ekranu i część użytkowników nie dowiedzą się o pomocy. Przytrzymanie koliduje z przeciąganiem wpisów.
  - Naprawa: Powiązać tooltip przez aria-describedby. Dla kluczowych funkcji dać widoczną ikonę „?”.
  - Niezrobione / częściowo w 163: Częściowo: objaśnienia powiązane przez aria-describedby (ukryte opisy dla czytników ekranu). Widoczne ikony „?” przy kluczowych funkcjach nie zostały dodane.

- [x] **U4** (Dostępność / UX) – Menu „Więcej” ma role=menu/menuitem, ale obsługuje tylko Escape, bez strzałek ani Home/End.
  - Gdzie: `index.html:64-71; src/app.js:9824`
  - Ryzyko: Rola menu obiecuje czytnikom ekranu nawigację strzałkami, której nie ma.
  - Naprawa: Dodać obsługę strzałek albo zrezygnować z role=menu (zwykła lista przycisków z aria-expanded wystarczy).
  - Zrobione w 163: Menu „Więcej”: strzałki góra/dół, Home, End i Escape.

- [x] **U5** (Dostępność / UX) – Przeniesienie wpisu pyta o datę w window.prompt (tekst RRRR-MM-DD), a usunięcia używają systemowego confirm.
  - Gdzie: `src/app.js:4231 (prompt), 15 × window.confirm`
  - Ryzyko: Na telefonie prompt jest niewygodny i podatny na literówki, a confirm bywa blokowany w trybie PWA na iOS.
  - Naprawa: Użyć istniejącego <dialog> z <input type=date> i własnego okna potwierdzenia.
  - Zrobione w 163: Przeniesienie wpisu i usuwanie przez okna programu (pole daty, potwierdzenie) zamiast window.prompt/confirm.

- [x] **U6** (Dostępność / UX) – Pole textarea#voiceText nie ma etykiety (jedyne poza ukrytymi polami plików).
  - Gdzie: `index.html:109`
  - Ryzyko: Czytnik ekranu nie odczyta celu pola.
  - Naprawa: Dodać aria-label lub <label for=voiceText>.
  - Zrobione w 163: textarea#voiceText ma etykietę <label>.

- [x] **T2** (Testy) – Testy ładują app.js, wycinając regexem wywołanie init() i uruchamiając kod w vm ze stubami DOM. Mają własny format, więc node --test tests/ zgłasza błąd, a raportu pokrycia nie ma.
  - Gdzie: `tests/parser.test.mjs:9-10 (i pozostałe *.test.mjs)`
  - Ryzyko: Kruche testy, które psują się przy zmianie końcówki pliku. Nie da się zmierzyć pokrycia.
  - Naprawa: Po podziale na moduły (A1) importować funkcje bezpośrednio i używać node:test z --experimental-test-coverage.
  - Zrobione w 163: Testy importują moduły ES bezpośrednio (node:test), bez wycinania kodu regexem i vm.

- [x] **B5** (Budowanie i porządek) – GRADLE_USER_HOME wskazuje Środowiska\Gradle-cache, a Maven Środowiska\Maven-cache (przez MAVEN_OPTS). Zasada mówi Środowiska\Gradle i Środowiska\Maven\repository. Te foldery nie są też tworzone.
  - Gdzie: `tools/manage.ps1:22-24, 30`
  - Ryzyko: Rozjazd z ustaloną strukturą wspólnych katalogów; przy projektach Java/Android powstaną duplikaty cache.
  - Naprawa: GRADLE_USER_HOME = Środowiska\Gradle, -Dmaven.repo.local = Środowiska\Maven\repository i dodać je do pętli New-Item.
  - Zrobione w 163: GRADLE_USER_HOME=Środowiska\Gradle, Maven w Środowiska\Maven\repository, PIP_CACHE_DIR i npm_config_cache w Środowiska.

- [x] **B6** (Budowanie i porządek) – Skrypt wymaga Pythona 3.12–3.14 i instaluje go do „Python312-3.12.10”, a Node do „Node-v<najnowszy LTS>”, wybieranego dynamicznie z nodejs.org. Zasada przewiduje nazwy Python312 i NodeJS.
  - Gdzie: `tools/manage.ps1:44-56, 59-80`
  - Ryzyko: Nazwy niezgodne z konwencją powodują duplikaty instalacji. Dynamiczny wybór Node sprawia, że build na nowym komputerze może użyć innej wersji niż dziś.
  - Naprawa: Szukać i instalować do Środowiska\Python312 i Środowiska\NodeJS (albo NodeJS22), z przypiętą wersją i sumą SHA-256 w skrypcie.
  - Zrobione w 163: Python 3.12.10 do Środowiska\Python312 (sprawdzany podpis instalatora), Node v22.24.0 do Środowiska\NodeJS22 (przypięty SHA-256).

- [x] **B7** (Budowanie i porządek) – Wynik nazywa się „Bilans 162 v01.12.26.1627” (spacje, inny format niż NazwaProgramu-X.Y.Z) i zawiera kopię tools, tests, runtime, BUILD.cmd i README, czyli jest kopią źródeł, a nie zbudowanym programem.
  - Gdzie: `tools/manage.ps1:132-143`
  - Ryzyko: Niezgodne z zasadą nazewnictwa. Wynik jest większy niż trzeba, a obok BUILD.cmd powstaje kolejny, prawie identyczny katalog.
  - Naprawa: Nazwa Bilans-162 (lub Bilans-1.2.162). Do wyniku kopiować tylko pliki aplikacji, runtime i URUCHOM.cmd, bez tests, tools/BUILD i README programisty.
  - Zrobione w 163: Wynik w dist\Bilans-163: tylko aplikacja, runtime, URUCHOM.cmd i tools\manage.ps1 (bez testów, BUILD, uploadu i README programisty).

- [x] **B8** (Budowanie i porządek) – Komunikat commita na sztywno to „Portfel PRO v1.2 160 – poprawki zatwierdzania wpisow”, a adres strony ma ?v=160.
  - Gdzie: `upload_to_github.ps1:10, 104`
  - Ryzyko: Każda kolejna wersja ląduje w historii z mylącym opisem.
  - Naprawa: Czytać wersję z version.json i pytać o opis zmian (Read-Host) albo brać go z README.
  - Zrobione w 163: Wersja i ?v= czytane z version.json; commit „Portfel PRO <wersja>”.

- [x] **B9** (Budowanie i porządek) – Ignorowane są tylko *-www.zip, a nie ogólnie *.zip, logs/, temp/, cache/, *.onnx, *.wasm i .env.
  - Gdzie: `.gitignore:1-14`
  - Ryzyko: Upload (robocopy /MIR + git add -A) może wysłać do publicznego repo przypadkowe archiwa, modele lub logi z katalogu projektu.
  - Naprawa: Dodać *.zip, logs/, temp/, cache/, *.onnx, *.wasm, .env, *.local.json.
  - Zrobione w 163: .gitignore: *.zip, logs/, temp/, cache/, *.onnx, *.wasm, .env, dist/, build/, node_modules/.

- [x] **D1** (Dokumentacja) – Raport miesza etapy: „Cel bieżącej zmiany” i „Zakończenie” opisują wersje 160/161, a etap 162 jest dopisany niżej.
  - Gdzie: `RAPORT_PROGRAMISTY.md:27-50, 89-133`
  - Ryzyko: Trudno ustalić aktualny stan projektu.
  - Naprawa: Zostawić na górze stan 162, a historię przenieść do CHANGELOG.md.
  - Zrobione w 163: RAPORT_PROGRAMISTY.md opisuje tylko stan 163; historia przeniesiona do CHANGELOG.md.

- [ ] **D2** (Dokumentacja) – Raport sam przyznaje, że BUILD.cmd dla 162 nie był uruchomiony na Windows.
  - Gdzie: `RAPORT_PROGRAMISTY.md:116`
  - Ryzyko: Ścieżka build/upload wersji 162 nie jest zweryfikowana (patrz B2, B3).
  - Naprawa: Uruchomić BUILD.cmd na komputerze docelowym i dopisać wynik do raportu.
  - Niezrobione / częściowo w 163: BUILD.cmd nie był uruchomiony na Windows (brak dostępu do komputera właściciela z tego środowiska). Składnia PowerShell sprawdzona, etap minifikacji przećwiczony na kopii. Do uruchomienia przez właściciela.

- [x] **D3** (Dokumentacja) – README dobrze opisuje uruchomienie, E5 i historię zmian, ale nie mówi, jakie dane wychodzą poza urządzenie (AI, imieniny, mowa, Dropbox), ani jak wygląda format kopii JSON.
  - Gdzie: `README.md`
  - Ryzyko: Użytkownik nie może świadomie ocenić prywatności. Brak specyfikacji utrudnia walidację importu.
  - Naprawa: Dodać sekcję „Prywatność i przepływ danych” oraz krótki opis schematu kopii (pola, typy, wersja).
  - Zrobione w 163: README: sekcje „Prywatność i przepływ danych” i „Format kopii JSON”.

## Poprawki wizualne i Android (3.0 v23.12.26.0913)

- [x] **W1** (Android / układ) – Dolna belka zakładek zachodziła na przyciski nawigacji systemowej Androida (3 przyciski i gesty), a komunikaty potrafiły przysłaniać pasek „Zatwierdź pozycję”.
  - Gdzie: `tools/android/MainActivity.java`, `src/styles.css`, `src/modules/theme.js`
  - Naprawa: Dodano obsługę wcięć systemowych `WindowInsetsCompat` w `MainActivity.java` (pasek stanu, wcięcie ekranu, nawigacja systemowa i klawiatura) oraz spójne zmienne `--safe-top` / `--safe-bottom` w CSS dla dolnej belki, paska „Zatwierdź pozycję”, menu „Więcej” i komunikatów.

- [x] **W2** (Czytelność i kontrast) – Na ekranie pozycji pola miały ciemne tło z ciemnymi/zlewającymi się napisami, „Przychód” łamało się na dwie linie, data była ucinana, a puste dni w kalendarzu rocznym dostawały ciemne tło akcentu.
  - Gdzie: `src/styles.css`
  - Naprawa: Zawężono ogólną regułę przycisków (`:where(button:not(...))`), dodano jasne tła i wysoki kontrast WCAG AA dla kafelków `.parse-inline-tile` / `.parse-tile-toggle` oraz dni `.year-day` (w trybie jasnym i ciemnym), poprawiono układ w wąskich kolumnach tak, aby „Przychód” i data mieściły się w jednej linii bez ucinania.

- [x] **W3** (Estetyka i paleta) – Zbyt cukierkowe kolory i płaskie przyciski bez gradientów ani ozdobników.
  - Gdzie: `src/styles.css`, `src/modules/config.js`
  - Naprawa: Wprowadzono stonowaną, profesjonalną paletę finansową dla motywów aplikacji oraz subtelne gradienty, delikatne rozjaśnienie górnej krawędzi i lekkie cienie na przyciskach i aktywnej zakładce przy zachowaniu czytelnego kontrastu.

## Poprawki ekranu Start i menu (3.0 v23.12.26.0933)

- [x] **W4** – Usunąć napis „+ Nowy wpis” na Starcie. Zrobione (`index.html`, nagłówek tylko dla czytników ekranu).
- [x] **W5** – Ozdobny lewy pasek na wszystkich kafelkach Startu w kolorach znaczenia. Zrobione (`index.html`, `src/styles.css`).
- [x] **W6** – Nagłówek „Portfel PRO” zgodny z motywem. Zrobione (`src/styles.css`).
- [x] **W7** – Większe etykiety menu „Więcej”, zgodne z ustawieniem „Rozmiar czcionki”; przyczyną była reguła 11 px dla `.app-tabs .tab-label`. Zrobione (`src/styles.css`).
