#!/usr/bin/env bash
set -euo pipefail

APP_DIR="$(cd "$(dirname "$0")" && pwd)"
cd "${APP_DIR}"

echo "============================================================"
echo "  PEMBARUAN AMAN KLINIK WIJAYA (LINUX MINT)"
echo "  (Lindungi Database Pasien & RM -> Pull GitHub -> Build -> Restart)"
echo "============================================================"
echo

TMP_DATA_BAK="$(mktemp -d)"
cleanup() {
  rm -rf "${TMP_DATA_BAK}"
}
trap cleanup EXIT

if [ -d "${APP_DIR}/data" ]; then
  echo "[1/4] Mengamankan folder data klinik (pasien, RM, backup)..."
  cp -a "${APP_DIR}/data/." "${TMP_DATA_BAK}/"
fi

echo "[2/4] Menarik pembaruan kode terbaru dari GitHub..."
if [ -d "${APP_DIR}/.git" ]; then
  git fetch --force origin HEAD
  if ! git merge --ff-only FETCH_HEAD 2>/dev/null; then
    echo "[INFO] Menyelaraskan file kode yang tertinggal/berubah lokal ke versi GitHub..."
    git reset --hard FETCH_HEAD
  fi
else
  REPO_INPUT="${1:-}"
  if [ -z "${REPO_INPUT}" ] && [ -f "${APP_DIR}/data/klinik-wijaya-db.json" ] && command -v node >/dev/null 2>&1; then
    REPO_INPUT="$(node -e "try{const d=JSON.parse(require('fs').readFileSync('${APP_DIR}/data/klinik-wijaya-db.json','utf8'));process.stdout.write(d?.settings?.updateRepoUrl||'')}catch{}" 2>/dev/null || true)"
  fi
  if [ -z "${REPO_INPUT}" ]; then
    read -r -p "Masukkan repositori GitHub (contoh: akun/klinik-wijaya): " REPO_INPUT
  else
    echo "[INFO] Menggunakan repositori GitHub tersimpan: ${REPO_INPUT}"
  fi
  REPO_CLEAN="${REPO_INPUT#https://github.com/}"
  REPO_CLEAN="${REPO_CLEAN%.git}"
  REPO_CLEAN="${REPO_CLEAN%/}"
  TMP_SRC="$(mktemp -d)"
  TAR_URL="https://api.github.com/repos/${REPO_CLEAN}/tarball"
  if command -v curl >/dev/null 2>&1; then
    curl -fsSL "${TAR_URL}" -o "${TMP_SRC}/repo.tar.gz"
  else
    node -e "fetch('${TAR_URL}',{headers:{'User-Agent':'Klinik-Wijaya-Updater'}}).then(async r=>{if(!r.ok)throw new Error('HTTP '+r.status);require('fs').writeFileSync('${TMP_SRC}/repo.tar.gz',Buffer.from(await r.arrayBuffer()))})"
  fi
  mkdir -p "${TMP_SRC}/extracted"
  tar -xzf "${TMP_SRC}/repo.tar.gz" -C "${TMP_SRC}/extracted" --strip-components=1
  rm -rf "${TMP_SRC}/extracted/data" "${TMP_SRC}/extracted/node_modules" "${TMP_SRC}/extracted/.git" "${TMP_SRC}/extracted/.env"*
  cp -af "${TMP_SRC}/extracted/." "${APP_DIR}/"
  rm -rf "${TMP_SRC}"
fi

if [ -d "${TMP_DATA_BAK}" ] && [ "$(ls -A "${TMP_DATA_BAK}" 2>/dev/null || true)" != "" ]; then
  mkdir -p "${APP_DIR}/data"
  cp -af "${TMP_DATA_BAK}/." "${APP_DIR}/data/"
  echo "[OK] Database klinik dipulihkan utuh."
fi

echo "[3/4] Memasang dependensi & membangun ulang aplikasi..."
NODE_ENV=development npm install --include=dev --no-audit --no-fund || \
  NODE_ENV=development npm install --include=dev --legacy-peer-deps --no-audit --no-fund
npm run build
chmod +x "${APP_DIR}"/*.sh 2>/dev/null || true

echo "[4/4] Memulai ulang server Klinik Wijaya..."
if command -v systemctl >/dev/null 2>&1 && systemctl --user is-active --quiet klinik-wijaya.service 2>/dev/null; then
  systemctl --user restart klinik-wijaya.service
  echo "[OK] Layanan systemd 'klinik-wijaya.service' berhasil di-restart dengan versi terbaru!"
else
  pkill -f "dist-server/server.mjs" >/dev/null 2>&1 || true
  sleep 1
  nohup "${APP_DIR}/MULAI_KLINIK_WIJAYA_LINUX.sh" >/dev/null 2>&1 &
  echo "[OK] Server Klinik Wijaya dijalankan ulang."
fi

echo
echo "SELESAI! Muat ulang browser Anda (F5 / Ctrl+R) pada http://localhost:3000"
