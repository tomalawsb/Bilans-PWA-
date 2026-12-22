# Portfel PRO (Bilans) – uruchamianie, testy i budowanie.
# Wszystkie narzędzia, cache, logi i pliki tymczasowe trafiają do Środowiska (poza dyskiem C:).
param(
    [ValidateSet('Run', 'Build', 'Setup', 'Test')][string]$Mode = 'Run',
    [ValidateRange(1,65535)][int]$Port = 8000,
    [switch]$NoBrowser
)
$ErrorActionPreference = 'Stop'
$projectRoot = Split-Path $PSScriptRoot -Parent
$utf8 = New-Object System.Text.UTF8Encoding($false)
[Console]::OutputEncoding = $utf8
$env:PYTHONIOENCODING = 'utf-8'

# Przypięte wersje narzędzi (B6). Node: suma SHA-256 z https://nodejs.org/dist/v22.24.0/SHASUMS256.txt
$PythonVersion = '3.12.10'
$NodeVersion = 'v22.24.0'
$NodeZipSha256 = '4263b6f719b291ceec663d4416100e745429f3981e76eb97d362409e635e3366'
$NodeTools = @('eslint@10.17.0', '@eslint/js@10.0.1', 'fake-indexeddb@6.2.9', 'esbuild@0.28.2')
$TotalStages = if ($Mode -eq 'Build') { 7 } elseif ($Mode -eq 'Test') { 6 } else { 3 }
$script:Stage = 0

function Stage([string]$Text) {
    $script:Stage += 1
    Write-Host ''
    Write-Host ("[{0}/{1}] {2}" -f $script:Stage, $TotalStages, $Text) -ForegroundColor Cyan
}
function Ok([string]$Text) { Write-Host ("      OK: " + $Text) -ForegroundColor Green }
function Fail([string]$Text) { throw ("Etap {0}/{1}: {2}" -f $script:Stage, $TotalStages, $Text) }

Stage 'Środowisko i foldery cache'
if (-not $env:SRODOWISKA_ROOT) { $env:SRODOWISKA_ROOT = 'D:\Users\Admin\Środowiska' }
if (-not (Test-Path -LiteralPath $env:SRODOWISKA_ROOT)) { New-Item -ItemType Directory -Force -Path $env:SRODOWISKA_ROOT | Out-Null }
$rootItem = Get-Item -LiteralPath $env:SRODOWISKA_ROOT
if ($rootItem.Target) { $env:SRODOWISKA_ROOT = [string](@($rootItem.Target)[0]) }
$env:SRODOWISKA_ROOT = [IO.Path]::GetFullPath($env:SRODOWISKA_ROOT).TrimEnd('\')
if ($env:SRODOWISKA_ROOT -match '^[Cc]:') { Fail 'Środowiska i cache muszą być poza dyskiem C:. Ustaw SRODOWISKA_ROOT.' }
$appRoot = Join-Path $env:SRODOWISKA_ROOT 'Bilans'
$logs = Join-Path $appRoot 'logs'
$env:TEMP = Join-Path $appRoot 'temp'
$env:TMP = $env:TEMP
# Zmienne cache zgodne z zasadami (B5).
$env:PIP_CACHE_DIR = Join-Path $env:SRODOWISKA_ROOT 'pip-cache'
$env:npm_config_cache = Join-Path $env:SRODOWISKA_ROOT 'npm-cache'
$env:GRADLE_USER_HOME = Join-Path $env:SRODOWISKA_ROOT 'Gradle'
$mavenRepository = Join-Path $env:SRODOWISKA_ROOT 'Maven\repository'
$env:MAVEN_OPTS = '-Dmaven.repo.local="' + $mavenRepository + '"'
$env:PYTHONDONTWRITEBYTECODE = '1'
$env:PYTHONPYCACHEPREFIX = Join-Path $appRoot 'cache\pycache'
$env:HF_HOME = Join-Path $appRoot 'cache\huggingface'
$env:HF_HUB_OFFLINE = '1'
$env:TOKENIZERS_PARALLELISM = 'false'
$nodeToolsDir = Join-Path $appRoot 'cache\node-tools'
foreach ($directory in @($env:TEMP, $env:PIP_CACHE_DIR, $env:npm_config_cache, $env:GRADLE_USER_HOME, $mavenRepository, $logs, (Join-Path $appRoot 'cache'), (Join-Path $appRoot 'build'), $nodeToolsDir)) {
    New-Item -ItemType Directory -Force -Path $directory | Out-Null
}
Ok $env:SRODOWISKA_ROOT

function Find-Python {
    $target = Join-Path $env:SRODOWISKA_ROOT 'Python312'
    $exe = Join-Path $target 'python.exe'
    if (Test-Path -LiteralPath $exe) {
        & $exe -B -c 'import sys,venv; sys.exit(0 if sys.version_info[:2]==(3,12) else 1)' 2>$null
        if ($LASTEXITCODE -eq 0) { return $exe }
    }
    # Pełny instalator (obsługuje venv), podpis cyfrowy sprawdzany przed uruchomieniem.
    $installer = Join-Path $env:TEMP "python-$PythonVersion-amd64.exe"
    Invoke-WebRequest -UseBasicParsing "https://www.python.org/ftp/python/$PythonVersion/python-$PythonVersion-amd64.exe" -OutFile $installer
    $signature = Get-AuthenticodeSignature -LiteralPath $installer
    if ($signature.Status -ne 'Valid' -or $signature.SignerCertificate.Subject -notmatch 'Python Software Foundation') { Fail 'Nieprawidłowy podpis instalatora Python.' }
    $process = Start-Process -FilePath $installer -ArgumentList @('/quiet','InstallAllUsers=0','Include_launcher=0','Include_test=0','PrependPath=0','Shortcuts=0', ('TargetDir="' + $target + '"')) -Wait -PassThru -WindowStyle Hidden
    Remove-Item -LiteralPath $installer -Force -ErrorAction SilentlyContinue
    if ($process.ExitCode -notin @(0,3010)) { Fail "Instalacja Python zakończona kodem $($process.ExitCode)." }
    return $exe
}

function Find-Node {
    $target = Join-Path $env:SRODOWISKA_ROOT 'NodeJS22'
    $exe = Join-Path $target 'node.exe'
    if (Test-Path -LiteralPath $exe) {
        $found = (& $exe --version) 2>$null
        if ($found -eq $NodeVersion) { return $exe }
    }
    $name = "node-$NodeVersion-win-x64"
    $archive = Join-Path $env:TEMP "$name.zip"
    Invoke-WebRequest -UseBasicParsing "https://nodejs.org/dist/$NodeVersion/$name.zip" -OutFile $archive
    if ((Get-FileHash -LiteralPath $archive -Algorithm SHA256).Hash.ToLowerInvariant() -ne $NodeZipSha256) {
        Remove-Item -LiteralPath $archive -Force -ErrorAction SilentlyContinue
        Fail 'Suma SHA-256 archiwum Node.js nie zgadza się z przypiętą wartością.'
    }
    $unpack = Join-Path $env:TEMP 'node-unpack'
    if (Test-Path -LiteralPath $unpack) { Remove-Item -LiteralPath $unpack -Recurse -Force }
    Expand-Archive -LiteralPath $archive -DestinationPath $unpack -Force
    if (Test-Path -LiteralPath $target) { Remove-Item -LiteralPath $target -Recurse -Force }
    Move-Item -LiteralPath (Join-Path $unpack $name) -Destination $target
    Remove-Item -LiteralPath $unpack -Recurse -Force -ErrorAction SilentlyContinue
    Remove-Item -LiteralPath $archive -Force -ErrorAction SilentlyContinue
    return $exe
}

function Invoke-Logged([string]$Label, [string]$Exe, [string[]]$Arguments, [string]$Log) {
    # Wynik widoczny na ekranie i zapisany w logu (B4).
    $ErrorActionPreference = 'Continue'
    & $Exe @Arguments 2>&1 | ForEach-Object { "$_" } | Tee-Object -FilePath $Log -Append
    $code = $LASTEXITCODE
    $ErrorActionPreference = 'Stop'
    if ($code -ne 0) { Fail "$Label – kod $code. Szczegóły powyżej i w $Log" }
    Ok $Label
}

$staging = $null
try {
    Stage 'Python 3.12 (Środowiska\Python312) i środowisko venv'
    $basePython = Find-Python
    $venv = Join-Path $appRoot 'venv'
    $python = Join-Path $venv 'Scripts\python.exe'
    if (-not (Test-Path -LiteralPath $python)) {
        & $basePython -B -m venv $venv
        if ($LASTEXITCODE -ne 0) { Fail 'Nie udało się utworzyć środowiska venv.' }
    }
    Ok $python

    Stage 'Zależności lokalnej usługi modelu znaczeniowego (EmbeddingGemma 2)'
    $requirements = Join-Path $projectRoot 'runtime\requirements.txt'
    & $python -B -c 'import importlib.metadata as m,importlib.util as u,sys; sys.exit(1) if not all(u.find_spec(n) for n in (''numpy'',''onnxruntime'',''tokenizers'')) else None; req=[line.strip().split(''=='') for line in open(sys.argv[1]) if line.strip()]; sys.exit(0 if all(m.version(n)==v for n,v in req) else 1)' $requirements 2> (Join-Path $logs 'dependencies-check.log')
    if ($LASTEXITCODE -ne 0) {
        Write-Host '      Instaluję zależności modelu w Środowiska\Bilans\venv…'
        & $python -B -m pip install --disable-pip-version-check --index-url https://pypi.org/simple --only-binary=:all: -r $requirements *> (Join-Path $logs 'dependencies-install.log')
        if ($LASTEXITCODE -ne 0) {
            $message = "Instalacja zależności modelu nie powiodła się – szczegóły: $logs\dependencies-install.log"
            # BUILD i testy przerywamy (B4); zwykłe uruchomienie działa dalej z samym parserem.
            if ($Mode -ne 'Run') { Fail $message }
            Write-Warning "$message. Program działa bez modelu (parser i dopasowanie tekstowe)."
        } else { Ok 'zależności zainstalowane' }
    } else { Ok 'zależności aktualne' }
    # Model EmbeddingGemma 2 (FP32, 1,12 GB) pobieramy tylko za zgodą, z kontrolą SHA-256 (runtime\embed_service.py).
    $embedService = Join-Path $projectRoot 'runtime\embed_service.py'
    $embedSkip = Join-Path $appRoot 'model-pominiety.txt'
    & $python -B $embedService --check *> $null
    if ($LASTEXITCODE -eq 0) { Ok 'model EmbeddingGemma 2 jest kompletny' }
    elseif ($Mode -ne 'Run' -or -not (Test-Path -LiteralPath $embedSkip)) {
        Write-Host '      Brak modelu EmbeddingGemma 2 (Środowiska\Modele\embeddinggemma-2-onnx-daa72c51, ok. 1,12 GB).'
        $answer = if ([Environment]::UserInteractive -and $Mode -in 'Run', 'Setup') { Read-Host '      Pobrać go teraz? Bez modelu działa parser i dopasowanie tekstowe. [t/N]' } else { 'n' }
        if ($answer -match '^[tTyY]') {
            & $python -B $embedService --download 2>&1 | Tee-Object -FilePath (Join-Path $logs 'model-download.log')
            if ($LASTEXITCODE -eq 0) { Ok 'model pobrany i sprawdzony (SHA-256)' } else { Write-Warning "Pobieranie modelu nie powiodło się – szczegóły: $logs\model-download.log. Program działa bez modelu; spróbuj ponownie przy następnym uruchomieniu." }
        } elseif ($Mode -eq 'Run') {
            [IO.File]::WriteAllText($embedSkip, 'Usuń ten plik, aby URUCHOM.cmd ponownie zaproponował pobranie modelu.', $utf8)
            Write-Host '      Pominięto. Aby wrócić do pytania, usuń plik Środowiska\Bilans\model-pominiety.txt albo uruchom: tools\manage.ps1 -Mode Setup'
        }
    }
    if ($Mode -eq 'Setup') { Write-Host "Środowisko gotowe: $python"; exit 0 }

    if ($Mode -eq 'Run') {
        Stage "Uruchamiam program na http://127.0.0.1:$Port (Ctrl+C kończy)"
        $serverArgs = @('-B', (Join-Path $projectRoot 'runtime\server.py'), '--project', $projectRoot, '--port', "$Port", '--log', (Join-Path $logs 'server.log'))
        if (-not $NoBrowser) { $serverArgs += '--open' }
        & $python @serverArgs
        exit $LASTEXITCODE
    }

    Stage 'Node.js 22 (Środowiska\NodeJS22) i narzędzia testowe'
    $node = Find-Node
    $npm = Join-Path (Split-Path $node -Parent) 'npm.cmd'
    $marker = Join-Path $nodeToolsDir 'wersje.txt'
    $wanted = ($NodeTools -join ' ')
    if (-not (Test-Path -LiteralPath $marker) -or (Get-Content -LiteralPath $marker -Raw -Encoding UTF8).Trim() -ne $wanted) {
        Invoke-Logged 'instalacja narzędzi npm' $npm (@('install', '--prefix', $nodeToolsDir, '--no-audit', '--no-fund', '--save-exact') + $NodeTools) (Join-Path $logs 'npm.log')
        [IO.File]::WriteAllText($marker, $wanted, $utf8)
    }
    $env:BILANS_NODE_MODULES = Join-Path $nodeToolsDir 'node_modules'
    Ok $node

    Stage 'Kontrole: wersja, ESLint, testy'
    $testLog = Join-Path $logs 'testy.log'
    [IO.File]::WriteAllText($testLog, '', $utf8)
    Push-Location $projectRoot
    try {
        Invoke-Logged 'spójność wersji' $node @((Join-Path $projectRoot 'tools\bump_version.mjs'), '--check') $testLog
        Invoke-Logged 'ESLint' $node @((Join-Path $env:BILANS_NODE_MODULES 'eslint\bin\eslint.js'), '--config', 'eslint.config.mjs', '.') $testLog
        Invoke-Logged 'testy JavaScript (node --test)' $node @('--test', '--test-reporter=spec') $testLog
        Invoke-Logged 'testy Python (usługa modelu)' $python @('-B', (Join-Path $projectRoot 'tools\run_tests.py')) $testLog
    } finally { Pop-Location }
    if ($Mode -eq 'Test') { Write-Host "Testy OK. Log: $testLog"; exit 0 }

    Stage 'Budowanie paczki programu'
    $release = Get-Content -LiteralPath (Join-Path $projectRoot 'version.json') -Raw -Encoding UTF8 | ConvertFrom-Json
    if ($release.version -notmatch '^(\d+(?:\.\d+)?) v\d{2}\.\d{2}\.\d{2}\.\d{4}$') { Fail 'Niepoprawny format wersji w version.json.' }
    $outputName = 'Bilans-' + $Matches[1]
    $staging = Join-Path $appRoot "build\$outputName"
    # B3: pozostałość po przerwanym BUILD jest usuwana (tylko nasz katalog roboczy).
    if (Test-Path -LiteralPath $staging) { Remove-Item -LiteralPath $staging -Recurse -Force }
    New-Item -ItemType Directory -Path $staging | Out-Null
    # B7: tylko pliki programu i to, czego potrzebuje URUCHOM.cmd (runtime, tools\manage.ps1).
    # Bez testów, BUILD.cmd, upload_to_github.ps1, README i raportu programisty.
    foreach ($name in @('index.html','service-worker.js','manifest.webmanifest','manifest-voice.webmanifest','version.json','.nojekyll','src','icons','voice','runtime','URUCHOM.cmd')) {
        $source = Join-Path $projectRoot $name
        if (Test-Path -LiteralPath $source) { Copy-Item -LiteralPath $source -Destination $staging -Recurse }
    }
    New-Item -ItemType Directory -Path (Join-Path $staging 'tools') | Out-Null
    Copy-Item -LiteralPath (Join-Path $projectRoot 'tools\manage.ps1') -Destination (Join-Path $staging 'tools')
    Get-ChildItem -LiteralPath $staging -Recurse -Directory -Filter '__pycache__' | Remove-Item -Recurse -Force
    # W4: minifikacja JS i CSS (esbuild, bez łączenia plików – adresy ?v= bez zmian).
    # Na Windows npm instaluje natywny plik esbuild.exe w pakiecie @esbuild/win32-x64.
    $esbuild = Join-Path $env:BILANS_NODE_MODULES '@esbuild\win32-x64\esbuild.exe'
    if (!(Test-Path $esbuild)) { Fail "Brak $esbuild – usuń cache\node-tools i uruchom BUILD ponownie." }
    $files = Get-ChildItem -LiteralPath (Join-Path $staging 'src') -Recurse -File | Where-Object { $_.Extension -in '.js', '.css' -and $_.FullName -notmatch '\\vendor\\' }
    foreach ($file in $files) {
        $ErrorActionPreference = 'Continue'
        & $esbuild $file.FullName '--minify' '--log-level=error' ('--outfile=' + $file.FullName) '--allow-overwrite' 2>&1 | Tee-Object -FilePath (Join-Path $logs 'esbuild.log') -Append
        $code = $LASTEXITCODE
        $ErrorActionPreference = 'Stop'
        if ($code -ne 0) { Fail "Minifikacja nie powiodła się: $($file.Name)" }
    }
    Ok "zminifikowano $($files.Count) plików"

    Stage "Kopiowanie wyniku do dist\$outputName"
    $distRoot = Join-Path $projectRoot 'dist'
    $output = Join-Path $distRoot $outputName
    New-Item -ItemType Directory -Force -Path $distRoot | Out-Null
    if (Test-Path -LiteralPath $output) {
        if (-not (Test-Path -LiteralPath (Join-Path $output '.bilans-build'))) { Fail "Folder $output istnieje i nie pochodzi z BUILD – usuń go ręcznie." }
        Remove-Item -LiteralPath $output -Recurse -Force
    }
    [IO.File]::WriteAllText((Join-Path $staging '.bilans-build'), $release.version, $utf8)
    Move-Item -LiteralPath $staging -Destination $output
    $staging = $null
    Write-Host ''
    Write-Host "GOTOWE: $output (wersja $($release.version))" -ForegroundColor Green
    Write-Host "Log testów: $testLog"
    exit 0
} catch {
    Write-Host ''
    Write-Host "BŁĄD: $($_.Exception.Message)" -ForegroundColor Red
    if ($staging -and (Test-Path -LiteralPath $staging)) {
        Remove-Item -LiteralPath $staging -Recurse -Force -ErrorAction SilentlyContinue
        Write-Host 'Usunięto niedokończony katalog roboczy BUILD.'
    }
    exit 1
}
