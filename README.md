# ECR S&T Management System — Demonstration Prototype

Integrated Project Monitoring & Reporting Portal for the **Signal &
Telecommunication (S&T) Department, East Central Railway**.

This repository contains a working proof-of-concept built for an internal
demonstration: a Django/DRF backend with SQLite, a Next.js 15 frontend,
seeded demonstration data, automatic progress calculations, daily progress
entry, weekly reports with Excel export, and role-based access.

> **Status:** demonstration prototype. Not an officially commissioned or
> production-approved railway application. All data is synthetic.

## Quick start

```bash
./scripts/setup.sh     # venv + deps + migrations + seed data + npm install
./scripts/dev.sh       # backend on :8000, frontend on :3000
```

Then open **http://localhost:3000**.

- Landing page: `/`
- Management portal: `/portal/dashboard`
- Sign in: `/login` (or use the demo role switcher in the top bar)

All demonstration accounts use password **`demo123`** — see `DEMO_GUIDE.md`.

### Manual start

```bash
# Backend
cd backend
python3.11 -m venv .venv && .venv/bin/pip install -r requirements.txt
cp .env.example .env
.venv/bin/python manage.py migrate
.venv/bin/python manage.py seed_demo
.venv/bin/python manage.py runserver 127.0.0.1:8000

# Frontend (second terminal)
cd frontend
npm install
npm run dev
```

## What is included

| Area | Screens |
| --- | --- |
| Overview | Landing page, Headquarters dashboard, division list, division dashboard, organisational hierarchy |
| Projects | All projects (filter/sort/create), project detail with tabs (overview, activities, daily progress, weekly reports, history), add/edit activities |
| Reporting | Daily progress list, spreadsheet-style daily entry sheet (draft → submit → review workflow, over-completion confirmation), weekly report matrix + Excel export |
| Monitoring | Deadlines and delays, manpower trend (chart), activity history (audit trail) |
| Administration | Users and roles directory, settings (controlled vocabularies, units, system status) |

### Progress methodology (summary)

- **Activity cumulative** = opening balance (work completed before digital
  reporting, up to `opening_reference_date`) + eligible daily entries.
- Only `submitted` and `reviewed` daily reports count; drafts are excluded.
- **Weekly progress** = opening before the period + sum of eligible daily
  entries inside the period; cumulative and completion follow from that.
- **Project indicative progress** = unweighted average of measurable activity
  completion percentages, capped at 100 % per activity.
- **Overdue** = target date passed and work incomplete. A missing target date
  is never treated as overdue.
- Quantities are **never summed across different units of measurement**.

Full detail: `docs/ARCHITECTURE.md` and `docs/ASSUMPTIONS.md`.

## Repository layout

```
backend/                 Django 5.1 + DRF project (SQLite)
  apps/core/             health, options, progress calculation engine
  apps/organisation/     hierarchy, employees
  apps/accounts/         token auth, roles, demo role switching
  apps/contractors/      executing agencies
  apps/projects/         projects, activities, dashboards, monitoring
  apps/reporting/        daily progress reports, weekly report + Excel export
  tests/                 28 tests (calculation engine + API)
frontend/                Next.js 15 (App Router) + Tailwind v4 + shadcn/ui
  app/                   landing, login, portal screens
  components/            layout shell + shared operational components
  lib/                   API client, auth, hooks, formatting
  features/              feature-level forms (project form)
scripts/                 setup.sh, dev.sh
docs/                    architecture, data model, API, assumptions, roadmap
DEMO_GUIDE.md            step-by-step demonstration script
```

## Tests and checks

```bash
# Backend (28 tests)
cd backend && .venv/bin/python manage.py test tests

# Frontend
cd frontend && npm run lint && npx tsc --noEmit && npm run build
```

## Documentation

| Document | Contents |
| --- | --- |
| `DEMO_GUIDE.md` | Demonstration script, accounts, talking points |
| `docs/ARCHITECTURE.md` | Stack, request flow, progress engine, permissions |
| `docs/DATA_MODEL.md` | Entities, fields, relationships |
| `docs/API.md` | Endpoint reference |
| `docs/ASSUMPTIONS.md` | Design decisions, unavailable source workbook |
| `docs/ROADMAP.md` | From prototype to production |

## Notes

- The source workbook `DPR 22.11.2025.xlsx` was **not available** in this
  workspace; seeded data and report layouts are demonstration approximations
  (see `docs/ASSUMPTIONS.md`).
- `DEMO_MODE=true` gives anonymous read-only access; writes require an
  authenticated non-viewer role. `DEMO_ROLE_SWITCHING` is development-only.
- Local git repository; nothing has been pushed anywhere.
