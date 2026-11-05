@echo off
title Fazaa - keep this window open while using the site
cd /d "%~dp0"

if not exist "server\node_modules" call npm run setup
if not exist "client\node_modules" call npm run setup

echo.
echo   Starting Fazaa... the browser will open by itself when the site is ready.
echo   Keep this window OPEN while you use the site. Close it to stop the site.
echo.


node scripts\dev.mjs
pause
