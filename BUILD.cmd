@echo off
chcp 65001 >nul
setlocal EnableExtensions
set "PROJECT_DIR=%~dp0"
echo Portfel PRO - BUILD (testy + paczka w dist\Bilans-^<wersja^>)
powershell.exe -NoProfile -ExecutionPolicy Bypass -File "%PROJECT_DIR%tools\manage.ps1" -Mode Build %*
set "RESULT=%errorlevel%"
if not "%RESULT%"=="0" echo BLAD: BUILD przerwany - przyczyna jest wypisana powyzej (etap [n/7]).
endlocal & exit /b %RESULT%
