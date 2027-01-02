# Role migration — nine legacy roles → three

> **Scope note.** The three-tier role model (CSTE / Deputy CSTE / SSE) is a
> **stakeholder-defined application requirement for this system, not a claim
> about official Indian Railways organisational policy.** This document
> describes how an existing installation moves from the earlier nine-role
> catalogue to that model.

## What changed

| Before (nine roles, now inactive) | After (three active roles) |
| --- | --- |
| `hq_executive` | `cste` |
| `hq_officer` | `deputy_cste` |
| `divisional_head` | `deputy_cste` |
| `divisional_officer` | `deputy_cste` |
| `project_officer` | `deputy_cste` or `sse` |
| `field_engineer` | `sse` |
| `data_entry_operator` | `sse` |
| `viewer` | *(no equivalent — reassignment required)* |
| `system_admin` | `cste` (administration permissions live on the CSTE role) |

The destination column is **guidance for the administrator performing the
reassignment, not an automatic conversion.** The migration never guesses: it
deactivates the legacy roles and stops there.

Active roles after migration:

| Code | Name | Scope | Grants |
| --- | --- | --- | --- |
| `cste` | CSTE | `zone` | monitoring + departmental administration |
| `deputy_cste` | Deputy CSTE | `division` | DPR verify/return, divisional projects, SSE assignment |
| `sse` | SSE | `assigned_records` | DPR create/edit/submit, Excel upload/preview/confirm |

## Migration strategy

Two idempotent entry points, both driven by the same data
(`DEFAULT_ROLES` / `LEGACY_ROLE_CODES` in `apps/accounts/permissions.py`):

1. **`accounts.0007_three_tier_roles`** — runs automatically with
   `python manage.py migrate`. It:
   - creates the three roles (or re-activates them if previously disabled) and
     adds any missing `RolePermission` rows without overwriting admin edits;
   - sets `is_active = False` on the nine legacy roles;
   - ensures the `CSTE`, `Dy. CSTE` and `SSE` designations exist.
2. **`python manage.py migrate_three_tier_roles`** — a **dry-run report** by
   default (no writes). Prints a pre-migration inventory (roles, assignments,
   employees, projects, reports, audits), which accounts already sit on
   three-tier roles, which need explicit reassignment (with their legacy role
   codes), and which divisions lack an active Deputy CSTE.
   `python manage.py migrate_three_tier_roles --apply` performs the same
   installation as migration 0007. Running either twice changes nothing the
   second time.

### How existing users are handled

- Legacy `UserRoleAssignment` rows are **preserved and deactivated**, not
  deleted. `access.valid_roles()` requires `role__is_active=True`, so a
  deactivated role grants nothing while remaining fully queryable.
- **No guessing.** An employee whose only assignments are legacy roles keeps
  access to nothing until a CSTE creates a new `cste` / `deputy_cste` / `sse`
  assignment explicitly. The dry-run command lists these employees by name with
  the legacy codes they still hold.
- Reassignment is done through **Employees → Assign role or project** (or the
  API). Deputies may assign only `sse` inside their own division; zone-scope
  holders assign anything.
- `ProjectAssignment` rows (SSE ↔ project responsibility) are untouched and
  remain the source of `assigned_records` project links.

### Demonstration accounts

- `seed_demo_users` now provisions a **new 16-account** three-tier set:
  `demo.cste`, `demo.dycste.{dnr,dhn,see,spj,ddu}` and
  `demo.sse.{dnr,dhn,see,spj,ddu}.{01,02}` (password `EcrDemo2026!`,
  overridable with `ECR_DEMO_PASSWORD`).
- The command only creates usernames it does not already own, so **existing
  usernames are never duplicated and existing passwords are never reset.**
- Legacy demo users (`demo.je.*`, `demo.pcste`, `demo.hq`, `demo.viewer`,
  `demo.admin`, …) remain in the database for history but are **inert** — their
  roles are deactivated, so they cannot sign in to an authorised workspace.
- Credentials for newly created accounts are written to the gitignored
  `backend/.demo_credentials` (0600).

## What is preserved

- **Projects, activities, daily reports, entries, employees, contractors,
  weekly data and `AuditEntry` rows are untouched.**
- Report status values are unchanged (`draft`/`submitted`/`reviewed`/
  `returned`/`approved`); only the *display labels* changed, so historical
  `approved` rows still read as **Verified**.
- Report authorship (`submitted_by`) and every audit entry keep pointing at the
  original actor, including employees who were later deactivated.
- Legacy role codes remain in `ApplicationRole`, so historical assignment
  history and permission-matrix references still resolve.

## Backup and rollback

- Before migrating an existing installation, stop the servers and copy
  `backend/db.sqlite3` into the repository's `.backups/` directory (or any
  private location). `.backups/` is **gitignored** — never commit it.
- **Rollback:** reverse migration
  `accounts.0007_three_tier_roles` (or run the command's reverse), which
  re-activates the nine legacy roles. The three-tier roles are deliberately
  **left in place** on reverse, because historical assignments may already
  reference them. Restoring the pre-migration database copy is the complete
  rollback if the reversed state is not wanted.
- Reversing does not undo explicit reassignments already made; review
  `UserRoleAssignment` history afterwards.

## Deployment steps

1. **Local / Render:** `start.sh` already runs `migrate --noinput`, then
   `seed_demo` and `seed_demo_users --password "${ECR_DEMO_PASSWORD:-EcrDemo2026!}"`.
   Migration `0007` therefore applies automatically on every deploy; both seed
   commands are idempotent and skip existing data.
2. **Verify after deploy:**

   ```bash
   python manage.py migrate_three_tier_roles      # dry-run report, no writes
   ```

   Expect: `active roles: cste, deputy_cste, sse`; `legacy roles deactivated`;
   `every division has an active Deputy CSTE`; any remaining
   `requiring explicit reassignment` entries listed by name.
3. Reassign the listed employees through the Employees screen before they are
   expected to work in the system.
4. Frontend (Vercel) needs no separate role step — navigation and tabs are
   derived from the session role at runtime.

## Related documents

- [Three-tier workflow](THREE_TIER_WORKFLOW.md) · [Role matrix](ROLE_MATRIX.md) ·
  [Access control](ACCESS_CONTROL.md)
