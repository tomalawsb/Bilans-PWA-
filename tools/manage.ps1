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
if (-not $env:SRODOWISKA_ROOT) { $env:SRODOWISKA_ROOT = 'D:\Users\Admin\Środowiska' }
# Srodowiska is an alias; all writes use the canonical directory.
$rootItem = Get-Item -LiteralPath $env:SRODOWISKA_ROOT
if ($rootItem.Target) { $env:SRODOWISKA_ROOT = [string](@($rootItem.Target)[0]) }
$env:SRODOWISKA_ROOT = [IO.Path]::GetFullPath($env:SRODOWISKA_ROOT).TrimEnd('\')
if ($env:SRODOWISKA_ROOT -match '^[Cc]:') { throw 'Środowiska i cache muszą być poza dyskiem C:.' }
$appRoot = Join-Path $env:SRODOWISKA_ROOT 'Bilans'
$env:TEMP = Join-Path $appRoot 'temp'
$env:TMP = $env:TEMP
$env:PIP_CACHE_DIR = Join-Path $env:SRODOWISKA_ROOT 'pip-cache'
$env:npm_config_cache = Join-Path $env:SRODOWISKA_ROOT 'npm-cache'
$env:GRADLE_USER_HOME = Join-Path $env:SRODOWISKA_ROOT 'Gradle-cache'
$mavenCache = Join-Path $env:SRODOWISKA_ROOT 'Maven-cache'
$env:MAVEN_OPTS = '-Dmaven.repo.local="' + $mavenCache + '"'
$env:PYTHONDONTWRITEBYTECODE = '1'
$env:PYTHONPYCACHEPREFIX = Join-Path $appRoot 'cache\pycache'
$env:HF_HOME = Join-Path $appRoot 'cache\huggingface'
$env:HF_HUB_OFFLINE = '1'
$env:TOKENIZERS_PARALLELISM = 'false'
foreach ($directory in @($env:TEMP, $env:PIP_CACHE_DIR, $env:npm_config_cache, (Join-Path $appRoot 'logs'), (Join-Path $appRoot 'cache'), (Join-Path $appRoot 'build'))) {
    New-Item -ItemType Directory -Force -Path $directory | Out-Null
}

function Find-Python {
    $candidates = @()
    foreach ($directory in (Get-ChildItem -LiteralPath $env:SRODOWISKA_ROOT -Directory -Filter 'Python*')) {
        $candidates += Join-Path $directory.FullName 'python.exe'
        foreach ($child in (Get-ChildItem -LiteralPath $directory.FullName -Directory)) {
            $candidates += Join-Path $child.FullName 'python.exe'
        }
    }
    foreach ($candidate in ($candidates | Select-Object -Unique)) {
        if (Test-Path -LiteralPath $candidate) {
            & $candidate -B -c 'import sys,venv; sys.exit(0 if (3,12)<=sys.version_info[:2]<(3,15) else 1)' 2>$null
            if ($LASTEXITCODE -eq 0) { return $candidate }
        }
    }
    # Full official installer supports venv; do not install embeddable Python.
    $target = Join-Path $env:SRODOWISKA_ROOT 'Python312-3.12.10'
    $installer = Join-Path $env:TEMP 'python-3.12.10-amd64.exe'
    Invoke-WebRequest -UseBasicParsing 'https://www.python.org/ftp/python/3.12.10/python-3.12.10-amd64.exe' -OutFile $installer
    $signature = Get-AuthenticodeSignature -LiteralPath $installer
    if ($signature.Status -ne 'Valid' -or $signature.SignerCertificate.Subject -notmatch 'Python Software Foundation') { throw 'Nieprawidłowy podpis instalatora Python.' }
    $process = Start-Process -FilePath $installer -ArgumentList @('/quiet','InstallAllUsers=0','Include_launcher=0','Include_test=0','PrependPath=0', ('TargetDir="' + $target + '"')) -Wait -PassThru -WindowStyle Hidden
    if ($process.ExitCode -notin @(0,3010)) { throw "Instalacja Python: kod $($process.ExitCode)." }
    return Join-Path $target 'python.exe'
}

function Find-Node {
    foreach ($directory in (Get-ChildItem -LiteralPath $env:SRODOWISKA_ROOT -Directory -Filter 'Node*')) {
        $candidates = @((Join-Path $directory.FullName 'node.exe'))
        foreach ($child in (Get-ChildItem -LiteralPath $directory.FullName -Directory)) { $candidates += Join-Path $child.FullName 'node.exe' }
        foreach ($candidate in $candidates) {
            if (Test-Path -LiteralPath $candidate) {
                & $candidate -e 'process.exit(Number(process.versions.node.split(''.'')[0]) >= 18 ? 0 : 1)' 2>$null
                if ($LASTEXITCODE -eq 0) { return $candidate }
            }
        }
    }
    $release = (Invoke-RestMethod 'https://nodejs.org/dist/index.json' | Where-Object { $_.lts -and $_.files -contains 'win-x64-zip' } | Select-Object -First 1).version
    if ($release -notmatch '^v\d+\.\d+\.\d+$') { throw 'Niepoprawna wersja Node LTS.' }
    $name = "node-$release-win-x64.zip"
    $archive = Join-Path $env:TEMP $name
    Invoke-WebRequest -UseBasicParsing "https://nodejs.org/dist/$release/$name" -OutFile $archive
    $checksums = (Invoke-WebRequest -UseBasicParsing "https://nodejs.org/dist/$release/SHASUMS256.txt").Content
    $expected = (($checksums -split "`n" | Where-Object { $_.Trim().EndsWith(" $name") }) -split '\s+')[0]
    if (-not $expected -or (Get-FileHash -LiteralPath $archive -Algorithm SHA256).Hash -ne $expected) { throw 'Niepoprawna suma Node.' }
    $target = Join-Path $env:SRODOWISKA_ROOT "Node-$release"
    Expand-Archive -LiteralPath $archive -DestinationPath $target -Force
    return Join-Path $target "node-$release-win-x64\node.exe"
}

try {
    $basePython = Find-Python
    $venv = Join-Path $appRoot 'venv'
    $python = Join-Path $venv 'Scripts\python.exe'
    if (-not (Test-Path -LiteralPath $python)) {
        & $basePython -B -m venv $venv
        if ($LASTEXITCODE -ne 0) { throw 'Nie udało się utworzyć środowiska Bilansu.' }
    }
    $requirements = Join-Path $projectRoot 'runtime\requirements.txt'
    & $python -B -c 'import importlib.metadata as m,importlib.util as u,sys; sys.exit(1) if not all(u.find_spec(n) for n in (''numpy'',''onnxruntime'',''tokenizers'')) else None; req=[line.strip().split(''=='') for line in open(sys.argv[1]) if line.strip()]; sys.exit(0 if all(m.version(n)==v for n,v in req) else 1)' $requirements 2> (Join-Path $appRoot 'logs\dependencies-check.log')
    if ($LASTEXITCODE -ne 0) {
        Write-Host 'Przygotowuję zależności E5 w Środowiska\Bilans\venv…'
        & $python -B -m pip install --disable-pip-version-check --index-url https://pypi.org/simple --only-binary=:all: -r $requirements *> (Join-Path $appRoot 'logs\dependencies-install.log')
        if ($LASTEXITCODE -ne 0) {
            Write-Warning "E5 niedostępne — szczegóły w $appRoot\logs\dependencies-install.log. Parser działa bez E5."
            if ($Mode -eq 'Setup') { exit 1 }
        }
    }
    if ($Mode -eq 'Setup') { Write-Host "Środowisko gotowe: $python"; exit 0 }
    if ($Mode -eq 'Run') {
        $serverArgs = @('-B', (Join-Path $projectRoot 'runtime\server.py'), '--project', $projectRoot, '--port', "$Port", '--log', (Join-Path $appRoot 'logs\server.log'))
        if (-not $NoBrowser) { $serverArgs += '--open' }
        & $python @serverArgs
        exit $LASTEXITCODE
    }
    $node = Find-Node
    $testLog = Join-Path $appRoot 'logs\testy.log'
    [IO.File]::WriteAllText($testLog, '', $utf8)
    foreach ($file in @('src\app.js', 'src\e5.js', 'src\e5-core.js', 'service-worker.js')) {
        & $node --check (Join-Path $projectRoot $file) *>> $testLog
        if ($LASTEXITCODE -ne 0) { Get-Content $testLog; throw "Błąd składni: $file" }
    }
    # Web Worker E5 jest modułem ES: kontrola składni na kopii .mjs w Środowiska\Bilans\temp (projekt bez zmian).
    $workerCheck = Join-Path $env:TEMP 'e5-worker-check.mjs'
    Copy-Item -LiteralPath (Join-Path $projectRoot 'src\e5-worker.js') -Destination $workerCheck -Force
    & $node --check $workerCheck *>> $testLog
    $workerCode = $LASTEXITCODE
    Remove-Item -LiteralPath $workerCheck -Force -ErrorAction SilentlyContinue
    if ($workerCode -ne 0) { Get-Content $testLog; throw 'Błąd składni: src\e5-worker.js' }
    foreach ($file in (Get-ChildItem -LiteralPath (Join-Path $projectRoot 'tests') -Filter '*.test.mjs')) {
        & $node $file.FullName *>> $testLog
        if ($LASTEXITCODE -ne 0) { Get-Content $testLog; throw "Błąd testów: $($file.Name)" }
    }
    $ErrorActionPreference = 'Continue'
    & $python -B (Join-Path $projectRoot 'tools\run_tests.py') *>> $testLog
    $pythonTestCode = $LASTEXITCODE
    $ErrorActionPreference = 'Stop'
    if ($pythonTestCode -ne 0) { Get-Content $testLog; throw 'Błąd testów Python.' }
    if ($Mode -eq 'Test') { Write-Host "Testy OK: $testLog"; exit 0 }
    $version = (Get-Content -LiteralPath (Join-Path $projectRoot 'version.json') -Raw -Encoding UTF8 | ConvertFrom-Json).version
    if ($version -notmatch '^\d+ v\d{2}\.\d{2}\.\d{2}\.\d{4}$') { throw 'Niepoprawny format wersji.' }
    $outputName = "Bilans $version"
    $staging = Join-Path $appRoot "build\$outputName"
    $output = Join-Path $projectRoot $outputName
    # Never recursively remove an existing result. A repeated build needs a new version.
    if ((Test-Path -LiteralPath $output) -or (Test-Path -LiteralPath $staging)) { throw "Wynik już istnieje. Nadaj nową wersję przed kolejnym BUILD: $output" }
    New-Item -ItemType Directory -Path $staging | Out-Null
    foreach ($name in @('index.html','service-worker.js','manifest.webmanifest','manifest-voice.webmanifest','version.json','URUCHOM.cmd','BUILD.cmd','README.md','.nojekyll','src','icons','voice','runtime','tools','tests')) {
        Copy-Item -LiteralPath (Join-Path $projectRoot $name) -Destination $staging -Recurse
    }
    Copy-Item -LiteralPath $staging -Destination $output -Recurse
    Write-Host "GOTOWE: $output"
    Write-Host "Testy: $testLog"
    exit 0
} catch {
    Write-Host "BŁĄD: $($_.Exception.Message)" -ForegroundColor Red
    exit 1
}
