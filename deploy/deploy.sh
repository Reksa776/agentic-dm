#!/usr/bin/env bash
#
# Idempotent deploy/update for the native VPS setup (PM2 + Nginx, no Docker).
#
#   cd /var/www/ai-marketing-lab && ./deploy/deploy.sh
#
# Steps: npm ci → prisma migrate deploy → prisma generate → next build →
# pm2 reload. Running it twice in a row is safe: migrations are recorded,
# Prisma generation and the build are deterministic, and PM2 reload is a
# zero-downtime restart of the same process names.
set -euo pipefail

APP_DIR="${APP_DIR:-$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)}"
NODE_MIN_MAJOR="${NODE_MIN_MAJOR:-22}"
HEALTH_URL="${HEALTH_URL:-http://127.0.0.1:3000/api/health}"

log() { printf '\n\033[1;32m==> %s\033[0m\n' "$*"; }
fail() { printf '\n\033[1;31m[deploy] %s\033[0m\n' "$*" >&2; exit 1; }

cd "$APP_DIR"

command -v node >/dev/null 2>&1 || fail "Node.js tidak ditemukan di PATH"
command -v npm >/dev/null 2>&1 || fail "npm tidak ditemukan di PATH"
command -v pm2 >/dev/null 2>&1 || fail "PM2 tidak ditemukan (npm install -g pm2)"
command -v curl >/dev/null 2>&1 || fail "curl dibutuhkan untuk health check"
[ -f .env ] || fail ".env belum ada; salin dari .env.example lalu isi secret produksi"

NODE_MAJOR="$(node -p 'process.versions.node.split(".")[0]')"
[ "$NODE_MAJOR" -ge "$NODE_MIN_MAJOR" ] || \
  fail "Node.js ${NODE_MIN_MAJOR}+ dibutuhkan (sekarang $(node -v))"

# Serialize concurrent deploys so two runs cannot fight over node_modules.
exec 9>"$APP_DIR/.deploy.lock"
flock -n 9 || fail "Deploy lain sedang berjalan (.deploy.lock terkunci)"

log "1/6 Install dependensi (npm ci)"
npm ci --no-audit --no-fund

log "2/6 Terapkan migration database"
npx prisma migrate deploy

log "3/6 Generate Prisma Client"
npx prisma generate

log "4/6 Build Next.js production"
npm run build

log "5/6 Siapkan direktori runtime"
mkdir -p public/renders logs
chmod 775 public/renders logs

log "6/6 Reload PM2"
if pm2 describe marketing-lab-web >/dev/null 2>&1; then
  pm2 reload ecosystem.config.cjs --update-env
else
  # First deploy: start both apps, then persist the process list.
  pm2 start ecosystem.config.cjs --update-env
fi
pm2 save

log "Health check"
for _ in $(seq 1 15); do
  if curl -fsS -m 3 "$HEALTH_URL" >/dev/null 2>&1; then
    curl -fsS "$HEALTH_URL"
    echo
    log "Deploy selesai."
    exit 0
  fi
  sleep 2
done

pm2 logs --nostream --lines 30 >&2 || true
fail "Aplikasi tidak lolos health check di ${HEALTH_URL}"
