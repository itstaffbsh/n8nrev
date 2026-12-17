@echo off
rem Starts the dev server at http://localhost:3000 using the portable Node.js install
rem (Node is not on the system PATH on this machine).
set "PATH=%LOCALAPPDATA%\node-portable\node-v26.15.0-win-x64;%PATH%"
set NEXT_TELEMETRY_DISABLED=1
cd /d "%~dp0"
if not exist node_modules call npm install
npm run dev
