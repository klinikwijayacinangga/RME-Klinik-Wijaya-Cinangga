@echo off
setlocal EnableExtensions
chcp 65001 >nul
title Instalasi Server Klinik Wijaya - Windows 11
cd /d "%~dp0"

set "APP_DIR=%cd%"
set "LOG_FILE=%APP_DIR%\install_windows.log"
echo [Klinik Wijaya] Log Instalasi Windows - %DATE% %TIME% > "%LOG_FILE%"

echo ============================================================
echo   INSTALASI CEPAT SERVER KLINIK WIJAYA (WINDOWS 11 / 10)
echo   (Node.js + Shortcut Desktop & Start Menu + Firewall LAN)
echo ============================================================
echo.

where node >nul 2>nul
if %errorlevel% neq 0 (
  echo [GAGAL] Node.js belum terpasang di komputer ini.
  echo.
  echo Langkah perbaikan:
  echo   1. Unduh Node.js 22 LTS dari https://nodejs.org
  echo   2. Jalankan installer sampai selesai (centang default)
  echo   3. Tutup jendela ini, lalu jalankan ulang INSTALL_KLINIK_WINDOWS.bat
  echo [ERROR] Node.js tidak ditemukan >> "%LOG_FILE%"
  pause
  exit /b 1
)

for /f "tokens=1 delims=." %%v in ('node -p "process.versions.node"') do set "NODE_MAJOR=%%v"
for /f "delims=" %%v in ('node -v') do set "NODE_VER=%%v"
echo [OK] Node.js terdeteksi: %NODE_VER%
echo [OK] Node.js %NODE_VER% >> "%LOG_FILE%"
if %NODE_MAJOR% LSS 20 (
  echo [GAGAL] Versi Node.js Anda terlalu lama (%NODE_VER%).
  echo Wajib menggunakan Node.js 20 LTS atau Node.js 22 LTS agar server Windows 11 lancar.
  echo Unduh di https://nodejs.org
  pause
  exit /b 1
)

echo.
echo [1/4] Memasang paket aplikasi (mohon tunggu)...
if not exist "node_modules" (
  call npm install --no-audit --no-fund >> "%LOG_FILE%" 2>&1
  if %errorlevel% neq 0 (
    echo [INFO] Mencoba ulang dengan --legacy-peer-deps...
    call npm install --legacy-peer-deps --no-audit --no-fund >> "%LOG_FILE%" 2>&1
    if %errorlevel% neq 0 (
      echo [GAGAL] Gagal memasang dependensi npm.
      echo Periksa koneksi internet atau Windows Defender, lalu lihat log: %LOG_FILE%
      pause
      exit /b 1
    )
  )
) else (
  echo [OK] Folder node_modules sudah tersedia.
)

echo [2/4] Membangun aplikasi produksi (frontend ^& server)...
call npm run build >> "%LOG_FILE%" 2>&1
if %errorlevel% neq 0 (
  echo [GAGAL] Build aplikasi gagal. Lihat rincian di: %LOG_FILE%
  type "%LOG_FILE%" | more
  pause
  exit /b 1
)

if not exist "dist-server\server.mjs" (
  echo [GAGAL] Berkas server dist-server\server.mjs tidak terbentuk.
  pause
  exit /b 1
)
if not exist "dist\index.html" (
  echo [GAGAL] Berkas tampilan dist\index.html tidak terbentuk.
  pause
  exit /b 1
)
echo [OK] Build selesai: dist\index.html ^& dist-server\server.mjs siap.

echo [3/4] Membuat shortcut Desktop ^& Menu Start Windows...
powershell -NoProfile -ExecutionPolicy Bypass -Command ^
  "$ws = New-Object -ComObject WScript.Shell; " ^
  "$target = Join-Path '%APP_DIR%' 'MULAI_KLINIK_WIJAYA.bat'; " ^
  "$desktop = [Environment]::GetFolderPath('Desktop'); " ^
  "$startMenu = Join-Path ([Environment]::GetFolderPath('Programs')) 'Klinik Wijaya.lnk'; " ^
  "$s1 = $ws.CreateShortcut((Join-Path $desktop 'Klinik Wijaya.lnk')); " ^
  "$s1.TargetPath = $target; $s1.WorkingDirectory = '%APP_DIR%'; $s1.Description = 'Server dan Workstation Klinik Wijaya'; $s1.Save(); " ^
  "$s2 = $ws.CreateShortcut($startMenu); " ^
  "$s2.TargetPath = $target; $s2.WorkingDirectory = '%APP_DIR%'; $s2.Description = 'Server dan Workstation Klinik Wijaya'; $s2.Save();" >> "%LOG_FILE%" 2>&1
if %errorlevel% equ 0 (
  echo [OK] Shortcut 'Klinik Wijaya' terpasang di Desktop dan Start Menu.
) else (
  echo [INFO] Shortcut tidak bisa dibuat otomatis. Anda tetap bisa klik ganda MULAI_KLINIK_WIJAYA.bat.
)

echo [4/4] Membuka akses Firewall Windows (Port 3000) untuk HP ^& PC Klien Wi-Fi...
net session >nul 2>&1
if %errorlevel% equ 0 (
  netsh advfirewall firewall delete rule name="Klinik Wijaya Server (Port 3000)" >nul 2>&1
  netsh advfirewall firewall add rule name="Klinik Wijaya Server (Port 3000)" dir=in action=allow protocol=TCP localport=3000 profile=private,domain >> "%LOG_FILE%" 2>&1
  echo [OK] Firewall Port 3000 dibuka untuk jaringan LAN/Wi-Fi klinik.
) else (
  echo [INFO] Untuk membuka port 3000 otomatis bagi HP ^& PC Klien lain,
  echo        klik kanan file ini lalu pilih 'Run as administrator'.
)

echo.
set /p "AUTO_START=Jalankan Server Klinik Wijaya otomatis saat Windows dinyalakan? [Y/n]: "
if /I "%AUTO_START%"=="" set "AUTO_START=Y"
if /I "%AUTO_START%"=="Y" (
  powershell -NoProfile -ExecutionPolicy Bypass -Command ^
    "$ws = New-Object -ComObject WScript.Shell; " ^
    "$startup = [Environment]::GetFolderPath('Startup'); " ^
    "$sc = $ws.CreateShortcut((Join-Path $startup 'Klinik Wijaya Server.lnk')); " ^
    "$sc.TargetPath = Join-Path '%APP_DIR%' 'MULAI_KLINIK_WIJAYA.bat'; " ^
    "$sc.WorkingDirectory = '%APP_DIR%'; $sc.WindowStyle = 7; $sc.Save();" >> "%LOG_FILE%" 2>&1
  echo [OK] Autostart Windows aktif.
)

echo.
echo ============================================================
echo   INSTALASI SERVER WINDOWS 11 SELESAI!
echo   - Klik ganda ikon 'Klinik Wijaya' di Desktop untuk mulai
echo   - Alamat lokal : http://localhost:3000
echo   - Log proses   : %LOG_FILE%
echo ============================================================
echo.
set /p "LAUNCH_NOW=Buka Klinik Wijaya sekarang? [Y/n]: "
if /I "%LAUNCH_NOW%"=="" set "LAUNCH_NOW=Y"
if /I "%LAUNCH_NOW%"=="Y" (
  start "" "%APP_DIR%\MULAI_KLINIK_WIJAYA.bat"
)
pause
