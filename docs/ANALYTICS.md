# Analytics dashboards

Three read-only analytics endpoints power the interactive dashboards: the
three-tab CSTE headquarters dashboard (`/portal/headquarters`) and the
**Analytics** tab of a division page (`/portal/divisions/<id>`). Every number
is derived from stored records *after* the caller's jurisdiction has been
resolved, and every verified figure comes from the central progress engine
(`apps/core/progress.py`, `VERIFIED_STATUSES` only), so analytics can never
disagree with the dashboards, tables, weekly report or exports.

Source: `backend/apps/projects/analytics/` (`views.py`, `scoping.py`,
`ranges.py`, `services.py`). Tests: `backend/tests/test_analytics.py`.

## Endpoints

| Method | Path | Builder | Default range | Presets | Consumed by |
| --- | --- | --- | --- | --- | --- |
| GET | `/api/v1/analytics/overview/` | `services.overview` | `30d` | `OVERVIEW_PRESETS` | HQ **Overview** tab; division Analytics trend |
| GET | `/api/v1/analytics/reporting/` | `services.reporting` | `14d` | `REPORTING_PRESETS` | HQ **Reporting** tab; division Analytics coverage (and the division Overview "Verified (range)" box) |
| GET | `/api/v1/analytics/projects/` | `services.projects` (route name `analytics-projects`) | `30d` | `OVERVIEW_PRESETS` | HQ **Project analytics** tab; division Analytics milestones/manpower |

All three return `{range, generated_at, …payload}` where `range` is
`{from, to, label}` (ISO dates) and `generated_at` is an ISO timestamp.

## Access and scoping

Authorization runs **before** any aggregation (`analytics/scoping.py`):

| Situation | Result |
| --- | --- |
| No session | **401** |
| Caller lacks `dashboard.view_zone` and omits `division` | **403** — "A division parameter is required for your scope." |
| `division` names a missing/inactive/non-division unit, or a division the caller cannot open with `projects.view` | **404** (never 403 — mirrors the division endpoints) |
| Zone caller (`dashboard.view_zone`) without `division` | all active divisions (`division_ids = null`, `zone: true`) |
| Zone caller with `division` | narrowed to that division |

After that, `scoped_projects()` builds the population: division scope →
`category` → `status` → `project` (integer id) → `visible_project_ids(profile,
projects.view)` applied **last**, so no aggregation can ever see a project
outside the caller's jurisdiction (an empty visible set yields no rows).

## Common parameters

| Param | Type | Notes |
| --- | --- | --- |
| `range` | preset key | must be one of the endpoint's presets; unknown key → 400 |
| `from`, `to` | `YYYY-MM-DD` | both required together; override the preset when both are present; `range=custom` requires both; `from` > `to` → 400; **`to` is clamped to today** |
| `division` | integer id | see scoping rules above |
| `project` | integer id | narrows the population to one project |
| `category` | vocabulary key | project category |
| `status` | vocabulary key | project status |

## Date ranges (`analytics/ranges.py`)

Boundaries are **Asia/Kolkata calendar days** (Django `TIME_ZONE`,
`timezone.localdate()`). Report dates are `DateField`s — no timezone
conversion is ever applied to them, and analytics never project past today.

**Backend preset keys:**

| Key | Window |
| --- | --- |
| `today` | today → today |
| `yesterday` | yesterday → yesterday |
| `7d` / `14d` / `30d` / `90d` | `today − (N−1)` → today (inclusive, N days) |
| `month` | 1st of this month → today |
| `prev_month` | whole previous calendar month |
| `quarter` | 1st of the current calendar quarter → today |
| `fy` | **financial year 1 April → 31 March**: 1 Apr of the FY containing today → today (Indian FY, `Apr–Mar`) |
| `custom` | explicit `from` + `to` (both required) |

`OVERVIEW_PRESETS` (overview + projects) = `today, yesterday, 7d, 30d, 90d,
month, prev_month, quarter, fy, custom`.
`REPORTING_PRESETS` (reporting) = `7d, 14d, 30d, custom` only — longer
windows are sent as `custom` + `from`/`to` by the frontend.

**Frontend range keys** (`DashboardFilters.RangeKey`) are mapped per page:
`today→today`, `yesterday→yesterday`, `last7→7d`, `last30→30d`,
`last90→90d`, `this_month→month`, `last_month→prev_month`,
`this_quarter→quarter`, `fy→fy`, `custom→custom` (+ `from`/`to`). The
reporting tab maps `last7→7d`, `last30→30d` and everything else to
`custom` + the resolved `from`/`to`.

## Verified vs reported

| Set | Statuses | Used by |
| --- | --- | --- |
| `VERIFIED_STATUSES` | `reviewed`, `approved` | `verified_progress`, `verified_dprs_in_range`, trend, `latest_report_date`, coverage `verified`, `*_in_range.verified`, division table / SSE verified counts |
| `REPORTED_STATUSES` | `submitted`, `reviewed`, `approved` | coverage `submitted`/filed, report expectation, manpower, `in_range.submitted` |

Drafts and returned reports never move a verified figure. `approved` is a
historical alias of *Verified* and is merged into `reviewed` wherever counts
are displayed.

---

## GET `/analytics/overview/`

Response: `range`, `generated_at`, `kpis`, `status_donut`,
`division_progress`, `trend`, `attention`, `filters`.

### `kpis`

The payload carries nine fields; the HQ Overview strip renders six of them
(the rest are available to API consumers).

| Field | Meaning | Calculation | Statuses | Date basis | Missing data |
| --- | --- | --- | --- | --- | --- |
| `total_projects` | projects in scope after filters | `len(projects)` | — | none | `0` when the population is empty |
| `in_progress` | status = `in_progress` | count | project status | none | `0` |
| `completed` | status = `completed` | count | project status | none | `0` |
| `on_hold` | status = `on_hold` | count | project status | none | `0` |
| `planned` | status = `planned` | count | project status | none | `0` |
| `delayed` | target date passed, work incomplete | `project_is_overdue` per project: `target_date < today` and status not `completed`/`cancelled` | project status | **as of today** (not `to`) | `0` |
| `pending_verification` | submitted reports awaiting a Deputy CSTE | `DailyProgressReport(status="submitted")` in scope | `submitted` | **all time** (no date filter) | `0` |
| `verified_progress` | unweighted mean of per-project indicative progress | `mean_indicative(progress_map)` — each project = unweighted mean of its measurable active activity completion percentages (each capped at 100 %), then unweighted mean across projects | verified only | **as of today** (independent of the range) | `null` when no scoped project has a measurable activity |
| `verified_dprs_in_range` | verified reports filed inside the window | count of reports with `status ∈ VERIFIED_STATUSES` and `reporting_date ∈ [from, to]` | verified | range | `0` |

> `delayed` (as of today) and the donut's `overdue` bucket (as of `to`) can
> differ when `to` is a past date — see below.

### `status_donut`

Mutually exclusive precedence — **each project is counted exactly once**,
first match wins (`_donut_bucket`, `DONUT_ORDER`):

| # | Bucket | Condition (checked in this order) | Label |
| --- | --- | --- | --- |
| 1 | `cancelled` | `status == cancelled` | Cancelled |
| 2 | `completed` | `status == completed` | Completed |
| 3 | `overdue` | `target_date` present **and** `target_date < to` | Overdue |
| 4 | `on_hold` | `status == on_hold` | On Hold |
| 5 | `in_progress` | `status == in_progress` | In Progress |
| 6 | `planned` | everything else | Planned |

Note the overdue test uses the **range end date `to`**, not today, so an
in-progress project whose target fell between `to` and today is still
`in_progress` here while `kpis.delayed` counts it. Items with a zero count
are omitted; `percent = count / total × 100` rounded to one decimal;
`total = kpis.total_projects`.

### `division_progress`

| Field | Definition |
| --- | --- |
| rows | one per division in scope: the named `division`, else **all five active divisions** — headquarters (`unit_type=headquarters`) is never a row |
| `progress` | unweighted mean of the division's non-null project indicative progress values (`mean_indicative`), one decimal; `null` when no project is measurable |
| `measurable_projects` | count of projects that contributed a non-null progress value (coverage disclosure — pair it with `progress`) |
| `delayed_projects` | `project_is_overdue` count (as of today) |
| `total_projects` | projects of that division in the filtered population |
| `latest_report_date` | latest **verified** reporting date in the division (ISO) or `null` |

Rows arrive sorted by `progress` descending with `null` last; the UI can
re-sort by division name or delayed count. An empty population still yields
five rows of zeros.

### `trend`

`label` is always **"Reconstructed from currently verified records"** — a
reconstruction, not a historical snapshot.

| Aspect | Behaviour |
| --- | --- |
| points | one per calendar day in `[from, to]`, capped at the **last 90 days** of the window (`TREND_MAX_DAYS`) |
| `percent` | per day: cumulative = activity opening balance + verified entries with `reporting_date > opening_reference_date` up to that day; per-activity completion capped at 100 %; per-project unweighted mean; across-project unweighted mean; `null` when no measurable activity exists |
| `verified_reports` | number of verified DPRs with that `reporting_date` (window-bounded) |
| statuses | `VERIFIED_STATUSES` only — a pending, draft or returned report never moves the line |
| claim | the *currently* verified set is replayed backwards; there is no record of what the numbers looked like on a past day |

### `attention`

Up to **8** rows, one per project (first rule that matches wins), ordered by
severity `high → medium → low`, then projects with `null` progress last,
then ascending progress, then `project_code`. Each row carries `id`,
`project_code`, `project_name`, `division`, `division_code`, `severity`,
`issue`, `date` (ISO or `null`), `status`, `progress`, `link`.

| Severity | Rule | Threshold / window | `issue` | `date` | `link` | Source |
| --- | --- | --- | --- | --- | --- | --- |
| high | Target date passed | `target_date < today`, status not completed/cancelled | `Target date passed` | `target_date` | `/portal/projects/<id>` | `overdue_map` |
| high | Report returned for correction | `status=returned` with `reporting_date ∈ [from, to]` | `Report returned for correction` | `null` | `/portal/reports?tab=returned` | `DailyProgressReport` |
| high | Awaiting verification over 48 hours | `status=submitted` (any date), age **> 48 h** from `submitted_at`; only the **oldest** report per division | `Awaiting verification over 48 hours` | `null` | `/portal/reports/review` | `DailyProgressReport` |
| medium | No verified progress for 14 days | `in_progress` **and** ≥ 5 verified reports **and** latest verified reporting date `< today − 13d` | `No verified progress for 14 days` | `null` | `/portal/projects/<id>` | verified counts + `latest_report_map` |
| medium | Expected report missing | per division: report expectation pending > 0, then the first `in_progress` project (by `project_code`) with no `REPORTED` report for **yesterday** | `Expected report missing` | `yesterday` | `/portal/reports/daily` | `projects.services._report_expectation` |
| medium | Deadline approaching with work remaining | `in_progress`, `target_date` present, `0 ≤ days_remaining ≤ 15`, progress `< 75 %` or `null` | `Deadline approaching with work remaining` | `target_date` | `/portal/projects/<id>` | `overdue_map` + `progress_map` |
| low | Target date missing | `in_progress` with no `target_date` | `Target date missing` | `null` | `/portal/projects/<id>` | project row |
| low | Work on hold | `status == on_hold` | `Work on hold` | `null` | `/portal/projects/<id>` | project row |

---

## GET `/analytics/reporting/`

Response: `range`, `generated_at`, `coverage`, `workflow`, `division_table`,
`sse_performance`.

### `coverage` (heatmap)

| Aspect | Behaviour |
| --- | --- |
| `dates` | every day in `[from, to]`, **never a future date** |
| `divisions` | one row per division in scope (named division, else all five) |
| expected (provisional rule) | `in_progress` projects of that division with `start_date ≤ day` (or `start_date` null) **and** `actual_completion_date ≥ day` (or null) |
| `expected` | count of those projects |
| `submitted` | expected projects with a report in `REPORTED_STATUSES` that day (`returned` does **not** count as filed) |
| `verified` | expected projects with a `VERIFIED_STATUSES` report that day |
| `returned` | expected projects with a `returned` report that day |
| `missing` | `max(expected − submitted, 0)` |
| `note` | always returned: *"Provisional coverage: expected counts use currently in-progress projects and their start dates."* |

Cell `state` precedence (first match wins):

| Order | State | Condition |
| --- | --- | --- |
| 1 | `none` | `expected == 0` (nothing was expected that day) |
| 2 | `missing` | `submitted == 0` |
| 3 | `complete` | `verified ≥ expected` |
| 4 | `pending` | `submitted ≥ expected` (filed, not all verified yet) |
| 5 | `partial` | otherwise (some filed, not all) |

### `workflow`

| Field | Definition |
| --- | --- |
| `current_status[]` | counts of **all** reports in scope with `reporting_date ∈ dates` (drafts included), keyed `draft / submitted / reviewed / returned`; `approved` is merged into `reviewed` and never shown twice; order follows `REPORT_STATUSES` minus `approved` |
| `waiting.pending_total` | all `submitted` reports in scope, **any** reporting date |
| `waiting.over_24h` / `over_48h` | age **> 24 h** / **> 48 h** |
| `waiting.oldest_hours`, `oldest_at` | age and timestamp of the oldest waiting report, or `null` when the queue is empty |
| age reference | `submitted_at`; when `submitted_at` is null, `reporting_date + 1 day` at 00:00 Asia/Kolkata (`_effective_submitted_at`) |
| `in_range` | `{submitted, verified, returned}` restricted to `dates`; `verified = reviewed + approved`; drafts excluded — the three values sum to the non-draft in-range total |

### `division_table`

One row per division in scope:

| Column | Definition | Period |
| --- | --- | --- |
| `expected_yesterday` | `in_progress` projects expected to file for yesterday | yesterday |
| `submitted_yesterday` | those with a `REPORTED` report for yesterday | yesterday |
| `pending` | `submitted` reports in scope | **all time** |
| `verified_in_range` | `reviewed + approved` reports | range |
| `returned_in_range` | `returned` reports | range |

### `sse_performance`

- **Empty unless a division is in scope** — a zone-wide request (no
  `division`) returns `[]` and the panel is hidden.
- One row per active SSE role grant in that division: `profile_id`, `name`,
  `employee_code`.
- Attribution is by **`submitted_by`** (the submitting user's employee
  profile), not by project ownership.
- `projects` = the engineer's active `ProjectAssignment` count; report
  counts are restricted to assigned projects **∩** the caller's visible set.
- `submitted_in_range` / `verified_in_range` / `returned_in_range` by
  `reporting_date` in range; `pending` = all-time `submitted`; 
  `latest_submission` = latest reporting date among pending, else `null`.
- **Caveat:** a database constraint allows **one report per project per
  date**, so these are report counts — there are deliberately **no rankings
  and no percentages**.

---

## GET `/analytics/projects/`

Response: `range`, `generated_at`, `portfolio_by_division`, `categories`,
`milestones`, `manpower`.

### `portfolio_by_division`

One row per division in scope (`id`, `name`, `code`) with six counts —
`completed`, `in_progress`, `overdue`, `planned`, `on_hold`, `cancelled` —
computed with the **same `_donut_bucket` precedence and the same `to` date**
as `status_donut`. **Reconciliation guarantee** (checked by
`test_portfolio_reconciles_with_the_status_donut`): for every division row,
the six counts sum to that division's project total, and summed across rows
each bucket equals the donut count — the only permitted difference is
projects whose division is headquarters, which is never a portfolio row
while still being counted by the zone-wide donut.

### `categories`

One row per `project.category` present in the population, sorted by
descending `total`, then key:

| Field | Definition |
| --- | --- |
| `key`, `label` | vocabulary key and display label |
| `total` | projects in the category (after filters) |
| `active` | `status == in_progress` |
| `completed` | `status == completed` |
| `overdue` | donut bucket `overdue` at `to` (same precedence as the donut) |
| `progress` | `mean_indicative` over the category's projects (`null` entries skipped); `null` when none measurable |

### `milestones`

Three lists, each capped at **10** rows and sorted by `days_remaining`
ascending. Row fields: `id`, `project_code`, `project_name`,
`division_code`, `target_date`, `days_remaining`, `progress`, `status`,
`status_label`.

| List | Membership |
| --- | --- |
| `overdue` | `overdue_map` true (target date passed as of today, not completed/cancelled) |
| `next_30` | `0 < days_remaining ≤ 30` and status not `completed`/`cancelled` |
| `missing_target` | `target_date` is null **and** `status == in_progress` |

### `manpower`

| Aspect | Behaviour |
| --- | --- |
| `trend` | one `{date, total}` per day in `[from, to]`; `total` = Σ `manpower` over `DailyProgressEntry` rows whose report is in `REPORTED_STATUSES`, has `reporting_date` in range and a non-null `manpower` |
| `by_division` | Σ of the same entries attributed to the project's division (all divisions in scope, `0` when nothing reported) |
| `note` | always returned: *"Activity-level deployments from reported entries — not unique workers."* — the figure counts **activity-level deployments**, not unique workers |

---

## Frontend

### Headquarters dashboard — `frontend/app/portal/headquarters/page.tsx`

`?tab=overview | reporting | projects` (default `overview`); each tab's
query is enabled only while that tab is active and keeps previous data while
refetching. `dashboard.view_zone` is required, otherwise an explanatory
empty state is shown.

| Tab | Endpoint | Panels / components |
| --- | --- | --- |
| **Overview** | `/analytics/overview/` | `MetricStrip` (6 of the 9 KPIs) · `HorizontalBars` division progress (sort: progress/division/delayed) · `InteractiveDonut` project status · `TrendChart` verified progress (7d/30d/90d chips write `range` to the URL) · "Needs attention" list (top 8) |
| **Reporting** | `/analytics/reporting/` | `ReportingHeatmap` coverage · workflow figures + status bar + `ChartLegend` · division reporting `DataTable` · SSE reporting activity `DataTable` (hidden when `sse_performance` is empty) |
| **Project analytics** | `/analytics/projects/` | `StackedBars` portfolio by division (count/percent toggle) · `HorizontalBars` categories · `DeadlineTimeline` milestones (7/15/30-day horizon chips) · "Missing target date" table (first 5) · `TrendChart` manpower · `HorizontalBars` manpower by division |

### Division page — `frontend/app/portal/divisions/[id]/page.tsx`

| Tab | Data source | Panels |
| --- | --- | --- |
| **Overview** (default, no `tab` param) | `/divisions/<id>/dashboard/` (+ `/analytics/reporting/` for the "Verified (range)" box, fixed `range=30d`) | `StatBoxes`, review queue, `HorizontalBars` project performance, `InteractiveDonut` **status distribution** (plain status counts — *not* the precedence buckets), project register, assigned SSEs |
| **Analytics** (`?tab=analytics`) | `/analytics/overview/` (range chips 7d/30d/90d), `/analytics/reporting/` (`30d`), `/analytics/projects/` (`30d`) | `StatBoxes` (pending now / waiting > 48 h / verified / returned) · `TrendChart` verified progress · `TrendChart` manpower · `DeadlineTimeline` · `ReportingHeatmap` · SSE activity table · "Delayed & approaching" table |

### My workspace — `frontend/app/portal/my-workspace/page.tsx`

SSE sessions get `StatBoxes` (Assigned projects, Drafts, Returned, Missing
today) and a **Reporting history** month calendar: a 7-column grid fed by
`GET /reports/daily/?mine=1&date_from=&date_to=` with one status dot per
filed day; filed days link to the entry sheet for that project/date, future
days are dimmed and inert.

### Daily entry sheet — `frontend/app/portal/reports/daily/entry/page.tsx`

Spreadsheet grid columns: **Sl. · Work activity · Unit · Total scope ·
Previous · Pending · Today · Manpower · Cumulative · Balance · Completion ·
Remarks**. `Previous` is verified progress strictly before the date,
`Pending` is `REPORTED − VERIFIED` (submitted, unverified, shown in amber
with a tooltip), and Cumulative/Balance/Completion recompute live as rows
are edited.

### Drill-down targets

| Source | Target |
| --- | --- |
| Overview KPI · Total projects | `/portal/projects` |
| Overview KPI · In progress / Completed | `/portal/projects?status=in_progress` / `?status=completed` |
| Overview KPI · Delayed | `/portal/projects?overdue=1` |
| Overview KPI · Pending verification | `/portal/reports?tab=pending` |
| Overview KPI · Verified progress | no link (tooltip explains the metric) |
| Donut segment `completed`/`in_progress`/`on_hold`/`planned`/`cancelled` | `/portal/projects?status=<key>` |
| Donut segment `overdue` | `/portal/projects?overdue=1` |
| Division bar (division progress) | `/portal/divisions/<id>` |
| Trend point (verified progress) | `/portal/reports/daily?date_from=<date>&date_to=<date>` (+ `&division=<id>` on the division page) |
| Attention row | the row's own `link` (table above) |
| Heatmap cell | `/portal/reports/daily?date_from=<date>&date_to=<date>&division=<division id>` |
| Division reporting table row | `/portal/divisions/<id>` |
| Portfolio stacked-bar segment | `/portal/divisions/<id>` |
| Category bar | `/portal/projects?category=<key>` |
| Milestone timeline item / missing-target row | `/portal/projects/<id>` |
| Manpower-by-division bar | `/portal/divisions/<id>` |
| Division Overview · performance bar | `/portal/projects/<id>` |
| Division Overview · status donut segment | `/portal/projects?division=<id>&status=<key>` (`overdue` → `/portal/projects?division=<id>&overdue=1`) |
| SSE calendar day (filed) | `/portal/reports/daily/entry?project=<id>&date=<iso>` |
| Division Analytics · delayed table project | `/portal/projects/<id>` |

### `DashboardFilters` (`frontend/components/shared/DashboardFilters.tsx`)

URL-driven filter row used by the headquarters dashboard (the division page
keeps local `Toolbar`/`SelectControl` state instead).

| URL param | Control | Notes |
| --- | --- | --- |
| `range` | range select | `today, yesterday, last7, last30, last90, this_month, last_month, this_quarter, fy (Financial year Apr–Mar), custom` — default `last30` |
| `from`, `to` | date inputs | shown when `range=custom` (or when either bound is present); editing either switches `range` to `custom` |
| `division` | select | options come from `useDivisions()` with `unit_type !== "headquarters"` removed; empty string = all |
| `project` | select | options are re-fetched for the selected division (dependent dropdown) |
| `category`, `status` | selects | vocabularies from `/settings/options/` |

Behaviour: all state lives in the query string, so back/forward, refresh and
shared links keep working; `router.replace` (no history entry, no scroll).
A dimension select renders only when the page enables it **and** supplies
options (an empty select would be a dead control). Each active dimension
gets a removable chip; **Reset** clears every param; an **Export** control
renders from `exportHref` (link) or `onExport` (callback — the HQ dashboard
uses the callback). `onStateChange` fires on mount and on every URL change.

### CSV export (HQ dashboard, per tab)

Built client-side (`downloadCsv`, filename `hq-dashboard-<tab>-<from>-<to>.csv`):

| Tab | Contents |
| --- | --- |
| Overview | block 1: division progress — Division, Code, Progress %, Measurable projects, Delayed projects, Total projects, Latest report; block 2: attention — Severity, Project, Project name, Division, Issue, Date, Status, Progress % |
| Reporting | division table — Division, Code, Expected yesterday, Submitted yesterday, Pending, Verified (range), Returned (range) (the header row lists six labels and omits "Code"; data rows carry the code second) |
| Project analytics | block 1: portfolio — Division, Code, Completed, In progress, Overdue, Planned, On hold, Cancelled; block 2: categories — Category, Total, Active, Completed, Overdue, Progress % |

Empty payloads export nothing (the handler returns before writing a file).

---

## Consistency guarantees

- **One engine:** `verified_progress`, `division_progress.progress`,
  `trend`, `categories.progress`, coverage `verified`, `*_in_range.verified`
  and `milestones.*.progress` all flow through `apps/core/progress.py` +
  `project_services.mean_indicative` — the same helpers used by the HQ and
  division dashboards, the project page, the weekly report and the Excel
  export. Analytics cannot disagree with those screens.
- **Same donut math twice:** `status_donut` and `portfolio_by_division` share
  `_donut_bucket`, so their counts reconcile by construction.
- **Where counts differ, the period is labelled:** `pending_verification`
  and division/SSE `pending` are all-time; `verified_dprs_in_range`,
  `*_in_range`, coverage and trend are range-bound; `delayed` is "as of
  today" while the donut's `overdue` is "as of `to`". Column headers and
  panel subtitles always say *(range)* / *yesterday* where relevant.

## Limitations

- **No historical project-status snapshots.** Statuses are current; a
  project that changed state last week is counted by today's status in every
  period view.
- **The trend is a reconstruction** from the currently verified record set
  (label says so on the chart) — it is not what a past dashboard showed, and
  pending/returned reports never move the line.
- **The coverage "expected" rule is provisional** (in-progress projects with
  a start date), surfaced verbatim as `coverage.note`.
- **Verification turnaround is not shown** — there is no `verified_at`
  timestamp, so lead time from submit to verify cannot be computed.
- **Waiting ages use `submitted_at`** (fallback `reporting_date + 1 day`),
  never a review timestamp.
- `sse_performance` needs a division scope; zone-wide requests return `[]`.

## Demo data

`seed_demo` (`backend/apps/core/management/commands/seed_demo.py`) makes the
analytics meaningful out of the box:

- **In-progress projects carry a 58-day reporting history** (`first_offset` 0
  → `last_offset` 58) so the trend and coverage heatmap have depth;
  completed and on-hold projects keep the original 29-day window. One day
  per week is skipped, one third of in-progress projects skip today, and two
  named projects deliberately miss yesterday (to exercise the "Expected
  report missing" attention rule).
- **Historical `submitted_at` is stamped at 18:00** on the report's own
  reporting date (Asia/Kolkata) for `submitted`/`reviewed` rows, so review
  queue ages are deterministic instead of "seconds after seeding".
- `python manage.py normalize_demo_timestamps` rewrites older demo rows the
  same way — **dry run by default, `--apply` to write**; only
  `is_demo_data=True` rows are touched and the operation is idempotent.
