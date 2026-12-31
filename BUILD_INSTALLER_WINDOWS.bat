@echo off
setlocal EnableExtensions
chcp 65001 >nul
title Pembuat Installer Windows (.EXE) - Klinik Wijaya
cd /d "%~dp0"

set "APP_DIR=%cd%"
set "LOG_FILE=%APP_DIR%\build_windows.log"
echo [Klinik Wijaya] Log Build Installer Windows - %DATE% %TIME% > "%LOG_FILE%"

echo ============================================================
echo   PEMBUAT INSTALLER DESKTOP WINDOWS (.EXE NSIS ^& PORTABLE)
echo   Klinik Wijaya - EMR, Apotek, Lab, Kasir ^& Rawat Inap
echo ============================================================
echo.
echo   Catatan: Jika Anda hanya ingin memasang SERVER di Windows 11
echo   secara cepat tanpa proses build Electron yang berat, gunakan:
echo   INSTALL_KLINIK_WINDOWS.bat
echo.

where node >nul 2>nul
if %errorlevel% neq 0 (
  echo [GAGAL] Node.js belum terpasang di komputer ini.
  echo Unduh Node.js 22 LTS dari https://nodejs.org
  pause
  exit /b 1
)

for /f "tokens=1 delims=." %%v in ('node -p "process.versions.node"') do set "NODE_MAJOR=%%v"
for /f "delims=" %%v in ('node -v') do set "NODE_VER=%%v"
echo [OK] Node.js terdeteksi: %NODE_VER%
if %NODE_MAJOR% LSS 20 (
  echo [GAGAL] Versi Node.js minimal v20/v22 LTS. Saat ini: %NODE_VER%
  pause
  exit /b 1
)

echo.
echo [1/3] Memasang dependensi aplikasi...
call npm install --no-audit --no-fund >> "%LOG_FILE%" 2>&1
if %errorlevel% neq 0 (
  echo [INFO] Mencoba ulang dengan --legacy-peer-deps...
  call npm install --legacy-peer-deps --no-audit --no-fund >> "%LOG_FILE%" 2>&1
  if %errorlevel% neq 0 (
    echo [GAGAL] npm install gagal. Lihat rincian di: %LOG_FILE%
    pause
    exit /b 1
  )
)

echo [2/3] Memasang Electron dan Electron Builder...
call npm install --no-save --legacy-peer-deps --no-audit --no-fund electron electron-builder >> "%LOG_FILE%" 2>&1
if %errorlevel% neq 0 (
  echo [GAGAL] Gagal memasang electron / electron-builder.
  echo Biasanya karena jaringan/firewall memblokir unduhan binary Electron.
  echo Solusi cepat: gunakan INSTALL_KLINIK_WINDOWS.bat sebagai server Windows 11!
  echo Detail log: %LOG_FILE%
  pause
  exit /b 1
)

echo [3/3] Mengompilasi installer .EXE ^(NSIS ^& Portable^)...
set "CSC_IDENTITY_AUTO_DISCOVERY=false"
set "WIN_CSC_LINK="
call npm run dist:exe >> "%LOG_FILE%" 2>&1
if %errorlevel% neq 0 (
  echo [GAGAL] Kompilasi installer .EXE gagal.
  echo Cek log lengkap di: %LOG_FILE%
  echo Tips Windows 11:
  echo   - Jika muncul error 'Cannot create symbolic link', aktifkan Developer Mode
  echo     atau jalankan script sebagai Administrator.
  echo   - Alternatif instan tanpa Electron: jalankan INSTALL_KLINIK_WINDOWS.bat
  pause
  exit /b 1
)

echo.
echo ============================================================
echo   SELESAI! File installer .EXE tersedia di folder "release"
echo ============================================================
if exist "%APP_DIR%\release" explorer "%APP_DIR%\release"
pause
