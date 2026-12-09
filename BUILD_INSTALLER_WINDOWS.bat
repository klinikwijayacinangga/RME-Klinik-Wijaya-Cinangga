@echo off
title Pembuat Installer Windows (.EXE & .MSI) - Klinik Wijaya
cd /d "%~dp0"

echo ============================================================
echo   MEMBUAT INSTALLER WINDOWS (.EXE dan .MSI) KLINIK WIJAYA
echo ============================================================
echo.

where node >nul 2>nul
if %errorlevel% neq 0 (
  echo [GAGAL] Node.js belum terpasang di komputer ini.
  echo Silakan unduh dan install Node.js 22 LTS dari https://nodejs.org
  pause
  exit /b 1
)

echo [1/3] Memasang dependensi aplikasi...
call npm install --no-audit --no-fund
if %errorlevel% neq 0 (
  echo [INFO] Mencoba ulang dengan --legacy-peer-deps...
  call npm install --legacy-peer-deps --no-audit --no-fund
  if %errorlevel% neq 0 (
    echo [GAGAL] Gagal menjalankan npm install.
    pause
    exit /b 1
  )
)

echo [2/3] Memasang Electron dan Electron Builder...
call npm install --no-save --legacy-peer-deps --no-audit --no-fund electron electron-builder
if %errorlevel% neq 0 (
  echo [GAGAL] Gagal memasang electron / electron-builder.
  pause
  exit /b 1
)

echo [3/3] Mengompilasi installer .EXE dan .MSI...
set CSC_IDENTITY_AUTO_DISCOVERY=false
call npm run dist:win
if %errorlevel% neq 0 (
  echo [INFO] Mencoba kompilasi .EXE ^(NSIS ^& Portable^) tanpa .MSI...
  call npm run dist:exe
  if %errorlevel% neq 0 (
    echo [GAGAL] Proses pembuatan installer gagal.
    pause
    exit /b 1
  )
)

echo.
echo ============================================================
echo   SELESAI! File installer tersedia di folder "release"
echo ============================================================
explorer "%~dp0release"
pause
