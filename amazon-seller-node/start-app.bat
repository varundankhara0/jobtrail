@echo off
rem Double-click this file to start Amazon Seller Intelligence.
rem First run: creates .env, installs packages and loads demo data.
rem Every run: starts the server and opens the app in your browser.
rem Close this window to stop the app.
setlocal
title Amazon Seller Intelligence
chcp 65001 >nul
cd /d "%~dp0"

where node >nul 2>nul
if errorlevel 1 (
  echo Node.js is not installed.
  echo Install the LTS version from https://nodejs.org, then double-click this file again.
  echo.
  pause
  exit /b 1
)

set "FIRST_RUN="
if not exist ".env" (
  echo Creating your settings file .env ...
  copy /y ".env.example" ".env" >nul
  rem Give the login cookie its own random secret, so logins survive a restart.
  node -e "const fs=require('fs'),c=require('crypto');fs.writeFileSync('.env',fs.readFileSync('.env','utf8').replace(/^JWT_SECRET=\r?$/m,'JWT_SECRET='+c.randomBytes(48).toString('hex')))"
  set "FIRST_RUN=1"
)

if not exist "node_modules\" (
  echo Installing packages. This happens only once and needs the internet...
  call npm install --no-audit --no-fund
  if errorlevel 1 (
    echo.
    echo Installing packages failed. Check your internet connection and try again.
    pause
    exit /b 1
  )
)

if defined FIRST_RUN (
  echo Loading demo data...
  call npm run seed
)

rem Find the port: PORT in .env, unless the PORT environment variable is set.
set "APP_PORT=3000"
for /f "tokens=1,* delims==" %%A in ('findstr /b /c:"PORT=" ".env"') do set "APP_PORT=%%B"
if defined PORT set "APP_PORT=%PORT%"
set "APP_URL=http://localhost:%APP_PORT%"

netstat -ano | findstr /r /c:":%APP_PORT% .*LISTENING" >nul
if not errorlevel 1 (
  echo Something is already running on port %APP_PORT%, probably this app.
  echo Opening %APP_URL% ...
  if not defined NO_BROWSER start "" "%APP_URL%"
  ping -n 4 127.0.0.1 >nul
  exit /b 0
)

rem Open the browser as soon as the server answers (waits up to 30 seconds).
if not defined NO_BROWSER start "" /b powershell -NoProfile -WindowStyle Hidden -Command "for ($i = 0; $i -lt 60; $i++) { try { (New-Object Net.Sockets.TcpClient('127.0.0.1', %APP_PORT%)).Close(); Start-Process '%APP_URL%'; break } catch { Start-Sleep -Milliseconds 500 } }"

echo.
echo Starting the app at %APP_URL%
echo Keep this window open while you use it. Close it to stop the app.
echo.
node server.js

echo.
echo The app has stopped.
pause
