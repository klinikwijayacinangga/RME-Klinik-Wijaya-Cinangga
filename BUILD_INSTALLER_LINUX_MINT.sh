#!/usr/bin/env bash
set -euo pipefail

cd "$(dirname "$0")"

echo "============================================================"
echo "  PEMBUAT INSTALLER LINUX MINT (.DEB & .AppImage)"
echo "  Klinik Wijaya — EMR, Apotek, Lab, Kasir & Rawat Inap"
echo "============================================================"
echo

if ! command -v node >/dev/null 2>&1; then
  echo "[INFO] Node.js belum terpasang."
  read -r -p "Pasang Node.js 22 LTS otomatis via APT sekarang? [Y/n]: " INSTALL_NODE
  if [[ "${INSTALL_NODE:-Y}" =~ ^[Yy]$ ]]; then
    sudo apt-get update
    sudo apt-get install -y curl ca-certificates gnupg
    curl -fsSL https://deb.nodesource.com/setup_22.x | sudo -E bash -
    sudo apt-get install -y nodejs
  else
    echo "[GAGAL] Node.js 20/22 LTS wajib terpasang terlebih dahulu."
    exit 1
  fi
fi

NODE_MAJOR="$(node -p "process.versions.node.split('.')[0]")"
if [ "${NODE_MAJOR}" -lt 20 ]; then
  echo "[PERINGATAN] Versi Node.js terdeteksi v$(node -v). Disarankan minimal Node.js 20/22 LTS."
fi

echo "[1/3] Memasang dependensi aplikasi..."
if ! npm install --no-audit --no-fund; then
  echo "[INFO] Mencoba ulang dengan --legacy-peer-deps..."
  npm install --legacy-peer-deps --no-audit --no-fund
fi

echo "[2/3] Memasang Electron dan Electron Builder..."
npm install --no-save --legacy-peer-deps --no-audit --no-fund electron electron-builder

echo "[3/3] Mengompilasi installer .DEB dan .AppImage untuk Linux Mint..."
export CSC_IDENTITY_AUTO_DISCOVERY=false
if ! npm run dist:linux; then
  echo "[INFO] Mencoba kompilasi paket .DEB saja..."
  npm run dist:deb
fi

echo
echo "============================================================"
echo "  SELESAI! Installer Linux Mint tersedia di folder: release/"
ls -lh release/*.deb release/*.AppImage 2>/dev/null || ls -lh release/
echo "============================================================"
echo

DEB_FILE="$(ls -1 release/*.deb 2>/dev/null | head -n 1 || true)"
if [ -n "${DEB_FILE}" ]; then
  read -r -p "Apakah Anda ingin langsung menginstal ${DEB_FILE} sekarang? [Y/n]: " DO_INSTALL
  if [[ "${DO_INSTALL:-Y}" =~ ^[Yy]$ ]]; then
    if command -v gdebi-gtk >/dev/null 2>&1; then
      gdebi-gtk "${DEB_FILE}" &
    else
      sudo apt-get install -y "./${DEB_FILE}"
      echo "[OK] Klinik Wijaya berhasil dipasang! Cari 'Klinik Wijaya' di Menu Start Linux Mint."
    fi
  fi
fi

if command -v nemo >/dev/null 2>&1; then
  nemo "$(pwd)/release" >/dev/null 2>&1 &
elif command -v xdg-open >/dev/null 2>&1; then
  xdg-open "$(pwd)/release" >/dev/null 2>&1 &
fi
