#!/usr/bin/env bash
# Start the Django API (127.0.0.1:8000) and the Next.js dev server
# (localhost:3000) together. Ctrl+C stops both.
set -euo pipefail

ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
cd "$ROOT"

if [ ! -d backend/.venv ]; then
  echo "backend/.venv not found - run ./scripts/setup.sh first"
  exit 1
fi

cleanup() {
  echo ""
  echo "Stopping servers..."
  kill 0 2>/dev/null || true
}
trap cleanup EXIT INT TERM

echo "==> Backend:  http://127.0.0.1:8000/api/v1/health/"
(cd backend && .venv/bin/python manage.py runserver 127.0.0.1:8000) &

echo "==> Frontend: http://localhost:3000"
(cd frontend && npm run dev) &

wait
