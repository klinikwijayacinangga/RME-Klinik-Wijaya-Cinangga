@echo off
title Klinik Wijaya Server
cd /d "%~dp0"

where node >nul 2>nul
if %errorlevel% neq 0 (
  echo Node.js belum terpasang. Unduh Node.js 22 LTS di https://nodejs.org
  pause
  exit /b 1
)

if not exist "node_modules" (
  echo Memasang komponen aplikasi pertama kali...
  call npm install --no-audit --no-fund
  if %errorlevel% neq 0 (
    call npm install --legacy-peer-deps --no-audit --no-fund
  )
)

if not exist "dist" (
  echo Menyiapkan antarmuka aplikasi...
  call npm run build
)

echo Menjalankan Klinik Wijaya di http://localhost:3000 ...
start "" http://localhost:3000
set NODE_ENV=production
call npm start
pause
