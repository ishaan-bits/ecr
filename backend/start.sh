#!/usr/bin/env bash
# Render (and similar PaaS) start command: migrate, seed demonstration data,
# then serve the Django API with gunicorn.
set -euo pipefail

python manage.py migrate --noinput
python manage.py seed_demo
python manage.py seed_demo_users --password "${ECR_DEMO_PASSWORD:-EcrDemo2026!}"

exec gunicorn config.wsgi:application \
  --bind "0.0.0.0:${PORT:-8000}" \
  --workers "${WEB_CONCURRENCY:-1}" \
  --timeout 120 \
  --access-logfile - \
  --error-logfile -
