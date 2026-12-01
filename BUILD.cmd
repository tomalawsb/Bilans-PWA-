@echo off
chcp 65001 >nul
setlocal EnableExtensions
set "PROJECT_DIR=%~dp0"
powershell.exe -NoProfile -ExecutionPolicy Bypass -File "%PROJECT_DIR%tools\manage.ps1" -Mode Build %*
set "RESULT=%errorlevel%"
if not "%RESULT%"=="0" echo BLAD: sprawdz komunikat powyzej i logi w Srodowiskach.
endlocal & exit /b %RESULT%