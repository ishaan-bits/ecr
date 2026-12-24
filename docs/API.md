# API Reference

Base URL: `http://127.0.0.1:8000/api/v1`

## Conventions

- **Auth:** `Authorization: Token <key>` (obtained from `/auth/login/` or
  `/auth/switch-role/`). With `DEMO_MODE=true`, unauthenticated callers are
  treated as a zone-wide read-only **viewer**; all writes then fail with a
  clear permission error.
- **Pagination:** DRF `PageNumberPagination` (page size 25) returns
  `{count, next, previous, results}`. Endpoints listed as *plain array*
  return a JSON array directly.
- **Numbers:** decimals serialise as JSON numbers (no string coercion).
- **Errors:** `{"detail": "...", "fields": {...}}` with HTTP 400/403/404;
  validation errors such as over-completion also return
  `fields.over_completion: [{activity_id, activity_code, planned, cumulative,
  excess, unit}]`.
- **Scope:** roles below HQ (`divisional_officer`, `project_officer`,
  `field_engineer`) only ever receive rows for their own division.

## System

| Method | Path | Notes |
| --- | --- | --- |
| GET | `/health/` | `{status, version, project_count, activity_count, report_count, demo_mode}` |
| GET | `/settings/options/` | controlled vocabularies, units, roles, demo flags |

## Authentication — `/auth/`

| Method | Path | Notes |
| --- | --- | --- |
| POST | `/login/` | `{username, password}` → `{token, user:{...}}` |
| POST | `/logout/` | invalidate current token |
| GET | `/me/` | current user, role, unit, effective scope |
| POST | `/switch-role/` | **development only** (`DEMO_ROLE_SWITCHING`): `{username}` + password `demo123` → `{token, user}` for demo role switching |

## Organisation — `/organisation/`

| Method | Path | Notes |
| --- | --- | --- |
| GET | `/hierarchy/` | full unit tree with employees |
| GET/POST | `/units/` | organisation units (paginated) |
| GET/PUT/PATCH/DELETE | `/units/<id>/` | |
| GET/POST | `/designations/`, `/employees/` | directory endpoints |

## Projects — `/projects/`, `/activities/`, `/units-of-measure/`

| Method | Path | Notes |
| --- | --- | --- |
| GET/POST | `/projects/` | **plain array**; filters: `division`, `category`, `status`, `search`, `priority`, `is_overdue` |
| GET/PUT/PATCH/DELETE | `/projects/<id>/` | |
| GET | `/projects/<id>/dashboard/` | full project dashboard: activities with stats, recent reports, upcoming/delayed, manpower |
| GET/POST | `/activities/` | **plain array**; filter `project` (required for lists), `is_active` |
| GET/PUT/PATCH/DELETE | `/activities/<id>/` | |
| GET/POST | `/units-of-measure/` | UoM vocabulary |

`ProjectSerializer` includes `division_name`, `division_code`,
`category_label`, `is_overdue`, `indicative_progress` (computed, batched).

## Dashboards & monitoring

| Method | Path | Query params | Notes |
| --- | --- | --- | --- |
| GET | `/dashboard/headquarters/` | `division`, `category`, `status`, `search` | totals, report submission status for yesterday, division-wise rows |
| GET | `/divisions/` | — | division list with headline figures (paginated) |
| GET | `/divisions/<id>/` | — | division detail |
| GET | `/divisions/<id>/dashboard/` | `category`, `status` | divisional dashboard |
| GET | `/monitoring/deadlines/` | `division`, `category`, `delay_status` (`all`/`overdue`/`upcoming`/`missing`) | overdue projects, upcoming targets, missing target dates, overdue activities |
| GET | `/monitoring/manpower/` | `division`, `days` (default 14) | daily trend + per-project deployments |
| GET | `/monitoring/history/` | `project`, `entity_type`, `limit` (default 50) | audit trail (paginated) |
| GET | `/users/` | — | employee/role directory with demo account list (paginated) |
| GET | `/contractors/` | — | agencies with project counts (paginated) |

## Daily progress — `/reports/daily/`

| Method | Path | Notes |
| --- | --- | --- |
| GET | `/reports/daily/` | list (paginated). Filters: `division`, `project`, `status`, `date_from`, `date_to`, `search`, `limit` |
| GET | `/reports/daily/prepare/` | `?project=&date=` → entry sheet payload: either the existing report or a blank sheet with per-activity opening / before-today / entered / cumulative / remaining / completion % |
| GET | `/reports/daily/<id>/` | full report with entries and computed stats |
| POST | `/reports/daily/` | create draft: `{project, reporting_date, entries:[{activity_id, quantity_completed, manpower, remarks}], ...}` |
| PATCH | `/reports/daily/<id>/` | update draft/returned report (upserts and deletes entries atomically) |
| POST | `/reports/daily/<id>/submit/` | draft/returned → submitted |
| POST | `/reports/daily/<id>/review/` | submitted → reviewed (HQ/reviewer roles) |
| POST | `/reports/daily/<id>/return/` | submitted → returned for correction (+ optional reason) |
| POST | `/reports/daily/<id>/reopen/` | reviewed → draft |

Validation: quantities ≥ 0, no duplicate activity rows, activity must belong
to the project, **over-completion blocked unless
`allow_over_completion: true`** (error lists each excessing activity).

## Weekly report — `/reports/weekly/`

| Method | Path | Notes |
| --- | --- | --- |
| GET | `/reports/weekly/` | `?project=&start=&end=` → `{project, start, end, days:[date…], opening_before_period, rows:[{activity, unit, opening, daily:[…], period_total, cumulative, remaining, percent, remarks}], ...}`; defaults to the current week |
| GET | `/reports/weekly/export/` | same query params; streams an `.xlsx` workbook (`Content-Disposition: attachment`) built from the same calculation |
| GET | `/reports/templates/` | registered report templates |

## Roles and scope

| Role | Read | Write |
| --- | --- | --- |
| `system_admin` | zone | yes (+ user directory/admin) |
| `hq_executive` | zone | no |
| `hq_officer` | zone | yes |
| `divisional_officer`, `project_officer`, `field_engineer` | own division | own division |
| `viewer` (incl. anonymous in demo mode) | zone | no |
