# Architecture

## Stack

| Layer | Technology |
| --- | --- |
| API | Django 5.1.7, Django REST Framework 3.16, django-cors-headers 4.9 |
| Database | SQLite (`backend/db.sqlite3`), no external services |
| Auth | Django employee sessions, CSRF and assignment-based permissions |
| Export | OpenPyXL 3.1.5 (weekly report `.xlsx`) |
| UI | Next.js 15 (App Router), React 19, TypeScript strict |
| Styling | Tailwind CSS v4, shadcn/ui (base-ui preset), lucide-react icons |
| Data fetching | TanStack React Query v5 over a central `fetch` client |
| Forms | react-hook-form + zod v4 |
| Charts | Recharts (manpower trend) |

```
Browser (Next.js :3000)
   │  same-origin /api proxy, session cookie and CSRF header
   ▼
Django REST API (:8000 /api/v1)
   │  role/scope resolution → services → progress engine
   ▼
SQLite  ◄── seed_demo command, manage.py test
```

## Backend packages

| App | Responsibility |
| --- | --- |
| `core` | health, settings options, **progress calculation engine** (`progress.py`), shared model mixins, permissions |
| `organisation` | `OrganisationUnit` hierarchy (HQ + 5 divisions), `EmployeeProfile`, hierarchy endpoint |
| `accounts` | employee sessions, scoped roles, assignments, account administration |
| `contractors` | executing agencies with project counts |
| `projects` | `Project`, `ProjectActivity`, `UnitOfMeasure`, project viewset, dashboards (HQ/division), monitoring (deadlines, manpower, history), user directory, audit log |
| `reporting` | `DailyProgressReport` + `DailyProgressEntry`, entry-sheet preparation, validation, status transitions, weekly report builder, Excel export, report templates |

Cross-cutting:

- `apps/projects/audit.py::log_audit` writes an `AuditEntry` for every create /
  update / transition — surfaced by the Activity History screen.
- `apps/accounts/access.py` scopes querysets and object operations to the selected current assignment.
- Serialisation of decimals: `COERCE_DECIMAL_TO_STRING = False`, so progress
  figures arrive in JSON as numbers.

## Request flow (example: daily entry sheet)

1. `GET /api/v1/reports/daily/prepare/?project=17&date=…`
   - existing report → `report_payload(report)`; otherwise
     `blank_report_payload(project, date)`.
2. `build_rows()` computes, per active activity: opening, previously
   completed *before* the date, entered value, cumulative, remaining,
   completion %, over-completion flag.
3. The UI edits rows locally (live cumulative/remaining/completion), then:
   - `POST /reports/daily/` (first save) or `PATCH /reports/daily/<id>/`
     with `entries: [{activity_id, quantity_completed, manpower, remarks}]`.
   - `POST /reports/daily/<id>/submit|review|return/` for transitions
     (`approve`/`reopen` remain as routes but always return 400 — the
     workflow has no approval stage).
4. `save_report()` → `validate_entries()` (non-negative, no duplicates,
   activity belongs to project, **over-completion check**) → upsert/delete
   entries atomically → audit log.

## Progress engine (`apps/core/progress.py`)

Single source of truth used by dashboards, screens, weekly reports and tests.

| Concept | Rule |
| --- | --- |
| `VERIFIED_STATUSES` | `reviewed`, `approved` — the default for **all official totals**: HQ/division dashboards, weekly report, exports, `latest_report_date`, indicative progress. Drafts, returns and unverified submissions never inflate them |
| `REPORTED_STATUSES` | `submitted`, `reviewed`, `approved` — operational previews only: over-completion validation, Excel reconciliation/opening, report expectation, manpower. Entry sheets expose the gap as `pending_quantity` (`REPORTED − VERIFIED`) alongside `previously_completed` |
| `progress_before(activity, date)` | opening balance + eligible entries with `reporting_date < date` (opening applies from `opening_reference_date`) |
| Weekly | `opening_before_period` + entries inside `[start, end]`; period total = sum of daily columns |
| Indicative project progress | unweighted mean of measurable activity completion, each capped at 100 %; `null` when no measurable activities |
| Overdue (project) | `target_date < today` and status not completed/cancelled; missing target → never overdue |
| Overdue (activity) | target passed and cumulative < total scope |
| Units | quantities grouped by unit; never summed across units |

Worked example: scope 171, verified 106 — an SSE submitting 6.9 leaves the
headquarters figure at 106 until the Deputy CSTE verifies, which makes it
112.9. See [Three-tier workflow](THREE_TIER_WORKFLOW.md).

Batch helpers (`activity_stats_batch`, `project_indicative_progress_batch`,
`opening_before_period`, `week_bounds`) keep dashboards at one query per
collection instead of N+1.

## Permissions

See [Access control](ACCESS_CONTROL.md), the [role matrix](ROLE_MATRIX.md) and
[Three-tier workflow](THREE_TIER_WORKFLOW.md). Three active roles, each with a
single scope: `cste` → `zone`, `deputy_cste` → `division`, `sse` →
`assigned_records`. The nine legacy roles are deactivated by
`accounts.0007_three_tier_roles`.

`dashboard/me` and the sign-in response use one workspace resolver:
`cste` lands on **`/portal/headquarters`** (Headquarters Overview), a
division-scoped `deputy_cste` on **`/portal/divisions/<id>`**, and an
`sse` (assigned records) on **`/portal/my-workspace`**. Administration,
supervision and personal variants remain for other scope shapes; no
assignment yields a restricted onboarding page.

Sidebar navigation is derived per role in
`components/layout/AppShell.tsx::navForRole` — flat lists, no permission
groups: CSTE (Dashboard, Divisions, Projects, Reports, Employees), Deputy
(Dashboard, Projects, Review reports with the pending-count pill, Reports, My
team), SSE (Dashboard, My projects, My reports) plus a sidebar **New DPR**
button. The account menu shows Settings only to the CSTE.

## Frontend structure

```
app/page.tsx                    employee sign-in; public overview moved to /about
app/login/page.tsx              shared sign-in screen
app/portal/…                    all management screens (AppShell layout)
components/layout/AppShell.tsx  per-role sidebar nav (navForRole), review pill, account menu
components/reports/…             ReportsModule (role tabs), WeeklyReport matrix
components/shared/…             Panel, PageHeader, MetricStrip, Controls,
                                Table, StatusBadge  (institutional design system)
lib/api/client.ts               fetch wrapper: session, CSRF, ApiError, download
lib/auth.tsx                    session context (login / switch / logout)
lib/hooks.ts                    React Query hooks (options, divisions, dashboards)
features/projects/…             project form (react-hook-form + zod)
```

Design tokens live in `app/globals.css` (background `#F5F6F8`, nav
`#142638`, primary `#245B89`, 0.375rem radii, 14px body) so screens read as
one operational system rather than marketing pages.

## Testing

- `backend/tests/test_progress.py` — engine rules (opening balances, weekly
  windows, indicative progress, overdue, unit isolation).
- `backend/tests/test_api.py` — auth, permissions, dashboards, report
  workflow, weekly export.
- `backend/tests/test_authorization.py`, `test_employee_security.py` — isolation, lifecycle and enforcement.
- `backend/tests/test_three_tier_workflow.py` — submit/verify/return transitions, no approval stage, verified vs reported totals.
- Frontend checks: `npm run lint`, `npx tsc --noEmit`, `npm run build` and the walkthrough (steps A–H) in `DEMO_GUIDE.md`.
