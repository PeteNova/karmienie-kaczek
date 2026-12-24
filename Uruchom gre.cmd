@echo off
title Karmienie kaczek
cd /d "%~dp0"
if not exist node_modules call npm install || goto blad
call npm run build || goto blad
rem Gra moze juz dzialac z innego okna: wtedy wystarczy otworzyc przegladarke.
curl -s -m 3 http://localhost:4173/ 2>nul | findstr /c:"Karmienie kaczek" >nul && goto juz
echo.
echo Gra otworzy sie w przegladarce. Pelny ekran wlacza sie po kliknieciu, Esc z niego wychodzi (po F11 wychodzi tylko F11).
echo Zamkniecie tego okna wylacza gre.
call npm run preview -- --open || goto blad
exit /b
:juz
echo.
echo Gra juz dziala w innym oknie. Otwieram przegladarke.
if not defined BEZ_PRZEGLADARKI start "" http://localhost:4173/
timeout /t 4 >nul
exit /b
:blad
echo.
echo Nie udalo sie uruchomic gry. Komunikat bledu jest powyzej.
pause
