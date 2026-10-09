@echo off
title Sallah - keep this window open while using the site
cd /d "%~dp0"

if not exist "server\node_modules" call npm run setup
if not exist "client\node_modules" call npm run setup

echo.
echo   Starting Sallah... the browser will open by itself when the site is ready.
echo   Keep this window OPEN while you use the site. Close it to stop the site.
echo.

if not defined SALLAH_NO_BROWSER start "" /min powershell -NoProfile -ExecutionPolicy Bypass -Command "for($i=0;$i -lt 120;$i++){try{Invoke-WebRequest -UseBasicParsing -TimeoutSec 2 'http://localhost:5173/api/settings' | Out-Null; Start-Process 'http://localhost:5173'; break}catch{Start-Sleep -Seconds 1}}"

node scripts\dev.mjs
pause
