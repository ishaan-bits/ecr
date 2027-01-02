# Excel Import — upload, auto-extract, validate, confirm

The department fills a Daily/Weekly Progress workbook in Excel. This feature
lets an authorised officer upload the `.xlsx` file, review everything the
system extracted, fix problems on screen, and confirm — daily reports are then
created for the selected dates, either as drafts or straight into the Deputy
CSTE's review queue. Nothing is written until the final confirm step.

The flow lives at **`/portal/reports/excel`** (Reports module → *Upload Excel*,
also linked from My Workspace, the daily entry sheet and project detail).

## Flow

1. **Upload** — choose an `.xlsx` workbook (max 3 MB). The first worksheet
   whose name starts with `DPR` is read; a workbook without one is rejected.
   Nothing is written yet; a preview batch is stored (expires after 24 hours).
2. **Review** — the extracted period, project, rows, quantities, manpower and
   every issue are shown. Correct rows inline (scope, opening, D1–D7 values,
   remarks, activity match, duplicate decisions); changes save automatically
   via `PATCH`. Resolve blocking issues, pick the reporting days to import
   (only days with values are offered), choose how duplicates/conflicts are
   treated, and — where permitted — tick *Initialize opening balances* for
   activities that have none yet.
3. **Confirm** — two actions, both sending the same payload with a different
   `submit` flag:
   - **Save as drafts** (`{submit: false}`) — one draft `DailyProgressReport`
     per selected date; the SSE submits them later from *My reports*.
   - **Submit for review** (`{submit: true}`) — the reports are created
     directly in status `submitted` (**Pending review**) and land in the
     Deputy CSTE's review queue. **There is no automatic verification**; a
     Deputy must still verify or return each one.

   Confirm is idempotent — repeating it returns the stored result — and the
   batch becomes read-only history.

*Cancelling* (`DELETE`) drops a batch that was never confirmed; uploaded rows
are discarded and nothing is written.

## Workbook format

| Rule | Detail |
| --- | --- |
| Extension | `.xlsx` only — `.xls` and `.xlsm` are rejected |
| Size | ≤ 3 MB (`EXCEL_IMPORT_MAX_BYTES`) |
| Worksheet | first sheet named `DPR*` (e.g. `DPR (DES-SPP)`) |
| Template | `abs_weekly_v1` — the ABS Daily/Weekly Work Progress layout |
| Heading row | `Daily/Weekly Work Progress of ABS (DES-SPP) Upto <date>` (project identifier + reference date) |
| Header row | labels `Sl No.` / `item` / `total scope` … with a merged week cell |
| Day row | `D1 … D7` over the seven day columns, `Total` at the end |
| Data rows | serial, description, total scope, opening cumulative, D1–D7, remarks |
| Manpower block | daily category counts (skilled / unskilled etc.) below the grid |
| Agency block | field values (agency name, supervisors, constraints) |

Detection is deterministic — no heuristics beyond the layout rules above; a
workbook that does not match any registered template is rejected with
`unsupported_template`. Blank cells never erase existing data. Formula
results are read as cached values; formulas are never evaluated.

## API — `/api/v1/reports/excel/`

| Method | Path | Notes |
| --- | --- | --- |
| POST | `/preview/` | multipart `file` (optional `project_id`) → **201** full preview payload; creates an `awaiting_review` batch |
| GET | `/` | import history for the caller (`?limit=`, max 200): own uploads, plus scoped batches when the caller has `excel_import.view_scoped_history` |
| GET | `/​<id>/` | live preview payload, or `{batch, reports, readonly: true}` once imported/cancelled |
| PATCH | `/​<id>/` | corrections object (below) → re-validated **full preview**; sets status back to `awaiting_review` |
| POST | `/​<id>/confirm/` | `{initialize_opening?, allow_over_completion?, submit?, corrections?}` → commits; **200** with created reports. `submit: true` creates them as `submitted` (Deputy CSTE queue); `false`/omitted creates drafts |
| DELETE | `/​<id>/` | cancel a batch that was never confirmed (owner only) |

Errors follow the API convention: `{error, detail, fields?}`. An
out-of-jurisdiction project returns **404** (`project_not_found`) — the same
response as a missing batch, so scope is never leaked. Other rejections are
**400**. Confirm with blocking issues returns 400 `validation_failed` with
`fields.issues`.

### PATCH corrections payload

Applied top-down; only the provided keys change:

```jsonc
{
  "project_id": 12,                        // pick among project candidates
  "selected_dates": ["2025-11-17", ...],   // days to import on confirm
  "initialize_opening": false,
  "conflict_resolutions": { "…key…": "keep_existing" },   // or "" to undo
  "rows": {
    "…row_id…": {
      "include": true,
      "duplicate_resolution": "",          // "", "use", "ignore", "map"
      "activity_id": 45,                   // map to a project activity
      "total_scope": 35,
      "opening_cumulative": 28.275,
      "remarks": "…",
      "daily": { "0": 0.26, "1": null }    // 0-based day keys; null = blank
    }
  },
  "agency": { "agency_name": "…" },
  "manpower": { "Skilled": { "0": 2, "1": null } }
}
```

Totals are always recomputed server-side from opening + day values — client
summaries are never trusted.

## Permissions

Enforced in the service layer so every entry point sees the same rules. The
codes are granted by the three active roles (`accounts.0007`):

| Code | Grants | Held by |
| --- | --- | --- |
| `excel_import.upload` | upload a workbook | SSE |
| `excel_import.preview` | read/patch review batches | SSE |
| `excel_import.confirm` | commit the import | SSE |
| `excel_import.view_own_history` | list own batches | SSE |
| `excel_import.initialize_opening_balance` | set opening balances at import | Deputy CSTE |
| `excel_import.view_scoped_history` | list batches for visible projects | CSTE, Deputy CSTE |

Jurisdiction is evaluated per project — a workbook matching a project outside
the caller's scope behaves as not found (404 `project_not_found`), the same
response as a missing batch, so scope is never leaked. An SSE therefore sees
upload → review → confirm only for assigned projects, and never the
*Initialize opening balances* option; CSTE and Deputy CSTE use the history list
for monitoring.

## Validation

Issues are listed with severity, a stable code, the affected row, and a hint:

| Severity | Code | Meaning |
| --- | --- | --- |
| error | `project_unmatched` / `project_ambiguous` | workbook could not be pinned to one project |
| error | `activity_unmatched` | row not mapped — pick an activity, enter scope, or exclude the row |
| error | `scope_unresolved` | total scope missing and no activity match to inherit it |
| error | `duplicate_unresolved` | duplicate row needs use/ignore/map decision |
| error | `unit_mismatch` | row's unit contradicts the matched activity (or is unknown with no match) |
| error | `over_completion` | opening + period would exceed the activity scope |
| error | `missing_period` | no reporting period could be extracted |
| error | `opening_initialization_denied` | initialize requested without permission |
| warning | `opening_mismatch` | opening cumulative differs from the activity's stored value |
| warning | `opening_initialization` | opening would be created by this import |
| warning | `day_not_reported` | a selected day has no value |
| info | heading/reference date notices | e.g. `Upto` date outside the extracted week — week wins |

Additional cross-row issues: `same_activity_conflict` (two rows map to one
activity) and `report_conflict` (a report already exists for a date and is
kept unless you resolve the conflict). Conflicts with existing daily reports
offer `keep_existing` — the uploaded value is then not written for that
day/activity.

**No silent writes:** confirm is blocked while any error-level issue
remains; warnings are shown but do not block.

## Data written on confirm

- One `DailyProgressReport` per selected date × project — `draft` after
  **Save as drafts**, `submitted` (Pending review) after **Submit for review** —
  with `DailyProgressEntry` rows for included, mapped activities.
- Quantities: `opening + Σ(days)` respects the workbook; blanks stay null.
- Manpower categories and agency fields are recorded when present.
- With `initialize_opening`: activities without an opening balance receive
  the workbook's opening cumulative (permission required).
- Reports created with `submit: true` are stamped `submitted_by` /
  `submitted_at` and immediately visible in the Deputy CSTE review queue; they
  still require an explicit verify or return.
- The batch stores `linked_report_ids`, counts, and an audit entry; status →
  `imported`, payload (raw extract) is dropped.

## Limits and safety

- Files are parsed in memory (`BytesIO`); no temp files are ever written and
  nothing is stored on disk.
- Uploads are capped at 3 MB / 4 MB request body; previews expire after
  `EXCEL_IMPORT_PREVIEW_TTL_HOURS` (24) and are marked expired on read.
- Verified/finalised reports are never overwritten; existing draft reports
  for a date are handled through conflict resolution, not clobbered.
- Registered templates live in `apps/reporting/imports/templates/`; a new
  departmental format is added by registering a module exposing
  `detect_template` + `parse` — no endpoint changes needed.

## Code map

| Area | Module |
| --- | --- |
| HTTP endpoints | `backend/apps/reporting/excel_views.py` |
| Orchestration, corrections, confirm | `backend/apps/reporting/imports/services.py` |
| Template (detect + parse) | `backend/apps/reporting/imports/templates/abs_weekly_v1.py` |
| Activity matching | `backend/apps/reporting/imports/matching.py` |
| Validation rules | `backend/apps/reporting/imports/validation.py` |
| Duplicate/conflict analysis | `backend/apps/reporting/imports/reconciliation.py` |
| Models | `reporting.ExcelImportBatch`, `reporting.ExcelActivityMapping`, `ProjectActivity.manpower_categories` |
| Tests | `backend/tests/test_excel_import.py` |
| UI | `frontend/app/portal/reports/excel/`, `frontend/components/excel/` |
