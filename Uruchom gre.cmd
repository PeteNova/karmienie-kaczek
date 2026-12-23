@echo off
title Karmienie kaczek
cd /d "%~dp0"
if not exist node_modules call npm install || goto blad
call npm run build || goto blad
echo.
echo Gra otworzy sie w przegladarce. Pelny ekran: F11.
echo Zamkniecie tego okna wylacza gre.
call npm run preview -- --open || goto blad
exit /b
:blad
echo.
echo Nie udalo sie uruchomic gry. Komunikat bledu jest powyzej.
pause
