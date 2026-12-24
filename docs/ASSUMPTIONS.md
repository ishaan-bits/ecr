# Assumptions and Design Decisions

Recorded so reviewers can see exactly what was assumed while building the
demonstration prototype.

## Source data

1. **`DPR 22.11.2025.xlsx` was not available in this workspace.** The
   workbook could not be opened, so:
   - Seeded projects, activities, quantities and contractors are
     **synthetic demonstrations** loosely modelled on the departmental
     domain (ABS, EI, Kavach, OFC, telecom works).
   - The daily report entry sheet and weekly matrix follow the *structure*
     described in the project brief (project/date header, activity rows with
     total scope, opening, progress, manpower, remarks; weekly opening /
     daily columns / period total / cumulative / completion) rather than a
     pixel-perfect copy of the workbook.
   - When the real workbook is supplied, `ReportTemplate`/`ReportField` are
     the intended configuration points for the official layout.
2. **All identities are synthetic.** No real officer names, employee codes
   or contractor contacts are stored. Demo accounts use obvious
   `*.demo` usernames.
3. **Hierarchy** — zone → headquarters → five divisions (Danapur, Dhanbad,
   Sonpur, Samastipur, DDU) with HQ as the parent of divisions, per the
   brief. Deeper units (sections/sites) are modelled but only lightly seeded.

## Progress methodology

4. **Contributing statuses:** only `submitted` and `reviewed` daily reports
   count toward progress. Drafts and returned-for-correction reports are
   excluded (a returned report must be resubmitted).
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

14. **Roles are software roles, not official railway designations**
    (`docs/roles.py` says so explicitly). They approximate the four-level
    workflow in the brief (HQ executive → HQ officer → divisional →
    field/project officer) plus admin and read-only viewer.
15. **`DEMO_MODE=true`** grants anonymous read-only access so officers can
    explore the portal without accounts. Writes always require an
    authenticated non-viewer role. This must be disabled for any real
    deployment.
16. **`DEMO_ROLE_SWITCHING=true`** enables the top-bar role switcher for the
    demonstration (password `demo123`). Development-only flag.
17. **Review authority:** `submitted → reviewed` is intended for HQ/officer
    roles; divisional users submit and return for correction. Transitions
    are validated server-side.
18. **Every create/update/transition writes an audit entry** (Activity
    History), with actor, action and a human-readable summary.

## Technical

19. **SQLite** is sufficient for the prototype (single-file, zero setup).
    The data layer is standard Django ORM, so moving to PostgreSQL for a
    production deployment is a settings change plus migration.
20. **Decimal arithmetic** is used throughout (`DecimalField`, decimal 14,3);
    JSON returns numbers, not strings.
21. **One calculation engine** (`apps/core/progress.py`) is used by
    dashboards, screens, weekly reports and exports so figures can never
    disagree; 28 automated tests pin its behaviour.
22. **N+1 avoidance:** dashboard queries use batch helpers
    (`activity_stats_batch`, `project_indicative_progress_batch`, …).
23. **Excel export** is generated with OpenPyXL from the same weekly payload
    the UI renders — no separate report code path.
24. **Not in scope for the prototype:** real authentication provider/SSO,
    file attachments, e-signatures, notifications, offline/PWA data capture,
    official DPR workbook import, multi-zonal tenancy, audit-grade
    retention. See `docs/ROADMAP.md`.
