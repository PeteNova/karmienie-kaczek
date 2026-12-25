@echo off
title Karmienie kaczek
cd /d "%~dp0"
if not exist node_modules call npm install || goto blad
node scripts\play.mjs %* || goto blad
exit /b
:blad
echo.
echo Nie udalo sie uruchomic gry. Komunikat bledu jest powyzej.
pause
