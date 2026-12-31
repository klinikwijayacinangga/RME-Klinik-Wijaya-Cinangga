@echo off
setlocal EnableExtensions
chcp 65001 >nul
title Klinik Wijaya Server
cd /d "%~dp0"

set "APP_DIR=%cd%"
if not defined PORT set "PORT=3000"
set "URL=http://localhost:%PORT%"
set "LOG_DIR=%LOCALAPPDATA%\KlinikWijaya"
if not exist "%LOG_DIR%" mkdir "%LOG_DIR%"

where node >nul 2>nul
if %errorlevel% neq 0 (
  echo [GAGAL] Node.js belum terpasang.
  echo Jalankan INSTALL_KLINIK_WINDOWS.bat atau unduh Node.js 22 LTS di https://nodejs.org
  pause
  exit /b 1
)

if not exist "node_modules" (
  echo [INFO] Memasang komponen aplikasi pertama kali...
  call npm install --no-audit --no-fund
  if %errorlevel% neq 0 (
    call npm install --legacy-peer-deps --no-audit --no-fund
    if %errorlevel% neq 0 (
      echo [GAGAL] Gagal memasang paket. Jalankan INSTALL_KLINIK_WINDOWS.bat untuk log lengkap.
      pause
      exit /b 1
    )
  )
)

if not exist "dist-server\server.mjs" (
  echo [INFO] Membangun server produksi...
  call npm run build
  if %errorlevel% neq 0 (
    echo [GAGAL] Build gagal. Jalankan INSTALL_KLINIK_WINDOWS.bat untuk detail log.
    pause
    exit /b 1
  )
)

if not exist "dist\index.html" (
  echo [INFO] Membangun antarmuka aplikasi...
  call npm run build
  if %errorlevel% neq 0 (
    echo [GAGAL] Build gagal.
    pause
    exit /b 1
  )
)

REM Cek apakah server sudah berjalan di port target
powershell -NoProfile -Command "try { $r = Invoke-WebRequest -UseBasicParsing -TimeoutSec 2 -Uri 'http://127.0.0.1:%PORT%/api/auth/status'; if ($r.StatusCode -eq 200) { exit 0 } else { exit 1 } } catch { exit 1 }" >nul 2>&1
if %errorlevel% equ 0 (
  echo [OK] Server Klinik Wijaya sudah aktif di %URL%. Membuka jendela aplikasi...
  goto :OPEN_APP
)

echo [INFO] Menyalakan Server Klinik Wijaya di %URL% ...
set "NODE_ENV=production"
set "KLINIK_APP_ROOT=%APP_DIR%"
start "Klinik Wijaya Backend" /min cmd /c "node ""%APP_DIR%\dist-server\server.mjs"" >> ""%LOG_DIR%\server.log"" 2>&1"

set /a WAIT_COUNT=0
:WAIT_LOOP
set /a WAIT_COUNT+=1
powershell -NoProfile -Command "try { $r = Invoke-WebRequest -UseBasicParsing -TimeoutSec 1 -Uri 'http://127.0.0.1:%PORT%/api/auth/status'; if ($r.StatusCode -eq 200) { exit 0 } else { exit 1 } } catch { exit 1 }" >nul 2>&1
if %errorlevel% equ 0 goto :OPEN_APP
if %WAIT_COUNT% GEQ 25 (
  echo [PERINGATAN] Server membutuhkan waktu lebih lama. Periksa log: %LOG_DIR%\server.log
  goto :OPEN_APP
)
timeout /t 1 /nobreak >nul
goto :WAIT_LOOP

:OPEN_APP
set "BROWSER="
if exist "%ProgramFiles(x86)%\Microsoft\Edge\Application\msedge.exe" set "BROWSER=%ProgramFiles(x86)%\Microsoft\Edge\Application\msedge.exe"
if not defined BROWSER if exist "%ProgramFiles%\Microsoft\Edge\Application\msedge.exe" set "BROWSER=%ProgramFiles%\Microsoft\Edge\Application\msedge.exe"
if not defined BROWSER if exist "%ProgramFiles%\Google\Chrome\Application\chrome.exe" set "BROWSER=%ProgramFiles%\Google\Chrome\Application\chrome.exe"
if not defined BROWSER if exist "%ProgramFiles(x86)%\Google\Chrome\Application\chrome.exe" set "BROWSER=%ProgramFiles(x86)%\Google\Chrome\Application\chrome.exe"

if defined BROWSER (
  start "" "%BROWSER%" --app="%URL%"
) else (
  start "" "%URL%"
)

echo [OK] Klinik Wijaya siap digunakan di %URL%
echo      Log server: %LOG_DIR%\server.log
exit /b 0
