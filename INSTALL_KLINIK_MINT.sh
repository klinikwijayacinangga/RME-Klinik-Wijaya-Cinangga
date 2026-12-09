#!/usr/bin/env bash
set -euo pipefail

APP_DIR="$(cd "$(dirname "$0")" && pwd)"
cd "${APP_DIR}"

echo "============================================================"
echo "  INSTALASI CEPAT KLINIK WIJAYA UNTUK LINUX MINT"
echo "  (Menu Start + Ikon Desktop + Firewall Wi-Fi/HP)"
echo "============================================================"
echo

if ! command -v node >/dev/null 2>&1; then
  echo "[INFO] Node.js belum terpasang di Linux Mint ini."
  read -r -p "Pasang Node.js 22 LTS otomatis sekarang? [Y/n]: " INSTALL_NODE
  if [[ "${INSTALL_NODE:-Y}" =~ ^[Yy]$ ]]; then
    sudo apt-get update
    sudo apt-get install -y curl ca-certificates gnupg
    curl -fsSL https://deb.nodesource.com/setup_22.x | sudo -E bash -
    sudo apt-get install -y nodejs
  else
    echo "[GAGAL] Instalasi dibatalkan karena Node.js diperlukan."
    exit 1
  fi
fi

echo "[1/4] Memasang paket aplikasi..."
if [ ! -d "${APP_DIR}/node_modules" ]; then
  if ! npm install --no-audit --no-fund; then
    npm install --legacy-peer-deps --no-audit --no-fund
  fi
fi

echo "[2/4] Membangun aplikasi produksi (frontend & server)..."
npm run build
chmod +x "${APP_DIR}/MULAI_KLINIK_WIJAYA_LINUX.sh" "${APP_DIR}/BUILD_INSTALLER_LINUX_MINT.sh" 2>/dev/null || true

echo "[3/4] Memasang ikon & shortcut ke Menu Start serta Desktop Linux Mint..."
ICON_DIR="${HOME}/.local/share/icons"
APP_MENU_DIR="${HOME}/.local/share/applications"
mkdir -p "${ICON_DIR}" "${APP_MENU_DIR}"

if [ -f "${APP_DIR}/electron/icon.png" ]; then
  cp -f "${APP_DIR}/electron/icon.png" "${ICON_DIR}/klinik-wijaya.png"
elif [ -f "${APP_DIR}/src/assets/images/klinik_wijaya_emblem_1796218543093.jpg" ]; then
  cp -f "${APP_DIR}/src/assets/images/klinik_wijaya_emblem_1796218543093.jpg" "${ICON_DIR}/klinik-wijaya.png"
fi

DESKTOP_FILE="${APP_MENU_DIR}/klinik-wijaya.desktop"
cat > "${DESKTOP_FILE}" <<EOF
[Desktop Entry]
Version=1.0
Type=Application
Name=Klinik Wijaya
GenericName=Sistem Klinik & Rekam Medis
Comment=Jalankan Server & Aplikasi Klinik Wijaya (Port 3000)
Exec=${APP_DIR}/MULAI_KLINIK_WIJAYA_LINUX.sh
Icon=${ICON_DIR}/klinik-wijaya.png
Terminal=false
Categories=Office;MedicalSoftware;
StartupNotify=true
EOF
chmod +x "${DESKTOP_FILE}"

if [ -d "${HOME}/Desktop" ]; then
  DESKTOP_SHORTCUT="${HOME}/Desktop/Klinik Wijaya.desktop"
  cp -f "${DESKTOP_FILE}" "${DESKTOP_SHORTCUT}"
  chmod +x "${DESKTOP_SHORTCUT}"
  if command -v gio >/dev/null 2>&1; then
    gio set "${DESKTOP_SHORTCUT}" metadata::trusted true 2>/dev/null || true
  fi
fi

if command -v update-desktop-database >/dev/null 2>&1; then
  update-desktop-database "${APP_MENU_DIR}" 2>/dev/null || true
fi

echo "[4/4] Pengaturan jaringan & autostart..."
if command -v ufw >/dev/null 2>&1; then
  if sudo -n ufw status 2>/dev/null | grep -q "Status: active"; then
    sudo ufw allow 3000/tcp >/dev/null 2>&1 || true
  else
    read -r -p "Izinkan port 3000 di Firewall (UFW) agar HP & PC Klien bisa terhubung via Wi-Fi? [Y/n]: " OPEN_FW
    if [[ "${OPEN_FW:-Y}" =~ ^[Yy]$ ]]; then
      sudo ufw allow 3000/tcp || true
    fi
  fi
fi

read -r -p "Aktifkan server Klinik Wijaya berjalan otomatis saat login Linux Mint (systemd user)? [Y/n]: " AUTO_SVC
if [[ "${AUTO_SVC:-Y}" =~ ^[Yy]$ ]] && command -v systemctl >/dev/null 2>&1; then
  SYSTEMD_USER_DIR="${HOME}/.config/systemd/user"
  mkdir -p "${SYSTEMD_USER_DIR}"
  NODE_BIN="$(command -v node)"
  cat > "${SYSTEMD_USER_DIR}/klinik-wijaya.service" <<EOF
[Unit]
Description=Server Klinik Wijaya (Port 3000)
After=network-online.target

[Service]
Type=simple
WorkingDirectory=${APP_DIR}
Environment=NODE_ENV=production
Environment=PORT=3000
ExecStart=${NODE_BIN} ${APP_DIR}/dist-server/server.mjs
Restart=on-failure
RestartSec=3

[Install]
WantedBy=default.target
EOF
  systemctl --user daemon-reload
  systemctl --user enable --now klinik-wijaya.service || true
  echo "[OK] Layanan otomatis 'klinik-wijaya.service' aktif di latar belakang."
fi

echo
echo "============================================================"
echo "  INSTALASI SELESAI!"
echo "  - Buka dari Menu Start Linux Mint -> ketik 'Klinik Wijaya'"
echo "  - Atau klik ganda shortcut 'Klinik Wijaya' di Desktop"
echo "  - Alamat lokal: http://localhost:3000"
echo "============================================================"
