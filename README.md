# ECR S&T Management System — Demonstration Prototype

Integrated Project Monitoring & Reporting Portal for the **Signal &
Telecommunication (S&T) Department, East Central Railway**.

This repository contains a working proof-of-concept built for an internal
demonstration: a Django/DRF backend with SQLite, a Next.js 15 frontend with a
centralised enterprise design system, seeded demonstration data, automatic
progress calculations, daily progress entry, weekly reports with Excel export,
Excel workbook import with auto-extraction and validation, and a three-tier
role model (**CSTE**, **Deputy CSTE**, **SSE**) with a submit → verify/return
reporting workflow.

> **Status:** demonstration prototype. Not an officially commissioned or
> production-approved railway application. All data is synthetic.

## Quick start

```bash
./scripts/setup.sh     # venv + deps + migrations + seed data + npm install
./scripts/dev.sh       # backend on :8000, frontend on :3000
```

Then open **http://localhost:3000**.

- Sign in at `/` or `/login` with an employee ID or username. `/about` describes the system.
- `/portal/dashboard` opens the current employee's authorised workspace.
- Seeded demonstration accounts come in **three types — 16 in total** (1 CSTE, 5 Deputy CSTE, 10 SSE), all sharing the development password **`EcrDemo2026!`**. The sign-in page shows the password and, when `NEXT_PUBLIC_DEMO_PASSWORD` is configured for that deployment, offers an account picker with three representative accounts (**CSTE · Headquarters**, **Deputy CSTE · Sonpur**, **SSE · Sonpur**). See [the demo guide](DEMO_GUIDE.md). Sign out before demonstrating another employee.
- For an existing installation, stop the servers, back up `backend/db.sqlite3` privately, then run the migration and seed commands below. Never reset a working database.

### Manual start

```bash
# Backend
cd backend
python3.11 -m venv .venv && .venv/bin/pip install -r requirements.txt
test -f .env || cp .env.example .env
.venv/bin/python manage.py migrate
.venv/bin/python manage.py seed_demo
.venv/bin/python manage.py seed_demo_users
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
| Reporting | Daily progress list with role tabs, spreadsheet-style daily entry sheet (draft → submit → pending review → verify or return-for-correction, over-completion confirmation), weekly report matrix + Excel export, Excel workbook import (`/portal/reports/excel`: upload → auto-extract → review/correct → confirm as drafts or submit for review), Deputy CSTE review queue at `/portal/reports/review` |
| Monitoring | Deadlines and delays, manpower trend (chart), activity history (audit trail) |
| Administration | Employee accounts with **Account type = CSTE / Deputy CSTE / SSE**, scoped assignments, transfers, password resets, audit history, permission matrix and settings |

### Progress methodology (summary)

- **Activity cumulative** = opening balance (work completed before digital
  reporting, up to `opening_reference_date`) + eligible daily entries.
- **Verified-progress policy:** official totals (HQ and division dashboards,
  weekly report, exports, `latest_report_date`) count only **verified**
  reports — `reviewed` and the historical `approved` value. Drafts, returned
  reports and submissions awaiting verification (`submitted`) never inflate a
  headquarters figure; `submitted` is additionally counted only for
  operational previews such as over-completion checks, report expectation and
  manpower.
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
  apps/accounts/         sessions, permissions, jurisdiction, employee management
  apps/contractors/      executing agencies
  apps/projects/         projects, activities, dashboards, monitoring
  apps/reporting/        daily progress reports, weekly report + Excel export
  tests/                 calculation, API, authorization and session tests
frontend/                Next.js 15 (App Router) + Tailwind v4 + shadcn/ui
  app/                   landing, login, portal screens
  components/            layout shell + shared operational components
  lib/                   API client, auth, hooks, formatting
  features/              feature-level forms (project form)
scripts/                 setup.sh, dev.sh
docs/                    architecture, data model, API, three-tier workflow, role migration, assumptions, roadmap
DEMO_GUIDE.md            step-by-step demonstration script
```

## Tests and checks

```bash
# Backend (run from the repository root)
(cd backend && .venv/bin/python manage.py check && .venv/bin/python manage.py test tests)

# Frontend
(cd frontend && npm run lint && npx tsc --noEmit && npm run build)
```

## Documentation

| Document | Contents |
| --- | --- |
| `DEMO_GUIDE.md` | Demonstration script, 16 accounts, talking points |
| `docs/THREE_TIER_WORKFLOW.md` | CSTE / Deputy CSTE / SSE responsibilities, verification and correction rules, verified vs reported progress |
| `docs/ROLE_MIGRATION.md` | Nine legacy roles → three, migration strategy, reassignment, backup and rollback |
| `docs/AUTHENTICATION.md` | Sessions, credentials and recovery |
| `docs/ACCESS_CONTROL.md` | Grant evaluation, scopes, onboarding and transfers |
| `docs/ROLE_MATRIX.md` | Permissions by the three active roles |
| `docs/ARCHITECTURE.md` | Stack, request flow, progress engine, permissions |
| `docs/DATA_MODEL.md` | Entities, fields, relationships |
| `docs/API.md` | Endpoint reference |
| `docs/EXCEL_IMPORT.md` | Excel workbook import: format, flow, permissions, validation |
| `docs/DESIGN_SYSTEM.md` | Colour, typography, spacing, components, navigation, accessibility |
| `docs/ASSUMPTIONS.md` | Design decisions, unavailable source workbook |
| `docs/ROADMAP.md` | From prototype to production |

## Notes

- The departmental source workbook (`DPR 22.11.2025.xlsx`) is **not
  committed**; the Excel import template was validated against a local copy
  and seeded data/report layouts remain demonstration approximations
  (see `docs/ASSUMPTIONS.md`).
- `DEMO_MODE` affects metadata only. Protected endpoints always require employee sessions and valid assignments.
