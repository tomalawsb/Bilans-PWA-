# Raport programisty — Bilans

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
- Ten etap nie obejmuje modelu na telefonie, wyszukiwania semantycznego ani automatycznego pomijania zewnętrznego AI.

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
- Wyszukiwanie semantyczne, model mobilny oraz automatyczne zastępowanie zewnętrznego AI pozostają osobnymi możliwymi zadaniami.
- Ustawiony zewnętrzny dostawca AI nadal otrzymuje tekst zgodnie z dotychczasową konfiguracją. Lokalny E5 nie wysyła swoich danych do chmury.