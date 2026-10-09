@echo off
title Sallah setup - email, owner account, payments
cd /d "%~dp0"
if not exist "server\node_modules" call npm run setup
node server\scripts\setup.js
pause
