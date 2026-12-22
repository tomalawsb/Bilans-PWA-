# upload_to_github.ps1 – Portfel PRO / Bilans-PWA-
# Pobiera aktualne repozytorium do katalogu tymczasowego w Środowiskach, kopiuje pliki programu i wysyła zmiany.
# Uruchamiaj ręcznie, tylko gdy chcesz opublikować nową wersję.
$ErrorActionPreference = 'Stop'

$RepoUrl = 'https://github.com/tomalawsb/Bilans-PWA-.git'
$PagesUrl = 'https://tomalawsb.github.io/Bilans-PWA-/'
# Autor commita ustawiany tylko dla tego repozytorium (B1: bez git config --global).
$GitUserName = 'Tomasz Wolak'
$GitUserEmail = 'wolak82@gmail.com'

function Stop-WithMessage($Message) {
    Write-Host ''
    Write-Host "BŁĄD: $Message" -ForegroundColor Red
    Write-Host ''
    Set-Location $ProjectPath -ErrorAction SilentlyContinue
    exit 1
}
function Info($Message) { Write-Host $Message -ForegroundColor Cyan }
function Ok($Message) { Write-Host $Message -ForegroundColor Green }
function Warn($Message) { Write-Host $Message -ForegroundColor Yellow }

Write-Host '========================================'
Write-Host ' Wysyłanie projektu na GitHub'
Write-Host '========================================'

$ProjectPath = if ($PSScriptRoot) { $PSScriptRoot } else { (Get-Location).Path }
$EnvRoot = if ($env:SRODOWISKA_ROOT) { $env:SRODOWISKA_ROOT } else { 'D:\Users\Admin\Środowiska' }
if ($EnvRoot -match '^[Cc]:') { Stop-WithMessage 'Katalog roboczy musi być poza dyskiem C:.' }
$TempRoot = Join-Path $EnvRoot 'Bilans\temp\git_upload'
$RepoWorkPath = Join-Path $TempRoot 'repo'

# B8: wersja i parametr ?v= z version.json – bez ręcznych zmian w skrypcie.
$VersionFile = Join-Path $ProjectPath 'version.json'
if (!(Test-Path $VersionFile)) { Stop-WithMessage 'Brak version.json w folderze programu.' }
$Release = Get-Content -LiteralPath $VersionFile -Raw -Encoding UTF8 | ConvertFrom-Json
$CommitMessage = "Portfel PRO $($Release.version)"
$PageAddress = "$PagesUrl" + "?v=$($Release.cache)"

Info "Folder projektu: $ProjectPath"
Info "Repozytorium: $RepoUrl"
Info "Wersja: $($Release.version)"

try { git --version | Out-Null } catch { Stop-WithMessage 'Git nie jest zainstalowany albo nie jest dostępny w PATH.' }
foreach ($required in @('index.html', 'src\app.js', 'src\config.js', 'service-worker.js')) {
    if (!(Test-Path (Join-Path $ProjectPath $required))) { Stop-WithMessage "Brak $required w folderze programu. Nie wysyłam niepełnej paczki." }
}

Info 'Czyszczę katalog tymczasowy...'
if (Test-Path $TempRoot) { Remove-Item $TempRoot -Recurse -Force }
New-Item -ItemType Directory -Path $TempRoot | Out-Null

Info 'Pobieram aktualne repozytorium z GitHuba...'
git clone $RepoUrl $RepoWorkPath
if ($LASTEXITCODE -ne 0) { Stop-WithMessage 'Nie udało się pobrać repozytorium.' }

Info 'Kopiuję pliki programu do repozytorium...'
$RoboArgs = @(
    $ProjectPath,
    $RepoWorkPath,
    '/MIR',
    '/XD', '.git', '.github', 'node_modules', '__pycache__', 'dist', 'build', 'logs', 'temp', 'cache',
    '/XF', '*.pyc', '.DS_Store', '*.zip', '*.onnx', '*.wasm', '.env'
)
robocopy @RoboArgs | Out-Null
$RoboCode = $LASTEXITCODE
if ($RoboCode -gt 7) { Stop-WithMessage "Robocopy nie skopiował poprawnie plików. Kod: $RoboCode" }

Set-Location $RepoWorkPath
git config core.autocrlf false
git config user.name "$GitUserName"
git config user.email "$GitUserEmail"
git branch -M main

Info 'Dodaję pliki...'
git add -A
$Status = git status --porcelain
if ([string]::IsNullOrWhiteSpace($Status)) {
    Warn 'Brak zmian do wysłania. Repozytorium jest już aktualne.'
    Set-Location $ProjectPath
    exit 0
}

Info 'Zmiany wykryte przez Git:'
git status --short

Info "Tworzę commit: $CommitMessage"
git commit -m "$CommitMessage"
if ($LASTEXITCODE -ne 0) { Stop-WithMessage 'Nie udało się utworzyć commita.' }

Info 'Wysyłam na GitHub...'
git push origin main
if ($LASTEXITCODE -ne 0) { Stop-WithMessage 'Nie udało się wysłać projektu na GitHub. Sprawdź logowanie GitHub/Git Credential Manager.' }

Set-Location $ProjectPath
Write-Host '========================================'
Ok 'Gotowe. Projekt został wysłany na GitHub.'
Write-Host "Adres strony: $PageAddress"
Write-Host '========================================'
