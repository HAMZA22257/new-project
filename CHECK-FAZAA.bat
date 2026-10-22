@echo off
title Fazaa check - tests and build
cd /d "%~dp0"
echo.
echo   Checking Fazaa: running all tests and building the site...
echo   This takes a few minutes. A result page opens in your browser at the end.
echo.
node scripts\check.mjs
echo.
pause
