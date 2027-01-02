# Assumptions and Design Decisions

Recorded so reviewers can see exactly what was assumed while building the
demonstration prototype.

## Source data

1. **The source workbook `DPR 22.11.2025.xlsx` is not committed.** It was
   later supplied locally and used to build the Excel import template
   (`abs_weekly_v1`, see [Excel Import](EXCEL_IMPORT.md)), but:
   - Seeded projects, activities, quantities and contractors are
     **synthetic demonstrations** loosely modelled on the departmental
     domain (ABS, EI, Kavach, OFC, telecom works).
   - The daily report entry sheet and weekly matrix follow the *structure*
     described in the project brief (project/date header, activity rows with
     total scope, opening, progress, manpower, remarks; weekly opening /
     daily columns / period total / cumulative / completion) rather than a
     pixel-perfect copy of the workbook.
   - The import parser is validated against the real file; other layouts
     are registered as additional templates rather than guessed.
2. **All identities are synthetic.** No real officer names, employee codes
   or contractor contacts are stored. Demo accounts use obvious
   `demo.*` usernames.
3. **Hierarchy** — zone → headquarters → five divisions (Danapur, Dhanbad,
   Sonpur, Samastipur, DDU) with HQ as the parent of divisions, per the
   brief. Deeper units (sections/sites) are modelled but only lightly seeded.

## Progress methodology

4. **Verified-progress policy:** official totals count only `reviewed` and
   `approved` daily reports (`VERIFIED_STATUSES`). Drafts, returned reports
   and submissions awaiting verification (`submitted`) are excluded from
   dashboards, weekly figures, exports and `latest_report_date`. `submitted`
   is added only for operational previews (`REPORTED_STATUSES`): over-completion
   validation, Excel reconciliation/opening, report expectation and manpower.
5. **Opening balance:** `opening_completed` is work completed before digital
   reporting. It is applied from `opening_reference_date` onward (from that
   date, opening + reports-after = cumulative). Entries dated before the
   reference date are not double-counted.
6. **Weekly windows:** weekly cumulative = opening balance *before the
   period* + eligible entries inside the period. Cumulative and completion
   percentages are derived from that, so weekly and daily figures agree.
7. **Indicative project progress** = **unweighted average** of per-activity
   completion percentages, each capped at 100 %, computed only over
   measurable activities (`total_quantity > 0`). It is explicitly labelled
   "indicative" in the UI and is **not** an official weighted measurement.
8. **Units are never summed across different units of measurement.**
   Quantities are grouped by unit; the weekly matrix and dashboards keep
   unit labels on every figure.
9. **Over-completion** (reporting more than remaining scope) is *not*
   silently capped. The API refuses the save unless the caller passes
   `allow_over_completion: true`, returning a per-activity excess list that
   the UI shows in a confirmation dialog. Once allowed, percentages may
   exceed 100 % (visible in the weekly matrix).
10. **Blank vs zero:** a blank quantity means "not reported today"
    (excluded); an explicit `0` means "no progress today" (included).
11. **Overdue:** a project/activity is overdue when its target date has
    passed and the work is incomplete. **A missing target date is never
    treated as overdue** — such projects are reported separately as
    "target date missing".
12. **Daily report uniqueness:** one report per project per date
    (database constraint), matching how a site diary works.
13. **Manpower** is reported per activity per day and summed for trend
    charts; the UI states explicitly that this is *not* a count of unique
    workers.

## Access and workflow

14. **Organisation:** the specified ECR structure has Hajipur HQ and five divisions. The reporting lines and all employee records are illustrative.
15. **Authentication:** `DEMO_MODE` grants no access. Employees need an active session and assignment.
16. **Three-tier roles:** the CSTE / Deputy CSTE / SSE arrangement, its scopes (`zone` / `division` / `assigned_records`), the verification chain and the absence of an approval stage are **stakeholder-defined application requirements for this system, not a claim about official Indian Railways organisational policy.** The role contents in [ROLE_MATRIX.md](ROLE_MATRIX.md) are demonstration policy pending internal confirmation; the nine earlier roles are deactivated by `accounts.0007_three_tier_roles` and retained only for history (see [Role migration](ROLE_MIGRATION.md)).
17. **Review:** submit, verify and return are separate, server-enforced actions (`dpr.submit`, `dpr.verify`, `dpr.return`); authors can never verify or return their own submission, return requires a 1–400 character remark, and verification is final — the historical `approve`/`reopen` endpoints always return 400. The chain and correction policy require departmental confirmation.
18. **Every create/update/transition writes an audit entry** (Activity
    History), with actor, action and a human-readable summary.

## Analytics dashboards

19. **The analytics trend is a reconstruction, not a snapshot.** The daily
    line under `/analytics/overview/` replays the **currently verified**
    record set backwards (opening balance + verified entries after each
    activity's opening reference date), capped at the last 90 days of the
    selected window. It is labelled *"Reconstructed from currently verified
    records"* on the chart; pending, draft and returned reports never move
    the line, and no historical record of a past dashboard reading is kept
    (see `docs/ANALYTICS.md`).
20. **The coverage "expected" rule is provisional.** A day's expected report
    count in the reporting heatmap uses currently in-progress projects and
    their start dates (projects not yet started, or already completed, are
    `none`). The response always carries the explanatory note
    (*"Provisional coverage: expected counts use currently in-progress
    projects and their start dates."*); it is a demonstration rule, not a
    departmental reporting mandate.

## Technical

21. **SQLite** is sufficient for the prototype (single-file, zero setup).
    The data layer is standard Django ORM, so moving to PostgreSQL for a
    production deployment is a settings change plus migration.
22. **Decimal arithmetic** is used throughout (`DecimalField`, decimal 14,3);
    JSON returns numbers, not strings.
23. **One calculation engine** (`apps/core/progress.py`) is used by
    dashboards, screens, weekly reports, exports and the analytics
    endpoints so figures can never disagree; automated tests check its
    behaviour.
24. **N+1 avoidance:** dashboard queries use batch helpers
    (`activity_stats_batch`, `project_indicative_progress_batch`, …).
25. **Excel export** is generated with OpenPyXL from the same weekly payload
    the UI renders — no separate report code path.
26. **Not in scope for the prototype:** real authentication provider/SSO,
    file attachments, e-signatures, notifications, offline/PWA data capture,
    multi-zonal tenancy, audit-grade
    retention. See `docs/ROADMAP.md`.
