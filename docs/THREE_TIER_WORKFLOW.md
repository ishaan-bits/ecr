# Three-tier reporting workflow — CSTE · Deputy CSTE · SSE

> **Scope note.** The CSTE / Deputy CSTE / SSE arrangement described here is a
> **stakeholder-defined application requirement for this system, not a claim
> about official Indian Railways organisational policy.** Titles, reporting
> lines and authorities are demonstration definitions that the department
> confirmed for this prototype; confirm them internally before use with real
> records.

## Hierarchy

```
CSTE  (zone scope)                     Chief Signal and Telecommunication Engineer
 │     monitoring + departmental administration; no report approval
 │
 ├── Deputy CSTE  (one division)       Deputy Chief Signal and Telecommunication Engineer
 │     │     verifies / returns DPRs; manages divisional projects and SSEs
 │     │
 │     ├── SSE  (assigned projects)    Senior Section Engineer
 │     │     enters, corrects and submits daily progress + Excel uploads
 │     ├── SSE  (assigned projects)
 │     │
 │     └── …one Deputy CSTE per division (Danapur, Dhanbad, Sonpur,
 │          Samastipur, DDU) with two seeded SSEs each
 │
 └── (other divisions, same shape)
```

Scopes are fixed per role: `cste` → `zone`, `deputy_cste` → `division`,
`sse` → `assigned_records` (division + one or more projects).

## Responsibilities

| Role | Does | Does not |
| --- | --- | --- |
| **CSTE** | Zonal monitoring (HQ dashboard, division list, division dashboards), project create/edit/archive/assign/update deadline, weekly generate + export, employee account creation and role assignment, permission matrix, settings, audit view | Verify, return or submit DPRs; no approval stage exists for this role |
| **Deputy CSTE** | Reviews the division's DPR queue: **verify** (final) or **return with a mandatory remark**; creates/edits divisional projects and activities, assigns personnel and deadlines; views scoped Excel history and holds opening-balance initialisation; assigns SSEs inside own division; weekly export | Verify own submissions; create/edit employee accounts; manage permissions or settings; submit DPRs |
| **SSE** | Views assigned projects, records daily progress on the spreadsheet entry sheet, saves drafts, submits for review, corrects returned reports, uploads/preview/confirms Excel workbooks, views own import history, records manpower, views weekly matrix | Verify or return any report; open the review queue; manage users, roles or permissions |

## Report flow

```
 SSE                          Deputy CSTE                    CSTE
 ───────────────────────────── ──────────────────────────── ─────────────────
 create draft
   │  edit (dpr.edit_own_draft)
   ├──────────────────────────► submit (own report only,
   │                             ≥1 quantity entered)
   │                                  │
   │                            status = "submitted"
   │                            label  = Pending review
   │                                  │
   │                            ┌─────┴──────┐
   │                            │            │
   │                     return (remark    review
   │                     1–400 chars)      (verify)
   │                            │            │
   │◄───────────────────────────┤            ▼
   │ status = "returned"        │     status = "reviewed"
   │ label = Returned for       │     label  = Verified   ← final
   │ correction                 │
   ▼                            │
 correct + resubmit ────────────┘   (loop until verified)

 approve / reopen  →  HTTP 400  "This workflow has no approval stage;
                                 verified reports are final."
```

Status labels shown in the UI (`DailyProgressReport.status` internal values are
unchanged):

| Internal value | Display label |
| --- | --- |
| `draft` | Draft |
| `submitted` | Pending review |
| `reviewed` | Verified |
| `approved` | Verified *(historical value only — no endpoint can set it)* |
| `returned` | Returned for correction |

## Verification rules

- Only a holder of `dpr.verify` — a Deputy CSTE with `division` scope on the
  report's project — can review.
- `review` moves `submitted` → `reviewed`. Verification is **final**: there is
  no second sign-off and no lock-breaking correction path in this prototype.
- **No self-verification:** the report's own submitter always receives 403 for
  `review` and `return`.
- `approve` and `reopen` are retained as endpoints for compatibility but
  always return **400** `invalid_transition` with
  `"This workflow has no approval stage; verified reports are final."`
- `POST /reports/daily/<id>/submit/` is restricted to the creator and refuses
  a report with no entered quantity (`400 empty_report`).

## Correction rules

- `return` moves `submitted` → `returned` and requires a `remark` of
  1–400 characters (`400 validation_error` otherwise). The remark is stored in
  `reviewer_remark` and shown to the SSE.
- Returned reports are **editable again** (`is_editable` is true for `draft`
  and `returned`) by their creator only, then resubmitted with `submit`.
- A returned report drops out of verified totals until it is verified again.
- Never edit a verified report in place to demonstrate a workflow — the
  history and progress figures depend on it staying immutable.

## Headquarters monitoring

- `/dashboard/headquarters/` → `metrics.pending_verification` counts submitted
  reports awaiting Deputy verification within the caller's scope; division rows
  carry `deputy_cste`, `sse_count` and `pending_reports`.
- `/divisions/` rows carry the same `deputy_cste` / `sse_count` /
  `pending_reports` staff fields.
- `/divisions/<id>/dashboard/` → `deputy_cste`, `sse_list`,
  `pending_review` (submitted reports, **oldest submission first** so the
  backlog is cleared FIFO, first 20), `returned_count`, `assigned_sse` per
  project row, `metrics.pending_verification`, and `recent_reports` filtered to
  **verified only** (`reviewed`/`approved`).
- `/dashboard/pending-actions/` → `awaiting_verification` (submitted reports
  the caller may verify, excluding the caller's own) — surfaced as the count
  pill on the Deputy CSTE sidebar's *Review reports* item.

The CSTE therefore **monitors** verification workload and verified progress;
it never performs the verification itself.

**Where those figures surface (tab structure):**

| Screen | Tabs | Contents |
| --- | --- | --- |
| `/portal/headquarters` (CSTE) | **Overview** · **Reporting** · **Project analytics** | Overview: KPI strip (incl. *Pending verification*), status donut, division progress, verified-progress trend, attention list. Reporting: coverage heatmap, workflow/waiting ages, division and SSE reporting tables. Project analytics: portfolio, categories, milestones, manpower |
| `/portal/divisions/<id>` (Deputy CSTE) | **Overview** (default) · **Analytics** | Overview: stat boxes, *Reports awaiting review* queue, performance bars, status donut, project register. Analytics: waiting/verified/returned boxes, trend, coverage heatmap, milestones, SSE activity |
| `/portal/my-workspace` (SSE) | — | stat boxes (Assigned projects, Drafts, Returned, Missing today) + reporting-history calendar |

Every verified figure on these screens follows the
[verified vs reported](#verified-vs-reported-progress) rules below; full
metric definitions are in [Analytics](ANALYTICS.md).

## Permission boundaries

Permission sets are declared once in `backend/apps/accounts/permissions.py`
(`DEFAULT_ROLES`) and installed by `accounts.0007_three_tier_roles`.

| Permission group | CSTE | Deputy CSTE | SSE |
| --- | :---: | :---: | :---: |
| Dashboard | `view_zone`, `view_division` | `view_division` | `view_personal` |
| Projects | view, create, edit, archive, assign personnel, update deadline, view progress | view, create, edit, assign personnel, update deadline, view progress | view, view progress |
| Activities | view, create, edit | view, create, edit | view |
| DPR | view, view history, export | view, **verify**, **return**, view history, export | view, create, edit own draft, **submit**, view history, export |
| Weekly | view, **generate**, export | view, export | view |
| Excel import | view scoped history | view scoped history, **initialize opening balance** | upload, preview, confirm, view own history |
| Manpower / contractors / audit | manpower view, contractors view, **audit view** | manpower view, contractors view | manpower record |
| Users & roles | view, create, edit, deactivate, reset password, roles view/assign, permissions manage, **settings manage** | view, roles assign | — |
| Report approval | **none** — no approval stage exists | **none** | **none** |

There are no raw permission codes in the UI: employees are created with
**Account type = CSTE | Deputy CSTE | SSE**, and the screens show only the
actions the effective role allows.

## Verified vs reported progress

`apps/core/progress.py` centralises two status sets:

| Set | Statuses | Used for |
| --- | --- | --- |
| `VERIFIED_STATUSES` | `reviewed`, `approved` | **All official totals** — HQ dashboard, division dashboards, weekly report, exports, `latest_report_date`, project indicative progress |
| `REPORTED_STATUSES` | `submitted`, `reviewed`, `approved` | Operational previews only — over-completion validation, Excel reconciliation/opening, report expectation, manpower |

`CONTRIBUTING_STATUSES` is an alias of `VERIFIED_STATUSES` for back-compat.

Entry-sheet rows (`GET /reports/daily/prepare/`) expose both:

- `previously_completed` — verified progress strictly before the reporting date;
- `pending_quantity` — `REPORTED − VERIFIED`, i.e. work already submitted and
  awaiting Deputy verification.

**Worked example** (an activity with a total scope of **171**):

| Step | Verified total (HQ / dashboards) | Pending (submitted, unverified) |
| --- | --- | --- |
| Opening balance + earlier verified reports | **106** | 0 |
| SSE records and submits **6.9** for today | **106** (unchanged) | 6.9 |
| Deputy CSTE returns it with a remark | **106** | 0 (returned drops out) |
| SSE corrects and resubmits 6.9 | **106** | 6.9 |
| Deputy CSTE verifies it | **112.9** | 0 |

Nothing submitted-but-unverified ever inflates a headquarters figure; the SSE
still sees the pending 6.9 on their entry sheet so they know what is in flight.

## Excel integration

- The workbook import flow is unchanged (upload → auto-extract → review →
  confirm); what changed is what confirm produces and who may use it.
- SSE holds `excel_import.upload` / `preview` / `confirm` /
  `view_own_history` for their assigned projects; Deputy CSTE holds
  `excel_import.view_scoped_history` and
  `excel_import.initialize_opening_balance`; CSTE holds
  `excel_import.view_scoped_history`.
- Confirm offers **Save as drafts** or **Submit for review**
  (`POST …/confirm/` with `{submit: true}`). `submit: true` creates the reports
  directly in `submitted` status, which places them in the Deputy CSTE's review
  queue — **there is no automatic verification**.
- Opening-balance initialisation at import requires
  `excel_import.initialize_opening_balance`, which SSEs do not hold.

## Related documents

- [Role matrix](ROLE_MATRIX.md) · [Access control](ACCESS_CONTROL.md) ·
  [Role migration](ROLE_MIGRATION.md)
- [API reference](API.md) (status labels and transitions) ·
  [Excel import](EXCEL_IMPORT.md) · [Assumptions](ASSUMPTIONS.md)
