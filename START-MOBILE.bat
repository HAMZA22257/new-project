@echo off
title Fazaa (mobile test) - keep this window open
cd /d "%~dp0"

if not exist "server\node_modules" call npm run setup
if not exist "client\node_modules" call npm run setup

echo.
echo   Starting Fazaa for your PHONE...
echo   The phone link appears below when the site is ready (phone must be on the same Wi-Fi or hotspot).
echo   If Windows asks about the firewall, choose "Allow" for private networks.
echo   Keep this window OPEN while you use the site. Close it to stop the site.
echo.

set FAZAA_LAN=1
node scripts\dev.mjs
pause
