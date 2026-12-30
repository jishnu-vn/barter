@echo off
cd /d "%~dp0"
set "PORT=4180"
echo Keep this window open while using Barter.
start "" /b node open-browser.mjs
node --watch --watch-preserve-output server.mjs
if errorlevel 1 pause
