# Access control and administration

`apps/core/permissions.py` protects operational APIs. `apps/accounts/access.py` resolves valid roles, permission codes and jurisdiction. Only public health, CSRF bootstrap, sign-in and the anonymous session probe are available without authentication. `PortalGuard`, filtered navigation and action controls help users find their tools; the backend independently enforces access.

The application runs a **three-tier model** — `cste` (zone), `deputy_cste` (one division) and `sse` (assigned records). The nine earlier roles are deactivated; see [Role migration](ROLE_MIGRATION.md). Role contents are listed in the [role matrix](ROLE_MATRIX.md).

## Decision rules

1. Require an active user, active employee profile and completed password setup. A grant must be active, its role enabled (`ApplicationRole.is_active`), its references valid, and today's date inside its inclusive start/end dates (India time). Missing grants deny operational access. The stored profile role, designation and Django staff flag grant nothing.
2. Use the selected assignment if current, otherwise the primary or first valid grant. Switch through **My profile → My assignments**. Only the employee's own current IDs are accepted. Each operational HTTP request uses one assignment. A zone read assignment cannot lend its jurisdiction to a project edit assignment.
3. Filter before aggregation or serialization. The three active scopes are:
   - **`zone`** (CSTE) — all relevant units, headquarters authority;
   - **`division`** (Deputy CSTE) — exactly that division;
   - **`assigned_records`** (SSE) — the posting division plus the projects linked through `ProjectAssignment`.

   The model also retains organisational subtrees, dated assigned-record links, own DPR records and no access for historical grants; account administration exposes the narrower role-specific choices in `administration.ALLOWED_SCOPES`.
4. Missing sessions yield 401, forbidden operations 403 and unavailable scoped objects 404. Permissions for viewing, writing, submitting, verifying and returning are distinct. A dashboard permission alone does not give permission to change records.

## Zone authority (`authorize`)

`administration.authorize(request, code)` requires at least one **zone-scope**
assignment granting that code — in practice the CSTE. It gates employee
creation, editing, deactivation, password resets, role inspection and
assignment, the permission matrix and settings. A Deputy CSTE's division grant
never satisfies it.

## Employee directory (`GET /users/`)

- Zone-authority callers see every profile.
- Holders of `users.view` with a divisional scope see only the **division
  subtree** below their posting (`_division_directory_qs`) — their own division
  and everything under it.
- `POST /users/` additionally requires zone authority plus `users.create`; it
  is never available to a Deputy CSTE.

## Employee Accounts

- As a CSTE choose **Employees → Create Employee Account**. Enter a unique employee ID, name, designation and username, then choose **Account type = CSTE | Deputy CSTE | SSE** — the three active roles, no raw permission codes in the form. A CSTE posting is forced to headquarters; an SSE posting must be a division and must select at least one assigned project plus the responsible Deputy (functional manager).
- Use **View / manage** to inspect assignment history. **Assign role or project** adds a separate responsibility. Repeat for another project. Select **Replace all existing assignments** to close previous authority immediately. **Revoke** closes a single grant. The role matrix links to the employees holding each current role.
- **Deputy CSTE assignment rule:** without zone authority, `assign()` only permits role `sse` **and only inside the division** the caller holds a `roles.assign` grant for. Any other role or unit raises 403 `Assignment authority required.`
- **Last-CSTE guard:** `_last_cste_guard` refuses any change that would leave the department without an active CSTE — the last CSTE account cannot be reassigned away or deactivated (`Keep at least one active CSTE account.`).
- For transfers, **Edit employee**, update the posting and choose a new primary assignment. Old role and project links close in the same transaction. Add any explicitly retained access separately. Replacement takes effect immediately even if the new start date is in the future. Prior roles and report authors remain recorded.
- **Deactivate** blocks sign-in and revokes sessions. **Activate** restores eligibility, subject to currently valid grants. No permanent account deletion is offered.
- A separate technical operator can add a designation in Django Admin under Organisation → Designations (the CSTE / Dy. CSTE / SSE designations are ensured by `accounts.0007`). Assigning it changes the job description only. For advanced role configuration use Django Admin → Application roles. Add new permission codes to the catalogue in `apps/accounts/permissions.py`, enforce the action and its scope on the server, add tests and frontend gates, then explicitly provision the grant on existing databases. Seed defaults alone do not modify an already migrated database.

## Reporting and audit

The creator is the authenticated user. Drafts and returns may be edited and submitted only by that creator. Verification (`dpr.verify`) and return (`dpr.return`) are distinct permissions held by Deputy CSTE and **cannot be performed by the author** — self-review and self-return are refused with 403. Return requires a reviewer remark of 1–400 characters and removes the report from verified progress until it is resubmitted and verified again. There is **no approval stage**: the historical `approve`/`reopen` endpoints return 400, and a verified report is final. Never edit a verified report simply to demonstrate another workflow.

`AuditEntry` records actor labels, time, action/outcome, entity, context and summaries. Administrative events and operational project history are separated. Audit view is a CSTE permission; Deputy CSTE and SSE have no audit access. The log is lightweight, not tamper-proof, and does not version every entry value. Django Admin maintains its own technical change log.
