#!/usr/bin/env bash
# One-time setup for the ECR S&T Management System demonstration prototype.
# Creates the Python virtual environment, installs dependencies, applies
# migrations, seeds demo data and installs frontend packages.
set -euo pipefail

ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
cd "$ROOT"

echo "==> Checking prerequisites"
command -v node >/dev/null || { echo "node is required (v18+)"; exit 1; }
command -v npm >/dev/null || { echo "npm is required"; exit 1; }

# Django 5.1 supports Python 3.10-3.13; prefer python3.11 when present.
PYTHON_BIN="${PYTHON_BIN:-}"
if [ -z "$PYTHON_BIN" ]; then
  for candidate in python3.11 python3.12 python3.13 python3; do
    if command -v "$candidate" >/dev/null 2>&1; then
      PYTHON_BIN="$candidate"
      break
    fi
  done
fi
[ -n "$PYTHON_BIN" ] || { echo "No suitable python3 found"; exit 1; }
echo "    using $($PYTHON_BIN --version) at $(command -v "$PYTHON_BIN")"

echo "==> Backend: creating virtual environment and installing dependencies"
cd "$ROOT/backend"
if [ ! -d .venv ]; then
  "$PYTHON_BIN" -m venv .venv
fi
.venv/bin/pip install --quiet --upgrade pip
.venv/bin/pip install --quiet -r requirements.txt

if [ ! -f .env ]; then
  echo "==> Backend: creating .env from .env.example"
  cp .env.example .env
fi

echo "==> Backend: applying migrations"
.venv/bin/python manage.py migrate --noinput

echo "==> Backend: seeding demonstration data and employee accounts"
.venv/bin/python manage.py seed_demo
# Common demo password for the synthetic accounts; shown on the login page in
# development. Override locally with ECR_DEMO_PASSWORD if desired.
DEMO_PASSWORD="${ECR_DEMO_PASSWORD:-EcrDemo2026!}"
.venv/bin/python manage.py seed_demo_users --password "$DEMO_PASSWORD"
echo "    demo password: $DEMO_PASSWORD (shown on the sign-in page in development)"

echo "==> Backend: running checks"
.venv/bin/python manage.py check

cd "$ROOT/frontend"
echo "==> Frontend: installing npm packages"
npm install

echo ""
echo "Setup complete."
echo "  Start everything:  ./scripts/dev.sh"
echo "  Backend only:      cd backend && .venv/bin/python manage.py runserver 127.0.0.1:8000"
echo "  Frontend only:     cd frontend && npm run dev"
echo "  Demo guide:        DEMO_GUIDE.md"
