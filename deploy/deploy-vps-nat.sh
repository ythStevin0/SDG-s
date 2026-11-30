#!/usr/bin/env bash
set -euo pipefail

ROOT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
cd "$ROOT_DIR"

if command -v docker >/dev/null 2>&1 && docker compose version >/dev/null 2>&1; then
  COMPOSE_CMD=(docker compose)
elif command -v podman-compose >/dev/null 2>&1; then
  COMPOSE_CMD=(podman-compose)
else
  echo "ERROR: docker compose atau podman-compose tidak ditemukan di VPS."
  exit 1
fi

if [ ! -f .env.prod ]; then
  echo "Membuat .env.prod baru dari deploy/env.prod.example..."
  cp deploy/env.prod.example .env.prod
  if command -v openssl >/dev/null 2>&1; then
    PG_PASS="$(openssl rand -hex 16)"
    JWT_SEC="$(openssl rand -hex 32)"
    sed -i "s|ganti_password_postgres_yang_kuat|$PG_PASS|g" .env.prod
    sed -i "s|ganti_dengan_secret_acak_minimal_32_karakter_produksi|$JWT_SEC|g" .env.prod
  else
    echo "PERINGATAN: openssl tidak ditemukan, isi POSTGRES_PASSWORD & JWT_SECRET manual di .env.prod!"
  fi
fi

set -a
source .env.prod
set +a

WEB_PORT="${WEB_PORT:-8088}"

echo "Membangun dan menjalankan PostgreSQL 17, Go API, dan Nginx Web..."
"${COMPOSE_CMD[@]}" --env-file .env.prod -f compose.prod.yaml up -d --build

echo "Menunggu backend /healthz siap..."
for i in $(seq 1 30); do
  if curl -fsS "http://127.0.0.1:${WEB_PORT}/healthz" >/dev/null 2>&1; then
    echo "SIAP: http://127.0.0.1:${WEB_PORT} dan /api/v1/health aktif!"
    curl -fsS "http://127.0.0.1:${WEB_PORT}/api/v1/health" || true
    echo ""
    echo "Langkah domain sijul.web.id (VPS NAT):"
    echo "1) Cloudflare Tunnel (disarankan untuk VPS NAT): arahkan sijul.web.id -> http://127.0.0.1:${WEB_PORT}"
    echo "   Contoh uji cepat: cloudflared tunnel --url http://127.0.0.1:${WEB_PORT}"
    echo "2) Atau port-forward NAT VPS ke port ${WEB_PORT} host ini."
    exit 0
  fi
  sleep 2
done

echo "ERROR: layanan belum merespons di http://127.0.0.1:${WEB_PORT}/healthz"
"${COMPOSE_CMD[@]}" -f compose.prod.yaml logs --tail=50
exit 1
