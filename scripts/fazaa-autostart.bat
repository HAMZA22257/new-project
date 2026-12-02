@echo off
rem Fazaa starts with Windows and restarts itself if it stops (the test link changes each time; see share-link.txt)
title Fazaa share (auto) - keep this window open
rem Drive D can show up late after boot
:waitdrive
if not exist "D:\hamza\new project\scripts\share.mjs" (
  timeout /t 15 /nobreak >nul
  goto waitdrive
)
cd /d "D:\hamza\new project"
:loop
echo.
echo   [%date% %time%] Starting Fazaa with a public test link...
set FAZAA_NO_BROWSER=1
node scripts\share.mjs
echo   [%date% %time%] Fazaa stopped - restarting in 60 seconds (close this window to stop it for good)
rem Fazaa local database can keep holding its port after a stop
taskkill /IM postgres.exe /F >nul 2>&1
timeout /t 60 /nobreak >nul
goto loop
