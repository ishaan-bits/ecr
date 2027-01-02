# API Reference

Base URL: `http://127.0.0.1:8000/api/v1`

## Conventions

- **Auth:** Django session cookie, `X-CSRFToken` on unsafe methods including login. See [Authentication](AUTHENTICATION.md). The paths here are Django paths. The same-origin frontend proxy normalizes trailing slashes.
- **Pagination:** DRF `PageNumberPagination` (page size 25) returns
  `{count, next, previous, results}`. Endpoints listed as *plain array*
  return a JSON array directly.
- **Numbers:** decimals serialise as JSON numbers (no string coercion).
- **Errors:** `{"detail": "...", "fields": {...}}` with HTTP 400/403/404;
  validation errors such as over-completion also return
  `fields.over_completion: [{activity_id, activity_code, planned, cumulative,
  excess, unit}]`.
- **Scope:** current assignment only. Missing authentication: 401; forbidden action: 403; out-of-scope record: 404. Repeated failed sign-ins: 429.

## System

| Method | Path | Notes |
| --- | --- | --- |
| GET | `/health/` | `{status, service, database, demo_mode}`; no portfolio figures |
| GET | `/settings/options/` | controlled vocabularies, units, the three active roles, demo flags |

## Authentication — `/auth/`

| Method | Path | Notes |
| --- | --- | --- |
| GET | `/csrf/` | issue cookie and return `csrfToken` |
| POST | `/login/` | `{username, password}` → session payload. `username` accepts employee ID. |
| POST | `/logout/` | flush current session |
| GET | `/me/` | authentication state, employee, assignments, active assignment ID, permissions, workspace, destination, password change flag and expiry |
| POST | `/change-password/` | `current_password`, `new_password`, `confirm_password` |
| GET | `/assignments/`, `/permissions/` | own current grants and effective permissions, respectively |
| POST | `/switch-assignment/` | `assignment_id` (integer, own current assignment) → updated session |

## Employee administration

All IDs below refer to employee profiles. The portal does not expose password hashes or echo submitted passwords.

| Method | Path | Notes |
| --- | --- | --- |
| GET | `/users/` | `search`, `unit`, `designation`, `role`, `status`, `page`; 20 per page, `{count, results}`. Zone authority sees all profiles; holders of `users.view` with a divisional scope see only their division subtree |
| POST | `/users/` | zone authority only; `employee_code`, `display_name`, `username`, `password`, `designation`, `unit`, `assignment`; optional email, phone, section, admin_manager, functional_manager, is_active |
| GET | `/users/choices/` | assignment reference labels and administration counts |
| GET/PATCH | `/users/<id>/` | details including assignment history; posting changes require a replacement `assignment` |
| POST | `/users/<id>/assignments/` | role code, scope_type, unit ID, project ID for project scope, optional start_date/end_date, replace flag. Without zone authority only role `sse` inside the caller's own division is accepted; a last-CSTE guard refuses lockout |
| POST | `/users/<id>/revoke/` | `assignment_id` |
| POST | `/users/<id>/activate/`, `/users/<id>/deactivate/` | update account status |
| POST | `/users/<id>/reset-password/` | `password` (temporary); first-login change required |
| GET | `/roles/` | **the three active roles** (`cste`, `deputy_cste`, `sse`): granted permission codes, available scopes and assigned employee counts. Legacy roles are inactive and excluded |

## Organisation — `/organisation/`

| Method | Path | Notes |
| --- | --- | --- |
| GET | `/hierarchy/` | scoped unit tree with employees |
| GET | `/units/`, `/units/<id>/` | organisation units |
| GET | `/designations/`, `/employees/` | directory endpoints |

## Projects — `/projects/`, `/activities/`, `/units-of-measure/`

| Method | Path | Notes |
| --- | --- | --- |
| GET/POST | `/projects/` | **plain array**; filters: `division`, `category`, `status`, `search`, `priority`, `is_overdue` |
| GET/PUT/PATCH/DELETE | `/projects/<id>/` | |
| GET | `/projects/<id>/dashboard/` | full project dashboard: activities with stats, recent reports, upcoming/delayed, manpower |
| GET/POST | `/activities/` | **plain array**; filter `project` (required for lists), `is_active` |
| GET/PUT/PATCH | `/activities/<id>/` | no hard deletion |
| GET | `/units-of-measure/` | UoM vocabulary |

`ProjectSerializer` includes `division_name`, `division_code`,
`category_label`, `is_overdue`, `indicative_progress` (computed, batched).

## Dashboards & monitoring

| Method | Path | Query params | Notes |
| --- | --- | --- | --- |
| GET | `/dashboard/headquarters/` | `division`, `category`, `status`, `search` | totals, report submission status for yesterday, division-wise rows; `metrics.pending_verification` counts submitted reports awaiting Deputy verification. Each division row also carries `deputy_cste`, `sse_count` and `pending_reports` |
| GET | `/dashboard/me/`, `/dashboard/pending-actions/` | — | resolved destination and scoped workflow counts; `awaiting_verification` = submitted reports the caller may verify, excluding the caller's own (Deputy CSTE sidebar pill) |
| GET | `/divisions/` | — | scoped rows; `division_count` excludes HQ; each row carries `deputy_cste`, `sse_count`, `pending_reports` |
| GET | `/divisions/<id>/` | — | division detail |
| GET | `/divisions/<id>/dashboard/` | `category`, `status` | divisional dashboard: `deputy_cste`, `sse_list`, `pending_review` (submitted reports, oldest submission first, first 20), `returned_count`, `assigned_sse` on each project row, `metrics.pending_verification`, `recent_reports` **verified only** (`reviewed`/`approved`) |
| GET | `/monitoring/deadlines/` | `division`, `category`, `delay_status` (`all`/`overdue`/`upcoming`/`missing`) | overdue projects, upcoming targets, missing target dates, overdue activities |
| GET | `/monitoring/manpower/` | `division`, `days` (default 14) | daily trend + per-project deployments |
| GET | `/monitoring/history/` | `project`, `entity_type`, `limit` (default 50) | audit permission required |
| GET | `/contractors/` | — | agencies with project counts (paginated) |

## Analytics — `/analytics/`

Read-only dashboard payloads. **Scope:** 401 anonymous; zone callers
(`dashboard.view_zone`) may omit `division` (all divisions), everyone else
must pass `division` (403 when missing, 404 for a foreign/unknown division).
Filters: `project` (int), `category`, `status`. **Range:** `range` preset +
optional `from`/`to` (`YYYY-MM-DD`, both required together, `to` clamped to
today) — overview/projects presets `today, yesterday, 7d, 30d, 90d, month,
prev_month, quarter, fy, custom` (financial year 1 Apr–31 Mar), reporting
presets `7d, 14d, 30d, custom`. Asia/Kolkata calendar-day boundaries.
Formulas, statuses and every field: [Analytics](ANALYTICS.md).

| Method | Path | Notes |
| --- | --- | --- |
| GET | `/analytics/overview/` | `{range, generated_at, kpis, status_donut, division_progress, trend, attention, filters}`. `kpis`: `total_projects`, `in_progress`, `completed`, `on_hold`, `planned`, `delayed` (target passed, as of today), `pending_verification` (all-time submitted), `verified_progress` (unweighted verified indicative mean, `null` when not measurable), `verified_dprs_in_range`. `status_donut`: mutually exclusive buckets (cancelled → completed → overdue → on_hold → in_progress → planned), each project once. `division_progress`: five divisions (HQ never a row) with `progress`, `measurable_projects`, `delayed_projects`, `total_projects`, `latest_report_date`. `trend`: labelled "Reconstructed from currently verified records", ≤ 90 daily points `{date, percent, verified_reports}`. `attention`: ≤ 8 `{severity, issue, date, link, …}` rows |
| GET | `/analytics/reporting/` | `{range, generated_at, coverage, workflow, division_table, sse_performance}`. `coverage`: `dates` (never future) + per-division cells `{state: complete\|partial\|pending\|missing\|none, expected, submitted, verified, returned, missing}` + provisional `note`. `workflow`: `current_status` (draft/submitted/reviewed/returned, `approved` merged into `reviewed`), `waiting` (`pending_total`, `over_24h`, `over_48h`, `oldest_hours`, `oldest_at` — ages from `submitted_at`), `in_range` `{submitted, verified, returned}`. `division_table`: expected/submitted yesterday, pending, verified/returned in range. `sse_performance`: `[]` unless a division is in scope; per-SSE counts attributed by `submitted_by` (one report per project per date — no rankings) |
| GET | `/analytics/projects/` | `{range, generated_at, portfolio_by_division, categories, milestones, manpower}`. `portfolio_by_division`: six mutually exclusive bucket counts per division (reconciles with the overview donut). `categories`: `total`, `active`, `completed`, `overdue`, `progress`. `milestones`: `overdue`, `next_30`, `missing_target` (10 rows each). `manpower`: daily `trend` + `by_division` from reported entries (`REPORTED_STATUSES`) with the "not unique workers" note |

## Daily progress — `/reports/daily/`

Workflow: **draft → (submit) → Pending review → (verify) Verified** or
**(return) Returned for correction**. There is **no approval stage**. Display
labels: `draft` = Draft, `submitted` = Pending review, `reviewed`/`approved` =
Verified (`approved` is historical only), `returned` = Returned for correction.

| Method | Path | Notes |
| --- | --- | --- |
| GET | `/reports/daily/` | list (paginated). Filters: `division`, `project`, `status`, `date_from`, `date_to`, `search`, `limit` (≤ 500, default 100), plus `mine=1` (own reports), `queue=drafts` (own editable), `queue=review` (submitted reports the caller may verify, excluding their own). `status=verified` matches `reviewed` **or** `approved`; any other `status` matches the stored value exactly. Each row carries `status_label` |
| GET | `/reports/daily/prepare/` | `?project=&date=` → entry sheet payload: either the existing report or a blank sheet with per-activity opening / `previously_completed` (verified) / `pending_quantity` (submitted, unverified) / entered / cumulative / remaining / completion % |
| GET | `/reports/daily/<id>/` | full report with entries and computed stats |
| POST | `/reports/daily/` | create draft: `{project, reporting_date, entries:[{activity_id, quantity_completed, manpower, remarks}], ...}` |
| PATCH | `/reports/daily/<id>/` | update draft/returned report (upserts and deletes entries atomically) |
| POST | `/reports/daily/<id>/submit/` | draft/returned → submitted; creator only, ≥1 entered quantity required |
| POST | `/reports/daily/<id>/review/` | submitted → reviewed (**Verified**, final); `dpr.verify`; never the author |
| POST | `/reports/daily/<id>/return/` | submitted → returned; `dpr.return`; `remark` required (1–400 chars); never the author |
| POST | `/reports/daily/<id>/reopen/` | **always 400** `invalid_transition` — "This workflow has no approval stage; verified reports are final." |
| POST | `/reports/daily/<id>/approve/` | **always 400** `invalid_transition` — same detail (historical endpoint, retained for compatibility) |

Validation: quantities ≥ 0, no duplicate activity rows, activity must belong
to the project, **over-completion blocked unless
`allow_over_completion: true`** (error lists each excessing activity).

## Weekly report — `/reports/weekly/`

| Method | Path | Notes |
| --- | --- | --- |
| GET | `/reports/weekly/` | `?project=&start=&end=` → `{project, start, end, days:[date…], opening_before_period, rows:[{activity, unit, opening, daily:[…], period_total, cumulative, remaining, percent, remarks}], ...}`; defaults to the current week |
| GET | `/reports/weekly/export/` | same query params; streams an `.xlsx` workbook (`Content-Disposition: attachment`) built from the same calculation |
| GET | `/reports/templates/` | registered report templates |

## Excel import — `/reports/excel/`

Upload the departmental `.xlsx` workbook → review the extraction → correct →
confirm. Full detail (workbook layout, issue codes, corrections payload):
[Excel Import](EXCEL_IMPORT.md).

| Method | Path | Notes |
| --- | --- | --- |
| POST | `/reports/excel/preview/` | multipart `file` (+ optional `project_id`) → **201** preview payload; nothing written |
| GET | `/reports/excel/` | import history (`?limit=` ≤ 200): own uploads + scoped batches |
| GET | `/reports/excel/<id>/` | live preview, or `{batch, reports, readonly:true}` after import/cancel |
| PATCH | `/reports/excel/<id>/` | corrections payload (rows, days, conflicts, agency, manpower) → re-validated preview |
| POST | `/reports/excel/<id>/confirm/` | `{initialize_opening?, allow_over_completion?, submit?}` → creates draft reports; with `submit: true` the created reports go straight to status `submitted` (Deputy CSTE review queue — **no automatic verification**); idempotent. Requires `excel_import.confirm` plus report-create rights for the project; `initialize_opening` additionally requires `excel_import.initialize_opening_balance` (held by Deputy CSTE, not SSE) |
| DELETE | `/reports/excel/<id>/` | cancel a batch that was never confirmed (owner only) |

Errors: `404 project_not_found` for out-of-jurisdiction projects (indistinguishable
from missing), `400` with `{error, detail, fields.issues}` otherwise. Confirm
stays blocked while error-level issues remain.

## Roles and scope

Three active roles — `cste` (zone), `deputy_cste` (division), `sse`
(assigned records). See [Three-tier workflow](THREE_TIER_WORKFLOW.md),
[Role matrix](ROLE_MATRIX.md) and [Access control](ACCESS_CONTROL.md).
