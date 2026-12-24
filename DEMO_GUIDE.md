# Demonstration Guide — ECR S&T Management System

A ready-to-run script for showing the prototype to departmental officers.
Estimated runtime: **12–15 minutes**.

## Before the demo

```bash
./scripts/setup.sh    # first time only
./scripts/dev.sh      # starts backend :8000 + frontend :3000
```

Check both are up:

- API health: <http://127.0.0.1:8000/api/v1/health/> → `"status": "ok"`
- UI: <http://localhost:3000>

Reset to pristine seeded data at any time:

```bash
cd backend && .venv/bin/python manage.py seed_demo --reset
```

## Accounts (password `demo123`)

| Username | Role | Scope |
| --- | --- | --- |
| `hq.exec` | Headquarters Executive | Zone-wide (read + review) |
| `hq.officer` | Headquarters Officer | Zone-wide read/write |
| `div.sonpur` | Divisional Officer | Sonpur Division |
| `field.abs` | Field Engineer | ABS demo project (Sonpur) |
| `proj.officer` | Project Officer | Sonpur |
| `viewer.demo` | Read-only Viewer | Zone-wide read-only |
| `admin.demo` | System Administrator | Zone-wide + administration |

Quick switching: use the **demo role selector in the top bar** (development
feature), or sign in at `/login` with quick sign-in tiles.

## Script

### 1. Landing page (1 min) — `/`

- Institutional overview: zonal divisions, **live division figures pulled from
  the database**, proposed four-level reporting workflow.
- Point out the disclaimer: demonstration prototype, provisional hierarchy.

### 2. Headquarters dashboard (2 min) — `/portal/dashboard`

- Metric strip: total/active/completed/delayed projects, reports submitted vs
  not submitted for yesterday (seeded: **8 submitted, 2 pending of 10
  expected**).
- Division-wise table with indicative progress; click any division to open its
  dashboard.
- Filters: division, category, status.

### 3. Projects (2 min) — `/portal/projects`

- Filter/search/sort, status badges, delay badges, progress bars.
- Click **Add Project** to show the validated form (code, category, division,
  contractor, dates, priority) — cancel without saving if desired.

### 4. Project detail (2 min) — open `ECR-SEE-ABS-001`

Tabs:

- **Overview** — activity-wise physical progress (total scope, opening,
  cumulative, remaining, completion %), project information, recent reports,
  upcoming/delayed activities, manpower.
- **Activities** — add/edit measurable work items with units and opening
  balances.
- **Daily Progress / Weekly Reports / Activity History** — quick links.

Talking point: *opening balance + reported progress = cumulative; units are
never summed across activities.*

### 5. Daily progress entry (3 min) — the core workflow

1. Sidebar → **Daily Progress Reports** → **Record Daily Progress**.
2. Pick project `ECR-SEE-ABS-001` and a date **without** an existing report
   (seeded reports cover most recent dates; try a gap date such as
   `2026-12-13`, or any future date).
3. The entry sheet opens spreadsheet-style: activity rows with total scope,
   opening, before-today, **today entered**, manpower, live cumulative /
   remaining / completion, remarks.
4. Enter a quantity for one or two rows → **Save draft** (green confirmation).
   - To show validation: enter a quantity that exceeds remaining scope →
     the **Confirm over-completion** dialog lists the excess; confirm to save.
5. **Save and submit** → status becomes *Submitted*, the sheet turns read-only.
6. Switch role to `hq.officer` → open the same report → **Mark reviewed** or
   **Return for correction** to show the review workflow.

Talking point: drafts are excluded from all progress figures until submitted;
reviewed reports count as final.

### 6. Weekly report + Excel export (2 min) — `/portal/reports/weekly`

- Select the project and a period (defaults to the current week).
- Matrix: opening balance, one column per day, period total, cumulative,
  remaining, completion %, remarks.
- Click **Export Excel** to download the `.xlsx` workbook.
- Talking point: the same calculation engine produces screen and export, so
  numbers always agree.

### 7. Monitoring (2 min)

- **Deadlines and Delays** — overdue projects, upcoming targets, projects
  missing a target date, overdue activities.
- **Manpower** — daily manpower trend chart + per-project deployments with an
  explicit "not unique workers" caveat.
- **Activity History** — audit trail; point out the entries created live
  during this demo (created → updated → submitted).

### 8. Administration (1 min)

- **Users and Roles** — directory with role badges and demo account list.
- **Settings** — controlled vocabularies, units of measure, API health,
  demo-mode flags.

### 9. Permissions (30 s)

- Sign in as `viewer.demo` (or use the guest mode): everything is readable,
  all write buttons fail with a clear permission message.
- Divisional users see **only their division's** projects and reports —
  switch to `div.danapur` and re-open All Projects to show the scope filter.

## Talking points / expected questions

- **Where do the numbers come from?** `backend/apps/core/progress.py` — one
  engine used by dashboards, screens and exports. 28 automated tests cover it.
- **Is indicative progress official?** No — it is an unweighted average of
  activity completion, documented as a demonstration methodology in
  `docs/ASSUMPTIONS.md`.
- **What about the DPR workbook?** It was not available in this workspace;
  the report layout is a documented approximation.
- **Data safety?** SQLite file, seeded demo data, synthetic identities only.
- **Next steps?** `docs/ROADMAP.md` — authentication hardening, workflow
  approvals, official DPR import, notification reminders, deployment.
