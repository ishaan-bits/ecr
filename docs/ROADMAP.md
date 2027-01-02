# Roadmap — from prototype to production

Prioritised path if the department decides to take the system forward.
Nothing here is committed work; it is the recommended sequence.

## P0 — Demonstration prototype (delivered)

- Landing page, HQ dashboard, five divisional dashboards, hierarchy screen.
- Project/activity management with create/edit forms.
- **Three-tier reporting workflow** — CSTE / Deputy CSTE / SSE roles, SSE
  draft → submit → Pending review → Deputy verify or return-with-remark, no
  approval stage, per-role navigation and the Deputy review queue
  (`/portal/reports/review`, sidebar count pill).
- Daily progress entry sheet with verified-vs-reported figures
  (`previously_completed` / `pending_quantity`) and over-completion
  confirmation.
- Automatic progress calculations (opening balance, weekly, indicative) on
  the verified-only policy.
- Weekly report matrix + Excel export.
- **Excel workbook import** (upload → auto-extract → validate → confirm as
  drafts or submit for review).
- Employee sessions, the three scoped roles with account lifecycle, password
  changes, role inspection, assignment history and audit history.
- Role migration path from the earlier nine roles (`accounts.0007` +
  `migrate_three_tier_roles`).
- Seeded synthetic data (16 three-tier demo accounts), tests, documentation,
  demo guide.
- **Interactive analytics dashboards** — `/analytics/overview|reporting|projects/`
  behind the headquarters **Overview · Reporting · Project analytics** tabs
  and the division **Analytics** tab: KPI strip, mutually exclusive status
  donut, division progress bars, reconstructed verified-progress trend,
  attention rules, reporting-coverage heatmap, workflow/waiting ages,
  per-division and per-SSE tables, portfolio/categories/milestones/manpower,
  URL-persisted range filters and per-tab CSV export. SSE workspace gains the
  reporting-history calendar. See [Analytics](ANALYTICS.md).

## P1 — Hardening for pilot use (2–4 weeks)

1. **Authentication:** formal review, enterprise identity, MFA, account recovery and shared login throttling. Confirm the three-tier delegation policy, design a permission editor with impact previews and extend transfer history and temporary delegation controls.
2. **Excel import follow-up:** confirm the remaining column mappings with the department and register successor layouts as new templates (the ABS weekly flow itself is delivered — see [Excel Import](EXCEL_IMPORT.md)).
3. **Notifications & reminders:** daily cut-off reminder to SSEs for missing reports; overdue-activity digest to each division's Deputy CSTE; escalate reports left unverified beyond a threshold to the CSTE.
4. **Verification history:** reviewer, timestamp and remark history on each report so every verify/return decision is reconstructable (Activity History already records the transitions).
5. **Deployment:** containerise (Dockerfile + compose), switch to
   PostgreSQL, nightly encrypted backups, HTTPS behind the railway intranet
   reverse proxy.
6. **Data entry ergonomics:** keyboard navigation across the entry grid
   (arrow keys, paste from Excel), autosave drafts, mobile-friendly layout
   for site engineers.

## P2 — Operational depth (1–2 months)

- **Attachments:** site photographs and measurement sheets linked to
  activity entries (object storage or shared drive).
- **Sanction/budget tracking:** financial progress alongside physical
  progress (sanctioned amount, expenditure to date, estimates).
- **Contractor performance:** delay attribution, agency-wise completion
  views from the existing contractor relations.
- **Offline capture:** PWA with queued submissions for sites with poor
  connectivity, synced when back online.
- **Measurement books:** integrate standard measurement-book line items as
  sub-activities where the department requires them.
- **Notifications channels:** email/SMS via existing railway gateways.
- **Analytics follow-up:** month-over-month and year-over-year comparisons,
  forecast-to-target-date from the recent run-rate, and stored period
  snapshots so the trend stops being a reconstruction (portfolio,
  category-wise and status views are delivered — see
  [Analytics](ANALYTICS.md)).

## P3 — Scale and governance

- Multi-zone tenancy if other zones reuse the system.
- Granular permissions (field-level), SSO via railway Active Directory.
- Immutable audit archive, retention policy, RTI-friendly export packs.
- Public-facing (or board-room) read-only dashboards refreshed on a schedule.
- API integrations with existing asset/maintenance systems where data exists.

## Known prototype limitations to resolve early

| Limitation | Mitigation |
| --- | --- |
| Source DPR workbook not committed — import template validated against a local copy | Keep the reference workbook out of git; re-validate columns with the department before pilot; drive formats from registered templates |
| Synthetic seed data | Provide a data-load path for real projects before pilot |
| Indicative progress is unweighted | Confirm the official weighting rule; if weights exist, store them on `ProjectActivity` |
| SQLite single-writer | Move to PostgreSQL as soon as multiple concurrent writers are expected |
| Audit entries lack before/after values | Extend `AuditEntry` with a JSON diff when governance requires it |
