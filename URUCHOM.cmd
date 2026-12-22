@echo off
chcp 65001 >nul
setlocal EnableExtensions
set "PROJECT_DIR=%~dp0"
rem Uruchamia program lokalnie (serwer + model znaczeniowy EmbeddingGemma 2). Niczego nie buduje.
powershell.exe -NoProfile -ExecutionPolicy Bypass -File "%PROJECT_DIR%tools\manage.ps1" -Mode Run %*
set "RESULT=%errorlevel%"
if not "%RESULT%"=="0" echo BLAD: sprawdz komunikat powyzej i logi w Srodowiska\Bilans\logs.
endlocal & exit /b %RESULT%
