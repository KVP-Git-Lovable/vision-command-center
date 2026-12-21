@echo off
rem Quickapp Vision Relay for Windows.
rem Keep this file in the same folder as vision-relay.mjs and the settings file
rem downloaded from Sites & Cameras (vision-relay-<site>.json).
rem It restarts the relay automatically if it stops.
title Vision Relay
cd /d "%~dp0"
set "CFG="
for %%f in (vision-relay-*.json) do set "CFG=%%f"
if not defined CFG (
  echo No vision-relay-*.json settings file found in %CD%
  echo Download it from Sites ^& Cameras ^> Vision Relay ^> Settings.
  pause
  exit /b 1
)
where node >nul 2>nul || (echo Node.js 22 or newer is not installed. & pause & exit /b 1)
where ffmpeg >nul 2>nul || (echo ffmpeg is not on PATH. & pause & exit /b 1)
rem Face check (allowed people only): install its packages once.
if exist face-check.mjs if exist package.json if not exist node_modules\@vladmandic\face-api (
  echo Installing face check packages, one time only...
  call npm install --omit=dev --no-audit --no-fund
)
rem Stronger face recogniser for the arrivals log (added later): install it once.
if exist face-check.mjs if exist package.json if not exist node_modules\onnxruntime-web (
  echo Installing the face recognition runtime, one time only...
  call npm install --omit=dev --no-audit --no-fund
)
:loop
echo [%date% %time%] Starting relay with %CFG%
node vision-relay.mjs "%CFG%"
echo [%date% %time%] Relay stopped. Restarting in 10 seconds...
timeout /t 10 /nobreak >nul
goto loop
