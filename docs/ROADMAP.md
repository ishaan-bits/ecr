# Roadmap — from prototype to production

Prioritised path if the department decides to take the system forward.
Nothing here is committed work; it is the recommended sequence.

## P0 — Demonstration prototype (delivered)

- Landing page, HQ dashboard, five divisional dashboards, hierarchy screen.
- Project/activity management with create/edit forms.
- Daily progress entry sheet with draft → submit → review → return workflow.
- Automatic progress calculations (opening balance, weekly, indicative).
- Weekly report matrix + Excel export.
- Employee sessions, nine scoped roles, account lifecycle, password changes, role inspection, assignment history and audit history.
- Seeded synthetic data, tests, documentation, demo guide.

## P1 — Hardening for pilot use (2–4 weeks)

1. **Authentication:** formal review, enterprise identity, MFA, account recovery and shared login throttling. Confirm delegation policy, design a permission editor with impact previews and extend transfer history and temporary delegation controls.
2. ~~**Official DPR workbook import:** obtain `DPR 22.11.2025.xlsx` (or its
   successor), map columns into `ReportTemplate`/`ReportField`, and build an
   import + validation path so historical progress lands without retyping.~~
   **Delivered** — upload → auto-extract → validate → confirm flow for the
   departmental ABS weekly workbook (`excel_import.*` permissions,
   `ExcelImportBatch`); see [Excel Import](EXCEL_IMPORT.md). Remaining P1
   work: confirm the remaining column mappings with the department and
   register any successor layouts as new templates.
3. **Notifications & reminders:** daily cut-off reminder to field officers
   for missing reports; overdue-activity digest to divisional officers;
   review queue badge for HQ.
4. **Report approvals:** explicit multi-step sign-off with timestamps and
   comments instead of the simple review/return transition.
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
- **Analytics:** month-over-month trends, category-wise portfolio views,
  forecast-to-target-date using recent run-rate.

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
