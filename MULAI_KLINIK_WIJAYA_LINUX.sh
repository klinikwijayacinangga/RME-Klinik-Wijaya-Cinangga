#!/usr/bin/env bash
set -euo pipefail

APP_DIR="$(cd "$(dirname "$0")" && pwd)"
cd "${APP_DIR}"

PORT="${PORT:-3000}"
URL="http://localhost:${PORT}"

if ! command -v node >/dev/null 2>&1; then
  echo "[GAGAL] Node.js belum terpasang. Jalankan ./INSTALL_KLINIK_MINT.sh terlebih dahulu."
  exit 1
fi

if [ ! -d "${APP_DIR}/node_modules" ]; then
  echo "[INFO] Memasang komponen aplikasi pertama kali..."
  npm install --no-audit --no-fund || npm install --legacy-peer-deps --no-audit --no-fund
fi

if [ ! -f "${APP_DIR}/dist-server/server.mjs" ] || [ ! -d "${APP_DIR}/dist" ]; then
  echo "[INFO] Menyiapkan antarmuka dan server Klinik Wijaya..."
  npm run build
fi

server_running() {
  if command -v curl >/dev/null 2>&1; then
    curl -fsS "${URL}/api/auth/status" >/dev/null 2>&1
  else
    node -e "fetch('${URL}/api/auth/status').then(r=>process.exit(r.ok?0:1)).catch(()=>process.exit(1))" >/dev/null 2>&1
  fi
}

open_app_window() {
  for browser in google-chrome chromium chromium-browser microsoft-edge brave-browser; do
    if command -v "${browser}" >/dev/null 2>&1; then
      nohup "${browser}" --app="${URL}" --disable-dev-shm-usage >/dev/null 2>&1 &
      return 0
    fi
  done
  if command -v xdg-open >/dev/null 2>&1; then
    nohup xdg-open "${URL}" >/dev/null 2>&1 &
    return 0
  fi
  echo "Silakan buka browser dan kunjungi ${URL}"
}

if server_running; then
  echo "[OK] Server Klinik Wijaya sudah berjalan di ${URL}. Membuka jendela aplikasi..."
  open_app_window
  exit 0
fi

LOG_DIR="${HOME}/.local/share/klinik-wijaya"
mkdir -p "${LOG_DIR}"
export NODE_ENV=production
export PORT="${PORT}"

echo "[INFO] Menyalakan Server Klinik Wijaya di ${URL} ..."
nohup node "${APP_DIR}/dist-server/server.mjs" > "${LOG_DIR}/server.log" 2>&1 &

for _ in $(seq 1 30); do
  if server_running; then
    break
  fi
  sleep 0.3
done

open_app_window
echo "[OK] Klinik Wijaya aktif di ${URL} (Log: ${LOG_DIR}/server.log)"
