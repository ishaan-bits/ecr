# Application roles

Three active roles, configured in `apps/accounts/permissions.py`
(`DEFAULT_ROLES`) and installed by migration `accounts.0007_three_tier_roles`.

These are **stakeholder-defined application requirements for this system, not a
claim about official Indian Railways organisational policy** and not an
authorised delegation of railway authority. ECR headquarters at Hajipur is
separate from the Danapur, Dhanbad, Sonpur, Samastipur and Pandit Deen Dayal
Upadhyaya divisions; the configured application assignment — not the job title
— determines access.

| Permission group | `cste` — Chief S&T Engineer | `deputy_cste` — Deputy CSTE | `sse` — Senior Section Engineer |
| --- | --- | --- | --- |
| Scope | `zone` (headquarters) | `division` (one division) | `assigned_records` (division + linked projects) |
| Dashboard | zone + division overview | division overview | personal workspace |
| Projects | view, create, edit, archive, assign personnel, update deadline, view progress | view, create, edit, assign personnel, update deadline, view progress | view, view progress (assigned projects only) |
| Activities | view, create, edit | view, create, edit | view |
| DPR (daily progress) | view, history, export — **no create/submit/verify/return** | view, **verify**, **return**, history, export | view, create, **edit own draft**, **submit**, history, export |
| Excel import | view scoped history | view scoped history, initialize opening balance | upload, preview, confirm, view own history |
| Weekly report | view, **generate**, export | view, export | view |
| Manpower / contractors | manpower view, contractors view | manpower view, contractors view | manpower record |
| Users & roles | view, create, edit, deactivate, reset password, roles view/assign | view, roles assign only (SSEs inside own division) | none |
| Audit | view | none | none |
| Settings / permissions | permissions manage, settings manage | none | none |
| Report approval | **none — no approval stage exists** | **none** | **none** |

**Roles and Permissions** (Employees screen) shows the actual database
permission codes, available scopes and active employee counts for the three
active roles. Some catalogue entries reserve future operations; a grant does
not by itself create an endpoint.

### Legacy roles — inactive

`hq_executive`, `hq_officer`, `divisional_head`, `divisional_officer`,
`project_officer`, `field_engineer`, `data_entry_operator`, `viewer` and
`system_admin` are **deactivated** by `accounts.0007_three_tier_roles`. Their
rows and historical assignments are preserved for history but grant no access.
See [Role migration](ROLE_MIGRATION.md).

### Related behaviour

- Division, project and workspace routing uses the current scope; the
  post-sign-in destination is headquarters for the CSTE, the division page for
  a Deputy CSTE and the personal workspace for an SSE.
- Pending counts use real submissions and exclude the reviewer's own work.
- The submission expectation uses yesterday's in-progress projects.
- Confirm this cut-off, scope definitions and officer responsibilities
  internally before use with real records.

See [Three-tier workflow](THREE_TIER_WORKFLOW.md) for the report flow and
[Access control](ACCESS_CONTROL.md) for how grants are evaluated.
