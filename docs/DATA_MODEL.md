# Data Model

SQLite database created by `manage.py migrate`; seeded by
`manage.py seed_demo`. All timestamps come from `TimeStampedModel`
(`created_at`, `updated_at`); records created by the seed command carry
`is_demo_data = true`.

## Entity relationship overview

```
OrganisationUnit ─┬─ parent (self) ─── zone → HQ → 5 divisions → sections
                  ├─ projects (Project.division / responsible_unit)
                  └─ employees (EmployeeProfile.unit)

EmployeeProfile ─┬─ user (OneToOne, nullable)
                 ├─ designation, admin/functional managers (self)
                 └─ UserRoleAssignment → ApplicationRole → RolePermission

Contractor ──────── projects, daily reports

Project ─────────┬─ activities (ProjectActivity, unique per project+code)
                 ├─ daily_reports (DailyProgressReport, unique per date)
                 └─ audit entries (AuditEntry.project)

ProjectActivity ─┬─ unit (UnitOfMeasure, PROTECT)
                 └─ daily_entries (DailyProgressEntry)

DailyProgressReport ── entries (DailyProgressEntry, unique per report+activity)

ExcelImportBatch ── project, uploaded_by, linked_report_ids (JSON)
ExcelActivityMapping ── batch + source row (unique), activity FK
```

## Entities

### organisation.OrganisationUnit
| Field | Notes |
| --- | --- |
| `name`, `code` (unique) | e.g. "Sonpur Division" / `SONPUR` |
| `unit_type` | `zone` \| `headquarters` \| `division` \| `construction` \| `project_unit` \| `section` \| `site` |
| `parent` | self FK, `SET_NULL` — tree rendered by `/organisation/hierarchy/` |
| `order`, `is_active` | display order |

Seeded: zone → headquarters → five divisions (Danapur, Dhanbad, Sonpur,
Samastipur, DDU) plus HQ project unit.

### organisation.Designation
`name`, `abbreviation`, `level` (`zonal`/`divisional`/`field`/`other`),
`order`, `is_active`.

### organisation.EmployeeProfile
| Field | Notes |
| --- | --- |
| `user` | OneToOne → `auth.User`, nullable (directory rows without login) |
| `display_name`, `employee_code` | |
| `role` | display mirror of the primary assignment; new accounts use `cste` \| `deputy_cste` \| `sse` (choices set by `organisation.0003`), default still `viewer` for legacy directory rows. Never an access grant |
| `designation`, `unit`, `section` | posting metadata, separate from authority |
| `email`, `phone`, `must_change_password` | contact and first-sign-in state; nonblank employee codes must be unique |
| `admin_manager`, `functional_manager` | self FKs (reporting lines) |
| `is_active` | inactive profiles cannot authenticate |

### accounts (Django `auth.User` + profile)
- `ApplicationRole` stores enabled software roles. `RolePermission` links a unique permission code to a role. Three roles are active — `cste` (zone), `deputy_cste` (division), `sse` (assigned records); the nine legacy roles are deactivated by `accounts.0007_three_tier_roles` and retained for history.
- `UserRoleAssignment` joins profile, role and jurisdiction (unit or project when required), dates, primary/active state and assigning user. Closed assignments remain available for history. The current selection lives in the server session.
- `ProjectAssignment` maintains a dated employee/project responsibility, unique per pair. For an SSE this is the `assigned_records` link: the grant names the division, and each `ProjectAssignment` row (role label = the SSE role) names one project the SSE may record against. Re-assigning projects merges into the existing grant rather than duplicating it. See [Access control](ACCESS_CONTROL.md).
- Migration order: `organisation.0002`–`0003`, `accounts.0001`–`0007` and `reporting.0001`–`0004`. Existing projects, activities, reports and entries are retained. Old synthetic shared-login fixtures are retired.

### contractors.Contractor
`agency_name`, `agency_code`, `contact_person`, `contact_info`,
`specialties`, `is_active`, `remarks`.

### projects.UnitOfMeasure
`code`, `name`, `symbol`, `precision` (decimal places for entry), `order`.
Quantities are only ever aggregated **within** a unit.

### projects.Project
| Field | Notes |
| --- | --- |
| `project_code` (unique), `project_name` | e.g. `ECR-SEE-ABS-001` |
| `category` | `ABS`, `EI`, `KAVACH`, `OFC`, `TELECOM`, `SIGNAL_UP`, `MAINT`, `OTHER` |
| `division` | FK → OrganisationUnit (HQ projects point at the headquarters unit) |
| `responsible_unit`, `section_name` | optional assignment |
| `contractor` | FK, nullable, `SET_NULL` |
| `railway_site_supervisor`, `agency_site_supervisor` | names as in the DPR format |
| `responsible_officer` | FK → EmployeeProfile, nullable |
| `start_date`, `target_date`, `actual_completion_date` | `target_date` null ⇒ never overdue |
| `status` | `planned` \| `in_progress` \| `on_hold` \| `completed` \| `cancelled` |
| `priority` | `low` \| `medium` \| `high` \| `critical` |
| `remarks` | |
| `is_overdue` (property) | delegated to the progress engine |

### projects.ProjectActivity
| Field | Notes |
| --- | --- |
| `project` | FK, CASCADE |
| `activity_code` | unique per project; `activity_name`, `activity_category`, `description` |
| `unit` | FK → UnitOfMeasure (PROTECT) |
| `total_quantity` | planned scope (decimal 14,3) |
| `opening_completed` | work done before digital reporting |
| `opening_reference_date` | opening balance applies from this date onward |
| `target_date`, `actual_completion_date` | |
| `status` | `not_started` \| `in_progress` \| `completed` \| `on_hold` \| `cancelled` |
| `display_order`, `remarks`, `is_active` | inactive activities disappear from entry sheets |

### reporting.DailyProgressReport
| Field | Notes |
| --- | --- |
| `project` + `reporting_date` | **unique together** — one report per project per day |
| `submitted_by` | FK → User, `SET_NULL` |
| `railway_site_supervisor`, `agency_site_supervisor` | defaults from project |
| `contractor` | FK, nullable |
| `general_remarks`, `constraints` | free text |
| `status` | `draft` \| `submitted` \| `reviewed` \| `returned` \| `approved` (historical only). Display labels (`reporting.0004`, `StatusBadge`): Draft · Pending review · Verified · Returned for correction · Verified |
| `reviewer_remark` | most recent correction reason (1–400 chars, mandatory on return); transitions recorded in audit history |
| `submitted_at` | set on submit |
| `is_editable` | true only for `draft` and `returned` |

**Verified vs reported:** official totals (dashboards, weekly report, exports,
`latest_report_date`) count only `reviewed` and `approved` — the
`VERIFIED_STATUSES` policy in `apps/core/progress.py`. `submitted` is added
only for operational previews (`REPORTED_STATUSES`): over-completion
validation, Excel reconciliation/opening, report expectation and manpower.
Drafts and returned reports never contribute. There is no approval stage, so
no endpoint can set `approved` any more.

### reporting.DailyProgressEntry
| Field | Notes |
| --- | --- |
| `report` + `activity` | **unique together** |
| `quantity_completed` | decimal 14,3; **null = not reported**, `0` = explicitly no progress today |
| `manpower` | positive integer deployed on that activity that day |
| `remarks` | ≤ 500 chars |

### reporting.ReportTemplate / ReportField
Configuration point for departmental report formats (code, name, version,
frequency, applicable categories) with per-field definitions
(`field_key`, `label`, `data_type`, `required`, `unit`, `validation_rules`
JSON). Phase 1 uses a single daily/weekly physical-progress template; new
formats can be registered without touching the progress records.

### reporting.ExcelImportBatch
| Field | Notes |
| --- | --- |
| `original_filename`, `worksheet_name` | as uploaded; the workbook itself is never stored on disk |
| `uploaded_by` | FK → User, `SET_NULL` |
| `project` | FK → Project, nullable until matched/selected |
| `status` | `awaiting_review` \| `imported` \| `cancelled` \| `expired` |
| `reporting_start`, `reporting_end` | extracted week (dates, nullable) |
| `payload` | JSON extract (rows, days, manpower, agency, corrections) — dropped on cancel/import |
| `linked_report_ids` | JSON list of DailyProgressReport IDs created on confirm |
| `imported_rows`, `warning_count`, `error_count`, `confirmed_at` | outcome snapshot |
| `uploaded_at` | review drafts expire after `EXCEL_IMPORT_PREVIEW_TTL_HOURS` (24 h) |

Created by `POST /reports/excel/preview/`; see [Excel Import](EXCEL_IMPORT.md).

### reporting.ExcelActivityMapping
`batch` + `source_row` (unique) → optional `activity` FK, `resolution`
(`auto`/`manual`/`excluded`), `duplicate_resolution`. Remembers how each
uploaded row was mapped so re-opens and confirm reuse the same decisions.

### projects.ProjectActivity.manpower_categories
JSON list of category labels (e.g. `["Skilled", "Unskilled"]`) on the
activity — vocabulary for the manpower block captured by Excel import.

### projects.AuditEntry
`actor` (display snapshot), `action`, `entity_type`, `entity_id`, `project` (nullable), `summary`, `created_at`.
Written by `log_audit` for every create/update/transition; rendered by the
Activity History screen and `/monitoring/history/`.

## Progress derivation (not stored)

All progress figures are computed on read by `apps/core/progress.py`:

- status policy — `VERIFIED_STATUSES = (reviewed, approved)` for official
  totals, `REPORTED_STATUSES = (submitted, reviewed, approved)` for
  operational previews (a report is in exactly one status, so nothing is
  double counted)
- `opening_before(date)` — opening balance from `opening_reference_date`
- `progress_before(activity, date)` — opening + eligible entries `< date`
- `weekly report` — opening before the period + entries inside the period
- `indicative project %` — unweighted mean of activity completion, capped at
  100 % per activity
- over-completion is allowed only with an explicit confirmation flag and is
  reported back per activity in the API validation error
