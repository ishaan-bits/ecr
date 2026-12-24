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
                 └─ role + unit  →  access scope

Contractor ──────── projects, daily reports

Project ─────────┬─ activities (ProjectActivity, unique per project+code)
                 ├─ daily_reports (DailyProgressReport, unique per date)
                 └─ audit entries (AuditEntry.project)

ProjectActivity ─┬─ unit (UnitOfMeasure, PROTECT)
                 └─ daily_entries (DailyProgressEntry)

DailyProgressReport ── entries (DailyProgressEntry, unique per report+activity)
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
| `role` | one of the seven application roles (see below) |
| `designation`, `unit` | FK, nullable; `unit` drives scope for divisional roles |
| `admin_manager`, `functional_manager` | self FKs (reporting lines) |
| `is_active` | inactive profiles cannot authenticate |

### accounts (Django `auth.User` + profile)
- Roles live on `EmployeeProfile`, not on `User`.
- Token auth: `rest_framework.authtoken`.
- `role_of(request)` resolves the effective role (anonymous → viewer when
  `DEMO_MODE`); `scope_of(request)` returns the restricting division id for
  non-HQ roles.

| Role | Scope | Write |
| --- | --- | --- |
| `system_admin` | zone | yes (+ administration) |
| `hq_executive` | zone | no (review/oversight) |
| `hq_officer` | zone | yes |
| `divisional_officer` | own division | yes |
| `project_officer` | own division | yes |
| `field_engineer` | own division | yes |
| `viewer` | zone (read-only) | no |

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
| `status` | `draft` \| `submitted` \| `reviewed` \| `returned` |
| `submitted_at` | set on submit |
| `is_editable` | true only for `draft` and `returned` |

Only `submitted` and `reviewed` reports contribute to progress figures.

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

### projects.AuditEntry
`actor` (nullable user), `action` (`created`/`updated`/`submitted`/…),
`object_type`, `object_id`, `project` (nullable), `summary`, `timestamp`.
Written by `log_audit` for every create/update/transition; rendered by the
Activity History screen and `/monitoring/history/`.

## Progress derivation (not stored)

All progress figures are computed on read by `apps/core/progress.py`:

- `opening_before(date)` — opening balance from `opening_reference_date`
- `progress_before(activity, date)` — opening + eligible entries `< date`
- `weekly report` — opening before the period + entries inside the period
- `indicative project %` — unweighted mean of activity completion, capped at
  100 % per activity
- over-completion is allowed only with an explicit confirmation flag and is
  reported back per activity in the API validation error
