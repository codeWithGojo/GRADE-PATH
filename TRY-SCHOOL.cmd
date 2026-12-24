@echo off
setlocal
cd /d "%~dp0"
where node >nul 2>nul
if errorlevel 1 (
  echo Install Node.js 24 LTS or later from nodejs.org, then open this file again.
  pause
  exit /b 1
)
echo Starting the practice school. Your browser opens by itself in about half a minute.
echo Keep this window open while you use it. Close it to stop; the next start gives you a fresh school.
node scripts/try-school.mjs --open
pause
