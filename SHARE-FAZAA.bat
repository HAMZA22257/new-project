@echo off
title Fazaa - share link (keep this window open)
cd /d "%~dp0"
echo.
echo   Starting Fazaa with a public test link... the link appears below and in share-link.txt
echo   Keep this window OPEN while people test. Close it to stop the link.
echo.
node scripts\share.mjs
pause
